'use strict';

// ec-feature preview for ui.json: a game screen with the feature's edits,
// as HTML the browser lays out at 1920x1080.
//
// What is the game's own and what is approximated:
// - The edited file is read from the player's pulled game/xaml and the edits
//   applied as Extra Cover applies them; the elements an edit added are the
//   feature's ("yours"), drawn as written: Grid (rows, columns, spans),
//   Border, StackPanel, Canvas, TextBlock, Rectangle, margins, alignment,
//   sizes, visibility and opacity.
// - Styles, brushes, colours and fonts come from the game's own resource
//   dictionaries (resources/*.xaml, the file's own resources), with BasedOn
//   chains, the implicit TextBlock style and DataTriggers on scene values.
// - The game's own controls (local:paSomething) are outlined in the slot
//   their grid gives them (at their design size when they are aligned), not
//   drawn: their templates and animations are the game's code. A control
//   file the feature edits is drawn inside its host screen.
// - Fonts are the nearest system font (the game's font files are not in
//   game/xaml). Animations, converters other than visibility and upper case,
//   and templates are not run.

const fs = require('fs');
const path = require('path');
const X = require('./xaml.js');

const SCREEN_W = 1920, SCREEN_H = 1080;
const RESOURCE_FILES = ['resources/colours_bigant.xaml', 'resources/fonts.xaml', 'resources/styles/textstyles_bigant.xaml', 'resources/hudcommonstyles.xaml'];
// The game's fonts, by family name, to the nearest system fonts.
const FONT_STACK = {
  technor: "'Technor', 'Bahnschrift', 'Segoe UI', 'Arial Narrow', sans-serif",
  roboto: "'Roboto', 'Segoe UI', 'Helvetica Neue', Arial, sans-serif",
  'nunito sans': "'Nunito Sans', 'Segoe UI', Arial, sans-serif",
  'noto sans cjk jp': "'Noto Sans CJK JP', 'Segoe UI', sans-serif",
};
const scriptLike = (name) => /chorus|script/i.test(name);

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const cssNum = (v) => (Number.isFinite(v) ? `${Math.round(v * 100) / 100}px` : null);
const lf = (s) => String(s).replace(/^﻿/, '').replace(/\r\n?/g, '\n');

// ------------------------------------------------------------ edits

// The edited text, LF line endings, and the ranges of it the edits wrote.
function applyTracked(stock, edits, file) {
  let text = lf(stock);
  let ranges = [];
  for (const e of edits.filter((x) => x.file === file)) {
    const find = lf(e.find), add = lf(e.text);
    const at = text.indexOf(find);
    if (at < 0 || text.indexOf(find, at + 1) >= 0) throw new Error(`${file}: an edit's "find" is not in the file exactly once`);
    const cut = e.action === 'replace' ? find.length : 0;
    const where = e.action === 'after' ? at + find.length : at;
    text = text.slice(0, where) + add + text.slice(where + cut);
    const delta = add.length - cut;
    ranges = ranges.map(([a, b]) => (a >= where + cut ? [a + delta, b + delta] : [a, b]));
    ranges.push([where, where + add.length]);
  }
  return { text, ranges };
}

// ------------------------------------------------------------ resources

function readResources(root, extraTrees = []) {
  const res = new Map();
  const add = (el) => {
    for (const c of el.children) {
      const tag = X.local(c.tag);
      if (tag === 'ResourceDictionary') { add(c); continue; }
      if (/\.MergedDictionaries$/.test(tag)) continue;
      const key = c.attrs['x:Key'] || (tag === 'Style' && c.attrs.TargetType ? `type:${X.local(c.attrs.TargetType.replace(/^\{x:Type\s+|\}$/g, ''))}` : null);
      if (key) res.set(key, c);
    }
  };
  for (const rel of RESOURCE_FILES) {
    const file = path.join(root, ...rel.split('/'));
    try { add(X.parse(fs.readFileSync(file, 'utf8'))); } catch { /* a file the pull did not bring: fewer styles, still a picture */ }
  }
  for (const t of extraTrees) add(t);
  return res;
}

// The resources an element declares for itself (<Grid.Resources>, ...).
function ownResources(el) {
  const out = [];
  for (const c of el.children) if (/\.Resources$/.test(c.tag)) out.push(c);
  return out;
}

const STATIC = /^\{\s*(?:StaticResource|DynamicResource)\s+([^}\s]+)\s*\}$/;
const BINDING = /^\{\s*Binding\b\s*([^,}]*)?(.*)\}$/;

function color(v, res, depth = 0) {
  if (v == null || depth > 8) return null;
  const s = String(v).trim();
  const m = STATIC.exec(s);
  if (m) {
    const r = res.get(m[1]);
    if (!r) return null;
    const tag = X.local(r.tag);
    if (tag === 'Color') return color(r.text.trim(), res, depth + 1);
    if (tag === 'SolidColorBrush') { const c = color(r.attrs.Color, res, depth + 1); return c && r.attrs.Opacity ? withAlpha(c, Number(r.attrs.Opacity)) : c; }
    if (tag === 'LinearGradientBrush') return gradient(r, res);
    return null;
  }
  const hex = /^#([0-9A-Fa-f]{3,8})$/.exec(s);
  if (hex) {
    const h = hex[1];
    if (h.length === 8) return `rgba(${parseInt(h.slice(2, 4), 16)},${parseInt(h.slice(4, 6), 16)},${parseInt(h.slice(6, 8), 16)},${(parseInt(h.slice(0, 2), 16) / 255).toFixed(3)})`;
    if (h.length === 6) return `#${h}`;
    if (h.length === 4) return `rgba(${parseInt(h[1] + h[1], 16)},${parseInt(h[2] + h[2], 16)},${parseInt(h[3] + h[3], 16)},${(parseInt(h[0] + h[0], 16) / 255).toFixed(3)})`;
    return `#${h}`;
  }
  if (/^[A-Za-z]{3,20}$/.test(s)) return s.toLowerCase();
  return null;
}
function withAlpha(c, a) {
  if (!Number.isFinite(a)) return c;
  const m = /^#([0-9a-f]{6})$/i.exec(c);
  if (m) return `rgba(${parseInt(m[1].slice(0, 2), 16)},${parseInt(m[1].slice(2, 4), 16)},${parseInt(m[1].slice(4, 6), 16)},${a})`;
  return c;
}
function gradient(el, res) {
  const stops = [];
  const walkStops = (e) => { for (const c of e.children) { if (X.local(c.tag) === 'GradientStop') stops.push({ o: Number(c.attrs.Offset) || 0, c: color(c.attrs.Color, res) || 'transparent' }); else walkStops(c); } };
  walkStops(el);
  if (!stops.length) return null;
  const pt = (v, d) => { const p = String(v || d).split(/[\s,]+/).map(Number); return [Number.isFinite(p[0]) ? p[0] : 0, Number.isFinite(p[1]) ? p[1] : 0]; };
  const [x1, y1] = pt(el.attrs.StartPoint, '0,0'), [x2, y2] = pt(el.attrs.EndPoint, '1,1');
  const deg = Math.round((Math.atan2(x2 - x1, -(y2 - y1)) * 180) / Math.PI);
  return `linear-gradient(${deg}deg, ${stops.map((s) => `${s.c} ${Math.round(s.o * 100)}%`).join(', ')})`;
}
// A brush given as a property element: <Border.Background><SolidColorBrush .../></Border.Background>
function propertyBrush(el, prop, res) {
  const pe = el.children.find((c) => c.tag === `${el.tag}.${prop}`);
  if (!pe) return null;
  const b = pe.children[0];
  if (!b) return null;
  const tag = X.local(b.tag);
  if (tag === 'SolidColorBrush') { const c = color(b.attrs.Color, res); return c && b.attrs.Opacity ? withAlpha(c, Number(b.attrs.Opacity)) : c; }
  if (tag === 'LinearGradientBrush') return gradient(b, res);
  return null;
}

function fontStack(v, res) {
  let s = v;
  const m = STATIC.exec(String(v || '').trim());
  if (m) { const r = res.get(m[1]); s = r ? r.text : ''; }
  const first = /#([^,]+)/.exec(String(s || '')) || /^([^,]+)/.exec(String(s || ''));
  const name = first ? first[1].trim() : '';
  if (!name) return null;
  if (scriptLike(name)) return { css: "'TeX Gyre Chorus', 'Segoe Script', cursive", name };
  // a family name from XAML goes into CSS: letters, digits, spaces, _ and - only
  const safe = name.replace(/[^A-Za-z0-9 _-]/g, '').slice(0, 64);
  return { css: FONT_STACK[safe.toLowerCase()] || (safe ? `'${safe}', 'Segoe UI', sans-serif` : "'Segoe UI', sans-serif"), name: safe };
}

// ------------------------------------------------------------ styles and data

// A style's setters (its BasedOn chain first) and its DataTriggers.
function styleOf(styleEl, res, depth = 0) {
  const out = { setters: {}, triggers: [] };
  if (!styleEl || depth > 8) return out;
  const based = STATIC.exec(String(styleEl.attrs.BasedOn || '').trim());
  if (based) { const b = styleOf(res.get(based[1]), res, depth + 1); Object.assign(out.setters, b.setters); out.triggers.push(...b.triggers); }
  for (const c of styleEl.children) {
    if (X.local(c.tag) === 'Setter' && c.attrs.Property) out.setters[c.attrs.Property] = c.attrs.Value;
    if (/\.Triggers$/.test(c.tag)) {
      for (const t of c.children) {
        if (X.local(t.tag) !== 'DataTrigger') continue;
        const setters = {};
        for (const s of t.children) if (X.local(s.tag) === 'Setter' && s.attrs.Property) setters[s.attrs.Property] = s.attrs.Value;
        out.triggers.push({ binding: t.attrs.Binding, value: t.attrs.Value, setters });
      }
    }
  }
  return out;
}

function binding(v) {
  const m = BINDING.exec(String(v || '').trim());
  if (!m) return null;
  let p = (m[1] || '').trim();
  const rest = m[2] || '';
  const pathArg = /\bPath\s*=\s*([^,}]+)/.exec(rest);
  if (pathArg) p = pathArg[1].trim();
  else if (/=/.test(p)) p = '';
  const conv = /Converter\s*=\s*\{\s*StaticResource\s+([^}\s]+)\s*\}/.exec(rest);
  return { path: p === '' ? '.' : p, converter: conv ? conv[1] : null };
}
function lookup(data, p) {
  if (p === '.' || p === '') return data;
  let v = data;
  for (const k of p.split('.')) { if (v == null || typeof v !== 'object') return undefined; v = v[k]; }
  return v;
}

// ------------------------------------------------------------ rendering

const CONTAINERS = new Set(['Grid', 'Border', 'StackPanel', 'Canvas', 'Viewbox', 'paResolutionScaledViewbox', 'ContentControl', 'UserControl', 'UniformGrid', 'DockPanel', 'WrapPanel']);
const SKIP = new Set(['Storyboard', 'ResourceDictionary', 'Interaction.Triggers', 'Interaction.Behaviors']);

function thickness(v) {
  const p = String(v || '').split(/[\s,]+/).filter(Boolean).map(Number);
  if (!p.length || p.some((n) => !Number.isFinite(n))) return null;
  const [l, t, r, b] = p.length === 1 ? [p[0], p[0], p[0], p[0]] : p.length === 2 ? [p[0], p[1], p[0], p[1]] : [p[0], p[1], p[2], p[3]];
  return `${t}px ${r}px ${b}px ${l}px`;
}
function track(v) {
  const s = String(v || '*').trim();
  if (s === 'Auto') return 'auto';
  const star = /^([\d.]*)\*$/.exec(s);
  if (star) return `minmax(0, ${star[1] === '' ? 1 : Number(star[1])}fr)`;
  const n = Number(s);
  return Number.isFinite(n) ? `${n}px` : 'minmax(0, 1fr)';
}

// width x height: the player's screen in pixels. The game lays its HUD
// screens out in screen pixels (measured at 2560x1440, 2026-12-14: an edit's
// margin of 185 is 185 pixels), and only what sits in a
// paResolutionScaledViewbox grows with the screen (by height / 1080).
function renderScreen({ xamlRoot, file, edits = [], data = null, ctrlFile = null, editedFiles = new Map(), hostFile = null, width = SCREEN_W, height = SCREEN_H }) {
  const scale = height / 1080;
  const notes = [];
  const yoursIds = [];
  let ids = 0;
  const noData = data == null;
  const filesSeen = new Set();

  const loadFile = (rel) => {
    const abs = path.join(xamlRoot, ...rel.split('/'));
    const stock = fs.readFileSync(abs, 'utf8');
    const mine = editedFiles.get(rel);
    const { text, ranges } = mine ? applyTracked(stock, edits, rel) : { text: lf(stock), ranges: [] };
    return { tree: X.parse(text), ranges };
  };

  const top = loadFile(hostFile || file);
  const res = readResources(xamlRoot, ownResources(top.tree));

  function render(el, ctx) {
    const tag = X.local(el.tag);
    if (el.tag.includes('.') || SKIP.has(tag)) return '';
    // the feature's: an element an edit wrote, or whose own tag an edit
    // changed, or a brush or style written inside it (<Grid.Background>...)
    const hits = (lo, hi) => ctx.ranges.some(([a, b]) => a < hi && b > lo);
    const yours = hits(el.start, el.tagEnd) || el.children.some((c) => c.tag.includes('.') && hits(c.start, c.end));
    const res2 = ctx.res;
    for (const r of ownResources(el)) for (const c of r.children) { const k = c.attrs['x:Key']; if (k) res2.set(k, c); }
    // data context
    let data2 = ctx.data;
    if (el.attrs.DataContext) { const b = binding(el.attrs.DataContext); if (b) data2 = ctx.noData ? undefined : lookup(ctx.data, b.path); }
    // style: explicit, inline, or implicit by type
    let st = null;
    const explicit = STATIC.exec(String(el.attrs.Style || '').trim());
    if (explicit) st = res2.get(explicit[1]);
    const inline = el.children.find((c) => c.tag === `${el.tag}.Style`);
    if (inline && inline.children[0]) st = inline.children[0];
    if (!st) st = res2.get(`type:${tag}`);
    const style = styleOf(st, res2);
    const props = { ...style.setters };
    for (const t of style.triggers) {
      const b = binding(t.binding);
      if (!b) continue;
      const v = ctx.noData ? (t.value === 'True' ? true : undefined) : lookup(data2, b.path);
      if (v !== undefined && String(v).toLowerCase() === String(t.value).toLowerCase()) Object.assign(props, t.setters);
    }
    for (const [k, v] of Object.entries(el.attrs)) if (!k.includes(':') || k.startsWith('Grid.') || k.startsWith('Canvas.')) props[k] = v;
    // values of bindings
    const val = (v) => {
      const b = binding(v);
      if (!b) return v;
      if (ctx.noData) return undefined;
      const x = lookup(data2, b.path);
      if (b.converter && /Uppercase/i.test(b.converter) && typeof x === 'string') return x.toUpperCase();
      if (b.converter && /BooleanToVisibility/i.test(b.converter)) return x ? 'Visible' : 'Collapsed';
      return x;
    };
    const visRaw = props.Visibility;
    const vis = val(visRaw);
    if ((vis === 'Collapsed' || vis === 'Hidden') && !(ctx.noData && binding(visRaw))) return '';
    const css = [];
    // placement in the parent
    const parent = ctx.parentKind;
    if (parent === 'grid') {
      const r = Number(props['Grid.Row']) || 0, c = Number(props['Grid.Column']) || 0;
      const rs = Number(props['Grid.RowSpan']) || 1, cs = Number(props['Grid.ColumnSpan']) || 1;
      css.push(`grid-row:${r + 1}/span ${rs}`, `grid-column:${c + 1}/span ${cs}`);
    }
    if (parent === 'canvas') css.push('position:absolute', `left:${Number(props['Canvas.Left']) || 0}px`, `top:${Number(props['Canvas.Top']) || 0}px`);
    const h = props.HorizontalAlignment || 'Stretch', v = props.VerticalAlignment || 'Stretch';
    const jmap = { Left: 'start', Center: 'center', Right: 'end', Stretch: 'stretch' };
    if (parent === 'grid') css.push(`justify-self:${jmap[h] || 'stretch'}`, `align-self:${{ Top: 'start', Center: 'center', Bottom: 'end', Stretch: 'stretch' }[v] || 'stretch'}`);
    if (parent === 'stack-v') css.push(`align-self:${jmap[h] || 'stretch'}`);
    if (parent === 'stack-h') css.push(`align-self:${{ Top: 'start', Center: 'center', Bottom: 'end', Stretch: 'stretch' }[v] || 'stretch'}`);
    const m = thickness(props.Margin); if (m) css.push(`margin:${m}`);
    const w = Number(val(props.Width)), hh = Number(val(props.Height));
    if (Number.isFinite(w)) css.push(`width:${w}px`);
    if (Number.isFinite(hh)) css.push(`height:${hh}px`);
    if (props.MinWidth) css.push(`min-width:${Number(props.MinWidth) || 0}px`);
    if (props.MinHeight) css.push(`min-height:${Number(props.MinHeight) || 0}px`);
    const op = Number(val(props.Opacity)); if (Number.isFinite(op)) css.push(`opacity:${op}`);
    const id = `e${++ids}`;
    const cls = [yours ? 'ec-yours' : 'ec-el'];
    if (yours) yoursIds.push({ id, name: el.attrs['x:Name'] || tag });
    const label = el.attrs['x:Name'] || tag;

    // a control of the game's: drawn from its file when the feature edits it, else outlined
    if (X.prefix(el.tag) && !CONTAINERS.has(tag) && tag !== 'TextBlock') {
      const ns = ctx.prefixes[X.prefix(el.tag)];
      const rel = ns && ctrlFile ? ctrlFile(ns, tag) : null;
      if (rel && editedFiles.has(rel) && !filesSeen.has(rel) && ctx.depth < 4) {
        filesSeen.add(rel);
        const sub = loadFile(rel);
        if (hiddenByItself(sub.tree, data2)) return '';
        const subRes = new Map(res2);
        for (const r of ownResources(sub.tree)) for (const c of r.children) { const k = c.attrs['x:Key']; if (k) subRes.set(k, c); }
        const growsSub = sub.tree.children.some((c) => X.local(c.tag) === 'paResolutionScaledViewbox') ? scale : 1;
        const dw = Number(sub.tree.attrs['d:DesignWidth']) * growsSub, dh = Number(sub.tree.attrs['d:DesignHeight']) * growsSub;
        if (!Number.isFinite(w) && h !== 'Stretch' && Number.isFinite(dw)) css.push(`width:${dw}px`);
        if (!Number.isFinite(hh) && v !== 'Stretch' && Number.isFinite(dh)) css.push(`height:${dh}px`);
        const inner = sub.tree.children.map((c) => render(c, { ...ctx, res: subRes, ranges: sub.ranges, data: data2, parentKind: 'grid', prefixes: prefixesOf(sub.tree, ctx.prefixes), depth: ctx.depth + 1 })).join('');
        return `<div id="${id}" class="ec-ctl" data-name="${esc(label)}" style="${esc(css.join(';'))};display:grid;grid-template:minmax(0,1fr)/minmax(0,1fr);position:relative">${inner}</div>`;
      }
      let sized = false;
      if (rel) {
        try {
          const head = X.parse(fs.readFileSync(path.join(xamlRoot, ...rel.split('/')), 'utf8'));
          if (hiddenByItself(head, data2)) return '';
          const grows = head.children.some((c) => X.local(c.tag) === 'paResolutionScaledViewbox') ? scale : 1;
          const dw = Number(head.attrs['d:DesignWidth']) * grows, dh = Number(head.attrs['d:DesignHeight']) * grows;
          if (!Number.isFinite(w) && h !== 'Stretch' && Number.isFinite(dw)) { css.push(`width:${dw}px`); sized = true; }
          if (!Number.isFinite(hh) && v !== 'Stretch' && Number.isFinite(dh)) { css.push(`height:${dh}px`); sized = true; }
        } catch { /* not pulled: an outline of its slot */ }
      }
      if (!Number.isFinite(w) && h !== 'Stretch' && !sized) css.push('min-width:120px');
      if (!Number.isFinite(hh) && v !== 'Stretch' && !sized) css.push('min-height:40px');
      return `<div id="${id}" class="ec-game${sized ? ' ec-sized' : ''}" data-name="${esc(label)}" style="${esc(css.join(';'))}"><span>${esc(label)}</span></div>`;
    }

    // text
    if (tag === 'TextBlock') {
      let text = val(props.Text);
      if (text === undefined) text = ctx.noData && binding(props.Text) ? `{${binding(props.Text).path}}` : '';
      if (props.Text === undefined && el.text) text = el.text.trim();
      const runs = el.children.filter((c) => X.local(c.tag) === 'Run').map((c) => { const x = val(c.attrs.Text); return x === undefined ? (ctx.noData ? `{${(binding(c.attrs.Text) || {}).path}}` : '') : x; });
      if (runs.length) text = runs.join('');
      const font = fontStack(props.FontFamily, res2);
      if (!font) cls.push('ec-nofont');
      const fg = color(props.Foreground, res2) || propertyBrush(el, 'Foreground', res2) || '#000';
      const size = Number(props.FontSize) || 12;
      const weight = { Thin: 100, Light: 300, Normal: 400, Regular: 400, Medium: 500, SemiBold: 600, DemiBold: 600, Bold: 700, ExtraBold: 800, Black: 900 }[props.FontWeight] || 400;
      css.push(`font-family:${font ? font.css : 'serif'}`, `font-size:${size}px`, `font-weight:${weight}`, `color:${fg}`, 'line-height:1.2');
      if (props.FontStyle === 'Italic') css.push('font-style:italic');
      css.push(props.TextWrapping === 'Wrap' ? 'white-space:normal' : 'white-space:pre');
      const align = { Left: 'left', Right: 'right', Center: 'center', Justify: 'justify' }[props.TextAlignment];
      if (align) css.push(`text-align:${align}`);
      if (!font) notes.push(`${label}: no font from the game's styles (a Style of its own with no BasedOn and no FontFamily): the game draws no text`);
      const shown = font ? esc(text == null ? '' : String(text)) : '';
      return `<div id="${id}" class="${cls.join(' ')}" data-name="${esc(label)}" data-font="${font ? esc(font.name) : ''}" style="${esc(css.join(';'))}">${shown}</div>`;
    }
    if (tag === 'Rectangle' || tag === 'Ellipse') {
      const fill = color(val(props.Fill), res2) || propertyBrush(el, 'Fill', res2);
      if (fill) css.push(`background:${fill}`);
      if (tag === 'Ellipse') css.push('border-radius:50%');
      const rx = Number(props.RadiusX); if (Number.isFinite(rx)) css.push(`border-radius:${rx}px`);
      return `<div id="${id}" class="${cls.join(' ')}" data-name="${esc(label)}" style="${esc(css.join(';'))}"></div>`;
    }
    if (tag === 'Image' || tag === 'Path') {
      return `<div id="${id}" class="${cls.join(' ')} ec-pic" data-name="${esc(label)}" style="${esc(css.join(';'))}"><span>${esc(tag)}</span></div>`;
    }
    // containers (anything else: its children, one cell)
    const kids = el.children.filter((c) => !c.tag.includes('.'));
    let kind = 'grid';
    if (tag === 'Grid') {
      const rowsEl = el.children.find((c) => c.tag === 'Grid.RowDefinitions'), colsEl = el.children.find((c) => c.tag === 'Grid.ColumnDefinitions');
      // the game shares all the space among star rows; CSS leaves some unused
      // when the factors add up to less than 1, so they are scaled up first
      const tracks = (els, attr) => { const st = els.map((c) => { const m = /^([\d.]*)\*$/.exec(String(c.attrs[attr] || '*').trim()); return m ? (m[1] === '' ? 1 : Number(m[1])) : null; }); const sum = st.reduce((a, x) => a + (x || 0), 0); const k = sum > 0 && sum < 1 ? 1 / sum : 1; return els.map((c, i) => (st[i] != null ? `minmax(0, ${Math.round(st[i] * k * 10000) / 10000}fr)` : track(c.attrs[attr]))); };
      const rows = rowsEl ? tracks(rowsEl.children, 'Height') : ['minmax(0,1fr)'];
      const cols = colsEl ? tracks(colsEl.children, 'Width') : ['minmax(0,1fr)'];
      css.push('display:grid', `grid-template-rows:${rows.join(' ')}`, `grid-template-columns:${cols.join(' ')}`);
    } else if (tag === 'StackPanel') {
      const horiz = props.Orientation === 'Horizontal';
      kind = horiz ? 'stack-h' : 'stack-v';
      css.push('display:flex', `flex-direction:${horiz ? 'row' : 'column'}`);
    } else if (tag === 'Canvas') {
      kind = 'canvas';
      css.push('position:relative');
    } else if (tag === 'paResolutionScaledViewbox') {
      // its content at its own size, grown by the screen's height / 1080
      const child = kids[0];
      const cw = child ? Number(child.attrs.Width) : NaN, ch = child ? Number(child.attrs.Height) : NaN;
      if (Number.isFinite(cw) && Number.isFinite(ch)) {
        css.push(`width:${cw * scale}px`, `height:${ch * scale}px`, 'position:relative');
        const inner = kids.map((c) => render(c, { ...ctx, res: res2, data: data2, parentKind: 'grid', depth: ctx.depth })).join('');
        return `<div id="${id}" class="${cls.join(' ')}" data-name="${esc(label)}" style="${esc(css.join(';'))}"><div style="position:absolute;left:0;top:0;width:${cw}px;height:${ch}px;display:grid;grid-template:minmax(0,1fr)/minmax(0,1fr);transform:scale(${scale});transform-origin:0 0">${inner}</div></div>`;
      }
      css.push('display:grid', 'grid-template:minmax(0,1fr)/minmax(0,1fr)');
    } else css.push('display:grid', 'grid-template:minmax(0,1fr)/minmax(0,1fr)');
    if (tag === 'Border') {
      const bg = color(val(props.Background), res2) || propertyBrush(el, 'Background', res2);
      if (bg) css.push(`background:${bg}`);
      const bb = color(props.BorderBrush, res2) || propertyBrush(el, 'BorderBrush', res2);
      const bt = thickness(props.BorderThickness);
      if (bb && bt) css.push(`border-style:solid`, `border-color:${bb}`, `border-width:${bt}`);
      const cr = String(props.CornerRadius || '').split(/[\s,]+/).filter(Boolean).map(Number);
      if (cr.length && cr.every(Number.isFinite)) css.push(`border-radius:${cr.length === 1 ? `${cr[0]}px` : cr.map((x) => `${x}px`).join(' ')}`);
      const pd = thickness(props.Padding); if (pd) css.push(`padding:${pd}`);
    } else if (props.Background) {
      const bg = color(val(props.Background), res2); if (bg) css.push(`background:${bg}`);
    }
    if (yours) css.push('position:relative');
    const inner = kids.map((c) => render(c, { ...ctx, res: res2, data: data2, parentKind: kind, depth: ctx.depth })).join('');
    return `<div id="${id}" class="${cls.join(' ')}" data-name="${esc(label)}" style="${esc(css.join(';'))}">${inner}</div>`;
  }

  // A control shows itself only while the binding on its own root says so
  // (Visibility="{Binding IsVisible, Converter=...}"): read with its data.
  // Without scene values every control counts as shown.
  function hiddenByItself(tree, d) {
    if (noData) return false;
    const b = binding(tree.attrs.Visibility);
    if (b) { const x = lookup(d, b.path); return !(x === true || x === 'Visible'); }
    // or it plays itself in and out on IsVisible (b:Interaction.Triggers)
    for (const { el } of X.walk(tree)) {
      if (!/Interaction\.Triggers$/.test(el.tag)) continue;
      for (const t of el.children) {
        const tb = X.local(t.tag) === 'DataTrigger' ? binding(t.attrs.Binding) : null;
        if (tb && tb.path === 'IsVisible') return lookup(d, 'IsVisible') !== true;
      }
    }
    return false;
  }

  function prefixesOf(tree, base = {}) {
    const p = { ...base };
    for (const [k, v] of Object.entries(tree.attrs)) { const x = /^xmlns:([A-Za-z_][\w-]*)$/.exec(k); if (x) { const c = /^clr-namespace:([A-Za-z0-9_.]+)/.exec(v); if (c) p[x[1]] = c[1]; } }
    return p;
  }

  if (!hostFile || hostFile === file) filesSeen.add(file); else filesSeen.add(hostFile);
  const body = top.tree.children.map((c) => render(c, { res, ranges: top.ranges, data, noData, parentKind: 'grid', prefixes: prefixesOf(top.tree), depth: 0 })).join('');
  const html = `<div class="ec-screen" style="display:grid;grid-template:minmax(0,1fr)/minmax(0,1fr);width:${width}px;height:${height}px">${body}</div>`;
  if (!yoursIds.length) notes.push('nothing your edits add or change is drawn here (hidden by this scene\'s values, or inside a control template)');
  return { html, notes, yours: yoursIds, width, height, noData };
}

// The screen a control file is shown on: the first file under views/ whose
// XAML uses a tag that resolves to it. null if none (drawn on its own).
function hostOf(index, rel, readText) {
  const want = rel.toLowerCase();
  for (const f of index.files.keys()) {
    if (!f.startsWith('views/') || f === want) continue;
    let text;
    try { text = readText(f); } catch { continue; }
    const base = path.basename(want, '.xaml');
    if (!new RegExp(`<[A-Za-z_][\\w-]*:${base}\\b`, 'i').test(text)) continue;
    const prefixes = {};
    for (const m of text.matchAll(/xmlns:([A-Za-z_][\w-]*)="clr-namespace:([A-Za-z0-9_.]+)/g)) prefixes[m[1]] = m[2];
    for (const m of text.matchAll(/<([A-Za-z_][\w-]*):([A-Za-z_][\w]*)/g)) {
      if (m[2].toLowerCase() !== base) continue;
      const ns = prefixes[m[1]];
      if (ns && index.ctrlFile(ns, m[2]) === want) return f;
    }
  }
  return null;
}

module.exports = { applyTracked, renderScreen, hostOf, readResources, color, fontStack, binding, lookup, SCREEN_W, SCREEN_H };
