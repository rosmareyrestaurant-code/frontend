"use client";

/**
 * دورة الطباعة من المتصفح: حجز ذري → طباعة نسخة المطبخ → طباعة نسخة الكاشير → تسجيل النتيجة.
 * كل الطباعة (تلقائية أو يدوية) بتمر من هنا، فالطلب الواحد مستحيل
 * يتحجز مرتين في نفس الوقت من جهازين.
 *
 * التسلسل الآمن:
 *   1. POST /claim                           ← حجز ذري
 *   2. POST /result { copy:"kitchen", state:"sent" } keepalive ← قبل print() مباشرة
 *   3. win.print() [kitchen]
 *   4. afterprint/timeout → POST /result { copy:"kitchen", state:"printed"|"sent" }
 *   5. لو kitchen لم تفشل (sent أو printed):
 *      POST /result { copy:"cashier", state:"sent" } keepalive
 *      win.print() [cashier]
 *      afterprint/timeout → POST /result { copy:"cashier", state:"printed"|"sent" }
 *   6. POST /result { status: "printed"|"unconfirmed"|"failed" } ← إغلاق الطلب
 */
import type { AdminOrder, PrintCopyState } from "@/types/admin";
import { printReceiptInFrame, buildKitchenHtml, buildCashierHtml } from "@/lib/receipt";
import {
  PRINT_ABORTED_BEFORE_PRINT_MESSAGE,
  PRINT_UNCONFIRMED_MESSAGE,
} from "@/lib/print-queue";

/** بيتنشر بعد أي تغيير في حالة الطباعة عشان صفحة الطلبات تحدّث نفسها */
export const PRINT_STATE_EVENT = "rosemary:print-state";

export interface PrintRunResult {
  /** printed = وصل afterprint؛ unconfirmed = أُرسل print() بلا إشارة انتهاء */
  status: "printed" | "unconfirmed" | "failed" | "skipped";
  message?: string;
  order?: AdminOrder;
}

type AttemptPhase = "preparing" | "printing" | "printed" | "finalized";
type AttemptStatus = "printed" | "unconfirmed" | "failed";

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function postJson(url: string, body: unknown, keepalive = false) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15_000);
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      // نتيجة الطباعة لازم توصل حتى لو الكاشير قفل التاب بعد ما الورق طلع.
      keepalive,
      signal: controller.signal,
    });
    const data = await res.json().catch(() => null);
    return { res, data };
  } finally {
    clearTimeout(timeout);
  }
}

function notifyUi() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(PRINT_STATE_EVENT));
  }
}

async function fetchOrderState(orderId: string): Promise<AdminOrder | null> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10_000);
  try {
    return await (async () => {
      const res = await fetch(`/api/admin/orders/${orderId}`, {
        cache: "no-store",
        signal: controller.signal,
      });
      const d = await res.json();
      return d?.success ? (d.data as AdminOrder) : null;
    })();
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * يُرسل تحديث حالة نسخة واحدة (kitchen أو cashier) بـ keepalive=true.
 * يُستدعى مرتين لكل طلب — مرة قبل print() بـ state="sent"،
 * ومرة بعد afterprint/timeout بـ state="printed".
 * الفشل الشبكي لا يوقف الطباعة — الحالة تبقى "sent" في الـ DB.
 */
async function recordCopyState(
  orderId: string,
  claimId: string,
  copy: "kitchen" | "cashier",
  state: PrintCopyState,
): Promise<void> {
  try {
    await postJson(
      "/api/admin/print-queue/result",
      { orderId, claimId, copy, state },
      true, // keepalive — يصل حتى لو أُغلق التبويب
    );
  } catch {
    /* فشل شبكي — الطباعة تكمل، الحالة ستبقى "sent" في DB */
  }
}

export async function printOrderFromQueue(
  orderId: string,
  manual = false,
): Promise<PrintRunResult> {
  let claim: Awaited<ReturnType<typeof postJson>>;
  try {
    claim = await postJson("/api/admin/print-queue/claim", { orderId, manual });
  } catch {
    return { status: "skipped", message: "تعذّر الاتصال بالخادم" };
  }

  if (!claim.res.ok || !claim.data?.success) {
    return {
      status: "skipped",
      message:
        claim.data?.error?.message ?? "تعذّر حجز الطلب للطباعة",
    };
  }

  const order = claim.data.data?.order as AdminOrder | undefined;
  const claimId = claim.data.data?.claimId as string | undefined;
  if (!order || !claimId) {
    return { status: "skipped", message: "استجابة الحجز غير صالحة" };
  }

  notifyUi();

  // حالتا النسختين عند لحظة الحجز (من الـ DB) — لتجاوز نسخة سبق إرسالها
  const initKitchen = (claim.data.data?.printKitchenState ?? "pending") as PrintCopyState;
  const initCashier = (claim.data.data?.printCashierState ?? "pending") as PrintCopyState;

  /*
   * التسلسل الآمن:
   *   kitchen: sent (قبل print) → printed/sent (بعد afterprint)
   *   cashier: sent (قبل print) → printed/sent (بعد afterprint)
   *   إغلاق التبويب: pagehide يُرسل الحالة الصحيحة بـ keepalive.
   */
  const abortController = new AbortController();
  let phase: AttemptPhase = "preparing";
  let resultPromise: Promise<PrintRunResult> | null = null;

  /** إغلاق الحجز نهائياً بنتيجة واحدة (idempotent) */
  const finalize = (
    status: AttemptStatus,
    error?: string,
    options: { isPageHide?: boolean } = {},
  ): Promise<PrintRunResult> => {
    if (resultPromise) return resultPromise;
    phase = "finalized";

    const payload = {
      orderId,
      claimId,
      status,
      ...(status === "printed" ? {} : { error: error || PRINT_UNCONFIRMED_MESSAGE }),
    };

    resultPromise = (async () => {
      let lastData: {
        success?: boolean;
        data?: AdminOrder;
        error?: { message?: string };
      } | null = null;
      const maxAttempts = options.isPageHide ? 1 : 3;

      for (let attempt = 0; attempt < maxAttempts; attempt++) {
        try {
          const { res, data } = await postJson(
            "/api/admin/print-queue/result",
            payload,
            true,
          );
          lastData = data;
          if (res.ok && data?.success) {
            notifyUi();
            return { status, message: error, order: data.data as AdminOrder };
          }
          if (res.status >= 400 && res.status < 500) break;
        } catch {
          /* نعيد المحاولة */
        }
        if (attempt < maxAttempts - 1) await sleep(1200);
      }

      notifyUi();
      if (options.isPageHide) return { status, message: error };

      const actual = await fetchOrderState(orderId);
      if (actual && actual.printState === status) {
        return { status, message: error, order: actual };
      }

      return {
        status,
        message:
          error ||
          lastData?.error?.message ||
          (status === "printed"
            ? "تم تسجيل نتيجة الطباعة"
            : status === "unconfirmed"
              ? PRINT_UNCONFIRMED_MESSAGE
              : "فشلت الطباعة — جرّب تاني"),
      };
    })();

    return resultPromise;
  };

  /**
   * طباعة نسخة واحدة (kitchen أو cashier) مع تسجيل "sent" قبل print()
   * و"printed"/"sent" بعد afterprint/timeout.
   * ترجع: "printed" | "sent" | "failed"
   *   "failed" يعني win.print() لم يُستدعَ — توقف، لا تطبع الكاشير.
   *   "sent"/"printed" يعني الأمر أُرسل — يمكن الانتقال للكاشير.
   */
  const printOneCopy = async (
    copy: "kitchen" | "cashier",
    htmlContent: string,
    copySignals: {
      signal: AbortSignal;
      onPrintStarted: () => void;
      onAfterPrint: () => void;
    },
  ): Promise<"printed" | "sent" | "failed"> => {
    // الخطوة الحرجة: نُسجّل "sent" بـ keepalive قبل win.print() مباشرة
    // لو أُغلق المتصفح بعدها لن تُعاد هذه النسخة تلقائياً
    const sentBeforePrint = async () => {
      await recordCopyState(orderId, claimId, copy, "sent");
    };

    // نبني iframe مخصص لهذه النسخة
    // نُعدّل printReceiptInFrame ليقبل HTML جاهز عبر override
    const outcome = await printReceiptInFrame(
      order,
      {
        signal: copySignals.signal,
        onPrintStarted: () => {
          void sentBeforePrint(); // keepalive — لا ننتظر
          copySignals.onPrintStarted();
        },
        onAfterPrint: copySignals.onAfterPrint,
      },
      htmlContent,
    );

    if (outcome.status === "failed") return "failed";

    // سجّل النتيجة الفعلية (printed أو sent)
    const finalState: PrintCopyState =
      outcome.status === "printed" ? "printed" : "sent";
    await recordCopyState(orderId, claimId, copy, finalState);

    return finalState;
  };

  /*
   * pagehide:
   *   before print():  failed + keepalive
   *   during/after print(): unconfirmed + keepalive
   */
  const onPageHide = () => {
    if (phase === "finalized") return;
    if (phase === "printed") {
      void finalize("printed");
      return;
    }
    if (phase === "printing") {
      abortController.abort();
      void finalize("unconfirmed", PRINT_UNCONFIRMED_MESSAGE, { isPageHide: true });
      return;
    }
    abortController.abort();
    void finalize("failed", PRINT_ABORTED_BEFORE_PRINT_MESSAGE, { isPageHide: true });
  };
  window.addEventListener("pagehide", onPageHide);

  try {
    // ─── نسخة المطبخ ──────────────────────────────────────────────────
    // لو kitchen سبق إرسالها (sent أو printed) في محاولة سابقة، نتجاوزها
    let kitchenResult: "printed" | "sent" | "failed" | "skipped" = "skipped";

    if (initKitchen === "pending") {
      kitchenResult = await printOneCopy(
        "kitchen",
        buildKitchenHtml(order),
        {
          signal: abortController.signal,
          onPrintStarted: () => {
            if (phase === "preparing") phase = "printing";
          },
          onAfterPrint: () => {
            if (phase !== "printing" && phase !== "printed") return;
            phase = "printed";
          },
        },
      );

      if (kitchenResult === "failed") {
        // win.print() لم يُستدعَ — نوقف ونُسجّل فشل كامل
        return await finalize("failed", PRINT_ABORTED_BEFORE_PRINT_MESSAGE);
      }
    }

    // ─── نسخة الكاشير ─────────────────────────────────────────────────
    // لو cashier سبق إرسالها، نتجاوزها أيضاً
    if (initCashier !== "pending") {
      // كلتا النسختين أُرسلتا — نُغلق كـ unconfirmed (لا printed تأكيد كامل)
      return await finalize("unconfirmed", PRINT_UNCONFIRMED_MESSAGE);
    }

    const cashierResult = await printOneCopy(
      "cashier",
      buildCashierHtml(order),
      {
        signal: abortController.signal,
        onPrintStarted: () => {
          if (phase === "preparing" || phase === "printed") phase = "printing";
        },
        onAfterPrint: () => {
          if (phase !== "printing" && phase !== "printed") return;
          phase = "printed";
          void finalize("printed");
        },
      },
    );

    // حساب الحالة الإجمالية
    const effectiveKitchen = initKitchen !== "pending" ? initKitchen : kitchenResult as PrintCopyState;
    const effectiveCashier = cashierResult === "failed" ? "pending" : cashierResult as PrintCopyState;

    if (cashierResult === "failed") {
      // cashier لم تُرسَل — unconfirmed (kitchen أُرسلت)
      return await finalize("unconfirmed", PRINT_UNCONFIRMED_MESSAGE);
    }

    const bothPrinted =
      effectiveKitchen === "printed" && effectiveCashier === "printed";

    return await finalize(
      bothPrinted ? "printed" : "unconfirmed",
      bothPrinted ? undefined : PRINT_UNCONFIRMED_MESSAGE,
    );
  } finally {
    window.removeEventListener("pagehide", onPageHide);
    abortController.abort();
  }
}
