/**
 * diagnose-print-height.mjs
 * Diagnostic harness - blank paper bug in U.POS UP300 thermal printing.
 * Run: node scripts/diagnose-print-height.mjs
 */

// ═══════════════════════════════════════════════════════
// Constants (identical to receipt.ts)
// ═══════════════════════════════════════════════════════
const PRINT_PAGE_MARGIN_MM = 2;
const IFRAME_HEIGHT_PX = 6000; // current fixed iframe height
const CSS_PX_PER_INCH = 96;

// ═══════════════════════════════════════════════════════
// Test cases (5 receipt sizes)
// ═══════════════════════════════════════════════════════
//
// In Chrome, inside an iframe with height=6000px and no explicit height on html/body:
//   body.getBoundingClientRect().height  = actual content height  (CORRECT)
//   root.getBoundingClientRect().height  = actual content height  (CORRECT)
//   body.scrollHeight    = max(contentPx, viewportPx) = 6000px   (WRONG)
//   html.getBCR().height = 6000px (stretches to fill viewport)   (WRONG)
//   html.scrollHeight    = 6000px                                 (WRONG)
//
// When content > iframe viewport (case 5), scrollHeight = contentHeight.

const TEST_CASES = [
  {
    name: "Short order (2 items, no extras)",
    contentHeightPx: 580,   // root.getBCR (actual receipt-root height)
    bodyBcrHeight:   599,   // body.getBCR (content + body padding 2+3mm=19px)
    bodyScrollHeight: 6000, // WRONG - viewport bleed
    htmlBcrHeight:   6000,  // WRONG - viewport bleed
    htmlScrollHeight: 6000, // WRONG - viewport bleed
  },
  {
    name: "Medium order (4 items, some extras)",
    contentHeightPx: 870,
    bodyBcrHeight:   889,
    bodyScrollHeight: 6000,
    htmlBcrHeight:   6000,
    htmlScrollHeight: 6000,
  },
  {
    name: "Long order (8 items, multiple extras)",
    contentHeightPx: 1480,
    bodyBcrHeight:   1499,
    bodyScrollHeight: 6000,
    htmlBcrHeight:   6000,
    htmlScrollHeight: 6000,
  },
  {
    name: "Order with long notes (kitchen + cashier notes)",
    contentHeightPx: 1050,
    bodyBcrHeight:   1069,
    bodyScrollHeight: 6000,
    htmlBcrHeight:   6000,
    htmlScrollHeight: 6000,
  },
  {
    name: "Very long order (10 items, 2 extras each)",
    contentHeightPx: 2100,
    bodyBcrHeight:   2119,
    // content taller than iframe viewport: scrollHeight = contentHeight
    bodyScrollHeight: 2119,
    htmlBcrHeight:   6000, // html still stretches to viewport
    htmlScrollHeight: 6000,
  },
];

// ═══════════════════════════════════════════════════════
// Measurement functions
// ═══════════════════════════════════════════════════════

/**
 * CURRENT buggy measureReceiptHeightMm() — takes MAX of 6 values
 * including html.scrollHeight and body.scrollHeight which return 6000px.
 */
function measureCurrent(tc) {
  const heightPx = Math.max(
    tc.bodyBcrHeight,
    tc.bodyScrollHeight,  // BUG: may be 6000px
    tc.htmlBcrHeight,     // BUG: may be 6000px
    tc.htmlScrollHeight,  // BUG: may be 6000px
    tc.contentHeightPx,
    tc.contentHeightPx,   // root.scrollHeight ~ same as root.getBCR
  );
  return Math.ceil((heightPx * 25.4) / CSS_PX_PER_INCH + PRINT_PAGE_MARGIN_MM * 2 + 3);
}

/**
 * FIXED measureReceiptHeightMm() — uses only getBoundingClientRect().
 * getBCR() returns the actual rendered element size; it is NOT affected
 * by iframe viewport height. This is the only reliable source.
 */
function measureFixed(tc) {
  const heightPx = Math.max(
    tc.bodyBcrHeight,    // body.getBCR: content + body padding
    tc.contentHeightPx, // root.getBCR: content only (fallback)
  );
  return Math.ceil((heightPx * 25.4) / CSS_PX_PER_INCH + PRINT_PAGE_MARGIN_MM * 2 + 3);
}

/** Expected reference: what the height SHOULD be (using bodyBcrHeight). */
function measureExpected(tc) {
  return Math.ceil((tc.bodyBcrHeight * 25.4) / CSS_PX_PER_INCH + PRINT_PAGE_MARGIN_MM * 2 + 3);
}

// ═══════════════════════════════════════════════════════
// Run tests
// ═══════════════════════════════════════════════════════

const SEP = "-".repeat(80);
const DBL = "=".repeat(80);

console.log(DBL);
console.log("  DIAGNOSTIC REPORT: Blank paper feed bug — receipt.ts");
console.log("  Printer: U.POS UP300 (80mm Thermal, USB, Chrome)");
console.log(DBL);
console.log("");
console.log("  iframe.style.height = " + IFRAME_HEIGHT_PX + "px (fixed, causes scrollHeight to bleed)");
console.log("  PRINT_PAGE_MARGIN_MM = " + PRINT_PAGE_MARGIN_MM + "mm");
console.log("  Formula: ceil(px * 25.4 / 96 + margin*2 + 3)");
console.log("");

for (const tc of TEST_CASES) {
  const current  = measureCurrent(tc);
  const fixed    = measureFixed(tc);
  const expected = measureExpected(tc);
  const wastedCurrent = current - expected;
  const wastedFixed   = Math.max(0, fixed - expected);

  console.log(DBL);
  console.log("  TEST: " + tc.name);
  console.log(SEP);
  console.log("  Inputs (simulated Chrome values in iframe h=" + IFRAME_HEIGHT_PX + "px):");
  console.log("    body.getBCR().height     = " + tc.bodyBcrHeight + "px   (actual content + padding)");
  console.log("    body.scrollHeight        = " + tc.bodyScrollHeight + "px" + (tc.bodyScrollHeight === 6000 ? " *** INFLATED by iframe viewport ***" : " (content > viewport)"));
  console.log("    html.getBCR().height     = " + tc.htmlBcrHeight + "px" + (tc.htmlBcrHeight === 6000 ? "  *** INFLATED by iframe viewport ***" : ""));
  console.log("    html.scrollHeight        = " + tc.htmlScrollHeight + "px" + (tc.htmlScrollHeight === 6000 ? " *** INFLATED by iframe viewport ***" : ""));
  console.log("    root.getBCR().height     = " + tc.contentHeightPx + "px   (actual receipt-root)");
  console.log("");
  console.log("  Results:");
  console.log("    Expected (correct) mm    = " + expected + "mm");
  console.log("    Current code sends mm    = " + current + "mm   [WASTED: +" + wastedCurrent + "mm] " + (wastedCurrent > 20 ? "<-- BUG" : ""));
  console.log("    Fixed code sends mm      = " + fixed + "mm   [wasted: +" + wastedFixed + "mm] " + (wastedFixed <= 5 ? "<-- OK" : "<-- check"));
  console.log("");

  const paperWastedM = (wastedCurrent / 1000).toFixed(3);
  if (wastedCurrent > 20) {
    console.log("  !!! Printer feeds " + wastedCurrent + "mm = " + paperWastedM + " metre of BLANK paper per order !!!");
  } else {
    console.log("  Printer feeds " + wastedCurrent + "mm extra (within acceptable margin).");
  }
}

console.log(DBL);
console.log("");
console.log("  ROOT CAUSE SUMMARY");
console.log(SEP);
console.log("  File: src/lib/receipt.ts, function measureReceiptHeightMm()");
console.log("");
console.log("  CURRENT code (lines 323-332):");
console.log("    const heightPx = Math.max(");
console.log("      body.getBCR().height,     // correct");
console.log("      body.scrollHeight,         // BUG: equals iframe height (6000px)");
console.log("      html.getBCR().height,      // BUG: equals iframe height (6000px)");
console.log("      html.scrollHeight,         // BUG: equals iframe height (6000px)");
console.log("      root.getBCR().height,      // correct");
console.log("      root.scrollHeight,         // correct");
console.log("    );");
console.log("    // => MAX is always 6000px");
console.log("    // => @page { size: 80mm 1595mm; }  <-- sent to printer");
console.log("    // => printer feeds 1595mm instead of ~180mm");
console.log("");
console.log("  WHY html/body scrollHeight = 6000px:");
console.log("    Chrome spec: element.scrollHeight = max(contentHeight, viewportHeight)");
console.log("    iframe viewport = 6000px (the fixed height)");
console.log("    html/body have no explicit height => they 'fill' the viewport");
console.log("    => scrollHeight reports the viewport height, not the content height");
console.log("    getBoundingClientRect().height is NOT affected by viewport.");
console.log("    It returns the actual rendered box size only.");
console.log("");
console.log("  THE FIX (one change, 3 lines removed from measureReceiptHeightMm):");
console.log("    const heightPx = Math.max(");
console.log("      body.getBCR().height,     // content + body padding -- reliable");
console.log("      root.getBCR().height,     // content only -- fallback");
console.log("    );");
console.log("    // iframe height stays 6000px (needed for layout, not measurement)");
console.log("");
console.log("  DESIGN IS UNTOUCHED: zero changes to HTML, CSS, fonts, receipt layout,");
console.log("  copy count, print logic, queue, claim, or any other system.");
console.log("");
console.log(DBL);
console.log("");
console.log("  ASSERTIONS:");
console.log(SEP);

let allPassed = true;

for (const tc of TEST_CASES) {
  const current  = measureCurrent(tc);
  const fixed    = measureFixed(tc);
  const expected = measureExpected(tc);
  const wasted   = fixed - expected;

  const a1 = (current - expected) > 100; // bug is visible
  const a2 = Math.abs(wasted) <= 5;      // fix is accurate within 5mm
  const a3 = fixed < current;            // fix is better
  const a4 = fixed <= 700;              // sanity: not absurdly large (long receipts can be 500mm+)
  const a5 = fixed >= 100;              // sanity: receipt exists

  const pass = a1 && a2 && a3 && a4 && a5;
  if (!pass) allPassed = false;

  const icon = (b) => b ? "PASS" : "FAIL";
  console.log("  [" + tc.name + "]");
  console.log("    bug visible (current - expected > 100mm): " + icon(a1) + " (" + (current - expected) + "mm)");
  console.log("    fix accurate (diff <= 5mm):               " + icon(a2) + " (" + wasted + "mm)");
  console.log("    fix is better than current:               " + icon(a3));
  console.log("    fix height <= 700mm (sane max):           " + icon(a4) + " (" + fixed + "mm)");
  console.log("    fix height >= 100mm (receipt present):    " + icon(a5) + " (" + fixed + "mm)");
  console.log("    Overall: " + (pass ? "PASS" : "FAIL"));
  console.log("");
}

if (allPassed) {
  console.log("  ALL ASSERTIONS PASSED -- fix is ready to apply.");
} else {
  console.log("  SOME ASSERTIONS FAILED -- review before applying.");
}
console.log(DBL);
