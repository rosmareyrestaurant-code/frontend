import { NextRequest } from "next/server";
import { connectToDatabase } from "@/lib/mongodb";
import { ReviewModel } from "@/models/Review";
import { AppError, getPaginationParams, serverError, success } from "@/lib/api-response";
import { requireAdmin } from "@/lib/auth";
import { toAdminReview } from "@/lib/serialize";

export const instant = false;

const STATUSES = ["pending", "approved", "rejected"] as const;
type ReviewStatusFilter = (typeof STATUSES)[number];

const escapeRegex = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export async function GET(req: NextRequest) {
  try {
    await requireAdmin();
    await connectToDatabase();

    const params = req.nextUrl.searchParams;
    const { page, limit, skip } = getPaginationParams(params);
    const requestedStatus = params.get("status");
    const status = STATUSES.includes(requestedStatus as ReviewStatusFilter)
      ? (requestedStatus as ReviewStatusFilter)
      : null;
    const q = (params.get("q") ?? "").trim();

    const filter: Record<string, unknown> = {};
    if (status) filter.status = status;
    if (q) {
      const pattern = escapeRegex(q);
      filter.$or = [
        { customerName: { $regex: pattern, $options: "i" } },
        { customerPhone: { $regex: pattern } },
        { orderNumber: { $regex: pattern, $options: "i" } },
      ];
    }

    const [reviews, total, pending, approved, rejected] = await Promise.all([
      ReviewModel.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      ReviewModel.countDocuments(filter),
      ReviewModel.countDocuments({ status: "pending" }),
      ReviewModel.countDocuments({ status: "approved" }),
      ReviewModel.countDocuments({ status: "rejected" }),
    ]);

    return success({
      reviews: reviews.map((review) => toAdminReview(review as Parameters<typeof toAdminReview>[0])),
      pagination: { page, limit, total, pages: Math.ceil(total / limit) },
      counts: { pending, approved, rejected },
    });
  } catch (e) {
    if (e instanceof AppError)
      return Response.json({ success: false, error: { code: e.code, message: e.message } }, { status: e.status });
    return serverError();
  }
}
