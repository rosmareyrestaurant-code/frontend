/**
 * حساب قيمة خصم الكوبون — مشترك بين معاينة العميل والتسعير على السيرفر.
 * الكوبون القديم كان نسبياً فقط؛ القيم المفقودة تُعامل كـ "نسبة مئوية" للتوافق.
 */
export type CouponDiscountType = "percent" | "fixed";

export interface CouponBenefit {
  discountType?: CouponDiscountType;
  discountPercent?: number;
  discountAmount?: number;
}

/** قيمة الخصم بالجنيه، محدّدة بعدم تجاوز المبلغ الأساسي (الإجمالي ما ينزلش تحت صفر) */
export function couponDiscountFor(coupon: CouponBenefit, baseTotal: number): number {
  const base = Math.max(0, Number(baseTotal) || 0);
  if (coupon.discountType === "fixed") {
    return Math.min(base, Math.max(0, Math.round(Number(coupon.discountAmount ?? 0))));
  }
  const percent = Math.max(0, Number(coupon.discountPercent ?? 0));
  return Math.min(base, Math.round((base * percent) / 100));
}

/** وصف الخصم للعرض للعميل: "10%" أو "50 ج.م" */
export function couponLabel(coupon: CouponBenefit): string {
  if (coupon.discountType === "fixed") {
    return `${Math.round(Number(coupon.discountAmount ?? 0))} ج.م`;
  }
  return `${Number(coupon.discountPercent ?? 0)}%`;
}
