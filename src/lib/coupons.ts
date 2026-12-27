/**
 * أدوات التحقق من كوبونات الخصم — تُستخدم في معاينة العميل ووقت إنشاء الطلب.
 * نوع الخصم وحدّ الاستخدام يُقرآن دائماً من قاعدة البيانات، ولا يُوثق بأي قيمة قادمة من المتصفح.
 */
import { CouponModel } from "@/models/Coupon";
import { AppError } from "@/lib/api-response";
import type { CouponDiscountType } from "@/lib/coupon-discount";

export interface UsableCoupon {
  code: string;
  discountType: CouponDiscountType;
  discountPercent: number;
  discountAmount?: number;
  maxUses?: number | null;
  usedCount?: number;
  durationDays?: number | null;
  expiresAt?: Date | string | null;
}

interface CouponDoc {
  code?: string;
  discountType?: CouponDiscountType;
  discountPercent?: number;
  discountAmount?: number;
  maxUses?: number | null;
  usedCount?: number;
  durationDays?: number | null;
  expiresAt?: Date | string | null;
}

export const COUPON_INVALID_MESSAGE =
  "كود الخصم غير صالح أو منتهي أو استنفد عدد الاستخدامات";

function toUsableCoupon(coupon: CouponDoc, code: string): UsableCoupon {
  const discountType: CouponDiscountType =
    coupon.discountType === "fixed" ? "fixed" : "percent";
  return {
    code,
    discountType,
    discountPercent: Number(coupon.discountPercent ?? 0),
    discountAmount:
      coupon.discountAmount != null ? Number(coupon.discountAmount) : undefined,
    maxUses: coupon.maxUses ?? null,
    usedCount: Number(coupon.usedCount ?? 0),
    durationDays: coupon.durationDays ?? null,
    expiresAt: coupon.expiresAt ?? null,
  };
}

function isExpired(coupon: CouponDoc): boolean {
  if (!coupon.expiresAt) return false;
  const expiresAt = new Date(coupon.expiresAt).getTime();
  return Number.isFinite(expiresAt) && expiresAt <= Date.now();
}

function isExhausted(coupon: CouponDoc): boolean {
  return (
    typeof coupon.maxUses === "number" &&
    Number(coupon.usedCount ?? 0) >= coupon.maxUses
  );
}

/** تحويل المدة بالأيام إلى حقول الحفظ — undefined تعني عدم تغيير الحقل */
export function couponDurationUpdate(durationDays?: number | null): {
  durationDays?: number | null;
  expiresAt?: Date | null;
} {
  if (durationDays === undefined) return {};
  if (durationDays === null) return { durationDays: null, expiresAt: null };
  return {
    durationDays,
    expiresAt: new Date(Date.now() + durationDays * 24 * 60 * 60 * 1000),
  };
}

/** كوبون نشط وغير منتهٍ ولسه ما استنفدش عدد الاستخدامات — أو null */
export async function findUsableCoupon(
  rawCode: string,
): Promise<UsableCoupon | null> {
  const code = rawCode.trim().toUpperCase();
  if (!code) return null;

  const coupon = await CouponModel.findOne({ code, isActive: true }).lean();
  if (!coupon || isExpired(coupon as CouponDoc) || isExhausted(coupon as CouponDoc))
    return null;

  return toUsableCoupon(coupon as CouponDoc, code);
}

/** تحرير حجز استخدامات الكوبونات لو فشل إنشاء الطلب */
export async function releaseCoupons(codes: string[]): Promise<void> {
  const unique = [...new Set(codes.map((c) => c.trim().toUpperCase()).filter(Boolean))];
  if (!unique.length) return;
  await CouponModel.updateMany(
    { code: { $in: unique }, usedCount: { $gt: 0 } },
    { $inc: { usedCount: -1 } },
  );
}

/**
 * حجز استخدام واحد لكل كود بشكل ذري قبل إنشاء الطلب، لمنع تجاوز حدّ المستخدمين
 * مع الطلبات المتزامنة. لو أي كود غير صالح/منتهي/مستنفد، تُحرّر كل الحجوزات السابقة.
 */
export async function reserveCoupons(
  rawCodes: string[],
): Promise<Map<string, UsableCoupon>> {
  const unique = [...new Set(rawCodes.map((c) => c.trim().toUpperCase()).filter(Boolean))];
  const reserved: string[] = [];
  const result = new Map<string, UsableCoupon>();

  try {
    const now = new Date();
    for (const code of unique) {
      const coupon = await CouponModel.findOneAndUpdate(
        {
          code,
          isActive: true,
          $and: [
            {
              $or: [
                { expiresAt: { $exists: false } },
                { expiresAt: null },
                { expiresAt: { $gt: now } },
              ],
            },
            {
              $or: [
                { maxUses: null },
                { maxUses: { $exists: false } },
                { $expr: { $lt: ["$usedCount", "$maxUses"] } },
              ],
            },
          ],
        },
        { $inc: { usedCount: 1 } },
        { new: true },
      ).lean();

      if (!coupon) {
        throw new AppError("COUPON_INVALID", COUPON_INVALID_MESSAGE, 400);
      }
      reserved.push(code);
      result.set(code, toUsableCoupon(coupon as CouponDoc, code));
    }
    return result;
  } catch (e) {
    await releaseCoupons(reserved);
    throw e;
  }
}
