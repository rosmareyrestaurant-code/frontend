import mongoose, { Schema, model } from "mongoose";

/**
 * كوبونات الخصم — ينشئها المدير من الداشبورد ويُتحقق منها وقت إنشاء الطلب.
 * الخصم يُقرأ دائماً من قاعدة البيانات: إما نسبة مئوية أو مبلغ ثابت بالجنيه،
 * مع حد أقصى اختياري لعدد الاستخدامات (null = غير محدود).
 */
const couponSchema = new Schema(
  {
    code: {
      type: String,
      required: true,
      unique: true,
      uppercase: true,
      trim: true,
      index: true,
    },
    discountType: {
      type: String,
      enum: ["percent", "fixed"],
      default: "percent",
    },
    discountPercent: {
      type: Number,
      min: 1,
      max: 100,
      default: undefined,
    },
    discountAmount: {
      type: Number,
      min: 1,
      default: undefined,
    },
    /** أقصى عدد مستخدمين/طلبات يصلح لها الكود — null تعني مالانهاية */
    maxUses: {
      type: Number,
      min: 1,
      default: null,
    },
    /** عدد الطلبات اللي استخدمت الكود فعلاً */
    usedCount: {
      type: Number,
      min: 0,
      default: 0,
    },
    description: { type: String, default: "" },
    isActive: { type: Boolean, default: true, index: true },
    /** مدة اختيارية بالأيام — يُشتق منها expiresAt وقت الحفظ */
    durationDays: { type: Number, min: 1, max: 3650, default: undefined },
    expiresAt: { type: Date, default: undefined, index: true },
  },
  { timestamps: true },
);

export const CouponModel = mongoose.models.Coupon || model("Coupon", couponSchema);
