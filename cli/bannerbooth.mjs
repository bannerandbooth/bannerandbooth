#!/usr/bin/env node
// bannerbooth — zero-dependency CLI for the Banner & Booth agent API (https://mcp.bannerandbooth.com).
// Node 18+. Every command: --json (machine output), --fields a,b, --schema. Exit: 0 ok, 1 usage, 2 network/API, 3 not found, 4 preflight FAIL.
import { readFileSync, statSync, openSync, readSync, closeSync, mkdirSync, writeFileSync, existsSync, chmodSync, createReadStream } from "node:fs";
import { basename, extname, join } from "node:path";
import { homedir, platform } from "node:os";
import { spawn } from "node:child_process";
import { Readable } from "node:stream";
import { inflateSync } from "node:zlib";
import { createInterface } from "node:readline";

const VERSION = "1.2.1";
const API = (process.env.BANNERBOOTH_API || "https://api.bannerandbooth.com").replace(/\/+$/, "");
const UA = `bannerbooth-cli/${VERSION} (+https://mcp.bannerandbooth.com/cli)`;

// ---------- args ----------
const BOOL_FLAGS = new Set(["json", "human", "pretty", "schema", "help", "version", "outdoor", "all-variants", "vector", "fonts-outlined", "no-bleed", "test", "yes", "open", "send-email", "invoice-email", "once"]);
function parseArgs(argv) {
  const pos = [], flags = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--") { pos.push(...argv.slice(i + 1)); break; }
    if (a.startsWith("--")) {
      const eq = a.indexOf("=");
      const k = (eq > 0 ? a.slice(2, eq) : a.slice(2));
      if (eq > 0) flags[k] = a.slice(eq + 1);
      else if (BOOL_FLAGS.has(k) || i + 1 >= argv.length || argv[i + 1].startsWith("--")) flags[k] = true;
      else flags[k] = argv[++i];
    } else if (a === "-h") flags.help = true;
    else if (a === "-v") flags.version = true;
    else pos.push(a);
  }
  return { pos, flags };
}

// ---------- command schemas ----------
const SCHEMAS = {
  search: { description: "Search products", type: "object", properties: { query: { type: "string", positional: true }, category: { type: "string" }, "max-price": { type: "number" }, "min-price": { type: "number" }, "fire-cert": { type: "string" }, limit: { type: "integer" }, "all-variants": { type: "boolean" } }, required: ["query"] },
  get: { description: "Product detail: options, artwork template, cart link", type: "object", properties: { sku: { type: "string", positional: true } }, required: ["sku"] },
  categories: { description: "List categories", type: "object", properties: {} },
  venue: { description: "Venue fire code, height cap, print hub", type: "object", properties: { name: { type: "string", positional: true } } },
  cutoff: { description: "Order / proof-approval cutoff for a show date", type: "object", properties: { "show-date": { type: "string", format: "date" }, venue: { type: "string" }, sku: { type: "string" } }, required: ["show-date"] },
  plan: { description: "Priced booth plans with checkout links", type: "object", properties: { size: { type: "string", enum: ["10x10", "10x20", "tabletop"] }, budget: { type: "number" }, venue: { type: "string" }, "show-date": { type: "string" }, outdoor: { type: "boolean" }, source: { type: "string" } } },
  preflight: { description: "Inspect a local artwork file and check it against a product template (only measurements are sent)", type: "object", properties: { file: { type: "string", positional: true }, sku: { type: "string" }, "width-in": { type: "number" }, "height-in": { type: "number" }, vector: { type: "boolean" }, "fonts-outlined": { type: "boolean" }, "no-bleed": { type: "boolean" } }, required: ["file"] },
  cart: { description: "Checkout link for SKU[:qty] items", type: "object", properties: { items: { type: "array", items: { type: "string", pattern: "^[A-Za-z0-9-]+(:\\d+)?$" }, positional: true }, discount: { type: "string" }, source: { type: "string" }, "show-date": { type: "string" } }, required: ["items"] },
  quote: { description: "Send a B2B quote / PO request (the buyer must agree to share their email)", type: "object", properties: { email: { type: "string" }, details: { type: "string" }, name: { type: "string" }, company: { type: "string" }, phone: { type: "string" }, skus: { type: "string" }, quantity: { type: "string" }, "needed-by": { type: "string" }, zip: { type: "string" }, needs: { type: "string", description: "comma list: purchase_order,net_terms,w9,tax_exempt,custom_size,bulk_pricing,rush" }, source: { type: "string" } }, required: ["email", "details"] },
  mcp: { description: "stdio MCP bridge to the remote server", type: "object", properties: {} },
  "order quote": { description: "Price an order without creating it", type: "object", properties: { items: { type: "array", items: { type: "string", pattern: "^[A-Za-z0-9-]+(:\\d+)?$" }, positional: true }, speed: { type: "string", enum: ["ground", "2nd_day_air"] }, "show-date": { type: "string" }, venue: { type: "string" }, discount: { type: "string" } }, required: ["items"] },
  "order create": { description: "Create an order. Live orders need --email and --yes; --test makes a free test order. Saves the order key to ~/.bannerbooth/orders.json.", type: "object", properties: { items: { type: "array", items: { type: "string" }, positional: true }, email: { type: "string" }, name: { type: "string" }, company: { type: "string" }, phone: { type: "string" }, "ship-to": { type: "string", description: "\"Name, 123 Main St, Suite 4, Austin, TX 78701\"" }, speed: { type: "string", enum: ["ground", "2nd_day_air"] }, discount: { type: "string" }, "show-name": { type: "string" }, "show-date": { type: "string" }, venue: { type: "string" }, booth: { type: "string" }, po: { type: "string" }, notes: { type: "string" }, "notify-url": { type: "string" }, "invoice-email": { type: "boolean" }, artwork: { type: "string", description: "FILE[:SKU], comma-separated; uploaded right after creation" }, test: { type: "boolean" }, yes: { type: "boolean", description: "Required for live orders: confirms the buyer approved items and total" }, source: { type: "string" } }, required: ["items"] },
  "order status": { description: "Order status and next actions", type: "object", properties: { id: { type: "string", positional: true }, key: { type: "string" } }, required: ["id"] },
  "order upload": { description: "Preflight locally, then upload a print file (any size up to 500 MB). --role logo uploads a logo for a design brief.", type: "object", properties: { id: { type: "string", positional: true }, file: { type: "string", positional: true }, sku: { type: "string" }, role: { type: "string", enum: ["artwork", "logo"] }, key: { type: "string" } }, required: ["id", "file"] },
  "order proofs": { description: "List proofs with view links", type: "object", properties: { id: { type: "string", positional: true } }, required: ["id"] },
  "order approve": { description: "Approve a proof (default: the latest pending one)", type: "object", properties: { id: { type: "string", positional: true }, proof: { type: "string", positional: true }, by: { type: "string" }, note: { type: "string" } }, required: ["id"] },
  "order changes": { description: "Request changes to a proof", type: "object", properties: { id: { type: "string", positional: true }, changes: { type: "string", positional: true }, proof: { type: "string" } }, required: ["id", "changes"] },
  "order pay": { description: "Show the payment link; --open opens it in the browser, --send-email emails it to the buyer", type: "object", properties: { id: { type: "string", positional: true }, open: { type: "boolean" }, "send-email": { type: "boolean" } }, required: ["id"] },
  "order watch": { description: "Poll until the order ships (or --once)", type: "object", properties: { id: { type: "string", positional: true }, interval: { type: "integer", description: "seconds, default 60" }, once: { type: "boolean" } }, required: ["id"] },
  "order events": { description: "Order timeline", type: "object", properties: { id: { type: "string", positional: true } }, required: ["id"] },
  "order cancel": { description: "Cancel an unpaid order", type: "object", properties: { id: { type: "string", positional: true } }, required: ["id"] },
  "order list": { description: "Orders saved on this machine", type: "object", properties: {} },
  "order update": { description: "Change an unpaid order (items, address, speed, show, PO, notes)", type: "object", properties: { id: { type: "string", positional: true }, items: { type: "array", items: { type: "string" }, positional: true }, email: { type: "string" }, "ship-to": { type: "string" }, speed: { type: "string", enum: ["ground", "2nd_day_air"] }, "show-name": { type: "string" }, "show-date": { type: "string" }, venue: { type: "string" }, booth: { type: "string" }, exhibitor: { type: "string" }, "ship-to-show": { type: "string", enum: ["advance_warehouse", "show_site", "address"] }, "warehouse-deadline": { type: "string" }, contractor: { type: "string" }, po: { type: "string" }, notes: { type: "string" } }, required: ["id"] },
  "order brief": { description: "No print-ready art? Upload a logo and describe the layout; prepress builds it free and sends a proof", type: "object", properties: { id: { type: "string", positional: true }, sku: { type: "string" }, logo: { type: "string", description: "local logo file (uploaded with role=logo)" }, "logo-url": { type: "string" }, headline: { type: "string" }, subheadline: { type: "string" }, website: { type: "string" }, phone: { type: "string" }, colors: { type: "string", description: "comma list, e.g. #C2411F,PMS 186 C" }, notes: { type: "string" } }, required: ["id"] },
  "order reorder": { description: "New order with the same items and artwork; approved proofs carry over. Live reorders need --yes.", type: "object", properties: { id: { type: "string", positional: true }, "show-name": { type: "string" }, "show-date": { type: "string" }, venue: { type: "string" }, booth: { type: "string" }, "ship-to": { type: "string" }, speed: { type: "string" }, po: { type: "string" }, yes: { type: "boolean" } }, required: ["id"] },
  template: { description: "Download the real-size print template (SVG with bleed, trim and safe-zone guides) for a SKU", type: "object", properties: { sku: { type: "string", positional: true }, out: { type: "string", description: "file path (default <SKU>-template.svg)" } }, required: ["sku"] },
  "order simulate": { description: "Advance a TEST order: paid, proof_ready, in_production, shipped, delivered", type: "object", properties: { id: { type: "string", positional: true }, event: { type: "string", positional: true } }, required: ["id", "event"] },
  inspect: { description: "Inspect a local artwork file only (no network)", type: "object", properties: { file: { type: "string", positional: true } }, required: ["file"] },
  schema: { description: "Print the JSON Schema of a command", type: "object", properties: { command: { type: "string", positional: true } } }
};

const HELP = `bannerbooth ${VERSION} — Banner & Booth trade show displays from the command line (${API})

Usage: bannerbooth <command> [args] [--json] [--fields a,b] [--schema]

  search <query> [--category slug] [--max-price N] [--fire-cert "NFPA 701"] [--limit N] [--all-variants]
  get <sku>                                   options, artwork template, cart link
  categories
  venue <name|city>                           fire code, height cap, nearest print hub
  cutoff --show-date YYYY-MM-DD [--venue X] [--sku SKU]
  plan [--size 10x10|10x20|tabletop] [--budget N] [--venue X] [--show-date D] [--outdoor]
  preflight <file> --sku SKU                  PNG/JPEG/TIFF/PSD/PDF/SVG/EPS, read locally
  inspect <file>                              local measurements only, no network
  cart SKU[:qty] [SKU[:qty]...] [--discount CODE] [--source NAME]
  quote --email you@co.com --details "..." [--company X] [--needed-by D] [--needs purchase_order,w9]
  mcp                                         stdio MCP bridge for clients without remote MCP

Orders (keys saved to ~/.bannerbooth/orders.json; or pass --key / set BB_ORDER_KEY):
  order quote SKU[:qty]... [--speed 2nd_day_air] [--show-date D --venue X]
  order create SKU[:qty]... --test                                   free test order
  order create SKU[:qty]... --email you@co.com --ship-to "Name, 1 Main St, Austin, TX 78701" --yes
                [--speed 2nd_day_air] [--show-name CES --show-date 2027-01-06 --venue LVCC --booth N1234]
                [--po PO-1] [--artwork ./wall.pdf:BB-TB-10ST] [--invoice-email]
  order status <id>            order upload <id> <file> --sku SKU     order proofs <id>
  order approve <id> [proof]   order changes <id> "move logo up 6 in" order pay <id> [--open|--send-email]
  order watch <id>             order events <id>     order cancel <id>     order list
  order update <id> [SKU:qty...] [--ship-to ...] [--speed 2nd_day_air] [--po PO-2]      (unpaid orders)
  order brief <id> --sku SKU --logo ./logo.png --headline "Acme" --colors "#C2411F"    (no print-ready art)
  order reorder <id> [--show-name CES --show-date 2028-01-05] [--yes]                   (reuses art + approvals)
  template <sku> [--out file.svg]                                                        real-size print template
  order simulate <id> paid|proof_ready|in_production|shipped|delivered   (test orders)
  schema [command]

Exit codes: 0 ok, 1 usage, 2 network/API error, 3 not found, 4 preflight FAIL.
Env: BANNERBOOTH_API overrides the API base URL.`;

// ---------- output ----------
let OUT_JSON = false, PRETTY = false, FIELDS = null;
function project(o) {
  if (!FIELDS) return o;
  const pick = x => (x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(FIELDS.filter(f => f in x).map(f => [f, x[f]])) : x);
  if (Array.isArray(o)) return o.map(pick);
  if (o && Array.isArray(o.results)) return Object.assign({}, o, { results: o.results.map(pick) });
  if (o && Array.isArray(o.plans)) return Object.assign({}, o, { plans: o.plans.map(pick) });
  return pick(o);
}
function emit(obj, human) {
  const o = project(obj);
  if (OUT_JSON || !human) process.stdout.write(JSON.stringify(o, null, PRETTY ? 2 : 0) + "\n");
  else process.stdout.write(human(o) + "\n");
}
function die(code, kind, message, extra) {
  const e = Object.assign({ error: { code: kind, message } }, extra || {});
  if (OUT_JSON || !process.stderr.isTTY) process.stderr.write(JSON.stringify(e) + "\n");
  else process.stderr.write(`error (${kind}): ${message}\n`);
  process.exit(code);
}

// ---------- http ----------
async function api(path, body, opts = {}) {
  let r;
  const h = Object.assign({ "User-Agent": UA, Accept: "application/json" }, opts.key ? { Authorization: "Bearer " + opts.key } : {}, opts.headers || {});
  try {
    if (opts.raw !== undefined) r = await fetch(/^https?:/.test(path) ? path : API + path, { method: opts.method || "PUT", headers: h, body: opts.raw, duplex: "half" });
    else r = await fetch(API + path, body === undefined ? { method: opts.method || "GET", headers: h } : { method: opts.method || "POST", headers: Object.assign(h, { "Content-Type": "application/json" }), body: JSON.stringify(body) });
  } catch (e) { die(2, "network", `Could not reach ${API}: ${e.message}`); }
  let j = null; try { j = await r.json(); } catch (_) {}
  if (!r.ok) die(r.status === 404 ? 3 : 2, (j && j.error && j.error.code) || `http_${r.status}`, (j && j.error && j.error.message) || r.statusText);
  return j;
}
const qs = o => { const u = new URLSearchParams(); for (const [k, v] of Object.entries(o)) if (v !== undefined && v !== null && v !== "" && v !== false) u.set(k, String(v)); const s = u.toString(); return s ? "?" + s : ""; };
const money = n => (n === null || n === undefined ? "" : "$" + Number(n).toFixed(2));

// ---------- file inspection ----------
function readTiffIfd(buf, base) {
  const le = buf.toString("latin1", base, base + 2) === "II";
  const u16 = o => (le ? buf.readUInt16LE(base + o) : buf.readUInt16BE(base + o));
  const u32 = o => (le ? buf.readUInt32LE(base + o) : buf.readUInt32BE(base + o));
  const tags = {};
  let ifd = u32(4); const n = u16(ifd);
  for (let i = 0; i < n; i++) {
    const e = ifd + 2 + i * 12, tag = u16(e), type = u16(e + 2), cnt = u32(e + 4);
    let val;
    if (type === 3) val = cnt === 1 ? u16(e + 8) : u16(u32(e + 8));
    else if (type === 4) val = u32(e + 8);
    else if (type === 5) { const off = u32(e + 8); const d = u32(off + 4); val = d ? u32(off) / d : 0; }
    else if (type === 1) val = buf[base + e + 8];
    if (val !== undefined) tags[tag] = val;
  }
  return tags;
}
function inspectFile(file, lenient) {
  let buf;
  try { buf = readFileSync(file); } catch (e) { die(1, "file", `Cannot read ${file}: ${e.message}`); }
  const info = { file: basename(file), bytes: statSync(file).size };
  const head = buf.toString("latin1", 0, 8);
  if (buf[0] === 0x89 && head.slice(1, 4) === "PNG") {
    info.format = "png"; info.width_px = buf.readUInt32BE(16); info.height_px = buf.readUInt32BE(20);
    const ct = buf[25]; info.color_mode = ct === 0 || ct === 4 ? "grayscale" : "rgb";
    let o = 8;
    while (o + 8 < buf.length) {
      const len = buf.readUInt32BE(o), type = buf.toString("latin1", o + 4, o + 8);
      if (type === "pHYs" && buf[o + 16] === 1) info.dpi_tag = Math.round(buf.readUInt32BE(o + 8) * 0.0254);
      if (type === "IDAT" || type === "IEND") break;
      o += 12 + len;
    }
  } else if (buf[0] === 0xff && buf[1] === 0xd8) {
    info.format = "jpg"; let o = 2, adobe = null, comps = 0;
    while (o + 4 < buf.length) {
      if (buf[o] !== 0xff) { o++; continue; }
      const mk = buf[o + 1];
      if (mk === 0xd8 || mk === 0x01 || (mk >= 0xd0 && mk <= 0xd7)) { o += 2; continue; }
      const len = buf.readUInt16BE(o + 2);
      if (mk === 0xe0 && buf.toString("latin1", o + 4, o + 9) === "JFIF\0") { const u = buf[o + 11], x = buf.readUInt16BE(o + 12); if (u === 1) info.dpi_tag = x; else if (u === 2) info.dpi_tag = Math.round(x * 2.54); }
      if (mk === 0xe1 && buf.toString("latin1", o + 4, o + 10) === "Exif\0\0" && !info.dpi_tag) { try { const t = readTiffIfd(buf.subarray(o + 10), 0); if (t[282]) info.dpi_tag = Math.round(t[296] === 3 ? t[282] * 2.54 : t[282]); } catch (_) {} }
      if (mk === 0xee && buf.toString("latin1", o + 4, o + 9) === "Adobe") adobe = buf[o + 15];
      if ([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf].includes(mk)) { info.height_px = buf.readUInt16BE(o + 5); info.width_px = buf.readUInt16BE(o + 7); comps = buf[o + 9]; break; }
      o += 2 + len;
    }
    info.color_mode = comps === 4 ? "cmyk" : comps === 1 ? "grayscale" : "rgb";
    if (comps === 4 && adobe !== null) info.note = "Adobe CMYK JPEG";
  } else if (head.startsWith("II*\0") || head.startsWith("MM\0*")) {
    info.format = "tif"; const t = readTiffIfd(buf, 0);
    info.width_px = t[256]; info.height_px = t[257];
    info.color_mode = t[262] === 5 ? "cmyk" : t[262] === 0 || t[262] === 1 ? "grayscale" : "rgb";
    if (t[282]) info.dpi_tag = Math.round(t[296] === 3 ? t[282] * 2.54 : t[282]);
  } else if (head.startsWith("8BPS")) {
    info.format = "psd"; info.height_px = buf.readUInt32BE(14); info.width_px = buf.readUInt32BE(18);
    const m = buf.readUInt16BE(24); info.color_mode = m === 4 ? "cmyk" : m === 1 || m === 8 ? "grayscale" : "rgb";
  } else if (head.startsWith("%PDF")) {
    info.format = extname(file).toLowerCase() === ".ai" ? "ai" : "pdf";
    let s = buf.toString("latin1");
    // also look inside compressed object streams
    const extra = [];
    const re = /\/Filter\s*\/FlateDecode[^>]*>>\s*stream\r?\n/g; let m, scanned = 0;
    while ((m = re.exec(s)) && scanned < 400) {
      const start = m.index + m[0].length, end = s.indexOf("endstream", start);
      if (end < 0) break;
      if (end - start < 4000000) { try { const t = inflateSync(buf.subarray(start, end)).toString("latin1"); if (/\/Type\s*\/(?:Page|XObject|ObjStm)|\/MediaBox|\/Subtype\s*\/Image/.test(t)) extra.push(t); } catch (_) {} }
      scanned++; re.lastIndex = end;
    }
    s = s + "\n" + extra.join("\n");
    const box = k => { const r = new RegExp("/" + k + "\\s*\\[\\s*([-\\d.]+)\\s+([-\\d.]+)\\s+([-\\d.]+)\\s+([-\\d.]+)\\s*\\]"); const x = s.match(r); return x ? { w: Math.abs(+x[3] - +x[1]) / 72, h: Math.abs(+x[4] - +x[2]) / 72 } : null; };
    const media = box("MediaBox"), trim = box("TrimBox"), bleed = box("BleedBox");
    const page = bleed || media || trim;
    info.pages = (s.match(/\/Type\s*\/Page(?![s\w])/g) || []).length || null;
    if (media) info.media_box_in = { width: +media.w.toFixed(2), height: +media.h.toFixed(2) };
    if (trim) info.trim_box_in = { width: +trim.w.toFixed(2), height: +trim.h.toFixed(2) };
    if (bleed) info.bleed_box_in = { width: +bleed.w.toFixed(2), height: +bleed.h.toFixed(2) };
    const imgs = [];
    const ire = /\/Subtype\s*\/Image([\s\S]{0,600}?)(?:>>|stream)/g; let im;
    const pre = /\/Width\s+(\d+)[\s\S]{0,200}?\/Height\s+(\d+)|\/Height\s+(\d+)[\s\S]{0,200}?\/Width\s+(\d+)/;
    while ((im = ire.exec(s))) { const win = s.slice(Math.max(0, im.index - 400), im.index + 600); const d = win.match(pre); if (d) imgs.push({ w: +(d[1] || d[4]), h: +(d[2] || d[3]), cmyk: /DeviceCMYK/.test(win) }); }
    info.embedded_images = imgs.length;
    const cmyk = /\/DeviceCMYK/.test(s), rgb = /\/DeviceRGB|\/CalRGB/.test(s);
    info.color_mode = cmyk && !rgb ? "cmyk" : rgb && !cmyk ? "rgb" : cmyk && rgb ? "mixed" : "unknown";
    const hasFonts = /\/Type\s*\/Font\b/.test(s), embedded = /\/FontFile[23]?\b/.test(s);
    info.fonts = !hasFonts ? "none (outlined or no text)" : embedded ? "embedded" : "NOT embedded";
    if (page) {
      const big = imgs.sort((a, b) => b.w * b.h - a.w * a.h)[0];
      const pageAR = page.w / page.h;
      if (big && imgs.length <= 3 && Math.abs(big.w / big.h / pageAR - 1) < 0.03) {
        info.raster_pdf = true; info.width_px = big.w; info.height_px = big.h;
        info.note = "Page is one full-size raster image; resolution checked from its pixels.";
      } else {
        info.vector = true; info.width_px = Math.round(page.w * 72); info.height_px = Math.round(page.h * 72);
        if (imgs.length) info.note = `${imgs.length} placed image(s); their placed size is not measured here, prepress checks them on the proof.`;
      }
      info.page_size_in = { width: +page.w.toFixed(2), height: +page.h.toFixed(2) };
    }
  } else if (head.startsWith("%!PS") || (buf[0] === 0xc5 && buf[1] === 0xd0 && buf[2] === 0xd3 && buf[3] === 0xc6)) {
    info.format = "eps"; info.vector = true;
    const m = buf.toString("latin1", 0, Math.min(buf.length, 65536)).match(/%%(?:HiRes)?BoundingBox:\s*([-\d.]+)\s+([-\d.]+)\s+([-\d.]+)\s+([-\d.]+)/);
    if (m) { const w = (+m[3] - +m[1]) / 72, h = (+m[4] - +m[2]) / 72; info.page_size_in = { width: +w.toFixed(2), height: +h.toFixed(2) }; info.width_px = Math.round(w * 72); info.height_px = Math.round(h * 72); }
    info.color_mode = /setcmykcolor|DeviceCMYK/.test(buf.toString("latin1")) ? "cmyk" : "unknown";
  } else {
    const t = buf.toString("utf8", 0, Math.min(buf.length, 200000));
    if (/<svg[\s>]/i.test(t)) {
      info.format = "svg"; info.vector = true;
      const vb = t.match(/viewBox\s*=\s*["']\s*[-\d.]+[\s,]+[-\d.]+[\s,]+([\d.]+)[\s,]+([\d.]+)/i);
      const wm = t.match(/<svg[^>]*\swidth\s*=\s*["']([\d.]+)/i), hm = t.match(/<svg[^>]*\sheight\s*=\s*["']([\d.]+)/i);
      if (vb) { info.width_px = Math.round(+vb[1]); info.height_px = Math.round(+vb[2]); } else if (wm && hm) { info.width_px = Math.round(+wm[1]); info.height_px = Math.round(+hm[1]); }
      info.fonts = /<text[\s>]/i.test(t) ? "live text (convert to outlines)" : "none (outlined or no text)";
      if (/<image[\s>]/i.test(t)) info.note = "SVG contains embedded raster image(s); their resolution is not measured here.";
      info.color_mode = "rgb";
    } else if (lenient) { info.format = extname(file).slice(1).toLowerCase() || "unknown"; info.note = "Not inspected locally (format not readable by the CLI)."; }
    else die(1, "unsupported_file", "Unsupported file type. Use PNG, JPEG, TIFF, PSD, PDF, AI (PDF-compatible), EPS or SVG.");
  }
  return info;
}

// ---------- human formatters ----------
const H = {
  search: o => [`${o.total_matches} match(es) for "${o.query}"`, ...o.results.map(r => `  ${(r.sku || "").padEnd(20)} ${money(r.price).padStart(10)}  ${r.title}${r.price_range ? "  [" + r.price_range + ", " + r.matching_options + " options]" : ""}\n  ${" ".repeat(20)} ${r.url || ""}`), o.next_step ? "\n" + o.next_step : ""].join("\n"),
  get: o => [`${o.title}  (${o.sku})`, `  ${money(o.price)} · ${o.category} · ${o.fire_cert}`, o.size ? `  Size: ${o.size}` : "", `  Turnaround: ${o.turnaround && o.turnaround.text}`, o.artwork && o.artwork.art_size_with_bleed_in ? `  Art: ${o.artwork.art_size_with_bleed_in.width} x ${o.artwork.art_size_with_bleed_in.height} in with bleed, safe margin ${o.artwork.safe_margin_in} in, ${o.artwork.pixels_needed.at_recommended_dpi} px at ${o.artwork.recommended_dpi} DPI` : "", o.options && o.options.length ? `  Options:\n${o.options.map(x => `    ${x.sku.padEnd(22)} ${money(x.price).padStart(10)}  ${x.title}`).join("\n")}` : "", `  Checkout: ${o.cart_url}`, `  ${o.url}`].filter(Boolean).join("\n"),
  categories: o => o.categories.map(c => `  ${c.category.padEnd(24)} ${String(c.products).padStart(3)} products  ${money(c.price_from)}-${money(c.price_to)}`).join("\n"),
  venue: o => (o.venues || []).map(v => `  ${v.venue} — ${v.city}\n    Indoor: ${v.indoor_fire_code} · Outdoor: ${v.outdoor_fire_code} · Height: ${v.inline_height_cap} · Hub: ${v.nearest_print_hub} (${v.hub_ground_days} days ground)\n    ${v.guide}`).join("\n") || "No venue matched.",
  cutoff: o => { const t = o.timing || {}; return [o.venue ? `${o.venue.venue}: ${o.venue.indoor_fire_code}, height ${o.venue.inline_height_cap}` : o.venue_note || "", t.status ? `${t.status} — ${t.advice}` : (t.error || t.note || ""), t.order_by_ground ? `  Ground: order by ${t.order_by_ground}, approve proof by ${t.approve_proof_by_ground}` : "", t.order_by_2nd_day_air ? `  2nd Day Air: order by ${t.order_by_2nd_day_air}, approve proof by ${t.approve_proof_by_2nd_day_air}` : ""].filter(Boolean).join("\n"); },
  plan: o => [`${o.booth.size}${o.booth.outdoor ? " outdoor" : ""} booth${o.budget ? ", budget " + money(o.budget) : ""}${o.recommended_tier ? " — recommended: " + o.recommended_tier : ""}`, o.budget_note || "", ...o.plans.map(p => `\n  ${p.tier.toUpperCase()}  ${money(p.estimated_total_before_tax)}${p.promo_code ? " (with " + p.promo_code + ")" : ""}${p.within_budget === false ? "  [over budget]" : ""}\n  ${p.why}\n${p.items.map(i => `    ${i.qty}x ${i.sku} ${money(i.unit_price)}  ${i.title}`).join("\n")}\n    Checkout: ${p.cart_url}`), o.timing ? `\nTiming: ${o.timing.status} — ${o.timing.advice} (ground order-by ${o.timing.order_by_ground})` : ""].filter(Boolean).join("\n"),
  preflight: o => [`Preflight ${o.verdict}${o.product ? " for " + o.product.sku : ""}${o.file ? " — " + o.file.file : ""}`, ...o.checks.map(c => `  [${c.status}] ${c.check}: ${c.detail}${c.fix ? "\n         fix: " + c.fix : ""}`), o.spec && o.spec.art_size_with_bleed_in ? `  Template: ${o.spec.art_size_with_bleed_in.width} x ${o.spec.art_size_with_bleed_in.height} in with bleed · safe margin ${o.spec.safe_margin_in} in · ${o.spec.pixels_needed.at_recommended_dpi} px at ${o.spec.recommended_dpi} DPI` : "", `  ${o.human_check}`].filter(Boolean).join("\n"),
  inspect: o => Object.entries(o).map(([k, v]) => `  ${k}: ${typeof v === "object" ? JSON.stringify(v) : v}`).join("\n"),
  cart: o => [`Checkout: ${o.checkout_url}`, ...o.lines.map(l => `  ${l.qty}x ${l.sku} ${money(l.unit_price)} = ${money(l.line_total)}  ${l.title}`), `  Subtotal ${money(o.subtotal)}${o.discount_code ? ` − ${o.discount_code} ${money(o.discount)}` : ""} = ${money(o.estimated_total_before_tax)} before tax`, o.note ? "  " + o.note : "", `  ${o.artwork_next_step}`].filter(Boolean).join("\n"),
  quote: o => `${o.status} Reference ${o.reference}. ${o.follow_up}`
};

// ---------- orders ----------
const STORE_DIR = join(homedir(), ".bannerbooth"), STORE = join(STORE_DIR, "orders.json");
function loadStore() { try { return JSON.parse(readFileSync(STORE, "utf8")); } catch (_) { return {}; } }
function saveKey(o) { const s = loadStore(); s[o.id] = { key: o.order_key, mode: o.mode, created_at: o.created_at, total: o.total, items: (o.lines || []).map(l => `${l.quantity}x ${l.sku}`).join(", "), webhook_secret: o.webhook_secret || undefined }; mkdirSync(STORE_DIR, { recursive: true, mode: 0o700 }); writeFileSync(STORE, JSON.stringify(s, null, 2)); try { chmodSync(STORE, 0o600); } catch (_) {} }
function keyFor(id, flags) { const k = flags.key || (loadStore()[id] || {}).key || process.env.BB_ORDER_KEY; if (!k) die(1, "usage", `No key for ${id}. Pass --key, set BB_ORDER_KEY, or run on the machine that created the order.`); return k; }
function itemsFrom(list) { return list.map(s => { const [sku, q] = String(s).split(":"); return { sku, quantity: q ? Number(q) : 1 }; }); }
function parseShipTo(t, flags) {
  if (!t) return undefined;
  const parts = String(t).split(",").map(x => x.trim()).filter(Boolean);
  const m = (parts[parts.length - 1] || "").match(/^([A-Za-z]{2})\s+(\d{5}(?:-\d{4})?)$/);
  if (!m || parts.length < 2) die(1, "usage", 'ship-to must look like "Name, 123 Main St, [Suite 4,] City, ST 12345"');
  const city = parts[parts.length - 2];
  const named = !/^\d/.test(parts[0]);   // "Name, 123 Main St, ..." vs "123 Main St, ..."
  const street = parts.slice(named ? 1 : 0, parts.length - 2);
  if (!street.length) die(1, "usage", 'ship-to needs a street: "Name, 123 Main St, [Suite 4,] City, ST 12345"');
  return { name: named ? parts[0] : flags.name, address1: street[0], address2: street.slice(1).join(", ") || undefined, city, province: m[1].toUpperCase(), zip: m[2], country: "US", company: flags.company, phone: flags.phone };
}
function openUrl(u) { const cmd = platform() === "darwin" ? "open" : platform() === "win32" ? "cmd" : "xdg-open"; const args = platform() === "win32" ? ["/c", "start", "", u] : [u]; try { spawn(cmd, args, { stdio: "ignore", detached: true }).unref(); return true; } catch (_) { return false; } }
function showFrom(flags) { return flags["show-date"] || flags["show-name"] || flags.venue || flags.booth || flags["ship-to-show"] ? { name: flags["show-name"], date: flags["show-date"], venue: flags.venue, booth_number: flags.booth, exhibitor: flags.exhibitor, ship_to: flags["ship-to-show"], warehouse_deadline: flags["warehouse-deadline"], contractor: flags.contractor } : undefined; }
async function uploadFile(id, key, file, sku, role) {
  const f = inspectFile(file, true);
  const size = statSync(file).size, fname = basename(file);
  const meas = { width_px: f.width_px, height_px: f.height_px, color_mode: ["rgb", "cmyk", "grayscale"].includes(f.color_mode) ? f.color_mode : undefined, is_vector: f.vector ? true : undefined };
  if (size <= 95 * 1024 * 1024) {
    const q = new URLSearchParams(Object.fromEntries(Object.entries(Object.assign({ sku, filename: fname, role }, meas)).filter(([, v]) => v !== undefined && v !== null)));
    const o = await api(`/v1/orders/${id}/artwork?${q}`, undefined, { key, method: "PUT", raw: Readable.toWeb(createReadStream(file)), headers: { "Content-Length": String(size), "Content-Type": "application/octet-stream" } });
    return Object.assign(o, { local: f });
  }
  const start = await api(`/v1/orders/${id}/artwork`, Object.assign({ sku, filename: fname, size, role }, meas), { key });
  const up = start.upload, parts = up.parts || 1;
  if (parts === 1) {
    const r = await fetch(up.url, { method: "PUT", headers: Object.assign({ "Content-Length": String(size) }, up.headers || {}), body: Readable.toWeb(createReadStream(file)), duplex: "half" });
    if (!r.ok) die(2, "upload_failed", `Upload failed with HTTP ${r.status}`);
  } else {
    const fd = openSync(file, "r");
    for (let n = 1; n <= parts; n++) {
      const len = Math.min(up.part_size, size - (n - 1) * up.part_size), buf = Buffer.alloc(len);
      readSync(fd, buf, 0, len, (n - 1) * up.part_size);
      const r = await fetch(up.part_url.replace("{n}", n), { method: "PUT", headers: { "Content-Length": String(len), "Content-Type": "application/octet-stream" }, body: buf });
      if (!r.ok) { closeSync(fd); die(2, "upload_failed", `Part ${n}/${parts} failed with HTTP ${r.status}`); }
      if (!OUT_JSON) process.stderr.write(`uploaded part ${n}/${parts}\n`);
    }
    closeSync(fd);
  }
  const done = await api(start.complete_url.replace(API, ""), {}, { key });
  return Object.assign(done, { local: f });
}
const ORDER_H = o => {
  if (!o || !o.id) return JSON.stringify(o);
  const L = [`${o.id}${o.mode === "test" ? " (TEST)" : ""} — ${o.status}${o.order_number ? " · order " + o.order_number : ""}`];
  for (const l of o.lines || []) L.push(`  ${l.quantity}x ${l.sku.padEnd(18)} ${money(l.line_total).padStart(10)}  ${l.title}`);
  L.push(`  Subtotal ${money(o.subtotal)}${o.discount ? ` − ${o.discount.code} ${money(o.discount.amount)}` : ""}${o.shipping && o.shipping.amount ? ` + ${o.shipping.speed} ${money(o.shipping.amount)}` : ""} = ${money(o.total)}${o.tax === null ? " + tax at payment" : ""}`);
  L.push(`  Payment: ${o.payment.status}${o.payment.pay_url ? " · " + o.payment.pay_url : ""}`);
  L.push(`  Artwork: ${o.artwork.status}${o.artwork.needed_for.length ? " (needed for " + o.artwork.needed_for.join(", ") + ")" : ""} · Proof: ${o.proof.status} · Fulfillment: ${o.fulfillment.status}`);
  for (const p of o.proof.proofs.filter(p => p.status === "pending")) L.push(`  Proof ${p.id} (${p.kind}, ${p.sku}): ${p.preview_url}`);
  for (const t of o.fulfillment.tracking || []) L.push(`  Tracking: ${t.carrier || ""} ${t.number} ${t.url || ""}`);
  if (o.deadline && o.deadline.status) L.push(`  Deadline: ${o.deadline.status} — order by ${o.deadline.order_by_ground} (ground) / ${o.deadline.order_by_2nd_day_air} (2nd Day Air)`);
  L.push("  Next:"); for (const a of o.next_actions) L.push(`    - ${a.action}: ${a.description}${a.cli ? "\n      $ " + a.cli : ""}`);
  if (o.order_key) L.push(`\n  Order key (saved to ${STORE}; shown once):\n    export BB_ORDER_KEY=${o.order_key}`);
  return L.join("\n");
};
async function orderCmd(sub, pos, flags) {
  const id = pos[0];
  const need = (v, what) => { if (v === undefined || v === true || v === "") die(1, "usage", `Missing ${what}. Run: bannerbooth order ${sub} --schema`); return v; };
  switch (sub) {
    case "quote": { const items = pos.length ? pos : die(1, "usage", "Pass items: bannerbooth order quote BB-KIT-1010A:1"); return emit(await api("/v1/orders/quote", { items: itemsFrom(items), shipping_speed: flags.speed, discount_code: flags.discount, show: showFrom(flags) }), o => [...o.lines.map(l => `  ${l.quantity}x ${l.sku} ${money(l.line_total)}  ${l.title}`), `  Subtotal ${money(o.subtotal)}${o.discount ? ` − ${o.discount.code} ${money(o.discount.amount)}` : ""} + shipping ${money(o.shipping.amount)} = ${money(o.total)} + tax at payment`, o.deadline ? `  Deadline: ${o.deadline.status}, order by ${o.deadline.order_by_ground}` : "", `  Seller: ${o.seller.name} (${o.seller.legal_name}) · refunds: ${o.policies.refunds}`].filter(Boolean).join("\n")); }
    case "create": {
      const items = pos.length ? pos : die(1, "usage", "Pass items: bannerbooth order create BB-KIT-1010A:1 --test");
      const test = !!flags.test;
      if (!test && !flags.email) die(1, "usage", "Live orders need --email (or use --test).");
      const body = { items: itemsFrom(items), email: flags.email, name: flags.name, company: flags.company, phone: flags.phone, shipping_address: parseShipTo(flags["ship-to"], flags), shipping_speed: flags.speed, discount_code: flags.discount, show: showFrom(flags), po_number: flags.po, notes: flags.notes, notify_url: flags["notify-url"], send_invoice_email: !!flags["invoice-email"], source: flags.source || "bannerbooth-cli", test };
      if (!test && !flags.yes) { const q = await api("/v1/orders/quote", body); die(1, "confirm_required", `Live order total ${money(q.total)} + tax (${q.lines.map(l => l.quantity + "x " + l.sku).join(", ")}). Re-run with --yes once the buyer has approved it.`, { quote: q }); }
      const o = await api("/v1/orders", body, { headers: { "Idempotency-Key": flags["idempotency-key"] || `cli-${Date.now()}-${Math.random().toString(36).slice(2, 8)}` } });
      saveKey(o);
      if (flags.artwork) for (const spec of String(flags.artwork).split(",")) { const [file, sku] = spec.split(":"); const r = await uploadFile(o.id, o.order_key, file, sku); o.artwork = r.order.artwork; o.proof = r.order.proof; o.next_actions = r.order.next_actions; o.status = r.order.status; }
      return emit(o, ORDER_H);
    }
    case "status": case "get": return emit(await api(`/v1/orders/${need(id, "order id")}`, undefined, { key: keyFor(id, flags) }), ORDER_H);
    case "upload": { const file = need(pos[1], "file"); const role = flags.role || (flags.logo === true ? "logo" : undefined); if (role && !["artwork", "logo"].includes(role)) die(1, "usage", "--role must be artwork or logo"); const r = await uploadFile(need(id, "order id"), keyFor(id, flags), file, flags.sku, role); return emit(r, x => [`Uploaded ${x.artwork.filename} for ${x.artwork.sku} (${x.artwork.status})`, x.artwork.preflight ? `  Preflight ${x.artwork.preflight.verdict}: ${x.artwork.preflight.checks.filter(c => c.status !== "PASS").map(c => c.check + " " + c.status + (c.fix ? " (" + c.fix + ")" : "")).join("; ") || "all checks passed"}` : "", ORDER_H(x.order)].filter(Boolean).join("\n")); }
    case "proofs": return emit(await api(`/v1/orders/${need(id, "order id")}/proofs`, undefined, { key: keyFor(id, flags) }), o => o.proofs.map(p => `  ${p.id} v${p.version} ${p.kind.padEnd(12)} ${p.status.padEnd(18)} ${p.sku}  ${p.preview_url}`).join("\n") || "No proofs yet.");
    case "approve": return emit(await api(`/v1/orders/${need(id, "order id")}/proofs/${pos[1] || flags.proof || "latest"}/approve`, { approved_by: flags.by, note: flags.note }, { key: keyFor(id, flags) }), ORDER_H);
    case "changes": return emit(await api(`/v1/orders/${need(id, "order id")}/proofs/${flags.proof || "latest"}/request-changes`, { changes: need(pos[1] || flags.changes, "changes text") }, { key: keyFor(id, flags) }), ORDER_H);
    case "pay": { const r = await api(`/v1/orders/${need(id, "order id")}/pay`, { email_invoice: !!(flags["send-email"] || flags["invoice-email"]) }, { key: keyFor(id, flags) }); if (flags.open && r.pay_url) r.opened = openUrl(r.pay_url); return emit(r, x => x.pay_url ? `Pay here (card, Shop Pay, Apple Pay, Google Pay):\n  ${x.pay_url}${x.emailed ? "\n  Also emailed to the buyer." : ""}${x.opened ? "\n  Opened in your browser." : ""}` : x.message); }
    case "events": return emit(await api(`/v1/orders/${need(id, "order id")}/events`, undefined, { key: keyFor(id, flags) }), o => o.events.map(e => `  ${e.at}  ${e.type}`).join("\n"));
    case "cancel": return emit(await api(`/v1/orders/${need(id, "order id")}/cancel`, {}, { key: keyFor(id, flags) }), ORDER_H);
    case "simulate": return emit(await api(`/v1/orders/${need(id, "order id")}/simulate`, { event: need(pos[1] || flags.event, "event") }, { key: keyFor(id, flags) }), ORDER_H);
    case "update": {
      const b = {};
      if (pos.length > 1) b.items = itemsFrom(pos.slice(1));
      for (const [f, k] of [["email", "email"], ["speed", "shipping_speed"], ["po", "po_number"], ["notes", "notes"], ["name", "name"], ["company", "company"], ["phone", "phone"], ["discount", "discount_code"]]) if (flags[f] !== undefined && flags[f] !== true) b[k] = flags[f];
      if (flags["ship-to"]) b.shipping_address = parseShipTo(flags["ship-to"], flags);
      const sh = showFrom(flags); if (sh) b.show = Object.fromEntries(Object.entries(sh).filter(([, v]) => v !== undefined));
      return emit(await api(`/v1/orders/${need(id, "order id")}`, b, { key: keyFor(id, flags), method: "PATCH" }), ORDER_H);
    }
    case "brief": {
      const key = keyFor(need(id, "order id"), flags);
      let logoId;
      if (flags.logo) { const up = await uploadFile(id, key, flags.logo, flags.sku, "logo"); logoId = up.artwork.id; }
      const o = await api(`/v1/orders/${id}/design-brief`, { sku: flags.sku, logo_artwork_id: logoId, logo_url: flags["logo-url"], headline: flags.headline, subheadline: flags.subheadline, website: flags.website, phone: flags.phone, colors: flags.colors ? String(flags.colors).split(",").map(s => s.trim()) : undefined, notes: flags.notes }, { key });
      return emit(o, x => `Design brief sent for ${x.artwork.sku}. Prepress lays it out and sends a proof (normally within 2 business hours).\n` + ORDER_H(x.order));
    }
    case "reorder": {
      const key = keyFor(need(id, "order id"), flags);
      const b = { show: showFrom(flags), shipping_speed: flags.speed, po_number: flags.po, shipping_address: flags["ship-to"] ? parseShipTo(flags["ship-to"], flags) : undefined, source: flags.source || "bannerbooth-cli" };
      const st = loadStore()[id] || {};
      if (st.mode !== "test" && !String(key).startsWith("bbk_test_") && !flags.yes) die(1, "confirm_required", "This creates a new live order with the same items. Re-run with --yes once the buyer has approved it.");
      const o = await api(`/v1/orders/${id}/reorder`, b, { key, headers: { "Idempotency-Key": flags["idempotency-key"] || `cli-reorder-${Date.now()}` } });
      saveKey(o);
      return emit(o, x => `Reorder of ${id}: reused artwork for ${(x.reused_artwork_for || []).join(", ") || "none"}; approvals carried over for ${(x.carried_over_approvals || []).join(", ") || "none"}.\n` + ORDER_H(x));
    }
    case "list": { const s = loadStore(); return emit({ orders: Object.entries(s).map(([k, v]) => ({ id: k, mode: v.mode, created_at: v.created_at, total: v.total, items: v.items })) }, o => o.orders.map(x => `  ${x.id.padEnd(22)} ${String(x.mode).padEnd(5)} ${money(x.total).padStart(10)}  ${x.items}`).join("\n") || "No saved orders."); }
    case "watch": {
      const key = keyFor(need(id, "order id"), flags), every = Math.max(15, Number(flags.interval) || 60);
      let last = "";
      for (;;) {
        const o = await api(`/v1/orders/${id}`, undefined, { key });
        const sig = o.status + "|" + o.proof.status + "|" + o.payment.status;
        if (sig !== last) { emit(o, ORDER_H); last = sig; }
        if (flags.once || ["shipped", "delivered", "cancelled"].includes(o.status)) return;
        await new Promise(r => setTimeout(r, every * 1000));
      }
    }
    default: die(1, "usage", `Unknown order command "${sub}". Run bannerbooth --help`);
  }
}

// ---------- mcp bridge ----------
async function mcpBridge() {
  let session = null;
  const rl = createInterface({ input: process.stdin, crlfDelay: Infinity });
  const queue = [];
  let busy = false;
  const pump = async () => {
    if (busy) return; busy = true;
    while (queue.length) {
      const line = queue.shift();
      if (!line.trim()) continue;
      let msg; try { msg = JSON.parse(line); } catch (_) { process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }) + "\n"); continue; }
      try {
        const h = { "Content-Type": "application/json", Accept: "application/json, text/event-stream", "User-Agent": UA };
        if (session) h["Mcp-Session-Id"] = session;
        const r = await fetch(API + "/mcp", { method: "POST", headers: h, body: JSON.stringify(msg) });
        const sid = r.headers.get("mcp-session-id"); if (sid) session = sid;
        if (r.status === 202) continue;
        const t = await r.text();
        let ok = false; try { const j = JSON.parse(t); ok = j && (Array.isArray(j) || j.jsonrpc === "2.0"); } catch (_) {}
        if (ok) process.stdout.write(t.trim() + "\n");
        else if (msg && msg.id !== undefined && msg.id !== null) process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id: msg.id, error: { code: -32603, message: `Server returned HTTP ${r.status} without a JSON-RPC body: ${t.slice(0, 120)}` } }) + "\n");
      } catch (e) {
        if (msg && msg.id !== undefined) process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id: msg.id, error: { code: -32603, message: "Bridge network error: " + e.message } }) + "\n");
      }
    }
    busy = false;
  };
  rl.on("line", l => { queue.push(l); pump(); });
  await new Promise(res => rl.on("close", res));
  while (busy || queue.length) await new Promise(r => setTimeout(r, 50));
}

// once a day, tell the user (on stderr) if a newer CLI is published
function updateNotice() {
  try {
    const f = join(homedir(), ".bannerbooth", "last_check"); const now = Date.now();
    if (existsSync(f) && now - Number(readFileSync(f, "utf8")) < 86400000) return;
    mkdirSync(join(homedir(), ".bannerbooth"), { recursive: true, mode: 0o700 }); writeFileSync(f, String(now));
    fetch(API + "/health", { signal: AbortSignal.timeout(1500), headers: { "User-Agent": UA } }).then(r => r.json()).then(h => {
      const n = v => String(v || "0").split(".").map(Number), a = n(h.cli_version), b = n(VERSION);
      if (a[0] > b[0] || (a[0] === b[0] && (a[1] > b[1] || (a[1] === b[1] && a[2] > b[2])))) process.stderr.write(`bannerbooth ${h.cli_version} is available: npx -y ${h.cli_url}\n`);
    }).catch(() => {});
  } catch (_) {}
}

// ---------- main ----------
async function main() {
  const { pos, flags } = parseArgs(process.argv.slice(2));
  OUT_JSON = !!flags.json || (!process.stdout.isTTY && !flags.human);
  PRETTY = !!flags.pretty;
  FIELDS = flags.fields ? String(flags.fields).split(",").map(s => s.trim()).filter(Boolean) : null;
  const cmd = pos.shift();
  if (flags.version) { console.log(VERSION); return; }
  if (!cmd || flags.help || cmd === "help") { console.log(HELP); return; }
  updateNotice();
  if (flags.schema || cmd === "schema") {
    let c = cmd === "schema" ? pos.join(" ") : cmd;
    if ((cmd === "order" || c === "order") && pos[0] && !c.startsWith("order ")) c = "order " + pos[cmd === "schema" ? 1 : 0];
    if (c && !SCHEMAS[c]) die(1, "usage", `Unknown command ${c}`);
    emit(c ? Object.assign({ command: c }, SCHEMAS[c]) : { commands: SCHEMAS, api: API, version: VERSION });
    return;
  }
  const need = (v, what) => { if (v === undefined || v === true || v === "") die(1, "usage", `Missing ${what}. Run: bannerbooth ${cmd} --schema`); return v; };
  switch (cmd) {
    case "search": {
      const q = need(pos.join(" "), "query");
      const o = await api("/v1/products" + qs({ q, category: flags.category, max_price: flags["max-price"], min_price: flags["min-price"], fire_cert: flags["fire-cert"], limit: flags.limit, group_variants: flags["all-variants"] ? "false" : undefined }));
      return emit(o, H.search);
    }
    case "get": return emit(await api("/v1/products/" + encodeURIComponent(need(pos[0] || flags.sku, "sku"))), H.get);
    case "categories": return emit(await api("/v1/categories"), H.categories);
    case "venue": case "venues": return emit(await api("/v1/venues" + qs({ q: pos.join(" ") || flags.name })), H.venue);
    case "cutoff": return emit(await api("/v1/delivery-check", { show_date: need(flags["show-date"] || pos[0], "--show-date YYYY-MM-DD"), venue_or_city: flags.venue, sku: flags.sku }), H.cutoff);
    case "plan": return emit(await api("/v1/kits/plan", { booth_size: flags.size || "10x10", budget: flags.budget !== undefined ? Number(flags.budget) : undefined, venue_or_city: flags.venue, show_date: flags["show-date"], outdoor: !!flags.outdoor, source: flags.source || "bannerbooth-cli" }), H.plan);
    case "inspect": return emit(inspectFile(need(pos[0] || flags.file, "file")), H.inspect);
    case "template": {
      const sku = need(pos[0] || flags.sku, "sku"); const out = flags.out || `${sku}-template.svg`;
      let r; try { r = await fetch(`${API}/v1/products/${encodeURIComponent(sku)}/template.svg`, { headers: { "User-Agent": UA } }); } catch (e) { die(2, "network", e.message); }
      if (!r.ok) { let j = null; try { j = await r.json(); } catch (_) {} die(r.status === 404 ? 3 : 2, (j && j.error && j.error.code) || "http_" + r.status, (j && j.error && (j.error.message + (j.error.hint ? " " + j.error.hint : ""))) || r.statusText); }
      writeFileSync(out, await r.text());
      return emit({ sku, file: out, url: `${API}/v1/products/${encodeURIComponent(sku)}/template.svg` }, x => `Saved ${x.file} (real-size SVG; hide the "guides" layer before exporting).`);
    }
    case "preflight": {
      const file = need(pos[0] || flags.file, "file");
      if (!flags.sku && !(flags["width-in"] && flags["height-in"])) die(1, "usage", "Pass --sku SKU (or --width-in and --height-in)");
      const f = inspectFile(file);
      const body = { sku: flags.sku, width_px: f.width_px, height_px: f.height_px, file_format: f.format, color_mode: f.color_mode === "mixed" || f.color_mode === "unknown" ? undefined : f.color_mode, is_vector: !!(f.vector || flags.vector), fonts_outlined: flags["fonts-outlined"] ? true : (f.fonts && /none/.test(f.fonts) ? true : undefined), includes_bleed: flags["no-bleed"] ? false : undefined, target_width_in: flags["width-in"] ? Number(flags["width-in"]) : undefined, target_height_in: flags["height-in"] ? Number(flags["height-in"]) : undefined };
      const o = await api("/v1/artwork/preflight", body);
      o.file = f;
      if (f.dpi_tag && o.spec && o.spec.effective_dpi && Math.abs(f.dpi_tag - o.spec.effective_dpi) / o.spec.effective_dpi > 0.25) o.checks.push({ check: "dpi_tag", status: "INFO", detail: `The file is tagged ${f.dpi_tag} DPI, but at full print size it delivers ${o.spec.effective_dpi} DPI. Print resolution depends on pixels, not the tag.` });
      if (f.fonts && /NOT embedded|live text/.test(f.fonts)) { o.checks.push({ check: "fonts", status: "WARN", detail: `Fonts: ${f.fonts}.`, fix: "Convert text to outlines (paths) or embed fonts before exporting." }); if (o.verdict === "PASS") o.verdict = "WARN"; }
      if (f.color_mode === "mixed") o.checks.push({ check: "color_mode", status: "INFO", detail: "File mixes RGB and CMYK objects." });
      if (f.note) o.checks.push({ check: "file_note", status: "INFO", detail: f.note });
      emit(o, H.preflight);
      if (o.verdict === "FAIL") process.exit(4);
      return;
    }
    case "cart": {
      const items = pos.length ? pos : (flags.items ? String(flags.items).split(",") : []);
      if (!items.length) die(1, "usage", "Pass items: bannerbooth cart BB-KIT-1010A:1 BB-ACC-LED2:1");
      return emit(await api("/v1/cart-link", { items: items.map(s => { const [sku, q] = String(s).split(":"); return { sku, quantity: q ? Number(q) : 1 }; }), discount_code: flags.discount, source: flags.source || "bannerbooth-cli", show_date: flags["show-date"] }), H.cart);
    }
    case "quote": {
      const o = await api("/v1/quotes", { contact_email: need(flags.email, "--email"), details: need(flags.details, "--details"), contact_name: flags.name, company: flags.company, phone: flags.phone, skus: flags.skus ? String(flags.skus).split(",") : undefined, quantity: flags.quantity, needed_by: flags["needed-by"], ship_to_zip: flags.zip, needs: flags.needs ? String(flags.needs).split(",") : undefined, source: flags.source || "bannerbooth-cli" });
      return emit(o, H.quote);
    }
    case "mcp": return mcpBridge();
    case "order": case "orders": { const sub = pos.shift(); if (!sub) die(1, "usage", "Usage: bannerbooth order <quote|create|status|upload|proofs|approve|changes|pay|watch|events|cancel|list|simulate>"); return orderCmd(sub, pos, flags); }
    default: die(1, "usage", `Unknown command "${cmd}". Run bannerbooth --help`);
  }
}
main().catch(e => die(2, "unexpected", e && e.message || String(e)));
