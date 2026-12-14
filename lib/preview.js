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

const W = 1920, H = 1080;
const CAPS = { boxes: 64, texts: 32, images: 16 };
// Text heights the overlay gives each size (host: FONTS small/medium).
const TEXT_H = { small: 28, medium: 38 };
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
    if (!boxes.length && !texts.length && !images.length) at('draws nothing (is the feature in a match? set up the state in test/preview.lua)');
    if (boxes.length >= CAPS.boxes) at(`${CAPS.boxes} boxes: the cap. Boxes after that draw nothing.`);
    if (texts.length >= CAPS.texts) at(`${CAPS.texts} texts: the cap. Texts after that draw nothing.`);
    if (images.length >= CAPS.images) at(`${CAPS.images} images: the cap. Images after that draw nothing.`);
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

// One page: every scene at 1920x1080 (scaled to the window), its findings
// under it. `background`: a data: URI of a screenshot to draw over, or none.
// The page is local and makes no request (CSP: nothing but its own inline
// script and style, data: images).
function page(result, { id = 'feature', background = null, single = null } = {}) {
  const list = findings(result);
  const scenes = (result.scenes || []).map((sc, i) => ({ ...sc, index: i }));
  const shown = single == null ? scenes : scenes.filter((s) => s.index === single);
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:">
<title>${escHtml(id)}: preview</title>
<style>
  body { margin: 0; background: #111; color: #ddd; font: 14px system-ui, sans-serif; }
  ${single != null ? 'body { overflow: hidden; } canvas { display: block; width: 1920px; height: 1080px; }' : `
  section { margin: 16px auto; max-width: 1920px; padding: 0 16px; }
  h2 { font-size: 15px; font-weight: 600; margin: 8px 0; }
  canvas { width: 100%; height: auto; display: block; border: 1px solid #333; }
  ul { margin: 6px 0 0; padding-left: 20px; color: #f0c674; }
  .ok { color: #8fbf7f; }`}
</style></head><body>
${shown.map((sc) => single != null ? `<canvas id="c${sc.index}" width="${W}" height="${H}"></canvas>` : `<section><h2>${escHtml(sc.name)}</h2><canvas id="c${sc.index}" width="${W}" height="${H}"></canvas>${(() => { const mine = list.filter((f) => f.scene === sc.name); return mine.length ? `<ul>${mine.map((f) => `<li>${escHtml(f.text)}</li>`).join('')}</ul>` : '<ul class="ok"><li>no findings</li></ul>'; })()}</section>`).join('\n')}
<script>
"use strict";
const DATA = ${scriptJson({ scenes: shown, background })};
const TEXT_H = ${scriptJson(TEXT_H)}, FONT = ${FONT};
const css = (c, a = 1) => { c = Array.isArray(c) ? c : [1, 1, 1, 1]; const f = (v) => Math.round(Math.max(0, Math.min(1, +v || 0)) * 255); return "rgba(" + f(c[0]) + "," + f(c[1]) + "," + f(c[2]) + "," + Math.max(0, Math.min(1, (+c[3] || 0) * a)) + ")"; };
function pictureCanvas(m) {
  const bin = atob(m.rgba), px = new Uint8ClampedArray(bin.length);
  for (let i = 0; i < bin.length; i++) px[i] = bin.charCodeAt(i);
  const c = document.createElement("canvas"); c.width = m.pw; c.height = m.ph;
  c.getContext("2d").putImageData(new ImageData(px, m.pw, m.ph), 0, 0);
  return c;
}
function backdrop(g, done) {
  if (DATA.background) { const im = new Image(); im.onload = () => { g.drawImage(im, 0, 0, ${W}, ${H}); done(); }; im.onerror = () => { plain(g); done(); }; im.src = DATA.background; }
  else { plain(g); done(); }
}
function plain(g) {
  // a broadcast-ish stand-in: sky, stands, field; only so colours can be judged
  const sky = g.createLinearGradient(0, 0, 0, ${H});
  sky.addColorStop(0, "#7f9bb5"); sky.addColorStop(0.42, "#9fb0bd"); sky.addColorStop(0.43, "#3d4a55"); sky.addColorStop(0.6, "#56616b"); sky.addColorStop(0.61, "#3f6b3a"); sky.addColorStop(1, "#2f5a2c");
  g.fillStyle = sky; g.fillRect(0, 0, ${W}, ${H});
}
function draw(sc) {
  const cv = document.getElementById("c" + sc.index); const g = cv.getContext("2d");
  backdrop(g, () => {
    for (const b of sc.boxes || []) { g.fillStyle = css(b.colour); g.fillRect(b.x, b.y, b.w, b.h); }
    for (const t of sc.texts || []) {
      const h = TEXT_H[t.size] || TEXT_H.small;
      g.save();
      g.font = "400 " + Math.round(h * FONT) + "px 'Segoe UI', 'Noto Sans', system-ui, sans-serif";
      g.fillStyle = css(t.colour); g.textBaseline = "middle";
      g.textAlign = t.align === "right" ? "right" : t.align === "centre" ? "center" : "left";
      const x = t.align === "right" ? t.x + t.width : t.align === "centre" ? t.x + t.width / 2 : t.x;
      g.fillText(t.text, x, t.y + h / 2); g.restore();
    }
    for (const m of sc.images || []) {
      g.save(); g.globalAlpha = Math.max(0, Math.min(1, +m.alpha || 0));
      if (m.rgba) g.drawImage(pictureCanvas(m), m.x, m.y, m.w, m.h);
      else {
        g.strokeStyle = "rgba(255,255,255,0.85)"; g.setLineDash([8, 6]); g.lineWidth = 2; g.strokeRect(m.x + 1, m.y + 1, m.w - 2, m.h - 2);
        g.setLineDash([]); g.fillStyle = "rgba(255,255,255,0.9)"; g.font = "14px system-ui, sans-serif"; g.textBaseline = "top";
        g.fillText(m.texture ? "game texture: " + m.texture : "picture", m.x + 6, m.y + 6, Math.max(10, m.w - 12));
      }
      g.restore();
    }
    sc.done = true;
    if (DATA.scenes.every((s) => s.done)) { window.preview.ready = true; document.title += " (ready)"; }
  });
}
window.preview = { ready: false, findings: ${scriptJson(list)} };
DATA.scenes.forEach(draw);
</script>
</body></html>
`;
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
function screenshot(browser, htmlFile, pngFile) {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'ec-feature-shot-'));
  try {
    const url = 'file:///' + path.resolve(htmlFile).replace(/\\/g, '/').replace(/^\/+/, '');
    const r = spawnSync(browser, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run', '--no-default-browser-check',
      '--disable-extensions', '--force-device-scale-factor=1', `--user-data-dir=${profile}`, '--window-size=1920,1080',
      '--virtual-time-budget=3000', `--screenshot=${path.resolve(pngFile)}`, url], { encoding: 'utf8', timeout: 60000, cwd: profile });
    const ok = fs.existsSync(pngFile) && fs.statSync(pngFile).size > 0;
    return ok ? { ok: true } : { ok: false, error: (r.error && r.error.message) || (r.stderr || '').split(/\r?\n/).filter(Boolean).slice(-3).join(' ') || `exit ${r.status}` };
  } finally {
    try { fs.rmSync(profile, { recursive: true, force: true }); } catch { /* the browser may still hold a file */ }
  }
}

module.exports = { W, H, CAPS, TEXT_H, findings, page, findBrowser, screenshot, scriptJson };
