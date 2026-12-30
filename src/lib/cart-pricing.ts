/** معاينة مبسطة للتسعير على مستوى السلة — قبل التحقق النهائي على السيرفر */
import type { CartItem, AppliedCoupon } from "@/types";
import { couponDiscountFor } from "@/lib/coupon-discount";

export function cartItemPreview(item: CartItem) {
  const itemTotal = item.product.price * item.quantity;
  return { itemTotal, payable: itemTotal };
}

/** خصم كود الخصم المُطبّق على إجمالي السلة فقط (مش على منتج بعينه) */
export function cartLevelCouponDiscount(
  cartCoupon: AppliedCoupon | null,
  subtotal: number,
): number {
  if (!cartCoupon) return 0;
  return couponDiscountFor(cartCoupon, subtotal);
}
