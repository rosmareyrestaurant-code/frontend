"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";
import { usePathname, useRouter } from "next/navigation";
import {
  clearAllAuthFlags,
  getTabRole,
  isRecentLogout,
  signInAdmin,
  signOutAdmin,
  useAdminAuth,
  type AuthRole,
} from "@/hooks/useAdminAuth";

const subscribeHydration = () => () => {};
const getClientSnapshot = () => true;
const getServerSnapshot = () => false;
/** فحص دوري لاكتشاف انتهاء الجلسة أثناء فتح الصفحة */
const SESSION_CHECK_INTERVAL_MS = 60_000;

function asAuthRole(value: unknown): AuthRole | null {
  return value === "admin" || value === "cashier" ? value : null;
}

/** بوابة الداش بورد: أي زائر غير مسجّل دخول يتحوّل لصفحة اللوجن أولاً */
export function AdminGuard({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const signedIn = useAdminAuth();
  const redirecting = useRef(false);
  const hydrated = useSyncExternalStore(
    subscribeHydration,
    getClientSnapshot,
    getServerSnapshot,
  );

  useEffect(() => {
    if (hydrated && !signedIn && !isRecentLogout() && !redirecting.current) {
      redirecting.current = true;
      router.replace("/login");
    }
  }, [hydrated, signedIn, router]);

  useEffect(() => {
    if (!hydrated || !signedIn) return;

    let cancelled = false;

    const checkSession = async () => {
      // دور التاب مهم: بيخلي كل تاب يتحقق من جلسته هو فقط
      const tabRole = getTabRole();
      const preferred = asAuthRole(tabRole);
      const query = preferred ? `?role=${preferred}` : "";

      try {
        const res = await fetch(`/api/admin/auth/me${query}`, {
          cache: "no-store",
        });
        if (cancelled) return;

        // 401 فقط = الجلسة انتهت/غير صالحة فعلاً.
        // أي خطأ شبكة أو 5xx لا يسجّل خروج.
        if (res.status === 401) {
          if (preferred) signOutAdmin(preferred);
          else clearAllAuthFlags();
          router.replace("/login");
          return;
        }
        if (!res.ok) return;

        const data = await res.json().catch(() => null);
        if (cancelled || !data?.success) return;

        const role = asAuthRole(data.data?.role);
        if (!role) return;

        // تاب جديد من غير دور محفوظ: نثبّت الدور اللي السيرفر رجّعه
        if (!preferred) signInAdmin(role);

        // حماية إضافية لو الدور اتغيّر بعد إنشاء الجلسة: الكاشير ميشوفش غير الطلبات وطلب تليفون
        if (
          role === "cashier" &&
          pathname !== "/dashboard/orders" &&
          pathname !== "/dashboard/phone-order"
        ) {
          router.replace("/dashboard/orders");
        }
      } catch {
        /* الشبكة قطعت لحظياً — لا نسجّل خروج */
      }
    };

    void checkSession();

    const interval = window.setInterval(
      checkSession,
      SESSION_CHECK_INTERVAL_MS,
    );
    const onVisibility = () => {
      if (document.visibilityState === "visible") void checkSession();
    };
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      cancelled = true;
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [hydrated, signedIn, pathname, router]);

  if (!hydrated || !signedIn) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--color-page-background)] text-sm text-[var(--color-text-muted)]">
        جاري التحقق من الجلسة...
      </div>
    );
  }

  return <>{children}</>;
}
