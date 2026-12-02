/**
 * POST /api/admin/print-queue/result
 *
 * نقطتا استخدام:
 *
 * 1. تحديث نسخة واحدة (copy + state):
 *    { orderId, claimId, copy: "kitchen"|"cashier", state: "sent"|"printed" }
 *    → يُحدِّث printKitchenState أو printCashierState فقط.
 *    → لا يُغيِّر النسخة الأخرى.
 *    → لا يُرجع للطابور — الإغلاق الإجمالي يحصل في استدعاء منفصل.
 *
 * 2. إغلاق الطلب بالكامل (status):
 *    { orderId, claimId, status: "printed"|"unconfirmed"|"failed", error? }
 *    → يُحدِّث printState ويُزيل الحجز.
 *    → يُحسب من نتائج النسختين.
 *
 * الحماية:
 *   - claimId لازم يطابق الحجز الحالي (CLAIM_MATCH).
 *   - printed لا تتراجع لـ sent (STATE_PRIORITY).
 */
import { NextRequest } from "next/server";
import { connectToDatabase } from "@/lib/mongodb";
import { OrderModel } from "@/models/Order";
import {
  success,
  badRequest,
  notFound,
  error,
  serverError,
  AppError,
} from "@/lib/api-response";
import { requireStaff } from "@/lib/auth";
import { toAdminOrder } from "@/lib/serialize";
import { printResultSchema } from "@/lib/validation";
import {
  PRINT_RETRY_DELAY_MS,
  PRINT_UNCONFIRMED_PREFIX,
} from "@/lib/print-queue";
import type { PrintCopyState } from "@/types/admin";

export const instant = false;

/** أولوية الحالات — printed أعلى من sent، أعلى من pending */
const STATE_PRIORITY: Record<PrintCopyState, number> = {
  pending: 0,
  sent: 1,
  printed: 2,
};

const CLAIM_MATCH = (orderId: string, claimId: string) => ({
  _id: orderId,
  printClaimId: claimId,
  printState: "processing" as const,
});

const CLEAR_CLAIM = {
  printClaimId: "",
  printClaimedAt: null,
  printClaimedBy: "",
};

export async function POST(req: NextRequest) {
  try {
    const session = await requireStaff();

    const body = await req.json().catch(() => null);
    const parsed = printResultSchema.safeParse(body);
    if (!parsed.success) {
      return badRequest(parsed.error.issues[0]?.message ?? "بيانات غير صحيحة");
    }

    await connectToDatabase();
    const { orderId, claimId, copy, state, status, error: printError } = parsed.data;
    const now = new Date();

    // ─── مسار 1: تحديث نسخة واحدة ────────────────────────────────────
    if (copy !== undefined && state !== undefined) {
      const field =
        copy === "kitchen" ? "printKitchenState" : "printCashierState";

      // نقرأ الحالة الحالية أولاً لمنع التراجع (printed لا تعود sent)
      const current = await OrderModel.findOne(
        CLAIM_MATCH(orderId, claimId),
      )
        .select({ printKitchenState: 1, printCashierState: 1 })
        .lean();

      if (!current) {
        const exists = await OrderModel.exists({ _id: orderId });
        if (!exists) return notFound("الطلب غير موجود");
        return error(
          "CLAIM_LOST",
          "انتهت صلاحية الحجز أو استُعيد من جهاز آخر",
          409,
        );
      }

      const currentState =
        (copy === "kitchen"
          ? current.printKitchenState
          : current.printCashierState) as PrintCopyState | undefined ?? "pending";

      // لا تتراجع من printed إلى sent
      if (STATE_PRIORITY[state] <= STATE_PRIORITY[currentState]) {
        // الحالة محمية — نرجع النجاح بدون تعديل
        const unchanged = await OrderModel.findById(orderId).lean();
        if (!unchanged) return notFound("الطلب غير موجود");
        return success(
          toAdminOrder(unchanged as Parameters<typeof toAdminOrder>[0]),
          "الحالة محمية — لا تعديل",
        );
      }

      const updated = await OrderModel.findOneAndUpdate(
        CLAIM_MATCH(orderId, claimId),
        { $set: { [field]: state } },
        { returnDocument: "after" },
      ).lean();

      if (!updated) return error("CLAIM_LOST", "انتهت صلاحية الحجز", 409);

      return success(
        toAdminOrder(updated as Parameters<typeof toAdminOrder>[0]),
        `تم تسجيل ${copy === "kitchen" ? "المطبخ" : "الكاشير"} كـ ${state}`,
      );
    }

    // ─── مسار 2: إغلاق الطلب بالكامل ─────────────────────────────────
    if (status === undefined) {
      return badRequest("يجب تحديد copy أو status");
    }

    const set =
      status === "printed"
        ? {
            printState: "printed" as const,
            printedAt: now,
            printedBy: session.adminId,
            printLastError: "",
            printNextAttemptAt: null,
            ...CLEAR_CLAIM,
          }
        : status === "unconfirmed"
          ? {
              printState: "unconfirmed" as const,
              printLastError: printError?.startsWith(PRINT_UNCONFIRMED_PREFIX)
                ? printError
                : `${PRINT_UNCONFIRMED_PREFIX} ${
                    printError || "أُرسل أمر طباعة ولم تصل إشارة انتهاء الواجهة"
                  }`,
              printNextAttemptAt: null,
              ...CLEAR_CLAIM,
            }
          : {
              printState: "failed" as const,
              printLastError: printError || "فشلت الطباعة على جهاز الكاشير",
              printNextAttemptAt: new Date(now.getTime() + PRINT_RETRY_DELAY_MS),
              ...CLEAR_CLAIM,
            };

    const updated = await OrderModel.findOneAndUpdate(
      CLAIM_MATCH(orderId, claimId),
      { $set: set },
      { returnDocument: "after" },
    ).lean();

    if (!updated) {
      const exists = await OrderModel.exists({ _id: orderId });
      if (!exists) return notFound("الطلب غير موجود");
      return error(
        "CLAIM_LOST",
        "انتهت صلاحية حجز الطباعة — راجع حالة الطلب وجرّب تاني",
        409,
      );
    }

    return success(
      toAdminOrder(updated as Parameters<typeof toAdminOrder>[0]),
      status === "printed"
        ? "تم تسجيل الطباعة"
        : status === "unconfirmed"
          ? "تم تسجيل الطباعة كغير مؤكدة"
          : "تم تسجيل فشل الطباعة",
    );
  } catch (e) {
    if (e instanceof AppError)
      return Response.json(
        { success: false, error: { code: e.code, message: e.message } },
        { status: e.status },
      );
    console.error("[POST /api/admin/print-queue/result]", e);
    return serverError();
  }
}
