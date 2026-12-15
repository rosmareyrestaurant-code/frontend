import { connection, NextRequest } from "next/server";
import { connectToDatabase } from "@/lib/mongodb";
import { StoreSettingsModel } from "@/models/StoreSettings";
import { success, serverError } from "@/lib/api-response";
import { toPublicSettings } from "@/lib/serialize";
import { DEFAULT_THEME } from "@/lib/theme";
import { DEFAULT_OFFERS_CONTENT } from "@/lib/offers-content";
import { isOrderingClosedNow, ORDERING_CLOSED_MESSAGE } from "@/lib/cairo-date";


export const instant = false;
export async function GET(_req: NextRequest) {
  try {
    // الرسوم وأيام التوصيل المجاني بتتغيّر من الداشبورد — لا بد من قراءتها وقت الطلب
    await connection();
    await connectToDatabase();
    const settings = await StoreSettingsModel.findOne().lean();
    if (!settings) {
      // إعدادات افتراضية لو ما اتعملش seed بعد
      const orderingClosed = isOrderingClosedNow();
      return success({
        storeName: "Rosemary",
        storeDescription: "",
        phone: "",
        email: "",
        address: "",
        logoUrl: "/images/logo-rosemary-green.png",
        tickerMessage: "",
        tickerIcon: "truck",
        tickerEnabled: true,
        tickerIconPosition: "start",
        theme: { ...DEFAULT_THEME },
        currency: "EGP",
        deliveryFee: 0,
        freeDeliveryDays: [],
        minimumOrder: 0,
        estimatedDeliveryTime: "30-45",
        isStoreOpen: true,
        closedMessage: "",
        orderingClosed,
        orderingClosedMessage: orderingClosed ? ORDERING_CLOSED_MESSAGE : "",
        vodafoneCashNumber: "",
        instapayAccount: "",
        latitude: 0,
        longitude: 0,
        googleMapsUrl: "",
        workingHours: [],
        workingHoursText: "",
        socialLinks: { facebook: "", instagram: "", tiktok: "", whatsapp: "" },
        galleryImages: [],
        about: {
          pageTitle: "من نحن",
          pageSubtitle: "قصة روزماري .. نكهة مختلفة",
          storyTitle: "حكايتنا تبدأ\nمن هنا",
          description: "",
          features: [],
        },
        offers: { ...DEFAULT_OFFERS_CONTENT },
      });
    }
    return success(toPublicSettings(settings as Parameters<typeof toPublicSettings>[0]));
  } catch (e) {
    console.error("[GET /api/settings/public]", e);
    return serverError();
  }
}
