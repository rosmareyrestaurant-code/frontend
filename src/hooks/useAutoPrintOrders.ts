"use client";

import { useCallback, useEffect, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import type { AdminOrder } from "@/types/admin";
import { printOrderFromQueue } from "@/lib/print-queue-client";
import { NEW_ORDERS_EVENT } from "@/hooks/useNewOrders";

const AUTO_PRINT_KEY = "rozmaly_autoprint";
const AUTO_PRINT_EVENT = "rozmaly:autoprint";

/** الفحص الدوري بيشتغل على أي صفحة داخل لوحة التحكم */
const POLL_INTERVAL_MS = 10_000;
/** أول فحص بعد فتح الصفحة — تأخير بسيط عشان ما يزاحمش تحميل الجدول */
const FIRST_POLL_DELAY_MS = 3_000;
/** أقصى عدد طلبات per دورة (تُطبع واحد ورا التاني) */
const BATCH_LIMIT = 5;

export function readAutoPrint(): boolean {
  if (typeof window === "undefined") return true;
  try {
    return window.localStorage.getItem(AUTO_PRINT_KEY) !== "0";
  } catch {
    return true;
  }
}

export function setAutoPrint(enabled: boolean) {
  try {
    window.localStorage.setItem(AUTO_PRINT_KEY, enabled ? "1" : "0");
    window.dispatchEvent(new Event(AUTO_PRINT_EVENT));
  } catch {
    /* ignore */
  }
}

function subscribe(onChange: () => void) {
  window.addEventListener(AUTO_PRINT_EVENT, onChange);
  const onStorage = (e: StorageEvent) => {
    if (e.key === AUTO_PRINT_KEY) onChange();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(AUTO_PRINT_EVENT, onChange);
    window.removeEventListener("storage", onStorage);
  };
}

/** إعداد الطباعة التلقائية على الجهاز ده */
export function useAutoPrintSetting() {
  const enabled = useSyncExternalStore(subscribe, readAutoPrint, () => true);
  const toggle = useCallback(() => setAutoPrint(!readAutoPrint()), []);
  return { enabled, toggle, setEnabled: setAutoPrint };
}

function isAdminPath(pathname: string | null): boolean {
  return (
    pathname === "/dashboard" || (pathname?.startsWith("/dashboard/") ?? false)
  );
}

/**
 * طابور الطباعة التلقائية: كل 10 ثواني وأي صفحة داخل لوحة التحكم مفتوحة
 * بنسأل السيرفر عن الطلبات المستحقة، ونحجز كل طلب حجز ذري قبل طباعته.
 * - مفيش أكتر من timer واحد ولا طلبين متزامنين (inFlight + for loop).
 * - لو الشبكة قطعت، الدورة الجاية بتكمّل من نفس حالة الـ DB (مفيش فقدان).
 * - بيقف فوراً عند مغادرة الصفحة أو تسجيل الخروج أو قفل التoggle.
 */
export function useAutoPrintOrders() {
  /*
   * لا نعتمد على visibilityState في الجدولة: التاب المخفي بيخنق المؤقت وبيتجمّد
   * بعد شوية، لكن أول ما المتصفح يسمح بدورة بنطبع. الحل الجذري إن التاب ما
   * يتجمّدش (Memory Saver exception) أو تشغيل وكيل طباعة محلي مستقل عن المتصفح.
   */
  const pathname = usePathname();
  const { enabled } = useAutoPrintSetting();

  useEffect(() => {
    if (!enabled || !isAdminPath(pathname)) return;

    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let watchdog: ReturnType<typeof setInterval> | null = null;
    let inFlight = false;
    let inFlightSince = 0;
    let lastTickAt = Date.now();

    const tick = async (force = false) => {
      if (cancelled) return;
      // حماية من fetch معلّق (مثلاً بعد سكون الشبكة/اللاب توب): ما نسيبش
      // inFlight يفضل true للأبد فيموت الطابور لحد إعادة تحميل الصفحة.
      if (inFlight && Date.now() - inFlightSince < 30_000) return;
      if (inFlight && !force) return;

      // لا نرجع بسبب visibilityState: لما الكاشير يقلب على نظام تاني بيخنق
      // المتصفح المؤقت أو يجمّده، والرجوع للمتصفح كان هو اللي بيشغّل الطباعة.
      // نسيب الدورة شغالة عشان تطبع حتى وهي في الخلفية (بحدود المتصفح).
      inFlight = true;
      inFlightSince = Date.now();
      const controller = new AbortController();
      const fetchTimeout = setTimeout(() => controller.abort(), 15_000);
      try {
        const res = await fetch(`/api/admin/print-queue?limit=${BATCH_LIMIT}`, {
          cache: "no-store",
          signal: controller.signal,
        });
        if (!res.ok) return;
        const d = await res.json();
        if (!d?.success) return;

        const due = (d.data.orders ?? []) as AdminOrder[];
        for (const order of due) {
          // التوقف فوراً لو الtoggle اتقفل أو الصفحة اتقفلت
          if (cancelled) break;
          try {
            await printOrderFromQueue(order.id);
          } catch {
            /* لو طلب واحد فشل، نكمل الباقي في نفس الدورة */
          }
          // فاصل صغير بين الإيصالات عشان ما يتداخلوش في الطابعة
          await new Promise((resolve) => setTimeout(resolve, 700));
        }
      } catch {
        /* الشبكة قطعت/الطلب اتعلّق وانتهت مهلته — الدورة الجاية هتحاول من نفس الـ DB */
      } finally {
        clearTimeout(fetchTimeout);
        lastTickAt = Date.now();
        inFlight = false;
      }
    };

    const schedule = (delay: number) => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(async () => {
        try {
          await tick();
        } finally {
          if (!cancelled) schedule(POLL_INTERVAL_MS);
        }
      }, delay);
    };

    schedule(FIRST_POLL_DELAY_MS);

    // Watchdog: لو التاب اتجمّد/اتخنق ورجع، أو الحلقة ماتت لأي سبب،
    // نفحص الطابور فوراً بدل انتظار دورة عادية.
    watchdog = setInterval(() => {
      if (cancelled) return;
      if (Date.now() - lastTickAt > POLL_INTERVAL_MS * 3) {
        void tick(true);
      }
    }, 15_000);

    // لما المستخدم يرجع للتاب/الشاشة/النت نفحص فوراً بدل ما نستنى الدورة الجاية
    const onWake = () => { void tick(true); };
    const onVisibility = () => {
      if (document.visibilityState === "visible") void tick(true);
    };
    // طلب جديد وصل للوحة التحكم — نطبعه فوراً بدل ما نستنى الدورة الجاية
    const onNewOrders = () => { void tick(true); };

    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("focus", onWake);
    window.addEventListener("online", onWake);
    window.addEventListener("pageshow", onWake);
    window.addEventListener(NEW_ORDERS_EVENT, onNewOrders);

    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
      if (watchdog) clearInterval(watchdog);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("focus", onWake);
      window.removeEventListener("online", onWake);
      window.removeEventListener("pageshow", onWake);
      window.removeEventListener(NEW_ORDERS_EVENT, onNewOrders);
    };
  }, [pathname, enabled]);
}
