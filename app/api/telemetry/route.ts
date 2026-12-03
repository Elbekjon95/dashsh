import { requireAuth } from "@/lib/auth";
import { getTelemetry, telemetryConfigured } from "@/lib/telemetry";

export const dynamic = "force-dynamic";

// GET /api/telemetry — barcha ekologik monitoring stansiyalarining joriy koʻrsatkichlari.
// Faqat avtorizatsiyadan oʻtganlarga. Stansiya manzillari (URL/IP) javobga kirmaydi.
export async function GET(req: Request) {
  const denied = requireAuth(req);
  if (denied) return denied;
  const headers = { "cache-control": "no-store" };
  if (!telemetryConfigured()) return Response.json({ stations: [], configured: false }, { headers });
  const stations = await getTelemetry();
  return Response.json({ stations, configured: true, at: new Date().toISOString() }, { headers });
}
