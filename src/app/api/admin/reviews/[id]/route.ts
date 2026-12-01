import mongoose from "mongoose";
import { NextRequest } from "next/server";
import { connectToDatabase } from "@/lib/mongodb";
import { ReviewModel } from "@/models/Review";
import { AppError, badRequest, notFound, serverError, success } from "@/lib/api-response";
import { requireAdmin } from "@/lib/auth";
import { toAdminReview } from "@/lib/serialize";
import { revalidateStorefront } from "@/lib/storefront-tags";
import { reviewModerationSchema } from "@/lib/validation";

export const instant = false;

/** موافقة الأدمن أو رفضه للتقييم — التقييمات المرفوضة لا تظهر في المتجر */
export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const admin = await requireAdmin();
    const { id } = await params;
    if (!mongoose.Types.ObjectId.isValid(id)) return notFound("التقييم غير موجود");
    const body = await req.json();
    const parsed = reviewModerationSchema.safeParse(body);
    if (!parsed.success) {
      return badRequest(parsed.error.issues[0]?.message ?? "بيانات غير صحيحة");
    }

    await connectToDatabase();
    const review = await ReviewModel.findByIdAndUpdate(
      id,
      {
        $set: {
          status: parsed.data.status,
          reviewedBy: admin.email,
          reviewedAt: new Date(),
        },
      },
      { new: true },
    ).lean();

    if (!review) return notFound("التقييم غير موجود");

    revalidateStorefront();
    return success(
      toAdminReview(review as Parameters<typeof toAdminReview>[0]),
      parsed.data.status === "approved" ? "تمت الموافقة على التقييم" : "تم رفض التقييم",
    );
  } catch (e) {
    if (e instanceof AppError)
      return Response.json({ success: false, error: { code: e.code, message: e.message } }, { status: e.status });
    return serverError();
  }
}
