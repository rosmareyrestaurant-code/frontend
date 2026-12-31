import { NextRequest } from "next/server";
import { connectToDatabase } from "@/lib/mongodb";
import { requireStaff } from "@/lib/auth";
import { ProductModel } from "@/models/Product";
import { OrderModel } from "@/models/Order";
import { AdminModel } from "@/models/Admin";
import { StoreSettingsModel } from "@/models/StoreSettings";
import { DeliveryZoneModel } from "@/models/DeliveryZone";
import { releaseCoupons, reserveCoupons } from "@/lib/coupons";
import { success, badRequest, serverError, AppError } from "@/lib/api-response";
import { createPhoneOrderSchema } from "@/lib/validation";
import {
  computeOrderPricing,
  generateOrderNumber,
  generateAccessToken,
  PricingProduct,
  PricingCoupon,
} from "@/lib/pricing";
import type { DeliveryDayKey } from "@/types/delivery";

export const instant = false;
export const maxDuration = 40;

type LeanOrder = {
  _id: unknown;
  orderNumber: string;
  accessToken: string;
  total?: number;
  deliveryFee?: number;
  subtotal?: number;
  discount?: number;
  couponCode?: string;
  couponPercent?: number;
  couponDiscount?: number;
};

function orderResponse(order: LeanOrder, message: string, status: number) {
  return success(
    {
      orderNumber: order.orderNumber,
      accessToken: order.accessToken,
      orderId: String(order._id),
      total: order.total ?? 0,
      deliveryFee: order.deliveryFee ?? 0,
      subtotal: order.subtotal ?? 0,
      discount: order.discount ?? 0,
      couponCode: order.couponCode,
      couponPercent: order.couponPercent ?? 0,
      couponDiscount: order.couponDiscount ?? 0,
    },
    message,
    status,
  );
}

export async function POST(req: NextRequest) {
  let clientOrderIdForDedup: string | undefined;
  try {
    const session = await requireStaff();
    const body = await req.json();
    const parsed = createPhoneOrderSchema.safeParse(body);
    if (!parsed.success) {
      const msg = parsed.error.issues[0]?.message ?? "بيانات غير صحيحة";
      return badRequest(msg);
    }

    const { items: cartItems, customer, fulfillmentType, paymentMethod, couponCode, clientOrderId } = parsed.data;
    clientOrderIdForDedup = clientOrderId;

    const itemCouponCodes = [
      ...new Set(
        cartItems
          .map((i) => i.couponCode?.trim().toUpperCase())
          .filter((code): code is string => !!code),
      ),
    ];
    const cartCouponCode = couponCode?.trim().toUpperCase();
    const couponCodesToCheck = [
      ...new Set([...itemCouponCodes, ...(cartCouponCode ? [cartCouponCode] : [])]),
    ];

    await connectToDatabase();

    // Idempotency: نفس الطلب (نفس clientOrderId) لا يتكرر
    const existing = await OrderModel.findOne({ clientOrderId }).lean();
    if (existing) {
      return orderResponse(existing as unknown as LeanOrder, "الطلب اتسجل بالفعل", 200);
    }

    const [settingsDoc, zones, dbProducts, creator] = await Promise.all([
      StoreSettingsModel.findOne().lean(),
      DeliveryZoneModel.find({ isActive: true }).lean(),
      ProductModel.find({ _id: { $in: cartItems.map((i) => i.productId) } }).lean(),
      AdminModel.findById(session.adminId).select("name").lean(),
    ]);

    const storedSettings = settingsDoc as {
      deliveryFee?: number;
      minimumOrder?: number;
      freeDeliveryDays?: DeliveryDayKey[];
      isStoreOpen?: boolean;
      closedMessage?: string;
    } | null;
    const settings = {
      deliveryFee: storedSettings?.deliveryFee ?? 0,
      minimumOrder: storedSettings?.minimumOrder ?? 0,
      freeDeliveryDays: storedSettings?.freeDeliveryDays ?? [],
    };

    const productsById = new Map<string, PricingProduct>(
      dbProducts.map((p) => [String(p._id), p as unknown as PricingProduct]),
    );

    // حجز استخدام الكوبونات ذرياً قبل إنشاء الطلب
    const couponsByCode = couponCodesToCheck.length
      ? await reserveCoupons(couponCodesToCheck)
      : new Map<string, PricingCoupon>();

    const orderNumber = generateOrderNumber();
    const accessToken = generateAccessToken();
    const createdByName = (creator as { name?: string } | null)?.name || session.email || "كاشير";

    let created;
    try {
      // حساب الأسعار/التوصيل/الخصم على السيرفر فقط (لا نثق بإجماليات المتصفح)
      const pricing = computeOrderPricing(
        cartItems,
        productsById,
        settings,
        zones as Parameters<typeof computeOrderPricing>[3],
        customer,
        couponsByCode,
        cartCouponCode ? couponsByCode.get(cartCouponCode) : null,
        fulfillmentType,
      );

      created = await OrderModel.create({
        orderNumber,
        accessToken,
        customerName: customer.name,
        customerPhone: customer.phone,
        customerAddress:
          fulfillmentType === "pickup"
            ? (customer.address?.trim() || "استلام من الفرع")
            : customer.address.trim(),
        area: fulfillmentType === "pickup" ? "" : (customer.areaName ?? customer.areaId ?? ""),
        fulfillmentType,
        items: pricing.items,
        subtotal: pricing.subtotal,
        deliveryFee: pricing.deliveryFee,
        discount: pricing.discount,
        couponCode: pricing.couponCode,
        couponPercent: pricing.couponPercent,
        couponDiscount: pricing.couponDiscount,
        total: pricing.total,
        paymentMethod,
        paymentProofUrl: "",
        paymentProofPublicId: "",
        transactionReference: "",
        paymentStatus: "pending",
        // طلب حقيقي يدخل طابور الطباعة التلقائية فوراً (نسختان)
        printState: "pending",
        orderSource: "phone",
        orderSourceLabel: "طلب كاشير",
        createdBy: session.adminId,
        createdByName,
        notes: customer.notes ?? "",
        clientOrderId,
      });
    } catch (err) {
      await releaseCoupons([...couponsByCode.keys()]);
      // سباق مزدوج بنفس clientOrderId: نعيد الطلب الموجود بدل تكراره
      if ((err as { code?: number }).code === 11000 && clientOrderIdForDedup) {
        const dup = await OrderModel.findOne({ clientOrderId: clientOrderIdForDedup }).lean();
        if (dup) {
          return orderResponse(dup as unknown as LeanOrder, "الطلب اتسجل بالفعل", 200);
        }
      }
      throw err;
    }

    return orderResponse(created as unknown as LeanOrder, "تم حفظ الطلب بنجاح", 201);
  } catch (e) {
    if (e instanceof AppError) {
      return Response.json(
        { success: false, error: { code: e.code, message: e.message } },
        { status: e.status },
      );
    }
    console.error("[POST /api/admin/phone-orders]", e);
    return serverError();
  }
}
