/**
 * proxy.ts — يحمي مسارات /dashboard من الوصول بدون جلسة أدمن/كاشير.
 * يستخدم Jose مباشرة (Edge-compatible) بدون Mongoose.
 * اسم الدالة `proxy` إلزامي في Next.js 16 (تغيير من `middleware`).
 *
 * جلسة الأدمن وجلسة الكاشير منفصلتان في كوكيز مختلفة:
 *   rozmaly_admin   → دور admin
 *   rozmaly_cashier → دور cashier
 * التحقق هنا optimistic فقط (توقيع/انتهاء)؛ الصلاحيات الحقيقية في Route Handlers.
 */
import { NextRequest, NextResponse } from "next/server";
import { jwtVerify } from "jose";
import { ADMIN_COOKIE_NAME, CASHIER_COOKIE_NAME } from "@/lib/constants";

export const config = {
  matcher: ["/dashboard/:path*"],
};

type Role = "admin" | "cashier";

function normalizeRole(value: unknown): Role {
  return value === "cashier" ? "cashier" : "admin";
}

async function verifyRole(token: string, secret: string): Promise<Role | null> {
  try {
    const { payload } = await jwtVerify(token, new TextEncoder().encode(secret), {
      algorithms: ["HS256"],
    });
    return normalizeRole(payload.role);
  } catch {
    return null;
  }
}

function clearCookie(res: NextResponse, name: string) {
  res.cookies.set(name, "", { path: "/", maxAge: 0 });
}

export async function proxy(req: NextRequest) {
  const path = req.nextUrl.pathname;
  const isCashierAllowedPath =
    path === "/dashboard/orders" ||
    path.startsWith("/dashboard/orders/") ||
    path === "/dashboard/phone-order";

  const secret = process.env.AUTH_SECRET;
  if (!secret) {
    // بدون AUTH_SECRET في الإنتاج: امنع الدخول بدل السماح به
    if (process.env.NODE_ENV === "production") {
      return NextResponse.redirect(new URL("/login", req.url));
    }
    return NextResponse.next();
  }

  const cookies = [
    { name: ADMIN_COOKIE_NAME, token: req.cookies.get(ADMIN_COOKIE_NAME)?.value },
    {
      name: CASHIER_COOKIE_NAME,
      token: req.cookies.get(CASHIER_COOKIE_NAME)?.value,
    },
  ];

  const validRoles = new Set<Role>();
  const invalidCookies: string[] = [];

  for (const { name, token } of cookies) {
    if (!token) continue;
    const role = await verifyRole(token, secret);
    if (role) validRoles.add(role);
    else invalidCookies.push(name);
  }

  const hasAdmin = validRoles.has("admin");
  const hasCashier = validRoles.has("cashier");

  let res: NextResponse;
  if (hasAdmin) {
    res = NextResponse.next();
  } else if (hasCashier) {
    // حساب الكاشير مسموح له بصفحة الطلبات وصفحة طلب تليفون فقط
    res = isCashierAllowedPath
      ? NextResponse.next()
      : NextResponse.redirect(new URL("/dashboard/orders", req.url));
  } else {
    res = NextResponse.redirect(new URL("/login", req.url));
  }

  // امسح فقط الكوكيز التالفة/المنتهية؛ لا تمس الجلسة الصالحة الأخرى
  for (const name of invalidCookies) clearCookie(res, name);
  return res;
}
