"use client";

import { useEffect, useState } from "react";
import { Loader2, Star, X } from "lucide-react";
import { useStoreToast } from "@/components/common/StoreToast";

interface ReviewPromptModalProps {
  isOpen: boolean;
  accessToken: string;
  customerName?: string;
  onClose: () => void;
  onSubmitted?: () => void;
}

const STAR_LABELS = ["ضعيف", "غير جيد", "متوسط", "جيد جداً", "ممتاز"];

export default function ReviewPromptModal({
  isOpen,
  accessToken,
  customerName,
  onClose,
  onSubmitted,
}: ReviewPromptModalProps) {
  const { showMessage } = useStoreToast();
  const [rating, setRating] = useState(0);
  const [hovered, setHovered] = useState(0);
  const [comment, setComment] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !submitting) onClose();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [isOpen, onClose, submitting]);

  if (!isOpen) return null;

  const submit = async () => {
    if (rating < 1) {
      showMessage("اختر عدد النجوم أولاً", "warning");
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch("/api/reviews", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accessToken, rating, comment }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        showMessage(data.error?.message ?? "تعذّر إرسال التقييم، حاول لاحقاً", "error");
        return;
      }
      showMessage("شكراً لك! تم إرسال تقييمك وسيظهر بعد مراجعته", "success");
      onSubmitted?.();
      onClose();
    } catch {
      showMessage("تعذّر إرسال التقييم، تأكد من الاتصال وحاول مرة أخرى", "error");
    } finally {
      setSubmitting(false);
    }
  };

  const activeStar = hovered || rating;

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby="review-modal-title">
      <button
        type="button"
        aria-label="إغلاق نافذة التقييم"
        onClick={submitting ? undefined : onClose}
        className="absolute inset-0 cursor-default bg-black/65 backdrop-blur-sm"
      />

      <div className="relative w-full max-w-md overflow-hidden rounded-[26px] border border-[var(--color-border)] bg-[var(--color-surface)] p-6 shadow-2xl sm:p-7">
        <div className="pointer-events-none absolute -top-16 left-1/2 h-40 w-40 -translate-x-1/2 rounded-full bg-[var(--color-primary)]/15 blur-3xl" />

        <button
          type="button"
          onClick={onClose}
          disabled={submitting}
          aria-label="إغلاق"
          className="absolute left-4 top-4 flex h-8 w-8 items-center justify-center rounded-full text-[var(--color-text-muted)] transition-colors hover:bg-[var(--color-surface-soft)] hover:text-[var(--color-text-primary)] disabled:opacity-50"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="relative text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--color-primary-soft)] text-[var(--color-primary)]">
            <Star className="h-6 w-6" />
          </div>
          <h2 id="review-modal-title" className="text-lg font-black text-[var(--color-text-primary)]">
            قيّم تجربتك مع روزماري
          </h2>
          <p className="mx-auto mt-2 max-w-xs text-xs leading-6 text-[var(--color-text-muted)]">
            شكراً لأنك جرّبتنا لأول مرة. رأيك يساعدنا نقدّم لك ولغيرك تجربة أفضل.
          </p>
          {customerName && (
            <p className="mt-1 text-[11px] font-bold text-[var(--color-primary)]">{customerName}</p>
          )}
        </div>

        <div className="relative mt-6">
          <div className="flex items-center justify-center gap-1.5" onMouseLeave={() => setHovered(0)}>
            {[1, 2, 3, 4, 5].map((star) => (
              <button
                key={star}
                type="button"
                disabled={submitting}
                onMouseEnter={() => setHovered(star)}
                onFocus={() => setHovered(star)}
                onClick={() => setRating(star)}
                aria-label={`${star} نجوم - ${STAR_LABELS[star - 1]}`}
                className="rounded-lg p-1 transition-transform hover:scale-110 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-primary-border)] disabled:opacity-60"
              >
                <Star
                  className={`h-9 w-9 transition-colors ${star <= activeStar ? "fill-amber-400 text-amber-400" : "text-[var(--color-border-strong)]"}`}
                />
              </button>
            ))}
          </div>
          <p className="mt-1.5 text-center text-[11px] font-bold text-[var(--color-text-muted)]">
            {activeStar ? STAR_LABELS[activeStar - 1] : "اختر تقييمك بالنقر على النجوم"}
          </p>
        </div>

        <div className="relative mt-5 space-y-1.5">
          <label htmlFor="review-comment" className="text-xs font-bold text-[var(--color-text-secondary)]">
            كلمة منك <span className="font-normal text-[var(--color-text-muted)]">(اختياري)</span>
          </label>
          <textarea
            id="review-comment"
            rows={3}
            maxLength={500}
            dir="rtl"
            value={comment}
            disabled={submitting}
            onChange={(event) => setComment(event.target.value)}
            placeholder="اكتب رأيك في الطعم، التوصيل، أو الخدمة..."
            className="w-full resize-none rounded-2xl border border-[var(--color-control-border)] bg-[var(--color-surface-soft)] px-4 py-3 text-[13px] leading-6 text-[var(--color-text-primary)] placeholder:text-[var(--color-text-muted)] focus:border-[var(--color-primary-border)] focus:outline-none focus:ring-2 focus:ring-[var(--color-primary-border)]/20 disabled:opacity-60"
          />
          <p className="text-left text-[10px] text-[var(--color-text-muted)]" dir="ltr">{comment.length}/500</p>
        </div>

        <div className="relative mt-5 flex flex-col gap-2 sm:flex-row-reverse">
          <button
            type="button"
            onClick={submit}
            disabled={submitting}
            className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-[var(--color-primary)] px-5 py-3 text-[13px] font-black text-[var(--color-text-on-primary)] transition-colors hover:bg-[var(--color-primary-hover)] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
            {submitting ? "جارٍ الإرسال..." : "إرسال التقييم"}
          </button>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="inline-flex flex-1 items-center justify-center rounded-xl border border-[var(--color-border)] bg-[var(--color-surface-soft)] px-5 py-3 text-[13px] font-bold text-[var(--color-text-secondary)] transition-colors hover:bg-[var(--color-surface-hover)] disabled:opacity-60"
          >
            لاحقاً
          </button>
        </div>
      </div>
    </div>
  );
}
