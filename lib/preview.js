'use strict';

// ec-feature preview: what a feature's draw(canvas, dt) puts on the screen,
// as one HTML page at the game's 1920x1080 and, with a browser, a PNG.
// The mock runner draws each scene (test/preview.lua, else the feature as it
// loads) and writes what it drew; this file turns that into findings (text,
// for agents) and a page. Nothing here reads game art: a game UI texture is
// a labelled outline of its size; a picture the feature made is drawn from
// its own pixels.

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const crypto = require('crypto');

const W = 1920, H = 1080;
const CAPS = { boxes: 64, texts: 32, images: 16, ownImages: 48 };
// A feature's own "textures", drawn by name: at most this many pixels a side
// here (halved until they fit), so a page of many stays small enough to open.
const SHOWN = 256;
function halved({ width, height, rgba }) {
  while (Math.max(width, height) > SHOWN) {
    const w = Math.max(1, width >> 1), h = Math.max(1, height >> 1), out = Buffer.alloc(w * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const at = [[0, 0], [1, 0], [0, 1], [1, 1]].map(([i, j]) => (Math.min(height - 1, y * 2 + j) * width + Math.min(width - 1, x * 2 + i)) * 4);
      const a = at.reduce((n, p) => n + rgba[p + 3], 0), o = (y * w + x) * 4;
      for (let c = 0; c < 3; c++) out[o + c] = a ? Math.round(at.reduce((n, p) => n + rgba[p + c] * rgba[p + 3], 0) / a) : 0;
      out[o + 3] = Math.round(a / 4);
    }
    width = w; height = h; rgba = out;
  }
  return { width, height, rgba };
}
// result's images that name one of the feature's own textures get its pixels
function withTextures(result, textures) {
  const made = new Map();
  result.own = Object.keys(textures).length > 0;
  for (const sc of result.scenes || []) for (const m of sc.images || []) {
    const img = typeof m.texture === 'string' && Object.hasOwn(textures, m.texture) ? textures[m.texture] : null;
    if (!img) continue;
    if (!made.has(m.texture)) { const s = halved(img); made.set(m.texture, { pw: s.width, ph: s.height, rgba: s.rgba.toString('base64') }); }
    Object.assign(m, made.get(m.texture));
  }
  return result;
}
// Text heights the overlay gives each size.
const TEXT_H = Object.fromEntries(Object.entries(require('./parts/overlay.js').TEXT_SIZES).map(([k, [, h]]) => [k, h]));
// Measured in game (2026-12-13, SDK Checks' panel at 1440p): small text is
// about 0.6 of its row's height, regular weight, centred in the row, and
// about 0.28 of the row's height a character on average. The game does not
// cut text at its width: it runs on past it.
const FONT = 0.6;
const GLYPH = 0.28;

const num = (v) => (Number.isFinite(v) ? v : 0);

// What drew where, as plain sentences. Each scene: off screen, cut short,
// over the cap, errors.
function findings(result) {
  const out = [];
  for (const sc of result.scenes || []) {
    const at = (what) => out.push({ scene: sc.name, text: what });
    if (sc.error) { at(`error: ${sc.error}`); continue; }
    if (sc.faults) at(`${sc.faults} error(s) while drawing; the last: ${sc.lastFault}`);
    const boxes = sc.boxes || [], texts = sc.texts || [], images = sc.images || [];
    if (!result.match && !boxes.length && !texts.length && !images.length) at('draws nothing (is the feature in a match? set up the state in test/preview.lua)');
    if (boxes.length >= CAPS.boxes) at(`${CAPS.boxes} boxes: the cap. Boxes after that draw nothing.`);
    if (texts.length >= CAPS.texts) at(`${CAPS.texts} texts: the cap. Texts after that draw nothing.`);
    for (const why of new Set(Array.isArray(sc.refused) ? sc.refused : [])) at(`canvas.image drew nothing: ${why}`);
    const most = result.own ? CAPS.ownImages : CAPS.images;
    if (images.length >= most) at(`${most} images: the cap. Images after that draw nothing.`);
    const off = (x, y, w, h) => x < 0 || y < 0 || x + w > W || y + h > H;
    boxes.forEach((b, i) => { if (off(num(b.x), num(b.y), num(b.w), num(b.h)) && num(b.w) > 0 && num(b.h) > 0) at(`box ${i + 1} at ${num(b.x)},${num(b.y)} (${num(b.w)}x${num(b.h)}) is partly off the 1920x1080 screen`); });
    texts.forEach((t, i) => {
      const h = TEXT_H[t.size] || TEXT_H.small;
      const label = `text ${i + 1} "${String(t.text).slice(0, 40)}"`;
      if (off(num(t.x), num(t.y), num(t.width), h)) at(`${label} at ${num(t.x)},${num(t.y)} is partly off the screen`);
      const need = String(t.text).length * h * GLYPH;
      if (need > num(t.width) * 1.05) at(`${label} is probably wider than its width ${num(t.width)} (about ${Math.round(need)}): the game does not cut it, it runs on past the width`);
      if (t.colour && num(t.colour[3]) === 0) at(`${label} is fully transparent`);
    });
    images.forEach((m, i) => {
      if (off(num(m.x), num(m.y), num(m.w), num(m.h))) at(`image ${i + 1} is partly off the screen`);
      if (m.picture && !m.rgba) at(`image ${i + 1}: a picture larger than 512x512 is shown as an outline here`);
    });
  }
  return out;
}

// JSON inside a <script>: no "<" survives, so "</script>" or "<!--" in a
// feature's text cannot end the script.
// (U+2028/U+2029 are built from code points: a literal escape in a regex
// gets rewritten into the raw character on disk, which is a syntax error.)
const LS = new RegExp(String.fromCharCode(0x2028), 'g'), PS = new RegExp(String.fromCharCode(0x2029), 'g');
const scriptJson = (v) => JSON.stringify(v).replace(/</g, '\\u003c').replace(LS, '\\u2028').replace(PS, '\\u2029');
const escHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// The pictures a result holds, in order: overlay scenes, then screens.
function items(result) {
  return [
    ...(result.scenes || []).map((sc) => ({ kind: 'overlay', name: sc.name, sc })),
    ...(result.screenRenders || []).map((sc) => ({ kind: 'screen', name: sc.name, sc })),
  ];
}

// Notes a screen picture has, from the renderer (Node side).
function screenFindings(result) {
  const out = [];
  for (const sc of result.screenRenders || []) {
    if (sc.error) out.push({ scene: sc.name, text: `error: ${sc.error}` });
    for (const n of sc.notes || []) out.push({ scene: sc.name, text: n });
  }
  return out;
}

// One page: every picture at 1920x1080 (scaled to the window), its notes
// under it. background: a data: URI of a screenshot to draw over, or none.
// single: only that picture, unscaled (for its PNG). The page is local and
// makes no request (CSP: nothing but its own inline script and style, data:
// images). Its script measures where each screen's own elements landed and
// adds those notes (window.preview.findings and #ec-findings).
function page(result, { id = 'feature', background = null, single = null } = {}) {
  // the page's one script runs under a nonce: no inline handler can run,
  // even if text from a feature or the game slipped into the markup
  const nonce = crypto.randomBytes(18).toString('base64');
  const all = items(result).map((it, index) => ({ ...it, index }));
  const shown = single == null ? all : all.filter((x) => x.index === single);
  const list = [...findings(result), ...screenFindings(result)];
  const notesOf = (name) => list.filter((f) => f.scene === name);
  const stage = (it) => (it.kind === 'overlay'
    ? `<canvas id="c${it.index}" width="${W}" height="${H}"></canvas>`
    : `<div class="stage" id="s${it.index}" data-name="${escHtml(it.name)}" data-w="${it.sc.width || W}" data-h="${it.sc.height || H}" data-novalues="${it.sc.noData ? 1 : 0}" style="width:${it.sc.width || W}px;height:${it.sc.height || H}px"><div class="bg"></div>${it.sc.html || ''}</div>`);
  const notesHtml = (it) => (notesOf(it.name).length ? notesOf(it.name).map((f) => `<li>${escHtml(f.text)}</li>`).join('') : '<li class="ok">no notes</li>');
  const section = (it) => (single != null ? stage(it)
    : `<section><h2>${escHtml(it.name)}${it.kind === 'screen' ? ` <small>${escHtml(it.sc.file || '')}</small>` : ''}</h2><div class="fit">${stage(it)}</div><ul id="n${it.index}">${notesHtml(it)}</ul></section>`);
  const data = { items: shown.map((it) => ({ index: it.index, kind: it.kind, name: it.name, sc: it.kind === 'overlay' ? it.sc : null })), background };
  const style = single != null ? 'body { overflow: hidden; } canvas, .stage { display: block; }' : `
  section { margin: 16px auto; max-width: 1920px; padding: 0 16px; }
  h2 { font-size: 15px; font-weight: 600; margin: 8px 0; } h2 small { color: #888; font-weight: 400; }
  .fit { position: relative; border: 1px solid #333; overflow: hidden; }
  .fit canvas { width: 100%; height: auto; display: block; }
  .fit .stage { transform-origin: 0 0; position: absolute; left: 0; top: 0; }
  ul { margin: 6px 0 0; padding-left: 20px; color: #f0c674; } .ok { color: #8fbf7f; }`;
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'nonce-${nonce}'; style-src 'unsafe-inline'; img-src data:">
<title>${escHtml(id)}: preview</title>
<style>
  body { margin: 0; background: #111; color: #ddd; font: 14px system-ui, sans-serif; }
  ${style}
  .stage { position: relative; width: ${W}px; height: ${H}px; overflow: hidden; }
  .stage > .bg { position: absolute; inset: 0; }
  .stage > .ec-screen { position: absolute; left: 0; top: 0; }
  .ec-game { outline: 2px dashed rgba(255,255,255,0.55); outline-offset: -2px; background: rgba(255,255,255,0.04); position: relative; }
  .ec-game > span, .ec-pic > span { position: absolute; left: 6px; top: 4px; font: 14px system-ui, sans-serif; color: rgba(255,255,255,0.8); white-space: nowrap; }
  .ec-yours { outline: 1px dashed rgba(0,229,255,0.9); }
  .ec-pic { outline: 1px dashed rgba(255,255,255,0.6); position: relative; }
  .hide-guides .ec-game { outline: none; background: none; } .hide-guides .ec-game > span { display: none; }
  #ec-findings { display: none; }
</style></head><body${background ? ' class="hide-guides"' : ''}>
${shown.map(section).join('\n')}
<pre id="ec-findings"></pre>
<script nonce="${nonce}">
"use strict";
const DATA = ${scriptJson(data)};
const TEXT_H = ${scriptJson(TEXT_H)}, FONT = ${FONT}, W = ${W}, H = ${H};
${PAGE_SCRIPT}
</script>
</body></html>
`;
}

// The page's own script (plain text: it runs in the browser).
const PAGE_SCRIPT = String.raw`
const css = (c, a = 1) => { c = Array.isArray(c) ? c : [1, 1, 1, 1]; const f = (v) => Math.round(Math.max(0, Math.min(1, +v || 0)) * 255); return "rgba(" + f(c[0]) + "," + f(c[1]) + "," + f(c[2]) + "," + Math.max(0, Math.min(1, (+c[3] || 0) * a)) + ")"; };
function pictureCanvas(m) {
  const bin = atob(m.rgba), px = new Uint8ClampedArray(bin.length);
  for (let i = 0; i < bin.length; i++) px[i] = bin.charCodeAt(i);
  const c = document.createElement("canvas"); c.width = m.pw; c.height = m.ph;
  c.getContext("2d").putImageData(new ImageData(px, m.pw, m.ph), 0, 0);
  return c;
}
// The cell a crop names, multiplied by a tint, as the game draws it (the
// picture's own alpha kept).
function tinted(src, crop, colour) {
  if (!crop && !colour) return src;
  const [u0, v0, u1, v1] = crop || [0, 0, 1, 1];
  const sx = u0 * src.width, sy = v0 * src.height, sw = Math.max(1, (u1 - u0) * src.width), sh = Math.max(1, (v1 - v0) * src.height);
  const c = document.createElement("canvas"); c.width = Math.round(sw); c.height = Math.round(sh);
  const g = c.getContext("2d");
  g.drawImage(src, sx, sy, sw, sh, 0, 0, c.width, c.height);
  if (colour) {
    g.globalCompositeOperation = "multiply"; g.fillStyle = css(colour.concat(1)); g.fillRect(0, 0, c.width, c.height);
    g.globalCompositeOperation = "destination-in"; g.drawImage(src, sx, sy, sw, sh, 0, 0, c.width, c.height);
  }
  return c;
}
let bgImage = null;
function withBackground(done) {
  if (!DATA.background) return done();
  bgImage = new Image(); bgImage.onload = done; bgImage.onerror = () => { bgImage = null; done(); }; bgImage.src = DATA.background;
}
function plain(g) {
  // a broadcast-ish stand-in: sky, stands, field; only so colours can be judged
  const sky = g.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, "#7f9bb5"); sky.addColorStop(0.42, "#9fb0bd"); sky.addColorStop(0.43, "#3d4a55"); sky.addColorStop(0.6, "#56616b"); sky.addColorStop(0.61, "#3f6b3a"); sky.addColorStop(1, "#2f5a2c");
  g.fillStyle = sky; g.fillRect(0, 0, W, H);
}
function drawOverlay(it) {
  const sc = it.sc; const g = document.getElementById("c" + it.index).getContext("2d");
  if (bgImage) g.drawImage(bgImage, 0, 0, W, H); else plain(g);
  for (const b of sc.boxes || []) { g.fillStyle = css(b.colour); g.fillRect(b.x, b.y, b.w, b.h); }
  for (const t of sc.texts || []) {
    const h = TEXT_H[t.size] || TEXT_H.small;
    g.save();
    g.font = (h > TEXT_H.medium ? "700 " : "400 ") + Math.round(h * FONT) + "px 'Segoe UI', 'Noto Sans', system-ui, sans-serif";
    g.fillStyle = css(t.colour); g.textBaseline = "middle";
    g.textAlign = t.align === "right" ? "right" : t.align === "centre" ? "center" : "left";
    const x = t.align === "right" ? t.x + t.width : t.align === "centre" ? t.x + t.width / 2 : t.x;
    g.fillText(t.text, x, t.y + h / 2); g.restore();
  }
  for (const m of sc.images || []) {
    g.save(); g.globalAlpha = Math.max(0, Math.min(1, +m.alpha || 0));
    if (m.rgba) g.drawImage(tinted(pictureCanvas(m), m.crop, m.colour), m.x, m.y, m.w, m.h);
    else {
      g.strokeStyle = "rgba(255,255,255,0.85)"; g.setLineDash([8, 6]); g.lineWidth = 2; g.strokeRect(m.x + 1, m.y + 1, m.w - 2, m.h - 2);
      g.setLineDash([]); g.fillStyle = "rgba(255,255,255,0.9)"; g.font = "14px system-ui, sans-serif"; g.textBaseline = "top";
      if (m.colour) { g.fillStyle = css(m.colour.concat(0.35)); g.fillRect(m.x, m.y, m.w, m.h); g.fillStyle = "rgba(255,255,255,0.9)"; }
      g.fillText((m.texture ? "game texture: " + m.texture : "picture") + (m.crop ? " [cell " + m.crop.join(", ") + "]" : ""), m.x + 6, m.y + 6, Math.max(10, m.w - 12));
    }
    g.restore();
  }
}
function measureScreen(it, notes) {
  const st = document.getElementById("s" + it.index);
  const bg = st.querySelector(".bg");
  if (bgImage) bg.style.background = "url(" + DATA.background + ") 0 0 / 100% 100% no-repeat";
  else bg.style.background = "linear-gradient(#7f9bb5, #9fb0bd 42%, #3d4a55 43%, #56616b 60%, #3f6b3a 61%, #2f5a2c)";
  const SW = +st.dataset.w || W, SH = +st.dataset.h || H;
  const base = st.getBoundingClientRect(), k = base.width / SW || 1;
  const box = (el) => { const r = el.getBoundingClientRect(); return { x: (r.left - base.left) / k, y: (r.top - base.top) / k, w: r.width / k, h: r.height / k }; };
  const games = [...st.querySelectorAll(".ec-game.ec-sized")].map((el) => ({ name: el.dataset.name, b: box(el) }));
  const mine = [...st.querySelectorAll(".ec-yours")].filter((el) => !el.parentElement.closest(".ec-yours"));
  for (const el of mine) {
    const b = box(el), name = el.dataset.name;
    if (b.w === 0 && b.h === 0) { notes.push(name + " has no size here (empty text, or hidden)"); continue; }
    if (b.x < -0.5 || b.y < -0.5 || b.x + b.w > SW + 0.5 || b.y + b.h > SH + 0.5) notes.push(name + " is partly off the " + SW + "x" + SH + " screen (" + Math.round(b.x) + "," + Math.round(b.y) + ", " + Math.round(b.w) + "x" + Math.round(b.h) + ")");
    // with no scene values every control counts as shown: overlaps mean nothing then
    if (st.dataset.novalues === "1") continue;
    for (const gm of games) {
      const ix = Math.min(b.x + b.w, gm.b.x + gm.b.w) - Math.max(b.x, gm.b.x), iy = Math.min(b.y + b.h, gm.b.y + gm.b.h) - Math.max(b.y, gm.b.y);
      if (ix > 2 && iy > 2) notes.push(name + " overlaps the game's " + gm.name + " (" + Math.round(iy) + " units deep)");
    }
  }
}
function fit() {
  for (const f of document.querySelectorAll(".fit")) {
    const st = f.querySelector(".stage"); if (!st) continue;
    const sw = +st.dataset.w || W, sh = +st.dataset.h || H;
    const k = f.clientWidth / sw; st.style.transform = "scale(" + k + ")"; f.style.height = (sh * k) + "px";
  }
}
window.preview = { ready: false, findings: [] };
withBackground(() => {
  fit();
  for (const it of DATA.items) {
    if (it.kind === "overlay") { drawOverlay(it); continue; }
    const notes = []; measureScreen(it, notes);
    for (const n of notes) {
      window.preview.findings.push({ scene: it.name, text: n });
      const ul = document.getElementById("n" + it.index);
      if (ul) { const ok = ul.querySelector(".ok"); if (ok) ok.remove(); const li = document.createElement("li"); li.textContent = n; ul.appendChild(li); }
    }
  }
  document.getElementById("ec-findings").textContent = JSON.stringify(window.preview.findings);
  window.preview.ready = true; document.title += " (ready)";
});
window.addEventListener("resize", fit);
`;

// The notes the page measured in the browser (where a screen's own
// elements landed): the page run headless, its DOM read back. null when the
// browser gave nothing back.
function measured(browser, htmlFile) {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'ec-feature-dom-'));
  try {
    const url = 'file:///' + path.resolve(htmlFile).replace(/\\/g, '/').replace(/^\/+/, '');
    const r = spawnSync(browser, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--disable-extensions',
      '--force-device-scale-factor=1', `--user-data-dir=${profile}`, '--window-size=1920,1080', '--virtual-time-budget=3000', '--dump-dom', url],
    { encoding: 'utf8', timeout: 60000, cwd: profile, maxBuffer: 64 * 1024 * 1024 });
    const m = /<pre id="ec-findings">([\s\S]*?)<\/pre>/.exec(r.stdout || '');
    if (!m) return null;
    const text = m[1].replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
    const list = JSON.parse(text || '[]');
    return Array.isArray(list) ? list.filter((x) => x && typeof x.scene === 'string' && typeof x.text === 'string').map((x) => ({ scene: x.scene, text: x.text })) : null;
  } catch { return null; } finally {
    try { fs.rmSync(profile, { recursive: true, force: true }); } catch { /* the browser may still hold a file */ }
  }
}

// A browser to take the PNG with: Edge or Chrome at their usual places
// (never a bare name: Windows would run one from the current folder), or
// EC_BROWSER (absolute). null if none.
function findBrowser(env = process.env) {
  const isFile = (p) => { try { return fs.statSync(p).isFile(); } catch { return false; } };
  if (env.EC_BROWSER) return path.isAbsolute(env.EC_BROWSER) && isFile(env.EC_BROWSER) ? env.EC_BROWSER : null;
  const win = [env['ProgramFiles(x86)'], env.ProgramFiles, env.LOCALAPPDATA].filter(Boolean);
  const list = process.platform === 'win32'
    ? win.flatMap((d) => [path.join(d, 'Microsoft', 'Edge', 'Application', 'msedge.exe'), path.join(d, 'Google', 'Chrome', 'Application', 'chrome.exe')])
    : process.platform === 'darwin'
      ? ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge', '/Applications/Chromium.app/Contents/MacOS/Chromium']
      : ['/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/microsoft-edge', '/snap/bin/chromium'];
  return list.find(isFile) || null;
}

// The page as a PNG at 1920x1080, by the browser in headless mode, with a
// fresh profile (never the player's own) and no network.
function screenshot(browser, htmlFile, pngFile, size = { w: W, h: H }) {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'ec-feature-shot-'));
  try {
    const url = 'file:///' + path.resolve(htmlFile).replace(/\\/g, '/').replace(/^\/+/, '');
    const r = spawnSync(browser, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run', '--no-default-browser-check',
      '--disable-extensions', '--force-device-scale-factor=1', `--user-data-dir=${profile}`, `--window-size=${size.w},${size.h}`,
      '--virtual-time-budget=3000', `--screenshot=${path.resolve(pngFile)}`, url], { encoding: 'utf8', timeout: 60000, cwd: profile });
    const ok = fs.existsSync(pngFile) && fs.statSync(pngFile).size > 0;
    return ok ? { ok: true } : { ok: false, error: (r.error && r.error.message) || (r.stderr || '').split(/\r?\n/).filter(Boolean).slice(-3).join(' ') || `exit ${r.status}` };
  } finally {
    try { fs.rmSync(profile, { recursive: true, force: true }); } catch { /* the browser may still hold a file */ }
  }
}

module.exports = { W, H, CAPS, withTextures, TEXT_H, findings, screenFindings, items, page, findBrowser, screenshot, measured, scriptJson };
