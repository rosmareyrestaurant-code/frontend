import type { AdminOrder } from "@/types/admin";
import { RESTAURANT_NAME } from "@/data/siteConfig";
import { isOnlinePaymentMethod } from "@/lib/payment-review";
import {
  PRINT_ABORTED_BEFORE_PRINT_MESSAGE,
  PRINT_UNCONFIRMED_MESSAGE,
} from "@/lib/print-queue";

/** عرض الورقة المطلوب ضبطه في تعريف Windows؛ العرض القابل للطباعة الفعلي يتحدد من التعريف. */
const PRINT_PAGE_WIDTH_MM = 80;
/** هامش صفحة محسوب يُضاف لارتفاع @page مرة واحدة لأعلى ومرة لأسفل. */
const PRINT_PAGE_MARGIN_MM = 2;
/** عرض منطقة المحتوى الذي يُقاس عليه التخطيط (80mm - 2mm - 2mm). */
const PRINT_CONTENT_WIDTH_MM = PRINT_PAGE_WIDTH_MM - PRINT_PAGE_MARGIN_MM * 2;

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function formatDate(iso: string): string {
  try {
    return new Intl.DateTimeFormat("ar-EG", {
      timeZone: "Africa/Cairo",
      dateStyle: "short",
      timeStyle: "short",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

/** وسيلة الأونلاين تظهر باسمها المحفوظ — لا تُختزل إلى «أونلاين» فقط */
function paymentMethodText(order: AdminOrder): string {
  if (!isOnlinePaymentMethod(order.paymentMethod)) return "كاش";
  const onlineLabels: Record<string, string> = {
    vodafone_cash: "Vodafone Cash",
    instapay: "InstaPay",
  };
  const label = onlineLabels[order.paymentMethod] ?? order.paymentMethod;
  return `أونلاين - <span dir="ltr">${escapeHtml(label)}</span>`;
}

/** قرار المراجعة يُطبع فقط لو مسجّل فعلاً في بيانات الطلب */
function reviewDecisionText(order: AdminOrder): string | null {
  const decision = order.paymentVerification?.decision;
  const status = order.paymentStatus;
  if (decision === "paid" || status === "verified" || status === "paid") {
    return "تم التأكيد";
  }
  if (decision === "unpaid" || status === "unpaid" || status === "rejected") {
    return "مرفوض";
  }
  return null;
}

function reviewMetaText(order: AdminOrder): string {
  const name =
    order.paymentVerification?.reviewedByName || order.paymentVerifiedByName || "";
  const at =
    order.paymentVerification?.reviewedAt || order.paymentVerifiedAt || "";
  const parts: string[] = [];
  if (name) parts.push(name);
  if (at) parts.push(formatDate(String(at)));
  return parts.join(" — ");
}

/** نوع الاستلام: تيك آوي أو توصيل (مع المنطقة لو موجودة) */
function fulfillmentText(order: AdminOrder): string {
  if (order.fulfillmentType === "pickup") return "تيك آوي";
  const area = (order.area || "").trim();
  const address = (order.customerAddress || "").trim();
  // توافق قديم: طلبات بدون نوع صريح لكنها بلا عنوان/منطقة تُعامل كاستلام
  if (!order.fulfillmentType && !area && !address) return "استلام من المطعم";
  return area ? `توصيل - ${area}` : "توصيل";
}

function itemsTable(order: AdminOrder, withPrices: boolean): string {
  /** اختصار أسماء الأحجام الشائعة لتوفير مساحة في الإيصال */
  const abbreviateSize = (name: string): string => {
    const map: Record<string, string> = {
      "كبير": "ك",
      "كبيرة": "ك",
      "متوسط": "و",
      "متوسطة": "و",
      "وسط": "و",
      "صغير": "ص",
      "صغيرة": "ص",
    };
    return map[name.trim()] ?? name;
  };

  const colCount = withPrices ? 4 : 2;

  const itemRows = order.items
    .map((item) => {
      const extras: string[] = [];
      if (item.selectedSize) extras.push(abbreviateSize(item.selectedSize.name));
      if (item.selectedAddons?.length) {
        extras.push(item.selectedAddons.map((a) => a.name).join(" + "));
      }
      const suffix = extras.length
        ? ` <span class="small">(${escapeHtml(extras.join(" - "))})</span>`
        : "";
      // ملحوظة الصنف تظهر في نسخة المطبخ فقط (withPrices=false) — الكاشير لا يحتاجها
      const noteRow = (!withPrices && item.notes)
        ? `<tr><td class="item-note" colspan="${colCount}">${escapeHtml(item.notes)}</td></tr>`
        : "";
      const name = `<td class="name"><span class="item-name">${escapeHtml(item.productName)}</span>${suffix}</td>`;

      if (!withPrices) {
        return `<tr><td class="qty">${item.quantity}</td>${name}</tr>${noteRow}`;
      }
      const total = item.itemTotal ?? item.price * item.quantity;
      return `<tr>
        <td class="qty">${item.quantity}</td>
        ${name}
        <td class="price">${item.price}</td>
        <td class="amount">${total}</td>
      </tr>${noteRow}`;
    })
    .join("");

  if (!withPrices) {
    return `<table class="receipt-table kitchen-table">
      <colgroup><col class="col-qty" /><col class="col-name" /></colgroup>
      <thead><tr><th>كمية</th><th>الصنف</th></tr></thead>
      <tbody>${itemRows}</tbody>
    </table>`;
  }

  return `<table class="receipt-table">
    <colgroup><col class="col-qty" /><col class="col-name" /><col class="col-price" /><col class="col-amount" /></colgroup>
    <thead><tr><th>كمية</th><th>الصنف</th><th class="left">السعر</th><th class="left">المجموع</th></tr></thead>
    <tbody>${itemRows}</tbody>
  </table>`;
}

function ticketHeader(order: AdminOrder, title: string): string {
  return `
    <div class="brand">${escapeHtml(RESTAURANT_NAME)}</div>
    <div class="copy-title">${title}</div>
    <div class="rule"></div>
    <div class="kv"><span class="label">رقم الطلب</span><span class="value num order-num">#${escapeHtml(order.orderNumber ?? order.id)}</span></div>
    <div class="kv"><span class="label">التاريخ والوقت</span><span class="value">${escapeHtml(formatDate(order.createdAt))}</span></div>`;
}

/** نسخة المطبخ: بدون أسعار أو أي بيانات دفع */
function kitchenCopy(order: AdminOrder): string {
  const customer = order.customerName?.trim()
    ? `<div class="kv"><span class="label">العميل</span><span class="value">${escapeHtml(order.customerName)}</span></div>`
    : "";
  const addressParts =
    order.fulfillmentType === "pickup"
      ? []
      : [order.area, order.customerAddress].map((part) => (part || "").trim()).filter(Boolean);
  const addressText =
    order.fulfillmentType === "pickup"
      ? "تيك آوي"
      : addressParts.join(" - ");
  const address = addressText
    ? `<div class="kv"><span class="label">العنوان</span><span class="value">${escapeHtml(addressText)}</span></div>`
    : "";
  const notes = order.notes?.trim()
    ? `<div class="notes"><div class="notes-title">ملاحظات الطلب</div><div class="notes-text">${escapeHtml(order.notes)}</div></div>`
    : "";

  return `<section class="copy kitchen">
    ${ticketHeader(order, "نسخة المطبخ")}
    ${customer}
    <div class="kv"><span class="label">نوع الطلب</span><span class="value">${escapeHtml(fulfillmentText(order))}</span></div>
    ${address}
    <div class="rule"></div>
    ${itemsTable(order, false)}
    ${notes}
  </section>`;
}

/** نسخة الكاشير: الأسعار والإجمالي وبيانات الدفع الموجودة فعلاً */
function cashierCopy(order: AdminOrder): string {
  const addressParts =
    order.fulfillmentType === "pickup"
      ? []
      : [order.area, order.customerAddress].map((part) => (part || "").trim()).filter(Boolean);
  const addressText =
    order.fulfillmentType === "pickup"
      ? "تيك آوي"
      : addressParts.join(" - ");
  const address = addressText
    ? `<div class="kv"><span class="label">العنوان</span><span class="value">${escapeHtml(addressText)}</span></div>`
    : "";
  const review = isOnlinePaymentMethod(order.paymentMethod)
    ? reviewDecisionText(order)
    : null;
  const reviewMeta = review ? reviewMetaText(order) : "";
  const ref = (order.transactionReference || "").trim();
  const cashierNote = order.cashierNote?.trim()
    ? `<div class="notes"><div class="notes-title">ملاحظة الكاشير</div><div class="notes-text">${escapeHtml(order.cashierNote)}</div></div>`
    : "";

  return `<section class="copy cashier">
    ${ticketHeader(order, "نسخة الكاشير")}
    <div class="kv"><span class="label">نوع الطلب</span><span class="value">${escapeHtml(fulfillmentText(order))}</span></div>
    <div class="kv"><span class="label">العميل</span><span class="value">${escapeHtml(order.customerName)}</span></div>
    <div class="kv"><span class="label">الهاتف</span><span class="value num">${escapeHtml(order.customerPhone)}</span></div>
    ${address}
    <div class="rule"></div>
    ${itemsTable(order, true)}
    <div class="total-row"><span class="total-label">الإجمالي</span><span class="total-value" dir="ltr">${order.total} ج.م</span></div>
    <div class="rule"></div>
    <div class="kv"><span class="label">طريقة الدفع</span><span class="value pay">${paymentMethodText(order)}</span></div>
    ${review ? `<div class="kv"><span class="label">مراجعة الدفع</span><span class="value pay">${review}</span></div>` : ""}
    ${review && reviewMeta ? `<div class="kv"><span class="label">تفاصيل المراجعة</span><span class="value">${escapeHtml(reviewMeta)}</span></div>` : ""}
    ${ref ? `<div class="kv"><span class="label">رقم العملية</span><span class="value refvalue">${escapeHtml(ref)}</span></div>` : ""}
    ${cashierNote}
  </section>`;
}

/**
 * نسختان داخل مستند طباعة واحد: وظيفة print() واحدة في iframe واحد،
 * وفاصل واضح بين المطبخ والكاشير بدون فاصل صفحات إجباري.
 * جذر واحد بيحتوي النسختين؛ الأب يقيسه بعد التحميل والخطوط ويحقن @page
 * قبل print()، فلا يوجد طول ثابت 200mm ولا ورق فارغ. الطابور ما اتغيرش.
 */
export function buildReceiptHtml(order: AdminOrder): string {
  return buildSingleHtml(order, "both");
}

/** نسخة المطبخ وحدها كمستند طباعة مستقل */
export function buildKitchenHtml(order: AdminOrder): string {
  return buildSingleHtml(order, "kitchen");
}

/** نسخة الكاشير وحدها كمستند طباعة مستقل */
export function buildCashierHtml(order: AdminOrder): string {
  return buildSingleHtml(order, "cashier");
}

function buildSingleHtml(
  order: AdminOrder,
  mode: "both" | "kitchen" | "cashier",
): string {
  const body =
    mode === "kitchen"
      ? kitchenCopy(order)
      : mode === "cashier"
        ? cashierCopy(order)
        : `${kitchenCopy(order)}\n${cashierCopy(order)}`;

  return `<!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8" />
<title>إيصال ${escapeHtml(order.orderNumber ?? order.id)}</title>
<style>
  * { box-sizing: border-box; }
  @page { margin: ${PRINT_PAGE_MARGIN_MM}mm; }
  html, body {
    margin: 0; padding: 0; width: 100%; background: #fff; color: #000;
    -webkit-print-color-adjust: exact; print-color-adjust: exact;
  }
  body {
    margin: 0;
    padding: 2mm 2.5mm 3mm;
    width: ${PRINT_CONTENT_WIDTH_MM}mm;
    max-width: 100%;
    font-family: Tahoma, Arial, sans-serif;
    font-size: 15px;
    font-weight: 700;
    line-height: 1.55;
    color: #000;
    overflow: visible;
  }
  /* جذر واحد بيحتوي النسختين؛ قياسه هو المصدر الوحيد لطول @page. */
  .receipt-root { width: 100%; display: flow-root; overflow: visible; }
  .copy { width: 100%; overflow: visible; page-break-inside: auto; }
  .copy + .copy {
    border-top: 2px dashed #000;
    margin-top: 6mm;
    padding-top: 5mm;
  }
  .brand { text-align: center; font-size: 22px; font-weight: 900; line-height: 1.3; }
  .copy-title {
    text-align: center; font-size: 17px; font-weight: 900; line-height: 1.35;
    margin-top: 1.5mm; text-decoration: underline; text-underline-offset: 3px;
  }
  .rule { border-top: 2px solid #000; margin: 3mm 0; }
  .kv {
    display: flex; justify-content: space-between; align-items: flex-start;
    gap: 3mm; margin: 1.8mm 0; line-height: 1.5;
  }
  .label { flex: 0 0 auto; color: #000; font-size: 14px; font-weight: 700; }
  .value {
    flex: 1 1 auto; min-width: 0; color: #000; font-size: 15px; font-weight: 800;
    line-height: 1.5; text-align: left; word-break: break-word; overflow-wrap: anywhere;
  }
  .num { direction: ltr; unicode-bidi: isolate; font-variant-numeric: tabular-nums; font-weight: 900; }
  .order-num { font-size: 18px; }
  .receipt-table { width: 100%; border-collapse: collapse; table-layout: fixed; }
  /* table-layout: fixed بياخد العرض من صف الرأس/colgroup؛ الأعمدة هنا هي المصدر الوحيد */
  .receipt-table col.col-qty { width: 10mm; }
  .receipt-table col.col-name { width: auto; }
  .receipt-table col.col-price { width: 11mm; }
  .receipt-table col.col-amount { width: 15mm; }
  th {
    font-size: 12px; font-weight: 900; color: #000; text-align: right;
    padding: 0 1mm 2mm; border-bottom: 2px solid #000; line-height: 1.4;
  }
  th.left { text-align: left; }
  td {
    font-size: 13px; color: #000; padding: 1.5mm 1mm; vertical-align: top;
    line-height: 1.4; border-bottom: 1.5px solid #000;
    word-break: break-word; overflow-wrap: anywhere;
  }
  td.qty { font-size: 13px; font-weight: 900; text-align: center; padding-left: 0.6mm; padding-right: 0.6mm; }
  /* اسم الصنف ما يتقطعش في نص الكلمة؛ لو طويل ينزل ككلمة كاملة لسطر جديد */
  td.name { width: auto; padding-left: 0.6mm; padding-right: 0.6mm; word-break: keep-all; overflow-wrap: normal; }
  .item-name { font-weight: 900; font-size: 12px; line-height: 1.4; word-break: keep-all; overflow-wrap: normal; }
  td.price { text-align: left; font-variant-numeric: tabular-nums; font-weight: 700; font-size: 13px; }
  td.amount { text-align: left; font-weight: 900; font-variant-numeric: tabular-nums; font-size: 13px; }
  .small { font-size: 11px; font-weight: 700; line-height: 1.4; margin-top: 0.5mm; word-break: keep-all; overflow-wrap: normal; }
  .item-note { font-size: 13px; font-weight: 700; color: #000; padding: 1mm 1mm 2.2mm; border-bottom: 1.5px solid #000; line-height: 1.5; overflow-wrap: anywhere; word-break: break-word; }
  .notes { border: 2px solid #000; padding: 2.2mm; margin-top: 3mm; }
  .notes-title { font-size: 14px; font-weight: 900; line-height: 1.4; }
  .notes-text { font-size: 14px; font-weight: 800; line-height: 1.55; overflow-wrap: anywhere; }
  .total-row {
    display: flex; justify-content: space-between; align-items: baseline; gap: 3mm;
    border-top: 3px solid #000; margin-top: 3mm; padding-top: 2.2mm;
  }
  .total-label { font-size: 16px; font-weight: 900; }
  .total-value { font-size: 22px; font-weight: 900; font-variant-numeric: tabular-nums; line-height: 1.3; }
  .pay { font-weight: 900; }
  .refvalue { direction: ltr; unicode-bidi: isolate; font-weight: 900; font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
</style>
</head>
<body>
<div class="receipt-root" id="receipt-root">
${body}
</div>
</body>
</html>`;
}

/**
 * نتيجة آمنة من المتصفح: printed تعني وصول إشارة afterprint (أفضل إشارة
 * متاحة برمجياً، وليست إثباتاً مادياً لخروج الورقة). إن لم تصل الإشارة
 * نُسجّل unconfirmed، وإن فشل التجهيز قبل print() نُسجّل failed.
 */
export type PrintOutcome =
  | { status: "printed" }
  | { status: "unconfirmed"; error: string }
  | { status: "failed"; error: string };

/**
 * إشارات المحاولة الواحدة. الطابور يمرّر signal إلغاء عند إغلاق التبويب،
 * ويستقبل onPrintStarted/onAfterPrint ليبني حالة واحدة صحيحة للحجز.
 */
export interface PrintReceiptSignals {
  signal?: AbortSignal;
  onPrintStarted?: () => void;
  onAfterPrint?: () => void;
}

/** مهلة انتظار تجهيز iframe — رُفعت من 2000ms إلى 5000ms لاستيعاب جهاز الكاشير البطيء */
const PRINT_FRAME_READY_TIMEOUT_MS = 5_000;
/**
 * مهلة انتظار واحدة لـ afterprint بعد إرسال print() — ليست مؤقت إعادة طباعة.
 * وظيفتها فقط إغلاق الحجز كـ unconfirmed بدل تركه processing لدقيقتين.
 */
const PRINT_AFTERPRINT_TIMEOUT_MS = 12_000;

type PrintFrame = {
  win: Window;
  iframe: HTMLIFrameElement;
  /**
   * true فقط بعد اكتمال التحميل والخطوط وحقن @page من الأب.
   * false يعني إن المستند ما اتجهزش في الوقت المناسب فما نطبعش.
   */
  ready: Promise<{ ok: boolean; heightMm?: number }>;
};

/**
 * قياس ارتفاع الإيصال الكامل لتحديد @page size قبل print().
 *
 * المصدر الموثوق: root.getBoundingClientRect().height وbody.getBoundingClientRect().height.
 * القياسات الحقيقية من Chrome (puppeteer-core) أثبتت أن getBCR() يعطي نفس scrollHeight
 * تماماً حتى مع الـ iframe خارج الشاشة (left:-10000px) — Chrome يحسب layout لكل
 * iframe في الـ DOM بغض النظر عن موقعه.
 *
 * html.scrollHeight وحدها هي التي تُرجع 6000px (ارتفاع الـ viewport)، لأن عنصر html
 * يمتد ليملأ الـ viewport بينما root وbody لا يفعلان ذلك.
 *
 * نضيف هامشَي @page (أعلى + أسفل) + هامش أمان صغير ضد تقريب المتصفح.
 */
function measureReceiptHeightMm(doc: Document): number {
  const root = doc.getElementById("receipt-root");
  const body = doc.body;
  // body.getBCR يشمل body padding — المصدر الأشمل.
  // root.getBCR احتياطي إن كان body غير متاح.
  // html.getBCR وأي scrollHeight مستبعَدان لأنهما يتضمنان ارتفاع viewport الـ iframe.
  const heightPx = Math.max(
    body?.getBoundingClientRect().height ?? 0,
    root?.getBoundingClientRect().height ?? 0,
  );
  return Math.ceil((heightPx * 25.4) / 96 + PRINT_PAGE_MARGIN_MM * 2 + 3);
}

function preparePrintFrame(order: AdminOrder, htmlOverride?: string): PrintFrame | null {
  if (typeof document === "undefined") return null;

  const iframe = document.createElement("iframe");
  iframe.setAttribute("aria-hidden", "true");
  /*
   * عرض الإطار = عرض منطقة المحتوى في @page. الإطار خارج الشاشة وشفاف،
   * لكنه ليس display:none عشان Chrome يحسب التخطيط والارتفاع فعلياً.
   * القياسات أثبتت أن getBCR() يعمل بدقة حتى مع left:-10000px.
   */
  iframe.style.cssText =
    "position:fixed;left:-10000px;top:0;width:" +
    PRINT_CONTENT_WIDTH_MM +
    "mm;height:6000px;border:0;opacity:0;pointer-events:none;";
  document.body.appendChild(iframe);

  const win = iframe.contentWindow;
  const doc = win?.document;
  if (!win || !doc) {
    iframe.remove();
    return null;
  }

  let markReady: (state: { ok: boolean; heightMm?: number }) => void = () => {};
  let readyTimer: number | undefined;
  const ready = new Promise<{ ok: boolean; heightMm?: number }>((resolve) => {
    markReady = (state) => {
      if (readyTimer !== undefined) {
        window.clearTimeout(readyTimer);
        readyTimer = undefined;
      }
      resolve(state);
    };
  });
  readyTimer = window.setTimeout(
    () => markReady({ ok: false }),
    PRINT_FRAME_READY_TIMEOUT_MS,
  );

  let started = false;
  const finish = async () => {
    if (started) return;
    started = true;
    try {
      // finish() يُستدعى إما من حدث load أو بعد doc.close() مع readyState complete.
      // لا ننتظر load ثانياً؛ ولا نقيس قبل ما الخطوط (Tahoma/Arial) تستقر.
      if (doc.fonts?.ready) await doc.fonts.ready;
      // إطاران لإعادة التدفق بعد استقرار الخطوط قبل قياس الارتفاع.
      await new Promise<void>((r) => requestAnimationFrame(() => r()));
      await new Promise<void>((r) => requestAnimationFrame(() => r()));

      const root = doc.getElementById("receipt-root");
      if (!root) {
        markReady({ ok: false });
        return;
      }
      const heightMm = measureReceiptHeightMm(doc);
      const style = doc.createElement("style");
      style.id = "thermal-page-size";
      style.textContent =
        "@page { size: " +
        PRINT_PAGE_WIDTH_MM +
        "mm " +
        heightMm +
        "mm; margin: " +
        PRINT_PAGE_MARGIN_MM +
        "mm; }";
      // الحقن هنا في الأب قبل print()، مش داخل سكربت المستند اللي قد يتأخر.
      doc.head.appendChild(style);
      markReady({ ok: true, heightMm });
    } catch {
      markReady({ ok: false });
    }
  };

  win.addEventListener("load", () => void finish(), { once: true });
  doc.open();
  doc.write(htmlOverride ?? buildReceiptHtml(order));
  doc.close();
  /*
   * في بعض المتصفحات readyState يبقى complete مباشرة بعد doc.close() قبل
   * حدث load. لا نفترض هنا إن المقاس اتحقن؛ finish() هو اللي يحقنه بنفسه.
   */
  if (doc.readyState === "complete") void finish();

  return { win, iframe, ready };
}

/**
 * طباعة واحدة في iframe واحد بعد تجهيز المستند. الصمت يعتمد على تشغيل Chrome
 * بـ --kiosk-printing؛ الموقع لا يفرض إعداد المتصفح.
 *
 * بعد print() ننتظر afterprint ليسجّل السيرفر الحالة printed تلقائياً.
 * الحدث نفسه يُطلق أيضاً عند إغلاق نافذة الطباعة دون طباعة، فلا يمكن للمتصفح
 * إثبات خروج الورق؛ إن لم يصل الحدث خلال مهلة واحدة نُسجّل unconfirmed.
 *
 * إشارة الإلغاء (pagehide) تُغلق المحاولة قبل print() كـ failed، وبعده كـ
 * unconfirmed. لا توجد إعادة طباعة تلقائية من هنا، والمستمعات والـ iframe
 * يتنظّفان دائماً.
 */
export function printReceiptInFrame(
  order: AdminOrder,
  signals: PrintReceiptSignals = {},
  htmlOverride?: string,
): Promise<PrintOutcome> {
  if (signals.signal?.aborted) {
    return Promise.resolve({
      status: "failed",
      error: PRINT_ABORTED_BEFORE_PRINT_MESSAGE,
    });
  }

  const frame = preparePrintFrame(order, htmlOverride);
  if (!frame) {
    return Promise.resolve({
      status: "failed",
      error: "تعذّر تجهيز الإيصال للطباعة في المتصفح",
    });
  }
  const { win, iframe, ready } = frame;

  return new Promise<PrintOutcome>((resolve) => {
    let settled = false;
    let printStarted = false;
    /** afterprint وصل فعلاً — حتى لو حصل قبل رجوع print() نفسه */
    let afterPrintReceived = false;
    let watchdog: number | null = null;
    let afterPrintHandler: (() => void) | null = null;
    let onAbort: (() => void) | null = null;

    const cleanup = () => {
      if (watchdog !== null) {
        window.clearTimeout(watchdog);
        watchdog = null;
      }
      if (afterPrintHandler) {
        win.removeEventListener("afterprint", afterPrintHandler);
        afterPrintHandler = null;
      }
      if (onAbort) {
        signals.signal?.removeEventListener("abort", onAbort);
        onAbort = null;
      }
      iframe.remove();
    };

    // مصدر واحد لإنهاء المحاولة: أي إشارة (afterprint/timeout/abort) مرة واحدة.
    const settle = (result: PrintOutcome) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(result);
    };

    onAbort = () => {
      if (settled) return;
      settle(
        printStarted
          ? { status: "unconfirmed", error: PRINT_UNCONFIRMED_MESSAGE }
          : {
              status: "failed",
              error: PRINT_ABORTED_BEFORE_PRINT_MESSAGE,
            },
      );
    };
    signals.signal?.addEventListener("abort", onAbort, { once: true });

    afterPrintHandler = () => {
      // أي afterprint قبل print() ليس إشارة لطباعة هذه المحاولة.
      if (!printStarted || settled) return;
      afterPrintReceived = true;
      try {
        signals.onAfterPrint?.();
      } catch {
        /* إشارة الواجهة لا تُلغي نتيجة الطباعة */
      }
      settle({ status: "printed" });
    };
    win.addEventListener("afterprint", afterPrintHandler);

    void ready.then(({ ok }) => {
      if (settled || signals.signal?.aborted) return;
      if (!ok) {
        settle({
          status: "failed",
          error: "لم يكتمل تجهيز الإيصال قبل إرساله للطابعة",
        });
        return;
      }
      try {
        win.focus();
        /*
         * الترتيب الآمن: المحاولة تُعلَن «بدأت» ويُبلَّغ الطابور قبل print().
         * أي pagehide أو afterprint يحدث أثناء print() يجد phase = printing،
         * فلا يُسجَّل failed رغم أن أمر الطباعة أُرسل بالفعل.
         */
        printStarted = true;
        try {
          signals.onPrintStarted?.();
        } catch {
          /* إشارة الواجهة لا تُلغي الطباعة ولا تغيّر نتيجتها */
        }
        win.print();
      } catch {
        /*
         * استثناء متزامن من print() = فشل في إرسال الأمر، بس لو afterprint
         * ما كان وصلش قبل الاستثناء. لو وصل، نتيجة printed لها الأولوية.
         */
        if (settled || afterPrintReceived) return;
        printStarted = false;
        settle({ status: "failed", error: "المتصفح رفض أمر الطباعة" });
        return;
      }
      if (!settled && !afterPrintReceived) {
        watchdog = window.setTimeout(
          () =>
            settle({
              status: "unconfirmed",
              error: PRINT_UNCONFIRMED_MESSAGE,
            }),
          PRINT_AFTERPRINT_TIMEOUT_MS,
        );
      }
    });
  });
}
