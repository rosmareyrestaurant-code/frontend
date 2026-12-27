/**
 * أدوات تخزين Session Storage للعميل (السلة + المفضلة + آخر طلب).
 * - تُستدعى فقط داخل Client Components/effects (لا تُمسح window في Server Components).
 * - مع versioning لسهولة تغيير الشكل لاحقاً.
 * - بنية بيانات السلة: مراجع فقط (productId/quantity/size/addons/notes) — الأسعار من السيرفر.
 */
import { STORAGE_KEYS } from "./constants";
import type {
  AppliedCoupon,
  CartItemInput,
  CustomerInfo,
  Order,
  PaymentMethod,
} from "@/types";

const isClient = () => typeof window !== "undefined";

function readJSON<T>(key: string, fallback: T): T {
  if (!isClient()) return fallback;
  try {
    const raw = window.sessionStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJSON(key: string, value: unknown): void {
  if (!isClient()) return;
  try {
    window.sessionStorage.setItem(key, JSON.stringify(value));
  } catch {
    // مساحة التخزين ممكن تخلص — التجربة ما توقفش
  }
}

/* ─── السلة ──────────────────────────────────────────────────────── */
export function readCart(): CartItemInput[] {
  const data = readJSON<{ v: number; items: CartItemInput[] } | null>(
    STORAGE_KEYS.cart,
    null,
  );
  if (!data || data.v !== STORAGE_KEYS.version) return [];
  return Array.isArray(data.items) ? data.items : [];
}

export function writeCart(items: CartItemInput[]): void {
  writeJSON(STORAGE_KEYS.cart, { v: STORAGE_KEYS.version, items });
}

export function clearCartStorage(): void {
  if (!isClient()) return;
  try {
    window.sessionStorage.removeItem(STORAGE_KEYS.cart);
  } catch {
    /* ignore */
  }
}

/* ─── المفضلة (productId فقط) ────────────────────────────────────── */
export function readFavoriteIds(): string[] {
  const data = readJSON<{ v: number; ids: string[] } | null>(
    STORAGE_KEYS.favorites,
    null,
  );
  if (!data || data.v !== STORAGE_KEYS.version) return [];
  return Array.isArray(data.ids) ? data.ids : [];
}

export function writeFavoriteIds(ids: string[]): void {
  writeJSON(STORAGE_KEYS.favorites, { v: STORAGE_KEYS.version, ids });
}

/* ─── كوبون الخصم المُطبّق على السلة ─────────────────────────────── */
export function readCoupon(): AppliedCoupon | null {
  const data = readJSON<{ v: number; coupon: AppliedCoupon | null } | null>(
    STORAGE_KEYS.coupon,
    null,
  );
  if (!data || data.v !== STORAGE_KEYS.version) return null;
  const coupon = data.coupon;
  if (
    !coupon ||
    typeof coupon.code !== "string" ||
    (!Number.isFinite(coupon.discountPercent) &&
      !Number.isFinite(coupon.discountAmount))
  )
    return null;
  return coupon;
}

export function writeCoupon(coupon: AppliedCoupon | null): void {
  writeJSON(STORAGE_KEYS.coupon, { v: STORAGE_KEYS.version, coupon });
}

export function clearCouponStorage(): void {
  if (!isClient()) return;
  try {
    window.sessionStorage.removeItem(STORAGE_KEYS.coupon);
  } catch {
    /* ignore */
  }
}

/* ─── آخر طلب (لعرض صفحة التأكيد بعد التحديث) ────────────────────── */
export interface LastOrderRef {
  orderNumber: string;
  accessToken: string;
}

export function readLastOrder(): LastOrderRef | null {
  return readJSON<LastOrderRef | null>(STORAGE_KEYS.lastOrder, null);
}

export function writeLastOrder(ref: LastOrderRef): void {
  writeJSON(STORAGE_KEYS.lastOrder, ref);
}

export function clearLastOrder(): void {
  if (!isClient()) return;
  try {
    window.sessionStorage.removeItem(STORAGE_KEYS.lastOrder);
  } catch {
    /* ignore */
  }
}

/* ─── سجل طلبات العميل على الجهاز (رموز وصول فقط — للعرض Read Only) ─ */
export interface MyOrderRef {
  orderNumber: string;
  accessToken: string;
  createdAt: string;
}

const MY_ORDERS_KEY = "rozmaly_my_orders";
const MY_ORDERS_VERSION = 1;
const MY_ORDERS_LIMIT = 50;

function isValidRef(value: unknown): value is MyOrderRef {
  if (!value || typeof value !== "object") return false;
  const ref = value as MyOrderRef;
  return (
    typeof ref.accessToken === "string" &&
    ref.accessToken.length >= 10 &&
    typeof ref.orderNumber === "string" &&
    typeof ref.createdAt === "string"
  );
}

export function readMyOrderRefs(): MyOrderRef[] {
  if (!isClient()) return [];
  try {
    const raw = window.localStorage.getItem(MY_ORDERS_KEY);
    if (!raw) return [];
    const data = JSON.parse(raw) as { v?: number; orders?: unknown[] };
    if (!data || data.v !== MY_ORDERS_VERSION || !Array.isArray(data.orders)) return [];
    return data.orders.filter(isValidRef).slice(0, MY_ORDERS_LIMIT);
  } catch {
    return [];
  }
}

/** يضيف/يحدّث مرجع طلب من غير تكرار — الرمز نفسه هو دليل الملكية */
export function addMyOrderRef(ref: MyOrderRef): MyOrderRef[] {
  if (!isClient() || !isValidRef(ref)) return [];
  const next = [
    ref,
    ...readMyOrderRefs().filter((r) => r.accessToken !== ref.accessToken),
  ].slice(0, MY_ORDERS_LIMIT);
  try {
    window.localStorage.setItem(
      MY_ORDERS_KEY,
      JSON.stringify({ v: MY_ORDERS_VERSION, orders: next }),
    );
  } catch {
    /* ignore */
  }
  return next;
}

/* ─── الطلب الحالي (localStorage — يكمل بعد إغلاق التاب) ─────────── */
const CURRENT_ORDER_KEY = "rosemary_current_order";

export function readCurrentOrder(): Order | null {
  if (!isClient()) return null;
  try {
    const raw = window.localStorage.getItem(CURRENT_ORDER_KEY);
    return raw ? (JSON.parse(raw) as Order) : null;
  } catch {
    return null;
  }
}

export function writeCurrentOrder(order: Order): void {
  if (!isClient()) return;
  try {
    window.localStorage.setItem(CURRENT_ORDER_KEY, JSON.stringify(order));
  } catch {
    /* ignore */
  }
}

export function clearCurrentOrder(): void {
  if (!isClient()) return;
  try {
    window.localStorage.removeItem(CURRENT_ORDER_KEY);
  } catch {
    /* ignore */
  }
}

/* ─── مسودة إتمام الطلب (customer + payment proof) ────────────────── */
/** بنحفظها في sessionStorage عشان الرجوع من واتساب أو تحديث الصفحة ما يضيّعش البيانات */
export interface CheckoutPaymentDraft {
  method: PaymentMethod;
  proofUrl: string;
  proofPublicId: string;
}

export interface CheckoutDraft {
  customer: CustomerInfo | null;
  payment: CheckoutPaymentDraft;
  /** مرجع مؤقت للطلب قبل إنشائه — يُستخدم في رسالة واتساب فقط */
  orderRef: string;
  /** يفتح السلة على خطوة المراجعة لما العميل يرجع من واتساب */
  resumeReview: boolean;
  updatedAt: number;
}

const PAYMENT_METHODS: PaymentMethod[] = ["cash", "vodafone_cash", "instapay"];

function isCustomerInfo(value: unknown): value is CustomerInfo {
  if (!value || typeof value !== "object") return false;
  const customer = value as Partial<CustomerInfo>;
  return (
    typeof customer.name === "string" &&
    typeof customer.phone === "string" &&
    typeof customer.address === "string" &&
    typeof customer.notes === "string"
  );
}

export function readCheckoutDraft(): CheckoutDraft | null {
  const data = readJSON<{ v: number; draft?: Partial<CheckoutDraft> } | null>(
    STORAGE_KEYS.checkout,
    null,
  );
  if (!data || data.v !== STORAGE_KEYS.version || !data.draft) return null;
  const draft = data.draft;
  const payment = draft.payment;
  const method =
    payment && PAYMENT_METHODS.includes(payment.method as PaymentMethod)
      ? (payment.method as PaymentMethod)
      : "cash";
  return {
    customer: isCustomerInfo(draft.customer) ? draft.customer : null,
    payment: {
      method,
      proofUrl:
        payment && typeof payment.proofUrl === "string" ? payment.proofUrl : "",
      proofPublicId:
        payment && typeof payment.proofPublicId === "string"
          ? payment.proofPublicId
          : "",
    },
    orderRef: typeof draft.orderRef === "string" ? draft.orderRef : "",
    resumeReview: draft.resumeReview === true,
    updatedAt:
      typeof draft.updatedAt === "number" ? draft.updatedAt : Date.now(),
  };
}

export function writeCheckoutDraft(
  draft: Omit<CheckoutDraft, "updatedAt">,
): void {
  writeJSON(STORAGE_KEYS.checkout, {
    v: STORAGE_KEYS.version,
    draft: { ...draft, updatedAt: Date.now() },
  });
}

export function clearCheckoutDraft(): void {
  if (!isClient()) return;
  try {
    window.sessionStorage.removeItem(STORAGE_KEYS.checkout);
  } catch {
    /* ignore */
  }
}
