import { requireAuth } from "@/lib/auth";
import { getTelemetry, telemetryConfigured } from "@/lib/telemetry";
import { getWeather } from "@/lib/weather";

export const dynamic = "force-dynamic";

// GET /api/telemetry — barcha ekologik monitoring stansiyalarining joriy koʻrsatkichlari
// va shu aeroportlardagi ob-havo holati (OpenWeather).
// Faqat avtorizatsiyadan oʻtganlarga. Stansiya manzillari (URL/IP) va kalitlar javobga kirmaydi.
export async function GET(req: Request) {
  const denied = requireAuth(req);
  if (denied) return denied;
  const headers = { "cache-control": "no-store" };
  if (!telemetryConfigured()) return Response.json({ stations: [], weather: [], configured: false }, { headers });
  const stations = await getTelemetry();
  const aps = stations.map((s) => s.ap).filter((a): a is string => !!a);
  const weather = await getWeather(aps).catch(() => []);
  return Response.json({ stations, weather, configured: true, at: new Date().toISOString() }, { headers });
}
