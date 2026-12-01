import { NextRequest } from "next/server";
import { connectToDatabase } from "@/lib/mongodb";
import { ReviewModel } from "@/models/Review";
import { OrderModel } from "@/models/Order";
import {
  AppError,
  badRequest,
  conflict,
  notFound,
  serverError,
  success,
} from "@/lib/api-response";
import { clientIp, rateLimitOrThrow } from "@/lib/rate-limit";
import { createReviewSchema } from "@/lib/validation";
import { toPublicReview } from "@/lib/serialize";
import { getReviewEligibility } from "@/lib/reviews";

export const instant = false;

/** التقييمات المعتمدة فقط — تُقرأ فوراً حتى تظهر موافقة الأدمن مباشرة */
export async function GET() {
  try {
    await connectToDatabase();
    const reviews = await ReviewModel.find({ status: "approved" })
      .sort({ createdAt: -1 })
      .limit(30)
      .lean();
    const res = success(
      reviews.map((review) => toPublicReview(review as Parameters<typeof toPublicReview>[0])),
    );
    res.headers.set("Cache-Control", "no-store");
    return res;
  } catch (e) {
    if (e instanceof AppError)
      return Response.json({ success: false, error: { code: e.code, message: e.message } }, { status: e.status });
    return serverError();
  }
}

export async function POST(req: NextRequest) {
  try {
    rateLimitOrThrow(`review:${clientIp(req)}`, 5, 60_000);

    const body = await req.json();
    const parsed = createReviewSchema.safeParse(body);
    if (!parsed.success) {
      return badRequest(parsed.error.issues[0]?.message ?? "بيانات غير صحيحة");
    }

    const eligibility = await getReviewEligibility(parsed.data.accessToken);
    if (!eligibility.eligible) {
      if (eligibility.reason === "already_reviewed") return conflict("تم إرسال تقييمك من قبل، شكراً لك");
      if (eligibility.reason === "cancelled") return badRequest("لا يمكن تقييم طلب ملغي");
      if (eligibility.reason === "not_first_order") return badRequest("يمكن تقييم أول طلب فقط");
      return notFound("الطلب غير موجود");
    }

    await connectToDatabase();
    const order = await OrderModel.findOne({ accessToken: parsed.data.accessToken })
      .select("_id customerPhone")
      .lean();
    if (!order) return notFound("الطلب غير موجود");

    const review = await ReviewModel.create({
      orderId: order._id,
      orderNumber: eligibility.orderNumber,
      accessToken: parsed.data.accessToken,
      customerPhone: order.customerPhone,
      customerName: eligibility.customerName ?? "",
      rating: parsed.data.rating,
      comment: parsed.data.comment,
    });

    return success(
      toPublicReview(review.toObject() as Parameters<typeof toPublicReview>[0]),
      "تم إرسال تقييمك — شكراً لك، سيظهر بعد مراجعته",
      201,
    );
  } catch (e) {
    if (e instanceof AppError)
      return Response.json({ success: false, error: { code: e.code, message: e.message } }, { status: e.status });
    // تقييم مكرر لنفس الطلب/العميل
    if (e && typeof e === "object" && "code" in e && (e as { code?: number }).code === 11000) {
      return conflict("تم إرسال تقييمك من قبل، شكراً لك");
    }
    return serverError();
  }
}
