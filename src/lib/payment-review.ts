/**
 * قواعد مراجعة الدفع اليدوي (فودافون كاش / إنستاباي).
 * قرار الدفع مستقل تماماً عن حالة الطلب: تسجيل الدفع لا يغيّر حالة الطلب،
 * وإلغاء الطلب لا يغيّر حالة الدفع.
 */
import type { PaymentReviewDecision } from "@/types/admin";

export function isOnlinePaymentMethod(method: string | null | undefined): boolean {
  return method === "vodafone_cash" || method === "instapay";
}

/** القيم القديمة المحفوظة تُعتبر مؤكدة للتوافق مع الطلبات القديمة */
export function isPaymentVerified(status: string | null | undefined): boolean {
  return status === "verified" || status === "paid";
}

type ReviewOrder = {
  paymentStatus?: string | null;
  paymentVerification?: {
    decision?: string | null;
    reviewedBy?: string | null;
    reviewedByName?: string | null;
    reviewedAt?: Date | string | null;
  } | null;
};

/** القرار الفعلي للدفع: قرار المراجعة الجديد أو القيم القديمة التوافقية */
export function getPaymentDecision(order: ReviewOrder): PaymentReviewDecision {
  const decision = order.paymentVerification?.decision;
  if (decision === "paid" || decision === "unpaid") return decision;
  if (isPaymentVerified(order.paymentStatus)) return "paid";
  if (order.paymentStatus === "unpaid" || order.paymentStatus === "rejected") {
    return "unpaid";
  }
  return "pending";
}

export function isPaymentConfirmed(order: ReviewOrder): boolean {
  return getPaymentDecision(order) === "paid";
}
