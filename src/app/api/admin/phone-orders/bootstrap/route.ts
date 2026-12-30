import { NextRequest } from "next/server";
import { connectToDatabase } from "@/lib/mongodb";
import { requireStaff } from "@/lib/auth";
import { ProductModel } from "@/models/Product";
import { CategoryModel } from "@/models/Category";
import { DeliveryZoneModel } from "@/models/DeliveryZone";
import { StoreSettingsModel } from "@/models/StoreSettings";
import { success, serverError, AppError } from "@/lib/api-response";
import { toAdminProduct, toDeliveryZone } from "@/lib/serialize";
import type { DeliveryDayKey } from "@/types/delivery";

export const instant = false;

export async function GET(_req: NextRequest) {
  try {
    await requireStaff();
    await connectToDatabase();

    const [products, categories, zones, settingsDoc] = await Promise.all([
      ProductModel.find({ isVisible: true })
        .sort({ menuOrder: 1, createdAt: -1 })
        .lean(),
      CategoryModel.find({ isActive: true }).sort({ sortOrder: 1, nameAr: 1 }).lean(),
      DeliveryZoneModel.find({ isActive: true }).sort({ name: 1 }).lean(),
      StoreSettingsModel.findOne().lean(),
    ]);

    const settings = settingsDoc as {
      deliveryFee?: number;
      minimumOrder?: number;
      freeDeliveryDays?: DeliveryDayKey[];
      vodafoneCashNumber?: string;
      instapayAccount?: string;
    } | null;

    return success({
      products: products.map((p) => toAdminProduct(p as Parameters<typeof toAdminProduct>[0])),
      categories: categories.map((c) => ({
        id: String(c._id),
        nameAr: c.nameAr,
        nameEn: c.nameEn ?? "",
        slug: c.slug,
        sortOrder: c.sortOrder ?? 0,
      })),
      deliveryZones: zones.map((z) => toDeliveryZone(z as Parameters<typeof toDeliveryZone>[0])),
      settings: {
        deliveryFee: settings?.deliveryFee ?? 0,
        minimumOrder: settings?.minimumOrder ?? 0,
        freeDeliveryDays: settings?.freeDeliveryDays ?? [],
        vodafoneCashNumber: settings?.vodafoneCashNumber ?? "",
        instapayAccount: settings?.instapayAccount ?? "",
      },
    });
  } catch (e) {
    if (e instanceof AppError) {
      return Response.json(
        { success: false, error: { code: e.code, message: e.message } },
        { status: e.status },
      );
    }
    console.error("[GET /api/admin/phone-orders/bootstrap]", e);
    return serverError();
  }
}
