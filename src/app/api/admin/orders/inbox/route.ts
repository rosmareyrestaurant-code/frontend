import { NextRequest } from "next/server";
import { connectToDatabase } from "@/lib/mongodb";
import { OrderModel } from "@/models/Order";
import { success, serverError, AppError } from "@/lib/api-response";
import { requireStaff } from "@/lib/auth";
import { toAdminOrder } from "@/lib/serialize";
import { hasUnansweredExpired } from "@/lib/incoming-order-alerts";

export const instant = false;

export async function GET(_req: NextRequest) {
  try {
    await requireStaff();
    await connectToDatabase();

    const now = new Date();
    const [pendingRaw, rejectedRaw, reopenedRaw, acceptedPendingPrintRaw] = await Promise.all([
      OrderModel.find({ cashierDecision: "pending", orderStatus: { $ne: "cancelled" } })
        .sort({ createdAt: 1 })
        .limit(100)
        .lean(),
      OrderModel.find({ cashierDecision: "rejected", orderStatus: { $ne: "cancelled" } })
        .sort({ cashierDecisionAt: -1, createdAt: -1 })
        .limit(100)
        .lean(),
      OrderModel.find({ cashierDecision: "reopened", orderStatus: { $ne: "cancelled" } })
        .sort({ cashierDecisionAt: -1, createdAt: -1 })
        .limit(100)
        .lean(),
      OrderModel.find({
        cashierDecision: "accepted",
        orderStatus: { $ne: "cancelled" },
        printState: { $in: ["pending", "processing", "failed", "unconfirmed"] },
      })
        .sort({ cashierDecisionAt: -1, createdAt: -1 })
        .limit(100)
        .lean(),
    ]);

    const pending = pendingRaw.map((o) => toAdminOrder(o as Parameters<typeof toAdminOrder>[0]));
    const unansweredExpired = pending.filter((o) => {
      const created = new Date(o.createdAt);
      return hasUnansweredExpired(created, (o.cashierAlert as unknown as Record<string, unknown>) ?? null, now);
    });
    const incoming = pending.filter((o) => !unansweredExpired.some((x) => x.id === o.id));

    const res = success({
      incoming,
      unansweredExpired,
      rejected: rejectedRaw.map((o) => toAdminOrder(o as Parameters<typeof toAdminOrder>[0])),
      reopened: reopenedRaw.map((o) => toAdminOrder(o as Parameters<typeof toAdminOrder>[0])),
      acceptedPendingPrint: acceptedPendingPrintRaw.map((o) => toAdminOrder(o as Parameters<typeof toAdminOrder>[0])),
      serverTime: now.toISOString(),
    });
    res.headers.set("Cache-Control", "no-store");
    return res;
  } catch (e) {
    if (e instanceof AppError)
      return Response.json(
        { success: false, error: { code: e.code, message: e.message } },
        { status: e.status },
      );
    console.error("[GET /api/admin/orders/inbox]", e);
    return serverError();
  }
}
