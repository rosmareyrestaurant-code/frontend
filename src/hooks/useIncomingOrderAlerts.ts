"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { AdminOrder } from "@/types/admin";
import { printOrderFromQueue } from "@/lib/print-queue-client";
import { NEW_ORDERS_EVENT } from "@/hooks/useNewOrders";
import {
  ALERT_RING_SECONDS,
  currentAlertWindow,
  type AlertWindowIndex,
} from "@/lib/incoming-order-alerts";

type InboxResponse = {
  incoming: AdminOrder[];
  unansweredExpired: AdminOrder[];
  rejected: AdminOrder[];
  reopened: AdminOrder[];
  acceptedPendingPrint: AdminOrder[];
  serverTime: string;
};

const POLL_MS = 10_000;
const CHANNEL = "rosemary-incoming-order-alerts";
const LEADER_KEY = "rosemary-incoming-order-alerts-leader";
const LEADER_TTL_MS = 15_000;

function getWindowAcked(order: AdminOrder, idx: AlertWindowIndex): boolean {
  const a = order.cashierAlert;
  const v = idx === 0 ? a?.window0At : idx === 1 ? a?.window10At : idx === 2 ? a?.window20At : a?.window30At;
  return !!v;
}

function currentWindowCandidate(order: AdminOrder, nowMs: number): AlertWindowIndex | null {
  const created = new Date(order.createdAt);
  if (Number.isNaN(created.getTime())) return null;
  const idx = currentAlertWindow(created, new Date(nowMs));
  if (idx === null) return null; // 30+ minutes: no new ring
  if (getWindowAcked(order, idx)) return null; // same window only once
  return idx;
}

type RingAudioHandle = { stop: () => void };

/**
 * نمط رنين مكالمة واردة: رنّة قصيرة → سكتة → رنّة ثانية → سكتة أطول، ويتكرر.
 * 0.9s رنين + 0.2s سكتة + 0.9s رنين + 1.0s سكتة = دورة 3.0 ثانية
 * (5 دورات خلال 15 ثانية كحد أقصى).
 * نغمة مزدوجة دافئة 440 + 480 Hz مع تذبذب خفيف 20 Hz (طابع هاتف أرضي)
 * بدون حدة، وكل العُقد تُوقف فورًا عبر المعاد stop().
 */
function playRingTone(ctx: AudioContext, durationSeconds: number): RingAudioHandle {
  const start = ctx.currentTime;
  const end = start + durationSeconds;

  const master = ctx.createGain();
  master.gain.setValueAtTime(0, start);
  master.connect(ctx.destination);

  // تذبذب خفيف يعطي طابع رنة الهاتف بدون صوت حاد
  const tremolo = ctx.createGain();
  tremolo.gain.value = 0.88;
  tremolo.connect(master);

  const lfo = ctx.createOscillator();
  const lfoGain = ctx.createGain();
  lfo.type = "sine";
  lfo.frequency.value = 20;
  lfoGain.gain.value = 0.12;
  lfo.connect(lfoGain);
  lfoGain.connect(tremolo.gain);

  const oscs: OscillatorNode[] = [];
  for (const freq of [440, 480]) {
    const osc = ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.value = freq;
    osc.connect(tremolo);
    osc.start(start);
    osc.stop(end);
    oscs.push(osc);
  }
  lfo.start(start);
  lfo.stop(end);

  const burst = (burstStart: number, length: number) => {
    if (burstStart >= end) return;
    const burstEnd = Math.min(burstStart + length, end);
    const peak = 0.35;
    master.gain.setValueAtTime(0, burstStart);
    master.gain.linearRampToValueAtTime(peak, burstStart + 0.02);
    master.gain.setValueAtTime(peak, Math.max(burstStart + 0.02, burstEnd - 0.05));
    master.gain.linearRampToValueAtTime(0, burstEnd);
  };

  const ring = 0.9;
  const shortGap = 0.2;
  const ringAgain = 0.9;
  const pause = 1.0;
  const cycle = ring + shortGap + ringAgain + pause;
  for (let t = start; t < end; t += cycle) {
    burst(t, ring);
    burst(t + ring + shortGap, ringAgain);
  }
  master.gain.setValueAtTime(0, end);

  let stopped = false;
  return {
    stop() {
      if (stopped) return;
      stopped = true;
      try {
        master.gain.cancelScheduledValues(ctx.currentTime);
        master.gain.setValueAtTime(0, ctx.currentTime);
      } catch { /* ignore */ }
      for (const node of [...oscs, lfo]) {
        try { node.stop(); } catch { /* ignore */ }
        try { node.disconnect(); } catch { /* ignore */ }
      }
      try {
        tremolo.disconnect();
        lfoGain.disconnect();
        master.disconnect();
      } catch { /* ignore */ }
    },
  };
}

export function useIncomingOrderAlerts(enabled: boolean) {
  const [data, setData] = useState<InboxResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [ringingOrderId, setRingingOrderId] = useState<string | null>(null);
  const [soundBlocked, setSoundBlocked] = useState(false);
  const [actingOrderId, setActingOrderId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const dataRef = useRef<InboxResponse | null>(null);
  const timerRef = useRef<number | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const ringAudioRef = useRef<RingAudioHandle | null>(null);
  const ringTimeoutRef = useRef<number | null>(null);
  const ringingRef = useRef<{ orderId: string; windowIndex: AlertWindowIndex } | null>(null);
  const leaderIdRef = useRef<string>(Math.random().toString(36).slice(2));
  const isLeaderRef = useRef(false);
  const channelRef = useRef<BroadcastChannel | null>(null);

  const setDataSafe = useCallback((next: InboxResponse) => {
    dataRef.current = next;
    setData(next);
  }, []);

  const fetchInbox = useCallback(async () => {
    if (!enabled) return;
    try {
      const res = await fetch("/api/admin/orders/inbox", { cache: "no-store" });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) return;
      setDataSafe(json.data as InboxResponse);
      setError(null);
    } catch {
      // no noisy state; polling will retry
    } finally {
      setLoading(false);
    }
  }, [enabled, setDataSafe]);

  const stopRing = useCallback(() => {
    // إيقاف فوري لكل الأصوات المجدولة (Oscillators + LFO) قبل أي شيء آخر
    ringAudioRef.current?.stop();
    ringAudioRef.current = null;
    ringingRef.current = null;
    setRingingOrderId(null);
    if (ringTimeoutRef.current) {
      window.clearTimeout(ringTimeoutRef.current);
      ringTimeoutRef.current = null;
    }
  }, []);

  const ensureAudio = useCallback(async () => {
    try {
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return null;
      if (!audioCtxRef.current) audioCtxRef.current = new Ctx();
      if (audioCtxRef.current.state === "suspended") await audioCtxRef.current.resume();
      return audioCtxRef.current;
    } catch {
      return null;
    }
  }, []);

  // leader election (simple)
  useEffect(() => {
    if (!enabled) return;
    const id = leaderIdRef.current;
    const readLeader = () => {
      try {
        const raw = localStorage.getItem(LEADER_KEY);
        if (!raw) return null;
        return JSON.parse(raw) as { id: string; at: number };
      } catch { return null; }
    };
    const writeLeader = () => {
      try { localStorage.setItem(LEADER_KEY, JSON.stringify({ id, at: Date.now() })); } catch {}
    };
    const claim = () => {
      const cur = readLeader();
      if (!cur || cur.id === id || Date.now() - cur.at > LEADER_TTL_MS) {
        writeLeader();
        isLeaderRef.current = true;
      } else {
        isLeaderRef.current = false;
      }
    };
    claim();
    const iv = window.setInterval(claim, 5000);
    const onStorage = (e: StorageEvent) => { if (e.key === LEADER_KEY) claim(); };
    window.addEventListener("storage", onStorage);
    try {
      const bc = new BroadcastChannel(CHANNEL);
      channelRef.current = bc;
      bc.onmessage = (ev) => {
        const msg = ev.data as { type?: string; id?: string };
        if (msg?.type === "ping" && msg.id !== id) {
          // another tab announced; re-evaluate
          claim();
        }
      };
      bc.postMessage({ type: "ping", id });
    } catch { /* no BC support */ }
    return () => {
      window.clearInterval(iv);
      window.removeEventListener("storage", onStorage);
      try { channelRef.current?.close(); } catch {}
      channelRef.current = null;
    };
  }, [enabled]);

  // polling
  useEffect(() => {
    if (!enabled) return;
    setLoading(true);
    void fetchInbox();
    timerRef.current = window.setInterval(() => { void fetchInbox(); }, POLL_MS);
    const onVis = () => { if (document.visibilityState === "visible") void fetchInbox(); };
    const onFocus = () => { void fetchInbox(); };
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("focus", onFocus);
    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("focus", onFocus);
    };
  }, [enabled, fetchInbox]);

  // ring decision
  useEffect(() => {
    if (!enabled) return;
    const inbox = data;
    if (!inbox) return;
    if (ringingRef.current) return;
    if (!isLeaderRef.current) return;

    const serverNow = new Date(inbox.serverTime).getTime();
    const effectiveNow = Number.isFinite(serverNow) ? serverNow : Date.now();

    const candidate = inbox.incoming
      .map((o) => ({ o, w: currentWindowCandidate(o, effectiveNow) }))
      .find((x) => x.w !== null);
    if (!candidate || candidate.w === null) return;

    const order = candidate.o;
    const windowIndex = candidate.w;
    ringingRef.current = { orderId: order.id, windowIndex };

    void (async () => {
      try {
        // Try to unlock/play audio before consuming the window. If blocked, keep
        // visual alert + order in queue and do NOT ack the window.
        const ctx = await ensureAudio();
        if (!ctx || ctx.state !== "running") {
          setSoundBlocked(true);
          setRingingOrderId(order.id);
          // Keep visual alert visible (no window consumed). Auto-clear local ring marker
          // so we can retry after user interaction/poll, without hiding the order.
          ringTimeoutRef.current = window.setTimeout(() => {
            stopRing();
            void fetchInbox();
          }, ALERT_RING_SECONDS * 1000);
          return;
        }

        const ackRes = await fetch("/api/admin/orders/inbox/ack-alert", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ orderId: order.id, windowIndex }),
        });
        const ackJson = await ackRes.json().catch(() => null);
        const granted = !!ackJson?.success && !!ackJson?.data?.granted;
        if (!granted) {
          ringingRef.current = null;
          void fetchInbox();
          return;
        }

        setSoundBlocked(false);
        setRingingOrderId(order.id);
        // أي رنة سابقة (لو وجدت) تُوقف فورًا قبل بدء رنة جديدة
        ringAudioRef.current?.stop();
        ringAudioRef.current = playRingTone(ctx, ALERT_RING_SECONDS);
        ringTimeoutRef.current = window.setTimeout(() => {
          stopRing();
          void fetchInbox();
        }, ALERT_RING_SECONDS * 1000);
      } catch {
        stopRing();
      }
    })();
  }, [enabled, data, ensureAudio, fetchInbox, stopRing]);

  useEffect(() => () => { stopRing(); try { audioCtxRef.current?.close(); } catch {} }, [stopRing]);

  const actDecision = useCallback(async (orderId: string, action: "accept" | "reject") => {
    setActingOrderId(orderId);
    setError(null);
    stopRing();
    try {
      const res = await fetch("/api/admin/orders/inbox/decision", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderId, action }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        setError(json?.error?.message ?? "تعذر تنفيذ العملية");
        await fetchInbox();
        return null;
      }
      const order = json.data as AdminOrder;
      await fetchInbox();
      window.dispatchEvent(new Event(NEW_ORDERS_EVENT));
      if (action === "accept") {
        // After atomic accept only: start printing through existing print queue.
        const result = await printOrderFromQueue(orderId, false);
        return { order, print: result };
      }
      return { order, print: null };
    } catch {
      setError("تعذر الاتصال بالخادم");
      return null;
    } finally {
      setActingOrderId(null);
    }
  }, [fetchInbox, stopRing]);

  const reopen = useCallback(async (orderId: string) => {
    setActingOrderId(orderId);
    setError(null);
    try {
      const res = await fetch("/api/admin/orders/inbox/reopen", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderId }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        setError(json?.error?.message ?? "تعذر إعادة فتح الطلب");
        await fetchInbox();
        return null;
      }
      await fetchInbox();
      window.dispatchEvent(new Event(NEW_ORDERS_EVENT));
      return json.data as AdminOrder;
    } catch {
      setError("تعذر الاتصال بالخادم");
      return null;
    } finally {
      setActingOrderId(null);
    }
  }, [fetchInbox]);

  const counts = useMemo(() => ({
    incoming: data?.incoming.length ?? 0,
    unanswered: data?.unansweredExpired.length ?? 0,
    rejected: data?.rejected.length ?? 0,
    reopened: data?.reopened.length ?? 0,
    acceptedPendingPrint: data?.acceptedPendingPrint.length ?? 0,
  }), [data]);

  return {
    data,
    loading,
    error,
    counts,
    ringingOrderId,
    soundBlocked,
    actingOrderId,
    refresh: fetchInbox,
    acceptAndPrint: (orderId: string) => actDecision(orderId, "accept"),
    reject: (orderId: string) => actDecision(orderId, "reject"),
    reopen,
    stopRing,
    primeAudio: ensureAudio,
  };
}
