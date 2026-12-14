/**
 * مصادقة الموظفين (أدمن/كاشير): جلسة JWT موقّعة داخل HttpOnly Cookie.
 * لكل دور كوكي مستقل، والصلاحيات الحقيقية تُتحقق من قاعدة البيانات.
 */
import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";
import bcrypt from "bcryptjs";
import {
  ADMIN_COOKIE_NAME,
  CASHIER_COOKIE_NAME,
  SESSION_MAX_AGE,
} from "./constants";
import { AppError } from "./api-response";
import { connectToDatabase } from "./mongodb";

const COOKIE_OPTIONS = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax" as const,
  path: "/",
  maxAge: SESSION_MAX_AGE,
};

function getAuthSecret(): Uint8Array {
  const secret = process.env.AUTH_SECRET;
  if (!secret) {
    throw new AppError(
      "SERVER_ERROR",
      "AUTH_SECRET غير مضبوط على السيرفر",
      500,
    );
  }
  return new TextEncoder().encode(secret);
}

export interface AdminSession {
  adminId: string;
  email: string;
  role: string;
}

export type SessionRole = "admin" | "cashier";

export function isSessionRole(value: unknown): value is SessionRole {
  return value === "admin" || value === "cashier";
}

/** كل دور له كوكي مستقل — جلسة الأدمن لا تستبدل جلسة الكاشير والعكس */
const ROLE_COOKIE_NAMES: Record<SessionRole, string> = {
  admin: ADMIN_COOKIE_NAME,
  cashier: CASHIER_COOKIE_NAME,
};

function otherRole(role: SessionRole): SessionRole {
  return role === "admin" ? "cashier" : "admin";
}

function sessionRole(session: AdminSession): SessionRole {
  return isSessionRole(session.role) ? session.role : "admin";
}

/** يشfusc كلمة المرور باستخدام bcrypt */
export async function hashPassword(plain: string): Promise<string> {
  return bcrypt.hash(plain, 10);
}

/** يتحقق من كلمة المرور مقابل الـ hash */
export async function verifyPassword(
  plain: string,
  hash: string,
): Promise<boolean> {
  return bcrypt.compare(plain, hash);
}

/** ينشئ توكن الجلسة الموقّع */
export async function signSession(payload: AdminSession): Promise<string> {
  return new SignJWT({ ...payload })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${SESSION_MAX_AGE}s`)
    .sign(getAuthSecret());
}

/** يتحقق من توكن الجلسة ويرجع الحمولة أو null */
export async function verifySession(
  token: string,
): Promise<AdminSession | null> {
  try {
    const { payload } = await jwtVerify(token, getAuthSecret(), {
      algorithms: ["HS256"],
    });
    if (
      typeof payload.adminId !== "string" ||
      typeof payload.email !== "string"
    ) {
      return null;
    }
    return {
      adminId: payload.adminId,
      email: payload.email,
      role: typeof payload.role === "string" ? payload.role : "admin",
    };
  } catch {
    return null;
  }
}

/**
 * يقرأ الجلسة من الكوكي الحالي (أو null).
 * - بدون preferredRole: يجرّب جلسة الأدمن أولاً ثم الكاشير.
 * - مع preferredRole: يقرأ كوكي الدور المطلوب فقط (مع ترحيل التوكن القديم
 *   لو كان محفوظاً في الكوكي الآخر بنفس الدور).
 */
export async function getSession(
  preferredRole?: SessionRole,
): Promise<AdminSession | null> {
  const store = await cookies();
  const cookieNames = preferredRole
    ? [ROLE_COOKIE_NAMES[preferredRole], ROLE_COOKIE_NAMES[otherRole(preferredRole)]]
    : [ROLE_COOKIE_NAMES.admin, ROLE_COOKIE_NAMES.cashier];

  for (const name of cookieNames) {
    const token = store.get(name)?.value;
    if (!token) continue;
    const session = await verifySession(token);
    if (!session) continue;
    if (preferredRole && sessionRole(session) !== preferredRole) continue;
    return session;
  }
  return null;
}

/**
 * يضبط كوكي جلسة الدور المحدد فقط (يُستدعى داخل Route Handler).
 * - جلسة الأدمن والكاشير منفصلتان: تسجيل دخول دور لا يمس كوكي الدور الآخر.
 * - لو فيه توكن قديم لنفس الدور في الكوكي الآخر (ترحيل من التصميم المشترك)،
 *   بنمسحه عشان كل دور يبقى له كوكي واحد.
 */
export async function setSessionCookie(
  token: string,
  role: SessionRole,
): Promise<void> {
  const store = await cookies();
  const target = ROLE_COOKIE_NAMES[role];
  store.set(target, token, COOKIE_OPTIONS);

  const legacyName = ROLE_COOKIE_NAMES[otherRole(role)];
  const legacyToken = store.get(legacyName)?.value;
  if (legacyToken) {
    const legacySession = await verifySession(legacyToken);
    if (legacySession && sessionRole(legacySession) === role) {
      store.set(legacyName, "", { path: "/", maxAge: 0 });
    }
  }
}

/**
 * يحذف كوكي جلسة الدور المحدد فقط (يُستدعى داخل Route Handler).
 * لا يمس جلسة الدور الآخر حتى لو كانت في نفس المتصفح.
 */
export async function clearSessionCookie(role: SessionRole): Promise<void> {
  const store = await cookies();
  store.set(ROLE_COOKIE_NAMES[role], "", { path: "/", maxAge: 0 });

  // ترحيل: قد يحمل الكوكي الآخر توكن نفس الدور.
  const legacyName = ROLE_COOKIE_NAMES[otherRole(role)];
  const legacyToken = store.get(legacyName)?.value;
  if (legacyToken) {
    const legacySession = await verifySession(legacyToken);
    if (legacySession && sessionRole(legacySession) === role) {
      store.set(legacyName, "", { path: "/", maxAge: 0 });
    }
  }
}

/** شكل الأدمن بعد التحقق (بدون كلمة المرور) */
export interface AdminLean {
  _id: string;
  name: string;
  email: string;
  role: string;
  isActive: boolean;
}

/**
 * تحقق إضافي أن الحساب ما زال فعّالاً (بدون كشف تفاصيل حساسة).
 * لو الحساب المحذوف/الموقوف، يمسح كوكي الدور ده فقط ويرمي 401.
 */
async function verifyActiveSession(session: AdminSession): Promise<AdminSession> {
  await connectToDatabase();
  const { AdminModel } = await import("@/models");
  const admin = await AdminModel.findById(session.adminId).lean();
  if (!admin || !admin.isActive) {
    await clearSessionCookie(sessionRole(session));
    throw new AppError(
      "UNAUTHORIZED",
      "الجلسة غير صالحة، سجّل الدخول مجدداً",
      401,
    );
  }
  const { email, role } = admin as unknown as { email: string; role?: string };
  return {
    adminId: session.adminId,
    email,
    role: role || "admin",
  };
}

/**
 * يتأكد من وجود جلسة موظف صالحة وفعّالة (مدير أو كاشير).
 * يُرمى AppError(401) لو لا توجد جلسة أو الحساب غير فعّال.
 */
export async function requireStaff(): Promise<AdminSession> {
  const session = await getSession();
  if (!session) {
    throw new AppError("UNAUTHORIZED", "يجب تسجيل الدخول للوصول", 401);
  }
  return verifyActiveSession(session);
}

/**
 * نفس التحقق لكن للمدير فقط — بيانات إدارة المتجر مش متاحة لحساب الكاشير.
 * - لا جلسة إطلاقاً → 401
 * - فيه جلسة كاشير فقط → 403
 * يُستدعى في بداية Route Handler محمي.
 */
export async function requireAdmin(): Promise<AdminSession> {
  const session = await getSession("admin");
  if (!session) {
    const anySession = await getSession();
    if (anySession) {
      throw new AppError("FORBIDDEN", "هذه الصفحة متاحة للمدير فقط", 403);
    }
    throw new AppError("UNAUTHORIZED", "يجب تسجيل الدخول للوصول", 401);
  }
  const active = await verifyActiveSession(session);
  // الدور في قاعدة البيانات هو المرجع النهائي حتى لو التوكن قديم
  if (active.role !== "admin") {
    throw new AppError("FORBIDDEN", "هذه الصفحة متاحة للمدير فقط", 403);
  }
  return active;
}
