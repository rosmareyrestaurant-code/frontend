import mongoose, { Schema, model } from "mongoose";

/**
 * تقييم العميل بعد أول طلب له. التقييم يبدأ pending ولا يظهر في المتجر
 * إلا بعد موافقة الأدمن. مالك التقييم هو رقم الطلب السري (accessToken)،
 * والهاتف يُستخدم لضمان تقييم واحد لكل عميل.
 */
const reviewSchema = new Schema(
  {
    orderId: { type: Schema.Types.ObjectId, ref: "Order", required: true, index: true },
    orderNumber: { type: String, required: true },
    /** نفس رمز ملكية الطلب — لا يُعرض للزوار. الفهرس الفريد مُعرّف أسفل المخطط */
    accessToken: { type: String, required: true },
    customerPhone: { type: String, required: true },
    customerName: { type: String, required: true },
    rating: { type: Number, required: true, min: 1, max: 5 },
    comment: { type: String, default: "" },
    status: {
      type: String,
      enum: ["pending", "approved", "rejected"],
      default: "pending",
      index: true,
    },
    reviewedBy: { type: String, default: "" },
    reviewedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

// تقييم واحد على الأقل لكل طلب، وتقييم واحد لكل عميل مهما كرّر المحاولة.
reviewSchema.index({ accessToken: 1 }, { unique: true });
reviewSchema.index({ customerPhone: 1 }, { unique: true });
reviewSchema.index({ status: 1, createdAt: -1 });

export const ReviewModel = mongoose.models.Review || model("Review", reviewSchema);
