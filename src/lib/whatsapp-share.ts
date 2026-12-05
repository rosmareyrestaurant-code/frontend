/**
 * مشاركة صورة التحويل على واتساب.
 *
 * - على الموبايل: Web Share API مع ملف الصورة نفسه لو المتصفح بيدعم مشاركة الملفات.
 * - على الكمبيوتر/المتصفحات غير المدعومة: فتح wa.me برسالة جاهزة فيها رابط الصورة،
 *   مع تنبيه العميل إنه لازم يرفق الصورة يدويًا.
 * - إلغاء المستخدم لمشاركة native مايتحسبش نجاح ولا بيفتح واتساب تلقائيًا.
 */
import { SITE_CONTACT } from "@/data/siteConfig";

/** ياخد رقم واتساب من إعدادات الموقع (ممكن يكون رابط wa.me كامل) */
export function extractWhatsAppNumber(raw?: string | null): string {
  const value = raw?.trim();
  if (value) {
    const match = value.match(/\d{8,15}/);
    if (match) return match[0];
  }
  return SITE_CONTACT.whatsappNumber;
}

export function buildWhatsAppUrl(number: string, message: string): string {
  return `https://wa.me/${number}?text=${encodeURIComponent(message)}`;
}

export function createTempOrderRef(): string {
  const stamp = Date.now().toString(36).slice(-5).toUpperCase();
  const random = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `RZ-T${stamp}${random}`;
}

export function buildPaymentProofMessage(args: {
  customerName: string;
  customerPhone: string;
  orderRef: string;
  paymentMethodLabel: string;
  amount: number;
  proofUrl: string;
}): string {
  return [
    "مرحباً روزماري 🌿",
    "بيانات تحويل الطلب:",
    `الاسم: ${args.customerName}`,
    `الهاتف: ${args.customerPhone}`,
    `مرجع الطلب: ${args.orderRef}`,
    `طريقة الدفع: ${args.paymentMethodLabel}`,
    `قيمة الطلب: ${args.amount} ج.م`,
    `صورة التحويل: ${args.proofUrl}`,
    "",
    "برجاء مطابقة التحويل بالطلب. شكرًا!",
  ].join("\n");
}

/**
 * فحص سريع ومتزامن لدعم مشاركة الملفات.
 * بنستخدم ملف وهمي صغير لأن canShare لازم ياخد files فعلية.
 */
export function supportsNativeFileShare(): boolean {
  if (typeof navigator === "undefined") return false;
  if (typeof navigator.share !== "function" || typeof navigator.canShare !== "function") {
    return false;
  }
  try {
    return navigator.canShare({
      files: [new File(["probe"], "probe.txt", { type: "text/plain" })],
    });
  } catch {
    return false;
  }
}

function isAbortError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "name" in error &&
    (error as { name?: string }).name === "AbortError"
  );
}

/** فتح محادثة واتساب في تاب جديد برسالة جاهزة — من غير أي تنقل للصفحة الحالية */
export function openWhatsAppFallback(
  number: string,
  message: string,
): "fallback" | "failed" {
  if (typeof window === "undefined") return "failed";
  const win = window.open(buildWhatsAppUrl(number, message), "_blank");
  if (!win) return "failed";
  try {
    win.opener = null;
  } catch {
    /* بعض المتصفحات بتمنع الوصول — مش مشكلة */
  }
  return "fallback";
}

function fileExtension(blob: Blob): string {
  const subtype = blob.type.split("/")[1]?.split("+")[0]?.toLowerCase();
  if (!subtype) return "jpg";
  if (subtype === "jpeg") return "jpg";
  return subtype.replace(/[^a-z0-9]/g, "") || "jpg";
}

/**
 * محاولة مشاركة الصورة كملف عبر Web Share.
 * - shared: المستخدم أكمل المشاركة (الـ promise اتحل).
 * - cancelled: المستخدم قفل واجهة المشاركة.
 * - unsupported: المتصفح/جلب الصورة فشل — الأفضل نرجع لـ wa.me.
 */
export async function shareProofViaNative(args: {
  proofUrl: string;
  message: string;
  title?: string;
}): Promise<"shared" | "cancelled" | "unsupported"> {
  if (typeof navigator === "undefined") return "unsupported";
  if (typeof navigator.share !== "function" || typeof navigator.canShare !== "function") {
    return "unsupported";
  }

  try {
    const response = await fetch(args.proofUrl, { mode: "cors" });
    if (!response.ok) return "unsupported";
    const blob = await response.blob();
    if (!blob.type.startsWith("image/")) return "unsupported";

    const file = new File(
      [blob],
      `rosemary-payment-proof.${fileExtension(blob)}`,
      { type: blob.type || "image/jpeg" },
    );
    if (!navigator.canShare({ files: [file] })) return "unsupported";

    const title = args.title ?? "صورة التحويل — روزماري";
    // بعض المتصفحات بتدعم الملفات بس، مش الملف + نص — في الحالة دي نشارك الصورة لوحدها
    if (!navigator.canShare({ files: [file], text: args.message, title })) {
      await navigator.share({ files: [file], title });
      return "shared";
    }

    await navigator.share({
      files: [file],
      text: args.message,
      title,
    });
    return "shared";
  } catch (error) {
    if (isAbortError(error)) return "cancelled";
    return "unsupported";
  }
}
