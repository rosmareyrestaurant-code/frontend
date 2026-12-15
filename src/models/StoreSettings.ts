import mongoose, { Schema, model } from "mongoose";
import { DEFAULT_THEME } from "@/lib/theme";

const workingHourSchema = new Schema(
  { day: String, isOpen: Boolean, openTime: String, closeTime: String },
  { _id: false },
);

const socialLinksSchema = new Schema(
  {
    facebook: String,
    instagram: String,
    tiktok: String,
    whatsapp: String,
  },
  { _id: false },
);

const galleryImageSchema = new Schema(
  { src: String, alt: String },
  { _id: false },
);

const aboutFeatureSchema = new Schema(
  { icon: { type: String, default: "leaf" }, text: { type: String, default: "" } },
  { _id: false },
);

const aboutSchema = new Schema(
  {
    pageTitle: { type: String, default: "من نحن" },
    pageSubtitle: { type: String, default: "قصة روزماري .. نكهة مختلفة" },
    storyTitle: { type: String, default: "حكايتنا تبدأ\nمن هنا" },
    description: { type: String, default: "" },
    features: { type: [aboutFeatureSchema], default: [] },
  },
  { _id: false },
);

const offersSchema = new Schema(
  {
    pageTitle: { type: String, default: "" },
    pageDescription: { type: String, default: "" },
  },
  { _id: false },
);

/**
 * ألوان الهوية: الأساسية إلزامية، والإعدادات المتقدمة اختيارية (فاضية = تُشتق تلقائياً).
 * الألوان HEX فقط، وأحجام نصوص المنتجات أرقام بالـ px داخل حدود آمنة.
 */
const themeSchema = new Schema(
  {
    // HEX فقط (مش أسماء متغيرات CSS) — عشان الداشبورد يقدر يقرأها ويعرضها
    primary: { type: String, default: DEFAULT_THEME.primary },
    icon: { type: String, default: DEFAULT_THEME.icon },
    background: { type: String, default: DEFAULT_THEME.background },
    primaryHover: { type: String, default: "" },
    primaryActive: { type: String, default: "" },
    iconHover: { type: String, default: "" },
    textPrimary: { type: String, default: "" },
    surface: { type: String, default: "" },
    surfaceSecondary: { type: String, default: "" },
    surfaceElevated: { type: String, default: "" },
    border: { type: String, default: "" },
    // تنسيق نصوص بيانات المنتج — اللون الفاضي = اشتقاق من الهوية الحالية
    productNameColor: { type: String, default: DEFAULT_THEME.productNameColor },
    productNameSize: {
      type: Number,
      default: DEFAULT_THEME.productNameSize,
      min: 10,
      max: 28,
    },
    productDescriptionColor: { type: String, default: DEFAULT_THEME.productDescriptionColor },
    productDescriptionSize: {
      type: Number,
      default: DEFAULT_THEME.productDescriptionSize,
      min: 10,
      max: 28,
    },
    productPriceColor: { type: String, default: DEFAULT_THEME.productPriceColor },
    productPriceSize: {
      type: Number,
      default: DEFAULT_THEME.productPriceSize,
      min: 10,
      max: 28,
    },
  },
  { _id: false },
);

const storeSettingsSchema = new Schema(
  {
    storeName: { type: String, default: "Rosemary" },
    storeDescription: { type: String, default: "" },
    phone: { type: String, default: "" },
    email: { type: String, default: "" },
    address: { type: String, default: "" },
    logoUrl: { type: String, default: "/images/logo-rosemary-green.png" },
    logoPublicId: { type: String, default: "" },
    tickerMessage: { type: String, default: "" },
    tickerIcon: { type: String, default: "truck" },
    tickerEnabled: { type: Boolean, default: true },
    tickerIconPosition: { type: String, enum: ["start", "end"], default: "start" },
    theme: { type: themeSchema, default: () => ({}) },
    currency: { type: String, default: "EGP" },
    deliveryFee: { type: Number, default: 0, min: 0 },
    freeDeliveryDays: { type: [String], default: [] },
    minimumOrder: { type: Number, default: 0, min: 0 },
    estimatedDeliveryTime: { type: String, default: "30-45" },
    isStoreOpen: { type: Boolean, default: true },
    closedMessage: { type: String, default: "" },
    vodafoneCashNumber: { type: String, default: "" },
    instapayAccount: { type: String, default: "" },
    latitude: { type: Number, default: 0 },
    longitude: { type: Number, default: 0 },
    googleMapsUrl: { type: String, default: "" },
    workingHours: [workingHourSchema],
    workingHoursText: { type: String, default: "" },
    socialLinks: socialLinksSchema,
    galleryImages: [galleryImageSchema],
    about: { type: aboutSchema, default: () => ({}) },
    offers: { type: offersSchema, default: () => ({}) },
  },
  { timestamps: true },
);

export const StoreSettingsModel =
  mongoose.models.StoreSettings || model("StoreSettings", storeSettingsSchema);
