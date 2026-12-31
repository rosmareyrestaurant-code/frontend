"use client";

import { useEffect, useMemo, useState } from "react";
import { PhoneCall, PhoneOff, Printer, X, AlertTriangle, Clock3, CheckCircle2 } from "lucide-react";
import { useIncomingOrderAlerts } from "@/hooks/useIncomingOrderAlerts";
import type { AdminOrder } from "@/types/admin";
import { PAYMENT_METHOD_LABELS } from "@/types/admin";
import { printOrderFromQueue } from "@/lib/print-queue-client";

function fmtTime(iso?: string) {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("ar-EG", { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit" });
}

function OrderSummary({ order }: { order: AdminOrder }) {
  return (
    <div className="space-y-2 text-sm">
      <div className="grid grid-cols-2 gap-2">
        <div className="rounded-xl bg-white/5 p-2"><div className="text-[11px] text-zinc-400">رقم الطلب</div><div className="font-bold">#{order.orderNumber}</div></div>
        <div className="rounded-xl bg-white/5 p-2"><div className="text-[11px] text-zinc-400">وقت الوصول</div><div className="font-bold">{fmtTime(order.createdAt)}</div></div>
        <div className="rounded-xl bg-white/5 p-2"><div className="text-[11px] text-zinc-400">العميل</div><div className="font-bold">{order.customerName}</div></div>
        <div className="rounded-xl bg-white/5 p-2"><div className="text-[11px] text-zinc-400">الهاتف</div><div className="font-bold" dir="ltr">{order.customerPhone}</div></div>
        <div className="rounded-xl bg-white/5 p-2"><div className="text-[11px] text-zinc-400">الإجمالي</div><div className="font-bold">{order.total} ج.م</div></div>
        <div className="rounded-xl bg-white/5 p-2"><div className="text-[11px] text-zinc-400">الدفع</div><div className="font-bold">{PAYMENT_METHOD_LABELS[order.paymentMethod] ?? order.paymentMethod}</div></div>
      </div>
      <div className="rounded-xl bg-white/5 p-2">
        <div className="mb-1 text-[11px] text-zinc-400">المنتجات</div>
        <div className="max-h-32 space-y-1 overflow-auto">
          {order.items.map((it, i) => (
            <div key={i} className="flex items-center justify-between gap-2 text-[12px]">
              <span className="min-w-0 truncate">{it.productName} × {it.quantity}</span>
              <span className="shrink-0 text-zinc-300">{it.itemTotal ?? it.price * it.quantity} ج.م</span>
            </div>
          ))}
        </div>
      </div>
      <div className="rounded-xl bg-white/5 p-2 text-[12px]"><span className="text-zinc-400">نوع الطلب: </span><span className="font-bold">{order.fulfillmentType === "pickup" ? "تيك آوي (استلام من الفرع)" : "توصيل"}</span></div>
      {order.customerAddress && order.fulfillmentType !== "pickup" && <div className="rounded-xl bg-white/5 p-2 text-[12px]"><span className="text-zinc-400">العنوان: </span>{order.customerAddress}</div>}
    </div>
  );
}

export function IncomingOrderAlertsHost() {
  const { data, counts, ringingOrderId, soundBlocked, actingOrderId, error, acceptAndPrint, reject, reopen, stopRing, refresh, primeAudio } = useIncomingOrderAlerts(true);
  const [dismissedIds, setDismissedIds] = useState<string[]>([]);
  const [localMsg, setLocalMsg] = useState<string | null>(null);

  // prime audio on first user interaction
  useEffect(() => {
    const onFirst = () => { void primeAudio(); window.removeEventListener("pointerdown", onFirst); window.removeEventListener("keydown", onFirst); };
    window.addEventListener("pointerdown", onFirst);
    window.addEventListener("keydown", onFirst);
    return () => { window.removeEventListener("pointerdown", onFirst); window.removeEventListener("keydown", onFirst); };
  }, [primeAudio]);

  const ringingOrder = useMemo(() => {
    if (!data || !ringingOrderId) return null;
    return data.incoming.find((o) => o.id === ringingOrderId) ?? data.unansweredExpired.find((o) => o.id === ringingOrderId) ?? null;
  }, [data, ringingOrderId]);

  const queue = useMemo(() => {
    const items = [...(data?.incoming ?? []), ...(data?.unansweredExpired ?? [])];
    return items.sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
  }, [data]);

  // Keep dismissed IDs only for orders still present in queue.
  useEffect(() => {
    const live = new Set(queue.map((o) => o.id));
    setDismissedIds((prev) => prev.filter((id) => live.has(id)));
  }, [queue]);

  const activeOrder = useMemo(() => {
    if (ringingOrder && !dismissedIds.includes(ringingOrder.id)) return ringingOrder;
    return queue.find((o) => !dismissedIds.includes(o.id)) ?? null;
  }, [ringingOrder, queue, dismissedIds]);
  const pendingCount = counts.incoming + counts.unanswered;

  const dismissActive = (orderId: string) => {
    stopRing();
    setDismissedIds((prev) => (prev.includes(orderId) ? prev : [...prev, orderId]));
  };

  const handleAccept = async (order: AdminOrder) => {
    setLocalMsg(null);
    const res = await acceptAndPrint(order.id);
    if (!res) return;
    if (res.print?.status === "printed") setLocalMsg(`تم قبول الطلب #${order.orderNumber} وتمت الطباعة.`);
    else if (res.print?.status === "unconfirmed") setLocalMsg(`تم قبول الطلب #${order.orderNumber} لكن الطباعة غير مؤكدة — تحقق من الطابعة.`);
    else if (res.print?.status === "failed") setLocalMsg(`تم قبول الطلب #${order.orderNumber} لكن فشلت الطباعة: ${res.print.message ?? ""}`);
    else setLocalMsg(`تم قبول الطلب #${order.orderNumber}.`);
    setDismissedIds((prev) => prev.filter((id) => id !== order.id));
  };

  const handleReject = async (order: AdminOrder) => {
    setLocalMsg(null);
    const res = await reject(order.id);
    if (res) setLocalMsg(`تم رفض استلام الطلب #${order.orderNumber} (بدون طباعة).`);
    setDismissedIds((prev) => prev.filter((id) => id !== order.id));
  };

  return (
    <>
      {/* Floating indicator */}
      <div className="fixed bottom-4 left-4 z-[70] flex flex-col items-start gap-2">
        {localMsg && (
          <div className="max-w-[340px] rounded-2xl border border-emerald-500/30 bg-zinc-900/95 px-3 py-2 text-[12px] text-emerald-200 shadow-xl">
            {localMsg}
          </div>
        )}
        {(error || soundBlocked) && (
          <div className="max-w-[340px] rounded-2xl border border-amber-500/30 bg-zinc-900/95 px-3 py-2 text-[12px] text-amber-200 shadow-xl">
            {error ?? "المتصفح منع الصوت — التنبيه المرئي شغال. اضغط أي مكان لتفعيل الصوت."}
          </div>
        )}
        <button
          type="button"
          onClick={() => { void refresh(); setDismissedIds([]); }}
          className={`flex items-center gap-2 rounded-full border px-4 py-2 text-[12px] font-bold shadow-xl backdrop-blur ${pendingCount > 0 ? "border-red-500/40 bg-red-600/90 text-white" : "border-white/10 bg-zinc-900/90 text-zinc-200"}`}
          title="طلبات واردة لم يتم الرد عليها"
        >
          <PhoneCall className={`h-4 w-4 ${pendingCount > 0 ? "animate-pulse" : ""}`} />
          <span>واردات لم يتم الرد: {pendingCount}</span>
        </button>
      </div>

      {/* Incoming call modal */}
      {activeOrder && (
        <div className="fixed inset-0 z-[80] flex items-end justify-center bg-black/50 p-4 sm:items-center">
          <div className="w-full max-w-lg rounded-3xl border border-red-500/30 bg-zinc-950 p-4 text-white shadow-2xl">
            <div className="mb-3 flex items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2 text-red-300">
                  <PhoneCall className="h-5 w-5 animate-pulse" />
                  <span className="text-sm font-black">طلب وارد جديد</span>
                </div>
                <p className="mt-1 text-[11px] text-zinc-400">يرن لمدة 15 ثانية ثم يتوقف تلقائياً. الطلب سيبقى في قائمة الانتظار.</p>
              </div>
              <button type="button" onClick={() => { dismissActive(activeOrder.id); }} className="rounded-full bg-white/5 p-2 text-zinc-300 hover:bg-white/10" aria-label="إخفاء">
                <X className="h-4 w-4" />
              </button>
            </div>

            <OrderSummary order={activeOrder} />

            <div className="mt-4 grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={actingOrderId === activeOrder.id}
                onClick={() => void handleAccept(activeOrder)}
                className="inline-flex items-center justify-center gap-2 rounded-2xl bg-emerald-600 px-4 py-3 text-sm font-black text-white hover:bg-emerald-500 disabled:opacity-60"
              >
                <Printer className="h-4 w-4" /> رد وطباعة
              </button>
              <button
                type="button"
                disabled={actingOrderId === activeOrder.id}
                onClick={() => void handleReject(activeOrder)}
                className="inline-flex items-center justify-center gap-2 rounded-2xl bg-red-600 px-4 py-3 text-sm font-black text-white hover:bg-red-500 disabled:opacity-60"
              >
                <PhoneOff className="h-4 w-4" /> رفض وعدم طباعة
              </button>
            </div>

            {queue.length > 1 && (
              <div className="mt-3 text-[11px] text-zinc-400">
                يوجد {queue.length} طلب في قائمة الوارد — يتم عرض طلب واحد في كل مرة.
              </div>
            )}
          </div>
        </div>
      )}

      {/* Sections panel (simple, inline) */}
      <div className="fixed top-20 left-4 z-[65] w-[360px] max-w-[calc(100vw-2rem)]">
        <details className="rounded-2xl border border-white/10 bg-zinc-950/95 text-white shadow-2xl backdrop-blur">
          <summary className="cursor-pointer list-none px-4 py-3 text-[12px] font-bold text-zinc-200">
            إدارة وارد الطلبات ({pendingCount})
          </summary>
          <div className="max-h-[60vh] space-y-3 overflow-auto px-4 pb-4">
            <Section title="طلبات لم يتم الرد عليها" icon={<PhoneCall className="h-3.5 w-3.5" />} empty="لا يوجد">
              {(data?.incoming ?? []).map((o) => (
                <Row key={o.id} order={o} actions={
                  <>
                    <MiniBtn color="green" disabled={actingOrderId===o.id} onClick={() => void handleAccept(o)}>قبول وطباعة</MiniBtn>
                    <MiniBtn color="red" disabled={actingOrderId===o.id} onClick={() => void handleReject(o)}>رفض</MiniBtn>
                  </>
                } />
              ))}
            </Section>
            <Section title="انتهت محاولات التنبيه" icon={<Clock3 className="h-3.5 w-3.5" />} empty="لا يوجد">
              {(data?.unansweredExpired ?? []).map((o) => (
                <Row key={o.id} order={o} actions={
                  <>
                    <MiniBtn color="green" disabled={actingOrderId===o.id} onClick={() => void handleAccept(o)}>قبول وطباعة</MiniBtn>
                    <MiniBtn color="red" disabled={actingOrderId===o.id} onClick={() => void handleReject(o)}>رفض</MiniBtn>
                  </>
                } />
              ))}
            </Section>
            <Section title="تمت إعادة فتحها" icon={<AlertTriangle className="h-3.5 w-3.5" />} empty="لا يوجد">
              {(data?.reopened ?? []).map((o) => (
                <Row key={o.id} order={o} actions={<MiniBtn color="green" disabled={actingOrderId===o.id} onClick={() => void handleAccept(o)}>قبول وطباعة</MiniBtn>} />
              ))}
            </Section>
            <Section title="الطلبات المرفوضة" icon={<PhoneOff className="h-3.5 w-3.5" />} empty="لا يوجد">
              {(data?.rejected ?? []).map((o) => (
                <Row key={o.id} order={o} actions={<MiniBtn color="zinc" disabled={actingOrderId===o.id} onClick={async ()=>{ await reopen(o.id); }}>إعادة فتح</MiniBtn>} />
              ))}
            </Section>
            <Section title="مقبول وبانتظار/مشكلة طباعة" icon={<CheckCircle2 className="h-3.5 w-3.5" />} empty="لا يوجد">
              {(data?.acceptedPendingPrint ?? []).map((o) => (
                <Row key={o.id} order={o} meta={o.printState === "unconfirmed" ? "طباعة غير مؤكدة" : o.printState === "failed" ? "فشل الطباعة" : o.printState === "processing" ? "جارٍ الطباعة" : "بانتظار الطباعة"} actions={
                  <MiniBtn color="green" disabled={actingOrderId===o.id || o.printState === "processing"} onClick={async () => { await printOrderFromQueue(o.id, true); void refresh(); }}>إعادة/إكمال الطباعة</MiniBtn>
                } />
              ))}
            </Section>
          </div>
        </details>
      </div>
    </>
  );
}

function Section({ title, icon, empty, children }: { title: string; icon: React.ReactNode; empty: string; children: React.ReactNode }) {
  const items = Array.isArray(children) ? children : [children];
  const has = items.filter(Boolean).length > 0;
  return (
    <div>
      <div className="mb-1.5 flex items-center gap-2 text-[11px] font-bold text-zinc-300">{icon}{title}</div>
      <div className="space-y-1.5">
        {has ? children : <div className="rounded-xl bg-white/5 px-3 py-2 text-[11px] text-zinc-500">{empty}</div>}
      </div>
    </div>
  );
}

function Row({ order, meta, actions }: { order: AdminOrder; meta?: string; actions?: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-white/10 bg-white/5 px-3 py-2">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="truncate text-[12px] font-bold">#{order.orderNumber} — {order.customerName}</div>
          <div className="text-[10px] text-zinc-400">{fmtTime(order.createdAt)} · {order.total} ج.م {meta ? `· ${meta}` : ""}</div>
        </div>
      </div>
      {actions && <div className="mt-2 flex flex-wrap gap-1.5">{actions}</div>}
    </div>
  );
}

function MiniBtn({ children, onClick, disabled, color }: { children: React.ReactNode; onClick: () => void; disabled?: boolean; color: "green"|"red"|"zinc" }) {
  const cls = color === "green" ? "bg-emerald-600 hover:bg-emerald-500" : color === "red" ? "bg-red-600 hover:bg-red-500" : "bg-zinc-700 hover:bg-zinc-600";
  return <button type="button" disabled={disabled} onClick={onClick} className={`rounded-lg px-2.5 py-1.5 text-[10px] font-bold text-white disabled:opacity-60 ${cls}`}>{children}</button>;
}
