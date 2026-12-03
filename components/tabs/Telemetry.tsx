"use client";
// Telemetriya: aeroportlardagi ekologik monitoring (havo sifati) stansiyalari — Oʻzbekiston xaritasida.
// Maʼlumot /api/telemetry dan (server stansiyalarga oʻzi murojaat qiladi; manzillar brauzerga chiqmaydi).
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AP_FULL, AP_LIST, COORDS, REG_NAME, REG_SHORT } from "@/lib/static";
import { ChevL, ChevR, PauseIcon, PlayIcon } from "@/lib/dash";
import { AP_REGION, NAMED, UZ_PATHS, uzProject } from "@/lib/uzcalc";
import { ICONS } from "../UzMap";

type Param = { key: string; value: number | null; unit: string };
type Station = { ap: string | null; name: string; org: string; kind: string; ts: string; params: Param[]; ok: boolean; err?: string; got?: string; stale?: boolean };

// maʼlumot qachon olingani — Toshkent vaqti, soat:daqiqa
const hm = (iso?: string) => { if (!iso) return ""; const d = new Date(iso); return isNaN(+d) ? "" : d.toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Tashkent" }); };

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

function Arrow({ deg }: { deg: number }) {
  // shamol qayerdan essa — strelka shamol esayotgan tomonga qaraydi
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" style={{ transform: `rotate(${deg + 180}deg)`, verticalAlign: "-2px", marginLeft: 4 }} aria-hidden="true">
      <path d="M12 19V5" /><path d="m5 12 7-7 7 7" />
    </svg>
  );
}

function ParamTile({ p }: { p: Param }) {
  const m = META[p.key];
  return (
    <div className="uzm__tile uzm__tile--c">
      <span className="uzm__tile-label">{TI[m ? m.ic : "dot"]}{m ? m.l : p.key}</span>
      <div className="uzm__tile-row">
        <strong>
          {fmt(p.value, m ? m.d : 2)}
          {p.unit ? <small> {unitTxt(p.unit)}</small> : null}
          {p.key === "WIND_D" && p.value != null ? <Arrow deg={p.value} /> : null}
        </strong>
      </div>
    </div>
  );
}

function Panel({ code, st, onEnter, onLeave, nav }: { code: string; st: Station[]; onEnter: () => void; onLeave: () => void; nav: ReactNode }) {
  const s = st[0];
  const params = (s?.params || []).slice().sort((a, b) => (ORDER.indexOf(a.key) + 1 || 99) - (ORDER.indexOf(b.key) + 1 || 99));
  return (
    <div className="vg__float uzm__detail" onMouseEnter={onEnter} onMouseLeave={onLeave}>
      <div className="uzm__detail-head">
        <div className="uzm__detail-name">
          <span className="uzm__badge">{ICONS.activity}{code}</span>
          <div>
            <h3>{AP_FULL[code] || code}</h3>
            <p>{(REG_NAME[AP_REGION[code] || ""] || "") + (s && s.name ? " · stansiya " + s.name : "") + (s && s.kind ? " (" + s.kind + ")" : "")}</p>
          </div>
        </div>
        {nav}
      </div>
      {!s ? (
        <div className="vg__none">Bu aeroportda telemetriya stansiyasi ulanmagan</div>
      ) : !s.ok ? (
        <div className="vg__none">Stansiyadan maʼlumot kelmadi: {s.err}</div>
      ) : (
        <div className="tel__groups">
          {GROUPS.map((g) => {
            const list = params.filter((p) => (META[p.key]?.g || "x") === g.g);
            if (!list.length) return null;
            return (
              <div key={g.g} className="tel__group">
                <div className="vg__float-title uzm__ttl">{TI[g.ic]}{g.t}</div>
                <div className={"uzm__tiles tel__tiles"}>{list.map((p) => <ParamTile key={p.key} p={p} />)}</div>
              </div>
            );
          })}
        </div>
      )}
      {s && s.ok && s.stale ? (
        <p className="tel__stale">{TI.warn}Stansiya bilan aloqa hozir yoʻq ({s.err}). Koʻrsatilgan maʼlumot soat {hm(s.got)} da olingan.</p>
      ) : null}
      <p className="uzm__note">{s && s.ok ? (s.org ? s.org + " · " : "") + "Oʻlchov vaqti: " + (s.ts || "—") + (st.length > 1 ? " · bu aeroportda " + st.length + " ta stansiya, birinchisi koʻrsatilgan" : "") : "Maʼlumot har daqiqada yangilanadi."}</p>
    </div>
  );
}

export default function Telemetry() {
  const [data, setData] = useState<{ stations: Station[]; configured: boolean } | null>(null);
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
  const byAp = useMemo(() => {
    const m: Record<string, Station[]> = {};
    (data?.stations || []).forEach((s) => { if (s.ap) (m[s.ap] = m[s.ap] || []).push(s); });
    return m;
  }, [data]);
  const withSt = AP_LIST.filter((a) => byAp[a] && COORDS[a]);
  const live = withSt.filter((a) => byAp[a].some((s) => s.ok));
  const unmapped = (data?.stations || []).filter((s) => !s.ap).length;
  const eff = code && COORDS[code] ? code : withSt[0] || AP_LIST.find((a) => COORDS[a]) || "TAS";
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
            Telemetriya — havo sifati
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
      {data && !data.configured ? <div className="vg__none">Telemetriya stansiyalari sozlanmagan (.env.local da TELEMETRIYA_* manzillari yoʻq).</div> : null}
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
                const near = AP_LIST.some((a) => { const c = COORDS[a]; if (!c) return false; const p = uzProject(c[0], c[1]); return Math.abs(p[0] - lx) < 90 && Math.abs(p[1] - ly) < 40; });
                return near ? null : <text key={"n" + r.iso} x={lx} y={ly} textAnchor="middle" className="uzm__rname">{REG_SHORT[r.iso]}</text>;
              })}
              {AP_LIST.filter((a) => COORDS[a]).map((a) => {
                const c = COORDS[a], p = uzProject(c[0], c[1]), has = !!byAp[a], ok = has && byAp[a].some((s) => s.ok), fresh = has && byAp[a].some((s) => s.ok && !s.stale), on = a === eff, r = has ? 9 : 4;
                const side = a === "TAS" ? "left" : a === "NMA" ? "up" : a === "FEG" ? "down" : "right";
                const lx = side === "left" ? p[0] - r - 6 : side === "right" ? p[0] + r + 6 : p[0];
                const ly = side === "up" ? p[1] - r - 18 : side === "down" ? p[1] + r + 14 : p[1] - 2;
                return (
                  <g key={a} className={"uzm__pin" + (on ? " on" : "") + (has ? "" : " tel__pin--off")} onClick={() => pick(a)}>
                    {on ? <circle cx={p[0]} cy={p[1]} r={r + 7} className="uzm__ring" /> : null}
                    {fresh ? <circle cx={p[0]} cy={p[1]} r={r + 4} className="tel__pulse" /> : null}
                    <circle cx={p[0]} cy={p[1]} r={r} className={"uzm__dot" + (has && !ok ? " tel__dot--err" : ok && !fresh ? " tel__dot--stale" : "")} />
                    <text x={lx} y={ly} textAnchor={side === "left" ? "end" : side === "right" ? "start" : "middle"} className="uzm__code">{a}</text>
                    <title>{(AP_FULL[a] || a) + (has ? (fresh ? " — stansiya ishlayapti" : ok ? " — aloqa uzilgan, oxirgi maʼlumot koʻrsatilmoqda" : " — stansiyadan maʼlumot kelmadi") : " — stansiya ulanmagan")}</title>
                  </g>
                );
              })}
            </svg>
            <div className="uzm__legend"><span className="tel__leg"><i className="tel__leg-on" />stansiya bor</span><span className="tel__leg"><i className="tel__leg-off" />stansiya ulanmagan</span></div>
          </div>
          <ul className="wmap__top">
            {AP_LIST.filter((a) => COORDS[a]).sort((x, y) => (byAp[y] ? 1 : 0) - (byAp[x] ? 1 : 0)).map((a) => (
              <li key={a}>
                <button className={(a === eff ? "on" : "") + (byAp[a] ? "" : " tel__chip--off")} title={(AP_FULL[a] || a) + (byAp[a] ? "" : " — stansiya ulanmagan")} onClick={() => pick(a)}>
                  <b>{a}</b><span>{AP_FULL[a]}</span>
                </button>
              </li>
            ))}
          </ul>
          <div className="wmap__foot">{foot}{unmapped ? " · " + unmapped + " ta stansiya aeroportga bogʻlanmadi (koordinatasi aeroportlardan uzoq)." : ""}</div>
        </div>
        <Panel code={eff} st={byAp[eff] || []} onEnter={() => setHold(true)} onLeave={() => setHold(false)}
          nav={withSt.length > 1 ? (
            <div className="uzm__arrows">
              <button aria-label="Oldingi" onClick={() => step(-1)}><ChevL /></button>
              <button aria-label="Keyingi" onClick={() => step(1)}><ChevR /></button>
            </div>
          ) : null} />
      </div>
    </section>
  );
}
