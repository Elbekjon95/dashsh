/* eslint-disable @typescript-eslint/no-explicit-any */
// Ekologik monitoring (telemetriya) stansiyalari — FAQAT server tomonida.
// Manzillar .env.local dagi TELEMETRIYA_* oʻzgaruvchilarida turadi (har biri — bitta stansiyaning toʻliq URL manzili).
// Manzil, IP va kalit hech qachon brauzerga, logga yoki javobga chiqmaydi.
// Stansiya aeroportga oʻz koordinatasi boʻyicha eng yaqin aeroport sifatida bogʻlanadi
// (yoki oʻzgaruvchi nomi TELEMETRIYA_<AEROPORT_KODI> boʻlsa — shu aeroportga).
import { readFileSync, statSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { AP_LIST, COORDS } from "./static";

export type TelParam = { key: string; value: number | null; unit: string };
export type TelStation = {
  ap: string | null; // aeroport kodi (masalan SKD) yoki aniqlanmagan
  name: string; // stansiya / qurilma raqami (masalan MK0012)
  org: string; // tashkilot
  address: string; // stansiya manzili
  kind: string; // stansiya turi (masalan "fonoviy")
  ts: string; // oʻlchov vaqti (manba bergan koʻrinishda)
  params: TelParam[];
  ok: boolean;
  err?: string; // URL va IP siz, faqat xato turi
  got?: string; // maʼlumot stansiyadan qachon olingan (ISO)
  stale?: boolean; // hozir aloqa yoʻq — oxirgi muvaffaqiyatli olingan maʼlumot koʻrsatilmoqda
};

const CACHE_MS = 60_000;
const TIMEOUT_MS = 10_000;
// Har bir stansiyaning oxirgi muvaffaqiyatli javobi diskda saqlanadi — server qayta ishga tushsa ham yoʻqolmaydi.
// Loyiha papkasidan tashqarida (dev server uni kuzatib, sahifani qayta yuklamasligi uchun). TELEMETRY_CACHE_FILE bilan oʻzgartirish mumkin.
const LAST_FILE = process.env.TELEMETRY_CACHE_FILE || path.join(/*turbopackIgnore: true*/ os.tmpdir(), "situation-dashboard-telemetry-last.json");
const g = globalThis as unknown as {
  __tel?: { at: number; data: TelStation[] } | null;
  __telP?: Promise<TelStation[]> | null;
  __telLast?: Record<string, TelStation[]>; // har bir manba uchun oxirgi muvaffaqiyatli javob
};

const num = (v: any) => {
  if (v == null || v === "") return null;
  const n = parseFloat(String(v).replace(",", "."));
  return Number.isFinite(n) ? n : null;
};

// ikki nuqta orasidagi masofa, km
function km(a: [number, number], b: [number, number]) {
  const R = 6371, r = Math.PI / 180;
  const dLa = (b[0] - a[0]) * r, dLo = (b[1] - a[1]) * r;
  const h = Math.sin(dLa / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin(dLo / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

function nearestAirport(lat: number | null, lon: number | null): string | null {
  if (lat == null || lon == null) return null;
  let best: string | null = null, bestKm = 60; // 60 km dan uzoq boʻlsa — aeroportga bogʻlamaymiz
  for (const a of AP_LIST) {
    const c = COORDS[a];
    if (!c) continue;
    const d = km([lat, lon], c);
    if (d < bestKm) { bestKm = d; best = a; }
  }
  return best;
}

// oʻzgaruvchi nomidagi kodda xato boʻlsa (masalan SDK) — toʻgʻri aeroport kodi
const ALIAS: Record<string, string> = { SDK: "SKD" };

// Next.js .env fayllarini oʻqiganda "$" dan keyingi qismni oʻzgaruvchi deb almashtirib yuboradi (dotenv-expand) —
// parolda "$" boʻlsa, u buziladi. Shuning uchun TELEMETRIYA_* qiymatlarini .env.local / .env dan oʻzimiz, oʻzgartirmasdan oʻqiymiz.
// Fayl boʻlmasa (masalan, server muhit oʻzgaruvchilari bilan ishlasa) — process.env ishlatiladi.
let rawCache: { key: string; vals: Record<string, string> } | null = null;
function rawEnv(): Record<string, string> {
  const files = [".env", ".env.local"].map((f) => path.join(/*turbopackIgnore: true*/ process.cwd(), f));
  const key = files.map((f) => { try { return f + ":" + statSync(f).mtimeMs; } catch { return f + ":-"; } }).join("|");
  if (rawCache && rawCache.key === key) return rawCache.vals;
  const vals: Record<string, string> = {};
  for (const f of files) { // .env.local keyin oʻqiladi — u ustun
    let txt = "";
    try { txt = readFileSync(f, "utf8"); } catch { continue; }
    for (const line of txt.split(/\r?\n/)) {
      const m = line.match(/^\s*(?:export\s+)?(TELEMETRIYA_[A-Za-z0-9_]+)\s*=\s*(.*?)\s*$/);
      if (!m) continue;
      let v = m[2];
      if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
      vals[m[1]] = v;
    }
  }
  rawCache = { key, vals };
  return vals;
}

// TELEMETRIYA_<KOD>_API_KEY = URL; ixtiyoriy TELEMETRIYA_<KOD>_LOGIN / TELEMETRIYA_<KOD>_PASSWORD — Basic auth
type Src = { code: string; url: string; auth: string | null };
function sources(): Src[] {
  const raw = rawEnv();
  const e: Record<string, string | undefined> = { ...process.env, ...raw };
  return Object.keys(e)
    .filter((k) => /^TELEMETRIYA_/.test(k) && /^https?:\/\//i.test((e[k] || "").trim()))
    .sort()
    .map((k) => {
      const code = (k.match(/^TELEMETRIYA_([A-Z0-9]+)/) || [])[1] || "";
      const base = k.replace(/_API_KEY$|_URL$/, "");
      const login = (e[base + "_LOGIN"] || "").trim(), pass = (e[base + "_PASSWORD"] || "").trim();
      return { code, url: (e[k] || "").trim(), auth: login && pass ? "Basic " + Buffer.from(login + ":" + pass).toString("base64") : null };
    });
}

async function fetchOne(src: Src): Promise<TelStation[]> {
  const c = ALIAS[src.code] || src.code;
  const forcedAp = AP_LIST.includes(c) ? c : null;
  const fail = (err: string): TelStation[] => [{ ap: forcedAp, name: "", org: "", address: "", kind: "", ts: "", params: [], ok: false, err }];
  try {
    const r = await fetch(src.url, { signal: AbortSignal.timeout(TIMEOUT_MS), cache: "no-store", headers: src.auth ? { Authorization: src.auth } : undefined });
    if (r.status === 401 || r.status === 403) return fail(src.auth ? "login yoki parol notoʻgʻri" : "server login va parol talab qilyapti");
    if (!r.ok) return fail("server xato qaytardi (HTTP " + r.status + ")");
    const j: any = await r.json();
    const list: any[] = Array.isArray(j) ? j : [j];
    return list.map((s) => {
      const devs: any[] = Array.isArray(s.devices) ? s.devices : s.devices ? [s.devices] : [];
      const params: TelParam[] = devs.flatMap((d) => (Array.isArray(d.data) ? d.data : [])).map((p: any) => ({ key: String(p.parametr || ""), value: num(p.value), unit: String(p.unit || "") }));
      return {
        ap: forcedAp || nearestAirport(num(s.latitude), num(s.longitude)),
        name: String(s.name || devs[0]?.name || ""),
        org: String(s.organization_name || ""),
        address: String(s.address || "").trim(),
        kind: String(s["station name"] || s.station_name || ""),
        ts: String(s.timestamp || ""),
        params,
        ok: true,
        got: new Date().toISOString(),
      };
    });
  } catch (e: any) {
    // xato matnida URL/IP boʻlishi mumkin — faqat xato turini qaytaramiz
    const code = String(e?.cause?.code || e?.name || "Xato");
    if (code === "TimeoutError" || code === "UND_ERR_CONNECT_TIMEOUT") return fail("server javob bermayapti (tarmoq yoki ruxsat cheklovi)");
    if (code === "ECONNREFUSED") return fail("server ulanishni rad etdi");
    if (code === "SyntaxError") return fail("server notoʻgʻri formatda javob berdi");
    return fail("ulanib boʻlmadi (" + code + ")");
  }
}

export function telemetryConfigured() {
  return sources().length > 0;
}

export async function getTelemetry(): Promise<TelStation[]> {
  if (g.__tel && Date.now() - g.__tel.at < CACHE_MS) return g.__tel.data;
  if (g.__telP) return g.__telP;
  const srcs = sources();
  if (!g.__telLast) { // birinchi marta — diskdan yuklaymiz
    try { g.__telLast = JSON.parse(readFileSync(LAST_FILE, "utf8")); } catch { g.__telLast = {}; }
  }
  const last = g.__telLast as Record<string, TelStation[]>;
  g.__telP = Promise.all(srcs.map(fetchOne))
    .then((arr) => {
      // aloqa uzilsa — oxirgi muvaffaqiyatli olingan maʼlumotni "eskirgan" belgisi va olingan vaqti bilan beramiz
      let changed = false;
      const data = arr.flatMap((res, i) => {
        const key = srcs[i].code;
        if (res.every((s) => s.ok)) { last[key] = res; changed = true; return res; }
        const prev = last[key];
        if (prev && prev.length) return prev.map((s) => ({ ...s, stale: true, err: res[0]?.err }));
        return res;
      });
      if (changed) { try { writeFileSync(LAST_FILE, JSON.stringify(last)); } catch { /* diskka yozib boʻlmasa — xotirada qoladi */ } }
      g.__tel = { at: Date.now(), data };
      return data;
    })
    .finally(() => { g.__telP = null; });
  return g.__telP;
}
