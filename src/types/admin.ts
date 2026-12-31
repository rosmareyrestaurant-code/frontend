/**
 * أنواع TypeScript الخاصة بلوحة تحكم الإدارة
 * مستقلة عن أنواع واجهة العملاء
 */
import type { DeliveryDayKey } from "./delivery";

// ─── حالات الطلب ───────────────────────────────────────────────────
/**
 * حالة الإلغاء فقط تُعرض للمستخدم؛ "active" قيمة داخلية للطلب العادي.
 * الطلب غير الملغي لا يمر بحالات تشغيلية أخرى.
 */
export type OrderStatus = "active" | "cancelled";

export const ORDER_STATUS_LABELS: Pick<Record<OrderStatus, string>, "cancelled"> = {
  cancelled: "ملغي",
};

/**
 * قيم حالة الطلب القديمة المحفوظة في قاعدة البيانات.
 * نحتفظ بها للتوافق مع الطلبات القديمة فقط — لا تُعرض في الواجهة.
 */
export type OrderDbStatus = "pending" | "delivered" | "cancelled";

// ─── طريقة الدفع ───────────────────────────────────────────────────
export type PaymentMethod = "cash" | "vodafone_cash" | "instapay";

/** نوع الاستلام: توصيل أو استلام من الفرع (تيك آوي) */
export type FulfillmentType = "delivery" | "pickup";

export const FULFILLMENT_TYPE_LABELS: Record<FulfillmentType, string> = {
  delivery: "توصيل",
  pickup: "تيك آوي (استلام من الفرع)",
};

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  cash: "كاش عند الاستلام",
  vodafone_cash: "فودافون كاش",
  instapay: "إنستاباي",
};

// ─── حالة الدفع (مراجعة يدوية من المدير للتحويلات) ─────────────────
/** pending: بانتظار المراجعة — verified/paid: أكد الدفع — unpaid: لم يتم الدفع — rejected: رُفض التحويل */
export type PaymentStatus = "pending" | "verified" | "paid" | "unpaid" | "rejected";

export const PAYMENT_STATUS_LABELS: Record<PaymentStatus, string> = {
  pending: "بانتظار التحقق",
  verified: "مدفوع مؤكد",
  paid: "مدفوع مؤكد",
  unpaid: "لم يتم الدفع",
  rejected: "تحويل مرفوض",
};

/** قرار مراجعة الدفع — قيم مستقلة عن حالات الطلب */
export type PaymentReviewDecision = "pending" | "paid" | "unpaid";

export interface PaymentReviewEntry {
  decision: Exclude<PaymentReviewDecision, "pending">;
  reviewedBy?: string;
  reviewedByName?: string;
  reviewedAt: string;
}

export interface PaymentVerification {
  decision: PaymentReviewDecision;
  reviewedBy?: string;
  reviewedByName?: string;
  reviewedAt?: string;
  history?: PaymentReviewEntry[];
}

// ─── حالة طباعة النسخة الواحدة (مطبخ أو كاشير) ────────────────────
// "pending"  = لم يُستدعَ win.print() بعد
// "sent"     = win.print() استُدعي (أمر وصل للطابعة، لا تأكيد afterprint)
// "printed"  = afterprint وصل بعد win.print()
export type PrintCopyState = "pending" | "sent" | "printed";

// ─── حالة الطباعة (طابور الطباعة التلقائية) ───────────────────────
export type PrintState =
  | "pending"
  | "processing"
  | "printed"
  | "failed"
  | "unconfirmed";

export const PRINT_STATE_LABELS: Record<PrintState, string> = {
  pending: "بانتظار الطباعة",
  processing: "جارٍ الطباعة",
  printed: "تمت الطباعة",
  failed: "فشلت الطباعة",
  unconfirmed: "طباعة غير مؤكدة",
};

// ─── أنواع قديمة محفوظة في قاعدة البيانات (legacy) ─────────────────
/** تُحتفظ تعريفاتها للتوافق مع بيانات الطلبات القديمة فقط — لا تُستخدم في الواجهة */
export type CashierDecision = "pending" | "accepted" | "rejected" | "reopened";

export interface CashierDecisionHistoryEntry {
  action?: "accepted" | "rejected" | "reopened";
  at?: string;
  by?: string;
  byName?: string;
}

export interface CashierAlertState {
  window0At?: string;
  window10At?: string;
  window20At?: string;
  window30At?: string;
  lastNotifiedAt?: string;
  notificationCount?: number;
  nextNotifyAt?: string;
  expiresAt?: string;
  stoppedReason?: string;
}

// ─── عنصر في الطلب ─────────────────────────────────────────────────
export interface AdminOrderAddon {
  id: string;
  name: string;
  price: number;
}

export interface AdminOrderItem {
  productId: string;
  productName: string;
  productImage: string;
  selectedSize?: { id: string; name: string; price: number };
  selectedAddons?: AdminOrderAddon[];
  price: number; // سعر الوحدة بعد الحجم والإضافات
  quantity: number;
  itemTotal?: number;
  notes?: string;
  couponCode?: string;
  couponPercent?: number;
  couponDiscount?: number;
}

// ─── طلب الأدمن ────────────────────────────────────────────────────
export interface AdminOrder {
  id: string;
  orderNumber?: string;
  customerName: string;
  customerPhone: string;
  customerAddress: string;
  area?: string;
  items: AdminOrderItem[];
  subtotal: number;
  deliveryFee?: number;
  discount?: number;
  couponCode?: string;
  couponPercent?: number;
  couponDiscount?: number;
  total: number;
  paymentMethod: PaymentMethod;
  /** رابط صورة التحويل (فودافون كاش / إنستاباي) */
  paymentProofUrl?: string;
  paymentProofPublicId?: string;
  paymentStatus?: PaymentStatus;
  paymentVerification?: PaymentVerification;
  /** رقم مرجع عملية التحويل — فريد على مستوى الطلبات */
  transactionReference?: string;
  /** المبلغ اللي المدير أكد استلامه (لازم يساوي إجمالي الطلب) */
  verifiedAmount?: number;
  /** بيانات من أكد الدفع ومتى */
  paymentVerifiedAt?: string;
  paymentVerifiedByName?: string;
  /** سبب رفض التحويل */
  paymentRejectionReason?: string;
  paymentRejectedAt?: string;
  status: OrderStatus;
  /** نوع الاستلام: توصيل أو تيك آوي (استلام من الفرع) */
  fulfillmentType?: FulfillmentType;
  /** مصدر الطلب: website (الموقع) أو phone (طلب تليفون من الكاشير) */
  orderSource?: "website" | "phone";
  orderSourceLabel?: string;
  createdByName?: string;
  /** سبب الإلغاء — منفصل تماماً عن ملاحظات العميل وملاحظات الكاشير */
  cancellationReason?: string;
  /** وقت الإلغاء ومن قام به — بيانات تدقيق */
  cancelledAt?: string;
  cancelledByName?: string;
  notes?: string;
  /** ملاحظة الكاشير: الدفع لم يصل / صورة التحويل غير واضحة ... إلخ */
  cashierNote?: string;
  /** حالة الطباعة — غير موجودة في الطلبات القديمة قبل تشغيل الطابور */
  printState?: PrintState;
  printAttempts?: number;
  printLastError?: string;
  printedAt?: string;
  /** حالة طباعة نسخة المطبخ — pending/sent/printed */
  printKitchenState?: PrintCopyState;
  /** حالة طباعة نسخة الكاشير — pending/sent/printed */
  printCashierState?: PrintCopyState;
  /** قرار استقبال الكاشير — غير موجود للطلبات القديمة (legacy) */
  cashierDecision?: CashierDecision;
  cashierDecisionAt?: string;
  cashierDecisionBy?: string;
  cashierDecisionByName?: string;
  cashierDecisionHistory?: CashierDecisionHistoryEntry[];
  cashierAlert?: CashierAlertState;
  createdAt: string; // ISO string
}

// ─── حجم / قطعة للمنتج ────────────────────────────────────────────
export interface AdminProductSize {
  id: string;
  name: string; // كبير / وسط / صغير أو قطعة / 2 قطع ...
  detail?: string;
  price: number;
  originalPrice?: number;
  isDefault?: boolean;
}

// ─── إضافة للمنتج ─────────────────────────────────────────────────
export interface AdminProductAddon {
  id: string;
  name: string;
  price: number;
  isDefault?: boolean;
}

// ─── منتج الأدمن ───────────────────────────────────────────────────
export interface AdminProduct {
  id: string;
  name: string;
  description: string;
  image: string;
  category: string;
  price: number;
  originalPrice?: number;
  /** سعر العرض على كارت العميل: "100" أو "100-200". فاضي = تلقائي من الأحجام */
  cardPrice?: string;
  /** الأحجام أو القطع — فاضية يعني المنتج سعره واحد */
  sizes?: AdminProductSize[];
  /** الإضافات الاختيارية المتاحة للمنتج */
  addons?: AdminProductAddon[];
  /** بيانات ملف الإكسيل الأصلية عشان التصدير يرجع بنفس الشكل */
  nameEn?: string;
  categoryNameAr?: string;
  categoryNameEn?: string;
  descriptionEn?: string;
  notes?: string;
  menuOrder?: number;
  /** ترتيب يدوي داخل سكشن الأكثر طلباً */
  popularRank?: number;
  isAvailable: boolean;
  isVisible: boolean;
  isFeatured: boolean;
  createdAt: string;
}

// ─── تصنيف الأدمن ──────────────────────────────────────────────────
export interface AdminCategory {
  id: string;
  nameAr: string;
  nameEn: string;
  slug: string;
  image: string;
  description?: string;
  sortOrder: number;
  isActive: boolean;
  showOnHomeCard: boolean;
  showOnHome: boolean;
  productCount: number;
}

// ─── بانر الأدمن ───────────────────────────────────────────────────
export type BannerPosition = "hero" | "middle" | "delivery";

export interface AdminBanner {
  id: string;
  title: string;
  description?: string;
  image: string;
  position?: BannerPosition;
  ctaText?: string;
  ctaLink?: string;
  startDate?: string;
  endDate?: string;
  sortOrder: number;
  isActive: boolean;
}

// ─── عرض الأدمن (عروض صفحة العروض) ─────────────────────────────────
export interface AdminOffer {
  id: string;
  title: string;
  subtitle: string;
  image: string;
  price: number;
  originalPrice: number;
  durationMinutes: number;
  sortOrder: number;
  isActive: boolean;
  createdAt?: string;
}

// ─── تقييم الأدمن (مراجعة تقييمات العملاء) ─────────────────────────
export type ReviewStatus = "pending" | "approved" | "rejected";

export interface AdminReview {
  id: string;
  orderNumber: string;
  customerName: string;
  customerPhone: string;
  rating: number;
  comment: string;
  status: ReviewStatus;
  createdAt?: string;
  reviewedAt?: string;
}

// ─── كوبون خصم الأدمن ──────────────────────────────────────────────
export interface AdminCoupon {
  id: string;
  code: string;
  discountType: "percent" | "fixed";
  discountPercent: number;
  discountAmount?: number;
  /** الحد الأقصى لعدد المستخدمين (مرات الاستخدام) — null/غير محدد يعني بلا حد */
  maxUses?: number | null;
  usedCount: number;
  description?: string;
  isActive: boolean;
  /** مدة اختيارية بالأيام — undefined تعني بلا انتهاء */
  durationDays?: number;
  expiresAt?: string;
  createdAt?: string;
}

// ─── عميل الأدمن (مُشتق من الطلبات) ────────────────────────────────
export interface AdminCustomer {
  id: string;
  name: string;
  phone: string;
  addresses: string[];
  ordersCount: number;
  totalSpent: number;
  firstOrderAt: string;
  lastOrderAt: string;
  /** مصدر طلبات العميل: من الموقع / طلب كاشير / مختلط */
  orderSource: "website" | "phone" | "mixed";
  websiteOrdersCount: number;
  phoneOrdersCount: number;
}

// ─── إعدادات المتجر ────────────────────────────────────────────────
/** نصوص صفحة العروض القابلة للتعديل من إعدادات المتجر */
export interface OffersContent {
  pageTitle: string;
  pageDescription: string;
}

export interface StoreSettings {
  storeName: string;
  storeDescription: string;
  phone: string;
  email: string;
  address: string;
  logoUrl: string;
  /** جملة الشريط العلوي — لو فاضية يظهر نص مناطق التوصيل الافتراضي */
  tickerMessage?: string;
  /** أيقونة الشريط: مفتاح جاهز (truck…) أو إيموجي/حرف */
  tickerIcon?: string;
  /** إظهار/إخفاء شريط الإعلان بالكامل */
  tickerEnabled?: boolean;
  /** مكان الأيقونة بالنسبة للنص */
  tickerIconPosition?: "start" | "end";
  /** ألوان الهوية — الأساسية + إعدادات متقدمة اختيارية */
  theme?: {
    primary: string;
    icon: string;
    background: string;
    primaryHover?: string;
    primaryActive?: string;
    iconHover?: string;
    textPrimary?: string;
    surface?: string;
    surfaceSecondary?: string;
    surfaceElevated?: string;
    border?: string;
    /** تنسيق نصوص بيانات المنتج — ألوان HEX أو فاضي للاشتقاق التلقائي */
    productNameColor?: string;
    productNameSize?: number;
    productDescriptionColor?: string;
    productDescriptionSize?: number;
    productPriceColor?: string;
    productPriceSize?: number;
  };
  currency: string;
  deliveryFee?: number;
  /** أيام توصيل مجاني لكل العملاء — فاضية يعني مفيش يوم مجاني عام */
  freeDeliveryDays?: DeliveryDayKey[];
  minimumOrder?: number;
  estimatedDeliveryTime?: string;
  isStoreOpen?: boolean;
  closedMessage?: string;
  /** رقم استلام فودافون كاش */
  vodafoneCashNumber?: string;
  /** حساب استلام إنستاباي (IPA أو رقم محفظة) */
  instapayAccount?: string;
  latitude?: number;
  longitude?: number;
  googleMapsUrl?: string;
  workingHours: {
    day: string;
    isOpen: boolean;
    openTime: string;
    closeTime: string;
  }[];
  /** جملة واحدة لأوقات العمل يُدخلها الأدمن وتظهر في الفوتر مع تلوين الساعات */
  workingHoursText?: string;
  socialLinks: {
    facebook: string;
    instagram: string;
    tiktok: string;
    whatsapp: string;
  };
  /** صور معرض صفحة «من نحن» */
  galleryImages?: { src: string; alt: string }[];
  /** محتوى صفحة من نحن — قابل للتعديل من الداشبورد */
  about?: {
    pageTitle?: string;
    pageSubtitle?: string;
    storyTitle?: string;
    description?: string;
    features?: { icon: string; text: string }[];
  };
  /** نصوص صفحة العروض — قابلة للتعديل من تبويب «من نحن» */
  offers?: Partial<OffersContent>;
}

// ─── إحصائيات الداشبورد ────────────────────────────────────────────
export interface TopProductStat {
  id: string;
  name: string;
  image: string;
  count: number;
  revenue: number;
}

export interface MonthlySalesPoint {
  /** بصيغة YYYY-MM */
  month: string;
  label: string;
  orders: number;
  revenue: number;
}

export interface DashboardStats {
  totalOrders: number;
  /** صافي المبيعات = مجموع الطلبات غير الملغاة فقط */
  totalRevenue: number;
  /** إجمالي الطلبات غير الملغاة */
  nonCancelledOrders: number;
  /** عدد وقيمة الطلبات الملغاة */
  cancelledOrders: number;
  cancelledRevenue: number;
  totalProducts: number;
  totalCustomers: number;
  recentOrders: AdminOrder[];
  topProducts: TopProductStat[];
  salesByDay: { date: string; total: number }[];
  monthlySales: MonthlySalesPoint[];
  thisMonth: { orders: number; revenue: number; avgOrderValue: number };
}

// ─── إحصائيات الشيفت (كل الطلبات المطابقة للفلاتر) ─────────────────
export interface OrderStats {
  /** إجمالي عدد الطلبات المطابقة */
  totalOrders: number;
  /** إجمالي قيمة كل الطلبات المطابقة — بما فيها الملغاة */
  totalValue: number;
  /** عدد وقيمة الطلبات الملغاة */
  cancelledOrders: number;
  cancelledValue: number;
  /** عدد وقيمة الطلبات غير الملغاة = صافي المبيعات */
  nonCancelledOrders: number;
  nonCancelledValue: number;
}

// ─── نوع فلتر الطلبات ──────────────────────────────────────────────
export type OrderViewFilter = "all" | "cancelled" | "non-cancelled" | "phone";

export interface OrderFilters {
  search: string;
  status: OrderViewFilter;
  dateFrom: string;
  dateTo: string;
}

// ─── نوع فلتر المنتجات ─────────────────────────────────────────────
export interface ProductFilters {
  search: string;
  category: string;
  isAvailable: "all" | "true" | "false";
  isVisible: "all" | "true" | "false";
  sortBy: "name" | "price" | "createdAt";
  sortOrder: "asc" | "desc";
}

// ─── طريقة الدفع ───────────────────────────────────────────────────
/** الدفع: كاش عند الاستلام أو تحويل فودافون كاش / إنستاباي */
