import { requireAuth } from "@/lib/auth";
import { getTelemetry, telemetryConfigured } from "@/lib/telemetry";
import { getGrf } from "@/lib/grf";
import { getAir, getWeather } from "@/lib/weather";

export const dynamic = "force-dynamic";

// GET /api/telemetry — barcha ekologik monitoring stansiyalarining joriy koʻrsatkichlari,
// aeroportlardagi ob-havo (1) METAR — aerodrom hisoboti, 2) OpenWeather — zaxira)
// uchish-qoʻnish yoʻlagi holati (GRF: RWYCC, ilashish koeffitsienti)
// va stansiyasi ishlamayotgan aeroportlar uchun havo sifati (OpenWeather modeli — taxminiy).
// Faqat avtorizatsiyadan oʻtganlarga. Stansiya manzillari (URL/IP) va kalitlar javobga kirmaydi.
export async function GET(req: Request) {
  const denied = requireAuth(req);
  if (denied) return denied;
  const headers = { "cache-control": "no-store" };
  const configured = telemetryConfigured();
  const stations = configured ? await getTelemetry() : [];
  const aps = stations.map((s) => s.ap).filter((a): a is string => !!a);
  const weather = await getWeather(aps).catch(() => []);
  // chang va gazlar: stansiyadan umuman maʼlumot yoʻq aeroportlar uchun (eskirgan boʻlsa ham — haqiqiy oʻlchov ustun)
  const live = new Set(stations.filter((s) => s.ok && s.ap).map((s) => s.ap as string));
  const grfP = getGrf().catch(() => []); // yoʻlak holati va ilashish koeffitsienti (GRF)
  const air = await getAir(weather.map((w) => w.ap).filter((a) => !live.has(a))).catch(() => []);
  const grf = await grfP;
  return Response.json({ stations, weather, air, grf, configured: configured || weather.length > 0, at: new Date().toISOString() }, { headers });
}
