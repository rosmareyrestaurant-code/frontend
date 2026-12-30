/** ترتيب صفحة العملاء — مشترك بين الجدول والتصدير */
export const CUSTOMER_SORT_OPTIONS = [
  { value: "last-desc", label: "آخر طلب (الأحدث)" },
  { value: "orders-desc", label: "عدد الطلبات (الأكثر)" },
  { value: "orders-asc", label: "عدد الطلبات (الأقل)" },
  { value: "spent-desc", label: "المنفق (الأعلى)" },
  { value: "spent-asc", label: "المنفق (الأقل)" },
  { value: "first-asc", label: "أول طلب (الأقدم)" },
  { value: "first-desc", label: "أول طلب (الأحدث)" },
  { value: "last-asc", label: "آخر طلب (الأقدم)" },
] as const;

export type CustomerSort = (typeof CUSTOMER_SORT_OPTIONS)[number]["value"];

/** مفتاح الترتيب واتجاهه لكل خيار — يُستخدم في الـ API ومعاينة MOCK */
export const CUSTOMER_SORT_KEYS: Record<
  CustomerSort,
  { key: "ordersCount" | "totalSpent" | "firstOrderAt" | "lastOrderAt"; dir: 1 | -1 }
> = {
  "last-desc": { key: "lastOrderAt", dir: -1 },
  "orders-desc": { key: "ordersCount", dir: -1 },
  "orders-asc": { key: "ordersCount", dir: 1 },
  "spent-desc": { key: "totalSpent", dir: -1 },
  "spent-asc": { key: "totalSpent", dir: 1 },
  "first-asc": { key: "firstOrderAt", dir: 1 },
  "first-desc": { key: "firstOrderAt", dir: -1 },
  "last-asc": { key: "lastOrderAt", dir: 1 },
};

/** استعلام $sort لـ MongoDB مع ترتيب ثانوي ثابت عند التعادل */
export function resolveCustomerSort(value: string | null | undefined) {
  const sort = (value ?? "last-desc") as CustomerSort;
  const primary = CUSTOMER_SORT_KEYS[sort] ?? CUSTOMER_SORT_KEYS["last-desc"];
  return {
    [primary.key]: primary.dir,
    ...(primary.key === "lastOrderAt" ? {} : { lastOrderAt: -1 as const }),
  };
}
