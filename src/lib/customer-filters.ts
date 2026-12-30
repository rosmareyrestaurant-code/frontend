/** مصدر طلبات العميل: طلب بنفسه من الموقع، أو اتصل بالكاشير، أو استخدم الاتنين */
import type { PipelineStage } from "mongoose";

export type CustomerOrderSource = "website" | "phone" | "mixed";
export type CustomerSourceFilter = "all" | CustomerOrderSource;

export const CUSTOMER_SOURCE_OPTIONS: {
  value: CustomerSourceFilter;
  label: string;
}[] = [
  { value: "all", label: "كل المصادر" },
  { value: "website", label: "طلبوا بنفسهم من الموقع" },
  { value: "phone", label: "طلبوا عن طريق الكاشير" },
  { value: "mixed", label: "مختلط (الموقع + الكاشير)" },
];

export const CUSTOMER_SOURCE_LABELS: Record<CustomerOrderSource, string> = {
  website: "من الموقع",
  phone: "طلب كاشير",
  mixed: "موقع + كاشير",
};

/** الطلبات القديمة اللي قبل إضافة orderSource تُحسب «من الموقع» */
export function deriveCustomerSource(
  websiteOrdersCount: number,
  phoneOrdersCount: number,
): CustomerOrderSource {
  if (phoneOrdersCount > 0 && websiteOrdersCount > 0) return "mixed";
  return phoneOrdersCount > 0 ? "phone" : "website";
}

/** إضافة حقل orderSource لكل عميل بعد تجميع طلباته */
export const CUSTOMER_SOURCE_ADD_FIELDS: PipelineStage = {
  $addFields: {
    orderSource: {
      $cond: [
        { $gt: ["$phoneOrdersCount", 0] },
        {
          $cond: [
            { $gt: ["$websiteOrdersCount", 0] },
            "mixed",
            "phone",
          ],
        },
        "website",
      ],
    },
  },
};

/** فلتر مصدر الطلب — يرجع null لو «كل المصادر» أو قيمة غير معروفة */
export function resolveCustomerSourceMatch(
  source: string | null | undefined,
): PipelineStage | null {
  if (source === "website" || source === "phone" || source === "mixed") {
    return { $match: { orderSource: source } };
  }
  return null;
}
