"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Quote, Star } from "lucide-react";
import type { PublicReview } from "@/types";

function formatDate(iso: string): string {
  try {
    return new Intl.DateTimeFormat("ar-EG", { dateStyle: "medium" }).format(new Date(iso));
  } catch {
    return "";
  }
}

function getScrollState(el: HTMLElement) {
  const max = el.scrollWidth - el.clientWidth;
  if (max <= 2) return { atStart: true, atEnd: true };
  const sl = el.scrollLeft;
  // RTL scrollLeft differs across browsers: Chrome/Safari use 0..-max, Firefox uses 0..max.
  if (sl <= 0) {
    const dist = Math.abs(sl);
    return { atStart: dist <= 2, atEnd: dist >= max - 2 };
  }
  return { atStart: sl <= 2, atEnd: sl >= max - 2 };
}

/** آراء العملاء المعتمدة فقط — تظهر فوق الفوتر في كل صفحات المتجر */
export default function ReviewsSection() {
  const [reviews, setReviews] = useState<PublicReview[]>([]);
  const scrollerRef = useRef<HTMLDivElement>(null);
  const [canPrev, setCanPrev] = useState(false);
  const [canNext, setCanNext] = useState(false);

  const updateScrollState = useCallback(() => {
    const el = scrollerRef.current;
    if (!el) return;
    const { atStart, atEnd } = getScrollState(el);
    // في RTL البداية من اليمين؛ "السابق" يرجع لليمين و"التالي" يروح لليسار
    setCanPrev(!atStart);
    setCanNext(!atEnd);
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/reviews", { cache: "no-store" })
      .then((res) => res.json())
      .then((data) => {
        if (!cancelled && data?.success && Array.isArray(data.data)) {
          setReviews(data.data as PublicReview[]);
        }
      })
      .catch(() => {
        /* عدم توفر التقييمات لا يجب أن يوقف عرض الصفحة */
      });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    updateScrollState();
    const el = scrollerRef.current;
    if (!el) return;
    const onScroll = () => updateScrollState();
    el.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      el.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, [reviews.length, updateScrollState]);

  const scrollByAmount = (direction: "prev" | "next") => {
    const el = scrollerRef.current;
    if (!el) return;
    const amount = Math.max(280, Math.floor(el.clientWidth * 0.82));
    // prev = ناحية بداية المحتوى (اليمين في RTL)، next = نهاية المحتوى (اليسار في RTL)
    const delta = direction === "next" ? -amount : amount;
    el.scrollBy({ left: delta, behavior: "smooth" });
  };

  if (reviews.length === 0) return null;

  return (
    <section aria-labelledby="reviews-section-title" className="w-full border-t border-[var(--color-border)] bg-[var(--color-page-background)] py-12 sm:py-16">
      <div className="mx-auto max-w-[1400px] px-4 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-xl text-center">
          <h2 id="reviews-section-title" className="text-2xl font-black text-[var(--color-text-primary)] sm:text-3xl">
            قصص من مطعم روزماري
          </h2>
          <p className="mt-2 text-[13px] leading-6 text-[var(--color-text-muted)]">
            تجارب حقيقية من عملائنا؛ كلمات صادقة عن الطعم والخدمة نختارها بعناية ونشاركها معكم.
          </p>
        </div>

        <div className="relative mt-8 sm:px-12">
          <div className="pointer-events-none absolute inset-y-0 left-0 right-0 z-[1] hidden sm:block">
            <button
              type="button"
              onClick={() => scrollByAmount("next")}
              disabled={!canNext}
              aria-label="عرض التقييمات التالية"
              className="pointer-events-auto absolute left-0 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full border border-[var(--color-border)] bg-[var(--color-surface-elevated)] text-[var(--color-text-primary)] shadow-sm transition-all hover:border-[var(--color-primary-border)] hover:text-[var(--color-primary)] disabled:cursor-not-allowed disabled:opacity-35"
            >
              <ChevronLeft className="h-5 w-5" />
            </button>
            <button
              type="button"
              onClick={() => scrollByAmount("prev")}
              disabled={!canPrev}
              aria-label="عرض التقييمات السابقة"
              className="pointer-events-auto absolute right-0 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full border border-[var(--color-border)] bg-[var(--color-surface-elevated)] text-[var(--color-text-primary)] shadow-sm transition-all hover:border-[var(--color-primary-border)] hover:text-[var(--color-primary)] disabled:cursor-not-allowed disabled:opacity-35"
            >
              <ChevronRight className="h-5 w-5" />
            </button>
          </div>

          <div
            ref={scrollerRef}
            tabIndex={0}
            aria-label="تقييمات العملاء"
            className="flex gap-4 overflow-x-auto scroll-smooth snap-x snap-mandatory pb-2 [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden focus:outline-none"
          >
            {reviews.map((review) => (
              <article
                key={review.id}
                className="group relative flex w-[86vw] max-w-[360px] shrink-0 snap-start flex-col overflow-hidden rounded-[20px] border border-[var(--color-border)] bg-[var(--color-surface)] p-5 shadow-sm transition-all duration-300 hover:-translate-y-0.5 hover:border-[var(--color-primary-border)] hover:shadow-[0_8px_24px_-10px_rgba(80,96,77,0.18)] sm:w-[340px] sm:p-6"
              >
                <Quote className="absolute -left-2 -top-2 h-14 w-14 text-[var(--color-primary)]/10 transition-colors group-hover:text-[var(--color-primary)]/20" />

                <div className="relative flex items-center gap-0.5" aria-label={`${review.rating} من 5 نجوم`}>
                  {[1, 2, 3, 4, 5].map((star) => (
                    <Star
                      key={star}
                      className={`h-4 w-4 ${star <= review.rating ? "fill-amber-400 text-amber-400" : "text-[var(--color-border-strong)]"}`}
                    />
                  ))}
                </div>

                <p className="relative mt-3 flex-1 text-[13px] leading-7 text-[var(--color-text-secondary)]">
                  {review.comment ? `“${review.comment}”` : "تجربة مميزة مع روزماري — شكراً لكم!"}
                </p>

                <div className="relative mt-5 flex items-center gap-3 border-t border-[var(--color-border-subtle)] pt-4">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--color-primary-soft)] text-[13px] font-black text-[var(--color-primary)]">
                    {review.customerName.charAt(0) || "ر"}
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-[12px] font-black text-[var(--color-text-primary)]">{review.customerName}</p>
                    <p className="text-[10px] font-semibold text-[var(--color-text-muted)]">{formatDate(review.createdAt)}</p>
                  </div>
                </div>
              </article>
            ))}
          </div>

          <div className="mt-4 flex items-center justify-center gap-3 sm:hidden">
            <button
              type="button"
              onClick={() => scrollByAmount("next")}
              disabled={!canNext}
              aria-label="عرض التقييمات التالية"
              className="flex h-10 w-10 items-center justify-center rounded-full border border-[var(--color-border)] bg-[var(--color-surface-elevated)] text-[var(--color-text-primary)] shadow-sm transition-all hover:border-[var(--color-primary-border)] hover:text-[var(--color-primary)] disabled:cursor-not-allowed disabled:opacity-35"
            >
              <ChevronLeft className="h-5 w-5" />
            </button>
            <button
              type="button"
              onClick={() => scrollByAmount("prev")}
              disabled={!canPrev}
              aria-label="عرض التقييمات السابقة"
              className="flex h-10 w-10 items-center justify-center rounded-full border border-[var(--color-border)] bg-[var(--color-surface-elevated)] text-[var(--color-text-primary)] shadow-sm transition-all hover:border-[var(--color-primary-border)] hover:text-[var(--color-primary)] disabled:cursor-not-allowed disabled:opacity-35"
            >
              <ChevronRight className="h-5 w-5" />
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
