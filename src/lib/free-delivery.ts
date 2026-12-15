/**
 * قاعدة التوصيل المجاني الموحّدة بين العرض في المتصفح والتسعير على السيرفر.
 *
 * التوصيل مجاني في ثلاث حالات فقط يحددها الأدمن:
 * 1) يوم عام لكل العملاء (freeDeliveryDays في إعدادات المتجر).
 * 2) منطقة بلا أيام محددة → مجاني كل الأيام لمن يختارها.
 * 3) منطقة مع أيام محددة → مجاني في هذه الأيام فقط لمن يختارها.
 *
 * أي حالة أخرى معناها «يحدد لاحقاً» أو رسوم التوصيل المعلنة، وليست مجانية.
 */
import { normalizeArabic } from "./arabic";
import { getCairoDayKey } from "./cairo-date";
import type { DeliveryDayKey, DeliveryZone } from "../types/delivery";

export interface FreeDeliveryCustomer {
  areaId?: string;
  areaName?: string;
}

export interface FreeDeliveryInput {
  zones: readonly DeliveryZone[];
  customer?: FreeDeliveryCustomer | null;
  globalDays?: readonly DeliveryDayKey[] | null;
  now?: Date;
}

export type FreeDeliveryReason =
  | "global-day"
  | "zone-all-days"
  | "zone-day"
  | null;

export interface FreeDeliveryResult {
  isFree: boolean;
  reason: FreeDeliveryReason;
  /** اليوم الحالي بتوقيت القاهرة — يستخدمه العرض عند وجود سبب مجاني */
  day: DeliveryDayKey;
  zone: DeliveryZone | null;
}

function findCustomerZone(
  zones: readonly DeliveryZone[],
  customer?: FreeDeliveryCustomer | null,
): DeliveryZone | null {
  if (!customer) return null;

  if (customer.areaId) {
    return (
      zones.find((z) => z.isActive && z.id === customer.areaId) ?? null
    );
  }

  if (customer.areaName) {
    const wanted = normalizeArabic(customer.areaName);
    return (
      zones.find(
        (z) => z.isActive && normalizeArabic(z.name) === wanted,
      ) ?? null
    );
  }

  return null;
}

export function resolveFreeDelivery({
  zones,
  customer,
  globalDays,
  now = new Date(),
}: FreeDeliveryInput): FreeDeliveryResult {
  const day = getCairoDayKey(now);

  if (globalDays?.includes(day)) {
    return { isFree: true, reason: "global-day", day, zone: null };
  }

  const zone = findCustomerZone(zones, customer);
  if (!zone) return { isFree: false, reason: null, day, zone: null };

  if (zone.days.length === 0) {
    return { isFree: true, reason: "zone-all-days", day, zone };
  }

  if (zone.days.includes(day)) {
    return { isFree: true, reason: "zone-day", day, zone };
  }

  return { isFree: false, reason: null, day, zone };
}

export function isFreeDelivery(input: FreeDeliveryInput): boolean {
  return resolveFreeDelivery(input).isFree;
}

/** نص موحّد لقيمة التوصيل في السلة والدفع ومراجعة الطلب */
export function deliveryFeeLabel(isFree: boolean, fee: number): string {
  if (isFree) return "توصيل مجاني";
  if (fee > 0) return `${fee} ج.م`;
  return "يحدد لاحقاً";
}
