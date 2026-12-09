/* eslint-disable @typescript-eslint/no-explicit-any */
// Aeroportlardagi ob-havo holati (OpenWeather) — FAQAT server tomonida.
// Kalit .env.local dagi OPENWEATHER_API_KEY da; u brauzerga, logga yoki javobga chiqmaydi.
// Holat (quyoshli / bulutli / yomgʻir / qor / tuman …) shu yerdan olinadi; harorat ekranda stansiya sensoridan koʻrsatiladi.
import { readFileSync, statSync } from "node:fs";
import path from "node:path";
import { COORDS } from "./static";

export type Cond = "clear" | "partly" | "clouds" | "drizzle" | "rain" | "thunder" | "snow" | "fog";
export type Weather = {
  ap: string;
  cond: Cond;
  day: boolean; // kunduzmi (quyosh chiqqan)
  temp: number | null; // OpenWeather harorati — stansiya harorati boʻlmasa ishlatiladi
  clouds: number | null; // bulut, %
  rain1h: number | null; // soatlik yogʻin, mm
  hum: number | null; // namlik, %
  press: number | null; // bosim, hPa (yer sathida, boʻlmasa dengiz sathida)
  windS: number | null; // shamol tezligi, m/s
  windD: number | null; // shamol yoʻnalishi, °
  vis: number | null; // koʻrinish masofasi, m (OpenWeather koʻpi bilan 10 000 m beradi)
  at?: string; // oʻlchov vaqti (ISO)
  src?: "metar" | "ow"; // manba: aerodrom METAR hisoboti yoki OpenWeather
  raw?: string; // METAR matni (ochiq aviatsiya maʼlumoti)
  ok: boolean;
  err?: string;
};

const CACHE_MS = 10 * 60_000; // ob-havo tez oʻzgarmaydi; 11 aeroport × har 10 daqiqa — bepul limitdan ancha kam
const TIMEOUT_MS = 10_000;
const g = globalThis as unknown as { __wx3?: { at: number; key: string; data: Weather[] }; __wxP?: Promise<Weather[]> | null };

// Next.js .env dagi "$" ni buzishi mumkin — kalitni fayldan oʻzimiz oʻqiymiz, boʻlmasa process.env
function apiKey(): string {
  for (const f of [".env.local", ".env"]) {
    const file = path.join(/*turbopackIgnore: true*/ process.cwd(), f);
    try {
      statSync(file);
      const m = readFileSync(file, "utf8").match(/^\s*OPENWEATHER_API_KEY\s*=\s*(.*?)\s*$/m);
      if (m && m[1]) return m[1].replace(/^["'](.*)["']$/, "$1");
    } catch { /* fayl yoʻq */ }
  }
  return (process.env.OPENWEATHER_API_KEY || "").trim();
}

export const weatherConfigured = () => !!apiKey();

// OpenWeather holat kodi → bizning holatimiz (https://openweathermap.org/weather-conditions)
function condOf(id: number, clouds: number | null): Cond {
  if (id >= 200 && id < 300) return "thunder";
  if (id >= 300 && id < 400) return "drizzle";
  if (id >= 500 && id < 600) return "rain";
  if (id >= 600 && id < 700) return "snow";
  if (id >= 700 && id < 800) return "fog";
  if (id === 800) return "clear";
  if (id === 801 || id === 802 || (clouds != null && clouds < 50)) return "partly";
  return "clouds";
}

async function fetchOne(ap: string, key: string): Promise<Weather> {
  const c = COORDS[ap];
  const fail = (err: string): Weather => ({ ap, cond: "clouds", day: true, temp: null, clouds: null, rain1h: null, hum: null, press: null, windS: null, windD: null, vis: null, ok: false, err });
  if (!c) return fail("koordinata yoʻq");
  const url = "https://api.openweathermap.org/data/2.5/weather?units=metric&lat=" + c[0] + "&lon=" + c[1] + "&appid=" + encodeURIComponent(key);
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS), cache: "no-store" });
    if (r.status === 401) return fail("ob-havo kaliti notoʻgʻri");
    if (r.status === 429) return fail("ob-havo soʻrovlari limiti tugadi");
    if (!r.ok) return fail("ob-havo xizmati xato qaytardi (HTTP " + r.status + ")");
    const j: any = await r.json();
    const id = +(j.weather?.[0]?.id ?? 804), clouds = j.clouds?.all ?? null;
    const now = +(j.dt ?? Date.now() / 1000), sr = +(j.sys?.sunrise ?? 0), ss = +(j.sys?.sunset ?? 0);
    return {
      ap,
      cond: condOf(id, clouds),
      day: sr && ss ? now >= sr && now < ss : String(j.weather?.[0]?.icon || "d").endsWith("d"),
      temp: typeof j.main?.temp === "number" ? j.main.temp : null,
      clouds,
      rain1h: j.rain?.["1h"] ?? j.snow?.["1h"] ?? null,
      hum: typeof j.main?.humidity === "number" ? j.main.humidity : null,
      press: typeof j.main?.grnd_level === "number" ? j.main.grnd_level : typeof j.main?.pressure === "number" ? j.main.pressure : null,
      windS: typeof j.wind?.speed === "number" ? j.wind.speed : null,
      windD: typeof j.wind?.deg === "number" ? j.wind.deg : null,
      vis: typeof j.visibility === "number" ? j.visibility : null,
      at: j.dt ? new Date(j.dt * 1000).toISOString() : undefined,
      src: "ow",
      ok: true,
    };
  } catch (e: any) {
    const code = String(e?.cause?.code || e?.name || "Xato");
    return fail(code === "TimeoutError" ? "ob-havo xizmati javob bermadi" : "ob-havo xizmatiga ulanib boʻlmadi");
  }
}

// ───────── METAR — aerodromning rasmiy ob-havo hisoboti (har 30 daqiqada) ─────────
// Manba: aviationweather.gov (NOAA) ochiq API, kalit talab qilinmaydi. Oʻzbekiston aerodromlari yangi UZxx kodlarida.
export const ICAO: Record<string, string> = {
  TAS: "UZTT", SKD: "UZSS", BHK: "UZSB", NVI: "UZSA", KSQ: "UZSK", TMJ: "UZST",
  NCU: "UZNN", UGC: "UZNU", AZN: "UZFA", FEG: "UZFF", NMA: "UZFN",
};
const METAR_MS = 5 * 60_000;
const METAR_MAX_AGE = 2 * 3600_000; // 2 soatdan eski hisobot — ishlatilmaydi
const gm = globalThis as unknown as { __metar?: { at: number; data: Weather[] }; __metarP?: Promise<Weather[]> | null };

// koʻrinish (m): CAVOK → 10 km; 4 xonali guruh (9999 → 10 km)
function metarVis(raw: string): number | null {
  if (/\sCAVOK\b/.test(raw)) return 10000;
  const m = raw.match(/\s(?:\d{3}|VRB)\d{2,3}(?:G\d{2,3})?(?:KT|MPS)(?:\s\d{3}V\d{3})?\s(\d{4})(?:NDV)?\s/);
  if (!m) return null;
  const v = +m[1];
  return v >= 9999 ? 10000 : v;
}
function metarCond(wx: string, cover: number | null): Cond {
  if (/TS/.test(wx)) return "thunder";
  if (/SN|SG|PL|GS/.test(wx)) return "snow";
  if (/RA|SH|GR/.test(wx)) return "rain";
  if (/DZ/.test(wx)) return "drizzle";
  if (/FG|BR|HZ|FU|DU|SA/.test(wx)) return "fog";
  if (cover == null || cover === 0) return "clear";
  return cover < 50 ? "partly" : "clouds";
}
const COVER: Record<string, number> = { CAVOK: 0, CLR: 0, SKC: 0, NSC: 0, NCD: 0, FEW: 20, SCT: 40, BKN: 75, OVC: 100, OVX: 100 };
// quyosh balandligi boʻyicha kunduz/tun (taxminiy: mahalliy quyosh vaqti 07–18)
function isDay(at: Date, lon: number) { const h = (at.getUTCHours() + at.getUTCMinutes() / 60 + lon / 15 + 24) % 24; return h >= 7 && h < 18; }

async function fetchMetar(): Promise<Weather[]> {
  if (gm.__metar && Date.now() - gm.__metar.at < METAR_MS) return gm.__metar.data;
  if (gm.__metarP) return gm.__metarP;
  const back: Record<string, string> = Object.fromEntries(Object.entries(ICAO).map(([a, i]) => [i, a]));
  const url = "https://aviationweather.gov/api/data/metar?format=json&ids=" + Object.values(ICAO).join(",");
  gm.__metarP = fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS), cache: "no-store" })
    .then(async (r) => {
      if (r.status === 204) return [];
      if (!r.ok) throw new Error("HTTP " + r.status);
      const j: any[] = await r.json();
      const out: Weather[] = [];
      for (const m of Array.isArray(j) ? j : []) {
        const ap = back[m.icaoId];
        if (!ap || out.some((w) => w.ap === ap)) continue; // har aeroport uchun eng yangisi
        const at = new Date(m.reportTime || (m.obsTime ? m.obsTime * 1000 : 0));
        if (!+at || Date.now() - +at > METAR_MAX_AGE) continue;
        const raw = String(m.rawOb || "");
        const t = typeof m.temp === "number" ? m.temp : null, td = typeof m.dewp === "number" ? m.dewp : null;
        // nisbiy namlik — harorat va shudring nuqtasidan (Magnus formulasi)
        const hum = t != null && td != null ? Math.round(100 * Math.exp((17.625 * td) / (243.04 + td)) / Math.exp((17.625 * t) / (243.04 + t))) : null;
        const covers = /\sCAVOK\b/.test(raw) ? [0] : (Array.isArray(m.clouds) ? m.clouds : []).map((c: any) => COVER[c.cover] ?? null).filter((x: any) => x != null);
        const cover = covers.length ? Math.max(...covers) : COVER[m.cover] ?? null;
        const wx = String(m.wxString || "");
        const c = COORDS[ap];
        out.push({
          ap, cond: metarCond(wx, cover), day: c ? isDay(at, c[1]) : true,
          temp: t, clouds: cover, rain1h: null, hum,
          press: typeof m.altim === "number" ? m.altim : null,
          windS: typeof m.wspd === "number" ? Math.round(m.wspd * 0.5144 * 10) / 10 : null,
          windD: typeof m.wdir === "number" ? m.wdir : null,
          vis: metarVis(raw), at: at.toISOString(), src: "metar", raw, ok: true,
        });
      }
      gm.__metar = { at: Date.now(), data: out };
      return out;
    })
    .catch(() => gm.__metar?.data.filter((w) => w.at && Date.now() - +new Date(w.at) < METAR_MAX_AGE) || [])
    .finally(() => { gm.__metarP = null; });
  return gm.__metarP;
}

// Ustuvorlik: 1) METAR (aerodromning rasmiy hisoboti), 2) OpenWeather — METAR boʻlmasa yoki maydoni boʻsh boʻlsa.
export async function getWeather(aps: string[]): Promise<Weather[]> {
  const all = [...new Set([...aps, ...Object.keys(ICAO)])];
  const [met, ow] = await Promise.all([fetchMetar().catch(() => [] as Weather[]), getOpenWeather(all).catch(() => [] as Weather[])]);
  return all.map((a) => {
    const m = met.find((w) => w.ap === a), o = ow.find((w) => w.ap === a && w.ok);
    if (!m) return o || ow.find((w) => w.ap === a);
    if (!o) return m;
    const fill = <K extends keyof Weather>(k: K) => (m[k] ?? o[k]) as Weather[K];
    return { ...m, temp: fill("temp"), hum: fill("hum"), press: fill("press"), windS: fill("windS"), windD: fill("windD"), vis: fill("vis"), rain1h: o.rain1h };
  }).filter((w): w is Weather => !!w);
}

async function getOpenWeather(aps: string[]): Promise<Weather[]> {
  const key = apiKey();
  if (!key || !aps.length) return [];
  const want = [...new Set(aps)].sort().join(",");
  if (g.__wx3 && g.__wx3.key === want && Date.now() - g.__wx3.at < CACHE_MS) return g.__wx3.data;
  if (g.__wxP) return g.__wxP;
  g.__wxP = Promise.all(want.split(",").map((a) => fetchOne(a, key)))
    .then((data) => {
      // xato boʻlsa — oldingi yaxshi holatni saqlab qolamiz
      const prev = g.__wx3?.data || [];
      const merged = data.map((w) => (w.ok ? w : prev.find((p) => p.ap === w.ap && p.ok) || w));
      g.__wx3 = { at: Date.now(), key: want, data: merged };
      return merged;
    })
    .finally(() => { g.__wxP = null; });
  return g.__wxP;
}

// ───────── Havo sifati (OpenWeather Air Pollution) — stansiya ishlamaganda chang va gazlar uchun zaxira ─────────
// Bu oʻlchov emas: Copernicus CAMS atmosfera modelining hisobi (~40 km katak). Ekranda "taxminiy (model)" deb belgilanadi.
// Kalit — oʻsha OPENWEATHER_API_KEY; u faqat serverda ishlatiladi.
export type AirQ = { ap: string; at?: string; params: { key: string; value: number | null; unit: string }[]; ok: boolean };
const AIR_MS = 30 * 60_000; // model soatiga bir yangilanadi
const ga = globalThis as unknown as { __air?: Record<string, { at: number; data: AirQ }> };

async function airOne(ap: string, key: string): Promise<AirQ> {
  const c = COORDS[ap];
  if (!c) return { ap, params: [], ok: false };
  const url = "https://api.openweathermap.org/data/2.5/air_pollution?lat=" + c[0] + "&lon=" + c[1] + "&appid=" + encodeURIComponent(key);
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS), cache: "no-store" });
    if (!r.ok) return { ap, params: [], ok: false };
    const j: any = await r.json();
    const it = j.list?.[0], cm = it?.components || {};
    const ug = (k: string) => (typeof cm[k] === "number" ? cm[k] : null);
    const mg = (k: string) => (typeof cm[k] === "number" ? Math.round(cm[k]) / 1000 : null); // µg/m³ → mg/m³ (stansiya birligi)
    return {
      ap, at: it?.dt ? new Date(it.dt * 1000).toISOString() : undefined, ok: true,
      params: [
        { key: "PM2.5", value: ug("pm2_5"), unit: "ug/m3" }, { key: "PM10", value: ug("pm10"), unit: "ug/m3" },
        { key: "NO2", value: mg("no2"), unit: "mg/m3" }, { key: "SO2", value: mg("so2"), unit: "mg/m3" },
        { key: "CO", value: mg("co"), unit: "mg/m3" }, { key: "O3", value: mg("o3"), unit: "mg/m3" },
        { key: "NH3", value: mg("nh3"), unit: "mg/m3" },
      ].filter((p) => p.value != null),
    };
  } catch {
    return { ap, params: [], ok: false };
  }
}

export async function getAir(aps: string[]): Promise<AirQ[]> {
  const key = apiKey();
  if (!key || !aps.length) return [];
  const cache = (ga.__air ||= {});
  return Promise.all([...new Set(aps)].map(async (a) => {
    const hit = cache[a];
    if (hit && Date.now() - hit.at < AIR_MS) return hit.data;
    const d = await airOne(a, key);
    if (d.ok) cache[a] = { at: Date.now(), data: d };
    return d.ok ? d : hit?.data || d; // xato boʻlsa — oxirgi yaxshi qiymat
  }));
}
