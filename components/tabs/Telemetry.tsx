"use client";
// Telemetriya: aeroportlardagi ekologik monitoring (havo sifati) stansiyalari — Oʻzbekiston xaritasida.
// Maʼlumot /api/telemetry dan (server stansiyalarga oʻzi murojaat qiladi; manzillar brauzerga chiqmaydi).
import { useEffect, useId, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { AP_FULL, AP_LIST, COORDS, REG_NAME, REG_SHORT } from "@/lib/static";
import { ChevL, ChevR, PauseIcon, PlayIcon, apHolatlari, useDash, type ApHolat } from "@/lib/dash";
import { AP_REGION, NAMED, UZ_PATHS, uzProject } from "@/lib/uzcalc";
import { ICONS } from "../UzMap";

type Param = { key: string; value: number | null; unit: string };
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

const REFRESH_MS = 60_000;
const PLAY_MS = 8_000;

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
type Wx = { ap: string; cond: Cond; day: boolean; temp: number | null; clouds: number | null; rain1h: number | null; hum?: number | null; press?: number | null; windS?: number | null; windD?: number | null; vis?: number | null; at?: string; ok: boolean; err?: string };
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
// Manba ustuvorligi: 1) stansiya API (koʻrinish datchigi boʻlsa), 2) OpenWeather.
const FOG_MIN = 250;
// bazadagi vaqt ("YYYY-MM-DD HH:MM") → "dd.mm HH:MM"
const hmS = (t?: string) => (t ? t.slice(8, 10) + "." + t.slice(5, 7) + " " + t.slice(11, 16) : "—");
const VIS_KEYS = ["VIS", "VISIBILITY", "MOR"];
function visOf(st: Station[], wx?: Wx): { v: number | null; src: "st" | "wx" | null } {
  for (const s of st) {
    if (!s.ok || s.stale) continue;
    const p = s.params.find((x) => VIS_KEYS.includes(x.key.toUpperCase()));
    if (p && p.value != null) return { v: /km/i.test(p.unit) ? p.value * 1000 : p.value, src: "st" };
  }
  return wx && wx.ok && wx.vis != null ? { v: wx.vis, src: "wx" } : { v: null, src: null };
}
const visTxt = (v: number) => (v >= 1000 ? fmt(v / 1000, v % 1000 ? 1 : 0) + " km" : Math.round(v) + " m");

// ob-havo kartochkasi (harorat kartasi ichida): jonli ikonka + holat + yogʻin
// harorat ostidagi qisqa qator: yogʻin yoki bulut · koʻrinish
function WxMeta({ w }: { w?: Wx }) {
  if (!w || !w.ok) return null;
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
    <span className="tel2__wx" title="Ob-havo holati — OpenWeather">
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

function Panel({ code, st, wx, hol, onEnter, onLeave, nav }: { code: string; st: Station[]; wx?: Wx; hol?: ApHolat; onEnter: () => void; onLeave: () => void; nav: ReactNode }) {
  const s = st[0];
  // stansiyadan maʼlumot boʻlmasa — ob-havo koʻrsatkichlari OpenWeather dan
  const fromWx = !(s && s.ok) && !!(wx && wx.ok);
  const wxParams: Param[] = fromWx && wx ? [
    { key: "TEMP", value: wx.temp, unit: "°C" }, { key: "HUM", value: wx.hum ?? null, unit: "%RH" }, { key: "PRESS", value: wx.press ?? null, unit: "hPa" },
    { key: "WIND_S", value: wx.windS ?? null, unit: "m/s" }, { key: "WIND_D", value: wx.windD ?? null, unit: "°" },
  ] : [];
  // manba ustuvorligi: stansiya koʻrsatkichi bor boʻlsa — u; yoʻq boʻlsa — OpenWeather
  const wxFill: Param[] = wx && wx.ok ? [
    { key: "TEMP", value: wx.temp, unit: "°C" }, { key: "HUM", value: wx.hum ?? null, unit: "%RH" }, { key: "PRESS", value: wx.press ?? null, unit: "hPa" },
    { key: "WIND_S", value: wx.windS ?? null, unit: "m/s" }, { key: "WIND_D", value: wx.windD ?? null, unit: "°" },
  ] : [];
  const base = fromWx ? wxParams : s?.params || [];
  // har bir koʻrsatkich uchun: stansiya qiymati (null boʻlmasa), aks holda OpenWeather qiymati
  const merged: Param[] = base.map((p) => (p.value != null || fromWx ? p : wxFill.find((f) => f.key === p.key && f.value != null) || p));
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
        <span className="tel__lbl">{META[p.key]?.l || p.key}</span>
        <strong>{fmt(p.value, META[p.key]?.d ?? 1)}{p.unit ? <small> {unitTxt(p.unit)}</small> : null}</strong>
      </span>
    </div>
  ) : null;
  const sec = (g: "w" | "d" | "g") => { const x = GROUPS.find((y) => y.g === g)!; return <div className="vg__float-title uzm__ttl tel2__sec"><span className="tel-a-bob">{TI[x.ic]}</span>{x.t}</div>; };
  return (
    <div className={"vg__float uzm__detail tel2" + (closed ? " tel2--closed" : "")} onMouseEnter={onEnter} onMouseLeave={onLeave}>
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
          {closedDiv ? <div className="tel2__closed">{TI.warn}<span><b>Aeroport ishlamayapti — reyslar zaxiraga yoʻnaltirilmoqda</b>{"Boshlangan: " + hmS(hol!.at) + " · zaxiraga qoʻngan reyslar: " + hol!.div.length + " (" + altList + ")"}</span></div> : null}
          {reopened ? <div className="tel2__open">{TI.warn}<span><b>Aeroport qayta ishlayapti</b>{"Qayta ochilgan: " + hmS(hol!.at) + " · zaxiraga yoʻnaltirishlardan keyin 2 ta reys qoʻndi"}</span></div> : null}
          {!closedDiv && !reopened && fog && vis.v != null ? <div className="tel2__closed">{TI.warn}<span><b>Aeroport ishlamayapti — tuman</b>Koʻrinish {visTxt(vis.v)} (250 m dan past) · manba: {vis.src === "st" ? "stansiya" : "OpenWeather"}</span></div> : null}
          {fromWx ? <div className="tel2__nost">{TI.warn}<span>{s ? "Stansiyadan maʼlumot kelmadi: " + (s.err || "aloqa yoʻq") : "Bu aeroportda meteorologiya stansiyasi ulanmagan"}. Ob-havo koʻrsatkichlari OpenWeather xizmatidan; chang va gazlar stansiya ulanganda koʻrinadi.</span></div> : null}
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
      )}
      {s && s.ok ? (
        <div className="tel2__foot">
          <span>{"Oʻlchov vaqti: " + (s.ts || "—") + (s.got ? " · Maʼlumot olingan: " + hm(s.got) : "")}</span>
          <b title={[s.org, s.address].filter(Boolean).join(" · ")}>{AP_OFC[code] || s.org}</b>
        </div>
      ) : fromWx && wx ? (
        <div className="tel2__foot">
          <span>{"Ob-havo maʼlumoti: OpenWeather" + (wx.at ? " · oʻlchov vaqti: " + hm(wx.at) : "")}</span>
          <b>{AP_OFC[code] || AP_FULL[code] || code}</b>
        </div>
      ) : <p className="uzm__note">Maʼlumot har daqiqada yangilanadi.</p>}
    </div>
  );
}

export default function Telemetry() {
  const [data, setData] = useState<{ stations: Station[]; weather?: Wx[]; configured: boolean } | null>(null);
  const [err, setErr] = useState("");
  const [code, setCode] = useState<string | null>(null);
  const [playing, setPlaying] = useState(true);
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
  const wxOf = useMemo(() => { const m: Record<string, Wx> = {}; (data?.weather || []).forEach((w) => { if (w.ok) m[w.ap] = w; }); return m; }, [data]);
  const byAp = useMemo(() => {
    const m: Record<string, Station[]> = {};
    (data?.stations || []).forEach((s) => { if (s.ap) (m[s.ap] = m[s.ap] || []).push(s); });
    return m;
  }, [data]);
  const withSt = AP_LIST.filter((a) => byAp[a] && COORDS[a]);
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
  const stRegions = new Set(withSt.map((a) => AP_REGION[a]).filter(Boolean) as string[]);

  // avtokoʻrsatuv: stansiyali aeroportlar navbat bilan
  const st = useRef({ withSt, eff });
  useEffect(() => { st.current = { withSt, eff }; });
  useEffect(() => {
    if (!playing || hold) return;
    const id = setTimeout(() => {
      const { withSt: w, eff: e } = st.current;
      if (w.length > 1) setCode(w[(w.indexOf(e) + 1) % w.length]);
    }, PLAY_MS);
    return () => clearTimeout(id);
  }, [playing, hold, eff]);

  const pick = (a: string) => { setPlaying(false); setCode(a); };
  const step = (d: number) => { if (!withSt.length) return; const i = withSt.indexOf(eff); pick(withSt[(i + d + withSt.length) % withSt.length]); };
  const foot = hover ? REG_NAME[hover] + ": " + (withSt.filter((a) => AP_REGION[a] === hover).join(", ") || "stansiya yoʻq") : "Aeroportni bosing — uning stansiyasi koʻrsatkichlari oʻngda chiqadi.";

  return (
    <section className="vg__card vg__globe uzm">
      <header className="vg__card-head">
        <div>
          <h2 className="vg__title">
            Meteosharoit — havo sifati
            <span className="vg__badge vg__badge--dark">{data ? live.length + " ta stansiya, " + withSt.length + " ta aeroport" : "yuklanmoqda…"}</span>
          </h2>
          <p className="vg__hint">Aeroportlardagi ekologik monitoring stansiyalari: ob-havo, chang va gazlar. Maʼlumot har daqiqada yangilanadi.</p>
        </div>
      </header>
      <div className="wmap__bar">
        <button className={"uzm__play" + (playing ? " on" : "")} title={playing ? "Avtokoʻrsatuvni toʻxtatish" : "Avtokoʻrsatuv: stansiyalar navbat bilan"} onClick={() => { setPlaying(!playing); setHold(false); }}>
          {playing ? <PauseIcon /> : <PlayIcon />}
          <span>Avtokoʻrsatuv</span>
          {withSt.length ? <small>{playing && hold ? "pauza" : Math.max(1, withSt.indexOf(eff) + 1) + " / " + withSt.length}</small> : null}
        </button>
      </div>
      {err ? <p className="rng__err" style={{ margin: "0 0 10px" }}>{err}</p> : null}
      {data && !data.configured ? <div className="vg__none">Meteorologiya stansiyalari sozlanmagan (.env.local da TELEMETRIYA_* manzillari yoʻq).</div> : null}
      <div className="uzm__body">
        <div className="uzm__mapcol">
          <div className="uzm__stage">
            <svg viewBox="-8 -8 1016 676" className="uzm__svg">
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
                return near ? null : <text key={"n" + r.iso} x={lx} y={ly} textAnchor="middle" className="uzm__rname">{REG_SHORT[r.iso]}</text>;
              })}
              {withSt.map((a) => {
                const c = COORDS[a], p = uzProject(c[0], c[1]), has = !!byAp[a], ok = has && byAp[a].some((s) => s.ok), fresh = has && byAp[a].some((s) => s.ok && !s.stale), on = a === eff, r = has ? 9 : 4;
                const side = a === "TAS" ? "left" : a === "NMA" ? "up" : a === "FEG" ? "down" : "right";
                const lx = side === "left" ? p[0] - r - 6 : side === "right" ? p[0] + r + 6 : p[0];
                const ly = side === "up" ? p[1] - r - 18 : side === "down" ? p[1] + r + 14 : p[1] - 2;
                return (
                  <g key={a} className={"uzm__pin" + (on ? " on" : "") + (closedAp.has(a) ? " tel__pin--closed" : "")} onClick={() => pick(a)}>
                    {closedAp.has(a) ? <circle cx={p[0]} cy={p[1]} r={r + 6} className="tel__alarm" /> : null}
                    {on ? <circle cx={p[0]} cy={p[1]} r={r + 7} className="uzm__ring" /> : null}
                    {fresh ? <circle cx={p[0]} cy={p[1]} r={r + 4} className="tel__pulse" /> : null}
                    <circle cx={p[0]} cy={p[1]} r={r} className={"uzm__dot" + (has && !ok ? " tel__dot--err" : ok && !fresh ? " tel__dot--stale" : "")} />
                    <text x={lx} y={ly} textAnchor={side === "left" ? "end" : side === "right" ? "start" : "middle"} className="uzm__code">{a}</text>
                    {wxOf[a] ? <svg x={p[0] - 13} y={side === "up" ? p[1] + r + 4 : p[1] - r - 30} width="26" height="26" viewBox="0 0 24 24" overflow="visible" className="tel__mapwx"><WxIcon w={wxOf[a]} size={24} /></svg> : null}
                    <title>{(AP_FULL[a] || a) + (closedAp.has(a) ? " — ISHLAMAYAPTI: " + whyClosed(a) : "") + (has ? (fresh ? " — stansiya ishlayapti" : ok ? " — aloqa uzilgan, oxirgi maʼlumot koʻrsatilmoqda" : " — stansiyadan maʼlumot kelmadi") : " — stansiya ulanmagan")}</title>
                  </g>
                );
              })}
            </svg>
            <div className="uzm__legend"><span className="tel__leg"><i className="tel__leg-on" />ishlayapti</span><span className="tel__leg"><i className="tel__leg-stale" />aloqa uzilgan</span><span className="tel__leg"><i className="tel__leg-err" />maʼlumot kelmadi</span><span className="tel__leg"><i className="tel__leg-closed" />ishlamayapti (tuman yoki zaxiraga yoʻnaltirish)</span></div>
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
        </div>
        {eff ? (
          <Panel code={eff} st={byAp[eff] || []} wx={wxOf[eff]} hol={hol[eff]} onEnter={() => setHold(true)} onLeave={() => setHold(false)}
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
