"use client";

import { useEffect, useState } from "react";
import { Quote, Star } from "lucide-react";
import type { PublicReview } from "@/types";

function formatDate(iso: string): string {
  try {
    return new Intl.DateTimeFormat("ar-EG", { dateStyle: "medium" }).format(new Date(iso));
  } catch {
    return "";
  }
}

/** آراء العملاء المعتمدة فقط — تظهر فوق الفوتر في كل صفحات المتجر */
export default function ReviewsSection() {
  const [reviews, setReviews] = useState<PublicReview[]>([]);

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

  if (reviews.length === 0) return null;

  return (
    <section aria-labelledby="reviews-section-title" className="w-full border-t border-[var(--color-border)] bg-[var(--color-page-background)] py-12 sm:py-16">
      <div className="mx-auto max-w-[1400px] px-4 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-xl text-center">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--color-primary-border)] bg-[var(--color-primary-soft)] px-3 py-1 text-[11px] font-black text-[var(--color-primary)]">
            <Star className="h-3.5 w-3.5 fill-current" /> آراء حقيقية من عملائنا
          </span>
          <h2 id="reviews-section-title" className="mt-3 text-2xl font-black text-[var(--color-text-primary)] sm:text-3xl">
            قصص من طاولة روزماري
          </h2>
          <p className="mt-2 text-[13px] leading-6 text-[var(--color-text-muted)]">
            كلمات بسيطة من عملاء جرّبوا الطعم والخدمة — نشاركها معكم بعد مراجعتها.
          </p>
        </div>

        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {reviews.map((review) => (
            <article
              key={review.id}
              className="group relative flex flex-col overflow-hidden rounded-[20px] border border-[var(--color-border)] bg-[var(--color-surface)] p-5 shadow-sm transition-all duration-300 hover:-translate-y-0.5 hover:border-[var(--color-primary-border)] hover:shadow-[0_8px_24px_-10px_rgba(80,96,77,0.18)] sm:p-6"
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
      </div>
    </section>
  );
}
