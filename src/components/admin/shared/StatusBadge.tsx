import { OrderStatus, ORDER_STATUS_LABELS } from "@/types/admin";

export function StatusBadge({ status }: { status: OrderStatus }) {
  if (status !== "cancelled") return null;

  return (
    <span
      className="inline-flex items-center whitespace-nowrap rounded-full bg-[#FAE4E0] px-2.5 py-1 text-[10.5px] font-bold text-[#C25B4F]"
    >
      {ORDER_STATUS_LABELS.cancelled}
    </span>
  );
}

export function AvailabilityBadge({ available }: { available: boolean }) {
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-1 text-[10.5px] font-bold ${
        available
          ? "bg-[var(--color-primary-soft)] text-[#4F8A57]"
          : "bg-[#FBE4E0] text-[#C25B4F]"
      }`}
    >
      {available ? "متاح" : "غير متاح"}
    </span>
  );
}

export function VisibilityBadge({ visible }: { visible: boolean }) {
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-1 text-[10.5px] font-bold ${
        visible
          ? "bg-[#E8EFF7] text-[#5B7FA3]"
          : "bg-[var(--color-border-subtle)] text-[var(--color-text-muted)]"
      }`}
    >
      {visible ? "ظاهر" : "مخفي"}
    </span>
  );
}

export function ActiveBadge({ active }: { active: boolean }) {
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-1 text-[10.5px] font-bold ${
        active
          ? "bg-[var(--color-primary-soft)] text-[#4F8A57]"
          : "bg-[var(--color-border-subtle)] text-[var(--color-text-muted)]"
      }`}
    >
      {active ? "مفعّل" : "معطّل"}
    </span>
  );
}
