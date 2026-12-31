"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import {
  Search, Phone, MapPin, ShoppingBag, Plus, Minus, Trash2, Pencil,
  X, Loader2, Package, User, StickyNote, Copy, Check,
} from "lucide-react";
import { useToast } from "@/components/admin/shared/Toast";
import { Modal } from "@/components/admin/shared/Modal";
import { EmptyState } from "@/components/admin/shared/EmptyState";
import { Pagination } from "@/components/admin/shared/Pagination";
import { getCairoDayKey } from "@/lib/cairo-date";
import { isFreeDelivery, deliveryFeeLabel } from "@/lib/free-delivery";
import type { AdminProduct, AdminProductSize, AdminProductAddon } from "@/types/admin";
import type { DeliveryZone } from "@/types/delivery";

type Category = { id: string; nameAr: string; nameEn: string; slug: string; sortOrder: number };
type Bootstrap = {
  products: AdminProduct[];
  categories: Category[];
  deliveryZones: DeliveryZone[];
  settings: {
    deliveryFee: number;
    minimumOrder: number;
    freeDeliveryDays: DeliveryZone["days"];
    vodafoneCashNumber: string;
    instapayAccount: string;
  };
};

type CartLine = {
  lineId: string;
  productId: string;
  productName: string;
  productImage: string;
  basePrice: number;
  quantity: number;
  sizeId?: string;
  sizeName?: string;
  sizePrice?: number;
  addons: { id: string; name: string; price: number }[];
  notes?: string;
  unitPrice: number;
  lineTotal: number;
};

type CustomerForm = {
  name: string;
  phone: string;
  address: string;
  notes: string;
  fulfillmentType: "delivery" | "pickup";
  paymentMethod: "cash" | "vodafone_cash" | "instapay";
};

const MENU_PAGE_SIZE = 12;

const EMPTY_CUSTOMER: CustomerForm = {
  name: "",
  phone: "",
  address: "",
  notes: "",
  fulfillmentType: "delivery",
  paymentMethod: "cash",
};

function uid() {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return `ph_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

function money(n: number) {
  return `${n} ج.م`;
}

function computeUnitPrice(product: AdminProduct, sizeId?: string, addonIds: string[] = []) {
  const size = sizeId ? (product.sizes ?? []).find((s) => s.id === sizeId) : undefined;
  const base = size ? size.price : product.price;
  const addonsTotal = addonIds.reduce((sum, id) => {
    const addon = (product.addons ?? []).find((a) => a.id === id);
    return sum + (addon?.price ?? 0);
  }, 0);
  return base + addonsTotal;
}

function makeLine(product: AdminProduct, opts: { quantity: number; sizeId?: string; addonIds: string[]; notes?: string }): CartLine {
  const size = opts.sizeId ? (product.sizes ?? []).find((s) => s.id === opts.sizeId) : undefined;
  const addons = opts.addonIds
    .map((id) => (product.addons ?? []).find((a) => a.id === id))
    .filter((a): a is AdminProductAddon => !!a)
    .map((a) => ({ id: a.id, name: a.name, price: a.price }));
  const unitPrice = computeUnitPrice(product, opts.sizeId, opts.addonIds);
  const quantity = Math.max(1, Math.min(99, opts.quantity || 1));
  return {
    lineId: uid(),
    productId: product.id,
    productName: product.name,
    productImage: product.image,
    basePrice: product.price,
    quantity,
    sizeId: size?.id,
    sizeName: size?.name,
    sizePrice: size?.price,
    addons,
    notes: opts.notes?.trim() || undefined,
    unitPrice,
    lineTotal: unitPrice * quantity,
  };
}

export default function PhoneOrderPage() {
  const { showToast } = useToast();
  const [data, setData] = useState<Bootstrap | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState("");
  const [activeCategory, setActiveCategory] = useState("all");
  const [menuPage, setMenuPage] = useState(1);
  const menuScrollRef = useRef<HTMLDivElement>(null);

  const [cart, setCart] = useState<CartLine[]>([]);
  const [customer, setCustomer] = useState<CustomerForm>(EMPTY_CUSTOMER);
  const [clientOrderId, setClientOrderId] = useState(() => uid());
  const [submitting, setSubmitting] = useState(false);
  const [copiedAccount, setCopiedAccount] = useState("");

  // config modal
  const [configProduct, setConfigProduct] = useState<AdminProduct | null>(null);
  const [editingLineId, setEditingLineId] = useState<string | null>(null);
  const [cfgSizeId, setCfgSizeId] = useState<string>("");
  const [cfgAddonIds, setCfgAddonIds] = useState<string[]>([]);
  const [cfgQty, setCfgQty] = useState(1);
  const [cfgNotes, setCfgNotes] = useState("");

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        setLoading(true);
        const res = await fetch("/api/admin/phone-orders/bootstrap", { cache: "no-store" });
        const json = await res.json();
        if (!res.ok || !json.success) throw new Error(json.error?.message || "فشل تحميل البيانات");
        if (mounted) setData(json.data as Bootstrap);
      } catch (e) {
        if (mounted) setError(e instanceof Error ? e.message : "فشل تحميل البيانات");
      } finally {
        if (mounted) setLoading(false);
      }
    })();
    return () => { mounted = false; };
  }, []);

  const categories = data?.categories ?? [];
  const products = data?.products ?? [];
  const zones = data?.deliveryZones ?? [];
  const settings = data?.settings;

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (activeCategory !== "all" && p.category !== activeCategory) return false;
      if (!q) return true;
      return p.name.toLowerCase().includes(q) || (p.nameEn ?? "").toLowerCase().includes(q);
    });
  }, [products, search, activeCategory]);

  const menuTotalPages = Math.max(1, Math.ceil(filteredProducts.length / MENU_PAGE_SIZE));
  const currentMenuPage = Math.min(menuPage, menuTotalPages);
  const pageProducts = useMemo(
    () => filteredProducts.slice((currentMenuPage - 1) * MENU_PAGE_SIZE, currentMenuPage * MENU_PAGE_SIZE),
    [filteredProducts, currentMenuPage],
  );

  const subtotal = useMemo(() => cart.reduce((s, l) => s + l.lineTotal, 0), [cart]);
  const discount = 0; // الخصومات (الكوبونات) تُحسب/تُتحقق على السيرفر عند التأكيد
  const cairoDay = getCairoDayKey();
  const freeDelivery = useMemo(() => {
    if (!settings) return false;
    return isFreeDelivery({
      zones,
      customer: null,
      globalDays: settings.freeDeliveryDays,
      day: cairoDay,
    });
  }, [settings, zones, cairoDay]);
  const isPickup = customer.fulfillmentType === "pickup";
  const deliveryFee = isPickup ? 0 : freeDelivery ? 0 : (settings?.deliveryFee ?? 0);
  const total = Math.max(0, subtotal - discount) + deliveryFee;
  const minOrder = settings?.minimumOrder ?? 0;
  const belowMin = subtotal > 0 && subtotal < minOrder;

  // رقم التحويل لإعدادات المتجر عند اختيار محفظة أو إنستاباي
  const transferAccount =
    customer.paymentMethod === "vodafone_cash"
      ? (settings?.vodafoneCashNumber ?? "").trim()
      : customer.paymentMethod === "instapay"
        ? (settings?.instapayAccount ?? "").trim()
        : "";
  const transferLabel = customer.paymentMethod === "vodafone_cash" ? "فودافون كاش" : "إنستاباي";

  async function copyTransferAccount() {
    if (!transferAccount) return;
    try {
      await navigator.clipboard.writeText(transferAccount);
      setCopiedAccount(transferAccount);
      showToast("تم نسخ رقم التحويل", "success");
      setTimeout(() => setCopiedAccount(""), 2000);
    } catch {
      showToast("تعذّر النسخ — انسخ الرقم يدوياً", "warning");
    }
  }

  function openConfig(product: AdminProduct, line?: CartLine) {
    if (!product.isAvailable) {
      showToast("هذا المنتج غير متاح حالياً", "warning");
      return;
    }
    setConfigProduct(product);
    setEditingLineId(line?.lineId ?? null);
    const defaultSize = line?.sizeId
      || (product.sizes ?? []).find((s) => s.isDefault)?.id
      || (product.sizes ?? [])[0]?.id
      || "";
    setCfgSizeId(defaultSize);
    setCfgAddonIds(line ? line.addons.map((a) => a.id) : (product.addons ?? []).filter((a) => a.isDefault).map((a) => a.id));
    setCfgQty(line?.quantity ?? 1);
    setCfgNotes(line?.notes ?? "");
  }

  function closeConfig() {
    setConfigProduct(null);
    setEditingLineId(null);
    setCfgSizeId("");
    setCfgAddonIds([]);
    setCfgQty(1);
    setCfgNotes("");
  }

  function confirmConfig() {
    if (!configProduct) return;
    const sizes = configProduct.sizes ?? [];
    if (sizes.length > 0 && !cfgSizeId) {
      showToast("اختر الحجم أولاً", "warning");
      return;
    }
    const line = makeLine(configProduct, { quantity: cfgQty, sizeId: cfgSizeId || undefined, addonIds: cfgAddonIds, notes: cfgNotes });
    if (editingLineId) {
      setCart((prev) => prev.map((l) => (l.lineId === editingLineId ? { ...line, lineId: editingLineId } : l)));
      showToast("تم تعديل المنتج في السلة", "success");
    } else {
      setCart((prev) => [...prev, line]);
      showToast("تمت إضافة المنتج للسلة", "success");
    }
    closeConfig();
  }

  function updateQty(lineId: string, delta: number) {
    setCart((prev) => prev.map((l) => {
      if (l.lineId !== lineId) return l;
      const quantity = Math.max(1, Math.min(99, l.quantity + delta));
      return { ...l, quantity, lineTotal: l.unitPrice * quantity };
    }));
  }

  function removeLine(lineId: string) {
    setCart((prev) => prev.filter((l) => l.lineId !== lineId));
  }

  function resetAll() {
    setCart([]);
    setCustomer(EMPTY_CUSTOMER);
    setClientOrderId(uid());
  }

  async function submit() {
    if (submitting) return;
    if (cart.length === 0) { showToast("أضف منتجات للسلة أولاً", "warning"); return; }
    if (!customer.name.trim() || customer.name.trim().length < 2) { showToast("اسم العميل مطلوب (حرفان على الأقل)", "warning"); return; }
    if (!/^01[0125][0-9]{8}$/.test(customer.phone.trim())) { showToast("رقم الموبايل لازم يكون 11 رقم ويبدأ بـ 01", "warning"); return; }
    if (!isPickup && !customer.address.trim()) { showToast("العنوان مطلوب للتوصيل", "warning"); return; }
    if (belowMin) { showToast(`الحد الأدنى للطلب ${minOrder} ج.م`, "warning"); return; }

    setSubmitting(true);
    try {
      const payload = {
        clientOrderId, // مفتاح منع التكرار
        fulfillmentType: customer.fulfillmentType,
        paymentMethod: customer.paymentMethod,
        customer: {
          name: customer.name.trim(),
          phone: customer.phone.trim(),
          address: isPickup ? (customer.address.trim() || "استلام من الفرع") : customer.address.trim(),
          notes: customer.notes.trim() || undefined,
        },
        items: cart.map((l) => ({
          productId: l.productId,
          quantity: l.quantity,
          sizeId: l.sizeId,
          addonIds: l.addons.map((a) => a.id),
          notes: l.notes,
        })),
      };

      const res = await fetch("/api/admin/phone-orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error?.message || "فشل حفظ الطلب");
      }

      showToast(`تم حفظ الطلب رقم ${json.data?.orderNumber ?? ""} وسيُطبع تلقائياً`, "success");
      // إعادة ضبط كاملة + مفتاح idempotency جديد لمنع إعادة إرسال نفس الطلب
      setCart([]);
      setCustomer(EMPTY_CUSTOMER);
      setClientOrderId(uid());
    } catch (e) {
      showToast(e instanceof Error ? e.message : "فشل حفظ الطلب", "error");
    } finally {
      setSubmitting(false);
    }
  }

  const cfgUnitPrice = configProduct ? computeUnitPrice(configProduct, cfgSizeId || undefined, cfgAddonIds) : 0;

  return (
    <div className="flex flex-col gap-4 xl:h-full xl:min-h-0">
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-black text-[var(--color-text-primary)]">إضافة طلب جديد</h1>
      </div>

      {loading ? (
        <div className="flex items-center justify-center gap-2 rounded-[18px] border border-[var(--color-border)] bg-[var(--color-surface)] py-16 text-[13px] font-semibold text-[var(--color-text-muted)]">
          <Loader2 className="h-5 w-5 animate-spin" /> جاري تحميل المنتجات...
        </div>
      ) : error ? (
        <div className="rounded-[18px] border border-[#F2D7D3] bg-[#FBF0ED] p-6 text-center text-[13px] font-bold text-[#B45243]">{error}</div>
      ) : (
        <div className="grid gap-4 xl:min-h-0 xl:flex-1 xl:grid-cols-[minmax(0,1.7fr)_minmax(360px,1fr)]">
          {/* المنتجات — سكرول مستقل + تصنيفات سريعة + باجنيشن */}
          <section className="flex min-w-0 flex-col rounded-[18px] border border-[var(--color-border)] bg-[var(--color-surface)] xl:min-h-0 xl:overflow-hidden">
            <div className="shrink-0 space-y-3 border-b border-[var(--color-border-subtle)] p-4 sm:p-5">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute right-4 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--color-text-muted)]" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => { setSearch(e.target.value); setMenuPage(1); }}
                  placeholder="ابحث باسم المنتج..."
                  className="w-full rounded-full border border-[var(--color-control-border)] bg-[var(--color-surface-soft)] py-2.5 pe-4 ps-10 text-[13px] text-[var(--color-text-primary)] placeholder-[var(--color-text-muted)] focus:border-[var(--color-primary-border)] focus:outline-none focus:ring-2 focus:ring-[var(--color-primary-border)]/20"
                />
                {search && (
                  <button onClick={() => { setSearch(""); setMenuPage(1); }} className="absolute left-4 top-1/2 -translate-y-1/2 text-[var(--color-text-muted)] hover:text-[var(--color-primary)]" aria-label="مسح البحث">
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
              <div className="scrollbar-none flex gap-2 overflow-x-auto pb-0.5">
                <button
                  type="button"
                  onClick={() => { setActiveCategory("all"); setMenuPage(1); }}
                  className={`shrink-0 rounded-full border px-3.5 py-1.5 text-[12px] font-bold transition ${
                    activeCategory === "all"
                      ? "border-[var(--color-primary)] bg-[var(--color-primary)] text-[var(--color-on-primary)]"
                      : "border-[var(--color-border)] bg-[var(--color-surface-soft)] text-[var(--color-text-secondary)] hover:bg-[var(--color-surface-hover)]"
                  }`}
                >
                  الكل
                </button>
                {categories.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => { setActiveCategory(c.slug); setMenuPage(1); }}
                    className={`shrink-0 whitespace-nowrap rounded-full border px-3.5 py-1.5 text-[12px] font-bold transition ${
                      activeCategory === c.slug
                        ? "border-[var(--color-primary)] bg-[var(--color-primary)] text-[var(--color-on-primary)]"
                        : "border-[var(--color-border)] bg-[var(--color-surface-soft)] text-[var(--color-text-secondary)] hover:bg-[var(--color-surface-hover)]"
                    }`}
                  >
                    {c.nameAr}
                  </button>
                ))}
              </div>
            </div>

            <div ref={menuScrollRef} className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-5">
              {filteredProducts.length === 0 ? (
                <EmptyState icon={Package} title="لا توجد منتجات" description="جرّب تغيير البحث أو التصنيف." />
              ) : (
                <>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-3 2xl:grid-cols-4">
                  {pageProducts.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => openConfig(p)}
                      className={`group flex flex-col overflow-hidden rounded-[16px] border bg-[var(--color-surface)] text-right transition hover:-translate-y-0.5 hover:shadow-sm ${p.isAvailable ? "border-[var(--color-border)]" : "border-[#F0D8D5] opacity-70"}`}
                    >
                      <div className="relative aspect-[4/3] w-full overflow-hidden bg-[var(--color-surface-secondary)]">
                        {p.image ? (
                          <Image src={p.image} alt={p.name} fill className="object-cover transition duration-300 group-hover:scale-[1.02]" sizes="(max-width: 768px) 50vw, 25vw" unoptimized={p.image.startsWith("data:")} />
                        ) : (
                          <div className="flex h-full items-center justify-center text-[var(--color-text-muted)]"><Package className="h-8 w-8" /></div>
                        )}
                        {!p.isAvailable && (
                          <span className="absolute right-2 top-2 rounded-full bg-[#B45243] px-2 py-0.5 text-[10px] font-bold text-white">غير متاح</span>
                        )}
                        {(p.sizes?.length ?? 0) > 0 && (
                          <span className="absolute left-2 top-2 rounded-full bg-white/90 px-2 py-0.5 text-[10px] font-bold text-[var(--color-text-secondary)]">{p.sizes!.length} أحجام</span>
                        )}
                      </div>
                      <div className="flex flex-1 flex-col p-3">
                        <p className="line-clamp-2 text-[13px] font-black text-[var(--color-text-primary)]">{p.name}</p>
                        <div className="mt-auto flex items-center justify-between gap-2 pt-2">
                          <span className="text-[13px] font-black text-[var(--color-primary)]">{money(p.price)}</span>
                          <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[var(--color-primary-soft)] text-[var(--color-primary)]">
                            <Plus className="h-4 w-4" />
                          </span>
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
                <div className="mt-2">
                  <Pagination
                    currentPage={currentMenuPage}
                    totalPages={menuTotalPages}
                    onPageChange={(page) => {
                      setMenuPage(page);
                      menuScrollRef.current?.scrollTo({ top: 0, behavior: "smooth" });
                    }}
                    totalItems={filteredProducts.length}
                    itemsPerPage={MENU_PAGE_SIZE}
                  />
                </div>
                </>
              )}
            </div>
          </section>

          {/* السلة + بيانات العميل — سكرول مستقل مع أزرار تأكيد ثابتة */}
          <aside className="flex min-w-0 flex-col gap-4 xl:min-h-0">
            <div className="space-y-4 xl:min-h-0 xl:flex-1 xl:overflow-y-auto xl:pe-1">
            <section className="rounded-[18px] border border-[var(--color-border)] bg-[var(--color-surface)] p-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="flex items-center gap-2 text-[14px] font-black text-[var(--color-text-primary)]">
                  <ShoppingBag className="h-4 w-4 text-[var(--color-primary)]" />
                  سلة الطلب
                  <span className="rounded-full bg-[var(--color-surface-secondary)] px-2 py-0.5 text-[11px] font-bold text-[var(--color-text-muted)]">{cart.length}</span>
                </h2>
                {cart.length > 0 && (
                  <button type="button" onClick={() => setCart([])} className="text-[11px] font-bold text-[#B45243] hover:underline">تفريغ السلة</button>
                )}
              </div>

              <div className="mt-3 space-y-3">
                {cart.length === 0 ? (
                  <div className="rounded-[14px] border border-dashed border-[var(--color-border)] bg-[var(--color-surface-secondary)] px-4 py-8 text-center text-[12px] font-semibold text-[var(--color-text-muted)]">
                    اختر منتجات من القائمة لإضافتها هنا
                  </div>
                ) : (
                  cart.map((line) => (
                    <div key={line.lineId} className="rounded-[14px] border border-[var(--color-border)] bg-[var(--color-surface-soft)] p-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate text-[13px] font-black text-[var(--color-text-primary)]">{line.productName}</p>
                          <div className="mt-1 flex flex-wrap gap-1 text-[10px] font-semibold text-[var(--color-text-muted)]">
                            {line.sizeName && <span className="rounded-full bg-[var(--color-surface-secondary)] px-2 py-0.5">الحجم: {line.sizeName}</span>}
                            {line.addons.map((a) => <span key={a.id} className="rounded-full bg-[var(--color-surface-secondary)] px-2 py-0.5">+ {a.name}</span>)}
                            {line.notes && <span className="rounded-full bg-[#FFF8E8] px-2 py-0.5 text-[#8A6414]">ملاحظة: {line.notes}</span>}
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-1">
                          <button type="button" onClick={() => { const p = products.find((x) => x.id === line.productId); if (p) openConfig(p, line); }} className="flex h-7 w-7 items-center justify-center rounded-full bg-[var(--color-surface-secondary)] text-[var(--color-text-secondary)] hover:text-[var(--color-primary)]" aria-label="تعديل"><Pencil className="h-3.5 w-3.5" /></button>
                          <button type="button" onClick={() => removeLine(line.lineId)} className="flex h-7 w-7 items-center justify-center rounded-full bg-[#FBF0ED] text-[#B45243]" aria-label="حذف"><Trash2 className="h-3.5 w-3.5" /></button>
                        </div>
                      </div>
                      <div className="mt-2 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <button type="button" onClick={() => updateQty(line.lineId, -1)} className="flex h-7 w-7 items-center justify-center rounded-full border border-[var(--color-border)] bg-white text-[var(--color-text-secondary)]"><Minus className="h-3.5 w-3.5" /></button>
                          <span className="min-w-[20px] text-center text-[13px] font-black text-[var(--color-text-primary)]">{line.quantity}</span>
                          <button type="button" onClick={() => updateQty(line.lineId, 1)} className="flex h-7 w-7 items-center justify-center rounded-full border border-[var(--color-border)] bg-white text-[var(--color-text-secondary)]"><Plus className="h-3.5 w-3.5" /></button>
                        </div>
                        <span className="text-[13px] font-black text-[var(--color-primary)]">{money(line.lineTotal)}</span>
                      </div>
                    </div>
                  ))
                )}
              </div>

              <div className="mt-4 space-y-2 border-t border-[var(--color-border-subtle)] pt-3 text-[12px]">
                <div className="flex items-center justify-between font-semibold text-[var(--color-text-secondary)]"><span>المجموع الفرعي</span><span>{money(subtotal)}</span></div>
                <div className="flex items-center justify-between font-semibold text-[var(--color-text-secondary)]"><span>التوصيل</span><span className={freeDelivery || isPickup ? "font-bold text-[var(--color-primary)]" : ""}>{isPickup ? "بدون توصيل (تيك آوي)" : deliveryFeeLabel(freeDelivery, settings?.deliveryFee ?? 0)}</span></div>
                {discount > 0 && <div className="flex items-center justify-between font-semibold text-[#2E7D5A]"><span>الخصم</span><span>- {money(discount)}</span></div>}
                <div className="flex items-center justify-between border-t border-[var(--color-border-subtle)] pt-2 text-[14px] font-black text-[var(--color-text-primary)]"><span>الإجمالي</span><span className="text-[var(--color-primary)]">{money(total)}</span></div>
                {belowMin && <p className="text-[11px] font-semibold text-[#B45243]">الحد الأدنى للطلب {money(minOrder)} (المتبقي {money(minOrder - subtotal)})</p>}
              </div>
            </section>

            <section className="rounded-[18px] border border-[var(--color-border)] bg-[var(--color-surface)] p-4">
              <h2 className="text-[14px] font-black text-[var(--color-text-primary)]">بيانات العميل</h2>
              <div className="mt-3 space-y-3">
                <div>
                  <span className="mb-1.5 block text-[11px] font-bold text-[var(--color-text-muted)]">نوع الاستلام</span>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setCustomer((p) => ({ ...p, fulfillmentType: "delivery" }))}
                      className={`rounded-[12px] border px-3 py-2.5 text-[12.5px] font-bold transition-colors ${
                        !isPickup
                          ? "border-[var(--color-primary)] bg-[var(--color-primary)]/12 text-[var(--color-primary)]"
                          : "border-[var(--color-control-border)] bg-[var(--color-surface-soft)] text-[var(--color-text-secondary)] hover:bg-[var(--color-surface-hover)]"
                      }`}
                    >
                      توصيل
                    </button>
                    <button
                      type="button"
                      onClick={() => setCustomer((p) => ({ ...p, fulfillmentType: "pickup" }))}
                      className={`rounded-[12px] border px-3 py-2.5 text-[12.5px] font-bold transition-colors ${
                        isPickup
                          ? "border-[var(--color-primary)] bg-[var(--color-primary)]/12 text-[var(--color-primary)]"
                          : "border-[var(--color-control-border)] bg-[var(--color-surface-soft)] text-[var(--color-text-secondary)] hover:bg-[var(--color-surface-hover)]"
                      }`}
                    >
                      تيك آوي (استلام من الفرع)
                    </button>
                  </div>
                </div>
                <label className="block">
                  <span className="mb-1.5 flex items-center gap-1.5 text-[11px] font-bold text-[var(--color-text-muted)]"><User className="h-3.5 w-3.5" /> اسم العميل *</span>
                  <input value={customer.name} onChange={(e) => setCustomer((p) => ({ ...p, name: e.target.value }))} placeholder="اسم العميل" className="w-full rounded-[12px] border border-[var(--color-control-border)] bg-[var(--color-surface-soft)] px-4 py-2.5 text-[13px] text-[var(--color-text-primary)] focus:border-[var(--color-primary-border)] focus:outline-none focus:ring-2 focus:ring-[var(--color-primary-border)]/20" />
                </label>
                <label className="block">
                  <span className="mb-1.5 flex items-center gap-1.5 text-[11px] font-bold text-[var(--color-text-muted)]"><Phone className="h-3.5 w-3.5" /> رقم الهاتف *</span>
                  <input value={customer.phone} onChange={(e) => setCustomer((p) => ({ ...p, phone: e.target.value }))} placeholder="01xxxxxxxxx" inputMode="tel" dir="ltr" className="w-full rounded-[12px] border border-[var(--color-control-border)] bg-[var(--color-surface-soft)] px-4 py-2.5 text-left text-[13px] text-[var(--color-text-primary)] focus:border-[var(--color-primary-border)] focus:outline-none focus:ring-2 focus:ring-[var(--color-primary-border)]/20" />
                </label>
                {isPickup ? (
                  <div className="rounded-[12px] border border-emerald-500/25 bg-emerald-500/10 px-3 py-2.5 text-[11.5px] font-bold text-emerald-400">
                    استلام من الفرع (تيك آوي) — بدون عنوان توصيل وبدون رسوم توصيل.
                  </div>
                ) : (
                  <label className="block">
                    <span className="mb-1.5 flex items-center gap-1.5 text-[11px] font-bold text-[var(--color-text-muted)]"><MapPin className="h-3.5 w-3.5" /> العنوان بالتفصيل *</span>
                    <textarea value={customer.address} onChange={(e) => setCustomer((p) => ({ ...p, address: e.target.value }))} placeholder="اكتب العنوان" rows={2} className="w-full resize-none rounded-[12px] border border-[var(--color-control-border)] bg-[var(--color-surface-soft)] px-4 py-2.5 text-[13px] text-[var(--color-text-primary)] focus:border-[var(--color-primary-border)] focus:outline-none focus:ring-2 focus:ring-[var(--color-primary-border)]/20" />
                  </label>
                )}
                <label className="block">
                  <span className="mb-1.5 block text-[11px] font-bold text-[var(--color-text-muted)]">طريقة الدفع</span>
                  <select value={customer.paymentMethod} onChange={(e) => setCustomer((p) => ({ ...p, paymentMethod: e.target.value as CustomerForm["paymentMethod"] }))} className="w-full rounded-[12px] border border-[var(--color-control-border)] bg-[var(--color-surface-soft)] px-4 py-2.5 text-[13px] font-semibold text-[var(--color-text-primary)] focus:border-[var(--color-primary-border)] focus:outline-none focus:ring-2 focus:ring-[var(--color-primary-border)]/20">
                    <option value="cash">كاش عند الاستلام</option>
                    <option value="vodafone_cash">فودافون كاش</option>
                    <option value="instapay">إنستاباي</option>
                  </select>
                </label>
                {customer.paymentMethod !== "cash" && (
                  <div className="rounded-[12px] border border-[var(--color-primary-border)]/40 bg-[var(--color-primary)]/8 p-3">
                    <p className="mb-1.5 text-[11px] font-bold text-[var(--color-text-secondary)]">
                      رقم التحويل على {transferLabel} (يُبلّغ به العميل):
                    </p>
                    {transferAccount ? (
                      <button
                        type="button"
                        onClick={() => void copyTransferAccount()}
                        className="flex w-full items-center justify-between gap-2 rounded-lg border border-[var(--color-primary)]/25 bg-[var(--color-surface)] px-3 py-2.5 transition-colors hover:bg-[var(--color-surface-hover)]"
                      >
                        <span className="text-[15px] font-black tracking-wide text-[var(--color-primary)]" dir="ltr">{transferAccount}</span>
                        <span className="flex items-center gap-1 text-[10.5px] font-bold text-[var(--color-primary)]">
                          {copiedAccount === transferAccount ? <><Check className="h-3.5 w-3.5" /> تم النسخ</> : <><Copy className="h-3.5 w-3.5" /> نسخ</>}
                        </span>
                      </button>
                    ) : (
                      <p className="rounded-lg border border-amber-500/25 bg-amber-500/10 px-3 py-2 text-[11px] font-bold text-amber-400">
                        رقم التحويل هيظهر هنا بعد ضبطه من إعدادات المتجر.
                      </p>
                    )}
                  </div>
                )}
                <label className="block">
                  <span className="mb-1.5 flex items-center gap-1.5 text-[11px] font-bold text-[var(--color-text-muted)]"><StickyNote className="h-3.5 w-3.5" /> ملاحظات الطلب</span>
                  <textarea value={customer.notes} onChange={(e) => setCustomer((p) => ({ ...p, notes: e.target.value }))} placeholder="ملاحظات (اختياري)" rows={2} className="w-full resize-none rounded-[12px] border border-[var(--color-control-border)] bg-[var(--color-surface-soft)] px-4 py-2.5 text-[13px] text-[var(--color-text-primary)] focus:border-[var(--color-primary-border)] focus:outline-none focus:ring-2 focus:ring-[var(--color-primary-border)]/20" />
                </label>
              </div>
            </section>
            </div>

            <div className="flex shrink-0 gap-2 rounded-[18px] border border-[var(--color-border)] bg-[var(--color-surface)] p-4">
              <button type="button" onClick={resetAll} disabled={submitting} className="rounded-full border border-[var(--color-border)] bg-[var(--color-surface-secondary)] px-4 py-3 text-[12px] font-bold text-[var(--color-text-secondary)] hover:bg-[var(--color-surface-hover)] disabled:opacity-60">مسح</button>
              <button type="button" onClick={() => void submit()} disabled={submitting || cart.length === 0} className="flex flex-1 items-center justify-center gap-2 rounded-full bg-[var(--color-primary)] px-5 py-3 text-[13px] font-bold text-[var(--color-on-primary)] transition-colors hover:bg-[var(--color-primary-hover)] disabled:opacity-60">
                {submitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    جاري حفظ الطلب...
                  </>
                ) : (
                  <>تأكيد الطلب <span className="font-black">{money(total)}</span></>
                )}
              </button>
            </div>
          </aside>
        </div>
      )}

      <Modal isOpen={!!configProduct} onClose={closeConfig} title={configProduct ? (editingLineId ? `تعديل: ${configProduct.name}` : configProduct.name) : ""} size="md">
        {configProduct && (
          <div className="space-y-4">
            <div className="flex items-center gap-3 rounded-[14px] border border-[var(--color-border)] bg-[var(--color-surface-secondary)] p-3">
              <div className="relative h-16 w-16 shrink-0 overflow-hidden rounded-[10px] bg-white">
                {configProduct.image ? <Image src={configProduct.image} alt={configProduct.name} fill className="object-cover" sizes="64px" unoptimized={configProduct.image.startsWith("data:")} /> : <Package className="m-auto mt-4 h-7 w-7 text-[var(--color-text-muted)]" />}
              </div>
              <div className="min-w-0">
                <p className="text-[14px] font-black text-[var(--color-text-primary)]">{configProduct.name}</p>
                <p className="mt-1 text-[12px] font-bold text-[var(--color-primary)]">{money(configProduct.price)} {configProduct.sizes?.length ? <span className="text-[var(--color-text-muted)] font-semibold">(السعر الأساسي)</span> : null}</p>
              </div>
            </div>

            {(configProduct.sizes?.length ?? 0) > 0 && (
              <div>
                <p className="mb-2 text-[12px] font-black text-[var(--color-text-primary)]">الحجم *</p>
                <div className="flex flex-wrap gap-2">
                  {(configProduct.sizes ?? []).map((s: AdminProductSize) => {
                    const active = cfgSizeId === s.id;
                    return (
                      <button key={s.id} type="button" onClick={() => setCfgSizeId(s.id)} className={`rounded-full border px-3 py-2 text-[12px] font-bold transition ${active ? "border-[var(--color-primary)] bg-[var(--color-primary-soft)] text-[var(--color-primary)]" : "border-[var(--color-border)] bg-white text-[var(--color-text-secondary)] hover:bg-[var(--color-surface-secondary)]"}`}>
                        {s.name} — {money(s.price)}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {(configProduct.addons?.length ?? 0) > 0 && (
              <div>
                <p className="mb-2 text-[12px] font-black text-[var(--color-text-primary)]">الإضافات</p>
                <div className="space-y-2">
                  {(configProduct.addons ?? []).map((a: AdminProductAddon) => {
                    const checked = cfgAddonIds.includes(a.id);
                    return (
                      <label key={a.id} className="flex cursor-pointer items-center justify-between gap-3 rounded-[12px] border border-[var(--color-border)] bg-white px-3 py-2.5">
                        <div className="flex items-center gap-2">
                          <input type="checkbox" checked={checked} onChange={(e) => setCfgAddonIds((prev) => e.target.checked ? [...prev, a.id] : prev.filter((x) => x !== a.id))} className="h-4 w-4 rounded accent-[var(--color-primary)]" />
                          <span className="text-[12px] font-semibold text-[var(--color-text-primary)]">{a.name}</span>
                        </div>
                        <span className="text-[11px] font-bold text-[var(--color-text-muted)]">+{money(a.price)}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
            )}

            <label className="block">
              <span className="mb-1.5 block text-[11px] font-bold text-[var(--color-text-muted)]">ملاحظة على المنتج (اختياري)</span>
              <input value={cfgNotes} onChange={(e) => setCfgNotes(e.target.value)} placeholder="مثال: بدون بصل" className="w-full rounded-[12px] border border-[var(--color-control-border)] bg-[var(--color-surface-soft)] px-4 py-2.5 text-[13px] text-[var(--color-text-primary)] focus:border-[var(--color-primary-border)] focus:outline-none focus:ring-2 focus:ring-[var(--color-primary-border)]/20" />
            </label>

            <div className="flex items-center justify-between gap-3 rounded-[14px] border border-[var(--color-border)] bg-[var(--color-surface-secondary)] p-3">
              <div className="flex items-center gap-2">
                <button type="button" onClick={() => setCfgQty((q) => Math.max(1, q - 1))} className="flex h-8 w-8 items-center justify-center rounded-full border border-[var(--color-border)] bg-white"><Minus className="h-4 w-4" /></button>
                <span className="min-w-[24px] text-center text-[14px] font-black">{cfgQty}</span>
                <button type="button" onClick={() => setCfgQty((q) => Math.min(99, q + 1))} className="flex h-8 w-8 items-center justify-center rounded-full border border-[var(--color-border)] bg-white"><Plus className="h-4 w-4" /></button>
              </div>
              <div className="text-left">
                <p className="text-[10px] font-semibold text-[var(--color-text-muted)]">إجمالي الصنف</p>
                <p className="text-[15px] font-black text-[var(--color-primary)]">{money(cfgUnitPrice * Math.max(1, cfgQty))}</p>
              </div>
            </div>

            <div className="flex justify-end gap-3 border-t border-[var(--color-border-subtle)] pt-3">
              <button type="button" onClick={closeConfig} className="rounded-full bg-[var(--color-border-subtle)] px-4 py-2.5 text-[12px] font-bold text-[var(--color-primary)]">إلغاء</button>
              <button type="button" onClick={confirmConfig} className="rounded-full bg-[var(--color-primary)] px-5 py-2.5 text-[12px] font-bold text-[var(--color-on-primary)] hover:bg-[var(--color-primary-hover)]">
                {editingLineId ? "حفظ التعديل" : "إضافة للسلة"}
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
