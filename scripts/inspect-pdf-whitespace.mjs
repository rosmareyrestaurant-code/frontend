/**
 * inspect-pdf-whitespace.mjs
 *
 * يفحص PDF المولَّدة من measure-receipt-browser.mjs ويحدد:
 *   - موضع أول محتوى (أول stream فيه رسم)
 *   - موضع آخر محتوى (آخر عملية رسم)
 *   - المساحة البيضاء من آخر محتوى إلى نهاية الصفحة
 *
 * يستخدم puppeteer لرسم الصفحة وقياس bounding box المحتوى الفعلي.
 * Run: node scripts/inspect-pdf-whitespace.mjs
 */

import puppeteer from "puppeteer-core";
import { readFileSync, existsSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const __dir = dirname(fileURLToPath(import.meta.url));
const ROOT  = resolve(__dir, "..");
const OUT   = resolve(ROOT, "print-measure-out");
const CHROME = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";

const PRINT_PAGE_WIDTH_MM  = 80;
const PRINT_PAGE_MARGIN_MM = 2;
const PRINT_CONTENT_WIDTH_MM = PRINT_PAGE_WIDTH_MM - PRINT_PAGE_MARGIN_MM * 2;
const PX_PER_INCH = 96;

const { buildReceiptHtml } = await import(
  `file:///${ROOT.replace(/\\/g, "/")}/scripts/compiled/lib/receipt.js`
);

function item(i, extras) {
  return {
    productId: `p${i}`,
    productName: extras ? `صنف رقم ${i} بالاسم الطويل للاختبار` : `صنف ${i}`,
    quantity: i % 3 === 0 ? 2 : 1,
    price: 40 + i * 5,
    itemTotal: undefined,
    selectedSize:   extras ? { name: "وسط" } : undefined,
    selectedAddons: extras ? [{ name: "جبنة" }, { name: "صوص" }] : undefined,
    notes:          extras ? "بدون بصل" : undefined,
  };
}
function order(tag, n, extras, notes) {
  const items = Array.from({ length: n }, (_, i) => item(i + 1, extras));
  return {
    id: tag, orderNumber: `#${1000 + n}`,
    createdAt: new Date().toISOString(),
    customerName: "عميل تجريبي", customerPhone: "01000000000",
    customerAddress: "عنوان تجريبي", area: "المعادي",
    items,
    notes:       notes ?? "",
    total:       items.reduce((s, it) => s + it.price * (it.quantity ?? 1), 0),
    paymentMethod: "cash", paymentStatus: "paid",
    cashierNote: extras ? "ملاحظة كاشير طويلة للتحقق من التفاف النص" : "",
    transactionReference: "",
  };
}

const CASES = [
  { label: "1_short",  ord: order("short",  2, false) },
  { label: "2_medium", ord: order("medium", 4, true)  },
  { label: "3_long",   ord: order("long",   8, true)  },
  { label: "4_notes",  ord: order("notes",  3, true,
      "ملاحظة مطوّلة: بدون بصل نهائياً، الصوص على الجانب، مستوي زيادة.")},
  { label: "5_xlong",  ord: order("xlong", 10, true)  },
];

function toMm(px) {
  return Math.ceil((px * 25.4) / PX_PER_INCH + PRINT_PAGE_MARGIN_MM * 2 + 3);
}

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: "new",
  args: ["--no-sandbox", "--font-render-hinting=none"],
});

const rows = [];

for (const { label, ord } of CASES) {
  const html = buildReceiptHtml(ord);

  // ═══ نقيس ارتفاع المحتوى بنفس الطريقة ═══
  const refPage = await browser.newPage();
  const viewportW = Math.round(PRINT_CONTENT_WIDTH_MM * PX_PER_INCH / 25.4);
  await refPage.setViewport({ width: viewportW, height: 4000 });
  await refPage.setContent(html, { waitUntil: "networkidle0" });
  await refPage.evaluate(async () => {
    if (document.fonts?.ready) await document.fonts.ready;
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
  });

  const measured = await refPage.evaluate(() => {
    const root = document.getElementById("receipt-root");
    const body = document.body;
    const rootBCR  = root.getBoundingClientRect();
    const bodyBCR  = body.getBoundingClientRect();

    // أول عنصر مرئي: العنوان (brand)
    const firstEl  = root.querySelector(".brand, .copy-title, .kv");
    const lastEl   = root.lastElementChild;

    // آخر عنصر داخل آخر .copy
    const copies   = [...root.querySelectorAll(".copy")];
    const lastCopy = copies[copies.length - 1];
    const lastCopyBCR = lastCopy?.getBoundingClientRect();

    // آخر عنصر مرئي داخل آخر copy
    const allChildren = lastCopy ? [...lastCopy.querySelectorAll("*")] : [];
    let lastVisibleBottom = 0;
    for (const el of allChildren) {
      const r = el.getBoundingClientRect();
      if (r.bottom > lastVisibleBottom && r.height > 0) {
        lastVisibleBottom = r.bottom;
      }
    }

    return {
      rootTop:          rootBCR.top,
      rootBottom:       rootBCR.bottom,
      rootHeight:       rootBCR.height,
      bodyHeight:       bodyBCR.height,
      firstContentTop:  firstEl?.getBoundingClientRect().top ?? 0,
      lastCopyBottom:   lastCopyBCR?.bottom ?? 0,
      lastVisibleBottom,
    };
  });

  // heightMm الذي يُحقن في @page
  const heightMm   = toMm(Math.max(measured.rootHeight, measured.bodyHeight));

  // ارتفاع @page بالبكسل (96dpi)
  const pageHeightPx = heightMm * PX_PER_INCH / 25.4;

  // المساحة البيضاء = من آخر محتوى مرئي إلى نهاية صفحة PDF
  // نهاية صفحة PDF = heightMm - 2*PRINT_PAGE_MARGIN_MM (الهوامش مُخصومة)
  // المحتوى يبدأ من body padding-top (2mm ≈ 7.6px)
  const bodyPaddingTopPx = 2 * PX_PER_INCH / 25.4; // 2mm padding-top
  const pageContentAreaPx = (heightMm - PRINT_PAGE_MARGIN_MM * 2) * PX_PER_INCH / 25.4;

  const lastContentPx    = measured.lastVisibleBottom;
  const whitespacePx     = pageContentAreaPx - lastContentPx;
  const whitespaceMm     = (whitespacePx * 25.4 / PX_PER_INCH).toFixed(1);

  // هامش الأمان المُضاف = 3mm + تقريب
  const safetyMarginMm   = 3 + PRINT_PAGE_MARGIN_MM * 2; // = 7mm

  await refPage.close();

  rows.push({
    label,
    rootHeightPx:    Math.round(measured.rootHeight),
    bodyHeightPx:    Math.round(measured.bodyHeight),
    firstContentPx:  Math.round(measured.firstContentTop),
    lastContentPx:   Math.round(lastContentPx),
    pageHeightMm:    heightMm,
    pageHeightPx:    Math.round(pageHeightPx),
    whitespaceMm,
    safetyMarginMm,
    excess:          (parseFloat(whitespaceMm) - safetyMarginMm).toFixed(1),
  });
}

await browser.close();

// ─── التقرير ────────────────────────────────────────────────
const DBL = "═".repeat(90);
const SEP = "─".repeat(90);

console.log(DBL);
console.log("  PDF WHITESPACE INSPECTION REPORT");
console.log("  @page margin = " + PRINT_PAGE_MARGIN_MM + "mm each side");
console.log("  safety margin added in formula = 3mm + " + PRINT_PAGE_MARGIN_MM*2 + "mm = " + (3 + PRINT_PAGE_MARGIN_MM*2) + "mm total");
console.log(DBL);

for (const r of rows) {
  console.log(`\n  CASE: ${r.label}`);
  console.log(SEP);
  console.log(`  root.getBCR().height     = ${r.rootHeightPx} px`);
  console.log(`  body.getBCR().height     = ${r.bodyHeightPx} px`);
  console.log(`  heightMm injected        = ${r.pageHeightMm} mm  (@page size height)`);
  console.log(`  page height in px        = ${r.pageHeightPx} px`);
  console.log(`  first content top        = ${r.firstContentPx} px  (from page top)`);
  console.log(`  last visible content     = ${r.lastContentPx} px   (from page top)`);
  console.log(`  whitespace after content = ${r.whitespaceMm} mm`);
  console.log(`  expected safety margin   = ${r.safetyMarginMm} mm  (3mm formula + 2×@page margin)`);
  const excess = parseFloat(r.excess);
  const verdict = excess <= 2 ? "OK (within 2mm tolerance)" : excess <= 10 ? "ACCEPTABLE" : "LARGE WHITESPACE";
  console.log(`  excess beyond safety     = ${r.excess} mm  → ${verdict}`);
}

console.log("\n" + DBL);
console.log("  SUMMARY TABLE");
console.log(DBL);
console.log(
  "case".padEnd(12),
  "root_px".padStart(8),
  "body_px".padStart(8),
  "page_mm".padStart(8),
  "last_px".padStart(8),
  "white_mm".padStart(9),
  "excess_mm".padStart(10),
  "verdict".padStart(20),
);
for (const r of rows) {
  const excess = parseFloat(r.excess);
  const v = excess <= 2 ? "OK" : excess <= 10 ? "ACCEPTABLE" : "LARGE";
  console.log(
    r.label.padEnd(12),
    String(r.rootHeightPx).padStart(8),
    String(r.bodyHeightPx).padStart(8),
    String(r.pageHeightMm).padStart(8),
    String(r.lastContentPx).padStart(8),
    String(r.whitespaceMm).padStart(9),
    String(r.excess).padStart(10),
    v.padStart(20),
  );
}
console.log(DBL);
