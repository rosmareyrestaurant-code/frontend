import mongoose, { Schema, model } from "mongoose";
import { ORDER_DB_STATUSES } from "@/lib/constants";

const orderItemSchema = new Schema(
  {
    productId: String,
    productName: String,
    productImage: String,
    selectedSize: { id: String, name: String, price: Number },
    selectedAddons: [{ id: String, name: String, price: Number }],
    unitPrice: Number,
    quantity: Number,
    itemTotal: Number,
    notes: String,
    couponCode: { type: String, default: "" },
    couponPercent: { type: Number, default: 0 },
    couponDiscount: { type: Number, default: 0 },
  },
  { _id: false },
);

const orderSchema = new Schema(
  {
    orderNumber: { type: String, required: true, unique: true, index: true },
    accessToken: { type: String, required: true, index: true },
    customerName: { type: String, required: true },
    customerPhone: { type: String, required: true, index: true },
    customerAddress: { type: String, default: "" },
    area: { type: String, default: "" },
    items: [orderItemSchema],
    subtotal: { type: Number, default: 0 },
    deliveryFee: { type: Number, default: 0 },
    discount: { type: Number, default: 0 },
    /** كوبون الخصم الذي تحقق منه السيرفر وقت إنشاء الطلب */
    couponCode: { type: String, default: "" },
    couponPercent: { type: Number, default: 0 },
    couponDiscount: { type: Number, default: 0 },
    total: { type: Number, default: 0 },
    paymentMethod: {
      type: String,
      enum: ["cash", "vodafone_cash", "instapay"],
      default: "cash",
    },
    paymentProofUrl: { type: String, default: "" },
    paymentProofPublicId: { type: String, default: "" },
    // معرّف يولّده المتصفح لكل محاولة طلب — يمنع تكرار الطلب لو اتعاد إرساله
    clientOrderId: { type: String },
    paymentStatus: {
      type: String,
      enum: ["pending", "verified", "paid", "unpaid", "rejected"],
      default: "pending",
      index: true,
    },
    // مراجعة الدفع اليدوية (فودافون كاش / إنستاباي)
    transactionReference: { type: String, default: "" },
    verifiedAmount: { type: Number },
    paymentVerifiedAt: { type: Date },
    paymentVerifiedBy: { type: String, default: "" },
    paymentVerifiedByName: { type: String, default: "" },
    paymentRejectionReason: { type: String, default: "" },
    paymentRejectedAt: { type: Date },
    paymentRejectedBy: { type: String, default: "" },
    // قرار مراجعة الدفع — مستقل عن حالة الطلب وعن طابور الطباعة
    paymentVerification: {
      decision: {
        type: String,
        enum: ["pending", "paid", "unpaid"],
        default: "pending",
      },
      reviewedBy: { type: String, default: "" },
      reviewedByName: { type: String, default: "" },
      reviewedAt: { type: Date, default: null },
      history: {
        type: [
          {
            decision: {
              type: String,
              enum: ["paid", "unpaid"],
              required: true,
            },
            reviewedBy: { type: String, default: "" },
            reviewedByName: { type: String, default: "" },
            reviewedAt: { type: Date, default: Date.now },
          },
        ],
        default: [],
      },
    },
    orderStatus: {
      type: String,
      // القيم القديمة محفوظة للقراءة والتوافق؛ الطلبات الجديدة لا تُسند لها حالة تشغيلية.
      enum: ORDER_DB_STATUSES,
      index: true,
    },
    notes: { type: String, default: "" },
    cashierNote: { type: String, default: "" },
    // ─── تدقيق الإلغاء — مستقل عن notes وcashierNote وحقول الدفع ───
    cancellationReason: { type: String, default: "" },
    cancelledAt: { type: Date, default: null },
    cancelledBy: { type: String, default: "" },
    cancelledByName: { type: String, default: "" },
    // ─── طابور الطباعة (لا علاقة له بحالة الدفع) ───
    printState: {
      type: String,
      // قيمة واحدة مضافة إلى حقل موجود (لا حقول جديدة ولا تغيير في الدفع/الطلب):
      // unconfirmed تعني إن print() أُرسل بدون إشارة موثوقة بخروج الورقة.
      enum: ["pending", "processing", "printed", "failed", "unconfirmed"],
      default: "pending",
    },
    printClaimId: { type: String, default: "" },
    printClaimedAt: { type: Date, default: null },
    printClaimedBy: { type: String, default: "" },
    printAttempts: { type: Number, default: 0 },
    printLastAttemptAt: { type: Date, default: null },
    printLastError: { type: String, default: "" },
    printNextAttemptAt: { type: Date, default: null },
    printedAt: { type: Date, default: null },
    printedBy: { type: String, default: "" },
    // حالة طباعة كل نسخة على حدة (pending → sent → printed)
    // "sent"    = win.print() استُدعي، أمر وصل للطابعة، لا تأكيد afterprint
    // "printed" = afterprint وصل بعد win.print()
    // غياب الحقل أو "pending" = لم يُرسَل أمر طباعة بعد
    printKitchenState: {
      type: String,
      enum: ["pending", "sent", "printed"],
      default: "pending",
    },
    printCashierState: {
      type: String,
      enum: ["pending", "sent", "printed"],
      default: "pending",
    },

    // نوع الاستلام: توصيل للعنوان أو استلام من الفرع (تيك آوي)
    fulfillmentType: {
      type: String,
      enum: ["delivery", "pickup"],
      default: "delivery",
    },

    // مصدر الطلب (website = موقع العملاء، phone = طلب تليفون أنشأه الكاشير)
    orderSource: {
      type: String,
      enum: ["website", "phone"],
    },
    orderSourceLabel: { type: String, default: "" },
    createdBy: { type: String, default: "" },
    createdByName: { type: String, default: "" },

    // قرار استقبال الكاشير (طبقة مستقلة عن الدفع/الإلغاء/الطباعة)
    // undefined = طلب قديم (legacy) يتصرف مثل النظام السابق بدون تنبيهات.
    cashierDecision: {
      type: String,
      enum: ["pending", "accepted", "rejected", "reopened"],
    },
    cashierDecisionAt: { type: Date },
    cashierDecisionBy: { type: String, default: "" },
    cashierDecisionByName: { type: String, default: "" },
    cashierDecisionHistory: [
      {
        action: { type: String, enum: ["accepted", "rejected", "reopened"] },
        at: { type: Date },
        by: { type: String, default: "" },
        byName: { type: String, default: "" },
        _id: false,
      },
    ],
    // تنبيهات المكالمة الواردة — نوافذ ثابتة من createdAt (0/10/20/30 دقيقة)
    cashierAlert: {
      window0At: { type: Date },
      window10At: { type: Date },
      window20At: { type: Date },
      window30At: { type: Date },
      lastNotifiedAt: { type: Date },
      notificationCount: { type: Number, default: 0 },
      nextNotifyAt: { type: Date },
      expiresAt: { type: Date },
      stoppedReason: { type: String, default: "" },
    },
  },
  { timestamps: true },
);

orderSchema.index({ createdAt: -1 });
// استعلام الطابور: الحالات المستحقة الأقدم أولاً
orderSchema.index({ printState: 1, printNextAttemptAt: 1, createdAt: 1 });
orderSchema.index(
  { clientOrderId: 1 },
  { unique: true, partialFilterExpression: { clientOrderId: { $exists: true } } },
);
// رقم مرجع التحويل فريد على مستوى الطلبات — الفاضي مستثنى من الفهرس
orderSchema.index(
  { transactionReference: 1 },
  {
    unique: true,
    partialFilterExpression: { transactionReference: { $gt: "" } },
  },
);

export const OrderModel = mongoose.models.Order || model("Order", orderSchema);
