"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import { Search, Star, Sparkles, ArrowUp, ArrowDown, Save } from "lucide-react";
import { EmptyState } from "@/components/admin/shared/EmptyState";
import { useToast } from "@/components/admin/shared/Toast";
import type { AdminProduct } from "@/types/admin";

export default function PopularProductsPage() {
  const { showToast } = useToast();
  const router = useRouter();
  const [products, setProducts] = useState<AdminProduct[]>([]);
  const [categories, setCategories] = useState<{ slug: string; nameAr: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [tab, setTab] = useState<"popular" | "all">("popular");
  const [savingRankId, setSavingRankId] = useState<string | null>(null);

  const fetchProducts = useCallback(async () => {
    setLoading(true);
    try {
      const all: AdminProduct[] = [];
      let pageNo = 1;
      let pages = 1;
      do {
        const res = await fetch(`/api/admin/products?page=${pageNo}&limit=100`);
        const d = await res.json();
        if (!d.success) break;
        all.push(...d.data.products);
        pages = d.data.pagination.pages;
        pageNo++;
      } while (pageNo <= pages);
      setProducts(all);
    } catch {
      showToast("خطأ في تحميل المنتجات", "error");
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    queueMicrotask(() => {
      void fetchProducts();
    });
    fetch("/api/admin/categories")
      .then((r) => r.json())
      .then((d) => {
        if (d.success) setCategories(d.data);
      })
      .catch(() => {});
  }, [fetchProducts]);

  const catName = (slug: string) =>
    categories.find((c) => c.slug === slug)?.nameAr ?? slug;

  const popular = useMemo(
    () =>
      products
        .filter((p) => p.isFeatured)
        .sort((a, b) => {
          const ar = a.popularRank && a.popularRank > 0 ? a.popularRank : 9999;
          const br = b.popularRank && b.popularRank > 0 ? b.popularRank : 9999;
          if (ar !== br) return ar - br;
          return a.name.localeCompare(b.name, "ar");
        }),
    [products],
  );

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    const base = tab === "popular" ? popular : products;
    return base.filter(
      (p) => !q || p.name.toLowerCase().includes(q) || (p.nameEn ?? "").toLowerCase().includes(q),
    );
  }, [products, popular, search, tab]);

  const patchProduct = async (id: string, patch: Partial<AdminProduct>, successMsg: string) => {
    const res = await fetch(`/api/admin/products/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    });
    const d = await res.json();
    if (!d.success) throw new Error(d.error?.message ?? "فشل التحديث");
    setProducts((prev) => prev.map((p) => (p.id === id ? { ...p, ...patch } : p)));
    showToast(successMsg, "success");
  };

  const toggleFeatured = async (id: string, turnOn: boolean) => {
    try {
      const nextRank = turnOn
        ? Math.max(0, ...products.filter((p) => p.isFeatured).map((p) => p.popularRank ?? 0)) + 1
        : 0;
      await patchProduct(
        id,
        { isFeatured: turnOn, popularRank: nextRank },
        turnOn ? "تمت إضافة المنتج إلى «الأكثر طلباً»" : "تمت إزالة المنتج من «الأكثر طلباً»",
      );
    } catch (e) {
      showToast(e instanceof Error ? e.message : "خطأ في الاتصال", "error");
    }
  };

  const updateRank = async (id: string, rank: number) => {
    setSavingRankId(id);
    try {
      await patchProduct(id, { popularRank: rank }, "تم تحديث ترتيب المنتج");
    } catch (e) {
      showToast(e instanceof Error ? e.message : "خطأ في الاتصال", "error");
    } finally {
      setSavingRankId(null);
    }
  };

  const moveRank = async (id: string, direction: -1 | 1) => {
    const idx = popular.findIndex((p) => p.id === id);
    const swapIdx = idx + direction;
    if (idx < 0 || swapIdx < 0 || swapIdx >= popular.length) return;
    const a = popular[idx];
    const b = popular[swapIdx];
    const aRank = a.popularRank && a.popularRank > 0 ? a.popularRank : idx + 1;
    const bRank = b.popularRank && b.popularRank > 0 ? b.popularRank : swapIdx + 1;
    setSavingRankId(id);
    try {
      await Promise.all([
        fetch(`/api/admin/products/${a.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ popularRank: bRank }),
        }),
        fetch(`/api/admin/products/${b.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ popularRank: aRank }),
        }),
      ]);
      setProducts((prev) =>
        prev.map((p) => {
          if (p.id === a.id) return { ...p, popularRank: bRank };
          if (p.id === b.id) return { ...p, popularRank: aRank };
          return p;
        }),
      );
      showToast("تم تحديث الترتيب", "success");
    } catch {
      showToast("خطأ في الاتصال", "error");
    } finally {
      setSavingRankId(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex items-start gap-3 rounded-2xl border border-[var(--color-primary)]/20 bg-[var(--color-primary)]/[0.06] px-4 py-3.5">
        <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-[var(--color-primary)]" />
        <p className="text-xs leading-relaxed text-[var(--color-text-muted)]">
          اختار المنتجات اللي تظهر في سكشن «الأكثر طلباً» في الصفحة الرئيسية، وحدد ترتيبها بالرقم أو بأسهم التحريك. الرقم الأصغر يظهر أولاً.
        </p>
      </div>

      <div className="overflow-hidden rounded-2xl border border-[var(--color-border)] bg-[var(--color-page-background)]">
        <div className="flex flex-col gap-3 border-b border-[var(--color-border)] px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-sm font-bold text-white">المنتجات الأكثر طلباً</h2>
            <p className="mt-1 text-[11px] text-[var(--color-text-muted)]">تحكم في المنتجات وترتيب ظهورها في الصفحة الرئيسية</p>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <div className="flex rounded-xl border border-[var(--color-border)] bg-[var(--color-page-background)] p-1">
              {([
                ["popular", `الأكثر طلباً (${popular.length})`],
                ["all", `كل المنتجات (${products.length})`],
              ] as const).map(([key, label]) => (
                <button
                  key={key}
                  onClick={() => setTab(key)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-bold transition-colors ${
                    tab === key ? "bg-[var(--color-primary)] text-white" : "text-[var(--color-text-muted)] hover:text-white"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="relative">
              <Search className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--color-text-muted)]" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="ابحث عن منتج..."
                className="w-full rounded-xl border border-[var(--color-border)] bg-[var(--color-page-background)] py-2.5 pr-9 pl-4 text-sm text-white placeholder-[var(--color-text-muted)] focus:border-[var(--color-primary)] focus:outline-none sm:w-56"
              />
            </div>
          </div>
        </div>

        {loading ? (
          <div className="py-12 text-center text-[13px] text-[var(--color-text-muted)] animate-pulse">جاري التحميل...</div>
        ) : rows.length === 0 ? (
          <EmptyState
            icon={Star}
            title={tab === "popular" ? "لا توجد منتجات في القائمة" : "لا توجد منتجات مطابقة"}
            description={tab === "popular" ? "أضف منتجاً من تبويب «كل المنتجات»." : "جرّب كلمة بحث أخرى."}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[860px] text-right text-sm">
              <thead>
                <tr className="border-b border-[var(--color-text-primary)] text-[11px] text-[var(--color-text-muted)]">
                  <th className="px-5 py-3 font-bold">المنتج</th>
                  <th className="px-4 py-3 font-bold">التصنيف</th>
                  <th className="px-4 py-3 font-bold">الترتيب</th>
                  <th className="px-4 py-3 font-bold">الحالة</th>
                  <th className="px-5 py-3 font-bold">الإجراء</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--color-text-primary)]">
                {rows.map((p) => {
                  const rank = p.popularRank && p.popularRank > 0 ? p.popularRank : "";
                  return (
                    <tr key={p.id} className={`transition-colors hover:bg-[var(--color-page-background)] ${p.isFeatured ? "bg-[var(--color-primary)]/[0.025]" : ""}`}>
                      <td className="px-5 py-3">
                        <div className="flex items-center gap-3">
                          <div className="relative h-11 w-11 shrink-0 overflow-hidden rounded-lg border border-[var(--color-border)] bg-[var(--color-page-background)]">
                            <Image
                              src={p.image || "/images/logo-rosemary-green.png"}
                              alt={p.name}
                              fill
                              sizes="44px"
                              className="object-cover"
                              unoptimized={p.image.startsWith("data:") || !p.image}
                            />
                          </div>
                          <div className="min-w-0">
                            <button
                              type="button"
                              onClick={() => router.push(`/dashboard/products?edit=${p.id}`)}
                              className="truncate font-bold text-white hover:text-[var(--color-primary)]"
                            >
                              {p.name}
                            </button>
                            <p className="text-[11px] text-[var(--color-text-muted)]">{p.price} ج.م</p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-xs text-[var(--color-text-muted)]">{catName(p.category)}</td>
                      <td className="px-4 py-3">
                        {p.isFeatured ? (
                          <div className="flex items-center gap-2">
                            <input
                              type="number"
                              min={1}
                              value={rank}
                              onChange={(e) => {
                                const val = Math.max(0, parseInt(e.target.value, 10) || 0);
                                setProducts((prev) => prev.map((x) => (x.id === p.id ? { ...x, popularRank: val } : x)));
                              }}
                              className="w-20 rounded-lg border border-[var(--color-border)] bg-[var(--color-page-background)] px-2 py-1.5 text-center text-xs text-white focus:border-[var(--color-primary)] focus:outline-none"
                            />
                            <button
                              type="button"
                              disabled={savingRankId === p.id}
                              onClick={() => updateRank(p.id, p.popularRank && p.popularRank > 0 ? p.popularRank : 1)}
                              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--color-border)] text-[var(--color-text-muted)] hover:border-[var(--color-primary)] hover:text-[var(--color-primary)] disabled:opacity-50"
                              aria-label="حفظ الترتيب"
                              title="حفظ الترتيب"
                            >
                              <Save className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={savingRankId === p.id}
                              onClick={() => moveRank(p.id, -1)}
                              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--color-border)] text-[var(--color-text-muted)] hover:text-white disabled:opacity-50"
                              aria-label="تحريك لأعلى"
                            >
                              <ArrowUp className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={savingRankId === p.id}
                              onClick={() => moveRank(p.id, 1)}
                              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--color-border)] text-[var(--color-text-muted)] hover:text-white disabled:opacity-50"
                              aria-label="تحريك لأسفل"
                            >
                              <ArrowDown className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        ) : (
                          <span className="text-[11px] text-[var(--color-text-muted)]">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        {p.isFeatured ? (
                          <span className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--color-primary)]/30 bg-[var(--color-primary)]/15 px-3 py-1.5 text-[11px] font-bold text-[var(--color-primary)]">
                            <Star className="h-3.5 w-3.5 fill-current" /> ظاهر في الرئيسية
                          </span>
                        ) : (
                          <span className="text-[11px] text-[var(--color-text-muted)]">غير مميز</span>
                        )}
                      </td>
                      <td className="px-5 py-3">
                        {p.isFeatured ? (
                          <button
                            onClick={() => toggleFeatured(p.id, false)}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--color-primary)]/30 bg-[var(--color-primary)]/15 px-3 py-1.5 text-[11px] font-bold text-[var(--color-primary)] transition-colors hover:bg-[var(--color-primary)]/25"
                          >
                            <Star className="h-3.5 w-3.5 fill-current" /> إزالة
                          </button>
                        ) : (
                          <button
                            onClick={() => toggleFeatured(p.id, true)}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--color-text-primary)] bg-[var(--color-page-background)] px-3 py-1.5 text-[11px] font-bold text-[var(--color-text-muted)] transition-colors hover:border-[var(--color-primary)]/40 hover:text-[var(--color-primary)]"
                          >
                            <Star className="h-3.5 w-3.5" /> إضافة للأكثر طلباً
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
