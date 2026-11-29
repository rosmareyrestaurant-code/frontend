"use client";

import Image from "next/image";
import { useBrand } from "./BrandProvider";

interface LogoProps {
  className?: string;
  imageClassName?: string;
  tone?: "default" | "light";
}

const DEFAULT_IMAGE_CLASS = "h-10 object-contain drop-shadow-[0_2px_8px_rgba(82,107,88,0.28)] sm:h-12 lg:h-14";

export default function Logo({
  className = "",
  imageClassName = DEFAULT_IMAGE_CLASS,
  tone = "default",
}: LogoProps) {
  // القيمة جاية من السيرفر عبر BrandProvider — مفيش fallback محلي ولا fetch لكل نسخة
  const { logoUrl } = useBrand();

  return (
    <span
      role="img"
      aria-label="روزماري - مطعم روزماري"
      className={`inline-flex items-center ${className}`}
    >
      <Image
        src={logoUrl}
        alt="Rosemary Logo"
        width={160}
        height={83}
        priority
        style={{ width: "auto" }}
        unoptimized={logoUrl.startsWith("data:")}
        className={`${imageClassName}${tone === "light" ? " brightness-0 invert" : ""}`}
      />
    </span>
  );
}
