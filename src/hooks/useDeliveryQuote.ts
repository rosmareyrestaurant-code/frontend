"use client";

import { useCallback, useEffect, useState } from "react";
import { useDelivery } from "@/context/DeliveryContext";
import {
  deliveryFeeLabel,
  isFreeDelivery,
  resolveFreeDelivery,
  type FreeDeliveryCustomer,
} from "@/lib/free-delivery";
import { DELIVERY_DAYS, type DeliveryDayKey } from "@/types/delivery";

interface QuoteSettings {
  fee: number;
  globalDays: DeliveryDayKey[];
}

function isDayKey(value: unknown): value is DeliveryDayKey {
  return typeof value === "string" && DELIVERY_DAYS.some((d) => d.key === value);
}

/**
 * عرض رسوم التوصيل في السلة — نفس قاعدة lib/free-delivery.ts المستخدمة في السيرفر.
 * لسهولة الاستخدام في خطوة المراجعة بنرجّع دالة تفحص عميل محدد كمان.
 */
export function useDeliveryQuote() {
  const { activeZones, selectedAreaId } = useDelivery();
  const [settings, setSettings] = useState<QuoteSettings>({
    fee: 0,
    globalDays: [],
  });

  useEffect(() => {
    let cancelled = false;
    fetch("/api/settings/public", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => {
        if (!cancelled && d.success) {
          const data = d.data as {
            deliveryFee?: number;
            freeDeliveryDays?: unknown;
          };
          setSettings({
            fee: Number(data.deliveryFee) || 0,
            globalDays: Array.isArray(data.freeDeliveryDays)
              ? data.freeDeliveryDays.filter(isDayKey)
              : [],
          });
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const quote = resolveFreeDelivery({
    zones: activeZones,
    customer: selectedAreaId ? { areaId: selectedAreaId } : null,
    globalDays: settings.globalDays,
  });

  const isFreeForCustomer = useCallback(
    (customer?: FreeDeliveryCustomer | null) =>
      isFreeDelivery({
        zones: activeZones,
        customer,
        globalDays: settings.globalDays,
      }),
    [activeZones, settings.globalDays],
  );

  return {
    isFree: quote.isFree,
    reason: quote.reason,
    day: quote.day,
    zone: quote.zone,
    amount: quote.isFree ? 0 : settings.fee,
    label: deliveryFeeLabel(quote.isFree, settings.fee),
    fee: settings.fee,
    globalDays: settings.globalDays,
    isFreeForCustomer,
  };
}
