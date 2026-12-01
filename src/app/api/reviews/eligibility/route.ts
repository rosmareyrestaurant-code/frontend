import { NextRequest } from "next/server";
import { AppError, badRequest, serverError, success } from "@/lib/api-response";
import { getReviewEligibility } from "@/lib/reviews";

export const instant = false;

/** هل يحق لهذا العميل ظهور موديل التقييم بعد أول طلب؟ */
export async function GET(req: NextRequest) {
  try {
    const token = req.nextUrl.searchParams.get("token") ?? "";
    if (token.length < 10) return badRequest("معرّف الطلب غير صالح");

    const result = await getReviewEligibility(token);
    const res = success({
      eligible: result.eligible,
      reason: result.reason ?? null,
      orderNumber: result.orderNumber ?? null,
      customerName: result.customerName ?? null,
    });
    res.headers.set("Cache-Control", "no-store");
    return res;
  } catch (e) {
    if (e instanceof AppError)
      return Response.json({ success: false, error: { code: e.code, message: e.message } }, { status: e.status });
    return serverError();
  }
}
