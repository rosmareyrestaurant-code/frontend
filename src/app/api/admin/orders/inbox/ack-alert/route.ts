import { NextRequest } from "next/server";
import { connectToDatabase } from "@/lib/mongodb";
import { OrderModel } from "@/models/Order";
import { success, badRequest, notFound, serverError, AppError } from "@/lib/api-response";
import { requireStaff } from "@/lib/auth";
import { cashierInboxAckAlertSchema } from "@/lib/validation";
import {
  alertDueAt,
  currentAlertWindow,
  getWindowField,
  type AlertWindowIndex,
} from "@/lib/incoming-order-alerts";

export const instant = false;

export async function POST(req: NextRequest) {
  try {
    await requireStaff();
    const body = await req.json().catch(() => null);
    const parsed = cashierInboxAckAlertSchema.safeParse(body);
    if (!parsed.success) {
      return badRequest(parsed.error.issues[0]?.message ?? "بيانات غير صحيحة");
    }

    await connectToDatabase();
    const { orderId, windowIndex } = parsed.data as { orderId: string; windowIndex: AlertWindowIndex };
    const order = await OrderModel.findById(orderId)
      .select({ createdAt: 1, cashierDecision: 1, orderStatus: 1, cashierAlert: 1 })
      .lean<{
        createdAt: Date;
        cashierDecision?: string;
        orderStatus?: string;
        cashierAlert?: Record<string, unknown>;
      } | null>();
    if (!order) return notFound("الطلب غير موجود");

    if (order.orderStatus === "cancelled" || order.cashierDecision !== "pending") {
      return success({ granted: false, reason: "not_pending" });
    }

    const now = new Date();
    const createdAt = new Date(order.createdAt);
    const currentWindow = currentAlertWindow(createdAt, now);

    // Only the current time-bucket window is eligible (no backlog, no 30+ ring).
    if (currentWindow === null || windowIndex !== currentWindow) {
      return success({ granted: false, reason: "outside_window" });
    }

    const field = getWindowField(windowIndex);
    const nextWindow = (windowIndex + 1) as AlertWindowIndex;
    const nextNotifyAt = windowIndex < 2 ? alertDueAt(createdAt, nextWindow) : null;
    const updated = await OrderModel.findOneAndUpdate(
      {
        _id: orderId,
        orderStatus: { $ne: "cancelled" },
        cashierDecision: "pending",
        [field]: null,
      },
      {
        $set: {
          [field]: now,
          "cashierAlert.lastNotifiedAt": now,
          "cashierAlert.nextNotifyAt": nextNotifyAt,
          "cashierAlert.stoppedReason": "",
        },
        $inc: { "cashierAlert.notificationCount": 1 },
      },
      { returnDocument: "after" },
    ).lean();

    if (updated) {
      return success({ granted: true, windowIndex, at: now.toISOString() });
    }

    return success({ granted: false, reason: "already_acked" });
  } catch (e) {
    if (e instanceof AppError)
      return Response.json(
        { success: false, error: { code: e.code, message: e.message } },
        { status: e.status },
      );
    console.error("[POST /api/admin/orders/inbox/ack-alert]", e);
    return serverError();
  }
}
