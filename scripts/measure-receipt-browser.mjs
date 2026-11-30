/**
 * measure-receipt-browser.mjs
 *
 * Harness: Chrome حقيقي (puppeteer-core) يقيس القيم الفعلية من المتصفح.
 * يختبر الكود الحالي في receipt.ts (الإصلاح الثاني: 1px shrink) مقابل
 * المعادلات السابقة، ويولّد PDF لكل حالة.
 *
 * Run: node scripts/measure-receipt-browser.mjs
 */

import puppeteer from "puppeteer-core";
import { writeFileSync, readFileSync, existsSync, mkdirSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const __dir = dirname(fileURLToPath(import.meta.url));
const ROOT   = resolve(__dir, "..");
const OUT    = resolve(ROOT, "print-measure-out");
if (!existsSync(OUT)) mkdirSync(OUT, { recursive: true });

const CHROME = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const PRINT_PAGE_WIDTH_MM  = 80;
const PRINT_PAGE_MARGIN_MM = 2;
const PRINT_CONTENT_WIDTH_MM = PRINT_PAGE_WIDTH_MM - PRINT_PAGE_MARGIN_MM * 2; // 76
const PX_PER_INCH = 96;

// ─── buildReceiptHtml من الكود الحقيقي المُحوَّل ──────────────────
const { buildReceiptHtml } = await import(
  `file:///${ROOT.replace(/\\/g, "/")}/scripts/compiled/lib/receipt.js`
);

// ─── بناء بيانات الطلبات ──────────────────────────────────────────
function item(i, extras) {
  return {
    productId: `p${i}`,
    productName: extras ? `صنف رقم ${i} بالاسم الطويل للاختبار` : `صنف ${i}`,
    quantity: i % 3 === 0 ? 2 : 1,
    price: 40 + i * 5,
    itemTotal: undefined,
    selectedSize:   extras ? { name: "وسط"       } : undefined,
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
    cashierNote: extras ? "ملاحظة كاشير طويلة للتحقق من التفاف النص في العرض الصحيح" : "",
    transactionReference: "",
  };
}

const CASES = [
  { label: "1_short",  ord: order("short",  2, false) },
  { label: "2_medium", ord: order("medium", 4, true)  },
  { label: "3_long",   ord: order("long",   8, true)  },
  { label: "4_notes",  ord: order("notes",  3, true,
      "ملاحظة مطوّلة على الطلب: بدون بصل نهائياً، الصوص على الجانب، " +
      "مستوي زيادة، وأضيفوا ليمون إضافي مع الوجبة من فضلكم.")},
  { label: "5_xlong",  ord: order("xlong", 10, true)  },
];

function toMm(px) {
  return Math.ceil((px * 25.4) / PX_PER_INCH + PRINT_PAGE_MARGIN_MM * 2 + 3);
}

// ─── Chrome ───────────────────────────────────────────────────────
const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: "new",
  args: ["--no-sandbox", "--disable-web-security", "--font-render-hinting=none"],
});

const rows = [];

for (const { label, ord } of CASES) {
  // ═══ مرحلة 1: قياس القيم من داخل iframe (محاكاة preparePrintFrame) ═══
  const html = buildReceiptHtml(ord);

  const page = await browser.newPage();
  await page.setViewport({ width: 1280, height: 800 });
  await page.setContent("<!doctype html><html><body></body></html>", { waitUntil: "domcontentloaded" });

  const measurements = await page.evaluate(async ({ html, widthMm, heightPx6000 }) => {
    // ── A: iframe مثل الكود القديم (left:-10000px, h=6000px) ─────────────
    const iframeA = document.createElement("iframe");
    iframeA.style.cssText =
      `position:fixed;left:-10000px;top:0;width:${widthMm}mm;` +
      `height:${heightPx6000}px;border:0;opacity:0;pointer-events:none;`;
    document.body.appendChild(iframeA);
    const docA = iframeA.contentDocument;
    docA.open(); docA.write(html); docA.close();
    if (docA.fonts?.ready) await docA.fonts.ready;
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));

    const rootA  = docA.getElementById("receipt-root");
    const bodyA  = docA.body;
    const htmlA  = docA.documentElement;
    const measureA = {
      iframeH:          iframeA.style.height,
      iframeOffscreen:  true,
      rootScrollH:      rootA.scrollHeight,
      rootBCRH:         Math.round(rootA.getBoundingClientRect().height),
      bodyScrollH:      bodyA.scrollHeight,
      bodyBCRH:         Math.round(bodyA.getBoundingClientRect().height),
      htmlScrollH:      htmlA.scrollHeight,
      htmlBCRH:         Math.round(htmlA.getBoundingClientRect().height),
      rootWidth:        Math.round(rootA.getBoundingClientRect().width),
    };

    // ── B: نفس iframe بعد تصغيره إلى 1px (الإصلاح الثاني) ───────────────
    iframeA.style.height = "1px";
    await new Promise(r => requestAnimationFrame(r));
    const measureB = {
      iframeH:     "1px",
      rootScrollH: rootA.scrollHeight,
      rootBCRH:    Math.round(rootA.getBoundingClientRect().height),
      bodyScrollH: bodyA.scrollHeight,
      bodyBCRH:    Math.round(bodyA.getBoundingClientRect().height),
      htmlScrollH: htmlA.scrollHeight,
      htmlBCRH:    Math.round(htmlA.getBoundingClientRect().height),
      rootWidth:   Math.round(rootA.getBoundingClientRect().width),
    };

    // استعادة وتحقق استقرار
    iframeA.style.height = `${heightPx6000}px`;
    await new Promise(r => requestAnimationFrame(r));
    const measureRestore = {
      rootScrollH: rootA.scrollHeight,
      rootBCRH:    Math.round(rootA.getBoundingClientRect().height),
    };

    // ── C: iframe داخل viewport (left:0, z-index:-1) كما في الإصلاح الثاني ─
    const iframeC = document.createElement("iframe");
    iframeC.style.cssText =
      `position:fixed;left:0;top:0;width:${widthMm}mm;` +
      `height:${heightPx6000}px;border:0;opacity:0;pointer-events:none;z-index:-1;`;
    document.body.appendChild(iframeC);
    const docC = iframeC.contentDocument;
    docC.open(); docC.write(html); docC.close();
    if (docC.fonts?.ready) await docC.fonts.ready;
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));

    const rootC  = docC.getElementById("receipt-root");
    const bodyC  = docC.body;
    const htmlC  = docC.documentElement;

    // قياس بعد التصغير على إطار داخل viewport
    iframeC.style.height = "1px";
    await new Promise(r => requestAnimationFrame(r));
    const measureC = {
      iframeH:     "1px",
      iframePos:   "left:0 (in-viewport)",
      rootScrollH: rootC.scrollHeight,
      rootBCRH:    Math.round(rootC.getBoundingClientRect().height),
      bodyScrollH: bodyC.scrollHeight,
      bodyBCRH:    Math.round(bodyC.getBoundingClientRect().height),
      htmlScrollH: htmlC.scrollHeight,
      rootWidth:   Math.round(rootC.getBoundingClientRect().width),
    };
    iframeC.style.height = `${heightPx6000}px`;

    return { A: measureA, B: measureB, C: measureC, restore: measureRestore };
  }, { html, widthMm: PRINT_CONTENT_WIDTH_MM, heightPx6000: 6000 });

  // ═══ مرحلة 2: صفحة مستقلة (بدون iframe) — المرجع الموثوق ═══════════
  const refPage = await browser.newPage();
  const viewportW = Math.round(PRINT_CONTENT_WIDTH_MM * PX_PER_INCH / 25.4);
  await refPage.setViewport({ width: viewportW, height: 2000 });
  await refPage.setContent(html, { waitUntil: "networkidle0" });
  await refPage.evaluate(async () => {
    if (document.fonts?.ready) await document.fonts.ready;
  });

  const refMeas = await refPage.evaluate(() => {
    const root = document.getElementById("receipt-root");
    const body = document.body;
    return {
      rootScrollH: root.scrollHeight,
      rootBCRH:    Math.round(root.getBoundingClientRect().height),
      bodyScrollH: body.scrollHeight,
      bodyBCRH:    Math.round(body.getBoundingClientRect().height),
      rootWidth:   Math.round(root.getBoundingClientRect().width),
    };
  });

  // heightMm بالمعادلات المختلفة
  const refHeightMm = toMm(Math.max(refMeas.rootScrollH, refMeas.bodyScrollH));

  const oldMm   = toMm(Math.max(
    measurements.A.bodyScrollH, measurements.A.htmlScrollH,
    measurements.A.bodyBCRH,   measurements.A.htmlBCRH,
    measurements.A.rootScrollH
  ));
  const fix1Mm  = toMm(Math.max(measurements.A.bodyBCRH, measurements.A.rootBCRH));
  const fix2aMm = toMm(Math.max(measurements.B.rootScrollH, measurements.B.bodyScrollH)); // offscreen+1px
  const fix2bMm = toMm(Math.max(measurements.C.rootScrollH, measurements.C.bodyScrollH)); // inview+1px

  // ═══ مرحلة 3: PDF بـ heightMm من الصفحة المستقلة ═══════════════════
  await refPage.evaluate(({ h, w, m }) => {
    const s = document.createElement("style");
    s.textContent = `@page { size: ${w}mm ${h}mm; margin: ${m}mm; }`;
    document.head.appendChild(s);
  }, { h: refHeightMm, w: PRINT_PAGE_WIDTH_MM, m: PRINT_PAGE_MARGIN_MM });

  const pdfPath = resolve(OUT, `${label}.pdf`);
  await refPage.pdf({
    path: pdfPath,
    width: `${PRINT_PAGE_WIDTH_MM}mm`,
    height: `${refHeightMm}mm`,
    printBackground: true,
    preferCSSPageSize: true,
    margin: {
      top:    `${PRINT_PAGE_MARGIN_MM}mm`,
      bottom: `${PRINT_PAGE_MARGIN_MM}mm`,
      left:   `${PRINT_PAGE_MARGIN_MM}mm`,
      right:  `${PRINT_PAGE_MARGIN_MM}mm`,
    },
  });

  await refPage.close();
  await page.close();

  // استخراج أبعاد PDF
  const pdfBuf = readFileSync(pdfPath).toString("latin1");
  const pagesCount = (pdfBuf.match(/\/Type\s*\/Page[^s]/g) ?? []).length;
  const mediaMatch = pdfBuf.match(/\/MediaBox\s*\[\s*([\d\.\s]+?)\s*\]/);
  const mb = mediaMatch ? mediaMatch[1].trim().split(/\s+/).map(Number) : null;
  const pdfWmm = mb ? ((mb[2] - mb[0]) * 25.4 / 72).toFixed(1) : "?";
  const pdfHmm = mb ? ((mb[3] - mb[1]) * 25.4 / 72).toFixed(1) : "?";

  rows.push({
    label, measurements, refMeas,
    oldMm, fix1Mm, fix2aMm, fix2bMm, refHeightMm,
    pdfWmm, pdfHmm, pagesCount,
  });
}

await browser.close();

// ─── التقرير الكامل ───────────────────────────────────────────────
const SEP = "─".repeat(100);
const DBL = "═".repeat(100);

console.log(DBL);
console.log("  BROWSER MEASUREMENT REPORT — Chrome via puppeteer-core");
console.log("  iframe width = " + PRINT_CONTENT_WIDTH_MM + "mm | @page margin = " + PRINT_PAGE_MARGIN_MM + "mm");
console.log(DBL);

for (const r of rows) {
  const m = r.measurements;
  console.log(`\n${DBL}`);
  console.log(`  CASE: ${r.label}`);
  console.log(SEP);

  console.log("  [A] iframe 6000px, left:-10000px (OFF-SCREEN)");
  console.log(`      root.scrollHeight    = ${m.A.rootScrollH} px`);
  console.log(`      root.getBCR().height = ${m.A.rootBCRH} px`);
  console.log(`      body.scrollHeight    = ${m.A.bodyScrollH} px`);
  console.log(`      body.getBCR().height = ${m.A.bodyBCRH} px`);
  console.log(`      html.scrollHeight    = ${m.A.htmlScrollH} px`);
  console.log(`      html.getBCR().height = ${m.A.htmlBCRH} px`);
  console.log(`      root width           = ${m.A.rootWidth} px`);

  console.log("  [B] same iframe shrunk to 1px (OFF-SCREEN)");
  console.log(`      root.scrollHeight    = ${m.B.rootScrollH} px`);
  console.log(`      root.getBCR().height = ${m.B.rootBCRH} px`);
  console.log(`      body.scrollHeight    = ${m.B.bodyScrollH} px`);
  console.log(`      html.scrollHeight    = ${m.B.htmlScrollH} px`);
  console.log(`      root width (wrap?)   = ${m.B.rootWidth} px`);

  console.log("  [C] iframe 1px, left:0 (IN-VIEWPORT, z-index:-1)");
  console.log(`      root.scrollHeight    = ${m.C.rootScrollH} px`);
  console.log(`      root.getBCR().height = ${m.C.rootBCRH} px`);
  console.log(`      body.scrollHeight    = ${m.C.bodyScrollH} px`);
  console.log(`      html.scrollHeight    = ${m.C.htmlScrollH} px`);
  console.log(`      root width (wrap?)   = ${m.C.rootWidth} px`);

  console.log("  [restore A to 6000px — stability check]");
  console.log(`      root.scrollHeight    = ${m.restore.rootScrollH} px  ${m.restore.rootScrollH === m.A.rootScrollH ? "(stable)" : "CHANGED!"}`);
  console.log(`      root.getBCR()        = ${m.restore.rootBCRH} px`);

  console.log("  [REF] standalone page, viewport=" + Math.round(PRINT_CONTENT_WIDTH_MM * PX_PER_INCH / 25.4) + "px wide");
  console.log(`      root.scrollHeight    = ${r.refMeas.rootScrollH} px`);
  console.log(`      root.getBCR()        = ${r.refMeas.rootBCRH} px`);
  console.log(`      body.scrollHeight    = ${r.refMeas.bodyScrollH} px`);
  console.log(`      root width           = ${r.refMeas.rootWidth} px`);

  console.log("  [heightMm by formula]");
  console.log(`      OLD  (max scroll, iframe 6000px)  : ${r.oldMm} mm  ← @page يُرسل للطابعة`);
  console.log(`      FIX1 (getBCR,    iframe 6000px)   : ${r.fix1Mm} mm`);
  console.log(`      FIX2a(1px shrink, offscreen)      : ${r.fix2aMm} mm`);
  console.log(`      FIX2b(1px shrink, in-viewport)    : ${r.fix2bMm} mm`);
  console.log(`      REF  (standalone page)            : ${r.refHeightMm} mm  ← المرجع`);

  console.log("  [PDF]");
  console.log(`      pages = ${r.pagesCount}  size = ${r.pdfWmm} x ${r.pdfHmm} mm`);
}

// ─── جدول ملخص ──────────────────────────────────────────────────
console.log("\n" + DBL);
console.log("  SUMMARY TABLE");
console.log(DBL);
console.log(
  "case".padEnd(12),
  "OLD_mm".padStart(8),
  "FIX1_mm".padStart(8),
  "FIX2a_mm".padStart(9),
  "FIX2b_mm".padStart(9),
  "REF_mm".padStart(8),
  "PDF_mm".padStart(8),
  "pages".padStart(6),
  "wrapOK?".padStart(9),
);
for (const r of rows) {
  const wrapA = r.measurements.B.rootWidth;
  const wrapC = r.measurements.C.rootWidth;
  const refW  = r.refMeas.rootWidth;
  // إذا العرض اختلف بأكثر من 5px عن المرجع → النص تغير
  const wrapOK = Math.abs(wrapA - refW) <= 5 && Math.abs(wrapC - refW) <= 5 ? "YES" : "NO!";
  console.log(
    r.label.padEnd(12),
    String(r.oldMm).padStart(8),
    String(r.fix1Mm).padStart(8),
    String(r.fix2aMm).padStart(9),
    String(r.fix2bMm).padStart(9),
    String(r.refHeightMm).padStart(8),
    String(r.pdfHmm).padStart(8),
    String(r.pagesCount).padStart(6),
    wrapOK.padStart(9),
  );
}

console.log("\n" + DBL);
console.log("  KEY FINDINGS:");
console.log(DBL);

const allOld6000 = rows.every(r => r.measurements.A.htmlScrollH === 6000);
const fix1BcrGt0 = rows.every(r => r.measurements.A.rootBCRH > 50);
const fix2aMatch = rows.every(r => Math.abs(r.fix2aMm - r.refHeightMm) <= 10);
const fix2bMatch = rows.every(r => Math.abs(r.fix2bMm - r.refHeightMm) <= 10);
const noExtraPages = rows.every(r => r.pagesCount === 1);
const wrapStable = rows.every(r =>
  Math.abs(r.measurements.B.rootWidth - r.refMeas.rootWidth) <= 5
);

console.log(`  html.scrollHeight=6000 (proves old bug):       ${allOld6000 ? "YES — confirmed" : "PARTIAL"}`);
console.log(`  root.getBCR > 0 when offscreen (fix1 valid?): ${fix1BcrGt0 ? "YES" : "NO — fix1 returns 0!"}`);
console.log(`  FIX2a (offscreen+1px) matches REF (±10mm):    ${fix2aMatch ? "YES" : "NO"}`);
console.log(`  FIX2b (inview+1px)   matches REF (±10mm):    ${fix2bMatch ? "YES" : "NO"}`);
console.log(`  PDF single page:                               ${noExtraPages ? "YES" : "NO — multiple pages!"}`);
console.log(`  Root width stable (no rewrap at 1px):         ${wrapStable ? "YES" : "NO — text reflows!"}`);

console.log("\nPDFs:", OUT);
console.log(DBL);
