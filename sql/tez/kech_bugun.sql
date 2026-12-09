-- Kechikishlar: BUGUN (UTC kuni) — umumiy koʻrsatkichlar, sabablar va ob-havo taʼsiri
--   ap   = aeroport kesimida bugungi uchishlar: u (amalda uchgan), k (15 daq+ kechikkan), n/m (kechikkanlar soni va daqiqalari), b (bekor: uchish+qoʻnish)
--   kod  = bugungi kechikish sabablari (IATA kodi, masʼul xizmat)
--   wx   = ob-havo sababli kechikkan / bekor qilingan reyslar (IATA 70–79 kodi yoki izohda ob-havo soʻzlari)
--   div  = zaxira (yondosh) aeroportga qoʻngan reyslar: shu reys bu aeroportga shu yoʻnalishdan odatda kelmaydi
--          (±30 kun ichida boshqa kunlarda bunday qoʻnish yozuvi yoʻq) va
--          shu aeroportdan boshqa aeroportga (asl manzilga) keyingi uchishi bor; yoki qoʻnish yozuvi "Deleted" boʻlib,
--          keyingi uchish hali kiritilmagan. Qoʻnish holati ("Deleted" yoki boʻsh) va vaqti boʻlmasa ham kiradi.
--          Chet el aeroportlariga yoʻnaltirilganlar bazada yoʻq — ular koʻrinmaydi.
--          tasdiq = zaxirada qoʻnish, zaxiradan uchish yoki manzilga yetib kelish vaqti bazada bor.
--          m_fct = asl manzilga yetib kelgan vaqti (manzil aeroportidagi qoʻnish yozuvi)
--   bek  = bugun bekor qilingan reyslar va sababi (kod, xizmat, izoh)
--   qon  = oxirgi 24 soatda har bir aeroportga amalda qoʻngan vaqtlar
--   kun  = 'bugun' yoki 'kecha' (kecha boshlanib, hali tugamagan holatlar bugunga kiradi)
WITH p AS (SELECT (now() AT TIME ZONE 'UTC') AS hozir, (now() AT TIME ZONE 'UTC')::date AS bugun),
f AS (
  SELECT DISTINCT ON (fl.aircompany, fl.number, fl.planned, fl.base_airport, fl.airport, fl.trans_type)
         fl.id, fl.base_airport AS ap, fl.trans_type AS tt, coalesce(fl.aircompany, '') AS ak, coalesce(fl.number, '') AS nr,
         coalesce(fl.airport, '') AS a, fl.planned AS sch, fl.estimated AS est, fl.factual AS fct,
         coalesce(fl.is_canceled, 0) = 1 AS bekor, coalesce(fl.fids_status, '') AS st,
         coalesce(nullif(trim(fl.delaytl), ''), '-') AS kod,
         coalesce(nullif(trim(fl.delaytl_service), ''), '-') AS xiz,
         nullif(trim(regexp_replace(coalesce(fl.delaytl_comm, ''), '[[:space:]]+', ' ', 'g')), '') AS izoh
    FROM flights fl, p
   WHERE fl.base_airport IN ('TAS','SKD','UGC','BHK','NMA','FEG','NVI','TMJ','NCU','KSQ','AZN','SRS','COH','OQN','MOK','OMN','AFS','RBZ','IYO')
     AND coalesce(fl.is_removed, 0) = 0
     AND upper(coalesce(trim(fl.service_type), '')) <> 'W' -- harbiy reyslar hisobga olinmaydi
     AND fl.planned >= p.bugun - 1
     AND fl.planned <  p.bugun + 1
   ORDER BY fl.aircompany, fl.number, fl.planned, fl.base_airport, fl.airport, fl.trans_type, fl.updated_at DESC NULLS LAST, fl.id DESC
),
-- zaxira aeroportga qoʻnganlar
dv0 AS MATERIALIZED (
  -- n = shu reysning zaxiradan keyingi uchishi, m = uning asl manzilga qoʻnishi (ikkalasi ham f ichidan)
  SELECT DISTINCT ON (d.id) d.*, n.a AS manzil, n.sch AS n_sch, n.est AS n_est, n.fct AS n_fct, coalesce(n.bekor, false) AS n_bekor,
         (d.fct IS NOT NULL OR n.fct IS NOT NULL OR m.fct IS NOT NULL) AS tasdiq,
         m.fct AS m_fct, m.est AS m_est
    FROM f d
    CROSS JOIN p
    LEFT JOIN f n ON n.ak = d.ak AND n.nr = d.nr AND n.tt = 1 AND n.ap = d.ap AND n.a <> d.ap AND n.a <> d.a
                 AND n.a IN ('TAS','SKD','UGC','BHK','NMA','FEG','NVI','TMJ','NCU','KSQ','AZN','SRS','COH','OQN','MOK','OMN','AFS','RBZ','IYO')
                 AND n.sch BETWEEN d.sch - interval '3 hour' AND d.sch + interval '24 hour'
    LEFT JOIN f m ON m.ak = d.ak AND m.nr = d.nr AND m.tt = 2 AND m.ap = n.a AND m.a = d.ap
                 AND m.sch BETWEEN n.sch - interval '3 hour' AND n.sch + interval '12 hour'
   WHERE d.tt = 2 AND NOT d.bekor AND d.sch <= p.hozir AND (d.fct IS NULL OR d.fct <= p.hozir)
     AND d.a <> d.ap
     -- davomi bizning aeroportlardan biriga (asl manzil) — chet elga davom etgan texnik qoʻnishlar kirmaydi;
     -- "Deleted" boʻlib, davomi hali kiritilmaganlar ham kiradi
     AND (n.id IS NOT NULL OR d.st = 'Deleted')
   ORDER BY d.id, n.sch, m.fct NULLS LAST
),
dv AS (
  SELECT d.* FROM dv0 d
   WHERE (d.manzil IS NOT NULL OR NOT EXISTS (SELECT 1 FROM f o WHERE o.ak = d.ak AND o.nr = d.nr AND o.tt = 1 AND o.ap = d.ap AND o.sch BETWEEN d.sch - interval '3 hour' AND d.sch + interval '24 hour'))
   -- odatiy yoʻnalish emas: shu reys shu aeroportga shu joydan boshqa kunlarda kelmagan
     AND NOT EXISTS (
       SELECT 1 FROM flights h
        WHERE h.aircompany = d.ak AND h.number = d.nr AND h.trans_type = 2 AND h.base_airport = d.ap AND h.airport = d.a
          AND coalesce(h.is_removed, 0) = 0 AND coalesce(h.is_canceled, 0) = 0
          AND h.planned BETWEEN d.sch - interval '30 day' AND d.sch + interval '30 day'
          AND abs(extract(epoch FROM h.planned - d.sch)) > 20 * 3600)
),
div AS (
  SELECT dv.*,
         CASE WHEN dv.fct::date = p.bugun OR dv.n_fct IS NULL OR dv.n_fct > p.hozir OR dv.n_fct::date = p.bugun THEN 'bugun' ELSE 'kecha' END AS kun,
         CASE WHEN dv.manzil IS NULL THEN 'nomaʼlum'
              WHEN dv.n_bekor THEN 'bekor'
              WHEN dv.m_fct IS NOT NULL AND dv.m_fct <= p.hozir THEN 'yetdi'
              WHEN dv.n_fct IS NOT NULL AND dv.n_fct <= p.hozir THEN 'uchdi'
              ELSE 'kutmoqda' END AS holat
    FROM dv CROSS JOIN p
),
-- ob-havo sababli kechikkan / bekor qilinganlar (zaxiraga qoʻnganlardan tashqari)
wx AS (
  SELECT f.*,
         CASE WHEN f.sch::date = p.bugun OR (NOT f.bekor AND (f.fct IS NULL OR f.fct > p.hozir)) THEN 'bugun' ELSE 'kecha' END AS kun,
         round(extract(epoch FROM coalesce(CASE WHEN f.fct <= p.hozir THEN f.fct END, f.est, CASE WHEN p.hozir > f.sch THEN p.hozir END) - f.sch) / 60) AS kech,
         (f.fct IS NOT NULL AND f.fct <= p.hozir) AS bajarildi
    FROM f CROSS JOIN p
   WHERE f.id NOT IN (SELECT id FROM dv)
     AND (f.kod ~ '^7[0-9]'
          OR f.izoh ~* '(туман|погод|метео|видимост|снег|гололед|обледен|ветер|ветр|гроз|пыльн|осадк|ливн|дожд|fog|weather|snow)')
),
t AS (
  SELECT f.*, extract(epoch FROM f.fct - f.sch) / 60 AS kech
    FROM f CROSS JOIN p
   WHERE f.sch::date = p.bugun
)
SELECT json_build_object(
  'bugun', (SELECT bugun FROM p),
  'hozir', (SELECT to_char(hozir, 'YYYY-MM-DD HH24:MI') FROM p),
  'ap', (SELECT coalesce(json_agg(a ORDER BY a.ap), '[]'::json) FROM (
           SELECT t.ap,
                  count(*) FILTER (WHERE t.tt = 1 AND NOT t.bekor AND t.fct <= p.hozir) AS u,
                  count(*) FILTER (WHERE t.tt = 1 AND NOT t.bekor AND t.fct <= p.hozir AND t.kech > 15) AS k,
                  count(*) FILTER (WHERE t.tt = 1 AND NOT t.bekor AND t.fct <= p.hozir AND t.kech > 15 AND t.kech < 1440) AS n,
                  coalesce(round(sum(t.kech) FILTER (WHERE t.tt = 1 AND NOT t.bekor AND t.fct <= p.hozir AND t.kech > 15 AND t.kech < 1440)), 0) AS m,
                  count(*) FILTER (WHERE t.bekor) AS b,
                  count(*) FILTER (WHERE NOT t.bekor) AS rej
             FROM t CROSS JOIN p GROUP BY t.ap) a),
  'kod', (SELECT coalesce(json_agg(c ORDER BY c.ap, c.kod), '[]'::json) FROM (
           SELECT t.ap, t.kod, t.xiz, count(*) AS n, coalesce(round(sum(t.kech) FILTER (WHERE t.kech < 1440)), 0) AS m
             FROM t CROSS JOIN p
            WHERE t.tt = 1 AND NOT t.bekor AND t.fct <= p.hozir AND t.kech > 15
            GROUP BY t.ap, t.kod, t.xiz) c),
  'wx', (SELECT coalesce(json_agg(w ORDER BY w.kun DESC, w.sch), '[]'::json) FROM (
           SELECT wx.kun, wx.ap, wx.tt, wx.ak, wx.nr, wx.a, wx.kod, wx.xiz, wx.izoh, wx.bekor, wx.bajarildi, wx.kech,
                  to_char(wx.sch, 'YYYY-MM-DD HH24:MI') AS sch, to_char(wx.est, 'YYYY-MM-DD HH24:MI') AS est,
                  CASE WHEN wx.bajarildi THEN to_char(wx.fct, 'YYYY-MM-DD HH24:MI') END AS fct
             FROM wx) w),
  -- bek = bugun bekor qilingan reyslar (barcha sabablar) va sababi
  'bek', (SELECT coalesce(json_agg(b ORDER BY b.sch), '[]'::json) FROM (
           SELECT t.ap, t.tt, t.ak, t.nr, t.a, t.kod, t.xiz, t.izoh, t.st, to_char(t.sch, 'YYYY-MM-DD HH24:MI') AS sch
             FROM t WHERE t.bekor) b),
  -- qon = oxirgi 24 soatda aeroportlarga amalda qoʻngan vaqtlar (aeroport yopiq/ochiqligini aniqlash uchun)
  'qon', (SELECT coalesce(json_object_agg(q.ap, q.t), '{}'::json) FROM (
           SELECT f.ap, json_agg(to_char(f.fct, 'YYYY-MM-DD HH24:MI') ORDER BY f.fct) AS t
             FROM f CROSS JOIN p
            WHERE f.tt = 2 AND NOT f.bekor AND f.fct > p.hozir - interval '24 hour' AND f.fct <= p.hozir
            GROUP BY f.ap) q),
  'div', (SELECT coalesce(json_agg(d ORDER BY d.kun DESC, d.tasdiq DESC, coalesce(d.fct, d.sch)), '[]'::json) FROM (
           SELECT div.kun, div.ap AS qondi, div.a AS qayerdan, div.manzil, div.ak, div.nr, div.izoh, div.holat, div.tasdiq,
                  to_char(div.sch, 'YYYY-MM-DD HH24:MI') AS sch,
                  to_char(div.m_fct, 'YYYY-MM-DD HH24:MI') AS m_fct, to_char(div.m_est, 'YYYY-MM-DD HH24:MI') AS m_est,
                  to_char(div.fct, 'YYYY-MM-DD HH24:MI') AS fct,
                  to_char(div.n_sch, 'YYYY-MM-DD HH24:MI') AS n_sch, to_char(div.n_est, 'YYYY-MM-DD HH24:MI') AS n_est,
                  to_char(div.n_fct, 'YYYY-MM-DD HH24:MI') AS n_fct
             FROM div) d)
)
