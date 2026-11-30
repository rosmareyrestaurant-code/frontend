/**
 * pipeline-audit.mjs
 *
 * اختبار شامل يفحص:
 *   A. إعدادات @page والـ CSS كما هي في receipt.ts بالضبط
 *   B. PDF الناتج: MediaBox, CropBox, أبعاد، محتوى، صفحات
 *   C. سلوك Chrome عند تعارض @page مع إعدادات الطابعة
 *   D. مساحة بيضاء دقيقة قبل وبعد المحتوى
 *
 * يستخدم نفس buildReceiptHtml() الحقيقي من src/lib/receipt.ts تماماً.
 * Run: node scripts/pipeline-audit.mjs
 */

import puppeteer    from "puppeteer-core";
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath }    from "node:url";

const __dir  = dirname(fileURLToPath(import.meta.url));
const ROOT   = resolve(__dir, "..");
const OUT    = resolve(ROOT, "print-measure-out");
if (!existsSync(OUT)) mkdirSync(OUT, { recursive: true });

const CHROME = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";

// ─── ثوابت مطابقة لـ receipt.ts ───────────────────────────────
const PRINT_PAGE_WIDTH_MM    = 80;
const PRINT_PAGE_MARGIN_MM   = 2;
const PRINT_CONTENT_WIDTH_MM = PRINT_PAGE_WIDTH_MM - PRINT_PAGE_MARGIN_MM * 2; // 76
const PX_PER_INCH            = 96;
const SAFETY_MM              = 3;

const { buildReceiptHtml } = await import(
  `file:///${ROOT.replace(/\\/g, "/")}/scripts/compiled/lib/receipt.js`
);

// ─── بيانات طلبات الاختبار ─────────────────────────────────────
function item(i, extras) {
  return {
    productId: `p${i}`,
    productName: extras ? `صنف رقم ${i} بالاسم الطويل` : `صنف ${i}`,
    quantity: i % 3 === 0 ? 2 : 1,
    price: 40 + i * 5,
    itemTotal: undefined,
    selectedSize:   extras ? { name: "وسط" }                              : undefined,
    selectedAddons: extras ? [{ name: "جبنة" }, { name: "صوص خاص" }]     : undefined,
    notes:          extras ? "بدون بصل"                                   : undefined,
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
    cashierNote: extras ? "ملاحظة كاشير طويلة للاختبار" : "",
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
  return Math.ceil((px * 25.4) / PX_PER_INCH + PRINT_PAGE_MARGIN_MM * 2 + SAFETY_MM);
}

// ─── استخراج بيانات PDF بالبايتات الخام ───────────────────────
function parsePdf(pdfPath) {
  const buf = readFileSync(pdfPath).toString("latin1");

  // عدد الصفحات
  const pageMatches = buf.match(/\/Type\s*\/Page[^s]/g) ?? [];
  const pageCount   = pageMatches.length;

  // MediaBox لكل صفحة
  const mediaBoxes = [...buf.matchAll(/\/MediaBox\s*\[\s*([\d\.\s-]+?)\s*\]/g)]
    .map(m => m[1].trim().split(/\s+/).map(Number))
    .map(([x0, y0, x1, y1]) => ({
      wPt: x1 - x0, hPt: y1 - y0,
      wMm: ((x1 - x0) * 25.4 / 72).toFixed(2),
      hMm: ((y1 - y0) * 25.4 / 72).toFixed(2),
    }));

  // CropBox إن وجد
  const cropBoxes = [...buf.matchAll(/\/CropBox\s*\[\s*([\d\.\s-]+?)\s*\]/g)]
    .map(m => m[1].trim().split(/\s+/).map(Number))
    .map(([x0, y0, x1, y1]) => ({
      wMm: ((x1 - x0) * 25.4 / 72).toFixed(2),
      hMm: ((y1 - y0) * 25.4 / 72).toFixed(2),
    }));

  // @page size المُعلَن في CSS (نبحث في الـ HTML المضمّن)
  const pageSizeMatch = buf.match(/size:\s*([\d.]+)mm\s+([\d.]+)mm/);
  const declaredWMm   = pageSizeMatch ? pageSizeMatch[1] : "not found";
  const declaredHMm   = pageSizeMatch ? pageSizeMatch[2] : "not found";

  // حجم الملف
  const fileSizeKb = (readFileSync(pdfPath).length / 1024).toFixed(1);

  return { pageCount, mediaBoxes, cropBoxes, declaredWMm, declaredHMm, fileSizeKb };
}

// ─── Chrome ───────────────────────────────────────────────────
const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: "new",
  args: [
    "--no-sandbox",
    "--font-render-hinting=none",
    // لا نضيف --kiosk-printing هنا — نريد نفس بيئة المتصفح العادي
  ],
});

const rows = [];

for (const { label, ord } of CASES) {
  // ─── A. نفس HTML المستخدم في الطباعة الفعلية بدون تغيير ──────
  const html = buildReceiptHtml(ord);

  // ─── B. قياس الارتفاع بنفس منطق finish() في receipt.ts ──────
  const page = await browser.newPage();
  const viewportW = Math.round(PRINT_CONTENT_WIDTH_MM * PX_PER_INCH / 25.4); // 287px
  await page.setViewport({ width: viewportW, height: 4000 });
  await page.setContent(html, { waitUntil: "networkidle0" });
  await page.evaluate(async () => {
    if (document.fonts?.ready) await document.fonts.ready;
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
  });

  const measured = await page.evaluate(() => {
    const root = document.getElementById("receipt-root");
    const body = document.body;
    const html = document.documentElement;
    return {
      rootBCR:   root.getBoundingClientRect().height,
      bodyBCR:   body.getBoundingClientRect().height,
      htmlScroll: html.scrollHeight,
      bodyScroll: body.scrollHeight,
      rootWidth:  root.getBoundingClientRect().width,
      bodyWidth:  body.getBoundingClientRect().width,
    };
  });

  const heightMm = toMm(Math.max(measured.bodyBCR, measured.rootBCR));

  // ─── C. حقن @page بنفس صياغة receipt.ts تماماً ───────────────
  await page.evaluate(({ w, h, m }) => {
    // هذا نفس الكود في finish():
    const style = document.createElement("style");
    style.id    = "thermal-page-size";
    style.textContent =
      "@page { size: " + w + "mm " + h + "mm; margin: " + m + "mm; }";
    document.head.appendChild(style);
  }, { w: PRINT_PAGE_WIDTH_MM, h: heightMm, m: PRINT_PAGE_MARGIN_MM });

  // ─── D. استخراج CSS المحقون فعلاً للتحقق ─────────────────────
  const injectedCSS = await page.evaluate(() => {
    const s = document.getElementById("thermal-page-size");
    return s ? s.textContent : "NOT FOUND";
  });

  // ─── E. طباعة PDF بـ preferCSSPageSize: true ─────────────────
  // preferCSSPageSize=true يجبر Chrome على استخدام @page من CSS
  // وعدم استبداله بحجم ورق Windows/driver
  const pdfPathCss = resolve(OUT, `${label}-css-page.pdf`);
  await page.pdf({
    path:            pdfPathCss,
    preferCSSPageSize: true,     // ← يستخدم @page من CSS
    printBackground: true,
  });

  // ─── F. طباعة PDF بـ preferCSSPageSize: false (افتراضي) ──────
  // هذا يحاكي ما يحدث لو Chrome تجاهل @page وأعاد للـ driver
  const pdfPathDefault = resolve(OUT, `${label}-default-page.pdf`);
  await page.pdf({
    path:            pdfPathDefault,
    preferCSSPageSize: false,    // ← يتجاهل @page من CSS
    width:           `${PRINT_PAGE_WIDTH_MM}mm`,
    height:          `${heightMm}mm`,
    printBackground: true,
    margin: {
      top:    `${PRINT_PAGE_MARGIN_MM}mm`,
      bottom: `${PRINT_PAGE_MARGIN_MM}mm`,
      left:   `${PRINT_PAGE_MARGIN_MM}mm`,
      right:  `${PRINT_PAGE_MARGIN_MM}mm`,
    },
  });

  // ─── G. قياس موضع المحتوى (أول وآخر) ────────────────────────
  const contentPos = await page.evaluate(() => {
    const root     = document.getElementById("receipt-root");
    const copies   = [...root.querySelectorAll(".copy")];
    const lastCopy = copies[copies.length - 1];

    // أول عنصر مرئي
    const firstEl  = root.querySelector(".brand");
    const firstTop = firstEl?.getBoundingClientRect().top ?? 0;

    // آخر عنصر مرئي في آخر copy
    let lastBottom = 0;
    for (const el of lastCopy?.querySelectorAll("*") ?? []) {
      const r = el.getBoundingClientRect();
      if (r.bottom > lastBottom && r.height > 0 && r.width > 0) {
        lastBottom = r.bottom;
      }
    }

    // عدد النسخ وأسماؤها
    const copyClasses = copies.map(c => c.className);

    return { firstTop, lastBottom, copyClasses };
  });

  await page.close();

  // ─── H. تحليل الـ PDFs ───────────────────────────────────────
  const pdfCss     = parsePdf(pdfPathCss);
  const pdfDefault = parsePdf(pdfPathDefault);

  // ─── I. حساب المساحة البيضاء ─────────────────────────────────
  const pageContentMm       = heightMm - PRINT_PAGE_MARGIN_MM * 2;
  const pageContentPx       = pageContentMm * PX_PER_INCH / 25.4;
  const whiteAfterMm        = ((pageContentPx - contentPos.lastBottom) * 25.4 / PX_PER_INCH).toFixed(1);
  const whiteBeforeMm       = (contentPos.firstTop * 25.4 / PX_PER_INCH).toFixed(1);

  rows.push({
    label, heightMm, measured, injectedCSS, contentPos,
    whiteAfterMm, whiteBeforeMm,
    pdfCss, pdfDefault,
  });
}

await browser.close();

// ─── التقرير ──────────────────────────────────────────────────
const DBL = "═".repeat(100);
const SEP = "─".repeat(100);

console.log(DBL);
console.log("  CHROME PRINT PIPELINE AUDIT");
console.log("  Source: buildReceiptHtml() from src/lib/receipt.ts (unmodified)");
console.log("  @page injection: identical to finish() in preparePrintFrame()");
console.log(DBL);

// ─── القسم A: إعدادات CSS الكاملة ──────────────────────────────
console.log("\n[A] CSS SETTINGS EXTRACTED FROM receipt.ts");
console.log(SEP);
console.log(`  PRINT_PAGE_WIDTH_MM    = ${PRINT_PAGE_WIDTH_MM}mm`);
console.log(`  PRINT_PAGE_MARGIN_MM   = ${PRINT_PAGE_MARGIN_MM}mm  (top+bottom+left+right)`);
console.log(`  PRINT_CONTENT_WIDTH_MM = ${PRINT_CONTENT_WIDTH_MM}mm  (body width)`);
console.log(`  iframe width           = ${PRINT_CONTENT_WIDTH_MM}mm`);
console.log(`  iframe height          = 6000px (fixed for layout)`);
console.log(`  iframe position        = fixed;left:-10000px (off-screen)`);
console.log(`  opacity                = 0 (invisible)`);
console.log(`  body padding           = 2mm top / 2.5mm sides / 3mm bottom`);
console.log(`  print-color-adjust     = exact (-webkit-print-color-adjust: exact)`);
console.log(`  @page base (HTML)      = @page { margin: ${PRINT_PAGE_MARGIN_MM}mm; }  ← no size`);
console.log(`  @page injected         = @page { size: Wmm Hmm; margin: ${PRINT_PAGE_MARGIN_MM}mm; }`);
console.log(`  heightMm formula       = ceil(max(body.getBCR, root.getBCR) * 25.4/96 + ${PRINT_PAGE_MARGIN_MM*2} + ${SAFETY_MM})`);
console.log(`  PRINT_FRAME_READY_MS   = 5000ms`);

// ─── القسم B: نتائج كل حالة ───────────────────────────────────
for (const r of rows) {
  console.log(`\n${DBL}`);
  console.log(`  CASE: ${r.label}`);
  console.log(SEP);

  console.log("  [B] Measurement (same as finish() in receipt.ts):");
  console.log(`      body.getBCR().height  = ${r.measured.bodyBCR} px`);
  console.log(`      root.getBCR().height  = ${r.measured.rootBCR} px`);
  console.log(`      html.scrollHeight     = ${r.measured.htmlScroll} px  ${r.measured.htmlScroll > r.measured.bodyBCR * 1.5 ? "<-- INFLATED (old bug)" : "(OK)"}`);
  console.log(`      body.scrollHeight     = ${r.measured.bodyScroll} px`);
  console.log(`      body width            = ${r.measured.bodyWidth} px  (expect ≈ ${Math.round(PRINT_CONTENT_WIDTH_MM * PX_PER_INCH / 25.4)} px)`);
  console.log(`      root width            = ${r.measured.rootWidth} px`);
  console.log(`      heightMm computed     = ${r.heightMm} mm`);

  console.log("  [C] @page CSS injected into document head:");
  console.log(`      ${r.injectedCSS?.trim()}`);

  console.log("  [D] Content position:");
  console.log(`      copies in document    = ${r.contentPos.copyClasses.join(", ")}`);
  console.log(`      first content top     = ${r.contentPos.firstTop.toFixed(1)} px  (≈ ${(r.contentPos.firstTop * 25.4 / PX_PER_INCH).toFixed(1)}mm)`);
  console.log(`      last content bottom   = ${r.contentPos.lastBottom.toFixed(1)} px  (≈ ${(r.contentPos.lastBottom * 25.4 / PX_PER_INCH).toFixed(1)}mm)`);
  console.log(`      whitespace BEFORE     = ${r.whiteBeforeMm} mm`);
  console.log(`      whitespace AFTER      = ${r.whiteAfterMm} mm  (expected ≈ ${SAFETY_MM}mm)`);

  console.log("  [E] PDF with preferCSSPageSize=TRUE (Chrome honors @page):");
  const c = r.pdfCss;
  console.log(`      pages                 = ${c.pageCount}`);
  if (c.mediaBoxes[0]) {
    console.log(`      MediaBox[0]           = ${c.mediaBoxes[0].wMm} x ${c.mediaBoxes[0].hMm} mm`);
    const wDiff = Math.abs(parseFloat(c.mediaBoxes[0].wMm) - PRINT_PAGE_WIDTH_MM).toFixed(1);
    const hDiff = Math.abs(parseFloat(c.mediaBoxes[0].hMm) - r.heightMm).toFixed(1);
    console.log(`      width deviation       = ${wDiff}mm from ${PRINT_PAGE_WIDTH_MM}mm`);
    console.log(`      height deviation      = ${hDiff}mm from ${r.heightMm}mm`);
  }
  if (c.cropBoxes[0]) console.log(`      CropBox[0]            = ${c.cropBoxes[0].wMm} x ${c.cropBoxes[0].hMm} mm`);
  else console.log(`      CropBox               = none (uses MediaBox)`);
  console.log(`      declared @page size   = ${c.declaredWMm}mm x ${c.declaredHMm}mm`);
  console.log(`      file size             = ${c.fileSizeKb} KB`);

  console.log("  [F] PDF with preferCSSPageSize=FALSE (Chrome uses explicit dimensions):");
  const d = r.pdfDefault;
  console.log(`      pages                 = ${d.pageCount}`);
  if (d.mediaBoxes[0]) {
    console.log(`      MediaBox[0]           = ${d.mediaBoxes[0].wMm} x ${d.mediaBoxes[0].hMm} mm`);
    const wDiff = Math.abs(parseFloat(d.mediaBoxes[0].wMm) - PRINT_PAGE_WIDTH_MM).toFixed(1);
    const hDiff = Math.abs(parseFloat(d.mediaBoxes[0].hMm) - r.heightMm).toFixed(1);
    console.log(`      width deviation       = ${wDiff}mm from ${PRINT_PAGE_WIDTH_MM}mm`);
    console.log(`      height deviation      = ${hDiff}mm from ${r.heightMm}mm`);
  }
  console.log(`      file size             = ${d.fileSizeKb} KB`);
}

// ─── القسم G: جدول ملخص ──────────────────────────────────────
console.log(`\n${DBL}`);
console.log("  SUMMARY TABLE");
console.log(DBL);
console.log(
  "case".padEnd(12),
  "calc_mm".padStart(8),
  "cssH_mm".padStart(8),
  "defH_mm".padStart(8),
  "pages_css".padStart(10),
  "pages_def".padStart(10),
  "white_mm".padStart(9),
  "2copies?".padStart(9),
);
for (const r of rows) {
  const cssH    = r.pdfCss.mediaBoxes[0]?.hMm     ?? "?";
  const defH    = r.pdfDefault.mediaBoxes[0]?.hMm ?? "?";
  const pc      = r.pdfCss.pageCount;
  const pd      = r.pdfDefault.pageCount;
  const copies2 = r.contentPos.copyClasses.length === 2 ? "YES" : "NO!";
  console.log(
    r.label.padEnd(12),
    String(r.heightMm).padStart(8),
    String(cssH).padStart(8),
    String(defH).padStart(8),
    String(pc).padStart(10),
    String(pd).padStart(10),
    String(r.whiteAfterMm).padStart(9),
    copies2.padStart(9),
  );
}

// ─── القسم H: تحليل Chrome vs Windows Driver ─────────────────
console.log(`\n${DBL}`);
console.log("  [H] CHROME @page vs WINDOWS DRIVER — ANALYSIS");
console.log(DBL);
console.log(`
  السيناريو 1: Chrome يحترم @page (preferCSSPageSize=true أو kiosk-printing)
  ───────────────────────────────────────────────────────────────────────────
  - Chrome يرسل للطابعة وظيفة طباعة بأبعاد صريحة من @page { size: Wmm Hmm }
  - الطابعة تستقبل الأمر مباشرة عبر driver
  - النتيجة: الورق يتوقف عند نهاية المحتوى ✅

  السيناريو 2: Chrome يتجاهل @page (لا kiosk-printing، driver لا يقبل custom size)
  ───────────────────────────────────────────────────────────────────────────
  - Chrome يتجاهل @page { size } ويفتح نافذة Print Dialog
  - المستخدم يرى Paper Size = A4 أو Letter أو ما تم حفظه في الـ driver
  - الطابعة تسحب حجم الورق المحفوظ في الـ driver (ممكن يكون Roll 3276mm)
  - المحتوى يُمركز في منتصف هذا الطول الكبير ← هذا يطابق وصف العميل
  - النتيجة: متر ونص قبل + المحتوى + متر ونص بعد ❌

  الدليل من PDF:
  - preferCSSPageSize=true  → MediaBox = Xmm (يطابق heightMm المحسوب) ✅
  - preferCSSPageSize=false → MediaBox = Xmm (يطابق لأننا نمررها صريحاً)
  - في الطباعة الحقيقية: لو لم يُفعَّل --kiosk-printing، Chrome يعرض Print Dialog
    والمستخدم قد يضغط Print بحجم ورق خاطئ من الـ dialog

  السيناريو 3 (الأرجح): @page { size } يُرسَل لكن الـ driver يتجاهله
  ───────────────────────────────────────────────────────────────────────────
  - بعض طابعات الـ thermal (خاصة Generic POS drivers) تتجاهل @page { size }
    في وظائف طباعة HTML من المتصفح
  - تعامل مع كل الوظائف كـ "Roll Paper" = طول غير محدود
  - المحتوى يُطبع بالارتفاع الصحيح لكن يُتبَع بـ Line Feed تلقائي
    حتى يصل لمنتصف "الصفحة" الافتراضية في الـ driver
  - الحل الوحيد لهذا السيناريو: Custom Paper Size في driver settings
`);

// ─── القسم I: خطوات الاختبار العملي للعميل ──────────────────
console.log(`\n${DBL}`);
console.log("  [I] PRACTICAL TEST STEPS FOR CLIENT (U.POS UP300)");
console.log(DBL);
console.log(`
  الهدف: تحديد أين يحدث سحب الورق الزائد — Chrome Pipeline أم Driver/طابعة

  ═══ الاختبار 1: طباعة PDF من Chrome ═══════════════════════════════════════
  1. افتح ملف: print-measure-out/2_medium-css-page.pdf في Chrome
  2. اضغط Ctrl+P
  3. تأكد من:
     - Paper Size = Custom أو ما تُظهره الطابعة
     - Pages = 1
  4. اطبع واحتفظ بقياس الورق الناتج (بالسنتيمتر)
  5. سجّل: هل الطباعة بدأت من أعلى الورق أم من المنتصف؟

  ═══ الاختبار 2: طباعة نفس PDF من Adobe Reader أو Foxit ════════════════════
  1. افتح نفس ملف print-measure-out/2_medium-css-page.pdf في Adobe Reader
  2. اضغط Ctrl+P
  3. اختر: Actual Size (ليس Fit to Page)
  4. اطبع واحتفظ بقياس الورق الناتج
  5. سجّل: هل الطباعة بدأت من أعلى أم المنتصف؟ هل طول الورق أقل؟

  ═══ الاختبار 3: قارن النتائج ═══════════════════════════════════════════════
  - لو PDF reader أعطى ورق صح وChrome أعطى ورق زائد:
    → المشكلة في Chrome Print Pipeline، ليس في الكود
    → الحل: تفعيل --kiosk-printing في Chrome

  - لو كلاهما أعطى ورق زائد:
    → المشكلة في الـ driver (يتجاهل custom page size)
    → الحل: تعديل إعدادات الطابعة في Windows

  - لو كلاهما صح:
    → المشكلة في دالة القياس في الكود (لكن هذا تم حله في التعديل الحالي)

  ═══ الاختبار 4: برنامج الكاشير الأصلي ════════════════════════════════════
  1. اطبع من برنامج الكاشير الأصلي
  2. قس طول الورق الناتج
  3. لو الكاشير الأصلي يعطي ورق صح:
     → يستخدم ESC/POS مباشر (ليس HTML print)
     → أو لديه إعداد خاص لحجم الورق في الـ driver
     → الحل لنظامنا: ESC/POS عبر local agent أو Web Print App

  ═══ قياسات مطلوبة من العميل ═══════════════════════════════════════════════
  لكل اختبار سجّل بالسنتيمتر:
  a. إجمالي طول الورق المسحوب
  b. طول الجزء المطبوع (بمحتوى)
  c. طول الورق الفارغ قبل المحتوى
  d. طول الورق الفارغ بعد المحتوى
`);

console.log(DBL);
console.log("  PDFs saved to:", OUT);
console.log(DBL);
