export function isOnlinePaymentMethod(method) {
    return method === "vodafone_cash" || method === "instapay";
}
/** القيم القديمة المحفوظة تُعتبر مؤكدة للتوافق مع الطلبات القديمة */
export function isPaymentVerified(status) {
    return status === "verified" || status === "paid";
}
/** القرار الفعلي للدفع: قرار المراجعة الجديد أو القيم القديمة التوافقية */
export function getPaymentDecision(order) {
    const decision = order.paymentVerification?.decision;
    if (decision === "paid" || decision === "unpaid")
        return decision;
    if (isPaymentVerified(order.paymentStatus))
        return "paid";
    if (order.paymentStatus === "unpaid" || order.paymentStatus === "rejected") {
        return "unpaid";
    }
    return "pending";
}
export function isPaymentConfirmed(order) {
    return getPaymentDecision(order) === "paid";
}
/**
 * دفعة إلكترونية لم يؤكدها موظف مصرّح بعد.
 * القفل على الطلبات النشطة (pending) عشان الطلبات القديمة المسلّمة
 * تفضل قابلة للطباعة/المراجعة من غير ما نغيّر حالتها.
 */
export function awaitingPaymentReview(order) {
    return (isOnlinePaymentMethod(order.paymentMethod) &&
        !isPaymentConfirmed(order) &&
        order.status === "pending");
}
