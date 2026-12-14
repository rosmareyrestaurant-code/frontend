import { NextRequest } from "next/server";
import {
  clearSessionCookie,
  getSession,
  isSessionRole,
  type SessionRole,
} from "@/lib/auth";
import { success } from "@/lib/api-response";

export const instant = false;

/**
 * POST /api/admin/auth/logout?role=admin|cashier
 *
 * يمسح كوكي الدور المطلوب فقط، عشان تسجيل خروج الأدمن لا يخرج الكاشير والعكس.
 * لو العميل القديم ما بعتش role، بنمسح دور الجلسة الحالية فقط.
 */
export async function POST(req: NextRequest) {
  const roleParam = req.nextUrl.searchParams.get("role");
  const requestedRole = isSessionRole(roleParam) ? roleParam : undefined;

  if (requestedRole) {
    await clearSessionCookie(requestedRole);
  } else {
    const session = await getSession();
    if (session) {
      const role: SessionRole = isSessionRole(session.role)
        ? session.role
        : "admin";
      await clearSessionCookie(role);
    } else {
      // لا توجد جلسة صالحة إطلاقاً — مسح الكوكيز المنتهية/التالفة فقط
      await clearSessionCookie("admin");
      await clearSessionCookie("cashier");
    }
  }

  return success(null, "تم تسجيل الخروج");
}
