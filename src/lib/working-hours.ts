/** أدوات مشتركة لجملة أوقات العمل — تُستخدم في الداشبورد والفوتر. */

export interface WorkingHourLike {
  day: string;
  isOpen: boolean;
  openTime: string;
  closeTime: string;
}

export interface TextPart {
  text: string;
  highlight: boolean;
}

/**
 * تحويل أوقات العمل القديمة (قائمة الأيام) إلى جملة واحدة قابلة للتحرير.
 * يُستخدم كقيمة ابتدائية فقط؛ لو الأدمن حفظ نصاً جديداً (حتى فاضي) لا يُعاد اشتقاقه.
 */
export function workingHoursToSentence(hours?: WorkingHourLike[] | null): string {
  const open = (hours ?? []).filter((h) => h?.isOpen && h.openTime && h.closeTime);
  if (!open.length) return "";

  const first = open[0];
  const distinctTimes = new Set(open.map((h) => `${h.openTime}-${h.closeTime}`));
  const uniqueDays = new Set(open.map((h) => h.day).filter(Boolean));

  const daysPart =
    uniqueDays.size >= 7
      ? "يومياً"
      : distinctTimes.size !== 1
        ? open.map((h) => h.day).filter(Boolean).join("، ")
        : open.length > 1
          ? "طوال الأسبوع"
          : first.day || "يومياً";

  return `مواعيد العمل ${daysPart} من الساعة ${first.openTime} إلى الساعة ${first.closeTime}`;
}

/**
 * تقسيم الجملة إلى أجزاء عادية وأجزاء تحتوي على وقت لإبرازها بلون مميز.
 * يدعم الأرقام اللاتينية والعربية وصيغة 10:00 مع اختياري ص/م أو AM/PM.
 */
export function splitWorkingHoursText(value: string): TextPart[] {
  const text = (value ?? "").trim();
  if (!text) return [];

  const timePattern =
    /(?<![\d٠-٩۰-۹])((?:\d{1,2}|[٠-٩۰-۹]{1,2})(?::(?:\d{2}|[٠-٩۰-۹]{2}))?)(?:\s*(?:ص|م|AM|PM|am|pm))?(?![\d٠-٩۰-۹])/g;

  const parts: TextPart[] = [];
  let lastIndex = 0;

  for (const match of text.matchAll(timePattern)) {
    const index = match.index ?? 0;
    if (index > lastIndex) {
      parts.push({ text: text.slice(lastIndex, index), highlight: false });
    }
    parts.push({ text: match[0], highlight: true });
    lastIndex = index + match[0].length;
  }

  if (lastIndex < text.length) {
    parts.push({ text: text.slice(lastIndex), highlight: false });
  }

  return parts.length ? parts : [{ text, highlight: false }];
}
