"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { DEFAULT_LOGO_URL } from "@/data/siteConfig";

const SETTINGS_SAVED_KEY = "rozmaly:settings-saved";

interface BrandContextValue {
  /** شعار المتجر المحفوظ — المصدر الوحيد لكل نسخ <Logo /> */
  logoUrl: string;
  /** يُستدعى بعد حفظ الإعدادات أو الرجوع للتاب لجلب أحدث قيمة */
  refreshLogo: () => void;
}

const BrandContext = createContext<BrandContextValue | null>(null);

/**
 * حالة مشتركة للهوية في root layout.
 * القيمة الأولى بتجي من السيرفر (من StoreSettings) قبل أول رسم، فمفيش وميض،
 * وبتبقى محفوظة أثناء التنقل لأن الـ layout مش بيتعمله remount.
 */
export function BrandProvider({
  initialLogoUrl,
  children,
}: {
  initialLogoUrl: string;
  children: React.ReactNode;
}) {
  // القيمة المحدثة بعد الحفظ؛ لو مفيش، نستخدم قيمة السيرفر من أول رسم
  const [liveLogoUrl, setLiveLogoUrl] = useState<string | null>(null);
  // router.refresh() (زي حفظ الهوية) بيحدّث initialLogoUrl من غير ما نرجع للافتراضي
  const logoUrl = liveLogoUrl || initialLogoUrl;

  const refreshLogo = useCallback(() => {
    void (async () => {
      try {
        const res = await fetch("/api/settings/public", { cache: "no-store" });
        const data = await res.json();
        const url =
          data?.success && typeof data.data?.logoUrl === "string"
            ? data.data.logoUrl.trim()
            : "";
        setLiveLogoUrl(url || DEFAULT_LOGO_URL);
      } catch {
        // فشل الطلب: نحتفظ بالقيمة الحالية بدل إظهار لوجو قديم
      }
    })();
  }, []);

  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === SETTINGS_SAVED_KEY) refreshLogo();
    };
    const onSettingsSaved = () => refreshLogo();
    const onVisible = () => {
      if (document.visibilityState === "visible") refreshLogo();
    };

    window.addEventListener("storage", onStorage);
    window.addEventListener(SETTINGS_SAVED_KEY, onSettingsSaved);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.removeEventListener("storage", onStorage);
      window.removeEventListener(SETTINGS_SAVED_KEY, onSettingsSaved);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [refreshLogo]);

  const value = useMemo(() => ({ logoUrl, refreshLogo }), [logoUrl, refreshLogo]);
  return <BrandContext.Provider value={value}>{children}</BrandContext.Provider>;
}

export function useBrand(): BrandContextValue {
  const context = useContext(BrandContext);
  if (!context) throw new Error("useBrand must be used within BrandProvider");
  return context;
}
