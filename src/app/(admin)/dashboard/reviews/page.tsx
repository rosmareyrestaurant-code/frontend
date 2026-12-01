"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { Check, Loader2, MessageSquareText, Search, Star, X } from "lucide-react";
import { Modal } from "@/components/admin/shared/Modal";
import { EmptyState } from "@/components/admin/shared/EmptyState";
import { Pagination } from "@/components/admin/shared/Pagination";
import { useToast } from "@/components/admin/shared/Toast";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import type { AdminReview, ReviewStatus } from "@/types/admin";

const PER_PAGE = 10;

type TabId = "all" | ReviewStatus;

const TABS: { id: TabId; label: string }[] = [
  { id: "all", label: "الكل" },
  { id: "pending", label: "قيد المراجعة" },
  { id: "approved", label: "معتمدة" },
  { id: "rejected", label: "مرفوضة" },
];

const STATUS_LABELS: Record<ReviewStatus, string> = {
  pending: "قيد المراجعة",
  approved: "معتمدة",
  rejected: "مرفوضة",
};

const STATUS_CLASSES: Record<ReviewStatus, string> = {
  pending: "bg-[#FEF3D9] text-[#B98A2C]",
  approved: "bg-[var(--color-primary-soft)] text-[#4F8A57]",
  rejected: "bg-[#FAE4E0] text-[#C25B4F]",
};

function formatDate(iso?: string) {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString("ar-EG", { year: "numeric", month: "short", day: "2-digit" });
}

export default function ReviewsAdminPage() {
  const { showToast } = useToast();
  const [reviews, setReviews] = useState<AdminReview[]>([]);
  const [counts, setCounts] = useState({ pending: 0, approved: 0, rejected: 0 });
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [tab, setTab] = useState<TabId>("all");
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebouncedValue(search);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [detail, setDetail] = useState<AdminReview | null>(null);
  const loadedOnce = useRef(false);

  const fetchReviews = useCallback(async () => {
    if (loadedOnce.current) setRefreshing(true);
    else setLoading(true);

    try {
      const params = new URLSearchParams({ page: String(page), limit: String(PER_PAGE) });
      if (tab !== "all") params.set("status", tab);
      if (debouncedSearch) params.set("q", debouncedSearch);

      const res = await fetch(`/api/admin/reviews?${params}`);
      const data = await res.json();
      if (data?.success) {
        setReviews(data.data.reviews ?? []);
        setTotal(data.data.pagination?.total ?? 0);
        setCounts(data.data.counts ?? { pending: 0, approved: 0, rejected: 0 });
      } else {
        showToast(data?.error?.message ?? "تعذّر تحميل التقييمات", "error");
      }
    } catch {
      showToast("تعذّر تحميل التقييمات", "error");
    } finally {
      loadedOnce.current = true;
      setLoading(false);
      setRefreshing(false);
    }
  }, [page, tab, debouncedSearch, showToast]);

  useEffect(() => {
    queueMicrotask(() => { void fetchReviews(); });
  }, [fetchReviews]);

  const moderate = async (review: AdminReview, status: "approved" | "rejected") => {
    setBusyId(review.id);
    try {
      const res = await fetch(`/api/admin/reviews/${review.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      const data = await res.json();
      if (data?.success) {
        showToast(status === "approved" ? "تمت الموافقة — التقييم ظاهر الآن في الموقع" : "تم رفض التقييم ولن يظهر في الموقع", "success");
        setDetail(null);
        void fetchReviews();
      } else {
        showToast(data?.error?.message ?? "تعذّر تحديث التقييم", "error");
      }
    } catch {
      showToast("تعذّر تحديث التقييم", "error");
    } finally {
      setBusyId(null);
    }
  };

  const totalPages = Math.ceil(total / PER_PAGE);

  return (
    <div className="space-y-4 sm:space-y-5" dir="rtl">
      {/* البحث */}
      <div className="relative max-w-sm">
        <Search className="pointer-events-none absolute right-4 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--color-text-muted)]" />
        <input
          type="text"
          value={search}
          onChange={(event) => { setSearch(event.target.value); setPage(1); }}
          placeholder="ابحث بالاسم أو الهاتف أو رقم الطلب..."
          className="w-full rounded-full border border-[var(--color-control-border)] bg-[var(--color-surface)] py-2.5 pe-4 ps-10 text-[13px] text-[var(--color-text-primary)] placeholder:text-[var(--color-text-muted)] focus:border-[var(--color-primary-border)] focus:outline-none focus:ring-2 focus:ring-[var(--color-primary-border)]/20"
        />
      </div>

      {/* التبويبات */}
      <div className="flex flex-wrap gap-2">
        {TABS.map((item) => {
          const count = item.id === "all"
            ? counts.pending + counts.approved + counts.rejected
            : counts[item.id];
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => { setTab(item.id); setPage(1); }}
              className={`inline-flex items-center gap-2 rounded-full border px-4 py-2 text-[12px] font-bold transition-colors ${
                active
                  ? "border-[var(--color-primary-border)] bg-[var(--color-primary-soft)] text-[var(--color-primary)]"
                  : "border-[var(--color-border)] bg-[var(--color-surface)] text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)]"
              }`}
            >
              {item.label}
              <span className="rounded-full bg-[var(--color-surface-secondary)] px-2 py-0.5 text-[10px] font-black">{count}</span>
            </button>
          );
        })}
        {refreshing && <Loader2 className="h-4 w-4 animate-spin self-center text-[var(--color-text-muted)]" />}
      </div>

      {/* الجدول */}
      <div className="overflow-hidden rounded-[18px] border border-[var(--color-border)] bg-[var(--color-surface)]">
        <div className="flex items-center justify-between gap-3 px-5 pb-3 pt-4">
          <h2 className="flex items-center gap-2 text-[15px] font-black text-[var(--color-text-primary)]">
            <MessageSquareText className="h-4 w-4 text-[var(--color-primary)]" />
            تقييمات العملاء <span className="text-[12px] font-bold text-[var(--color-text-muted)]">({total})</span>
          </h2>
          <p className="text-[11px] font-semibold text-[var(--color-text-muted)]">التقييمات المعتمدة فقط تظهر في الموقع</p>
        </div>

        {loading ? (
          <div className="py-12 text-center text-[13px] text-[var(--color-text-muted)] animate-pulse">جاري التحميل...</div>
        ) : reviews.length === 0 ? (
          <EmptyState icon={MessageSquareText} title="لا توجد تقييمات" description="ستظهر هنا تقييمات العملاء بعد أول طلب لهم" />
        ) : (
          <>
            <div className="admin-table-scroll overflow-x-auto">
              <table className="admin-table admin-table--reviews w-full min-w-[720px] text-right">
                <thead>
                  <tr className="bg-[var(--color-surface-secondary)] text-[11px] font-bold text-[var(--color-text-muted)]">
                    <th className="px-5 py-2.5 font-bold">العميل</th>
                    <th className="px-5 py-2.5 font-bold">التقييم</th>
                    <th className="px-5 py-2.5 font-bold">التعليق</th>
                    <th className="px-5 py-2.5 font-bold">الطلب</th>
                    <th className="px-5 py-2.5 font-bold">الحالة</th>
                    <th className="px-5 py-2.5 font-bold">القرار</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--color-border-subtle)]">
                  {reviews.map((review) => (
                    <tr key={review.id} className="text-[12px] transition-colors hover:bg-[var(--color-surface-soft)]">
                      <td className="px-5 py-3">
                        <div className="flex items-center gap-2.5">
                          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--color-primary-soft)] text-[12px] font-black text-[var(--color-primary)]">
                            {review.customerName.charAt(0) || "ر"}
                          </div>
                          <div>
                            <p className="text-[13px] font-bold text-[var(--color-text-primary)]">{review.customerName}</p>
                            <p className="text-[10.5px] text-[var(--color-text-muted)]" dir="ltr">{review.customerPhone}</p>
                          </div>
                        </div>
                      </td>
                      <td className="px-5 py-3">
                        <div className="flex items-center gap-0.5">
                          {[1, 2, 3, 4, 5].map((star) => (
                            <Star
                              key={star}
                              className={`h-3.5 w-3.5 ${star <= review.rating ? "fill-amber-400 text-amber-400" : "text-[var(--color-border-strong)]"}`}
                            />
                          ))}
                        </div>
                      </td>
                      <td className="px-5 py-3">
                        <button
                          type="button"
                          onClick={() => setDetail(review)}
                          className="max-w-[220px] truncate text-start text-[12px] text-[var(--color-text-secondary)] transition-colors hover:text-[var(--color-primary)]"
                        >
                          {review.comment || "بدون تعليق — اضغط للعرض"}
                        </button>
                      </td>
                      <td className="px-5 py-3">
                        <span className="font-bold text-[var(--color-text-primary)]" dir="ltr">{review.orderNumber}</span>
                        <p className="text-[10px] text-[var(--color-text-muted)]">{formatDate(review.createdAt)}</p>
                      </td>
                      <td className="px-5 py-3">
                        <span className={`inline-flex whitespace-nowrap rounded-full px-2.5 py-1 text-[10.5px] font-bold ${STATUS_CLASSES[review.status]}`}>
                          {STATUS_LABELS[review.status]}
                        </span>
                      </td>
                      <td className="px-5 py-3">
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={busyId === review.id}
                            onClick={() => void moderate(review, "approved")}
                            title="موافقة"
                            className="flex h-8 w-8 items-center justify-center rounded-full border border-[#4F8A57]/25 bg-[var(--color-primary-soft)] text-[#4F8A57] transition-colors hover:bg-[#4F8A57]/15 disabled:opacity-50"
                          >
                            <Check className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            disabled={busyId === review.id}
                            onClick={() => void moderate(review, "rejected")}
                            title="رفض"
                            className="flex h-8 w-8 items-center justify-center rounded-full border border-[#C25B4F]/25 bg-[#FAE4E0] text-[#C25B4F] transition-colors hover:bg-[#C25B4F]/15 disabled:opacity-50"
                          >
                            <X className="h-4 w-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="px-5 py-3">
              <Pagination currentPage={page} totalPages={totalPages} onPageChange={setPage} totalItems={total} itemsPerPage={PER_PAGE} />
            </div>
          </>
        )}
      </div>

      <Modal isOpen={!!detail} onClose={() => setDetail(null)} title="تفاصيل التقييم" size="sm">
        {detail && (
          <div className="space-y-4 p-1">
            <div className="flex items-center gap-2">
              <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[var(--color-primary-soft)] text-[13px] font-black text-[var(--color-primary)]">
                {detail.customerName.charAt(0) || "ر"}
              </div>
              <div>
                <p className="text-[13px] font-black text-[var(--color-text-primary)]">{detail.customerName}</p>
                <p className="text-[11px] text-[var(--color-text-muted)]" dir="ltr">{detail.customerPhone}</p>
              </div>
            </div>
            <div className="flex items-center gap-0.5">
              {[1, 2, 3, 4, 5].map((star) => (
                <Star
                  key={star}
                  className={`h-5 w-5 ${star <= detail.rating ? "fill-amber-400 text-amber-400" : "text-[var(--color-border-strong)]"}`}
                />
              ))}
            </div>
            <p className="rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface-soft)] p-4 text-[13px] leading-7 text-[var(--color-text-secondary)]">
              {detail.comment || "لم يكتب العميل تعليقاً."}
            </p>
            <p className="text-[11px] text-[var(--color-text-muted)]">
              الطلب <span dir="ltr" className="font-bold">{detail.orderNumber}</span> — {formatDate(detail.createdAt)}
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={busyId === detail.id}
                onClick={() => void moderate(detail, "approved")}
                className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-[var(--color-primary)] px-4 py-2.5 text-[12px] font-black text-[var(--color-text-on-primary)] transition-colors hover:bg-[var(--color-primary-hover)] disabled:opacity-50"
              >
                <Check className="h-4 w-4" /> موافقة
              </button>
              <button
                type="button"
                disabled={busyId === detail.id}
                onClick={() => void moderate(detail, "rejected")}
                className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl border border-[#C25B4F]/30 bg-[#FAE4E0] px-4 py-2.5 text-[12px] font-black text-[#C25B4F] transition-colors hover:bg-[#C25B4F]/15 disabled:opacity-50"
              >
                <X className="h-4 w-4" /> رفض
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
