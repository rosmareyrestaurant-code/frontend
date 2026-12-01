"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard, MoreHorizontal, Package, ShoppingBag, Users,
} from "lucide-react";

/** شريط سفلي للوحة التحكم على الموبايل فقط — يفتح القائمة الكاملة عبر زر «المزيد». */
const ITEMS = [
  { label: "الرئيسية", href: "/dashboard", icon: LayoutDashboard },
  { label: "الطلبات", href: "/dashboard/orders", icon: ShoppingBag },
  { label: "المنتجات", href: "/dashboard/products", icon: Package },
  { label: "العملاء", href: "/dashboard/customers", icon: Users },
] as const;

interface AdminMobileNavProps {
  onMore: () => void;
}

export function AdminMobileNav({ onMore }: AdminMobileNavProps) {
  const pathname = usePathname();
  const isMoreActive = !ITEMS.some((item) => (
    item.href === "/dashboard" ? pathname === item.href : pathname.startsWith(item.href)
  ));

  return (
    <nav
      dir="rtl"
      className="fixed bottom-0 inset-x-0 z-20 lg:hidden"
      aria-label="قائمة لوحة التحكم السفلية"
    >
      <div className="rounded-t-[22px] border-t border-[var(--color-border)] bg-[var(--color-page-background)]/95 px-1 pt-2 shadow-[0_-8px_30px_rgba(0,0,0,0.45)] backdrop-blur-md pb-[calc(0.5rem+env(safe-area-inset-bottom))]">
        <div className="flex h-16 items-end justify-around gap-0.5">
          {ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = item.href === "/dashboard"
              ? pathname === item.href
              : pathname.startsWith(item.href);

            return (
              <Link
                key={item.href}
                href={item.href}
                className="group flex w-full flex-col items-center gap-1"
                aria-current={isActive ? "page" : undefined}
              >
                <span className={`flex h-9 w-9 items-center justify-center rounded-[14px] border transition-all duration-200 active:scale-95 ${
                  isActive
                    ? "border-[var(--color-primary)] bg-[var(--color-primary)] shadow-[0_6px_16px_-6px_var(--color-primary)]"
                    : "border-[var(--color-border)] bg-[var(--color-surface)]/70"
                }`}>
                  <Icon
                    className={`h-[18px] w-[18px] transition-colors ${
                      isActive ? "text-[var(--color-on-primary)]" : "text-[var(--color-text-muted)]"
                    }`}
                    strokeWidth={isActive ? 2.2 : 1.8}
                  />
                </span>
                <span className={`text-[10px] font-bold leading-none ${
                  isActive ? "text-[var(--color-primary)]" : "text-[var(--color-text-muted)]"
                }`}>
                  {item.label}
                </span>
              </Link>
            );
          })}

          <button
            type="button"
            onClick={onMore}
            className="group flex w-full flex-col items-center gap-1"
            aria-label="فتح كل الأقسام"
          >
            <span className={`flex h-9 w-9 items-center justify-center rounded-[14px] border transition-all duration-200 active:scale-95 ${
              isMoreActive
                ? "border-[var(--color-primary)] bg-[var(--color-primary)] shadow-[0_6px_16px_-6px_var(--color-primary)]"
                : "border-[var(--color-border)] bg-[var(--color-surface)]/70"
            }`}>
              <MoreHorizontal
                className={`h-[18px] w-[18px] transition-colors ${
                  isMoreActive ? "text-[var(--color-on-primary)]" : "text-[var(--color-text-muted)]"
                }`}
                strokeWidth={2}
              />
            </span>
            <span className={`text-[10px] font-bold leading-none ${
              isMoreActive ? "text-[var(--color-primary)]" : "text-[var(--color-text-muted)]"
            }`}>
              المزيد
            </span>
          </button>
        </div>
      </div>
    </nav>
  );
}
