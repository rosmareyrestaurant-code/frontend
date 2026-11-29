"use client";

import { Type } from "lucide-react";
import { ColorField } from "@/components/admin/theme/ColorField";
import {
  DEFAULT_THEME,
  PRODUCT_FONT_SIZE_MAX,
  PRODUCT_FONT_SIZE_MIN,
  normalizeProductFontSize,
  type ThemeColors,
  type ThemeTokens,
} from "@/lib/theme";

type ColorKey =
  | "productNameColor"
  | "productDescriptionColor"
  | "productPriceColor";
type SizeKey =
  | "productNameSize"
  | "productDescriptionSize"
  | "productPriceSize";

interface ProductTextFieldsProps {
  value: Pick<ThemeColors, ColorKey | SizeKey>;
  tokens: ThemeTokens;
  onChange: (patch: Partial<ThemeColors>) => void;
  onSave: () => void;
  saving: boolean;
  dirty: boolean;
  /** true لو القسم جوه كارد تاني — يشيل الحدود والخلفية الزايدة */
  embedded?: boolean;
}

interface TextFieldConfig {
  colorKey: ColorKey;
  sizeKey: SizeKey;
  label: string;
  sample: string;
  derivedColor: string;
  className: string;
}

function FontSizeField({
  id,
  label,
  value,
  onChange,
}: {
  id: string;
  label: string;
  value: number;
  onChange: (value: number) => void;
}) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <label
          htmlFor={id}
          className="text-[11px] font-bold text-[var(--color-text-muted)]"
        >
          حجم {label}
        </label>
        <span className="rounded-full bg-[var(--color-surface-secondary)] px-2 py-0.5 text-[10px] font-bold text-[var(--color-text-primary)]">
          {value} px
        </span>
      </div>
      <input
        id={id}
        type="range"
        min={PRODUCT_FONT_SIZE_MIN}
        max={PRODUCT_FONT_SIZE_MAX}
        step={1}
        value={value}
        dir="ltr"
        onChange={(event) => onChange(Number(event.target.value))}
        className="h-2 w-full cursor-pointer accent-[var(--color-primary)]"
      />
      <div className="flex justify-between text-[9px] font-semibold text-[var(--color-text-muted)]" dir="ltr">
        <span>{PRODUCT_FONT_SIZE_MIN}px</span>
        <span>{PRODUCT_FONT_SIZE_MAX}px</span>
      </div>
    </div>
  );
}

/** قسم «تنسيق نصوص المنتجات» — يعدّل نفس مفاتيح theme ويقرأ نفس متغيرات CSS */
export function ProductTextFields({
  value,
  tokens,
  onChange,
  onSave,
  saving,
  dirty,
  embedded = false,
}: ProductTextFieldsProps) {
  const fields: TextFieldConfig[] = [
    {
      colorKey: "productNameColor",
      sizeKey: "productNameSize",
      label: "عنوان المنتج",
      sample: "بيتزا مارجريتا",
      derivedColor: tokens.productNameColor,
      className: "product-text-name font-black",
    },
    {
      colorKey: "productDescriptionColor",
      sizeKey: "productDescriptionSize",
      label: "وصف المنتج",
      sample: "طماطم طازجة، جبنة موزاريلا، ريحان",
      derivedColor: tokens.productDescriptionColor,
      className: "product-text-description font-medium",
    },
    {
      colorKey: "productPriceColor",
      sizeKey: "productPriceSize",
      label: "سعر المنتج",
      sample: "120 ج.م",
      derivedColor: tokens.productPriceColor,
      className: "product-text-price font-black",
    },
  ];

  return (
    <section className={embedded ? "min-w-0" : "rounded-[18px] border border-[var(--color-border)] bg-[var(--color-surface)] p-4"}>
      <div className="mb-3 flex items-center gap-2">
        <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[var(--color-primary-soft)] text-[var(--color-primary)]">
          <Type className="h-3.5 w-3.5" />
        </span>
        <div>
          <h2 className="text-[12.5px] font-black text-[var(--color-text-primary)]">
            تنسيق نصوص المنتجات
          </h2>
          <p className="text-[10px] text-[var(--color-text-muted)]">
            اللون الفاضي يتبع هوية الموقع — والأحجام بالـ px على كروت المنتجات للزبائن
          </p>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        {fields.map((field) => (
          <div
            key={field.colorKey}
            className="space-y-3 rounded-[14px] border border-[var(--color-border-subtle)] bg-[var(--color-surface-soft)] p-3"
          >
            <ColorField
              label={`لون ${field.label}`}
              value={value[field.colorKey] ?? ""}
              derived={field.derivedColor}
              allowAuto
              onChange={(next) => onChange({ [field.colorKey]: next })}
            />
            <FontSizeField
              id={`product-size-${field.sizeKey}`}
              label={field.label}
              value={normalizeProductFontSize(value[field.sizeKey], DEFAULT_THEME[field.sizeKey])}
              onChange={(next) => onChange({ [field.sizeKey]: next })}
            />
          </div>
        ))}
      </div>

      <div className="mt-4 rounded-[14px] border border-[var(--color-border)] bg-[var(--color-surface-elevated)] p-3">
        <p className="mb-2 text-[10.5px] font-bold text-[var(--color-text-muted)]">
          معاينة مباشرة لكارت منتج
        </p>
        <div className="rounded-[12px] border border-[var(--color-border)] bg-[var(--color-surface)] p-3 text-center">
          <p className={`${fields[0].className} line-clamp-1 leading-snug`}>{fields[0].sample}</p>
          <p className={`${fields[1].className} mt-1 line-clamp-2 leading-relaxed`}>{fields[1].sample}</p>
          <p className={`${fields[2].className} mt-2 leading-none`}>
            {fields[2].sample}
            <span className="mr-1 text-[10px] font-bold">ج.م</span>
          </p>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
        <button
          type="button"
          onClick={() =>
            onChange({
              productNameColor: DEFAULT_THEME.productNameColor,
              productNameSize: DEFAULT_THEME.productNameSize,
              productDescriptionColor: DEFAULT_THEME.productDescriptionColor,
              productDescriptionSize: DEFAULT_THEME.productDescriptionSize,
              productPriceColor: DEFAULT_THEME.productPriceColor,
              productPriceSize: DEFAULT_THEME.productPriceSize,
            })
          }
          className="inline-flex items-center gap-1.5 rounded-full border border-[var(--color-border)] bg-[var(--color-surface)] px-3 py-1.5 text-[10.5px] font-bold text-[var(--color-text-secondary)] transition-colors hover:bg-[var(--color-surface-hover)]"
        >
          <Type className="h-3 w-3" />
          استعادة الافتراضية
        </button>
        <button
          type="button"
          onClick={onSave}
          disabled={!dirty || saving}
          className="rounded-full bg-[var(--color-primary)] px-3.5 py-1.5 text-[10.5px] font-bold text-[var(--color-on-primary)] transition-colors hover:bg-[var(--color-primary-hover)] disabled:opacity-50"
        >
          {saving ? "جاري الحفظ..." : "حفظ إعدادات النصوص"}
        </button>
      </div>
    </section>
  );
}
