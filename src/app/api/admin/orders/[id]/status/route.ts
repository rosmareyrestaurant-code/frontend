/**
 * PATCH /api/admin/orders/:id/status
 * التغيير الوحيد المسموح على حالة الطلب هو الإلغاء، مع سبب إلزامي.
 * لا توجد انتقالات تشغيلية أخرى، والإلغاء لا يمس الدفع أو الملاحظات أو الطباعة.
 */
import { NextRequest } from "next/server";
import { connectToDatabase } from "@/lib/mongodb";
import { OrderModel } from "@/models/Order";
import { AdminModel } from "@/models/Admin";
import {
  success,
  notFound,
  badRequest,
  serverError,
  AppError,
} from "@/lib/api-response";
import { requireStaff } from "@/lib/auth";
import { toAdminOrder } from "@/lib/serialize";
import { cancelOrderSchema } from "@/lib/validation";

export const instant = false;

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const session = await requireStaff();
    const { id } = await params;

    const body = await req.json().catch(() => null);
    const parsed = cancelOrderSchema.safeParse(body);
    if (!parsed.success)
      return badRequest(parsed.error.issues[0]?.message ?? "سبب الإلغاء مطلوب");

    await connectToDatabase();

    const admin = await AdminModel.findById(session.adminId)
      .select({ name: 1 })
      .lean();
    const adminName =
      (admin as { name?: string } | null)?.name || session.email;

    const now = new Date();

    /*
     * الحجز الذري على orderStatus يمنع إلغاء الطلب مرتين حتى لو ضغط
     * موظفان في نفس اللحظة. الطلبات القديمة بدون orderStatus تُطابق $ne.
     */
    const updated = await OrderModel.findOneAndUpdate(
      { _id: id, orderStatus: { $ne: "cancelled" } },
      {
        $set: {
          orderStatus: "cancelled",
          cancellationReason: parsed.data.reason,
          cancelledAt: now,
          cancelledBy: session.adminId,
          cancelledByName: adminName,
        },
      },
      { returnDocument: "after", runValidators: true },
    ).lean();

    if (!updated) {
      const exists = await OrderModel.exists({ _id: id });
      if (!exists) return notFound("الطلب غير موجود");
      return badRequest("الطلب ملغي بالفعل", "ORDER_ALREADY_CANCELLED");
    }

    return success(
      toAdminOrder(updated as Parameters<typeof toAdminOrder>[0]),
      "تم إلغاء الطلب",
    );
  } catch (e) {
    if (e instanceof AppError)
      return Response.json(
        { success: false, error: { code: e.code, message: e.message } },
        { status: e.status },
      );
    console.error("[PATCH /api/admin/orders/:id/status]", e);
    return serverError();
  }
}
