/**
 * دوال تحويل مستندات Mongoose (lean) إلى أشكال الـ API.
 * نستخدم نفس أسماء حقول الواجهة في الـ DB لتقليل التحويل:
 *   price (سعر حالي) / originalPrice (السعر المشطوب الأعلى) — يقابل basePrice/discountPrice في التعليمات
 *   isVisible — يقابل isActive في التعليمات (ظهور المنتج في المنيو)
 */
import type {
  Product,
  ProductSize,
  ProductAddon,
  Category,
  PublicReview,
} from "@/types";
import type {
  AdminProduct,
  AdminCategory,
  AdminBanner,
  BannerPosition,
  AdminOffer,
  AdminReview,
  ReviewStatus,
  AdminCoupon,
  AdminOrder,
  AdminCustomer,
  StoreSettings,
  OrderDbStatus,
  PaymentReviewDecision,
} from "@/types/admin";
import {
  DELIVERY_DAYS,
  type DeliveryDayKey,
  type DeliveryZone,
} from "@/types/delivery";
import type { PublicOrder, OrderItemSnapshot, CustomerInfo } from "@/types";
import {
  DEFAULT_THEME,
  isHexColor,
  normalizeProductFontSize,
} from "@/lib/theme";
import { workingHoursToSentence } from "@/lib/working-hours";
import { DEFAULT_OFFERS_CONTENT } from "@/lib/offers-content";
import { isOrderingClosedNow, ORDERING_CLOSED_MESSAGE } from "@/lib/cairo-date";
import { deriveCustomerSource } from "@/lib/customer-filters";

/* ─── أشكال الـ lean docs (تطابق المخططات) ───────────────────────── */
interface ProductLean {
  _id: { toString(): string };
  name: string;
  nameEn?: string;
  description?: string;
  descriptionEn?: string;
  image: string;
  imagePublicId?: string;
  category: string;
  categoryNameAr?: string;
  categoryNameEn?: string;
  price: number;
  originalPrice?: number;
  cardPrice?: string;
  sizes?: ProductSize[];
  addons?: ProductAddon[];
  notes?: string;
  menuOrder?: number;
  popularRank?: number;
  isAvailable: boolean;
  isVisible: boolean;
  isFeatured: boolean;
  createdAt?: string;
}

interface CategoryLean {
  _id: { toString(): string };
  nameAr: string;
  nameEn?: string;
  slug: string;
  image: string;
  description?: string;
  sortOrder: number;
  isActive: boolean;
  showOnHomeCard?: boolean;
  showOnHome?: boolean;
}

interface BannerLean {
  _id: { toString(): string };
  title: string;
  description?: string;
  image: string;
  imagePublicId?: string;
  position?: BannerPosition;
  ctaText?: string;
  ctaLink?: string;
  startDate?: string;
  endDate?: string;
  sortOrder: number;
  isActive: boolean;
}

interface OfferLean {
  _id: { toString(): string };
  title: string;
  subtitle: string;
  image: string;
  imagePublicId?: string;
  price: number;
  originalPrice: number;
  durationMinutes: number;
  sortOrder: number;
  isActive: boolean;
  createdAt?: string;
}

interface CouponLean {
  _id: { toString(): string };
  code: string;
  discountType?: "percent" | "fixed";
  discountPercent?: number | null;
  discountAmount?: number | null;
  maxUses?: number | null;
  usedCount?: number | null;
  description?: string;
  isActive: boolean;
  durationDays?: number | null;
  expiresAt?: string | Date | null;
  createdAt?: string | Date;
}

interface OrderLean {
  _id: { toString(): string };
  orderNumber: string;
  accessToken: string;
  customerName: string;
  customerPhone: string;
  customerAddress: string;
  area?: string;
  items: {
    productId: string;
    productName: string;
    productImage: string;
    selectedSize?: { id: string; name: string; price: number };
    selectedAddons: { id: string; name: string; price: number }[];
    unitPrice: number;
    quantity: number;
    itemTotal: number;
    notes?: string;
    couponCode?: string;
    couponPercent?: number;
    couponDiscount?: number;
  }[];
  subtotal: number;
  deliveryFee: number;
  discount: number;
  couponCode?: string;
  couponPercent?: number;
  couponDiscount?: number;
  total: number;
  paymentMethod: "cash" | "vodafone_cash" | "instapay";
  paymentProofUrl?: string;
  paymentProofPublicId?: string;
  paymentStatus: "pending" | "verified" | "paid" | "unpaid" | "rejected";
  paymentVerification?: {
    decision?: string | null;
    reviewedBy?: string | null;
    reviewedByName?: string | null;
    reviewedAt?: Date | string | null;
    history?: {
      decision?: string | null;
      reviewedBy?: string | null;
      reviewedByName?: string | null;
      reviewedAt?: Date | string | null;
    }[];
  } | null;
  transactionReference?: string;
  verifiedAmount?: number;
  paymentVerifiedAt?: Date | string;
  paymentVerifiedBy?: string;
  paymentVerifiedByName?: string;
  paymentRejectionReason?: string;
  paymentRejectedAt?: Date | string;
  paymentRejectedBy?: string;
  orderStatus?: OrderDbStatus;
  fulfillmentType?: "delivery" | "pickup";
  orderSource?: "website" | "phone";
  orderSourceLabel?: string;
  createdBy?: string;
  createdByName?: string;
  notes?: string;
  cashierNote?: string;
  cancellationReason?: string;
  cancelledAt?: Date | string | null;
  cancelledBy?: string;
  cancelledByName?: string;
  printState?: "pending" | "processing" | "printed" | "failed" | "unconfirmed";
  printAttempts?: number;
  printLastError?: string;
  printedAt?: Date | string;
  printKitchenState?: "pending" | "sent" | "printed";
  printCashierState?: "pending" | "sent" | "printed";
  cashierDecision?: "pending" | "accepted" | "rejected" | "reopened";
  cashierDecisionAt?: Date | string | null;
  cashierDecisionBy?: string;
  cashierDecisionByName?: string;
  cashierDecisionHistory?: {
    action?: "accepted" | "rejected" | "reopened";
    at?: Date | string | null;
    by?: string;
    byName?: string;
  }[];
  cashierAlert?: {
    window0At?: Date | string | null;
    window10At?: Date | string | null;
    window20At?: Date | string | null;
    window30At?: Date | string | null;
    lastNotifiedAt?: Date | string | null;
    notificationCount?: number;
    nextNotifyAt?: Date | string | null;
    expiresAt?: Date | string | null;
    stoppedReason?: string;
  } | null;
  createdAt: string;
}

interface SettingsLean {
  storeName: string;
  storeDescription: string;
  phone: string;
  email: string;
  address: string;
  logoUrl: string;
  tickerMessage?: string;
  tickerIcon?: string;
  tickerEnabled?: boolean;
  tickerIconPosition?: "start" | "end";
  theme?: {
    primary?: string;
    icon?: string;
    background?: string;
    primaryHover?: string;
    primaryActive?: string;
    iconHover?: string;
    textPrimary?: string;
    surface?: string;
    surfaceSecondary?: string;
    surfaceElevated?: string;
    border?: string;
    productNameColor?: string;
    productNameSize?: number | string;
    productDescriptionColor?: string;
    productDescriptionSize?: number | string;
    productPriceColor?: string;
    productPriceSize?: number | string;
  } | null;
  currency: string;
  deliveryFee: number;
  freeDeliveryDays?: string[];
  minimumOrder: number;
  estimatedDeliveryTime: string;
  isStoreOpen: boolean;
  closedMessage: string;
  vodafoneCashNumber?: string;
  instapayAccount?: string;
  latitude: number;
  longitude: number;
  googleMapsUrl: string;
  workingHours: { day: string; isOpen: boolean; openTime: string; closeTime: string }[];
  workingHoursText?: string;
  socialLinks: { facebook: string; instagram: string; tiktok: string; whatsapp: string };
  galleryImages: { src: string; alt: string }[];
  about?: {
    pageTitle?: string;
    pageSubtitle?: string;
    storyTitle?: string;
    description?: string;
    features?: { icon?: string; text?: string }[];
  } | null;
  offers?: { pageTitle?: string; pageDescription?: string } | null;
}

interface ZoneLean {
  _id: { toString(): string };
  name: string;
  days: string[];
  isActive: boolean;
  note?: string;
}

interface ReviewLean {
  _id: { toString(): string };
  orderNumber: string;
  customerName: string;
  customerPhone: string;
  rating: number;
  comment?: string;
  status?: ReviewStatus;
  createdAt?: string | Date;
  reviewedAt?: string | Date | null;
}

const id = (v: { toString(): string }) => String(v);

const toIso = (value: string | Date | null | undefined): string | undefined => {
  if (!value) return undefined;
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
};

/* ─── المنتجات ───────────────────────────────────────────────────── */
export function toPublicProduct(doc: ProductLean): Product {
  return {
    id: id(doc._id),
    name: doc.name,
    description: doc.description,
    price: doc.price,
    originalPrice:
      doc.originalPrice && doc.originalPrice > doc.price
        ? doc.originalPrice
        : undefined,
    cardPrice: doc.cardPrice || undefined,
    image: doc.image,
    category: doc.category,
    isPopular: doc.isFeatured,
    popularRank: doc.popularRank,
    sizes: doc.sizes,
    addons: doc.addons,
  };
}

export function toAdminProduct(doc: ProductLean): AdminProduct {
  return {
    id: id(doc._id),
    name: doc.name,
    nameEn: doc.nameEn,
    description: doc.description ?? "",
    descriptionEn: doc.descriptionEn,
    image: doc.image,
    category: doc.category,
    categoryNameAr: doc.categoryNameAr,
    categoryNameEn: doc.categoryNameEn,
    price: doc.price,
    originalPrice: doc.originalPrice,
    cardPrice: doc.cardPrice || undefined,
    sizes: doc.sizes,
    addons: doc.addons,
    notes: doc.notes,
    menuOrder: doc.menuOrder,
    popularRank: doc.popularRank,
    isAvailable: doc.isAvailable,
    isVisible: doc.isVisible,
    isFeatured: doc.isFeatured,
    createdAt: doc.createdAt ?? new Date().toISOString(),
  };
}

/* ─── التصنيفات ──────────────────────────────────────────────────── */
export function toPublicCategory(
  doc: CategoryLean,
  itemCount?: number,
): Category {
  return {
    id: id(doc._id),
    name: doc.nameAr,
    nameEn: doc.nameEn,
    slug: doc.slug,
    image: doc.image,
    description: doc.description,
    itemCount,
    sortOrder: doc.sortOrder,
    showOnHomeCard: doc.showOnHomeCard !== false,
    showOnHome: doc.showOnHome !== false,
  };
}

export function toAdminCategory(
  doc: CategoryLean,
  productCount = 0,
): AdminCategory {
  return {
    id: id(doc._id),
    nameAr: doc.nameAr,
    nameEn: doc.nameEn ?? "",
    slug: doc.slug,
    image: doc.image,
    description: doc.description,
    sortOrder: doc.sortOrder,
    isActive: doc.isActive,
    showOnHomeCard: doc.showOnHomeCard !== false,
    showOnHome: doc.showOnHome !== false,
    productCount,
  };
}

/* ─── البنرات ────────────────────────────────────────────────────── */
export function toPublicBanner(doc: BannerLean) {
  return {
    id: id(doc._id),
    title: doc.title,
    description: doc.description,
    image: doc.image,
    position: doc.position ?? "hero",
    ctaText: doc.ctaText,
    ctaLink: doc.ctaLink,
    startDate: doc.startDate,
    endDate: doc.endDate,
    sortOrder: doc.sortOrder,
  };
}

export function toAdminBanner(doc: BannerLean): AdminBanner {
  return {
    id: id(doc._id),
    title: doc.title,
    description: doc.description,
    image: doc.image,
    position: doc.position,
    ctaText: doc.ctaText,
    ctaLink: doc.ctaLink,
    startDate: doc.startDate,
    endDate: doc.endDate,
    sortOrder: doc.sortOrder,
    isActive: doc.isActive,
  };
}

/* ─── العروض ─────────────────────────────────────────────────────── */
export function toPublicOffer(doc: OfferLean) {
  return {
    id: id(doc._id),
    title: doc.title,
    subtitle: doc.subtitle,
    image: doc.image,
    price: doc.price,
    originalPrice: doc.originalPrice,
    durationMinutes: doc.durationMinutes,
    sortOrder: doc.sortOrder,
  };
}

export function toAdminOffer(doc: OfferLean): AdminOffer {
  return {
    id: id(doc._id),
    title: doc.title,
    subtitle: doc.subtitle,
    image: doc.image,
    price: doc.price,
    originalPrice: doc.originalPrice,
    durationMinutes: doc.durationMinutes,
    sortOrder: doc.sortOrder,
    isActive: doc.isActive,
    createdAt: doc.createdAt,
  };
}

/* ─── تقييمات العملاء ────────────────────────────────────────────── */
export function toPublicReview(doc: ReviewLean): PublicReview {
  return {
    id: id(doc._id),
    customerName: doc.customerName,
    rating: doc.rating,
    comment: doc.comment ?? "",
    createdAt: toIso(doc.createdAt) ?? new Date().toISOString(),
  };
}

export function toAdminReview(doc: ReviewLean): AdminReview {
  return {
    id: id(doc._id),
    orderNumber: doc.orderNumber,
    customerName: doc.customerName,
    customerPhone: doc.customerPhone,
    rating: doc.rating,
    comment: doc.comment ?? "",
    status: doc.status ?? "pending",
    createdAt: toIso(doc.createdAt),
    reviewedAt: toIso(doc.reviewedAt),
  };
}

/* ─── كوبونات الخصم ──────────────────────────────────────────────── */
export function toAdminCoupon(doc: CouponLean): AdminCoupon {
  return {
    id: id(doc._id),
    code: doc.code,
    discountType: doc.discountType === "fixed" ? "fixed" : "percent",
    discountPercent: Number(doc.discountPercent ?? 0),
    discountAmount: doc.discountAmount != null ? Number(doc.discountAmount) : undefined,
    maxUses: doc.maxUses ?? null,
    usedCount: Number(doc.usedCount ?? 0),
    description: doc.description || undefined,
    isActive: doc.isActive,
    durationDays: doc.durationDays ?? undefined,
    expiresAt: doc.expiresAt ? new Date(doc.expiresAt).toISOString() : undefined,
    createdAt: doc.createdAt ? new Date(doc.createdAt).toISOString() : undefined,
  };
}

/* ─── الطلبات ────────────────────────────────────────────────────── */
export function toAdminOrder(doc: OrderLean): AdminOrder {
  return {
    id: id(doc._id),
    orderNumber: doc.orderNumber,
    customerName: doc.customerName,
    customerPhone: doc.customerPhone,
    customerAddress: doc.customerAddress,
    area: doc.area,
    items: doc.items.map((i) => ({
      productId: i.productId,
      productName: i.productName,
      productImage: i.productImage,
      selectedSize: i.selectedSize,
      selectedAddons: i.selectedAddons,
      price: i.unitPrice,
      quantity: i.quantity,
      itemTotal: i.itemTotal,
      notes: i.notes,
      couponCode: i.couponCode || undefined,
      couponPercent: i.couponPercent ?? 0,
      couponDiscount: i.couponDiscount ?? 0,
    })),
    subtotal: doc.subtotal,
    deliveryFee: doc.deliveryFee,
    discount: doc.discount,
    couponCode: doc.couponCode || undefined,
    couponPercent: doc.couponPercent ?? 0,
    couponDiscount: doc.couponDiscount ?? 0,
    total: doc.total,
    paymentMethod: doc.paymentMethod,
    paymentProofUrl: doc.paymentProofUrl || undefined,
    paymentProofPublicId: doc.paymentProofPublicId || undefined,
    paymentStatus: doc.paymentStatus,
    paymentVerification: doc.paymentVerification
      ? {
          decision: (doc.paymentVerification.decision ??
            "pending") as PaymentReviewDecision,
          reviewedBy: doc.paymentVerification.reviewedBy || undefined,
          reviewedByName: doc.paymentVerification.reviewedByName || undefined,
          reviewedAt: doc.paymentVerification.reviewedAt
            ? new Date(doc.paymentVerification.reviewedAt).toISOString()
            : undefined,
          history: (doc.paymentVerification.history ?? []).map((entry) => ({
            decision: (entry.decision ?? "paid") as "paid" | "unpaid",
            reviewedBy: entry.reviewedBy || undefined,
            reviewedByName: entry.reviewedByName || undefined,
            reviewedAt: entry.reviewedAt
              ? new Date(entry.reviewedAt).toISOString()
              : new Date().toISOString(),
          })),
        }
      : undefined,
    transactionReference: doc.transactionReference || undefined,
    verifiedAmount: doc.verifiedAmount,
    paymentVerifiedAt: doc.paymentVerifiedAt
      ? new Date(doc.paymentVerifiedAt).toISOString()
      : undefined,
    paymentVerifiedByName: doc.paymentVerifiedByName || undefined,
    paymentRejectionReason: doc.paymentRejectionReason || undefined,
    paymentRejectedAt: doc.paymentRejectedAt
      ? new Date(doc.paymentRejectedAt).toISOString()
      : undefined,
    // القيم القديمة وأي طلب بلا حالة تُعامل كطلب عادي؛ الإلغاء وحده حالة ظاهرة.
    status: doc.orderStatus === "cancelled" ? "cancelled" : "active",
    // الطلبات القديمة بلا نوع صريح تُعرض كتوصيل، ونسخة المطبخ تفرّق حسب العنوان/المنطقة
    fulfillmentType: doc.fulfillmentType,
    orderSource: doc.orderSource,
    orderSourceLabel: doc.orderSourceLabel || undefined,
    createdByName: doc.createdByName || undefined,
    cancellationReason: doc.cancellationReason || undefined,
    cancelledAt: toIso(doc.cancelledAt),
    cancelledByName: doc.cancelledByName || undefined,
    notes: doc.notes,
    cashierNote: doc.cashierNote || undefined,
    printState: doc.printState,
    printAttempts: doc.printAttempts ?? 0,
    printLastError: doc.printLastError || undefined,
    printedAt: doc.printedAt ? new Date(doc.printedAt).toISOString() : undefined,
    printKitchenState: doc.printKitchenState ?? "pending",
    printCashierState: doc.printCashierState ?? "pending",
    cashierDecision: doc.cashierDecision,
    cashierDecisionAt: toIso(doc.cashierDecisionAt),
    cashierDecisionBy: doc.cashierDecisionBy || undefined,
    cashierDecisionByName: doc.cashierDecisionByName || undefined,
    cashierDecisionHistory: Array.isArray(doc.cashierDecisionHistory)
      ? doc.cashierDecisionHistory
          .filter((e) => e?.action && e?.at)
          .map((e) => ({
            action: e.action as "accepted" | "rejected" | "reopened",
            at: toIso(e.at) ?? new Date().toISOString(),
            by: e.by || undefined,
            byName: e.byName || undefined,
          }))
      : undefined,
    cashierAlert: doc.cashierAlert
      ? {
          window0At: toIso(doc.cashierAlert.window0At),
          window10At: toIso(doc.cashierAlert.window10At),
          window20At: toIso(doc.cashierAlert.window20At),
          window30At: toIso(doc.cashierAlert.window30At),
          lastNotifiedAt: toIso(doc.cashierAlert.lastNotifiedAt),
          notificationCount: doc.cashierAlert.notificationCount ?? 0,
          nextNotifyAt: toIso(doc.cashierAlert.nextNotifyAt),
          expiresAt: toIso(doc.cashierAlert.expiresAt),
          stoppedReason: doc.cashierAlert.stoppedReason || undefined,
        }
      : undefined,
    createdAt: doc.createdAt,
  };
}

/** الطلب كما يراه العميل: بياناته فقط + حالة الدفع والمرجع — بدون أي بيانات إدارية */
export function toPublicOrder(doc: OrderLean): PublicOrder {
  const customer: CustomerInfo = {
    name: doc.customerName,
    phone: doc.customerPhone,
    address: doc.customerAddress,
    notes: doc.notes ?? "",
    areaName: doc.area,
  };
  const items: OrderItemSnapshot[] = doc.items.map((i) => ({
    productId: i.productId,
    productName: i.productName,
    productImage: i.productImage,
    selectedSize: i.selectedSize,
    selectedAddons: i.selectedAddons,
    quantity: i.quantity,
    unitPrice: i.unitPrice,
    itemTotal: i.itemTotal,
    notes: i.notes,
    couponCode: i.couponCode || undefined,
    couponPercent: i.couponPercent ?? 0,
    couponDiscount: i.couponDiscount ?? 0,
  }));
  return {
    id: id(doc._id),
    orderNumber: doc.orderNumber,
    customer,
    items,
    subtotal: doc.subtotal,
    deliveryFee: doc.deliveryFee,
    discount: doc.discount,
    couponCode: doc.couponCode || undefined,
    couponPercent: doc.couponPercent ?? 0,
    couponDiscount: doc.couponDiscount ?? 0,
    total: doc.total,
    paymentMethod: doc.paymentMethod,
    paymentProofUrl: doc.paymentProofUrl || undefined,
    paymentStatus: doc.paymentStatus || "pending",
    transactionReference: doc.transactionReference || undefined,
    fulfillmentType: doc.fulfillmentType,
    orderStatus: doc.orderStatus === "cancelled" ? "cancelled" : "active",
    createdAt: doc.createdAt,
  };
}

/* ─── العميل (مُشتق من الطلبات) ─────────────────────────────────── */
export function toAdminCustomer(
  phone: string,
  name: string,
  addresses: string[],
  ordersCount: number,
  totalSpent: number,
  firstOrderAt: string,
  lastOrderAt: string,
  websiteOrdersCount: number = ordersCount,
  phoneOrdersCount: number = 0,
): AdminCustomer {
  return {
    id: phone,
    name,
    phone,
    addresses,
    ordersCount,
    totalSpent,
    firstOrderAt,
    lastOrderAt,
    orderSource: deriveCustomerSource(websiteOrdersCount, phoneOrdersCount),
    websiteOrdersCount,
    phoneOrdersCount,
  };
}

/* ─── الإعدادات ──────────────────────────────────────────────────── */
// أي قيمة قديمة مش HEX (زي أسماء متغيرات CSS) بترجع للافتراضي بدل ما تتفشل
const themeHex = (value: string | undefined, fallback: string) =>
  value && isHexColor(value) ? value : fallback;
const themeHexOrAuto = (value: string | undefined) =>
  value && isHexColor(value) ? value : "";

const normalizeFreeDeliveryDays = (days: unknown): DeliveryDayKey[] => {
  if (!Array.isArray(days)) return [];
  return days.filter((day): day is DeliveryDayKey =>
    DELIVERY_DAYS.some((d) => d.key === day),
  );
};

export function toStoreSettings(doc: SettingsLean): StoreSettings {
  return {
    storeName: doc.storeName,
    storeDescription: doc.storeDescription,
    phone: doc.phone,
    email: doc.email,
    address: doc.address,
    logoUrl: doc.logoUrl,
    tickerMessage: doc.tickerMessage ?? "",
    tickerIcon: doc.tickerIcon || "truck",
    tickerEnabled: doc.tickerEnabled !== false,
    tickerIconPosition: doc.tickerIconPosition === "end" ? "end" : "start",
    theme: {
      primary: themeHex(doc.theme?.primary, DEFAULT_THEME.primary),
      icon: themeHex(doc.theme?.icon, DEFAULT_THEME.icon),
      background: themeHex(doc.theme?.background, DEFAULT_THEME.background),
      primaryHover: themeHexOrAuto(doc.theme?.primaryHover),
      primaryActive: themeHexOrAuto(doc.theme?.primaryActive),
      iconHover: themeHexOrAuto(doc.theme?.iconHover),
      textPrimary: themeHexOrAuto(doc.theme?.textPrimary),
      surface: themeHexOrAuto(doc.theme?.surface),
      surfaceSecondary: themeHexOrAuto(doc.theme?.surfaceSecondary),
      surfaceElevated: themeHexOrAuto(doc.theme?.surfaceElevated),
      border: themeHexOrAuto(doc.theme?.border),
      productNameColor: themeHexOrAuto(doc.theme?.productNameColor),
      productNameSize: normalizeProductFontSize(
        doc.theme?.productNameSize,
        DEFAULT_THEME.productNameSize,
      ),
      productDescriptionColor: themeHexOrAuto(doc.theme?.productDescriptionColor),
      productDescriptionSize: normalizeProductFontSize(
        doc.theme?.productDescriptionSize,
        DEFAULT_THEME.productDescriptionSize,
      ),
      productPriceColor: themeHexOrAuto(doc.theme?.productPriceColor),
      productPriceSize: normalizeProductFontSize(
        doc.theme?.productPriceSize,
        DEFAULT_THEME.productPriceSize,
      ),
    },
    currency: doc.currency,
    deliveryFee: doc.deliveryFee,
    freeDeliveryDays: normalizeFreeDeliveryDays(doc.freeDeliveryDays),
    minimumOrder: doc.minimumOrder,
    estimatedDeliveryTime: doc.estimatedDeliveryTime,
    isStoreOpen: doc.isStoreOpen,
    closedMessage: doc.closedMessage,
    vodafoneCashNumber: doc.vodafoneCashNumber ?? "",
    instapayAccount: doc.instapayAccount ?? "",
    latitude: doc.latitude,
    longitude: doc.longitude,
    googleMapsUrl: doc.googleMapsUrl,
    workingHours: doc.workingHours,
    workingHoursText:
      doc.workingHoursText ?? workingHoursToSentence(doc.workingHours),
    socialLinks: doc.socialLinks,
    galleryImages: doc.galleryImages,
    about: {
      pageTitle: doc.about?.pageTitle ?? "من نحن",
      pageSubtitle: doc.about?.pageSubtitle ?? "قصة روزماري .. نكهة مختلفة",
      storyTitle: doc.about?.storyTitle ?? "حكايتنا تبدأ\nمن هنا",
      description: doc.about?.description ?? "",
      features: Array.isArray(doc.about?.features)
        ? doc.about!.features.map((f) => ({ icon: f?.icon || "leaf", text: f?.text || "" }))
        : [],
    },
    offers: {
      pageTitle: doc.offers?.pageTitle || DEFAULT_OFFERS_CONTENT.pageTitle,
      pageDescription:
        doc.offers?.pageDescription || DEFAULT_OFFERS_CONTENT.pageDescription,
    },
  };
}

/** الإعدادات العامة للعميل (نفس الشكل تقريباً — لا أسرار) */
export function toPublicSettings(doc: SettingsLean) {
  const settings = toStoreSettings(doc);
  const orderingClosed = isOrderingClosedNow();
  return {
    ...settings,
    // حالة الطلبات الفعلية الآن (إغلاق يدوي أو خارج مواعيد العمل)
    orderingClosed: orderingClosed || !settings.isStoreOpen,
    orderingClosedMessage: !settings.isStoreOpen
      ? settings.closedMessage || "المتجر مغلق حالياً"
      : orderingClosed
        ? ORDERING_CLOSED_MESSAGE
        : "",
  };
}

/* ─── مناطق التوصيل ─────────────────────────────────────────────── */
export function toDeliveryZone(doc: ZoneLean): DeliveryZone {
  return {
    id: id(doc._id),
    name: doc.name,
    days: doc.days as DeliveryZone["days"],
    isActive: doc.isActive,
    note: doc.note,
  };
}
