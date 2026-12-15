/**
 * حدود الأيام بتوقيت القاهرة (Africa/Cairo).
 *
 * الهدف: أي فلتر تاريخ في لوحة التحكم (اليوم/أمس/آخر 7 أيام/تاريخ محدد...)
 * يتحسب بنفس توقيت مصر مهما كان توقيت المتصفح أو السيرفر.
 * بترجع تواريخ UTC جاهزة للاستعلام في MongoDB:
 *   $gte from && $lt toExclusive
 */

import type { DeliveryDayKey } from "../types/delivery";

const CAIRO_TIME_ZONE = "Africa/Cairo";

const cairoPartsFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: CAIRO_TIME_ZONE,
  hourCycle: "h23",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
});

const cairoWeekdayFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: CAIRO_TIME_ZONE,
  weekday: "short",
});

const WEEKDAY_TO_DELIVERY_DAY: Record<string, DeliveryDayKey> = {
  Sat: "saturday",
  Sun: "sunday",
  Mon: "monday",
  Tue: "tuesday",
  Wed: "wednesday",
  Thu: "thursday",
  Fri: "friday",
};

/** يوم العميل الحالي بتوقيت القاهرة — لا يعتمد على توقيت المتصفح أو السيرفر */
export function getCairoDayKey(now: Date = new Date()): DeliveryDayKey {
  const weekday = cairoWeekdayFormatter
    .formatToParts(now)
    .find((part) => part.type === "weekday")?.value;
  return (weekday && WEEKDAY_TO_DELIVERY_DAY[weekday]) || "saturday";
}

const DATE_KEY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const DATETIME_LOCAL_RE = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/;

export type OrderDatePreset =
  | "all"
  | "today"
  | "yesterday"
  | "last7"
  | "last30"
  | "day"
  | "custom";

export interface CairoDateRange {
  /** بداية اليوم (UTC) — تُستخدم مع $gte */
  from?: Date;
  /** بداية اليوم التالي (UTC) — تُستخدم مع $lt */
  toExclusive?: Date;
}

function readPart(parts: Intl.DateTimeFormatPart[], type: string): number {
  return Number(parts.find((part) => part.type === type)?.value ?? "0");
}

/** فرق التوقيت (بالمللي ثانية) بين القاهرة و UTC في لحظة معينة */
function cairoOffsetMs(date: Date): number {
  const parts = cairoPartsFormatter.formatToParts(date);
  const asUtc = Date.UTC(
    readPart(parts, "year"),
    readPart(parts, "month") - 1,
    readPart(parts, "day"),
    readPart(parts, "hour"),
    readPart(parts, "minute"),
    readPart(parts, "second"),
  );
  // نتجاهل أجزاء الثانية لأن المنسّق بيرجّع ثواني كاملة
  return asUtc - Math.floor(date.getTime() / 1000) * 1000;
}

/** يحوّل تاريخ/وقت محلي في القاهرة إلى اللحظة المقابلة UTC */
function cairoLocalToUtc(
  year: number,
  month: number,
  day: number,
  hour = 0,
  minute = 0,
  second = 0,
): Date {
  const target = Date.UTC(year, month - 1, day, hour, minute, second);
  let utc = target;
  // تكرار بسيط لضبط الحالة حول تغيير التوقيت الصيفي
  for (let i = 0; i < 3; i += 1) {
    utc = target - cairoOffsetMs(new Date(utc));
  }
  return new Date(utc);
}

/** يحوّل مفتاح تاريخ YYYY-MM-DD إلى أجزائه (ويرفض التواريخ غير الصحيحة) */
export function parseCairoDateKey(
  value: string | null | undefined,
): { year: number; month: number; day: number } | null {
  if (!value) return null;
  const match = DATE_KEY_RE.exec(value.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const check = new Date(Date.UTC(year, month - 1, day));
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null;
  }
  return { year, month, day };
}

function toDateKey(year: number, month: number, day: number): string {
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/**
 * يحدد مفتاح تاريخ الشيفت الحالي بتوقيت القاهرة.
 * لو الساعة الحالية بين 00:00 و SHIFT_END_HOUR (03:00)،
 * الشيفت الجاري بدأ أمس الساعة SHIFT_START_HOUR —
 * فنرجع مفتاح أمس حتى يشمل الأوردرات اللي جاءت بعد منتصف الليل.
 */
function currentShiftDateKey(now: Date = new Date()): string {
  const parts = cairoPartsFormatter.formatToParts(now);
  const hour = readPart(parts, "hour");
  const todayKey = toDateKey(
    readPart(parts, "year"),
    readPart(parts, "month"),
    readPart(parts, "day"),
  );
  // لو الساعة بين 00:00 والـ SHIFT_END_HOUR، الشيفت الجاري بدأ أمس
  if (hour < SHIFT_END_HOUR) {
    return addDaysToDateKey(todayKey, -1);
  }
  return todayKey;
}

/** تاريخ اليوم الحالي في القاهرة بصيغة YYYY-MM-DD */
export function cairoTodayKey(now: Date = new Date()): string {
  const parts = cairoPartsFormatter.formatToParts(now);
  return toDateKey(
    readPart(parts, "year"),
    readPart(parts, "month"),
    readPart(parts, "day"),
  );
}

/** يضيف/يطرح أيام على مفتاح تاريخ بدون التأثر بتوقيت الجهاز */
export function addDaysToDateKey(dateKey: string, days: number): string {
  const parsed = parseCairoDateKey(dateKey);
  if (!parsed) return dateKey;
  const shifted = new Date(
    Date.UTC(parsed.year, parsed.month - 1, parsed.day + days),
  );
  return toDateKey(
    shifted.getUTCFullYear(),
    shifted.getUTCMonth() + 1,
    shifted.getUTCDate(),
  );
}

/** بداية يوم القاهرة (00:00) كلحظة UTC */
export function cairoDayStartUtc(dateKey: string): Date | undefined {
  const parsed = parseCairoDateKey(dateKey);
  if (!parsed) return undefined;
  return cairoLocalToUtc(parsed.year, parsed.month, parsed.day);
}

/** بداية اليوم التالي (00:00) كلحظة UTC — حد أعلى غير شامل */
export function cairoDayEndExclusiveUtc(dateKey: string): Date | undefined {
  return cairoDayStartUtc(addDaysToDateKey(dateKey, 1));
}

/**
 * "اليوم" في سياق المطعم = من 10:00 صباحاً حتى 03:00 صباحاً اليوم التالي.
 * هذا يغطي نوبة العمل الكاملة بدون قطع منتصف الليل.
 */
const SHIFT_START_HOUR = 10; // 10:00 صباحاً
const SHIFT_END_HOUR   =  4; // 04:00 صباحاً اليوم التالي

/**
 * نافذة إغلاق استقبال الطلبات (بتوقيت القاهرة).
 * المطعم مغلق من 03:00 ص حتى 11:00 ص — العملاء يقدروا يتصفحوا بس ما يطلبوش.
 */
export const ORDERING_CLOSED_FROM_HOUR = 3;
export const ORDERING_CLOSED_UNTIL_HOUR = 11;
export const ORDERING_CLOSED_MESSAGE =
  "المطعم مغلق حالياً. نستقبل الطلبات من الساعة 11:00 صباحاً حتى 3:00 صباحاً.";

export function isOrderingClosedNow(now: Date = new Date()): boolean {
  const parts = cairoPartsFormatter.formatToParts(now);
  const hour = readPart(parts, "hour");
  return hour >= ORDERING_CLOSED_FROM_HOUR && hour < ORDERING_CLOSED_UNTIL_HOUR;
}

function shiftCairoDay(dateKey: string): CairoDateRange {
  const parsed = parseCairoDateKey(dateKey);
  if (!parsed) return {};
  // بداية الشيفت: 10:00 صباحاً بتوقيت القاهرة
  const from = cairoLocalToUtc(parsed.year, parsed.month, parsed.day, SHIFT_START_HOUR, 0, 0);
  // نهاية الشيفت: 03:00 صباحاً اليوم التالي
  const nextDay = parseCairoDateKey(addDaysToDateKey(dateKey, 1));
  if (!nextDay) return { from };
  const toExclusive = cairoLocalToUtc(nextDay.year, nextDay.month, nextDay.day, SHIFT_END_HOUR, 0, 0);
  return { from, toExclusive };
}

function singleCairoDay(dateKey: string): CairoDateRange {
  const from = cairoDayStartUtc(dateKey);
  const toExclusive = cairoDayEndExclusiveUtc(dateKey);
  if (!from || !toExclusive) return {};
  return { from, toExclusive };
}

/** يحوّل قيمة datetime-local (YYYY-MM-DDTHH:mm) إلى UTC بتوقيت القاهرة */
function parseDatetimeLocal(value: string | null | undefined): Date | undefined {
  if (!value) return undefined;
  const m = DATETIME_LOCAL_RE.exec(value.trim());
  if (!m) {
    // fallback: لو كان تاريخاً فقط YYYY-MM-DD نعامله كبداية اليوم
    const parsed = parseCairoDateKey(value);
    if (parsed) return cairoLocalToUtc(parsed.year, parsed.month, parsed.day, 0, 0, 0);
    return undefined;
  }
  return cairoLocalToUtc(
    Number(m[1]), Number(m[2]), Number(m[3]),
    Number(m[4]), Number(m[5]), 0,
  );
}

function rangeFromBoundaries(
  dateFrom?: string | null,
  dateTo?: string | null,
): CairoDateRange {
  const range: CairoDateRange = {};
  if (dateFrom) {
    const from = parseDatetimeLocal(dateFrom);
    if (from) range.from = from;
  }
  if (dateTo) {
    // "إلى" شاملة — نضيف دقيقة واحدة حتى تشمل اللحظة المختارة
    const to = parseDatetimeLocal(dateTo);
    if (to) range.toExclusive = new Date(to.getTime() + 60_000);
  }
  return range;
}

/**
 * يحوّل بارامترات الفلتر القادمة من الواجهة إلى حدود UTC.
 * - today / yesterday / last7 / last30 تتحسب من تاريخ القاهرة الحالي على السيرفر.
 * - day يستخدم ?date=YYYY-MM-DD
 * - custom يستخدم ?dateFrom=&dateTo=
 * - لو مفيش preset بنرجع للسلوك القديم (dateFrom/dateTo) لكن بحدود القاهرة.
 */
export function resolveOrderDateRange(params: {
  preset?: string | null;
  date?: string | null;
  dateFrom?: string | null;
  dateTo?: string | null;
}): CairoDateRange {
  const rawPreset = (params.preset ?? "").trim().toLowerCase();
  const preset = (rawPreset || "all") as OrderDatePreset;
  const today = cairoTodayKey();
  const shiftDay = currentShiftDateKey();

  switch (preset) {
    case "today":
      return shiftCairoDay(shiftDay);
    case "yesterday":
      return shiftCairoDay(addDaysToDateKey(shiftDay, -1));
    case "last7":
      return {
        from: cairoDayStartUtc(addDaysToDateKey(today, -6)),
        toExclusive: cairoDayEndExclusiveUtc(today),
      };
    case "last30":
      return {
        from: cairoDayStartUtc(addDaysToDateKey(today, -29)),
        toExclusive: cairoDayEndExclusiveUtc(today),
      };
    case "day":
      return params.date ? singleCairoDay(params.date) : {};
    case "custom":
      return rangeFromBoundaries(params.dateFrom, params.dateTo);
    case "all":
    default:
      // دعم العملاء القدامى اللي بيبعتوا dateFrom/dateTo فقط
      return rangeFromBoundaries(params.dateFrom, params.dateTo);
  }
}

/** يبني شرط createdAt لاستعلام MongoDB من نطاق القاهرة */
export function buildCairoCreatedAtFilter(
  range: CairoDateRange,
): { $gte?: Date; $lt?: Date } | undefined {
  if (!range.from && !range.toExclusive) return undefined;
  const filter: { $gte?: Date; $lt?: Date } = {};
  if (range.from) filter.$gte = range.from;
  if (range.toExclusive) filter.$lt = range.toExclusive;
  return filter;
}
