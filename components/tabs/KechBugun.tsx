/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";
// Kechikishlar → "Bugun": bugungi (bazadagi kun) kechikishlar va ob-havo taʼsiri —
// ob-havo sababli kechikkan / bekor qilingan reyslar va zaxira (yondosh) aeroportlarga qoʻnganlar.
import { N, P, sum } from "@/lib/format";
import { TipRow, dGroup, useDash, useLookups } from "@/lib/dash";
import { Card, DataTable, Lines, Rank, Row, Stats, type RankItem } from "../charts";
import { useLang } from "../I18n";
import { useEffect, useState } from "react";

// diagramma balandligi: yuqoridagi kartalar va diagramma bitta ekranga (100vh) sigʻsin.
// Dashboard sahifani 1440 px kenglikka moslab kattalashtiradi (zoom) — shuni hisobga olamiz.
function useFitH(fixed: number, min = 140, max = 300) {
  const [h, setH] = useState(220);
  useEffect(() => {
    const f = () => { const z = Math.max(1, window.innerWidth / 1440); setH(Math.round(Math.min(max, Math.max(min, window.innerHeight / z - fixed)))); };
    f(); window.addEventListener("resize", f);
    return () => window.removeEventListener("resize", f);
  }, [fixed, min, max]);
  return h;
}

const hm = (s?: string | null, bugun?: string) => (!s ? "—" : s.slice(0, 10) === bugun ? s.slice(11, 16) : s.slice(8, 10) + "." + s.slice(5, 7) + " " + s.slice(11, 16));

// Davomiylik: 45 daq · 6 soat 20 daq · 1 kun 35 daq (birliklar tanlangan tilda; lugʻat orqali emas — "4 час" xatosi chiqmasin)
const UNIT = { uz: ["kun", "soat", "daq"], ru: ["д", "ч", "мин"], en: ["d", "h", "min"] } as const;
export function Dur({ m }: { m: number }) {
  const [d, h, mi] = UNIT[useLang()];
  const t = Math.round(m), dd = Math.floor(t / 1440), hh = Math.floor((t % 1440) / 60), mm = t % 60;
  const p: string[] = [];
  if (dd) p.push(dd + " " + d);
  if (hh) p.push(hh + " " + h);
  if (mm || !p.length) p.push(mm + " " + mi);
  return <span className="kb__dur">{p.join(" ")}</span>;
}

export default function KechBugun() {
  const { D, S } = useDash();
  const { akName, dDesc, placeName } = useLookups();
  const chH = useFitH(450);
  const K = D.kech_bugun;
  if (!K) return <div className="vg__none">Bugungi maʼlumotlar yuklanmoqda…</div>;
  const bugun = String(K.bugun || "").slice(0, 10);
  const one = (a: string) => S.ap === "ALL" || a === S.ap;

  const ap: any[] = (K.ap || []).filter((r: any) => one(r.ap));
  const u = sum(ap, "u"), k = sum(ap, "k"), n = sum(ap, "n"), m = sum(ap, "m"), b = sum(ap, "b"), rej = sum(ap, "rej");

  const wxAll: any[] = (K.wx || []).filter((r: any) => one(r.ap));
  const divAll: any[] = (K.div || []).filter((r: any) => one(r.qondi) || one(r.manzil || ""));
  const wx = wxAll.filter((r) => r.kun === "bugun"), div = divAll.filter((r) => r.kun === "bugun");
  const wxK = wx.filter((r) => !r.bekor), wxB = wx.filter((r) => r.bekor);
  const divT = div; // bazadan topilgan barcha zaxiraga qoʻnishlar (chet el aeroportlariga qoʻnganlar bazada yoʻq)
  const kutm = divT.filter((r) => r.holat === "kutmoqda"), yetdi = divT.filter((r) => r.holat === "yetdi").length;
  const bek: any[] = (K.bek || []).filter((r: any) => one(r.ap));
  const kecha = { wx: wxAll.filter((r) => r.kun === "kecha").length, div: divAll.filter((r) => r.kun === "kecha").length };

  // zaxira aeroportlar boʻyicha: qaysi aeroportda nechta
  const byAlt: Record<string, number> = {};
  divT.forEach((r) => { byAlt[r.qondi] = (byAlt[r.qondi] || 0) + 1; });
  const altTxt = Object.keys(byAlt).sort((x, y) => byAlt[y] - byAlt[x]).map((a) => a + " — " + byAlt[a]).join(" · ");
  const byDest: Record<string, number> = {};
  kutm.forEach((r) => { if (r.manzil) byDest[r.manzil] = (byDest[r.manzil] || 0) + 1; });
  const destTxt = Object.keys(byDest).sort((x, y) => byDest[y] - byDest[x]).map((a) => placeName(a) + " (" + a + ")").join(", ");

  // bugungi kechikish sabablari (guruhlar)
  const kod: any[] = (K.kod || []).filter((r: any) => one(r.ap));
  const byG: Record<string, { n: number; m: number }> = {};
  kod.forEach((r) => { const g = dGroup(r.kod); if (g === "Kodsiz / nomaʼlum") return; (byG[g] = byG[g] || { n: 0, m: 0 }); byG[g].n += r.n; byG[g].m += r.m; });
  // masʼul xizmat (bugun)
  const byX: Record<string, { n: number; m: number }> = {};
  kod.forEach((r) => {
    if (!r.xiz || r.xiz === "-") return;
    const xs = String((D.lugat && D.lugat.ks && D.lugat.ks[r.xiz]) || r.xiz);
    if (!/[\p{L}\p{N}]/u.test(xs)) return;
    (byX[xs] = byX[xs] || { n: 0, m: 0 }); byX[xs].n += r.n; byX[xs].m += r.m;
  });
  const iX: RankItem[] = Object.keys(byX).map((x) => ({ code: x, sub: "", value: byX[x].n, m: byX[x].m, extra: N(byX[x].m / byX[x].n) + " daq" })).sort((x, y) => y.value - x.value);
  const tipX = (it: RankItem) => (
    <>
      <div className="h">{it.code}</div>
      <TipRow name="Kechikkan uchishlar" val={N(it.value)} />
      <TipRow name="Oʻrtacha kechikish" val={N((it as any).m / it.value) + " daq"} />
    </>
  );

  // ob-havo taʼsiri soatlar boʻyicha — bugun. Yuqoridagi kartalar bilan aynan bir xil reyslar sanaladi:
  // hisoblash — bazadagi (UTC) kun va soat boʻyicha, shkala — Toshkent vaqti (UTC+5).
  // Kechadan qolib, bugun hali tugamaganlar (kartalarda bor) — boshidagi «Kecha» ustunida.
  const hKeys: string[] = [], hLbl: string[] = [], hTip: string[] = [];
  const d0 = new Date(bugun + "T00:00:00Z").getTime();
  for (let i = 0; i < 24; i++) {
    const t = new Date(d0 + i * 3600000).toISOString(), l = new Date(d0 + (i + 5) * 3600000).toISOString();
    hKeys.push(t.slice(0, 10) + " " + t.slice(11, 13)); hLbl.push(l.slice(11, 13));
    hTip.push(l.slice(8, 10) + "." + l.slice(5, 7) + " " + l.slice(11, 13) + ":00 – " + l.slice(11, 13) + ":59 (Toshkent vaqti)");
  }
  const hIdx = (s?: string | null) => (!s ? -1 : s.slice(0, 10) < bugun ? -2 : hKeys.indexOf(s.slice(0, 13)));
  const hW = hKeys.map(() => 0), hB = hKeys.map(() => 0), hD = hKeys.map(() => 0), old = { w: 0, b: 0, d: 0 };
  wxK.forEach((r) => { const i = hIdx(r.sch); if (i === -2) old.w++; else if (i >= 0) hW[i]++; });
  wxB.forEach((r) => { const i = hIdx(r.sch); if (i === -2) old.b++; else if (i >= 0) hB[i]++; });
  div.forEach((r) => { const i = hIdx(r.fct || r.sch); if (i === -2) old.d++; else if (i >= 0) hD[i]++; });
  if (old.w || old.b || old.d) {
    hLbl.unshift("Kecha"); hTip.unshift("Kechadan qolib, bugun hali tugamaganlar");
    hW.unshift(old.w); hB.unshift(old.b); hD.unshift(old.d);
  }
  const hHas = hW.some(Boolean) || hB.some(Boolean) || hD.some(Boolean);
  const gTot = Object.keys(byG).reduce((t, x) => t + byG[x].n, 0);
  const iG: RankItem[] = Object.keys(byG).map((g) => ({ code: g, sub: "", value: byG[g].n, m: byG[g].m, extra: P(byG[g].n / (gTot || 1)) + " · " + N(byG[g].m / byG[g].n) + " daq" })).sort((x, y) => y.value - x.value);
  const tipG = (it: RankItem) => (
    <>
      <div className="h">{it.code}</div>
      <TipRow name="Kechikkan uchishlar" val={N(it.value)} />
      <TipRow name="Ulushi" val={P(it.value / (gTot || 1))} />
      <TipRow name="Oʻrtacha kechikish" val={N((it as any).m / it.value) + " daq"} />
    </>
  );

  const reys = (r: any) => <><b>{(r.ak || "") + " " + (r.nr || "")}</b><small>{akName(r.ak)}</small></>;
  const place = (c: string) => <><b>{c || "—"}</b><small>{c ? placeName(c) : ""}</small></>;
  const holat = (r: any) => {
    if (r.holat === "bekor") return <span className="vg__st bek">Davomi bekor qilindi</span>;
    if (r.holat === "yetdi") return <><span className="vg__st baj">Manzilga yetib keldi</span><small>{hm(r.m_fct, bugun)}</small></>;
    if (r.holat === "uchdi") return <><span className="vg__st kech">Manzilga uchdi</span><small>{"uchdi: " + hm(r.n_fct, bugun)}</small></>;
    if (r.holat === "kutmoqda") return <><span className="vg__st kech">Zaxirada kutmoqda</span><small>{"uchish: " + hm(r.n_est || r.n_sch, bugun)}</small></>;
    return <span className="vg__st">Davomi bazada yoʻq</span>;
  };
  const kechTxt = (r: any) => (r.bekor ? <span className="vg__st bek">Bekor qilindi</span> : r.kech > 0 ? <Dur m={r.kech} /> : "—");

  return (
    <>
      <div className="kb__fit">
      <Stats list={[
        { l: "Oʻz vaqtida uchish", v: P(u ? 1 - k / u : null), s: N(u) + " ta uchishdan · bugun, " + K.hozir.slice(11) + " holatiga" },
        { l: "Kechikkan uchishlar", v: N(k), r: <><span className="vg__delta vg__delta--down">{P(u ? k / u : null)}</span> bugungi uchishlarning</>, s: "15 daqiqadan koʻp kechikkanlar" },
        { l: "Oʻrtacha kechikish", v: n ? N(m / n) : "—", u: "daq", s: "kechikkan uchishlar boʻyicha" },
        { l: "Bekor qilingan", v: N(b), s: "uchish va qoʻnish · bugungi rejadagi " + N(rej + b) + " ta reysdan · roʻyxati pastda" },
      ]} />

      <div className="vg__float-title kb__ttl">Ob-havo taʼsiri — bugun</div>
      <Stats list={[
        { l: "Ob-havo sababli kechikkan", v: N(wxK.length), s: "IATA 70–79 kodi yoki izohda ob-havo · kecha: " + N(kecha.wx) },
        { l: "Ob-havo sababli bekor qilingan", v: N(wxB.length), s: "uchish va qoʻnish" },
        { l: "Zaxira aeroportga yoʻnaltirilgan", v: N(divT.length), s: (altTxt ? "qoʻngan joyi: " + altTxt : "bugun yoʻnaltirilgan reys yoʻq") },
        { l: "Hali zaxirada kutmoqda", v: N(kutm.length), s: (destTxt ? "asl manzil: " + destTxt + " · " : "") + "manzilga yetib kelgan: " + N(yetdi) },
      ]} />

      <Card title="Ob-havo taʼsiri soatlar boʻyicha — bugun" hint="Yuqoridagi kartalardagi reyslar · kechikkan va bekor qilinganlar — reja vaqti boʻyicha · zaxiraga yoʻnaltirilganlar — zaxirada qoʻngan vaqti boʻyicha · shkala — Toshkent vaqti"
        chart={hHas ? <Lines labels={hLbl} tips={hTip} fmt={N} fmtAxis={N} h={chH} labelW={34} series={[
          { name: "Zaxira aeroportga yoʻnaltirilgan", fill: "teal", values: hD, area: true },
          { name: "Ob-havo sababli kechikkan", fill: "orange", values: hW },
          { name: "Ob-havo sababli bekor qilingan", fill: "red", values: hB },
        ]} /> : <div className="vg__none">Bugun ob-havo taʼsiri qayd etilmagan</div>} />
      </div>

      <Card title="Zaxira (yondosh) aeroportlarga yoʻnaltirilgan reyslar">
        {div.length ? (
          <DataTable scroll rows={div} cols={[
            { h: "Reys raqami", f: reys },
            { h: "Qayerdan", f: (r) => place(r.qayerdan) },
            { h: "Asl manzil", f: (r) => place(r.manzil) },
            { h: "Qoʻngan aeroport", f: (r) => place(r.qondi) },
            { h: "Qoʻngan vaqti", n: true, f: (r) => (r.fct ? hm(r.fct, bugun) : <small>qayd etilmagan</small>) },
            { h: "Holati", f: holat },
            { h: "Izoh", f: (r) => <small className="kb__izoh">{r.izoh || ""}</small> },
          ]} />
        ) : <div className="vg__none">Bugun zaxira aeroportga yoʻnaltirilgan reys yoʻq</div>}
      </Card>

      <Card title="Ob-havo sababli kechikkan va bekor qilingan reyslar" hint="Bugungi reyslar va kechadan qolib, hali bajarilmaganlari">
        {wx.length ? (
          <DataTable scroll rows={wx} cols={[
            { h: "Reys raqami", f: reys },
            { h: "Aeroport", f: (r) => place(r.ap) },
            { h: "Yoʻnalish", f: (r) => <>{r.tt === 1 ? "Uchish → " : "Qoʻnish ← "}<b>{r.a}</b><small>{placeName(r.a)}</small></> },
            { h: "Reja", n: true, f: (r) => hm(r.sch, bugun) },
            { h: "Amalda / kutilmoqda", n: true, f: (r) => (r.bekor ? "—" : r.fct ? hm(r.fct, bugun) : <i>{hm(r.est, bugun)}</i>) },
            { h: "Kechikish", n: true, f: kechTxt },
            { h: "Sabab", f: (r) => <><b>{r.kod === "-" ? "—" : r.kod}</b><small>{r.kod === "-" ? "izohda ob-havo" : dDesc(r.kod)}</small></> },
            { h: "Izoh", f: (r) => <small className="kb__izoh">{r.izoh || ""}</small> },
          ]} />
        ) : <div className="vg__none">Bugun ob-havo sababli kechikkan yoki bekor qilingan reys yoʻq</div>}
      </Card>

      <Card title="Bekor qilingan reyslar — bugun" hint="Barcha sabablar boʻyicha · sabab bazada faqat kechikish kodi va izohda boʻladi — aeroportlar bekor qilish sababini deyarli kiritmaydi">
        {bek.length ? (
          <DataTable scroll rows={bek} cols={[
            { h: "Reys raqami", f: reys },
            { h: "Aeroport", f: (r) => place(r.ap) },
            { h: "Yoʻnalish", f: (r) => <>{r.tt === 1 ? "Uchish → " : "Qoʻnish ← "}<b>{r.a}</b><small>{placeName(r.a)}</small></> },
            { h: "Reja", n: true, f: (r) => hm(r.sch, bugun) },
            { h: "Sabab", f: (r) => (r.kod && r.kod !== "-" ? <><b>{r.kod}</b><small>{dDesc(r.kod)}</small></> : r.izoh ? <small className="kb__izoh">{r.izoh}</small> : <small className="kb__nos">Sabab bazada koʻrsatilmagan</small>) },
            { h: "Izoh", f: (r) => <small className="kb__izoh">{r.kod && r.kod !== "-" ? r.izoh || "" : ""}</small> },
          ]} />
        ) : <div className="vg__none">Bugun bekor qilingan reys yoʻq</div>}
      </Card>

      <Row cls="vg__row--two">
        <Card title="Bugungi kechikish sabablari (guruhlar)" hint="Bugun 15 daqiqadan koʻp kechikib uchganlar · IATA sabab kodlari guruhlarga yigʻilgan"
          chart={iG.length ? <Rank items={iG} tip={tipG} tone="red" /> : <div className="vg__none">Bugun kechikkan uchish yoʻq</div>} />
        <Card title="Masʼul xizmat — bugun" hint="Bugun 15 daqiqadan koʻp kechikib uchganlar · bazadagi kechikish xizmati boʻyicha · oʻngda — oʻrtacha kechikish"
          chart={iX.length ? <Rank items={iX.slice(0, 12)} tip={tipX} tone="deep" /> : <div className="vg__none">Bugun masʼul xizmat koʻrsatilgan kechikish yoʻq</div>} />
      </Row>

      <Card title="Aeroportlar boʻyicha — bugun" hint="Uchishlar, kechikishlar, bekor qilinganlar va ob-havo taʼsiri">
          <DataTable scroll rows={ap.filter((r) => r.u || r.b || r.rej).sort((x, y) => y.rej - x.rej)} cols={[
            { h: "Aeroport", f: (r) => place(r.ap) },
            { h: "Uchgan", n: true, f: (r) => N(r.u) },
            { h: "Kechikkan", n: true, f: (r) => N(r.k) },
            { h: "Oʻz vaqtida", n: true, f: (r) => (r.u ? P(1 - r.k / r.u) : "—") },
            { h: "Bekor", n: true, f: (r) => N(r.b) },
            { h: "Ob-havo", n: true, f: (r) => N(wx.filter((w) => w.ap === r.ap).length) },
            { h: "Zaxiraga qoʻngan", n: true, f: (r) => N(divT.filter((d) => d.qondi === r.ap).length) },
          ]} />
      </Card>
    </>
  );
}
