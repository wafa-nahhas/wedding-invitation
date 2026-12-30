const http = require("http");
const { Pool } = require("pg");

const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: process.env.DATABASE_URL && process.env.DATABASE_URL.includes("render.com") ? { rejectUnauthorized: false } : false });
const ADMIN_KEY = process.env.ADMIN_KEY || "";

async function init() {
  await pool.query("CREATE TABLE IF NOT EXISTS wishes (id SERIAL PRIMARY KEY, name TEXT NOT NULL, message TEXT NOT NULL, created_at TIMESTAMPTZ DEFAULT now())");
}
init().catch(e => console.error("init", e.message));

function esc(s) { return String(s).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c])); }

const server = http.createServer(async (req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  if (req.method === "OPTIONS") { res.writeHead(204); return res.end(); }
  const url = new URL(req.url, "http://x");
  try {
    if (url.pathname === "/api/wishes" && req.method === "GET") {
      const r = await pool.query("SELECT name, message, created_at FROM wishes ORDER BY id DESC LIMIT 200");
      res.writeHead(200, {"Content-Type": "application/json; charset=utf-8"});
      return res.end(JSON.stringify(r.rows));
    }
    if (url.pathname === "/api/wishes" && req.method === "POST") {
      let body = "";
      req.on("data", c => { body += c; if (body.length > 10000) req.destroy(); });
      req.on("end", async () => {
        try {
          const { name, message } = JSON.parse(body || "{}");
          const n = String(name || "").trim().slice(0, 60);
          const m = String(message || "").trim().slice(0, 400);
          if (!n || !m) { res.writeHead(400, {"Content-Type": "application/json"}); return res.end('{"error":"missing"}'); }
          await pool.query("INSERT INTO wishes (name, message) VALUES ($1,$2)", [n, m]);
          res.writeHead(201, {"Content-Type": "application/json; charset=utf-8"});
          res.end('{"ok":true}');
        } catch (e) { res.writeHead(500, {"Content-Type": "application/json"}); res.end('{"error":"server"}'); }
      });
      return;
    }
    if (url.pathname === "/admin") {
      if (!ADMIN_KEY || url.searchParams.get("key") !== ADMIN_KEY) { res.writeHead(403, {"Content-Type": "text/html; charset=utf-8"}); return res.end("<h1>غير مصرّح</h1>"); }
      const r = await pool.query("SELECT name, message, created_at FROM wishes ORDER BY id DESC");
      const rows = r.rows.map(w => `<article style="background:#fff;border:1px solid #e5d9c5;border-radius:12px;padding:14px;margin:10px 0"><b>${esc(w.name)}</b><p>${esc(w.message)}</p><small>${new Date(w.created_at).toLocaleString("ar-SY", {timeZone: "Asia/Damascus"})}</small></article>`).join("");
      res.writeHead(200, {"Content-Type": "text/html; charset=utf-8"});
      return res.end(`<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>تهاني زفاف وفا وبتول</title></head><body style="font-family:system-ui;background:#faf6ee;max-width:640px;margin:auto;padding:20px"><h1>تهاني زفاف وفا وبتول</h1><p>عدد التهاني: ${r.rows.length}</p>${rows || "<p>لا توجد تهاني بعد.</p>"}</body></html>`);
    }
    res.writeHead(200, {"Content-Type": "text/plain; charset=utf-8"});
    res.end("ok");
  } catch (e) {
    res.writeHead(500, {"Content-Type": "application/json"});
    res.end('{"error":"server"}');
  }
});
server.listen(process.env.PORT || 3000);
