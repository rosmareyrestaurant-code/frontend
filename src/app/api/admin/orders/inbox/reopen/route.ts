import { NextRequest } from "next/server";
import { connectToDatabase } from "@/lib/mongodb";
import { OrderModel } from "@/models/Order";
import { AdminModel } from "@/models/Admin";
import {
  success,
  badRequest,
  notFound,
  error,
  serverError,
  AppError,
} from "@/lib/api-response";
import { requireStaff } from "@/lib/auth";
import { cashierInboxReopenSchema } from "@/lib/validation";
import { toAdminOrder } from "@/lib/serialize";

export const instant = false;

export async function POST(req: NextRequest) {
  try {
    const session = await requireStaff();
    const body = await req.json().catch(() => null);
    const parsed = cashierInboxReopenSchema.safeParse(body);
    if (!parsed.success) {
      return badRequest(parsed.error.issues[0]?.message ?? "بيانات غير صحيحة");
    }

    await connectToDatabase();
    const staff = await AdminModel.findById(session.adminId)
      .select({ name: 1 })
      .lean<{ name?: string } | null>();
    const byName = staff?.name?.trim() || "موظف";
    const now = new Date();

    const updated = await OrderModel.findOneAndUpdate(
      {
        _id: parsed.data.orderId,
        orderStatus: { $ne: "cancelled" },
        cashierDecision: "rejected",
      },
      {
        $set: {
          cashierDecision: "reopened",
          cashierDecisionAt: now,
          cashierDecisionBy: session.adminId,
          cashierDecisionByName: byName,
          "cashierAlert.nextNotifyAt": null,
          "cashierAlert.stoppedReason": "reopened",
        },
        $push: {
          cashierDecisionHistory: {
            action: "reopened",
            at: now,
            by: session.adminId,
            byName,
          },
        },
      },
      { returnDocument: "after" },
    ).lean();

    if (updated) return success(toAdminOrder(updated as Parameters<typeof toAdminOrder>[0]));

    const existing = await OrderModel.findById(parsed.data.orderId).lean();
    if (!existing) return notFound("الطلب غير موجود");
    const doc = existing as { orderStatus?: string; cashierDecision?: string };
    if (doc.orderStatus === "cancelled") return badRequest("الطلب ملغي");
    if (doc.cashierDecision === "reopened") {
      return success(toAdminOrder(existing as Parameters<typeof toAdminOrder>[0]), "الطلب مُعاد فتحه بالفعل");
    }
    if (doc.cashierDecision === "accepted") {
      return error("ORDER_ACCEPTED", "الطلب مقبول بالفعل", 409);
    }
    return error("INVALID_STATE", "لا يمكن إعادة فتح هذا الطلب", 409);
  } catch (e) {
    if (e instanceof AppError)
      return Response.json(
        { success: false, error: { code: e.code, message: e.message } },
        { status: e.status },
      );
    console.error("[POST /api/admin/orders/inbox/reopen]", e);
    return serverError();
  }
}
