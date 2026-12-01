/**
 * منطق الأهلية المشترك: التقييم متاح فقط بعد أول طلب للعميل، ولمرة واحدة،
 * وباستخدام رمز ملكية الطلب (accessToken) كإثبات أن الطلب فعلاً له.
 * نفس الدالة تُستخدم في واجهة الموديل وفي الـ POST حتى لا يختلف القراران.
 */
import { connectToDatabase } from "@/lib/mongodb";
import { OrderModel } from "@/models/Order";
import { ReviewModel } from "@/models/Review";

export type ReviewEligibilityReason =
  | "not_found"
  | "cancelled"
  | "not_first_order"
  | "already_reviewed";

export interface ReviewEligibilityResult {
  eligible: boolean;
  reason?: ReviewEligibilityReason;
  orderNumber?: string;
  customerName?: string;
}

interface OrderForReview {
  _id: { toString(): string };
  orderNumber: string;
  customerName: string;
  customerPhone: string;
  orderStatus?: string;
}

export async function getReviewEligibility(
  token: string,
): Promise<ReviewEligibilityResult> {
  if (!token || token.length < 10) return { eligible: false, reason: "not_found" };

  await connectToDatabase();

  const order = (await OrderModel.findOne({ accessToken: token })
    .select("orderNumber customerName customerPhone orderStatus")
    .lean()) as unknown as OrderForReview | null;

  if (!order) return { eligible: false, reason: "not_found" };
  if (order.orderStatus === "cancelled") return { eligible: false, reason: "cancelled" };

  // أقدم طلب لهذا الهاتف هو «أول طلب» — التقييم مرتبط به فقط.
  const firstOrder = (await OrderModel.findOne({ customerPhone: order.customerPhone })
    .sort({ createdAt: 1, _id: 1 })
    .select("_id")
    .lean()) as unknown as { _id: { toString(): string } } | null;

  if (!firstOrder || String(firstOrder._id) !== String(order._id)) {
    return { eligible: false, reason: "not_first_order" };
  }

  const alreadyReviewed = await ReviewModel.exists({ customerPhone: order.customerPhone });
  if (alreadyReviewed) return { eligible: false, reason: "already_reviewed" };

  return {
    eligible: true,
    orderNumber: order.orderNumber,
    customerName: order.customerName,
  };
}
