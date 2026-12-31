"use client";

import Image from "next/image";
import Link from "next/link";
import {
  X,
  Plus,
  Minus,
  Trash2,
  ShoppingBag,
  TicketPercent,
  CheckCircle2,
  Truck,
  Banknote,
  User,
  Phone,
  MapPin,
  Loader2,
} from "lucide-react";
import { useShop } from "@/context/ShopContext";
import { cartItemPreview } from "@/lib/cart-pricing";
import { couponLabel } from "@/lib/coupon-discount";
import { useDeliveryQuote } from "@/hooks/useDeliveryQuote";
import { useDelivery } from "@/context/DeliveryContext";
import { isFreeDelivery } from "@/lib/free-delivery";
import {
  readCheckoutDraft,
  writeCheckoutDraft,
  clearCheckoutDraft,
} from "@/lib/clientStorage";
import { isOrderingClosedNow, ORDERING_CLOSED_MESSAGE } from "@/lib/cairo-date";
import { createTempOrderRef } from "@/lib/whatsapp-share";
import { useEffect, useMemo, useRef, useState } from "react";
import { CustomerInfo, FulfillmentType, PaymentMethod } from "@/types";
import PaymentMethodPicker, { PaymentConfig } from "./PaymentMethodPicker";
import { useStoreToast } from "@/components/common/StoreToast";

type Step = "cart" | "success";
type Field = "name" | "phone" | "address";

const emptyForm: CustomerInfo = { name: "", phone: "", address: "", notes: "" };
const EGY_PHONE = /^01[0125]\d{8}$/;

function normalizeArabic(value: string) {
  return value
    .trim()
    .toLowerCase()
    .replace(/[أإآ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .replace(/\s+/g, " ");
}

export default function CartDrawer() {
  const { showMessage } = useStoreToast();
  const {
    cart,
    isCartOpen,
    setIsCartOpen,
    removeFromCart,
    updateQuantity,
    clearCart,
    subtotal,
    couponDiscount,
    cartCoupon,
    applyCartCoupon,
    clearCartCoupon,
    cartCount,
    placeOrderAsync,
    setCurrentOrder,
  } = useShop();
  const { activeZones, selectedAreaId } = useDelivery();
  const baseQuote = useDeliveryQuote();

  const [fulfillmentType, setFulfillmentType] = useState<FulfillmentType>("delivery");
  const [step, setStep] = useState<Step>("cart");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [form, setForm] = useState<CustomerInfo>(() => {
    const draft = readCheckoutDraft();
    return {
      name: draft?.customer?.name ?? "",
      phone: draft?.customer?.phone ?? "",
      address: draft?.customer?.address ?? "",
      notes: "",
    };
  });
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  const [touched, setTouched] = useState<Partial<Record<Field, boolean>>>({});

  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>(() => readCheckoutDraft()?.payment?.method ?? "cash");
  const [proofUrl, setProofUrl] = useState(() => readCheckoutDraft()?.payment?.proofUrl ?? "");
  const [proofPublicId, setProofPublicId] = useState(() => readCheckoutDraft()?.payment?.proofPublicId ?? "");
  const [paymentConfig, setPaymentConfig] = useState<PaymentConfig>({
    vodafoneCashNumber: "",
    instapayAccount: "",
  });

  const [couponInput, setCouponInput] = useState("");
  const [couponLoading, setCouponLoading] = useState(false);
  const [couponMessage, setCouponMessage] = useState("");
  const [couponOk, setCouponOk] = useState(false);

  const [confirmedTotal, setConfirmedTotal] = useState(0);
  const [orderNumber, setOrderNumber] = useState("");
  const [orderRef] = useState(() => {
    const draft = readCheckoutDraft();
    if (draft?.orderRef) return draft.orderRef;
    // لا نولّد قيمة عشوائية أثناء الـ prerender (Date.now/Math.random) — فقط على المتصفح
    if (typeof window === "undefined") return "";
    const ref = createTempOrderRef();
    writeCheckoutDraft({
      customer: draft?.customer ?? emptyForm,
      payment: draft?.payment ?? { method: "cash", proofUrl: "", proofPublicId: "" },
      orderRef: ref,
      resumeReview: false,
    });
    return ref;
  });
  const [submitError, setSubmitError] = useState("");

  const contentRef = useRef<HTMLDivElement>(null);

  const closeDrawer = () => {
    if (isSubmitting) return;
    setIsCartOpen(false);
    setStep("cart");
    setSubmitError("");
  };

  // حفظ المسودة
  useEffect(() => {
    writeCheckoutDraft({
      customer: form,
      payment: { method: paymentMethod, proofUrl, proofPublicId },
      orderRef: orderRef || "",
      resumeReview: false,
    });
  }, [form, paymentMethod, proofUrl, proofPublicId, orderRef]);

  // إعدادات الدفع العامة
  useEffect(() => {
    let cancelled = false;
    fetch("/api/settings/public", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => {
        if (cancelled || !d?.success) return;
        setPaymentConfig({
          vodafoneCashNumber: d.data?.vodafoneCashNumber ?? "",
          instapayAccount: d.data?.instapayAccount ?? "",
        });
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  // مطابقة منطقة من نص العنوان + المنطقة المختارة مسبقاً
  const matchedAreaId = useMemo(() => {
    const txt = normalizeArabic(form.address);
    if (!txt) return "";
    const matched = activeZones.find((z) => {
      if (!z.isActive) return false;
      const name = normalizeArabic(z.name);
      return !!name && txt.includes(name);
    });
    return matched?.id ?? "";
  }, [form.address, activeZones]);

  const effectiveAreaId = matchedAreaId || selectedAreaId || "";
  const effectiveZone = activeZones.find((z) => z.id === effectiveAreaId) ?? null;

  const quote = useMemo(() => {
    if (fulfillmentType === "pickup") {
      return { isFree: false, amount: 0, pickup: true as const };
    }
    const day = baseQuote.day;
    const isFree = isFreeDelivery({
      zones: activeZones,
      customer: effectiveAreaId ? { areaId: effectiveAreaId } : null,
      globalDays: baseQuote.globalDays,
      day,
    });
    return { isFree, amount: isFree ? 0 : baseQuote.fee, pickup: false as const };
  }, [fulfillmentType, activeZones, effectiveAreaId, baseQuote.globalDays, baseQuote.day, baseQuote.fee]);

  // الاستلام من الفرع = بدون توصيل. التوصيل يظهر "يحدد لاحقاً" إلا حالات التوصيل المجاني.
  const deliveryFee = fulfillmentType === "pickup" ? 0 : quote.isFree ? 0 : 0;
  const total = Math.max(0, subtotal - couponDiscount) + deliveryFee;

  const set = (key: Field) => (e: React.ChangeEvent<HTMLInputElement>) => {
    const v = e.target.value;
    setForm((p) => ({ ...p, [key]: v }));
    if (touched[key]) validateField(key, v);
  };
  const blur = (key: Field) => () => {
    setTouched((p) => ({ ...p, [key]: true }));
    validateField(key, form[key] ?? "");
  };

  const validateField = (key: Field, value: string): string => {
    let msg = "";
    if (key === "name" && !value.trim()) msg = "الاسم مطلوب";
    else if (key === "name" && value.trim().length < 2) msg = "الاسم يجب أن يكون حرفين على الأقل";
    else if (key === "phone" && !value.trim()) msg = "رقم الهاتف مطلوب";
    else if (key === "phone" && !EGY_PHONE.test(value.trim())) msg = "رقم مصري غير صحيح (01xxxxxxxxx)";
    else if (key === "address" && fulfillmentType === "delivery" && !value.trim()) msg = "العنوان مطلوب للتوصيل";
    setErrors((p) => ({ ...p, [key]: msg }));
    return msg;
  };

  const validate = (): boolean => {
    const e: Partial<Record<Field, string>> = {};
    if (!form.name.trim()) e.name = "الاسم مطلوب";
    else if (form.name.trim().length < 2) e.name = "الاسم يجب أن يكون حرفين على الأقل";
    if (!form.phone.trim()) e.phone = "رقم الهاتف مطلوب";
    else if (!EGY_PHONE.test(form.phone.trim())) e.phone = "رقم مصري غير صحيح (01xxxxxxxxx)";
    if (fulfillmentType === "delivery" && !form.address.trim()) e.address = "العنوان مطلوب للتوصيل";
    setErrors(e);
    setTouched({ name: true, phone: true, address: true });
    return Object.keys(e).length === 0;
  };

  const scrollToTop = () => contentRef.current?.scrollTo({ top: 0, behavior: "smooth" });

  const handleConfirm = async () => {
    setSubmitError("");
    if (cart.length === 0) {
      setSubmitError("السلة فارغة. أضف منتجات أولاً.");
      return;
    }
    if (isOrderingClosedNow()) {
      setSubmitError(ORDERING_CLOSED_MESSAGE);
      return;
    }
    if (!validate()) {
      scrollToTop();
      return;
    }
    if ((paymentMethod === "vodafone_cash" || paymentMethod === "instapay") && !proofUrl) {
      setSubmitError("لازم ترفع صورة إثبات التحويل الأول قبل تأكيد الطلب.");
      return;
    }

    setIsSubmitting(true);
    try {
      const customer: CustomerInfo = {
        name: form.name.trim(),
        phone: form.phone.trim(),
        address: fulfillmentType === "pickup" ? (form.address.trim() || "استلام من الفرع") : form.address.trim(),
        notes: "",
        ...(fulfillmentType === "delivery" && effectiveZone ? { areaId: effectiveZone.id, areaName: effectiveZone.name } : {}),
      };
      const result = await placeOrderAsync(customer, {
        method: paymentMethod,
        proofUrl: proofUrl || undefined,
        proofPublicId: proofPublicId || undefined,
        fulfillmentType,
      });
      setCurrentOrder(result.order);
      setOrderNumber(result.orderNumber);
      setConfirmedTotal(result.order.total);

      clearCheckoutDraft();
      window.dispatchEvent(new Event("rozmaly:checkout-success"));
      scrollToTop();
      setStep("success");
    } catch (err) {
      console.error("[CartDrawer]", err);
      const msg = err instanceof Error ? err.message : "حصل خطأ أثناء إرسال الطلب. حاول مرة أخرى.";
      setSubmitError(msg);
      showMessage(msg, "error");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleApplyCoupon = async () => {
    const typed = couponInput.trim().toUpperCase();
    if (!typed) {
      clearCartCoupon();
      setCouponMessage("");
      setCouponOk(false);
      return;
    }
    setCouponLoading(true);
    const result = await applyCartCoupon(typed);
    setCouponLoading(false);
    setCouponOk(result.ok);
    setCouponMessage(result.message);
    if (result.ok) setCouponInput(typed);
  };

  const inputCls = (key: Field) =>
    `w-full rounded-xl border bg-[var(--color-surface)] px-4 py-3 pr-11 text-sm text-white placeholder:text-[var(--color-text-muted)] outline-none transition-all ${
      errors[key]
        ? "border-red-500/60 focus:border-red-500"
        : "border-[var(--color-border)] focus:border-[var(--color-primary)]/70"
    }`;

  const needsProof = paymentMethod === "vodafone_cash" || paymentMethod === "instapay";
  const confirmDisabled = isSubmitting || cart.length === 0 || (needsProof && !proofUrl);

  if (!isCartOpen) return null;

  return (
    <>
      {/* Drawer — موبايل: من الأسفل (bottom sheet) | ديسكتوب: من الشمال، بدون حاجب أو قفل للصفحة */}
      <div
        className="fixed bottom-0 left-0 right-0 z-[70] flex h-[82dvh] max-h-[82dvh] flex-col rounded-t-[22px] border-t border-[var(--color-border)] bg-[var(--color-surface-elevated)] shadow-2xl shadow-black/60 overscroll-contain overflow-hidden sm:top-0 sm:bottom-auto sm:right-auto sm:h-[100dvh] sm:max-h-none sm:w-[420px] sm:max-w-md sm:rounded-none sm:border-r sm:border-t-0"
        dir="rtl"
      >
        {/* مؤشر السحب للموبايل */}
        <div className="mx-auto mt-2 h-1 w-10 shrink-0 rounded-full bg-[var(--color-border)] sm:hidden" />
        {/* Header */}
        <div className="shrink-0 border-b border-[var(--color-border)] bg-[var(--color-surface-elevated)]">
          <div className="flex items-center justify-between px-5 py-4">
            <div className="min-w-0 flex-1">
              <h2 className="text-lg font-bold text-white">
                {step === "cart" ? "سلة طلباتك" : "تم تأكيد الطلب!"}
              </h2>
              {step === "cart" && (
                <p className="text-xs text-[var(--color-text-muted)] mt-0.5">
                  {cartCount > 0 ? `${cartCount} وجبة — راجع الطلب وأكّد بياناتك` : "السلة فارغة"}
                </p>
              )}
            </div>

            {step === "cart" && cart.length > 0 && (
              <button
                onClick={() => {
                  clearCart();
                  setCouponInput("");
                  setCouponMessage("");
                  setCouponOk(false);
                }}
                className="ml-3 text-xs text-[var(--color-text-muted)] hover:text-[var(--color-danger)] transition-colors"
              >
                مسح الكل
              </button>
            )}
            <button
              onClick={closeDrawer}
              className="mr-2 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--color-surface)] text-[var(--color-text-secondary)] transition-colors hover:bg-[var(--color-border)] hover:text-white"
              aria-label="إغلاق"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Content */}
        <div ref={contentRef} className="flex-1 overflow-y-auto px-5 py-5">

          {/* ── CART + CHECKOUT (single step) ── */}
          {step === "cart" && (
            <>
              {cart.length === 0 ? (
                <div className="flex h-full flex-col items-center justify-center gap-4 py-16 text-center">
                  <div className="flex h-20 w-20 items-center justify-center rounded-2xl bg-[var(--color-surface)] text-[var(--color-text-muted)]">
                    <ShoppingBag className="h-10 w-10" />
                  </div>
                  <div>
                    <p className="font-bold text-white">السلة فاضية</p>
                    <p className="mt-1 text-sm text-[var(--color-text-muted)]">ابدأ وأضف منتجاتك الآن!</p>
                  </div>
                  <Link
                    href="/menu"
                    onClick={() => setIsCartOpen(false)}
                    className="mt-2 rounded-xl bg-[var(--color-primary)] px-6 py-2.5 text-sm font-bold text-white transition-colors hover:bg-[var(--color-primary-hover)]"
                  >
                    تصفح الوجبات
                  </Link>
                </div>
              ) : (
                <div className="space-y-5">

                  {/* عناصر السلة */}
                  <ul className="space-y-3">
                    {cart.map((item, index) => {
                      const preview = cartItemPreview(item);
                      const itemKey = `${item.product.id}-${item.sizeId ?? ""}-${(item.addonIds ?? []).join(",")}-${item.notes ?? ""}-${index}`;
                      const lineTotal = preview.payable;
                      return (
                        <li
                          key={itemKey}
                          className="flex gap-3 rounded-xl border border-[var(--color-border)] bg-[var(--color-page-background)] p-3"
                        >
                          <div className="relative h-20 w-20 shrink-0 overflow-hidden rounded-lg bg-[var(--color-surface)]">
                            <Image
                              src={item.product.image || "/images/logo-rosemary-green.png"}
                              alt={item.product.name}
                              fill
                              className="object-cover"
                              sizes="80px"
                            />
                          </div>
                          <div className="flex flex-1 flex-col justify-between gap-2">
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <h4 className="text-sm font-bold text-white line-clamp-1">{item.product.name}</h4>
                                <p className="mt-0.5 text-[11px] text-[var(--color-text-muted)]">
                                  {item.product.price} ج.م
                                </p>
                              </div>
                              <button
                                onClick={() => removeFromCart(item.product.id)}
                                className="shrink-0 text-[var(--color-text-muted)] transition-colors hover:text-[var(--color-danger)]"
                                aria-label="حذف"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </div>
                            <div className="flex items-center justify-between">
                              <div className="flex items-center gap-2 rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] px-1 py-0.5">
                                <button
                                  onClick={() => updateQuantity(item.product.id, -1)}
                                  className="flex h-6 w-6 items-center justify-center rounded text-[var(--color-text-secondary)] hover:text-white"
                                  aria-label="تقليل"
                                >
                                  <Minus className="h-3 w-3" />
                                </button>
                                <span className="w-5 text-center text-xs font-bold text-white">{item.quantity}</span>
                                <button
                                  onClick={() => updateQuantity(item.product.id, 1)}
                                  className="flex h-6 w-6 items-center justify-center rounded text-[var(--color-text-secondary)] hover:text-white"
                                  aria-label="زيادة"
                                >
                                  <Plus className="h-3 w-3" />
                                </button>
                              </div>
                              <span className="text-sm font-black text-[var(--color-primary)]">
                                {lineTotal} ج.م
                              </span>
                            </div>
                          </div>
                        </li>
                      );
                    })}
                  </ul>

                  {/* كود الخصم على السلة */}
                  <div className="rounded-2xl border border-[var(--color-border)] bg-[var(--color-page-background)] p-4 space-y-2">
                    <label
                      htmlFor="cart-coupon"
                      className="flex items-center gap-1.5 text-xs font-bold text-[var(--color-text-secondary)]"
                    >
                      <TicketPercent className="h-3.5 w-3.5 text-[var(--color-primary)]" />
                      كود الخصم (اختياري)
                    </label>
                    <div className="flex gap-2">
                      <input
                        id="cart-coupon"
                        value={couponInput}
                        onChange={(e) => {
                          setCouponInput(e.target.value.toUpperCase());
                          setCouponMessage("");
                        }}
                        dir="ltr"
                        maxLength={30}
                        placeholder="اكتب كود الخصم"
                        className="min-w-0 flex-1 rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] px-3 py-2.5 text-sm font-bold uppercase tracking-wider text-white placeholder:text-[var(--color-text-muted)] placeholder:normal-case placeholder:tracking-normal focus:border-[var(--color-primary)] focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={handleApplyCoupon}
                        disabled={couponLoading}
                        className="shrink-0 rounded-xl border border-[var(--color-primary-border)] bg-[var(--color-primary)] px-4 py-2.5 text-xs font-bold text-white transition-opacity hover:opacity-90 disabled:opacity-60"
                      >
                        {couponLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : "تطبيق"}
                      </button>
                    </div>
                    {cartCoupon && (
                      <div className="flex items-center justify-between rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1.5 text-[11px] font-bold text-emerald-300">
                        <span>
                          كود {cartCoupon.code} — خصم {couponLabel(cartCoupon)}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            clearCartCoupon();
                            setCouponInput("");
                            setCouponMessage("");
                          }}
                          className="text-[10px] underline underline-offset-2 hover:text-white"
                        >
                          إزالة
                        </button>
                      </div>
                    )}
                    {couponMessage && (
                      <p className={`text-[10px] font-semibold ${couponOk ? "text-emerald-400" : "text-red-400"}`}>
                        {couponMessage}
                      </p>
                    )}
                  </div>

                  {/* الإجمالي */}
                  <div className="rounded-2xl border border-[var(--color-border)] bg-[var(--color-page-background)] p-4 space-y-2">
                    <div className="flex items-center justify-between text-sm text-[var(--color-text-secondary)]">
                      <span>المجموع الفرعي</span>
                      <span className="font-bold text-white">{subtotal} ج.م</span>
                    </div>
                    {couponDiscount > 0 && (
                      <div className="flex items-center justify-between text-sm text-emerald-400">
                        <span>
                          خصم الكوبون{cartCoupon?.code ? ` (${cartCoupon.code})` : ""}
                        </span>
                        <span className="font-bold">-{couponDiscount} ج.م</span>
                      </div>
                    )}
                    <div className="flex items-center justify-between text-sm text-[var(--color-text-secondary)]">
                      <span className="flex items-center gap-1.5">
                        <Truck className="h-3.5 w-3.5" /> رسوم التوصيل
                      </span>
                      <span className={`font-bold ${quote.isFree || fulfillmentType === "pickup" ? "text-emerald-400" : "text-white"}`}>
                        {fulfillmentType === "pickup" ? "بدون توصيل (تيك آوي)" : quote.isFree ? "توصيل مجاني" : "يحدد لاحقاً"}
                      </span>
                    </div>
                    <div className="flex items-center justify-between border-t border-[var(--color-border)] pt-3 text-base font-black">
                      <span className="text-white">الإجمالي</span>
                      <span className="text-[var(--color-primary)]">{total} ج.م</span>
                    </div>
                    {quote.isFree && (
                      <p className="text-[11px] text-emerald-400/90">تم تطبيق التوصيل المجاني للمنطقة/اليوم المحدد.</p>
                    )}
                  </div>

                  {/* نوع الاستلام */}
                  <div className="rounded-2xl border border-[var(--color-border)] bg-[var(--color-page-background)] p-4 space-y-3">
                    <h3 className="text-sm font-bold text-white">طريقة الاستلام</h3>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setFulfillmentType("delivery");
                          setErrors((p) => ({ ...p, address: "" }));
                        }}
                        className={`rounded-xl border px-3 py-3 text-[13px] font-bold transition-colors ${
                          fulfillmentType === "delivery"
                            ? "border-[var(--color-primary)] bg-[var(--color-primary)]/12 text-[var(--color-primary)]"
                            : "border-[var(--color-border)] bg-[var(--color-surface)] text-[var(--color-text-secondary)] hover:bg-[var(--color-surface-hover)]"
                        }`}
                      >
                        توصيل
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setFulfillmentType("pickup");
                          setErrors((p) => ({ ...p, address: "" }));
                        }}
                        className={`rounded-xl border px-3 py-3 text-[13px] font-bold transition-colors ${
                          fulfillmentType === "pickup"
                            ? "border-[var(--color-primary)] bg-[var(--color-primary)]/12 text-[var(--color-primary)]"
                            : "border-[var(--color-border)] bg-[var(--color-surface)] text-[var(--color-text-secondary)] hover:bg-[var(--color-surface-hover)]"
                        }`}
                      >
                        تيك آوي (استلام من الفرع)
                      </button>
                    </div>
                    {fulfillmentType === "pickup" && (
                      <p className="text-[11px] text-emerald-400/90">استلام من الفرع — بدون رسوم توصيل.</p>
                    )}
                  </div>

                  {/* بيانات العميل */}
                  <div className="rounded-2xl border border-[var(--color-border)] bg-[var(--color-page-background)] p-4 space-y-3">
                    <h3 className="text-sm font-bold text-white">{fulfillmentType === "pickup" ? "بيانات العميل" : "بيانات التوصيل"}</h3>

                    <div>
                      <label className="mb-1.5 block text-xs font-semibold text-[var(--color-text-secondary)]">
                        الاسم الكامل <span className="text-[var(--color-primary)]">*</span>
                      </label>
                      <div className="relative">
                        <User className="absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--color-text-muted)]" />
                        <input
                          type="text"
                          value={form.name}
                          onChange={set("name")}
                          onBlur={blur("name")}
                          placeholder="مثال: محمد أحمد"
                          autoComplete="name"
                          className={inputCls("name")}
                        />
                      </div>
                      {errors.name && <p className="mt-1 text-[11px] text-red-400">{errors.name}</p>}
                    </div>

                    <div>
                      <label className="mb-1.5 block text-xs font-semibold text-[var(--color-text-secondary)]">
                        رقم الهاتف <span className="text-[var(--color-primary)]">*</span>
                      </label>
                      <div className="relative">
                        <Phone className="absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--color-text-muted)]" />
                        <input
                          type="tel"
                          value={form.phone}
                          onChange={set("phone")}
                          onBlur={blur("phone")}
                          placeholder="01xxxxxxxxx"
                          autoComplete="tel"
                          inputMode="numeric"
                          dir="ltr"
                          className={`${inputCls("phone")} text-right`}
                        />
                      </div>
                      {errors.phone && <p className="mt-1 text-[11px] text-red-400">{errors.phone}</p>}
                    </div>

                    {fulfillmentType === "delivery" ? (
                      <div>
                        <label className="mb-1.5 block text-xs font-semibold text-[var(--color-text-secondary)]">
                          العنوان <span className="text-[var(--color-primary)]">*</span>
                        </label>
                        <div className="relative">
                          <MapPin className="absolute right-3.5 top-3.5 h-4 w-4 text-[var(--color-text-muted)]" />
                          <input
                            type="text"
                            value={form.address}
                            onChange={set("address")}
                            onBlur={blur("address")}
                            placeholder="اكتب العنوان"
                            autoComplete="street-address"
                            className={inputCls("address")}
                          />
                        </div>
                        {errors.address && <p className="mt-1 text-[11px] text-red-400">{errors.address}</p>}
                        {effectiveZone && (
                          <p className="mt-1.5 text-[11px] text-emerald-400">
                            المنطقة: {effectiveZone.name}
                          </p>
                        )}
                      </div>
                    ) : (
                      <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/10 px-3 py-3 text-[12px] font-semibold text-emerald-400">
                        الاستلام من الفرع (تيك آوي) — لا حاجة لعنوان التوصيل.
                      </div>
                    )}
                  </div>

                  {/* طريقة الدفع */}
                  <div className="rounded-2xl border border-[var(--color-border)] bg-[var(--color-page-background)] p-4">
                    <PaymentMethodPicker
                      method={paymentMethod}
                      onMethodChange={(m) => {
                        setPaymentMethod(m);
                        setSubmitError("");
                      }}
                      proofUrl={proofUrl}
                      onProofChange={(url, publicId) => {
                        setProofUrl(url);
                        setProofPublicId(publicId);
                        if (url) setSubmitError("");
                      }}
                      config={paymentConfig}
                      showMessage={showMessage}
                      share={{
                        customerName: form.name || "عميل",
                        customerPhone: form.phone || "",
                        orderRef: orderRef || "قيد التأكيد",
                        amount: total,
                        whatsappNumber: paymentConfig.vodafoneCashNumber || "201030335920",
                        onShareStarted: () => showMessage("تم تجهيز صورة إثبات التحويل على واتساب. لو فضلت في المعرض على الموبايل، اختارها من المعرض وأرسلها.", "info"),
                      }}
                    />
                  </div>

                  {submitError && (
                    <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300">
                      {submitError}
                    </div>
                  )}

                  <p className="text-[11px] text-center text-[var(--color-text-muted)]">
                    بالضغط على تأكيد الطلب أنت توافق على إتمام الطلب بالبيانات المدخلة.
                  </p>
                </div>
              )}
            </>
          )}

          {/* ── SUCCESS ── */}
          {step === "success" && (
            <div className="flex flex-col items-center justify-center gap-5 py-10 text-center min-h-full">
              <div className="relative">
                <div className="absolute inset-0 rounded-full bg-emerald-500/20 animate-ping" style={{ animationDuration: "1.5s" }} />
                <div className="relative flex h-24 w-24 items-center justify-center rounded-full bg-emerald-500/15 border-2 border-emerald-500/40 text-emerald-400">
                  <CheckCircle2 className="h-12 w-12" />
                </div>
              </div>

              <div className="space-y-2">
                <h3 className="text-2xl font-black text-white">تم استلام طلبك!</h3>
                <p className="text-sm text-[var(--color-text-muted)] leading-relaxed max-w-xs mx-auto">
                  شكراً ليك! طلبك وصل للمطبخ وهنجهزه بأسرع وقت.
                </p>
              </div>

              {orderNumber && (
                <div className="w-full rounded-2xl border border-[var(--color-primary-border)] bg-[var(--color-primary-soft)] px-4 py-3">
                  <p className="text-[11px] text-[var(--color-text-muted)] mb-1">رقم الطلب</p>
                  <p className="text-base font-black text-[var(--color-primary)] font-mono tracking-widest">#{orderNumber}</p>
                </div>
              )}

              <div className="w-full rounded-2xl border border-[var(--color-border)] bg-[var(--color-page-background)] p-4 space-y-3 text-right">
                <div className="flex justify-between text-sm">
                  <span className="text-[var(--color-text-muted)]">الإجمالي</span>
                  <span className="font-black text-[var(--color-primary)]">{confirmedTotal} ج.م</span>
                </div>
                <div className="flex justify-between text-sm">
                  <span className="text-[var(--color-text-muted)]">نوع الاستلام</span>
                  <span className="font-bold text-[var(--color-text-secondary)]">
                    {fulfillmentType === "pickup" ? "تيك آوي (استلام من الفرع)" : "توصيل"}
                  </span>
                </div>
                <div className="flex justify-between text-sm">
                  <span className="text-[var(--color-text-muted)]">رسوم التوصيل</span>
                  <span className={`font-bold ${quote.isFree || fulfillmentType === "pickup" ? "text-emerald-400" : "text-[var(--color-text-secondary)]"}`}>
                    {fulfillmentType === "pickup" ? "بدون توصيل" : quote.isFree ? "توصيل مجاني" : "يحدد لاحقاً"}
                  </span>
                </div>
                <div className="flex justify-between text-sm">
                  <span className="text-[var(--color-text-muted)]">الدفع</span>
                  <span className="font-bold text-[var(--color-text-secondary)] flex items-center gap-1.5">
                    <Banknote className="h-3.5 w-3.5" />
                    {paymentMethod === "cash" ? "كاش عند الاستلام" : paymentMethod === "vodafone_cash" ? "فودافون كاش" : "InstaPay"}
                  </span>
                </div>
              </div>

            </div>
          )}
        </div>

        {/* Footer confirm button (only in cart step with items) */}
        {step === "cart" && cart.length > 0 && (
          <div className="shrink-0 border-t border-[var(--color-border)] bg-[var(--color-surface-elevated)] px-5 py-4 space-y-3">
            {isOrderingClosedNow() && (
              <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-200 text-center">
                {ORDERING_CLOSED_MESSAGE}
              </div>
            )}
            <button
              onClick={handleConfirm}
              disabled={confirmDisabled}
              className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[var(--color-primary)] px-6 py-4 text-sm font-bold text-white shadow-lg shadow-[var(--color-primary)]/20 transition-all hover:bg-[var(--color-primary-hover)] hover:shadow-[var(--color-primary)]/40 active:scale-[0.98] disabled:opacity-60 disabled:cursor-not-allowed"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>جاري تأكيد الطلب...</span>
                </>
              ) : (
                <>
                  <span>تأكيد الطلب</span>
                  <span className="font-black">{total} ج.م</span>
                </>
              )}
            </button>
            {needsProof && !proofUrl && (
              <p className="text-[11px] text-amber-300 text-center">ارفع صورة إثبات التحويل أولاً لتفعيل التأكيد.</p>
            )}
            <p className="text-center text-[11px] text-[var(--color-text-muted)]">
              الدفع كاش / محفظة / InstaPay — حسب اختيارك
            </p>
          </div>
        )}
      </div>
    </>
  );
}
