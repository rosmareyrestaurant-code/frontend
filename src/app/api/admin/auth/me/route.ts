/**
 * GET /api/admin/auth/me?role=admin|cashier
 * يرجع بيانات الموظف المسجّل دخوله، أو 401 لو ما في جلسة للدور المطلوب.
 *
 * الدور الاختياري بيسمح لكل تاب (أدمن/كاشير) يتحقق من جلسته المستقلة
 * حتى لو الحسابان مفتوحان في نفس المتصفح.
 */
import { NextRequest } from "next/server";
import { connectToDatabase } from "@/lib/mongodb";
import { AdminModel } from "@/models/Admin";
import { success, unauthorized, serverError } from "@/lib/api-response";
import {
  getSession,
  clearSessionCookie,
  isSessionRole,
  type SessionRole,
} from "@/lib/auth";

export const instant = false;
export async function GET(req: NextRequest) {
  try {
    const roleParam = req.nextUrl.searchParams.get("role");
    const preferredRole = isSessionRole(roleParam) ? roleParam : undefined;

    const session = await getSession(preferredRole);
    if (!session) return unauthorized();

    await connectToDatabase();
    const admin = await AdminModel.findById(session.adminId)
      .select("-passwordHash")
      .lean();

    if (!admin || !(admin as { isActive: boolean }).isActive) {
      const role: SessionRole = isSessionRole(session.role)
        ? session.role
        : "admin";
      // امسح كوكي الدور المنتهي فقط — الجلسة الأخرى تفضل شغالة
      await clearSessionCookie(role);
      return unauthorized("الجلسة انتهت، سجّل الدخول مجدداً");
    }

    return success({
      adminId: String(admin._id),
      name: (admin as { name: string }).name,
      email: (admin as { email: string }).email,
      avatar: (admin as { avatar?: string }).avatar ?? "",
      role: (admin as { role: string }).role ?? "admin",
    });
  } catch (e) {
    console.error("[GET /api/admin/auth/me]", e);
    return serverError();
  }
}
