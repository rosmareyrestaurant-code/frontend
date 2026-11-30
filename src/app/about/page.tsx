"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Award, Bike, ChefHat, Clock, Flame, Heart, Leaf, ShieldCheck, Star, UtensilsCrossed } from "lucide-react";
import StackedGallery from "@/components/about/StackedGallery";
import type { GalleryImage } from "@/data/aboutData";

type AboutFeature = { icon?: string; text?: string };
type AboutContent = {
  pageTitle?: string;
  pageSubtitle?: string;
  storyTitle?: string;
  description?: string;
  features?: AboutFeature[];
};

const DEFAULT_ABOUT: Required<AboutContent> = {
  pageTitle: "من نحن",
  pageSubtitle: "قصة روزماري .. نكهة مختلفة",
  storyTitle: "حكايتنا تبدأ\nمن هنا",
  description: "روزماري هو موقع مصري لطلب الطعام أونلاين، متخصص في البيتزا والبرجر والكريب والباستا.\n\nنحن نؤمن أن الطعام ليس مجرد وجبة، بل تجربة ممتعة تجمع العائلة والأصدقاء بأفضل نكهة وأعلى جودة.",
  features: [
    { icon: "leaf", text: "مكونات طازجة دائماً" },
    { icon: "chef", text: "مذاق لا يُقاوم" },
    { icon: "bike", text: "توصيل سريع لكل أنحاء مصر" },
  ],
};

const FEATURE_ICONS: Record<string, React.ElementType> = {
  leaf: Leaf,
  chef: ChefHat,
  bike: Bike,
  star: Star,
  heart: Heart,
  award: Award,
  flame: Flame,
  utensils: UtensilsCrossed,
  clock: Clock,
  shield: ShieldCheck,
};

export default function AboutPage() {
  const [gallery, setGallery] = useState<GalleryImage[]>([]);
  const [about, setAbout] = useState<AboutContent>(DEFAULT_ABOUT);

  useEffect(() => {
    fetch("/api/settings/public", { cache: "no-store" }).then(r => r.json()).then(d => {
      if (d.success) {
        const s = d.data;
        // احترم المصفوفة الفاضية — الصور المحذوفة ما ترجعش تظهر بعد refresh
        if (Array.isArray(s.galleryImages)) {
          setGallery(
            s.galleryImages
              .filter((img: GalleryImage) => Boolean(img?.src))
              .map((img: GalleryImage) => ({ src: img.src, alt: img.alt ?? "" })),
          );
        }
        if (s.about && typeof s.about === "object") setAbout({ ...DEFAULT_ABOUT, ...s.about });
      }
    }).catch(() => {});
  }, []);

  const storyLines = useMemo(() => (about.storyTitle || DEFAULT_ABOUT.storyTitle).split("\n").filter(Boolean), [about.storyTitle]);
  const paragraphs = useMemo(() => (about.description || DEFAULT_ABOUT.description).split(/\n\s*\n/).map(p => p.trim()).filter(Boolean), [about.description]);
  const features = useMemo(() => (about.features?.length ? about.features : DEFAULT_ABOUT.features)
    .filter(f => (f?.text || "").trim())
    .map(f => ({ Icon: FEATURE_ICONS[f.icon || "leaf"] || Leaf, text: (f.text || "").trim() })), [about.features]);

  return (
    <main className="min-h-screen bg-[var(--color-page-background)] text-[var(--color-primary)]">
      <section className="pt-10 pb-6 text-center sm:pt-14 lg:pt-16">
        <div className="mx-auto max-w-[1400px] px-4 sm:px-6 lg:px-8">
          <h1 className="text-4xl font-black leading-tight text-[var(--color-primary)] sm:text-5xl lg:text-[54px]">
            {about.pageTitle || DEFAULT_ABOUT.pageTitle}
          </h1>
          <p className="mt-3 text-sm font-semibold text-[var(--color-primary)] sm:text-base lg:text-lg">
            {about.pageSubtitle || DEFAULT_ABOUT.pageSubtitle}
          </p>
          <span className="mx-auto mt-4 block h-[3px] w-16 rounded-full bg-[var(--color-text-primary)]" aria-hidden="true" />
        </div>
      </section>

      <section className="py-10 sm:py-14">
        <div className="mx-auto max-w-[1400px] px-4 sm:px-6 lg:px-8">
          <div className="grid items-center gap-16 lg:grid-cols-2 lg:gap-20">
            <div className="order-1">
              <h2 className="text-3xl font-black leading-[1.2] text-[var(--color-primary)] sm:text-4xl lg:text-[50px]">
                {storyLines.map((line, i) => (
                  <span key={i} className="block">{line}</span>
                ))}
              </h2>
              <span className="mt-5 block h-[3px] w-24 rounded-full bg-[var(--color-text-primary)]" aria-hidden="true" />

              <div className="mt-7 space-y-5 text-sm font-bold leading-relaxed text-[var(--color-text-secondary)] sm:text-base lg:text-lg">
                {paragraphs.map((p, i) => <p key={i}>{p}</p>)}
              </div>

              {features.length > 0 && (
                <ul className="mt-8 space-y-4">
                  {features.map(({ Icon, text }, i) => (
                    <li key={`${text}-${i}`} className="flex items-center gap-3.5">
                      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[14px] bg-[var(--color-primary-border)] shadow-[inset_0_1px_0_rgba(255,255,255,0.55)]">
                        <Icon className="h-5 w-5 text-[var(--color-primary)]" strokeWidth={1.9} />
                      </span>
                      <span className="text-base font-bold text-[var(--color-primary)] sm:text-lg">{text}</span>
                    </li>
                  ))}
                </ul>
              )}

              <div className="mt-9">
                <Link
                  href="/menu"
                  className="inline-flex items-center gap-3 rounded-full bg-[var(--color-primary)] px-8 py-3.5 text-sm font-bold text-[var(--color-on-primary)] shadow-[0_10px_24px_rgba(86,98,74,0.35)] transition-all duration-200 hover:bg-[var(--color-primary)] hover:scale-[1.02] active:scale-95 sm:text-base"
                >
                  <span>اعرف المزيد</span>
                  <ArrowLeft className="h-4 w-4 sm:h-5 sm:w-5" />
                </Link>
              </div>
            </div>

            <div className="order-2">
              <StackedGallery
                key={gallery.map((img) => img.src).join("|")}
                images={gallery}
              />
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}
