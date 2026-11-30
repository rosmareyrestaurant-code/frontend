/**
 * أنواع TypeScript الخاصة بلوحة تحكم الإدارة
 * مستقلة عن أنواع واجهة العملاء
 */
export const ORDER_STATUS_LABELS = {
    pending: "قيد الانتظار",
    delivered: "تم التسليم",
    cancelled: "ملغي",
};
export const ORDER_STATUS_COLORS = {
    pending: { bg: "#facc15/15", text: "#facc15", border: "#facc15/30" },
    delivered: { bg: "#22c55e/15", text: "#22c55e", border: "#22c55e/30" },
    cancelled: { bg: "#f87171/15", text: "#f87171", border: "#f87171/30" },
};
/** الحالات التي يُسمح للعميل بإلغاء الطلب عندها */
export const CUSTOMER_CANCELABLE_STATUSES = ["pending"];
/** انتقالات الحالة المسموح بها (للأدمن) */
export const ORDER_STATUS_TRANSITIONS = {
    pending: ["delivered", "cancelled"],
    delivered: [],
    cancelled: [],
};
export const PAYMENT_METHOD_LABELS = {
    cash: "كاش عند الاستلام",
    vodafone_cash: "فودافون كاش",
    instapay: "إنستاباي",
};
export const PAYMENT_STATUS_LABELS = {
    pending: "بانتظار التحقق",
    verified: "مدفوع مؤكد",
    paid: "مدفوع مؤكد",
    unpaid: "لم يتم الدفع",
    rejected: "تحويل مرفوض",
};
export const PRINT_STATE_LABELS = {
    pending: "بانتظار الطباعة",
    processing: "جارٍ الطباعة",
    printed: "تمت الطباعة",
    failed: "فشلت الطباعة",
    unconfirmed: "طباعة غير مؤكدة",
};
// ─── طريقة الدفع ───────────────────────────────────────────────────
/** الدفع: كاش عند الاستلام أو تحويل فودافون كاش / إنستاباي */
