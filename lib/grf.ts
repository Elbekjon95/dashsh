/* eslint-disable @typescript-eslint/no-explicit-any */
// Uchish-qoʻnish yoʻlagi (ВПП) holati — GRF tashqi API (RCR hisobotlari, ilashish koeffitsienti) — FAQAT server tomonida.
// Manzil, login va parol .env.local da: GRF_API_URL, GRF_API_LOGIN, GRF_API_PASSWORD.
// Ular brauzerga, logga yoki javobga chiqmaydi. Hisobotdagi xodim maʼlumotlari (ism, email, telefon) ham olinmaydi.
import { readFileSync, statSync } from "node:fs";
import path from "node:path";
import { ICAO } from "./weather";

export type GrfThird = { cc: number | null; surf: string; cov: number | null; depth: number | null; fc: number | null };
export type GrfRunway = {
  rwy: string; // yoʻlak belgisi, masalan 08L
  at: string; // hisobot vaqti (UTC, ISO) — RCR dagi MMDDHHMM guruhidan
  temp: number | null; // havo harorati, °C
  thirds: GrfThird[]; // yoʻlakning 3 boʻlagi (boshi / oʻrtasi / oxiri)
  device: string | null; // koeffitsient oʻlchagan qurilma (masalan ATT-2M)
  lastFc: { at: string; fc: (number | null)[]; device: string | null } | null; // oxirgi oʻlchangan koeffitsient (30 kun ichida)
};
export type GrfAirport = { ap: string; runways: GrfRunway[] };

const TIMEOUT_MS = 15_000;
const CACHE_MS = 5 * 60_000;
const OK_STATUS = new Set(["ACCEPTED", "FINISHED", "SEND", "UVD"]);
const g = globalThis as unknown as {
  __grfTok?: { tok: string; at: number } | null;
  __grf?: { at: number; data: GrfAirport[] };
  __grfP?: Promise<GrfAirport[]> | null;
};

// .env.local ni oʻzimiz oʻqiymiz (Next.js "$" belgisini oʻzgartirib yubormasligi uchun)
function cfg(): { url: string; login: string; pass: string } | null {
  const vals: Record<string, string> = {};
  for (const f of [".env", ".env.local"]) {
    const file = path.join(/*turbopackIgnore: true*/ process.cwd(), f);
    try {
      statSync(file);
      for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
        const m = line.match(/^\s*(GRF_API_[A-Z]+)\s*=\s*(.*?)\s*$/);
        if (m) vals[m[1]] = m[2].replace(/^["'](.*)["']$/, "$1");
      }
    } catch { /* fayl yoʻq */ }
  }
  const url = (vals.GRF_API_URL || process.env.GRF_API_URL || "").replace(/\/+$/, "");
  const login = vals.GRF_API_LOGIN || process.env.GRF_API_LOGIN || "";
  const pass = vals.GRF_API_PASSWORD || process.env.GRF_API_PASSWORD || "";
  return url && login && pass ? { url, login, pass } : null;
}
export const grfConfigured = () => !!cfg();

async function token(c: NonNullable<ReturnType<typeof cfg>>, fresh = false): Promise<string> {
  // token 10 kun amal qiladi — 9 kun saqlaymiz; 401 boʻlsa yangisini olamiz
  if (!fresh && g.__grfTok && Date.now() - g.__grfTok.at < 9 * 86400_000) return g.__grfTok.tok;
  const r = await fetch(c.url + "/external/token", {
    method: "POST", cache: "no-store", signal: AbortSignal.timeout(TIMEOUT_MS),
    headers: { Authorization: "Basic " + Buffer.from(c.login + ":" + c.pass).toString("base64") },
  });
  if (!r.ok) throw new Error("GRF token HTTP " + r.status);
  const j: any = await r.json();
  g.__grfTok = { tok: String(j.token || ""), at: Date.now() };
  return g.__grfTok.tok;
}

async function get(c: NonNullable<ReturnType<typeof cfg>>, q: Record<string, string>): Promise<any[]> {
  const url = c.url + "/external/runway-conditions/all?" + new URLSearchParams(q).toString();
  let r = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(TIMEOUT_MS), headers: { Authorization: "Bearer " + (await token(c)) } });
  if (r.status === 401) r = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(TIMEOUT_MS), headers: { Authorization: "Bearer " + (await token(c, true)) } });
  if (!r.ok) throw new Error("GRF HTTP " + r.status);
  const j: any = await r.json();
  return Array.isArray(j.data) ? j.data : [];
}

const day = (d: number) => new Date(Date.now() - d * 86400_000).toISOString().slice(0, 10);
// RCR: "UZTT 12110453 08R 5/5/5 100/100/100 NR/NR/NR WET/WET/WET ..." — vaqt guruhi MMDDHHMM (UTC)
function rcrTime(rcr: string, created: string): string {
  const m = rcr.match(/^\s*[A-Z]{4}\s+(\d{2})(\d{2})(\d{2})(\d{2})\b/);
  if (m) {
    const now = new Date();
    let y = now.getUTCFullYear();
    if (+m[1] - 1 > now.getUTCMonth() + 1) y--; // dekabr hisoboti yanvarda
    return new Date(Date.UTC(y, +m[1] - 1, +m[2], +m[3], +m[4])).toISOString();
  }
  // zaxira: createdAt — Toshkent vaqti (UTC+5)
  const t = Date.parse(created);
  return Number.isFinite(t) ? new Date(t - 5 * 3600_000).toISOString() : "";
}
// qoplama turi: RCR dagi 3 boʻlakli guruh (masalan WET SNOW/WET SNOW/WET SNOW)
function rcrSurf(rcr: string): string[] {
  const m = rcr.match(/\b(?:NR|\d+)\/(?:NR|\d+)\/(?:NR|\d+)\s+(?:NR|\d+)\/(?:NR|\d+)\/(?:NR|\d+)\s+([A-Z][A-Z ]*?)\/([A-Z][A-Z ]*?)\/([A-Z][A-Z ]*?)(?=\s+[A-Z0-9]+[.\s]|\s*$|\s+\d)/);
  return m ? [m[1], m[2], m[3]].map((s) => s.trim()) : [];
}
const num = (v: any) => (v == null || v === "" ? null : Number.isFinite(+v) ? +v : null);
const devOf = (rcr: string) => (rcr.match(/FRICTION COEFFICIENTS[^.]*?\s(ATT[-\w]*)/) || [])[1] || null;

async function load(): Promise<GrfAirport[]> {
  const c = cfg();
  if (!c) return [];
  const back: Record<string, string> = Object.fromEntries(Object.entries(ICAO).map(([a, i]) => [i, a]));
  // 1) oxirgi 3 kundagi hisobotlar — har yoʻlakning eng yangisi; 2) 30 kundagi oʻlchangan koeffitsientli hisobotlar
  const [recent, meas] = await Promise.all([
    get(c, { from: day(3), size: "500" }),
    get(c, { from: day(30), query: "FRICTION", size: "500" }).catch(() => [] as any[]),
  ]);
  const byRwy = new Map<string, GrfRunway & { ap: string }>();
  const ord = (x: any) => Date.parse(x.createdAt || "") || 0;
  for (const x of recent.filter((x) => OK_STATUS.has(x.applicationStatus)).sort((a, b) => ord(b) - ord(a))) {
    const ap = back[x.airportDto?.airportCode || x.runwayDto?.airportDto?.airportCode];
    const rwy = String(x.runwayDto?.runwayDesignation || x.runwayDto?.name || "");
    if (!ap || !rwy || byRwy.has(ap + "|" + rwy)) continue;
    const rcr = String(x.finalRCR || "").replace(/\s+/g, " ");
    const surf = rcrSurf(rcr);
    const th = (Array.isArray(x.runwayThirds) ? x.runwayThirds : []).slice().sort((a: any, b: any) => (a.partNumber || 0) - (b.partNumber || 0));
    byRwy.set(ap + "|" + rwy, {
      ap, rwy, at: rcrTime(rcr, x.createdAt), temp: num(x.ambientTemperature), device: devOf(rcr), lastFc: null,
      thirds: th.map((t: any, i: number) => ({
        cc: num(t.rwycValue), surf: surf[i] || String(t.surfaceCondition || "").replace(/_/g, " "),
        cov: num(t.coveragePercentage), depth: num(t.depthMm), fc: num(t.frictionCoefficient),
      })),
    });
  }
  for (const x of meas.filter((x) => OK_STATUS.has(x.applicationStatus)).sort((a, b) => ord(b) - ord(a))) {
    const ap = back[x.airportDto?.airportCode || x.runwayDto?.airportDto?.airportCode];
    const rwy = String(x.runwayDto?.runwayDesignation || x.runwayDto?.name || "");
    const cur = byRwy.get(ap + "|" + rwy);
    if (!cur || cur.lastFc) continue;
    const fc = (Array.isArray(x.runwayThirds) ? x.runwayThirds : []).slice().sort((a: any, b: any) => (a.partNumber || 0) - (b.partNumber || 0)).map((t: any) => num(t.frictionCoefficient));
    if (!fc.some((v: number | null) => v != null)) continue;
    const rcr = String(x.finalRCR || "").replace(/\s+/g, " ");
    cur.lastFc = { at: rcrTime(rcr, x.createdAt), fc, device: devOf(rcr) };
  }
  const out: Record<string, GrfAirport> = {};
  for (const r of byRwy.values()) {
    const { ap, ...rw } = r;
    (out[ap] ||= { ap, runways: [] }).runways.push(rw);
  }
  Object.values(out).forEach((a) => a.runways.sort((x, y) => x.rwy.localeCompare(y.rwy)));
  return Object.values(out);
}

export async function getGrf(): Promise<GrfAirport[]> {
  if (g.__grf && Date.now() - g.__grf.at < CACHE_MS) return g.__grf.data;
  if (g.__grfP) return g.__grfP;
  g.__grfP = load()
    .then((data) => { g.__grf = { at: Date.now(), data }; return data; })
    .catch(() => g.__grf?.data || []) // xato boʻlsa — oxirgi yaxshi maʼlumot (manzil/IP siz)
    .finally(() => { g.__grfP = null; });
  return g.__grfP;
}
