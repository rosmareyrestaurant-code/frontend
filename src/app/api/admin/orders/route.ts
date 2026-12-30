import { NextRequest } from "next/server";
import { connectToDatabase } from "@/lib/mongodb";
import { OrderModel } from "@/models/Order";
import {
  success,
  serverError,
  AppError,
  getPaginationParams,
} from "@/lib/api-response";
import { requireStaff } from "@/lib/auth";
import { toAdminOrder } from "@/lib/serialize";
import {
  buildCairoCreatedAtFilter,
  resolveOrderDateRange,
} from "@/lib/cairo-date";
import type { OrderStats } from "@/types/admin";

export const instant = false;
export async function GET(req: NextRequest) {
  try {
    await requireStaff();
    await connectToDatabase();

    const sp = req.nextUrl.searchParams;
    const q = sp.get("q")?.trim();
    const status = sp.get("status");
    const { page, limit, skip } = getPaginationParams(sp);

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const filter: Record<string, any> = {};

    /*
     * عرض الطلبات: الكل / الملغاة / غير الملغاة / طلبات الكاشير.
     * الطلبات القديمة قد لا تحتوي orderStatus أو تحتوي pending/delivered،
     * وكلها تُعامل كغير ملغاة عبر $ne.
     * الطلبات المسجّلة من الكاشير تحمل orderSource: "phone".
     */
    if (status === "cancelled") {
      filter.orderStatus = "cancelled";
    } else if (status === "non-cancelled") {
      filter.orderStatus = { $ne: "cancelled" };
    } else if (status === "phone") {
      filter.orderSource = "phone";
    }

    // حدود اليوم بتوقيت القاهرة — مش UTC بتوقيت المتصفح/السيرفر
    const dateRange = resolveOrderDateRange({
      preset: sp.get("datePreset"),
      date: sp.get("date"),
      dateFrom: sp.get("dateFrom"),
      dateTo: sp.get("dateTo"),
    });
    const createdAtFilter = buildCairoCreatedAtFilter(dateRange);
    if (createdAtFilter) filter.createdAt = createdAtFilter;

    if (q) {
      filter.$or = [
        { orderNumber: { $regex: q, $options: "i" } },
        { customerName: { $regex: q, $options: "i" } },
        { customerPhone: { $regex: q, $options: "i" } },
        // الكاشير يقدر يلاقي الطلب برقم مرجع التحويل
        { transactionReference: { $regex: q, $options: "i" } },
      ];
    }

    /*
     * الإحصائيات تُحسب على البحث والتاريخ فقط (بدون فلتر العرض) حتى يظل
     * ملخص الشيفت كاملاً: إجمالي/ملغي/غير ملغي — وقبل Pagination.
     */
    const statsFilter = { ...filter };
    delete statsFilter.orderStatus;
    delete statsFilter.orderSource;

    const [orders, total, statsRows] = await Promise.all([
      OrderModel.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      OrderModel.countDocuments(filter),
      OrderModel.aggregate<{
        _id: null;
        totalOrders: number;
        totalValue: number;
        cancelledOrders: number;
        cancelledValue: number;
      }>([
        { $match: statsFilter },
        {
          $group: {
            _id: null,
            totalOrders: { $sum: 1 },
            totalValue: { $sum: { $ifNull: ["$total", 0] } },
            cancelledOrders: {
              $sum: { $cond: [{ $eq: ["$orderStatus", "cancelled"] }, 1, 0] },
            },
            cancelledValue: {
              $sum: {
                $cond: [
                  { $eq: ["$orderStatus", "cancelled"] },
                  { $ifNull: ["$total", 0] },
                  0,
                ],
              },
            },
          },
        },
      ]),
    ]);

    const row = statsRows[0];
    const totalOrders = row?.totalOrders ?? 0;
    const totalValue = row?.totalValue ?? 0;
    const cancelledOrders = row?.cancelledOrders ?? 0;
    const cancelledValue = row?.cancelledValue ?? 0;

    const stats: OrderStats = {
      totalOrders,
      totalValue,
      cancelledOrders,
      cancelledValue,
      nonCancelledOrders: totalOrders - cancelledOrders,
      nonCancelledValue: totalValue - cancelledValue,
    };

    return success({
      orders: orders.map((o) => toAdminOrder(o as Parameters<typeof toAdminOrder>[0])),
      pagination: { page, limit, total, pages: Math.ceil(total / limit) },
      stats,
    });
  } catch (e) {
    if (e instanceof AppError)
      return Response.json(
        { success: false, error: { code: e.code, message: e.message } },
        { status: e.status },
      );
    console.error("[GET /api/admin/orders]", e);
    return serverError();
  }
}
