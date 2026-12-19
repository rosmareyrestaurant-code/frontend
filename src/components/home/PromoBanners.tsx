"use client";

import Image from "next/image";
import Link from "next/link";

export interface PromoBannerItem {
  id: string;
  title: string;
  description?: string;
  image: string;
  ctaText?: string;
  ctaLink?: string;
}

/**
 * الصور كلها جاية من الداشبورد (position = middle). لو مفيش بنرات مفعّلة،
 * القسم ما بيظهرش — مفيش صور ثابتة (hardcoded) في الهوم بيدج.
 */
export default function PromoBanners({
  banners = [],
}: {
  banners?: PromoBannerItem[];
}) {
  if (banners.length === 0) return null;

  return (
    <section className="w-full px-4 py-5 sm:py-6 select-none">
      <div className="mx-auto grid max-w-[1400px] grid-cols-1 gap-4 sm:grid-cols-2 sm:gap-5">
        {banners.map((banner) => {
          const ctaText = banner.ctaText?.trim() || "اطلب الآن";
          const label = banner.ctaText ? `${banner.title} — ${ctaText}` : banner.title;

          return (
            <Link
              key={banner.id}
              href={(banner.ctaLink ?? "").trim() || "/offers"}
              aria-label={label}
              className="group relative block aspect-[16/9] w-full overflow-hidden rounded-2xl border border-[var(--color-border)] bg-[var(--color-page-background)] text-right shadow-lg shadow-black/40 transition-all duration-300 hover:border-[var(--color-primary)]/60 hover:shadow-xl hover:shadow-[var(--color-primary)]/10 hover:scale-[1.012] active:scale-[0.99] sm:rounded-3xl cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-primary)]"
            >
              <Image
                src={banner.image}
                alt={label}
                fill
                className="object-cover object-center transition-transform duration-500 group-hover:scale-[1.02]"
                sizes="(max-width: 640px) 100vw, 50vw"
              />
            </Link>
          );
        })}
      </div>
    </section>
  );
}
