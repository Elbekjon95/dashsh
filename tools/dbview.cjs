// Baza serverini terminalda ko'rish (faqat o'qish). Ulanish .env.local dan olinadi.
//   node --env-file=.env.local tools/dbview.cjs                       -> barcha bazalar
//   node --env-file=.env.local tools/dbview.cjs BAZA                  -> bazadagi jadvallar
//   node --env-file=.env.local tools/dbview.cjs BAZA JADVAL           -> jadval ustunlari
//   node --env-file=.env.local tools/dbview.cjs BAZA "select ..."     -> o'z so'rovingiz (faqat select/with)
const { Pool } = require("pg");
const e = process.env;
const pw = e.PGPASSWORD_BASE64 ? Buffer.from(e.PGPASSWORD_BASE64, "base64").toString("utf8") : e.PGPASSWORD;
const [db, arg] = process.argv.slice(2);
const pool = new Pool({
  host: e.PGHOST, port: +e.PGPORT || 5432, user: e.PGUSER, password: pw, database: db || "postgres",
  connectionTimeoutMillis: 15000,
  options: "-c default_transaction_read_only=on -c statement_timeout=60000",
});
(async () => {
  try {
    let r;
    if (!db) r = await pool.query("select datname as baza, pg_size_pretty(pg_database_size(datname)) as hajmi from pg_database where not datistemplate order by 1");
    else if (!arg) r = await pool.query("select c.relname as jadval, c.reltuples::bigint as taxminiy_qator, has_table_privilege(current_user, c.oid, 'SELECT') as select_huquqi from pg_class c join pg_namespace n on n.oid = c.relnamespace where c.relkind in ('r','v','m','p') and n.nspname = 'public' order by 1");
    else if (/^\s*(select|with)\b/i.test(arg)) r = await pool.query(arg);
    else r = await pool.query("select column_name as ustun, data_type as turi from information_schema.columns where table_schema = 'public' and table_name = $1 order by ordinal_position", [arg]);
    console.table(r.rows);
  } catch (err) { console.log("XATO:", err.message); }
  await pool.end();
})();
