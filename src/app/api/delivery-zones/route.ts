import { connection, NextRequest } from "next/server";
import { connectToDatabase } from "@/lib/mongodb";
import { DeliveryZoneModel } from "@/models/DeliveryZone";
import { success, serverError } from "@/lib/api-response";
import { toDeliveryZone } from "@/lib/serialize";


export const instant = false;
export async function GET(_req: NextRequest) {
  try {
    // تعديلات الأدمن لازم تظهر للعميل في نفس الطلب — من غير prerender ولا كاش قديم
    await connection();
    await connectToDatabase();
    const zones = await DeliveryZoneModel.find({ isActive: true }).lean();
    // التوصيل المجاني يتغيّر من الداشبورد لازم يوصل للعميل فوراً — بدون كاش 60 ثانية
    return success(
      zones.map((z) => toDeliveryZone(z as Parameters<typeof toDeliveryZone>[0])),
    );
  } catch (e) {
    console.error("[GET /api/delivery-zones]", e);
    return serverError();
  }
}
