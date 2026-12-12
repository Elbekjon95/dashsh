"use client";
// Telemetriya: aeroportlardagi ekologik monitoring (havo sifati) stansiyalari — Oʻzbekiston xaritasida.
// Maʼlumot /api/telemetry dan (server stansiyalarga oʻzi murojaat qiladi; manzillar brauzerga chiqmaydi).
import { Fragment, useEffect, useId, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { AP_FULL, AP_LIST, COORDS, REG_NAME, REG_SHORT } from "@/lib/static";
import { ChevL, ChevR, apHolatlari, useDash, type ApHolat } from "@/lib/dash";
import { AP_REGION, NAMED, UZ_PATHS, uzProject } from "@/lib/uzcalc";
import { ICONS } from "../UzMap";

type Param = { key: string; value: number | null; unit: string };
// havo sifati — OpenWeather modeli (stansiya ishlamaganda; taxminiy)
type Air = { ap: string; at?: string; params: Param[]; ok: boolean };
type Station = { ap: string | null; name: string; org: string; address?: string; kind: string; ts: string; params: Param[]; ok: boolean; err?: string; got?: string; stale?: boolean };

// maʼlumot qachon olingani — Toshkent vaqti, soat:daqiqa
// bugun boʻlsa — soat:daqiqa, boshqa kun boʻlsa — sana bilan (Toshkent vaqti)
const hm = (iso?: string) => {
  if (!iso) return "";
  const d = new Date(iso);
  if (isNaN(+d)) return "";
  const tz = { timeZone: "Asia/Tashkent" } as const;
  const day = (x: Date) => x.toLocaleDateString("ru-RU", tz);
  const t = d.toLocaleTimeString("ru-RU", { ...tz, hour: "2-digit", minute: "2-digit" });
  return day(d) === day(new Date()) ? t : day(d) + " " + t;
};

// stansiya turi (API "station name" maydoni) — tushunarli nom
const KIND: Record<string, string> = { fonoviy: "fon stansiyasi", "фоновый": "fon stansiyasi", "фоновая": "fon stansiyasi" };
const kindName = (k: string) => KIND[k.trim().toLowerCase()] || k;

// viloyat konturining chegarasi [x0, y0, x1, y1] (xarita koordinatalarida)
const REG_BOX: Record<string, [number, number, number, number]> = Object.fromEntries(UZ_PATHS.map((r) => {
  const n = (r.d.match(/-?\d+(?:\.\d+)?/g) || []).map(Number);
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = 0; i + 1 < n.length; i += 2) { x0 = Math.min(x0, n[i]); x1 = Math.max(x1, n[i]); y0 = Math.min(y0, n[i + 1]); y1 = Math.max(y1, n[i + 1]); }
  return [r.iso, [x0, y0, x1, y1]];
}));
// xarita: viewBox -8 -8 1016 676 → markaz (500, 330)
function zoomTo(iso?: string | null): { k: number; tx: number; ty: number } {
  const b = iso ? REG_BOX[iso] : null;
  if (!b || !Number.isFinite(b[0])) return { k: 1, tx: 0, ty: 0 };
  const cx = (b[0] + b[2]) / 2, cy = (b[1] + b[3]) / 2;
  const w = Math.max((b[2] - b[0]) * 1.45, 300), h = Math.max((b[3] - b[1]) * 1.45, 200); // kichik viloyatda ham atrofi koʻrinsin
  const k = Math.min(1016 / w, 676 / h, 3.2);
  return { k, tx: 500 - cx * k, ty: 330 - cy * k };
}
type Zoom = { k: number; tx: number; ty: number };
const ZOOM_MS = 1000;
function useZoom(target: Zoom): Zoom {
  const [z, setZ] = useState<Zoom>(target);
  const cur = useRef(z);
  const key = target.k.toFixed(4) + "," + target.tx.toFixed(2) + "," + target.ty.toFixed(2);
  useEffect(() => {
    const [k, tx, ty] = key.split(",").map(Number);
    const from = cur.current, t0 = performance.now();
    const reduce = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    let id = 0;
    const step = (now: number) => {
      const p = reduce ? 1 : Math.min(1, (now - t0) / ZOOM_MS);
      const e = p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2; // easeInOutCubic
      // masshtab logarifmik oraliqda — yaqinlashish bir tekis koʻrinadi
      const kk = Math.exp(Math.log(from.k) + (Math.log(k) - Math.log(from.k)) * e);
      const nz = { k: kk, tx: from.tx + (tx - from.tx) * e, ty: from.ty + (ty - from.ty) * e };
      cur.current = nz; setZ(nz);
      if (p < 1) id = requestAnimationFrame(step);
    };
    id = requestAnimationFrame(step);
    return () => cancelAnimationFrame(id);
  }, [key]);
  return z;
}
const PLAY_MS = 16_000; // slayder: har bir aeroport 16 s koʻrsatiladi
const PAGE_MS = 8_000; // aeroport ichidagi slayder: 2 sahifa, har biri 8 s
const REFRESH_MS = 60_000;

// kichik chiziqli ikonkalar (lucide uslubida) — har bir koʻrsatkich bir qarashda tushunarli boʻlishi uchun
const Ic = ({ children }: { children: ReactNode }) => (
  <svg className="uzm__ic" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>
);
const TI: Record<string, ReactNode> = {
  thermo: <Ic><path d="M14 4v10.54a4 4 0 1 1-4 0V4a2 2 0 0 1 4 0Z" /></Ic>,
  drop: <Ic><path d="M12 22a7 7 0 0 0 7-7c0-2-1-3.9-3-5.5s-3.5-4-4-6.5c-.5 2.5-2 4.9-4 6.5C6 11.1 5 13 5 15a7 7 0 0 0 7 7z" /></Ic>,
  gauge: <Ic><path d="m12 14 4-4" /><path d="M3.34 19a10 10 0 1 1 17.32 0" /></Ic>,
  wind: <Ic><path d="M17.7 7.7a2.5 2.5 0 1 1 1.8 4.3H2" /><path d="M9.6 4.6A2 2 0 1 1 11 8H2" /><path d="M12.6 19.4A2 2 0 1 0 14 16H2" /></Ic>,
  compass: <Ic><circle cx="12" cy="12" r="10" /><path d="m16.24 7.76-2.12 6.36-6.36 2.12 2.12-6.36z" /></Ic>,
  dust: <Ic><circle cx="7" cy="7" r="1.5" /><circle cx="16" cy="6" r="1" /><circle cx="12" cy="12" r="2" /><circle cx="18" cy="14" r="1.5" /><circle cx="6" cy="16" r="1" /><circle cx="13" cy="19" r="1" /></Ic>,
  dustBig: <Ic><circle cx="7" cy="7" r="2.5" /><circle cx="16.5" cy="8" r="2" /><circle cx="11" cy="16" r="3" /><circle cx="18.5" cy="17" r="1.5" /></Ic>,
  cloud: <Ic><path d="M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z" /></Ic>,
  factory: <Ic><path d="M2 20a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V8l-7 5V8l-7 5V4a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2Z" /><path d="M17 18h1M12 18h1M7 18h1" /></Ic>,
  flame: <Ic><path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.07-2.14-.22-4.05 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.15.43-2.29 1-3a2.5 2.5 0 0 0 2.5 2.5z" /></Ic>,
  sun: <Ic><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" /></Ic>,
  warn: <Ic><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3" /><path d="M12 9v4M12 17h.01" /></Ic>,
  flask: <Ic><path d="M10 2v7.31M14 9.3V2M8.5 2h7" /><path d="M14 9.3a6.5 6.5 0 1 1-4 0" /><path d="M5.52 16h12.96" /></Ic>,
  weather: <Ic><path d="M12 2v2M4.93 4.93l1.41 1.41M20 12h2M19.07 4.93l-1.41 1.41M15.95 12.65a4 4 0 0 0-5.93-4.6" /><path d="M13 22H7a5 5 0 1 1 4.9-6H13a3 3 0 0 1 0 6Z" /></Ic>,
  dot: <Ic><circle cx="12" cy="12" r="3" /></Ic>,
};

// aeroportlarning rasmiy nomi (stansiyalar tashkilot nomini turli tilda yuboradi — bir xil koʻrinishi uchun; tarjimasi lugʻatda)
const AP_OFC: Record<string, string> = {
  TAS: "Islom Karimov nomidagi Toshkent xalqaro aeroporti", SKD: "Samarqand xalqaro aeroporti", BHK: "Buxoro xalqaro aeroporti",
  UGC: "Urganch xalqaro aeroporti", NMA: "Namangan xalqaro aeroporti", FEG: "Fargʻona xalqaro aeroporti", NVI: "Navoiy xalqaro aeroporti",
  TMJ: "Termiz xalqaro aeroporti", NCU: "Nukus xalqaro aeroporti", KSQ: "Qarshi xalqaro aeroporti", AZN: "Andijon xalqaro aeroporti",
};

// koʻrsatkich nomi, ikonkasi, guruhi va kasr xonalari
const META: Record<string, { l: string; ic: string; g: "w" | "d" | "g"; d: number }> = {
  TEMP: { l: "Harorat", ic: "thermo", g: "w", d: 1 },
  HUM: { l: "Namlik", ic: "drop", g: "w", d: 0 },
  PRESS: { l: "Bosim", ic: "gauge", g: "w", d: 0 },
  WIND_S: { l: "Shamol tezligi", ic: "wind", g: "w", d: 1 },
  WIND_D: { l: "Shamol yoʻnalishi", ic: "compass", g: "w", d: 0 },
  "PM2.5": { l: "Chang PM2.5", ic: "dust", g: "d", d: 1 },
  PM10: { l: "Chang PM10", ic: "dustBig", g: "d", d: 1 },
  NO2: { l: "Azot dioksidi NO₂", ic: "cloud", g: "g", d: 3 },
  SO2: { l: "Oltingugurt dioksidi SO₂", ic: "factory", g: "g", d: 3 },
  CO: { l: "Is gazi CO", ic: "flame", g: "g", d: 2 },
  O3: { l: "Ozon O₃", ic: "sun", g: "g", d: 3 },
  H2S: { l: "Vodorod sulfid H₂S", ic: "warn", g: "g", d: 3 },
  NH3: { l: "Ammiak NH₃", ic: "flask", g: "g", d: 3 },
};
const GROUPS: { g: "w" | "d" | "g" | "x"; t: string; ic: string }[] = [
  { g: "w", t: "Ob-havo", ic: "weather" },
  { g: "d", t: "Changlar (zarrachalar)", ic: "dust" },
  { g: "g", t: "Gazlar", ic: "factory" },
  { g: "x", t: "Boshqa", ic: "dot" },
];
const ORDER = Object.keys(META);

const fmt = (v: number | null, d: number) => (v == null ? "—" : new Intl.NumberFormat("ru-RU", { minimumFractionDigits: 0, maximumFractionDigits: d }).format(v));
const unitTxt = (u: string) => u.replace(/^ug\/m3$/i, "µg/m³").replace(/^mg\/m3$/i, "mg/m³").replace(/^hpa$/i, "hPa");


// ---------------------------------------------------------------- jonli ikonkalar
// Har bir harakat haqiqiy qiymatni koʻrsatadi: shamol tezligi — oqim tezligi, yoʻnalish — strelka burchagi,
// harorat va namlik — toʻlish darajasi, chang — zarrachalar soni. Gazlar — yangi oʻlchov kelganda bir marta "nafas oladi".
// Kompyuterda "harakatni kamaytirish" yoqilgan boʻlsa, animatsiya oʻchadi (globals.css).
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const DROP = "M12 22a7 7 0 0 0 7-7c0-2-1-3.9-3-5.5s-3.5-4-4-6.5c-.5 2.5-2 4.9-4 6.5C6 11.1 5 13 5 15a7 7 0 0 0 7 7z";
const PARTS: [number, number][] = [[7, 7], [16, 6], [12, 12], [18, 14], [6, 16], [13, 19], [9, 10]];

function AnimIcon({ k, v, ic }: { k: string; v: number | null; ic: string }) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const n = v ?? 0;
  const svg = (cls: string, children: ReactNode, style?: CSSProperties) => (
    <svg className={"uzm__ic tel-ai " + cls} width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={style}>{children}</svg>
  );
  if (v == null) return <>{TI[ic]}</>;
  switch (k) {
    case "WIND_S": {
      const d = n > 0.2 ? Math.max(0.3, 1.8 - Math.min(n, 15) * 0.1) : 0; // tezroq shamol — tezroq oqim; shamolsiz — harakatsiz
      return svg("tel-a-wind" + (d ? "" : " is-still"), <>
        <path d="M17.7 7.7a2.5 2.5 0 1 1 1.8 4.3H2" />
        <path d="M9.6 4.6A2 2 0 1 1 11 8H2" style={{ animationDelay: "-0.4s" }} />
        <path d="M12.6 19.4A2 2 0 1 0 14 16H2" style={{ animationDelay: "-0.8s" }} />
      </>, { "--d": d + "s" } as CSSProperties);
    }
    case "WIND_D":
      // strelka shamol esayotgan tomonga qaraydi (manba yoʻnalishi + 180°)
      return svg("", <>
        <circle cx="12" cy="12" r="10" />
        <g className="tel-a-turn" style={{ "--deg": n + 180 + "deg", "--from": "0deg", transformOrigin: "12px 12px" } as CSSProperties}>
          <path d="M12 5.5l2.6 6.5H9.4z" fill="currentColor" />
          <path d="M9.4 12h5.2L12 18.5z" />
        </g>
      </>);
    case "PRESS": {
      const a = clamp((n - 850) / 200, 0, 1) * 180 - 90; // 850…1050 hPa → strelka −90°…+90°
      return svg("", <>
        <path d="M3.34 19a10 10 0 1 1 17.32 0" />
        <g className="tel-a-turn" style={{ "--deg": a + "deg", "--from": "-90deg", transformOrigin: "12px 15px" } as CSSProperties}><path d="M12 15V8" /></g>
        <circle cx="12" cy="15" r="1.3" fill="currentColor" stroke="none" />
      </>);
    }
    case "TEMP": {
      const f = clamp((n + 20) / 65, 0.06, 1), hue = Math.round(210 - f * 210), col = "hsl(" + hue + " 75% 50%)"; // −20 °C koʻk … +45 °C qizil
      const top = 14.5 - f * 9.5;
      return svg("", <>
        <path d="M14 4v10.54a4 4 0 1 1-4 0V4a2 2 0 0 1 4 0Z" />
        <rect className="tel-a-grow" x="11" y={top} width="2" height={17.5 - top} rx="1" fill={col} stroke="none" />
        <circle cx="12" cy="17.5" r="2.2" fill={col} stroke="none" />
      </>);
    }
    case "HUM": {
      const f = clamp(n / 100, 0, 1);
      return svg("", <>
        <defs><clipPath id={"h" + uid}><path d={DROP} /></clipPath></defs>
        <g clipPath={"url(#h" + uid + ")"}><rect className="tel-a-rise" x="0" y={22 - f * 20} width="24" height={f * 20 + 2} fill="currentColor" opacity="0.35" stroke="none" /></g>
        <path d={DROP} />
      </>);
    }
    case "PM2.5":
    case "PM10": {
      const big = k === "PM10", cnt = clamp(2 + Math.round(n / (big ? 15 : 8)), 2, PARTS.length); // chang koʻp — zarracha koʻp
      return svg("", PARTS.slice(0, cnt).map(([x, y], i) => (
        <circle key={i} className="tel-a-float" cx={x} cy={y} r={big ? (i % 2 ? 2 : 2.6) : (i % 2 ? 1 : 1.6)} fill={i % 3 === 0 ? "currentColor" : "none"}
          style={{ animationDelay: -i * 0.5 + "s", animationDuration: 1.8 + i * 0.3 + "s" }} />
      )));
    }
    // gazlar — yengil, doimiy harakat (har biri oʻz maʼnosiga mos)
    case "NO2": // bulut sekin suzadi
      return svg("tel-a-drift", <path d="M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z" />);
    case "SO2": // zavod moʻrisidan tutun koʻtariladi
      return svg("", <>
        <path d="M2 20a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V8l-7 5V8l-7 5V4a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2Z" />
        <circle className="tel-a-smoke" cx="5" cy="0" r="1.3" />
        <circle className="tel-a-smoke" cx="5" cy="0" r="1.3" style={{ animationDelay: "-1.3s" }} />
      </>, { overflow: "visible" });
    case "CO": // olov lipillaydi
      return svg("", <g className="tel-a-flicker"><path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.07-2.14-.22-4.05 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.15.43-2.29 1-3a2.5 2.5 0 0 0 2.5 2.5z" /></g>);
    case "O3": // quyosh nurlari sekin aylanadi
      return svg("", <>
        <circle cx="12" cy="12" r="4" />
        <g className="tel-a-spin"><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" /></g>
      </>);
    case "H2S": // ogohlantirish belgisi sekin miltillaydi
      return svg("", <>
        <path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3" />
        <path className="tel-a-blink" d="M12 9v4M12 17h.01" />
      </>);
    case "NH3": // kolbada pufakchalar koʻtariladi
      return svg("", <>
        <path d="M10 2v7.31M14 9.3V2M8.5 2h7" /><path d="M14 9.3a6.5 6.5 0 1 1-4 0" />
        <circle className="tel-a-bubble" cx="11" cy="18" r="1" />
        <circle className="tel-a-bubble" cx="13.5" cy="18.5" r="0.8" style={{ animationDelay: "-1s" }} />
      </>);
    default:
      return <span className="tel-a-bob">{TI[ic]}</span>;
  }
}

function ParamTile({ p }: { p: Param }) {
  const m = META[p.key];
  return (
    // ixcham katakcha: chapda jonli ikonka, oʻngda bir qatorli nom va qiymat
    <div className="uzm__tile tel__tile" title={m ? m.l : p.key}>
      <span className="tel__ico"><AnimIcon k={p.key} v={p.value} ic={m ? m.ic : "dot"} /></span>
      <span className="tel__txt">
        <span className="tel__lbl">{m ? m.l : p.key}</span>
        <strong>
          {fmt(p.value, m ? m.d : 2)}
          {p.unit ? <small> {unitTxt(p.unit)}</small> : null}
        </strong>
      </span>
    </div>
  );
}

// ---------------------------------------------------------------- ob-havo (OpenWeather)
type Cond = "clear" | "partly" | "clouds" | "drizzle" | "rain" | "thunder" | "snow" | "fog";
type Wx = { ap: string; cond: Cond; day: boolean; temp: number | null; clouds: number | null; rain1h: number | null; hum?: number | null; press?: number | null; windS?: number | null; windD?: number | null; vis?: number | null; at?: string; src?: "metar" | "ow"; raw?: string; ok: boolean; err?: string };
const COND_NAME: Record<Cond, [string, string]> = { // [kunduz, kechasi]
  clear: ["Quyoshli", "Ochiq osmon"], partly: ["Qisman bulutli", "Qisman bulutli"], clouds: ["Bulutli", "Bulutli"],
  drizzle: ["Mayda yomgʻir", "Mayda yomgʻir"], rain: ["Yomgʻir", "Yomgʻir"], thunder: ["Momaqaldiroq", "Momaqaldiroq"],
  snow: ["Qor", "Qor"], fog: ["Tuman", "Tuman"],
};
const CLOUD = "M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z";

// jonli ob-havo sahnasi: holatga qarab quyosh / oy / bulut / yomgʻir / chaqmoq / qor / tuman
function WxIcon({ w, size = 40 }: { w: Wx; size?: number }) {
  const c = w.cond, night = !w.day;
  const sun = (cx: number, cy: number, rr: number) => (
    <g className="wx-sun">
      <g className="wx-rays" style={{ transformOrigin: cx + "px " + cy + "px" }}>
        {[0, 45, 90, 135, 180, 225, 270, 315].map((a) => { const t = (a * Math.PI) / 180; return <line key={a} x1={cx + Math.cos(t) * (rr + 2)} y1={cy + Math.sin(t) * (rr + 2)} x2={cx + Math.cos(t) * (rr + 4.2)} y2={cy + Math.sin(t) * (rr + 4.2)} />; })}
      </g>
      <circle cx={cx} cy={cy} r={rr} />
    </g>
  );
  const moon = (cx: number, cy: number) => <path className="wx-moon" d={"M" + (cx + 4) + " " + (cy + 3.2) + "A6 6 0 1 1 " + (cx - 1.6) + " " + (cy - 5.4) + "a4.6 4.6 0 0 0 " + 5.6 + " " + 8.6 + "z"} />;
  const sky = night ? moon(9, 8) : sun(9, 8, 4);
  const cloud = (cls = "wx-cloud") => <g className={cls}><path d={CLOUD} transform="translate(1 1) scale(0.92)" /></g>;
  const drops = (n: number, cls: string) => Array.from({ length: n }, (_, i) => <line key={i} className={cls} x1={7 + i * 3.6} y1="19.5" x2={6 + i * 3.6} y2="22.5" style={{ animationDelay: -i * 0.27 + "s" }} />);
  let body: ReactNode;
  if (c === "clear") body = night ? moon(12, 12) : sun(12, 12, 5);
  else if (c === "partly") body = <>{sky}{cloud()}</>;
  else if (c === "clouds") body = <>{cloud("wx-cloud wx-cloud--back")}{cloud()}</>;
  else if (c === "drizzle") body = <>{cloud()}{drops(3, "wx-drop wx-drop--slow")}</>;
  else if (c === "rain") body = <>{cloud()}{drops(4, "wx-drop")}</>;
  else if (c === "thunder") body = <>{cloud()}{drops(3, "wx-drop")}<path className="wx-bolt" d="M13 13l-3 5h3l-2 4.5" /></>;
  else if (c === "snow") body = <>{cloud()}{[0, 1, 2].map((i) => <circle key={i} className="wx-flake" cx={8 + i * 4} cy="20" r="1" style={{ animationDelay: -i * 0.8 + "s" }} />)}</>;
  else body = <>{[8, 12, 16].map((y, i) => <line key={y} className="wx-fog" x1={4 + (i % 2) * 2} y1={y} x2={20 - ((i + 1) % 2) * 2} y2={y} style={{ animationDelay: -i * 0.9 + "s" }} />)}</>;
  return <svg className={"wx wx--" + c + (night ? " wx--night" : "")} width={size} height={size} viewBox="0 0 24 24" fill="none" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ overflow: "visible" }}>{body}</svg>;
}

// Tuman: koʻrinish 250 m dan past boʻlsa — aeroport ishlamayapti deb belgilanadi.
// Manba ustuvorligi: 1) METAR (aerodromning rasmiy hisoboti), 2) stansiya API (koʻrinish datchigi boʻlsa), 3) OpenWeather.
const FOG_MIN = 250;
// bazadagi vaqt ("YYYY-MM-DD HH:MM") → "dd.mm HH:MM"
const hmS = (t?: string) => (t ? t.slice(8, 10) + "." + t.slice(5, 7) + " " + t.slice(11, 16) : "—");
const VIS_KEYS = ["VIS", "VISIBILITY", "MOR"];
const srcName = (w?: Wx) => (w?.src === "metar" ? "METAR" : "OpenWeather");
function visOf(st: Station[], wx?: Wx): { v: number | null; src: "st" | "wx" | null } {
  if (wx && wx.ok && wx.src === "metar" && wx.vis != null) return { v: wx.vis, src: "wx" };
  for (const s of st) {
    if (!s.ok || s.stale) continue;
    const p = s.params.find((x) => VIS_KEYS.includes(x.key.toUpperCase()));
    if (p && p.value != null) return { v: /km/i.test(p.unit) ? p.value * 1000 : p.value, src: "st" };
  }
  return wx && wx.ok && wx.vis != null ? { v: wx.vis, src: "wx" } : { v: null, src: null };
}
const visTxt = (v: number) => (v >= 1000 ? fmt(v / 1000, v % 1000 ? 1 : 0) + " km" : Math.round(v) + " m");

// ───────── METAR deshifrovkasi — hisobot matnini oddiy tilga oʻgirish ─────────
type MRow = { l: string; v: string; tone?: "bad" | "warn" };
const M_AMT: Record<string, string> = { FEW: "Kam bulut (1–2/8)", SCT: "Tarqoq bulut (3–4/8)", BKN: "Koʻp bulut (5–7/8)", OVC: "Yalpi bulut (8/8)" };
const M_INT: Record<string, string> = { "-": "kuchsiz", "+": "kuchli", VC: "yaqin atrofda" };
const M_DSC: Record<string, string> = { MI: "yer usti", BC: "parcha-parcha", PR: "qisman", DR: "past koʻtarilgan", BL: "baland koʻtarilgan", SH: "jala", TS: "momaqaldiroq", FZ: "muzlovchi" };
const M_PH: Record<string, string> = {
  DZ: "mayda yomgʻir", RA: "yomgʻir", SN: "qor", SG: "qor donalari", PL: "muz yomgʻiri", GR: "doʻl", GS: "mayda doʻl", UP: "nomaʼlum yogʻin",
  BR: "yengil tuman (dimka)", FG: "tuman", FU: "tutun", VA: "vulqon kuli", DU: "chang", SA: "qum", HZ: "gʻubor",
  PO: "chang quyuni", SQ: "shkval", FC: "voronka (tornado)", SS: "qum boʻroni", DS: "chang boʻroni",
};
const ms = (v: number, u: string) => Math.round(u === "KT" ? v * 0.5144 : v);
const ftM = (h: string) => Math.round((+h * 30.48) / 10) * 10;
const visTone = (m: number): MRow["tone"] => (m < FOG_MIN ? "bad" : m < 1000 ? "warn" : undefined);
const WX_RE = /^(-|\+|VC)?(MI|BC|PR|DR|BL|SH|TS|FZ)?((?:DZ|RA|SN|SG|PL|GR|GS|UP|BR|FG|FU|VA|DU|SA|HZ|PO|SQ|FC|SS|DS)*)$/;
function wxWords(x: string): string | null {
  const m = x.match(WX_RE);
  if (!m || !(m[2] || m[3])) return null;
  const ph = (m[3].match(/../g) || []).map((p) => M_PH[p]);
  let core: string;
  if (m[2] === "SH" && m[3] === "RA") core = "jala";
  else if (m[2] === "SH") core = ph.join(", ") + " (jala)";
  else if (m[2] === "TS") core = "momaqaldiroq" + (ph.length ? ", " + ph.join(", ") : "");
  else core = [m[2] ? M_DSC[m[2]] : "", ...ph].filter(Boolean).join(" ");
  const w = [m[1] ? M_INT[m[1]] : "", core].filter(Boolean).join(" ");
  return w.charAt(0).toUpperCase() + w.slice(1);
}
const M_ORDER = ["Koʻrinish", "Yoʻlakdagi", "Ob-havo hodisalari", "Vertikal", "Bulut / tuman", "Bulutlilik", "Shamol", "Harorat", "Bosim", "Aerodrom bosimi", "Prognoz", "Boshqa"];
function decodeMetar(raw: string): MRow[] {
  const rows = decodeMetar0(raw);
  const o = (r: MRow) => { const k = M_ORDER.findIndex((p) => r.l.startsWith(p)); return k < 0 ? 99 : k; };
  return rows.sort((a, b) => o(a) - o(b));
}
// trend qismi (TEMPO / BECMG dan keyin): koʻrinish, hodisa, bulut, shamol
function trendTxt(toks: string[]): string {
  return toks.map((x) => {
    let m: RegExpMatchArray | null;
    if ((m = x.match(/^(\d{4})$/))) return "koʻrinish " + (+m[1] >= 9999 ? "10 km+" : visTxt(+m[1]));
    if ((m = x.match(/^(FEW|SCT|BKN|OVC)(\d{3})(CB|TCU)?$/))) return M_AMT[m[1]].toLowerCase() + " " + fmt(ftM(m[2]), 0) + " m" + (m[3] ? " " + m[3] : "");
    if ((m = x.match(/^(\d{3}|VRB)(\d{2,3})(?:G(\d{2,3}))?(KT|MPS)$/))) return "shamol " + ms(+m[2], m[4]) + " m/s" + (m[3] ? ", zarb: " + ms(+m[3], m[4]) + " m/s" : "");
    if ((m = x.match(/^(FM|TL|AT)(\d{4})$/))) return (m[1] === "FM" ? "boshlanishi" : m[1] === "TL" ? "tugashi" : "vaqti") + " UTC " + m[2].slice(0, 2) + ":" + m[2].slice(2);
    if (x === "NSW") return "hodisalar toʻxtaydi";
    if (x === "NSC") return "ahamiyatli bulut yoʻq";
    if (x === "CAVOK") return "CAVOK";
    const w = wxWords(x); return w ? w.toLowerCase() : x;
  }).join(", ");
}
function decodeMetar0(raw: string): MRow[] {
  let t = raw.replace(/=\s*$/, "").trim().split(/\s+/);
  if (t[0] === "METAR" || t[0] === "SPECI") t = t.slice(1);
  t = t.slice(1); // aerodrom kodi
  if (/^\d{6}Z$/.test(t[0] || "")) t = t.slice(1);
  if (t[0] === "AUTO" || t[0] === "COR") t = t.slice(1);
  const rows: MRow[] = [], wx: string[] = [], cl: string[] = [], other: string[] = [];
  let i = 0;
  for (; i < t.length; i++) {
    const x = t[i];
    if (x === "RMK" || x === "NOSIG" || x === "BECMG" || x === "TEMPO") break;
    let m: RegExpMatchArray | null;
    if ((m = x.match(/^(\d{3}|VRB)(\d{2,3})(?:G(\d{2,3}))?(KT|MPS)$/))) {
      const sp = ms(+m[2], m[4]);
      let v = sp === 0 && m[1] !== "VRB" ? "Shtil (shamolsiz)" : (m[1] === "VRB" ? "Oʻzgaruvchan" : +m[1] + "°") + " · " + sp + " m/s";
      if (m[3]) v += " · zarb: " + ms(+m[3], m[4]) + " m/s";
      const vr = (t[i + 1] || "").match(/^(\d{3})V(\d{3})$/);
      if (vr) { v += " · oʻzgaruvchan yoʻnalish: " + +vr[1] + "°–" + +vr[2] + "°"; i++; }
      rows.push({ l: "Shamol", v, tone: sp >= 15 || (m[3] && ms(+m[3], m[4]) >= 15) ? "warn" : undefined });
    } else if (x === "CAVOK") {
      rows.push({ l: "Koʻrinish", v: "10 km va undan ortiq" });
      cl.push("Bulut va xavfli hodisa yoʻq (CAVOK)");
    } else if ((m = x.match(/^(\d{4})(NDV)?$/))) {
      const v = +m[1];
      rows.push({ l: "Koʻrinish", v: v >= 9999 ? "10 km va undan ortiq" : v < 50 ? "< 50 m" : visTxt(v), tone: visTone(v) });
    } else if ((m = x.match(/^R(\d{2}[LCR]?)\/([PM])?(\d{4})(?:V([PM])?(\d{4}))?([UDN])?$/))) {
      const v = +m[3];
      const tr = m[6] === "U" ? " · yaxshilanmoqda" : m[6] === "D" ? " · yomonlashmoqda" : m[6] === "N" ? " · oʻzgarmayapti" : "";
      rows.push({ l: "Yoʻlakdagi koʻrinish (RVR) · RWY " + m[1], v: (m[2] === "M" ? "< " : m[2] === "P" ? "> " : "") + visTxt(v) + (m[5] ? " – " + visTxt(+m[5]) : "") + tr, tone: visTone(v) });
    } else if (wxWords(x)) {
      wx.push(wxWords(x) as string);
    } else if ((m = x.match(/^(FEW|SCT|BKN|OVC)(\d{3})(CB|TCU)?$/))) {
      cl.push(M_AMT[m[1]] + " · " + fmt(ftM(m[2]), 0) + " m" + (m[3] === "CB" ? " · toʻp-yomgʻir buluti (CB)" : m[3] === "TCU" ? " · minorasimon toʻp bulut" : ""));
    } else if ((m = x.match(/^VV(\d{3}|\/\/\/)$/))) {
      rows.push({ l: "Vertikal koʻrinish", v: (m[1] === "///" ? "—" : ftM(m[1]) + " m") + " · osmon koʻrinmaydi", tone: "bad" });
    } else if (x === "NSC" || x === "NCD" || x === "SKC" || x === "CLR") {
      cl.push(x === "NSC" ? "Ahamiyatli bulut yoʻq" : "Bulut yoʻq");
    } else if ((m = x.match(/^(M?\d{2})\/(M?\d{2})?$/))) {
      const n = (s: string) => +s.replace("M", "-");
      rows.push({ l: "Harorat / shudring nuqtasi", v: n(m[1]) + " °C / " + (m[2] ? n(m[2]) + " °C" : "—") });
    } else if ((m = x.match(/^Q(\d{4})$/))) {
      rows.push({ l: "Bosim (QNH)", v: +m[1] + " hPa · " + Math.round(+m[1] * 0.750062) + " mm sim. ust." });
    } else if ((m = x.match(/^A(\d{4})$/))) {
      const h = Math.round(+m[1] / 100 * 33.8639);
      rows.push({ l: "Bosim (QNH)", v: h + " hPa · " + Math.round(h * 0.750062) + " mm sim. ust." });
    } else if (/^R\d{2}[LCR]?\/[\d/]{6}$|^WS\b/.test(x)) {
      // yoʻlak qoplamasi holati / shamol siljishi — koʻrsatmaymiz
    } else other.push(x);
  }
  if (wx.length) rows.push({ l: "Ob-havo hodisalari", v: wx.join(", "), tone: wx.some((w) => /tuman|momaqaldiroq|doʻl|boʻron|shkval|muz/i.test(w)) ? "warn" : undefined });
  if (cl.length) rows.push({ l: "Bulutlilik", v: cl.join("; ") });
  // trend (keyingi 2 soat)
  const rest = t.slice(i);
  const ri = rest.indexOf("RMK");
  const trend = (ri < 0 ? rest : rest.slice(0, ri)).join(" ");
  if (trend === "NOSIG") rows.push({ l: "Prognoz (2 soat)", v: "Ahamiyatli oʻzgarish kutilmaydi" });
  else if (/^BECMG/.test(trend)) rows.push({ l: "Prognoz (2 soat)", v: "Asta-sekin oʻzgaradi: " + trendTxt(trend.split(" ").slice(1)) });
  else if (/^TEMPO/.test(trend)) rows.push({ l: "Prognoz (2 soat)", v: "Vaqtincha: " + trendTxt(trend.split(" ").slice(1)) });
  if (ri >= 0) {
    const rmk = rest.slice(ri + 1), left: string[] = [];
    for (let k = 0; k < rmk.length; k++) {
      const x = rmk[k]; let m: RegExpMatchArray | null;
      if ((m = x.match(/^(?:BASE|QBB)(\d{2,4})$/))) rows.push({ l: "Bulut / tuman quyi chegarasi", v: +m[1] + " m", tone: +m[1] < 60 ? "bad" : +m[1] < 200 ? "warn" : undefined });
      else if ((m = x.match(/^QFE(\d{3,4})(?:\/(\d{3,4}))?$/))) rows.push({ l: "Aerodrom bosimi (QFE)", v: (m[2] ? +m[2] + " hPa · " : "") + +m[1] + " mm sim. ust." });
      else left.push(x);
    }
    if (left.length) other.push(...left);
  }
  if (other.length) rows.push({ l: "Boshqa maʼlumot", v: other.join(" ") });
  return rows;
}
// METAR qatorlari uchun ikonkalar (yorliq boshlanishi boʻyicha)
const MI: Record<string, ReactNode> = {
  eye: <Ic><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" /><circle cx="12" cy="12" r="3" /></Ic>,
  runway: <Ic><path d="M8 22 10 2M16 22 14 2" /><path d="M12 5v2M12 10v2M12 15v2M12 20v1" /></Ic>,
  fog: <Ic><path d="M8 6h10M4 10h16M6 14h14M4 18h12" /></Ic>,
  rain: <Ic><path d="M20 16.6A5 5 0 0 0 18 7h-1.26A8 8 0 1 0 4 15.25" /><path d="M8 19v2M12 19v2M16 19v2M8 13v2M12 13v2M16 13v2" /></Ic>,
  storm: <Ic><path d="M19 16.9A5 5 0 0 0 18 7h-1.26a8 8 0 1 0-11.62 9" /><path d="m13 12-3 5h4l-3 5" /></Ic>,
  snow: <Ic><path d="M20 17.58A5 5 0 0 0 18 8h-1.26A8 8 0 1 0 4 16.25" /><path d="M8 16h.01M8 20h.01M12 18h.01M12 22h.01M16 16h.01M16 20h.01" /></Ic>,
  vert: <Ic><path d="M12 3v18M8 7l4-4 4 4M8 17l4 4 4-4" /></Ic>,
  base: <Ic><path d="M17.5 15H9a6 6 0 1 1 5.7-8h1.8a4 4 0 1 1 0 8Z" /><path d="M3 20h18" /><path d="M12 15v5" /></Ic>,
  cloud: TI.cloud,
  wind: TI.wind,
  thermo: <Ic><path d="M14 4v10.54a4 4 0 1 1-4 0V4a2 2 0 0 1 4 0Z" /></Ic>,
  gauge: <Ic><path d="m12 14 4-4" /><path d="M3.34 19a10 10 0 1 1 17.32 0" /></Ic>,
  clock: <Ic><circle cx="12" cy="12" r="10" /><path d="M12 6v6l4 2" /></Ic>,
  info: <Ic><circle cx="12" cy="12" r="10" /><path d="M12 16v-4M12 8h.01" /></Ic>,
};
function mIcon(r: MRow): ReactNode {
  const l = r.l;
  if (l.startsWith("Koʻrinish")) return MI.eye;
  if (l.startsWith("Yoʻlakdagi")) return MI.runway;
  if (l.startsWith("Ob-havo hodisalari")) return /momaqaldiroq/i.test(r.v) ? MI.storm : /qor|doʻl/i.test(r.v) ? MI.snow : /yomgʻir|jala/i.test(r.v) ? MI.rain : MI.fog;
  if (l.startsWith("Vertikal")) return MI.vert;
  if (l.startsWith("Bulut / tuman")) return MI.base;
  if (l.startsWith("Bulutlilik")) return MI.cloud;
  if (l.startsWith("Shamol")) return MI.wind;
  if (l.startsWith("Harorat")) return MI.thermo;
  if (l.startsWith("Bosim") || l.startsWith("Aerodrom bosimi")) return MI.gauge;
  if (l.startsWith("Prognoz")) return MI.clock;
  return MI.info;
}
// ───────── Uchish-qoʻnish yoʻlagi holati (GRF / RCR) ─────────
type GrfThird = { cc: number | null; surf: string; cov: number | null; depth: number | null; fc: number | null };
type GrfRwy = { rwy: string; at: string; temp: number | null; thirds: GrfThird[]; device: string | null; lastFc: { at: string; fc: (number | null)[]; device: string | null } | null };
type Grf = { ap: string; runways: GrfRwy[] };
const SURF: Record<string, string> = {
  DRY: "Quruq", WET: "Nam", "STANDING WATER": "Turgan suv", "WET SNOW": "Nam qor", "DRY SNOW": "Quruq qor", SLUSH: "Qor botqogʻi",
  ICE: "Muz", "WET ICE": "Nam muz", FROST: "Qirov", "COMPACTED SNOW": "Zichlangan qor", "SPECIALLY PREPARED WINTER RUNWAY": "Maxsus ishlov berilgan",
  "WATER ON TOP OF COMPACTED SNOW": "Zichlangan qor ustida suv", "DRY SNOW ON TOP OF COMPACTED SNOW": "Zichlangan qor ustida quruq qor",
  "WET SNOW ON TOP OF COMPACTED SNOW": "Zichlangan qor ustida nam qor", "DRY SNOW ON TOP OF ICE": "Muz ustida quruq qor", "WET SNOW ON TOP OF ICE": "Muz ustida nam qor",
  "MOISTURIZE SNOW": "Nam qor", NR: "—",
};
const surfTxt = (s: string) => SURF[s.toUpperCase()] || s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();
// RWYCC: 6 — quruq … 0 — juda sirpanchiq (ICAO GRF)
const CC_TXT = ["juda sirpanchiq", "sirpanchiq", "sirpanchiq / oʻrtacha", "oʻrtacha", "oʻrtacha / yaxshi", "yaxshi", "quruq"];
const fcTxt = (v: number | null) => (v == null ? "—" : (v > 1 ? v / 100 : v).toFixed(2).replace(".", ","));
const hmU = (iso: string) => hm(iso) + " (UTC " + iso.slice(11, 16) + ")";
// Qoida: RWYCC = 0 va/yoki ATT-2 (va modifikatsiyalari) bilan oʻlchangan ilashish koeffitsienti 0,18 dan past boʻlsa —
// aerodrom ekspluatatsiyaga yaroqsiz, ilashishni oshirish ishlari talab etiladi.
const FC_MIN = 0.18;
const fcNum = (v: number | null) => (v == null ? null : v > 1 ? v / 100 : v);
const fcLow = (v: number | null) => { const n = fcNum(v); return n != null && n < FC_MIN - 1e-9; };
// RWY 16 → "yoʻnalish ≈160° · qarama-qarshi uchi 34"; 08L → chap parallel yoʻlak
function rwyInfo(d: string): string {
  const m = d.match(/^(\d{1,2})([LCR])?$/);
  if (!m) return "";
  const n = +m[1], opp = ((n + 18 - 1) % 36) + 1;
  const side = m[2] === "L" ? "chap" : m[2] === "R" ? "oʻng" : m[2] === "C" ? "markaziy" : "";
  const oppSide = m[2] === "L" ? "R" : m[2] === "R" ? "L" : m[2] || "";
  return (side ? side + " parallel yoʻlak · " : "") + "yoʻnalish ≈" + n * 10 + "° · qarama-qarshi uchi " + String(opp).padStart(2, "0") + oppSide;
}

function GrfBox({ g }: { g: Grf }) {
  if (!g.runways.length) return null;
  return (
    <div className="tel2__metar tel2__grf">
      <div className="tel2__metar-h"><b>Uchish-qoʻnish yoʻlagi holati va ilashish koeffitsienti</b></div>
      {g.runways.map((r) => {
        const fc = r.thirds.map((t) => t.fc);
        const measured = fc.some((v) => v != null);
        const minCc = Math.min(...r.thirds.map((t) => (t.cc == null ? 6 : t.cc)));
        const why = [
          ...(minCc === 0 ? ["yoʻlak holati kodi 0"] : []),
          ...(fc.some(fcLow) ? ["ilashish koeffitsienti 0,18 dan past"] : []),
        ];
        return (
          <div key={r.rwy} className={"tel2__rwy" + (why.length || minCc <= 2 ? " is-bad" : minCc <= 4 ? " is-warn" : "")}>
            <div className="tel2__rwy-h">
              <span className="tel2__rwy-b" title="RWY (runway) — uchish-qoʻnish yoʻlagi. Raqam — yoʻlakning magnit yoʻnalishi oʻnlik gradusda (16 → ≈160°). L/R — parallel yoʻlaklarning chap/oʻngi.">RWY {r.rwy}<small>{"Uchish-qoʻnish yoʻlagi · " + rwyInfo(r.rwy)}</small></span>
              <span className="tel2__rwy-t">{hmU(r.at)}{r.temp != null ? " · " + r.temp + " °C" : ""}</span>
            </div>
            <div className="tel2__rwy-g">
              {r.thirds.map((t, i) => (
                <div key={i} className={"tel2__cc cc" + (t.cc ?? "x")} title={"RWYCC " + (t.cc ?? "—") + (t.cc != null ? " — " + CC_TXT[t.cc] : "")}>
                  <b>{t.cc ?? "—"}</b>
                  <span>{surfTxt(t.surf)}{t.cov != null && t.surf.toUpperCase() !== "DRY" ? " · " + t.cov + "%" : ""}{t.depth != null ? " · " + t.depth + " mm" : ""}</span>
                </div>
              ))}
              <div className="tel2__fc">
                <span>Ilashish koeffitsienti</span>
                {measured ? (
                  <b>{fc.map((v, i) => <Fragment key={i}>{i ? " / " : ""}<em className={fcLow(v) ? "is-low" : undefined}>{fcTxt(v)}</em></Fragment>)}</b>
                ) : <b className="is-none">oʻlchanmagan</b>}
                {measured && r.device ? <small>{r.device}</small> : !measured && r.lastFc ? <small>{"oxirgi oʻlchov " + hm(r.lastFc.at) + ": " + r.lastFc.fc.map(fcTxt).join(" / ")}</small> : null}
                <small className="tel2__fc-min">chegara: kamida 0,18</small>
              </div>
            </div>
            {why.length ? (
              <div className="tel2__unfit" title="RWYCC = 0 va/yoki ATT-2 turidagi uzluksiz oʻlchash qurilmasi bilan oʻlchangan ilashish koeffitsienti 0,18 dan past boʻlsa, aerodrom ekspluatatsiyaga yaroqsiz hisoblanadi.">
                <b>⛔ Aerodrom ekspluatatsiyaga yaroqsiz</b>
                <span>{"Sabab: " + why.join("; ") + ". Yoʻlakda ilashishni oshirish ishlari oʻtkazilishi talab etiladi."}</span>
              </div>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}

function MetarBox({ w }: { w: Wx }) {
  // har bir aeroportda faqat 3 ta koʻrsatkich: koʻrinish, yoʻlakdagi koʻrinish (RVR), ob-havo hodisalari
  const all = decodeMetar(w.raw || "");
  const find = (p: string) => all.filter((r) => r.l.startsWith(p));
  const vis = find("Koʻrinish"), rvr = find("Yoʻlakdagi"), wxr = find("Ob-havo hodisalari");
  const rows: MRow[] = [
    ...(vis.length ? vis : [{ l: "Koʻrinish", v: "—" }]),
    ...(rvr.length ? rvr : [{ l: "Yoʻlakdagi koʻrinish (RVR)", v: "berilmagan (koʻrinish yaxshi)" }]),
    ...(wxr.length ? wxr : [{ l: "Ob-havo hodisalari", v: "Ahamiyatli hodisa yoʻq" }]),
  ];
  return (
    <div className="tel2__metar" title={"METAR: " + (w.raw || "") + " · manba: aviationweather.gov"}>
      <div className="tel2__metar-h"><b>Aerodrom ob-havo hisoboti (METAR)</b></div>
      <div className="tel2__metar-g">
        {rows.map((r, k) => <div key={k} className={"tel2__mrow" + (r.tone ? " is-" + r.tone : "")}><i className="tel2__mico">{mIcon(r)}</i><span className="tel2__mtxt"><span>{r.l}</span><b>{r.v}</b></span></div>)}
      </div>
    </div>
  );
}

// ob-havo kartochkasi (harorat kartasi ichida): jonli ikonka + holat + yogʻin
// harorat ostidagi qisqa qator: yogʻin yoki bulut · koʻrinish
function WxMeta({ w }: { w?: Wx }) {
  if (!w || !w.ok || w.src === "metar") return null;
  return (
    <span className="tel2__wxmeta">
      {w.rain1h ? <span>{fmt(w.rain1h, 1)} mm/soat</span> : w.clouds != null ? <span>bulut {w.clouds}%</span> : null}
      {w.vis != null ? <span className={w.vis < FOG_MIN ? "tel2__vis is-bad" : "tel2__vis"}>koʻrinish {visTxt(w.vis)}</span> : null}
    </span>
  );
}

function WxChip({ w }: { w?: Wx }) {
  if (!w || !w.ok) return null;
  return (
    <span className="tel2__wx" title={"Ob-havo holati — " + srcName(w)}>
      <WxIcon w={w} size={28} />
      <span>
        <b>{COND_NAME[w.cond][w.day ? 0 : 1]}</b>
      </span>
    </span>
  );
}

// Chang uchun sanitariya meʼyori — oʻrtacha sutkalik REChK (ПДК с.с.), µg/m³.
// Joriy (bir lahzalik) qiymat sutkalik meʼyor bilan taqqoslanadi — taxminiy koʻrsatkich.
const NORM: Record<string, number> = { "PM2.5": 35, PM10: 60 };

function DustCard({ p }: { p: Param }) {
  const m = META[p.key], norm = NORM[p.key], v = p.value;
  const over = v != null && norm != null && v > norm;
  const pct = v == null || !norm ? 0 : Math.min(100, (v / (norm * 2)) * 100); // shkala: 0 … 2×meʼyor; meʼyor — oʻrtada
  return (
    <div className={"tel2__card tel2__dust" + (over ? " is-over" : "")} title={norm ? (m ? m.l : p.key) + " — meʼyor (oʻrtacha sutkalik REChK): " + norm + " µg/m³" : undefined}>
      <div className="tel2__row">
        <span className="tel__ico"><AnimIcon k={p.key} v={p.value} ic={m ? m.ic : "dot"} /></span>
        <span className="tel__txt">
          <span className="tel__lbl">{m ? m.l : p.key}</span>
          <strong>{fmt(v, m ? m.d : 1)}{p.unit ? <small> {unitTxt(p.unit)}</small> : null}</strong>
        </span>
        {norm && v != null ? <span className={"tel2__status" + (over ? " is-over" : "")}>{over ? "Meʼyordan yuqori" : "Meʼyorda"}</span> : null}
      </div>
      {norm ? <div className="tel2__bar"><i style={{ width: pct + "%" }} /><b /></div> : null}
    </div>
  );
}

function Panel({ code, st, wx, air, grf, hol, nav, hold, onHold }: { code: string; st: Station[]; wx?: Wx; air?: Air; grf?: Grf; hol?: ApHolat; nav: ReactNode; hold: boolean; onHold: (v: boolean) => void }) {
  const s = st[0];
  // ichki slayder: 1-sahifa — ob-havo, chang, gazlar; 2-sahifa — METAR va yoʻlak holati (GRF)
  const hasP2 = !!(wx && wx.ok && wx.src === "metar" && wx.raw) || !!(grf && grf.runways.length);
  const [pg, setPg] = useState(0);
  const page = hasP2 ? pg : 0;
  useEffect(() => {
    if (!hasP2 || hold) return;
    const id = setTimeout(() => setPg((x) => 1 - x), PAGE_MS);
    return () => clearTimeout(id);
  }, [hasP2, hold, page]);
  // stansiyadan maʼlumot boʻlmasa — ob-havo koʻrsatkichlari OpenWeather dan
  const fromWx = !(s && s.ok) && !!(wx && wx.ok);
  const wxParams: Param[] = fromWx && wx ? [
    { key: "TEMP", value: wx.temp, unit: "°C" }, { key: "HUM", value: wx.hum ?? null, unit: "%RH" }, { key: "PRESS", value: wx.press ?? null, unit: "hPa" },
    { key: "WIND_S", value: wx.windS ?? null, unit: "m/s" }, { key: "WIND_D", value: wx.windD ?? null, unit: "°" },
  ] : [];
  // manba ustuvorligi (ob-havo): 1) METAR — aerodromning rasmiy oʻlchovi, 2) stansiya, 3) OpenWeather. Chang va gazlar — faqat stansiyadan.
  const metar = !!(wx && wx.ok && wx.src === "metar");
  const wxFill: Param[] = wx && wx.ok ? [
    { key: "TEMP", value: wx.temp, unit: "°C" }, { key: "HUM", value: wx.hum ?? null, unit: "%RH" }, { key: "PRESS", value: wx.press ?? null, unit: "hPa" },
    { key: "WIND_S", value: wx.windS ?? null, unit: "m/s" }, { key: "WIND_D", value: wx.windD ?? null, unit: "°" },
  ] : [];
  // stansiyadan maʼlumot yoʻq — chang va gazlar OpenWeather modelidan (taxminiy)
  const model = fromWx && !!(air && air.ok && air.params.length);
  const base = fromWx ? [...wxParams, ...(model && air ? air.params : [])] : s?.params || [];
  // har bir koʻrsatkich uchun: METAR qiymati (boʻlsa), keyin stansiya qiymati, aks holda OpenWeather qiymati
  const merged: Param[] = base.map((p) => {
    const f = wxFill.find((x) => x.key === p.key && x.value != null);
    if (metar && f) return f;
    return p.value != null || fromWx ? p : f || p;
  });
  if (!fromWx) wxFill.forEach((f) => { if (f.value != null && !merged.some((m) => m.key === f.key)) merged.push(f); });
  // ustuvorlik: 1) zaxiraga yoʻnaltirishlar / qayta qoʻnishlar, 2) tuman (koʻrinish < 250 m)
  const vis = visOf(st, wx), fog = vis.v != null && vis.v < FOG_MIN;
  const closedDiv = hol?.st === "yopiq", reopened = hol?.st === "ochiq";
  const closed = closedDiv || (!reopened && fog);
  const altList = closedDiv ? Array.from(new Set(hol!.div.map((d) => d.qondi))).join(", ") : "";
  const params = merged.slice().sort((a, b) => (ORDER.indexOf(a.key) + 1 || 99) - (ORDER.indexOf(b.key) + 1 || 99));
  const P = (k: string) => params.find((p) => p.key === k);
  const temp = P("TEMP"), hum = P("HUM"), press = P("PRESS"), ws = P("WIND_S"), wd = P("WIND_D");
  const dust = params.filter((p) => META[p.key]?.g === "d");
  const gases = params.filter((p) => (META[p.key]?.g || "x") === "g" || !META[p.key]); // nomaʼlum koʻrsatkichlar ham yoʻqolmasin
  const t = temp?.value ?? (wx && wx.ok ? wx.temp : null); // harorat — stansiya sensori; boʻlmasa OpenWeather
  const small = (p: Param | undefined) => p ? (
    <div className="tel2__card tel2__row">
      <span className="tel__ico"><AnimIcon k={p.key} v={p.value} ic={META[p.key]?.ic || "dot"} /></span>
      <span className="tel__txt">
        <span className="tel__lbl">{(META[p.key]?.l || p.key) + (p.key === "PRESS" && metar ? " (QNH)" : "")}</span>
        <strong>{fmt(p.value, META[p.key]?.d ?? 1)}{p.unit ? <small> {unitTxt(p.unit)}</small> : null}</strong>
      </span>
    </div>
  ) : null;
  const sec = (g: "w" | "d" | "g") => { const x = GROUPS.find((y) => y.g === g)!; return <div className="vg__float-title uzm__ttl tel2__sec"><span className="tel-a-bob">{TI[x.ic]}</span>{x.t}{g === "w" && metar && wx?.at ? <span className="tel2__srcb" title="Aerodromning rasmiy ob-havo hisoboti (METAR) · manba: aviationweather.gov">{"METAR · " + hm(wx.at) + " (UTC " + wx.at.slice(11, 16) + ")"}</span> : g !== "w" && model ? <span className="tel2__srcb tel2__srcb--model" title="Oʻlchov emas: Copernicus CAMS atmosfera modelining hisobi (~40 km katak) · manba: OpenWeather">{"taxminiy (model)" + (air?.at ? " · " + hm(air.at) : "")}</span> : g !== "w" && metar && s && s.ok ? <span className="tel2__srcb">stansiya</span> : null}</div>; };
  return (
    <div className={"vg__float uzm__detail tel2" + (closed ? " tel2--closed" : "")} onMouseEnter={() => onHold(true)} onMouseLeave={() => onHold(false)}>
      <div className="uzm__detail-head tel2__head">
        <div className="uzm__detail-name">
          <span className="uzm__badge">{ICONS.activity}{code}</span>
          <div>
            <h3>{AP_FULL[code] || code}</h3>
            <p className="tel2__sub">
              <span>{(REG_NAME[AP_REGION[code] || ""] || "") + (s && s.name ? " · stansiya " + s.name : "") + (s && s.kind ? " (" + kindName(s.kind) + ")" : "")}</span>
              {s && s.ok && s.stale ? <span className="tel2__stale" title={s.err}>{TI.warn}Aloqa yoʻq · oxirgi maʼlumot</span> : null}
            </p>
          </div>
        </div>
        <div className="tel2__head-r">
          {nav}
        </div>
      </div>
      {!fromWx && !s ? (
        <div className="vg__none">Bu aeroportda meteorologiya stansiyasi ulanmagan</div>
      ) : !fromWx && !s.ok ? (
        <div className="vg__none">Stansiyadan maʼlumot kelmadi: {s.err}</div>
      ) : (
        <div className="tel2__body">
          {hasP2 ? (
            <div className="tel2__tabs" role="tablist">
              {["Ob-havo va havo sifati", "METAR va yoʻlak holati"].map((l, i) => (
                <button key={i} type="button" role="tab" aria-selected={page === i} className={"tel2__tab" + (page === i ? " is-on" : "") + (hold ? " is-hold" : "")} onClick={() => setPg(i)}>
                  <span>{l}</span>{page === i ? <i key={i + "-" + page + "-" + hold} style={{ animationDuration: PAGE_MS + "ms" }} /> : null}
                </button>
              ))}
            </div>
          ) : null}
          {closedDiv ? <div className="tel2__closed">{TI.warn}<span><b>Aeroport ishlamayapti — reyslar zaxiraga yoʻnaltirilmoqda</b>{"Boshlangan: " + hmS(hol!.at) + " · zaxiraga qoʻngan reyslar: " + hol!.div.length + " (" + altList + ")"}</span></div> : null}
          {!closedDiv && !reopened && fog && vis.v != null ? <div className="tel2__closed">{TI.warn}<span><b>Aeroport ishlamayapti — tuman</b>Koʻrinish {visTxt(vis.v)} (250 m dan past) · manba: {vis.src === "st" ? "stansiya" : srcName(wx)}</span></div> : null}
          <div className="tel2__pages">
          <div className={"tel2__page" + (page === 0 ? " is-on" : "")} aria-hidden={page !== 0}>
          {sec("w")}
          <div className="tel2__wgrid">
            <div className="tel2__card tel2__temp">
              <div className="tel2__top">
                <span className="tel__ico"><AnimIcon k="TEMP" v={t} ic="thermo" /></span>
                <WxChip w={wx} />
              </div>
              <div className="tel2__bottom">
                <span className="tel__lbl">{META.TEMP.l}</span>
                <strong className="tel2__big">{fmt(t, 1)}<small> °C</small></strong>
                <WxMeta w={wx} />
              </div>
            </div>
            {small(hum)}
            <div className="tel2__card tel2__wind">
              <div className="tel2__top">
                <span className="tel2__inline"><span className="tel__ico"><AnimIcon k="WIND_S" v={ws?.value ?? null} ic="wind" /></span><span className="tel2__name">Shamol</span></span>
                <span className="tel__ico tel__ico--round"><AnimIcon k="WIND_D" v={wd?.value ?? null} ic="compass" /></span>
              </div>
              <div className="tel2__pair">
                <span><span className="tel__lbl">Tezlik</span><strong>{fmt(ws?.value ?? null, 1)}<small> m/s</small></strong></span>
                <span><span className="tel__lbl">Yoʻnalish</span><strong>{fmt(wd?.value ?? null, 0)}<small> °</small></strong></span>
              </div>
            </div>
            {small(press)}
          </div>
          {dust.length ? <>{sec("d")}<div className="tel2__dgrid">{dust.map((p) => <DustCard key={p.key} p={p} />)}</div></> : null}
          {gases.length ? <>{sec("g")}<div className="uzm__tiles tel__tiles">{gases.map((p) => <ParamTile key={p.key} p={p} />)}</div></> : null}
          </div>
          {hasP2 ? (
            <div className={"tel2__page tel2__page--2" + (page === 1 ? " is-on" : "")} aria-hidden={page !== 1}>
              {wx && wx.ok && wx.src === "metar" && wx.raw ? <MetarBox w={wx} /> : null}
              {grf ? <GrfBox g={grf} /> : null}
            </div>
          ) : null}
          </div>
        </div>
      )}
      {s && s.ok ? (
        <div className="tel2__foot">
          <span>{"Oʻlchov vaqti: " + (s.ts || "—") + (s.got ? " · Maʼlumot olingan: " + hm(s.got) : "")}</span>
          <b title={[s.org, s.address].filter(Boolean).join(" · ")}>{AP_OFC[code] || s.org}</b>
        </div>
      ) : fromWx && wx ? (
        <div className="tel2__foot">
          <span>{"Ob-havo maʼlumoti: " + srcName(wx) + (wx.at && wx.src !== "metar" ? " · oʻlchov vaqti: " + hm(wx.at) + " (UTC " + wx.at.slice(11, 16) + ")" : "")}</span>
          <b>{AP_OFC[code] || AP_FULL[code] || code}</b>
        </div>
      ) : <p className="uzm__note">Maʼlumot har daqiqada yangilanadi.</p>}
    </div>
  );
}

export default function Telemetry() {
  const [data, setData] = useState<{ stations: Station[]; weather?: Wx[]; air?: Air[]; grf?: Grf[]; configured: boolean } | null>(null);
  const [err, setErr] = useState("");
  const [code, setCode] = useState<string | null>(null);
  const [hold, setHold] = useState(false);
  const [hover, setHover] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    const load = async () => {
      try {
        const r = await fetch("/api/telemetry", { cache: "no-store" });
        const j = await r.json();
        if (!r.ok) throw new Error(j.error || "Xato " + r.status);
        if (alive) { setData(j); setErr(""); }
      } catch (e: unknown) {
        if (alive) setErr(e instanceof Error ? e.message : "Xato");
      }
    };
    load();
    const id = setInterval(load, REFRESH_MS);
    return () => { alive = false; clearInterval(id); };
  }, []);

  // aeroport → stansiyalar
  const grfOf = useMemo(() => { const m: Record<string, Grf> = {}; (data?.grf || []).forEach((g) => { m[g.ap] = g; }); return m; }, [data]);
  const airOf = useMemo(() => { const m: Record<string, Air> = {}; (data?.air || []).forEach((a) => { if (a.ok) m[a.ap] = a; }); return m; }, [data]);
  const wxOf = useMemo(() => { const m: Record<string, Wx> = {}; (data?.weather || []).forEach((w) => { if (w.ok) m[w.ap] = w; }); return m; }, [data]);
  const byAp = useMemo(() => {
    const m: Record<string, Station[]> = {};
    (data?.stations || []).forEach((s) => { if (s.ap) (m[s.ap] = m[s.ap] || []).push(s); });
    return m;
  }, [data]);
  const withSt = AP_LIST.filter((a) => (byAp[a] || wxOf[a]) && COORDS[a]); // stansiyasi yoki METAR/ob-havo maʼlumoti bor aeroportlar
  const live = withSt.filter((a) => byAp[a].some((s) => s.ok));
  const { D } = useDash();
  const hol = useMemo(() => apHolatlari(D?.kech_bugun), [D]);
  const closedAp = useMemo(() => new Set(withSt.filter((a) => {
    if (hol[a]) return hol[a].st === "yopiq"; // zaxiraga yoʻnaltirish qoidasi tumandan ustun
    const v = visOf(byAp[a] || [], wxOf[a]).v; return v != null && v < FOG_MIN;
  })), [withSt, byAp, wxOf, hol]);
  const whyClosed = (a: string) => (hol[a]?.st === "yopiq" ? "reyslar zaxira aeroportga yoʻnaltirilmoqda" : "tuman, koʻrinish 250 m dan past");
  const unmapped = (data?.stations || []).filter((s) => !s.ap).length;
  const eff = code && withSt.includes(code) ? code : withSt[0] || "";
  const pickedReg = AP_REGION[eff];
  // tanlangan aeroport viloyatiga yaqinlashish; belgilar (pin, nom) oʻlchami deyarli oʻzgarmasin
  const zm = useZoom(zoomTo(pickedReg));
  const inv = (x: number, y: number) => "translate(" + x + " " + y + ") scale(" + Math.pow(zm.k, -0.75) + ") translate(" + -x + " " + -y + ")";
  const stRegions = new Set(withSt.map((a) => AP_REGION[a]).filter(Boolean) as string[]);

  const pick = (a: string) => setCode(a);
  // slayder: har 8 soniyada keyingi aeroport; qoʻlda tanlansa — taymer qaytadan boshlanadi
  const wKey = withSt.join(",");
  useEffect(() => {
    const list = wKey ? wKey.split(",") : [];
    if (hold || list.length < 2) return;
    const id = setTimeout(() => setCode(list[(list.indexOf(eff) + 1) % list.length]), PLAY_MS);
    return () => clearTimeout(id);
  }, [hold, eff, wKey]);
  const step = (d: number) => { if (!withSt.length) return; const i = withSt.indexOf(eff); pick(withSt[(i + d + withSt.length) % withSt.length]); };
  const foot = hover ? REG_NAME[hover] + ": " + (withSt.filter((a) => AP_REGION[a] === hover).join(", ") || "stansiya yoʻq") : "Aeroportni bosing — uning stansiyasi koʻrsatkichlari oʻngda chiqadi.";

  return (
    <section className="vg__card vg__globe uzm tel3">
      <header className="vg__card-head">
        <div>
          <h2 className="vg__title">
            Meteosharoit — havo sifati
            <span className="vg__badge vg__badge--dark">{data ? live.length + " ta stansiya, " + withSt.length + " ta aeroport" : "yuklanmoqda…"}</span>
          </h2>
          <p className="vg__hint">Aeroportlardagi ekologik monitoring stansiyalari: ob-havo, chang va gazlar. Maʼlumot har daqiqada yangilanadi.</p>
        </div>
      </header>
      {err ? <p className="rng__err" style={{ margin: "0 0 10px" }}>{err}</p> : null}
      {data && !data.configured && !withSt.length ? <div className="vg__none">Meteorologiya stansiyalari sozlanmagan (.env.local da TELEMETRIYA_* manzillari yoʻq).</div> : null}
      <div className="uzm__body">
        <div className="uzm__mapcol">
          <div className="uzm__stage">
            <svg viewBox="-8 -8 1016 676" className="uzm__svg">
              <g className="tel3__zoom" transform={"translate(" + zm.tx + " " + zm.ty + ") scale(" + zm.k + ")"}>
              {UZ_PATHS.map((r) => {
                const has = stRegions.has(r.iso);
                return (
                  <path key={r.iso} d={r.d} className={"uzm__region" + (has ? " live" : "") + (pickedReg === r.iso ? " picked" : "") + (hover === r.iso ? " hot" : "")}
                    style={has ? { fill: "rgba(138,212,196,0.45)" } : undefined}
                    onMouseEnter={() => setHover(r.iso)} onMouseLeave={() => setHover(null)}
                    onClick={has ? () => pick(withSt.find((a) => AP_REGION[a] === r.iso) as string) : undefined} />
                );
              })}
              {UZ_PATHS.map((r) => {
                if (!NAMED[r.iso]) return null;
                const lx = r.label[0], ly = r.label[1] - 22;
                const near = withSt.some((a) => { const c = COORDS[a]; if (!c) return false; const p = uzProject(c[0], c[1]); return Math.abs(p[0] - lx) < 90 && Math.abs(p[1] - ly) < 40; });
                return near ? null : <text key={"n" + r.iso} x={lx} y={ly} textAnchor="middle" className="uzm__rname" transform={inv(lx, ly)}>{REG_SHORT[r.iso]}</text>;
              })}
              {withSt.map((a) => {
                const c = COORDS[a], p = uzProject(c[0], c[1]), has = !!byAp[a], ok = has && byAp[a].some((s) => s.ok), fresh = has && byAp[a].some((s) => s.ok && !s.stale), on = a === eff, r = has || wxOf[a] ? 9 : 4;
                const side = a === "TAS" ? "left" : a === "NMA" ? "up" : a === "FEG" ? "down" : "right";
                const lx = side === "left" ? p[0] - r - 6 : side === "right" ? p[0] + r + 6 : p[0];
                const ly = side === "up" ? p[1] - r - 18 : side === "down" ? p[1] + r + 14 : p[1] - 2;
                return (
                  <g key={a} className={"uzm__pin" + (on ? " on" : "") + (closedAp.has(a) ? " tel__pin--closed" : "")} transform={inv(p[0], p[1])} onClick={() => pick(a)}>
                    {closedAp.has(a) ? <circle cx={p[0]} cy={p[1]} r={r + 6} className="tel__alarm" /> : null}
                    {on ? <circle cx={p[0]} cy={p[1]} r={r + 7} className="uzm__ring" /> : null}
                    {fresh ? <circle cx={p[0]} cy={p[1]} r={r + 4} className="tel__pulse" /> : null}
                    <circle cx={p[0]} cy={p[1]} r={r} className={"uzm__dot" + (has && !ok ? " tel__dot--err" : ok && !fresh ? " tel__dot--stale" : "")} />
                    <text x={lx} y={ly} textAnchor={side === "left" ? "end" : side === "right" ? "start" : "middle"} className="uzm__code">{a}</text>
                    {wxOf[a] ? <svg x={p[0] - 13} y={side === "up" ? p[1] + r + 4 : p[1] - r - 30} width="26" height="26" viewBox="0 0 24 24" overflow="visible" className="tel__mapwx"><WxIcon w={wxOf[a]} size={24} /></svg> : null}
                    <title>{(AP_FULL[a] || a) + (closedAp.has(a) ? " — ISHLAMAYAPTI: " + whyClosed(a) : "") + (has ? (fresh ? " — stansiya ishlayapti" : ok ? " — aloqa uzilgan, oxirgi maʼlumot koʻrsatilmoqda" : " — stansiyadan maʼlumot kelmadi") : " — stansiya ulanmagan") + (wxOf[a] ? " · ob-havo: " + srcName(wxOf[a]) : "")}</title>
                  </g>
                );
              })}
              </g>
            </svg>
          </div>
          <ul className="wmap__top">
            {withSt.map((a) => (
              <li key={a}>
                <button className={(a === eff ? "on" : "") + (closedAp.has(a) ? " tel__chip--closed" : "")} title={(AP_FULL[a] || a) + (closedAp.has(a) ? " — ishlamayapti: " + whyClosed(a) : "")} onClick={() => pick(a)}>
                  <b>{a}</b><span>{AP_FULL[a]}</span>
                </button>
              </li>
            ))}
          </ul>
          <div className="wmap__foot">{foot}{unmapped ? " · " + unmapped + " ta stansiya aeroportga bogʻlanmadi (koordinatasi aeroportlardan uzoq)." : ""}</div>
          <div className="uzm__legend tel3__legend"><span className="tel__leg"><i className="tel__leg-on" />ishlayapti</span><span className="tel__leg"><i className="tel__leg-stale" />aloqa uzilgan</span><span className="tel__leg"><i className="tel__leg-err" />maʼlumot kelmadi</span><span className="tel__leg"><i className="tel__leg-closed" />ishlamayapti (tuman yoki zaxiraga yoʻnaltirish)</span></div>
        </div>
        {eff ? (
          <Panel key={eff} hold={hold} code={eff} st={byAp[eff] || []} wx={wxOf[eff]} air={airOf[eff]} grf={grfOf[eff]} hol={hol[eff]} onHold={setHold}
            nav={withSt.length > 1 ? (
              <div className="uzm__arrows">
                <button aria-label="Oldingi" onClick={() => step(-1)}><ChevL /></button>
                <button aria-label="Keyingi" onClick={() => step(1)}><ChevR /></button>
              </div>
            ) : null} />
        ) : (
          <div className="vg__float uzm__detail"><div className="vg__none">{data ? "Stansiyalar topilmadi" : "Yuklanmoqda…"}</div></div>
        )}
      </div>
    </section>
  );
}
