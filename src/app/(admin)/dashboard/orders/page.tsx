"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import Image from "next/image";
import {
  Search, Phone, MapPin, Copy, ChevronDown, ShoppingBag, X, Loader2, Download, Printer,
  CheckCircle2, Clock3, AlertTriangle, RotateCcw, Banknote, Globe2,
} from "lucide-react";
import { printOrderFromQueue, PRINT_STATE_EVENT } from "@/lib/print-queue-client";
import {
  getPaymentDecision,
  isOnlinePaymentMethod,
} from "@/lib/payment-review";
import { Modal } from "@/components/admin/shared/Modal";
import { EmptyState } from "@/components/admin/shared/EmptyState";
import { Pagination } from "@/components/admin/shared/Pagination";
import { BulkActionsBar } from "@/components/admin/shared/BulkActionsBar";
import { BulkCheckbox } from "@/components/admin/shared/BulkCheckbox";
import { useToast } from "@/components/admin/shared/Toast";
import { PaymentMethodIcon } from "@/components/common/PaymentBrandIcons";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { useRowSelection } from "@/hooks/useRowSelection";
import { bulkDelete } from "@/lib/bulk-delete";
import { NEW_ORDERS_EVENT } from "@/hooks/useNewOrders";
import { useAutoPrintSetting } from "@/hooks/useAutoPrintOrders";
import { AdminOrder, OrderStatus, ORDER_STATUS_LABELS, PAYMENT_METHOD_LABELS } from "@/types/admin";

// Mock data — مفعّلة مؤقتاً للتيست (رجّع تعليقها وشغّل الـ API بعد الانتهاء)
import { MOCK_ORDERS } from "@/data/admin/orders";

const USE_MOCK = false; // الموك معطّل — الواجهة متصلة بالـ API

const ALL_STATUSES: OrderStatus[] = ["pending", "delivered", "cancelled"];
const PER_PAGE = 6;

const PAYMENT_DECISION_LABELS = {
  pending: "بانتظار المراجعة",
  paid: "تم الدفع",
  unpaid: "لم يتم الدفع",
} as const;

function formatDate(iso: string) {
  return new Date(iso).toLocaleString("ar-EG", {
    year: "numeric", month: "short", day: "2-digit",
    hour: "2-digit", minute: "2-digit",
  });
}

/** نوع الدفع CASH/ONLINE — منفصل تماماً عن حالة الدفع */
function PaymentTypeChip({ order }: { order: AdminOrder }) {
  if (isOnlinePaymentMethod(order.paymentMethod)) {
    return (
      <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-[#F0D3B4] bg-[#FFF1E3] px-2.5 py-1 text-[10.5px] font-black tracking-wide text-[#B9691F]">
        <Globe2 className="h-3 w-3" /> ONLINE
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-[var(--color-primary-soft)] bg-[var(--color-primary-soft)] px-2.5 py-1 text-[10.5px] font-black tracking-wide text-[var(--color-primary)]">
      <Banknote className="h-3 w-3" /> CASH
    </span>
  );
}

/** خانة الدفع في الجدول: نوع الدفع والمرجع فقط — بدون حالة تحقق */
function PaymentCell({ order }: { order: AdminOrder }) {
  const online = isOnlinePaymentMethod(order.paymentMethod);
  return (
    <div className="flex min-w-[150px] flex-col items-start gap-1">
      <div className="flex items-center gap-1.5">
        <PaymentTypeChip order={order} />
        <span className="text-[10px] font-semibold text-[var(--color-text-muted)]">
          {PAYMENT_METHOD_LABELS[order.paymentMethod] ?? "كاش"}
        </span>
      </div>
      {online && (
        <p className="text-[10px] font-medium text-[var(--color-text-muted)]">
          مرجع:{" "}
          <span
            dir="ltr"
            className={`font-black ${order.transactionReference ? "text-[var(--color-text-primary)]" : "text-[var(--color-text-muted)]"}`}
          >
            {order.transactionReference || "—"}
          </span>
        </p>
      )}
    </div>
  );
}

/** حالة الطباعة: تمت / غير مؤكدة / فشل تجهيز / بانتظار */
function PrintBadge({ order }: { order: AdminOrder }) {
  if (order.printState === "printed") {
    return (
      <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-[var(--color-primary-soft)] px-2.5 py-1 text-[10.5px] font-bold text-[#4F8A57]">
        <CheckCircle2 className="h-3 w-3" /> تمت الطباعة
      </span>
    );
  }
  if (order.printState === "unconfirmed") {
    return (
      <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-[#FEF3D9] px-2.5 py-1 text-[10.5px] font-bold text-[#B98A2C]">
        <Clock3 className="h-3 w-3" /> طباعة غير مؤكدة
      </span>
    );
  }
  if (order.printState === "failed") {
    return (
      <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-[#FBF0ED] px-2.5 py-1 text-[10.5px] font-bold text-[#B45243]">
        <AlertTriangle className="h-3 w-3" /> فشل تجهيز الطباعة
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-[#FEF3D9] px-2.5 py-1 text-[10.5px] font-bold text-[#B98A2C]">
      <Clock3 className="h-3 w-3" /> غير مطبوع
    </span>
  );
}

export default function OrdersPage() {
  const { showToast } = useToast();
  const [orders, setOrders] = useState<AdminOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [total, setTotal] = useState(0);
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebouncedValue(search);
  const [statusFilter, setStatusFilter] = useState<OrderStatus | "all">("all");
  const [selectedOrder, setSelectedOrder] = useState<AdminOrder | null>(null);
  const [page, setPage] = useState(1);
  const loadedOnce = useRef(false);
  const autoPrint = useAutoPrintSetting();

  // ملاحظة الكاشير على الطلب المفتوح — تُحفظ في تفاصيل الطلب
  const [cashierNoteDraft, setCashierNoteDraft] = useState("");
  // نتبع آخر طلب/ملاحظة عشان نحدّث المسودة أثناء الرندر (بدون setState في effect)
  const [noteSync, setNoteSync] = useState<{ id: string | null; note: string | null | undefined }>({
    id: null,
    note: undefined,
  });
  const [savingCashierNote, setSavingCashierNote] = useState(false);
  const [reviewingPayment, setReviewingPayment] = useState(false);

  // حالة الطباعة في الواجهة — طلب واحد بيتطبع في الوقت الواحد
  const [printingId, setPrintingId] = useState<string | null>(null);
  const [printError, setPrintError] = useState("");
  const printRefreshTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // اختيار متعدد لصفوف الطلبات + حذف جماعي بنفس الـ DELETE المفرد
  const selection = useRowSelection(orders.map((o) => o.id));
  const [bulkDeleting, setBulkDeleting] = useState(false);

  const fetchOrders = useCallback(async () => {
    if (USE_MOCK) {
      const q = debouncedSearch.trim().toLowerCase();
      const filtered = MOCK_ORDERS.filter((o) =>
        (statusFilter === "all" || o.status === statusFilter) &&
        (!q || o.orderNumber?.toLowerCase().includes(q) || o.customerName.includes(debouncedSearch.trim()) || o.customerPhone.includes(q))
      );
      setOrders(filtered.slice((page - 1) * PER_PAGE, page * PER_PAGE));
      setTotal(filtered.length);
      setLoading(false);
      loadedOnce.current = true;
      return;
    }
    if (loadedOnce.current) setRefreshing(true);
    else setLoading(true);
    try {
      const sp = new URLSearchParams({ page: String(page), limit: String(PER_PAGE) });
      if (debouncedSearch) sp.set("q", debouncedSearch);
      if (statusFilter !== "all") sp.set("status", statusFilter);
      const res = await fetch(`/api/admin/orders?${sp}`);
      const d = await res.json();
      if (d.success) {
        setOrders(d.data.orders);
        setTotal(d.data.pagination.total);
        // لو التفاصيل مفتوحة، نحدّث حالتها من نفس نتيجة الجدول
        setSelectedOrder((prev) =>
          prev
            ? ((d.data.orders as AdminOrder[]).find((o) => o.id === prev.id) ?? prev)
            : null,
        );
      } else {
        showToast(d.error?.message ?? "فشل تحميل الطلبات", "error");
      }
    } catch {
      showToast("تعذّر الاتصال بالخادم", "error");
    } finally {
      loadedOnce.current = true;
      setLoading(false);
      setRefreshing(false);
    }
  }, [page, debouncedSearch, statusFilter, showToast]);

  useEffect(() => { queueMicrotask(() => { void fetchOrders(); }); }, [fetchOrders]);

  const deleteSelectedOrders = async () => {
    if (!selection.hasSelection) return;
    const ids = [...selection.selectedIds];
    setBulkDeleting(true);
    try {
      if (USE_MOCK) {
        setOrders((prev) => prev.filter((o) => !ids.includes(o.id)));
        setTotal((t) => Math.max(0, t - ids.length));
        showToast(`تم حذف ${ids.length} ${ids.length === 1 ? "طلب" : "طلبات"}`, "warning");
      } else {
        const { succeeded, failed } = await bulkDelete(ids, (id) => `/api/admin/orders/${id}`);
        if (succeeded.length) {
          showToast(`تم حذف ${succeeded.length} ${succeeded.length === 1 ? "طلب" : "طلبات"}`, "warning");
          await fetchOrders();
        }
        if (failed.length) showToast(`تعذّر حذف ${failed.length} ${failed.length === 1 ? "طلب" : "طلبات"}`, "error");
      }
      if (selectedOrder && ids.includes(selectedOrder.id)) setSelectedOrder(null);
      selection.clear();
    } finally {
      setBulkDeleting(false);
    }
  };

  // طلب جديد وصل من جرس الإشعارات — نحدّث الجدول بهدوء
  useEffect(() => {
    const onNewOrders = () => { void fetchOrders(); };
    window.addEventListener(NEW_ORDERS_EVENT, onNewOrders);
    return () => window.removeEventListener(NEW_ORDERS_EVENT, onNewOrders);
  }, [fetchOrders]);

  // الطباعة التلقائية/اليدوية بتحدّث حالة الطالب — نحدّث الجدول بعد آخر تغيير
  useEffect(() => {
    const onPrintState = () => {
      if (printRefreshTimer.current) clearTimeout(printRefreshTimer.current);
      printRefreshTimer.current = setTimeout(() => { void fetchOrders(); }, 350);
    };
    window.addEventListener(PRINT_STATE_EVENT, onPrintState);
    return () => {
      window.removeEventListener(PRINT_STATE_EVENT, onPrintState);
      if (printRefreshTimer.current) clearTimeout(printRefreshTimer.current);
    };
  }, [fetchOrders]);

  // تحديث مسودة الملاحظة لما يتغير الطلب المفتوح أو ملاحظته (نمط React الرسمي)
  const selectedOrderId = selectedOrder?.id ?? null;
  const selectedNote = selectedOrder?.cashierNote;
  const selectedPaymentDecision = selectedOrder
    ? getPaymentDecision(selectedOrder)
    : "pending";
  const selectedReviewerName =
    selectedOrder?.paymentVerification?.reviewedByName ||
    selectedOrder?.paymentVerifiedByName;
  const selectedReviewTime =
    selectedOrder?.paymentVerification?.reviewedAt ||
    selectedOrder?.paymentVerifiedAt;
  if (noteSync.id !== selectedOrderId || noteSync.note !== selectedNote) {
    setNoteSync({ id: selectedOrderId, note: selectedNote });
    setCashierNoteDraft(selectedNote ?? "");
  }

  const totalPages = Math.ceil(total / PER_PAGE);

  const exportParams = new URLSearchParams();
  if (debouncedSearch) exportParams.set("q", debouncedSearch);
  if (statusFilter !== "all") exportParams.set("status", statusFilter);
  const exportHref = `/api/admin/orders/export${exportParams.toString() ? `?${exportParams}` : ""}`;

  const copyText = (text: string, label: string) => {
    navigator.clipboard.writeText(text).then(() => showToast(`تم نسخ ${label}`, "success"));
  };

  const closeOrderModal = () => {
    setSelectedOrder(null);
    setCashierNoteDraft("");
    setPrintError("");
  };

  /** كل الطباعة بتمر من الطابور — حجز ذري + نتيجة مؤكدة + تسجيل على السيرفر */
  const runPrint = async (order: AdminOrder, manual: boolean) => {
    if (printingId) {
      showToast("فيه إيصال بيتطبع بالفعل — استنى ثواني", "warning");
      return;
    }
    if (order.status === "cancelled") {
      showToast("الطلب ملغي — مينفعش يتطبع", "warning");
      return;
    }
    /*
     * إعادة طباعة يدوية مقصودة فقط: إذا سبقت طباعته فالورقة ربما خرجت،
     * تحذير واضح قبل الإرسال، ومن غير أي خطوة تأكيد بعد الطباعة.
     */
    if (
      manual &&
      (order.printState === "unconfirmed" || order.printState === "printed") &&
      !window.confirm(
        "سبق إرسال إيصال لهذا الطلب، وقد تكون الورقة قد خرجت بالفعل. راجع الرول قبل المتابعة — هل تريد إعادة طباعة نسخة أخرى؟",
      )
    ) {
      return;
    }
    setPrintingId(order.id);
    setPrintError("");
    try {
      const result = await printOrderFromQueue(order.id, manual);
      if (result.order) {
        const updated = result.order;
        setOrders((prev) => prev.map((o) => (o.id === updated.id ? updated : o)));
        setSelectedOrder((prev) => (prev && prev.id === updated.id ? updated : prev));
      }
      if (result.status === "printed") {
        showToast(
          "تم تسجيل الطلب كمطبوع",
          "success",
        );
      } else if (result.status === "unconfirmed") {
        showToast(
          "أُرسل أمر طباعة واحد ولم تصل إشارة الانتهاء — لا إعادة تلقائية",
          "warning",
        );
      } else if (result.status === "failed") {
        const message = result.message ?? "فشلت الطباعة";
        setPrintError(message);
        showToast(message, "error");
      } else {
        showToast(result.message ?? "تعذّرت الطباعة", "warning");
      }
    } catch {
      showToast("تعذّر الاتصال بالخادم", "error");
    } finally {
      setPrintingId(null);
      void fetchOrders();
    }
  };

  const saveCashierNote = async () => {
    if (!selectedOrder) return;
    setSavingCashierNote(true);
    try {
      const res = await fetch(`/api/admin/orders/${selectedOrder.id}/cashier-note`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cashierNote: cashierNoteDraft.trim() }),
      });
      const d = await res.json();
      if (!d.success) {
        showToast(d.error?.message ?? "تعذّر حفظ الملاحظة", "error");
        return;
      }
      const updated = d.data as AdminOrder;
      setOrders((prev) => prev.map((o) => (o.id === updated.id ? updated : o)));
      setSelectedOrder(updated);
      showToast("تم حفظ ملاحظة الكاشير", "success");
    } catch {
      showToast("تعذّر الاتصال بالخادم", "error");
    } finally {
      setSavingCashierNote(false);
    }
  };

  const reviewPayment = async (decision: "paid" | "unpaid") => {
    if (!selectedOrder || reviewingPayment) return;

    const current = getPaymentDecision(selectedOrder);
    if (current === decision) return;

    const override = current !== "pending";
    if (override && !window.confirm("تغيير القرار المحفوظ؟")) return;

    setReviewingPayment(true);
    try {
      const res = await fetch(
        `/api/admin/orders/${selectedOrder.id}/payment-review`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ decision, override }),
        },
      );
      const d = await res.json();
      if (!d.success) {
        showToast(d.error?.message ?? "تعذّر حفظ القرار", "error");
        return;
      }
      const updated = d.data as AdminOrder;
      setOrders((prev) => prev.map((o) => (o.id === updated.id ? updated : o)));
      setSelectedOrder(updated);
      showToast(
        decision === "paid" ? "تم تأكيد الدفع" : "تم تسجيل القرار",
        "success",
      );
    } catch {
      showToast("تعذّر الاتصال بالخادم", "error");
    } finally {
      setReviewingPayment(false);
    }
  };

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* البحث والفلترة */}
      <div className="flex flex-col gap-3 sm:flex-row">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute right-4 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--color-text-muted)]" />
          <input type="text" value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(1); }}
            placeholder="ابحث برقم الطلب أو الاسم أو الهاتف..."
            className="w-full rounded-full border border-[var(--color-control-border)] bg-[var(--color-surface)] py-2.5 pe-4 ps-10 text-[13px] text-[var(--color-text-primary)] placeholder-[var(--color-text-muted)] transition-colors focus:border-[var(--color-primary-border)] focus:outline-none focus:ring-2 focus:ring-[var(--color-primary-border)]/20" />
          {search && <button onClick={() => setSearch("")} className="absolute left-4 top-1/2 -translate-y-1/2 text-[var(--color-text-muted)] transition-colors hover:text-[var(--color-primary)]" aria-label="مسح البحث"><X className="h-3.5 w-3.5" /></button>}
        </div>
        <div className="relative">
          <select value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value as OrderStatus | "all"); setPage(1); }}
            className="w-full min-w-[170px] appearance-none rounded-full border border-[var(--color-control-border)] bg-[var(--color-surface)] py-2.5 pe-4 ps-10 text-[13px] font-semibold text-[var(--color-text-primary)] focus:border-[var(--color-primary-border)] focus:outline-none focus:ring-2 focus:ring-[var(--color-primary-border)]/20">
            <option value="all">كل الحالات</option>
            {ALL_STATUSES.map((s) => <option key={s} value={s}>{ORDER_STATUS_LABELS[s]}</option>)}
          </select>
          <ChevronDown className="pointer-events-none absolute left-4 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--color-text-muted)]" />
        </div>
      </div>

      {/* جدول الطلبات */}
      <div className="overflow-hidden rounded-[18px] border border-[var(--color-border)] bg-[var(--color-surface)]">
        <div className="flex items-center justify-between gap-3 px-5 pb-3 pt-4">
          <h2 className="flex items-center gap-2 text-[15px] font-black text-[var(--color-text-primary)]">
            الطلبات <span className="text-[12px] font-bold text-[var(--color-text-muted)]">({total})</span>
            {refreshing && (
              <span className="inline-flex items-center gap-1 text-[10px] font-medium text-[var(--color-text-muted)]">
                <Loader2 className="h-3 w-3 animate-spin" /> تحديث
              </span>
            )}
          </h2>
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={autoPrint.toggle}
              aria-pressed={autoPrint.enabled}
              title="لما يتفعّل، كل طلب جديد يوصّل هيتطبع تلقائياً على الطابعة الافتراضية للجهاز ده"
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11px] font-bold transition-colors ${
                autoPrint.enabled
                  ? "border-[var(--color-primary)] bg-[var(--color-primary)] text-[var(--color-on-primary)] hover:bg-[var(--color-primary-hover)]"
                  : "border-[var(--color-border)] bg-[var(--color-surface-secondary)] text-[var(--color-text-secondary)] hover:bg-[var(--color-surface-hover)]"
              }`}
            >
              <Printer className="h-3.5 w-3.5" />
              طباعة تلقائية {autoPrint.enabled ? "مفعّلة" : "موقوفة"}
            </button>
            <a
              href={exportHref}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[var(--color-primary-soft)] bg-[var(--color-primary-soft)] px-3 py-1.5 text-[11px] font-bold text-[var(--color-primary)] transition-colors hover:bg-[var(--color-primary-soft)]"
            >
              <Download className="h-3.5 w-3.5" /> تصدير CSV
            </a>
          </div>
        </div>
        {loading ? (
          <div className="py-12 text-center text-[13px] text-[var(--color-text-muted)] animate-pulse">جاري التحميل...</div>
        ) : orders.length === 0 ? (
          <EmptyState icon={ShoppingBag} title="لا توجد طلبات" description="لم يتم العثور على طلبات مطابقة" />
        ) : (
          <>
            <BulkActionsBar
              count={selection.count}
              onDelete={deleteSelectedOrders}
              onClear={selection.clear}
              deleting={bulkDeleting}
              title="حذف الطلبات المحددة"
              message={`هل تريد حذف ${selection.count} ${selection.count === 1 ? "طلب" : "طلبات"}؟ لا يمكن التراجع.`}
              confirmText="حذف الطلبات"
            />
            <div className="admin-table-scroll overflow-x-auto">
              <table className="admin-table admin-table--orders w-full min-w-[1040px] text-right">
                <thead>
                  <tr className="bg-[var(--color-surface-secondary)] text-[11px] font-bold text-[var(--color-text-muted)]">
                    <th className="px-5 py-2.5 font-bold">
                      <BulkCheckbox
                        checked={selection.allSelected(orders.map((o) => o.id))}
                        onChange={() => selection.toggleAll(orders.map((o) => o.id))}
                        label="تحديد كل الطلبات في الصفحة"
                      />
                    </th>
                    <th className="px-5 py-2.5 font-bold">رقم الطلب</th>
                    <th className="px-5 py-2.5 font-bold">العميل</th>
                    <th className="px-5 py-2.5 font-bold">الإجمالي</th>
                    <th className="px-5 py-2.5 font-bold">الدفع والمرجع</th>
                    <th className="px-5 py-2.5 font-bold">الطباعة</th>
                    <th className="px-5 py-2.5 font-bold">التاريخ</th>
                    <th className="px-5 py-2.5 font-bold">تفاصيل</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--color-border-subtle)]">
                  {orders.map((order) => (
                    <tr key={order.id} onClick={() => setSelectedOrder(order)}
                      tabIndex={0} role="button"
                      className={`cursor-pointer text-[12px] transition-colors hover:bg-[var(--color-surface-soft)] focus:outline-none focus-visible:bg-[var(--color-surface-soft)] ${selection.isSelected(order.id) ? "bg-[var(--color-primary-soft)]" : ""}`}>
                      <td className="px-5 py-3.5" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
                        <BulkCheckbox
                          checked={selection.isSelected(order.id)}
                          onChange={() => selection.toggle(order.id)}
                          label={`تحديد الطلب #${order.orderNumber}`}
                        />
                      </td>
                      <td className="px-5 py-3.5">
                        <span className="font-black text-[var(--color-text-primary)]" dir="ltr">#{order.orderNumber}</span>
                      </td>
                      <td className="px-5 py-3.5">
                        <p className="font-semibold text-[var(--color-text-primary)]">{order.customerName}</p>
                        <p className="text-[11px] text-[var(--color-text-muted)]" dir="ltr">{order.customerPhone}</p>
                      </td>
                      <td className="px-5 py-3.5 font-black text-[var(--color-text-primary)]">{order.total} ج.م</td>
                      <td className="px-5 py-3.5"><PaymentCell order={order} /></td>
                      <td className="px-5 py-3.5"><PrintBadge order={order} /></td>
                      <td className="px-5 py-3.5 text-[11px] font-medium text-[var(--color-text-muted)]">{formatDate(order.createdAt)}</td>
                      <td className="px-5 py-3.5">
                        <div className="flex items-center gap-1.5">
                          <button onClick={(e) => { e.stopPropagation(); setSelectedOrder(order); }}
                            className="rounded-full border border-[var(--color-border)] bg-[var(--color-surface-secondary)] px-3 py-1.5 text-[11px] font-bold text-[var(--color-primary)] transition-colors hover:bg-[var(--color-surface-hover)]">
                            تفاصيل
                          </button>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              if (order.status === "cancelled") {
                                showToast("الطلب ملغي — مينفعش يتطبع", "warning");
                                return;
                              }
                              void runPrint(order, true);
                            }}
                            disabled={
                              order.status === "cancelled" ||
                              printingId === order.id ||
                              order.printState === "processing"
                            }
                            aria-label={`طباعة إيصال الطلب #${order.orderNumber}`}
                            title={
                              order.status === "cancelled"
                                ? "الطلب ملغي — لا يمكن طباعته"
                                : order.printState === "processing"
                                  ? "جارٍ الطباعة الآن"
                                  : "طباعة الإيصال"
                            }
                            className="flex h-7 w-7 items-center justify-center rounded-full border border-[var(--color-border)] bg-[var(--color-surface-secondary)] text-[var(--color-primary)] transition-colors hover:bg-[var(--color-surface-hover)] disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            {printingId === order.id
                              ? <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              : <Printer className="h-3.5 w-3.5" />}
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

      {/* Order Detail Modal */}
      <Modal isOpen={!!selectedOrder} onClose={closeOrderModal}
        title={selectedOrder ? `تفاصيل الطلب #${selectedOrder.orderNumber}` : ""} size="lg">
        {selectedOrder && (
          <div className="space-y-5">
            {/* بيانات العميل */}
            <div className="space-y-3 rounded-[14px] border border-[var(--color-border)] bg-[var(--color-surface-secondary)] p-4">
              <h3 className="text-[11px] font-black tracking-wide text-[var(--color-primary)]">بيانات العميل</h3>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <p className="text-[10px] font-semibold text-[var(--color-text-muted)]">الاسم</p>
                  <p className="text-[13px] font-bold text-[var(--color-text-primary)]">{selectedOrder.customerName}</p>
                </div>
                <div className="flex items-start justify-between">
                  <div>
                    <p className="text-[10px] font-semibold text-[var(--color-text-muted)]">الهاتف</p>
                    <p className="text-[13px] font-bold text-[var(--color-text-primary)]" dir="ltr">{selectedOrder.customerPhone}</p>
                  </div>
                  <div className="flex gap-1.5">
                    <a href={`tel:${selectedOrder.customerPhone}`}
                      className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--color-primary-soft)] text-[#4F8A57] transition-colors hover:bg-[var(--color-primary-soft)]">
                      <Phone className="h-3.5 w-3.5" />
                    </a>
                    <button onClick={() => copyText(selectedOrder.customerPhone, "الهاتف")}
                      className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--color-border-subtle)] text-[var(--color-text-secondary)] transition-colors hover:bg-[var(--color-border)]">
                      <Copy className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </div>
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-start gap-2">
                  <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[var(--color-primary)]" />
                  <p className="text-[13px] font-medium text-[var(--color-text-secondary)]">{selectedOrder.customerAddress}</p>
                </div>
                <button onClick={() => copyText(selectedOrder.customerAddress, "العنوان")}
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--color-border-subtle)] text-[var(--color-text-secondary)] transition-colors hover:bg-[var(--color-border)]">
                  <Copy className="h-3.5 w-3.5" />
                </button>
              </div>
              {selectedOrder.notes && (
                <div className="rounded-[10px] border border-[#F0E5D2] bg-[#FCF3E7] px-3 py-2">
                  <p className="text-[11px] font-semibold text-[#8A6414]"><span className="font-black">ملاحظة: </span>{selectedOrder.notes}</p>
                </div>
              )}
            </div>

            {/* الوجبات */}
            <div className="space-y-2">
              <h3 className="text-[11px] font-black tracking-wide text-[var(--color-primary)]">الوجبات المطلوبة</h3>
              {selectedOrder.items.map((item, i) => (
                <div key={i} className="flex items-center gap-3 rounded-[14px] border border-[var(--color-border)] bg-[var(--color-surface-secondary)] p-3">
                  <div className="relative h-12 w-12 shrink-0 overflow-hidden rounded-[10px] bg-[var(--color-surface-secondary)]">
                    <Image src={item.productImage || "/images/logo-rosemary-green.png"} alt={item.productName} fill className="object-cover" sizes="48px" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[13px] font-bold text-[var(--color-text-primary)]">{item.productName}</p>
                    {item.selectedSize && <p className="text-[11px] font-medium text-[#8A6414]">الحجم: {item.selectedSize.name}</p>}
                    {item.notes && <p className="text-[11px] font-medium text-[#8A6414]">ملاحظة: {item.notes}</p>}
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="text-[13px] font-black text-[var(--color-text-primary)]">{item.itemTotal} ج.م</p>
                    <p className="text-[11px] text-[var(--color-text-muted)]">{item.price} × {item.quantity}</p>
                  </div>
                </div>
              ))}
            </div>

            {/* الإجمالي */}
            <div className="space-y-2 rounded-[14px] border border-[var(--color-border)] bg-[var(--color-surface-secondary)] p-4">
              <div className="flex justify-between text-[12px] font-semibold text-[var(--color-text-muted)]">
                <span>المجموع الفرعي</span><span className="font-bold text-[var(--color-text-primary)]">{selectedOrder.subtotal} ج.م</span>
              </div>
              {(selectedOrder.deliveryFee ?? 0) > 0 && (
                <div className="flex justify-between text-[12px] font-semibold text-[var(--color-text-muted)]">
                  <span>رسوم التوصيل</span><span className="font-bold text-[var(--color-text-primary)]">{selectedOrder.deliveryFee} ج.م</span>
                </div>
              )}
              {(selectedOrder.discount ?? 0) > 0 && (
                <div className="flex justify-between text-[12px] font-semibold text-[var(--color-text-muted)]">
                  <span>خصم المنتجات</span><span className="font-bold text-[var(--color-text-primary)]">-{selectedOrder.discount} ج.م</span>
                </div>
              )}
              {(selectedOrder.couponDiscount ?? 0) > 0 && (
                <div className="flex justify-between text-[12px] font-semibold text-[var(--color-text-muted)]">
                  <span>خصم الكوبون {selectedOrder.couponCode ? `(${selectedOrder.couponCode})` : ""}</span>
                  <span className="font-bold text-[var(--color-success)]">-{selectedOrder.couponDiscount} ج.م</span>
                </div>
              )}
              <div className="flex justify-between border-t border-[var(--color-border)] pt-2">
                <span className="text-[13px] font-black text-[var(--color-text-primary)]">الإجمالي</span>
                <span className="text-[17px] font-black text-[var(--color-text-primary)]">{selectedOrder.total} ج.م</span>
              </div>
              <div className="flex items-center justify-between pt-1">
                <span className="text-[11px] font-semibold text-[var(--color-text-muted)]">طريقة الدفع</span>
                <span className="flex items-center gap-1.5 text-[11.5px] font-bold text-[var(--color-text-primary)]">
                  <PaymentMethodIcon method={selectedOrder.paymentMethod} className="h-4 w-4" />
                  {PAYMENT_METHOD_LABELS[selectedOrder.paymentMethod] ?? "كاش عند الاستلام"}
                </span>
              </div>
            </div>

            {/* مراجعة دفع الأونلاين */}
            {isOnlinePaymentMethod(selectedOrder.paymentMethod) && (
              <div className="space-y-3 rounded-[14px] border border-[var(--color-border)] bg-[var(--color-surface-secondary)] p-4">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-[11px] font-black tracking-wide text-[var(--color-primary)]">مراجعة الدفع</h3>
                  <span className={`rounded-full px-2.5 py-1 text-[10.5px] font-bold ${
                    selectedPaymentDecision === "paid"
                      ? "bg-[var(--color-primary-soft)] text-[var(--color-primary)]"
                      : selectedPaymentDecision === "unpaid"
                        ? "bg-[#FBF0ED] text-[#B45243]"
                        : "bg-[#FEF3D9] text-[#B98A2C]"
                  }`}>
                    {PAYMENT_DECISION_LABELS[selectedPaymentDecision]}
                  </span>
                </div>

                <div className="grid gap-2 text-[11px] sm:grid-cols-2">
                  <div>
                    <p className="font-semibold text-[var(--color-text-muted)]">رقم العملية</p>
                    <p dir="ltr" className="font-black text-[var(--color-text-primary)]">
                      {selectedOrder.transactionReference || "—"}
                    </p>
                  </div>
                  {(selectedReviewerName || selectedReviewTime) && (
                    <div className="flex items-center justify-between gap-2 rounded-[10px] border border-[var(--color-border)] bg-[var(--color-surface)] px-3 py-2 sm:col-span-2">
                      <span className="font-semibold text-[var(--color-text-muted)]">
                        {selectedReviewerName || "تمت المراجعة"}
                      </span>
                      {selectedReviewTime && (
                        <span className="font-bold text-[var(--color-text-primary)]">
                          {formatDate(selectedReviewTime)}
                        </span>
                      )}
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => void reviewPayment("paid")}
                    disabled={reviewingPayment || selectedPaymentDecision === "paid"}
                    className="rounded-full bg-[var(--color-primary)] px-3 py-2 text-[11px] font-bold text-[var(--color-on-primary)] transition-colors hover:bg-[var(--color-primary-hover)] disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    تم الدفع
                  </button>
                  <button
                    type="button"
                    onClick={() => void reviewPayment("unpaid")}
                    disabled={reviewingPayment || selectedPaymentDecision === "unpaid"}
                    className="rounded-full border border-[#E7C6C0] bg-[#FBF0ED] px-3 py-2 text-[11px] font-bold text-[#B45243] transition-colors hover:bg-[#F7E3DE] disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    لم يتم الدفع
                  </button>
                </div>

                {selectedPaymentDecision === "unpaid" && (
                  <div className="space-y-2 border-t border-[var(--color-border)] pt-2">
                    <textarea
                      id="cashier-note"
                      rows={2}
                      maxLength={500}
                      value={cashierNoteDraft}
                      onChange={(e) => setCashierNoteDraft(e.target.value)}
                      placeholder="اكتب سبب رفض الدفع..."
                      className="w-full resize-none rounded-[10px] border border-[var(--color-control-border)] bg-[var(--color-surface)] px-3 py-2 text-[12px] font-semibold text-[var(--color-text-primary)] placeholder-[var(--color-text-muted)] focus:border-[var(--color-primary-border)] focus:outline-none focus:ring-2 focus:ring-[var(--color-primary-border)]/20"
                    />
                    <button
                      type="button"
                      onClick={() => void saveCashierNote()}
                      disabled={savingCashierNote || cashierNoteDraft.trim() === (selectedOrder.cashierNote ?? "")}
                      className="rounded-full bg-[var(--color-primary)] px-4 py-2 text-[11px] font-bold text-[var(--color-on-primary)] transition-colors hover:bg-[var(--color-primary-hover)] disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {savingCashierNote ? "جاري الحفظ..." : "حفظ الملاحظة"}
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* ─── حالة الطباعة ─── */}
            <div className="space-y-3 rounded-[14px] border border-[var(--color-border)] bg-[var(--color-surface-secondary)] p-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-[11px] font-black tracking-wide text-[var(--color-primary)]">حالة الطباعة</h3>
                <PrintBadge order={selectedOrder} />
              </div>

              {selectedOrder.printState === "processing" && (
                <p className="flex items-center gap-1.5 text-[11px] font-semibold text-[#4C6E91]">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" /> جارٍ الطباعة
                </p>
              )}

              {selectedOrder.printState === "unconfirmed" && (
                <p className="rounded-[10px] border border-[#F3DFB8] bg-[#FEF3D9] px-3 py-2 text-[11px] font-bold text-[#B98A2C]">
                  <Clock3 className="me-1 inline h-3.5 w-3.5" />
                  {selectedOrder.printLastError ||
                    "أُرسل أمر طباعة ولم تصل إشارة انتهاء الواجهة — لا توجد إعادة طباعة تلقائية"}
                </p>
              )}

              {selectedOrder.printState === "failed" && (
                <p className="rounded-[10px] border border-[#F1D3CD] bg-[#FBF0ED] px-3 py-2 text-[11px] font-bold text-[#B45243]">
                  <AlertTriangle className="me-1 inline h-3.5 w-3.5" />
                  {selectedOrder.printLastError || "خطأ غير معروف"}
                </p>
              )}

              {printError && selectedOrder.printState !== "failed" && (
                <p className="text-[11px] font-bold text-[#C25B4F]">{printError}</p>
              )}

              <button
                type="button"
                disabled={
                  selectedOrder.status === "cancelled" ||
                  printingId === selectedOrder.id ||
                  selectedOrder.printState === "processing"
                }
                onClick={() => void runPrint(selectedOrder, true)}
                className="flex w-full items-center justify-center gap-2 rounded-full bg-[var(--color-primary)] px-4 py-2.5 text-[12px] font-bold text-[var(--color-on-primary)] transition-colors hover:bg-[var(--color-primary-hover)] disabled:cursor-not-allowed disabled:opacity-50"
              >
                {printingId === selectedOrder.id ? (
                  <><Loader2 className="h-4 w-4 animate-spin" /> جاري الطباعة...</>
                ) : selectedOrder.printState === "failed" ? (
                  <><RotateCcw className="h-4 w-4" /> إعادة المحاولة</>
                ) : selectedOrder.printState === "unconfirmed" ? (
                  <><RotateCcw className="h-4 w-4" /> إعادة طباعة (تحذير)</>
                ) : selectedOrder.printState === "printed" ? (
                  <><RotateCcw className="h-4 w-4" /> إعادة طباعة</>
                ) : (
                  <><Printer className="h-4 w-4" /> طباعة الإيصال</>
                )}
              </button>
            </div>

            {/* إثبات التحويل */}
            {selectedOrder.paymentProofUrl && (
              <div className="space-y-2">
                <h3 className="text-[11px] font-black tracking-wide text-[var(--color-primary)]">صورة التحويل</h3>
                <a href={selectedOrder.paymentProofUrl} target="_blank" rel="noreferrer noopener"
                  className="group block overflow-hidden rounded-[14px] border border-[var(--color-border)] bg-[var(--color-surface-secondary)]">
                  <div className="relative h-48 w-full">
                    <Image src={selectedOrder.paymentProofUrl} alt="صورة إثبات التحويل" fill sizes="480px" className="object-contain p-2" />
                  </div>
                  <div className="flex items-center justify-between border-t border-[var(--color-border)] px-4 py-2">
                    <span className="text-[11px] font-bold text-[var(--color-primary)]">إيصال تحويل {PAYMENT_METHOD_LABELS[selectedOrder.paymentMethod]}</span>
                    <span className="text-[10.5px] font-bold text-[var(--color-text-muted)] group-hover:text-[var(--color-primary)]">فتح بالحجم الكامل ←</span>
                  </div>
                </a>
              </div>
            )}

          </div>
        )}
      </Modal>
    </div>
  );
}
