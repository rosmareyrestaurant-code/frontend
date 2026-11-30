import { splitWorkingHoursText } from "@/lib/working-hours";

/** عرض جملة أوقات العمل مع تلوين أرقام الساعات في الداشبورد والفوتر. */
export default function WorkingHoursText({
  text,
  className = "",
}: {
  text: string;
  className?: string;
}) {
  const parts = splitWorkingHoursText(text);
  if (!parts.length) return null;

  return (
    <span className={className}>
      {parts.map((part, i) =>
        part.highlight ? (
          <span
            key={i}
            dir="ltr"
            className="mx-0.5 inline-block rounded-md bg-[var(--color-primary-soft)] px-1.5 py-0.5 font-black text-[var(--color-primary)]"
          >
            {part.text}
          </span>
        ) : (
          <span key={i}>{part.text}</span>
        ),
      )}
    </span>
  );
}
