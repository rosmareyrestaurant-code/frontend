"use client";

import { useState } from "react";
import { Loader2, Send, Share2 } from "lucide-react";
import {
  buildPaymentProofMessage,
  openWhatsAppFallback,
  shareProofViaNative,
  supportsNativeFileShare,
} from "@/lib/whatsapp-share";

interface PaymentProofShareButtonProps {
  proofUrl: string;
  whatsappNumber: string;
  customerName: string;
  customerPhone: string;
  orderRef: string;
  amount: number;
  paymentMethodLabel: string;
  showMessage: (message: string, type?: "success" | "error" | "warning" | "info") => void;
  onShareStarted?: () => void;
}

/**
 * زر مشاركة صورة التحويل بعد رفعها.
 * الصورة نفسها هي اللي بتتبعت على الموبايل، ومعاها رسالة فيها تفاصيل الطلب.
 * على الكمبيوتر بنفتح wa.me برسالة فيها رابط الصورة + تنبيه بالإرفاق اليدوي.
 */
export default function PaymentProofShareButton({
  proofUrl,
  whatsappNumber,
  customerName,
  customerPhone,
  orderRef,
  amount,
  paymentMethodLabel,
  showMessage,
  onShareStarted,
}: PaymentProofShareButtonProps) {
  const [sharing, setSharing] = useState(false);

  const message = buildPaymentProofMessage({
    customerName,
    customerPhone,
    orderRef,
    paymentMethodLabel,
    amount,
    proofUrl,
  });

  const fallback = () => {
    const result = openWhatsAppFallback(whatsappNumber, message);
    if (result === "fallback") {
      showMessage(
        "فتحنا واتساب — لو المتصفح مش بيدعم مشاركة الصور، ارفق صورة التحويل يدويًا ثم أرسلها",
        "info",
      );
    } else {
      showMessage(
        "المتصفح منع فتح واتساب — اسمح بالنوافذ المنبثقة وجرّب تاني",
        "warning",
      );
    }
  };

  const handleShare = async () => {
    if (!proofUrl || sharing) return;
    // بنعلّم إن العميل بدأ المشاركة عشان لو رجع من واتساب يلاقي نفس خطوة المراجعة
    onShareStarted?.();

    // فحص متزامن قبل أي await — عشان فتح wa.me مايتحجبش كـ popup
    if (!supportsNativeFileShare()) {
      fallback();
      return;
    }

    setSharing(true);
    try {
      const result = await shareProofViaNative({ proofUrl, message });
      if (result === "shared") {
        showMessage("تمت مشاركة صورة التحويل", "success");
      } else if (result === "cancelled") {
        showMessage("تم إلغاء المشاركة — صورة التحويل محفوظة في طلبك", "info");
      } else {
        fallback();
      }
    } finally {
      setSharing(false);
    }
  };

  return (
    <div className="space-y-1.5">
      <button
        type="button"
        onClick={() => void handleShare()}
        disabled={sharing}
        className="flex w-full items-center justify-center gap-2 rounded-lg border border-[#25D366]/40 bg-[#25D366]/12 px-3 py-2.5 text-[11px] font-bold text-[#1E9E52] transition-colors hover:bg-[#25D366]/20 disabled:cursor-not-allowed disabled:opacity-60"
      >
        {sharing ? (
          <><Loader2 className="h-4 w-4 animate-spin" /> جاري تجهيز المشاركة...</>
        ) : (
          <><Share2 className="h-4 w-4" /> مشاركة صورة التحويل على واتساب <Send className="h-3.5 w-3.5" /></>
        )}
      </button>
      <p className="text-center text-[10px] font-medium leading-relaxed text-[var(--color-text-muted)]">
        الصورة محفوظة في طلبك سواء شاركتها أو لا — المشاركة اختيارية.
      </p>
    </div>
  );
}
