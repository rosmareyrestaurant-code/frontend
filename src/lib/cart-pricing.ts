/** معاينة مبسطة لخصم الكوبونات على مستوى السلة — قبل التحقق النهائي على السيرفر */
import type { CartItem, AppliedCoupon } from "@/types";
import { couponDiscountFor } from "@/lib/coupon-discount";

export function cartItemPreview(item: CartItem) {
  const itemTotal = item.product.price * item.quantity;
  const discount = item.coupon ? couponDiscountFor(item.coupon, itemTotal) : 0;
  return { itemTotal, discount, payable: Math.max(0, itemTotal - discount) };
}

export function cartCouponDiscount(cart: CartItem[]): number {
  return cart.reduce((sum, item) => sum + cartItemPreview(item).discount, 0);
}

/** خصم كوبون السلة (على إجمالي السلة بعد خصم كوبونات المنتجات) */
export function cartLevelCouponDiscount(
  cartCoupon: AppliedCoupon | null,
  itemsDiscount: number,
  subtotal: number,
): number {
  if (!cartCoupon) return 0;
  return couponDiscountFor(cartCoupon, Math.max(0, subtotal - itemsDiscount));
}
