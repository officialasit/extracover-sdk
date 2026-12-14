'use strict';

// ec-feature screens: which of the game's screens (XAML) shows which view
// model, what each view model offers to bind, and, with the game's XAML
// pulled, which of those a screen binds and which smaller controls it is
// made of. Read from the creator's own game/lua and game/xaml (ec-feature
// game pull); nothing from the game is in the SDK.
//
// The game's Lua makes its view models with
//   ns.Class("Name", Base, ctor).Bindings = { Properties = { Key = ns.String, ... } }
// (a class has its base's properties too) and opens a screen with
//   noesis:loadViewWithVM("Workspace/Views/HUD/PreMatchHUD", vm, layer, priority)
// whose XAML is noesis/workspace/views/hud/prematchhud.xaml, the path ui.json
// uses. All of it is read as text, never run.

const fs = require('fs');
const path = require('path');
const { luaFiles } = require('./find.js');

const MAX_FILE = 8 * 1024 * 1024;
const MAX_XAML = 4 * 1024 * 1024;
const DOTTED = '[A-Za-z_][A-Za-z0-9_]*(?:\\.[A-Za-z_][A-Za-z0-9_]*)*';

class ScreensError extends Error {}

const read = (abs, max) => {
  try {
    const st = fs.lstatSync(abs);
    if (!st.isFile() || st.size > max) return null;
    return fs.readFileSync(abs, 'utf8').replace(/^﻿/, '');
  } catch { return null; }
};
const lineAt = (text, i) => { let n = 1; for (let k = text.indexOf('\n'); k !== -1 && k < i; k = text.indexOf('\n', k + 1)) n++; return n; };

// The text of the table whose "{" is at `open`, without its braces; strings
// and comments skipped while counting. null when it never closes.
function tableAt(text, open) {
  let depth = 0;
  for (let i = open; i < text.length; i++) {
    const c = text[i];
    if (c === '"' || c === "'") {
      for (i++; i < text.length && text[i] !== c; i++) if (text[i] === '\\') i++;
    } else if (c === '-' && text[i + 1] === '-') {
      const long = /^--\[(=*)\[/.exec(text.slice(i, i + 8));
      if (long) { const end = text.indexOf(`]${long[1]}]`, i); i = end === -1 ? text.length : end + long[1].length + 1; }
      else { const nl = text.indexOf('\n', i); i = nl === -1 ? text.length : nl; }
    } else if (c === '{') depth++;
    else if (c === '}' && --depth === 0) return text.slice(open + 1, i);
  }
  return null;
}

// file-level aliases: local var_0_1 = ns_viewmodel.ViewModel
function aliases(text) {
  const out = new Map();
  for (const m of text.matchAll(new RegExp(`^local (var_0_\\d+) = (${DOTTED})[ \\t]*$`, 'gm'))) out.set(m[1], m[2]);
  return out;
}
const resolve = (al, name) => {
  let n = name;
  for (let i = 0; i < 4 && al.has(n.split('.')[0]); i++) { const [h, ...t] = n.split('.'); n = [al.get(h), ...t].join('.'); }
  return n;
};
const lastPart = (dotted) => dotted.split('.').pop();

const SCALAR = { String: 'text', Char: 'text', Bool: 'true/false', Single: 'number', Double: 'number', Color: 'colour' };
// A property's type, from its expression: { kind, class? }
function typeOf(expr, al) {
  const e = expr.trim();
  let m = /^ns\.([A-Za-z0-9]+)$/.exec(e);
  if (m) {
    if (SCALAR[m[1]]) return { kind: SCALAR[m[1]] };
    if (/^U?Int(8|16|32|64)$/.test(m[1])) return { kind: 'whole number' };
    return { kind: 'other', raw: e };
  }
  m = new RegExp(`^ns\\.typeOf\\((${DOTTED})\\)$`).exec(e) || new RegExp(`^(${DOTTED})\\.nsType\\(\\)$`).exec(e);
  if (m) {
    const full = resolve(al, m[1]);
    const name = lastPart(full);
    if (name === 'CNoesisTextureSource') return { kind: 'picture' };
    if (name === 'ObservableCollection' || name === 'CNoesisObservableCollectionLua') return { kind: 'list' };
    if (/Command$/.test(name)) return { kind: 'command' };
    if (full.startsWith('native.')) return { kind: 'game object', class: name, native: true };
    return { kind: 'view model', class: name };
  }
  return { kind: 'other', raw: e.slice(0, 60) };
}

// Every view model class in one file.
function classesIn(rel, text) {
  const al = aliases(text);
  const out = [];
  const defs = [...text.matchAll(new RegExp(`ns\\.Class\\("([A-Za-z_][A-Za-z0-9_]*)",\\s*(${DOTTED})?`, 'g'))];
  defs.forEach((m, i) => {
    const name = m[1];
    const stop = i + 1 < defs.length ? defs[i + 1].index : text.length;
    const region = text.slice(m.index, stop);
    const b = new RegExp(`(?:^|\\)|\\b${name})\\.Bindings = \\{`, 'm').exec(region);
    const cls = { name, file: rel, line: lineAt(text, m.index), base: null, nativeBase: false, namespace: null, props: {}, bindable: false };
    if (m[2]) { const full = resolve(al, m[2]); cls.base = lastPart(full); cls.nativeBase = full.startsWith('native.'); }
    if (b) {
      const body = tableAt(region, b.index + b[0].length - 1);
      if (body !== null) {
        cls.bindable = true;
        const ns = /Namespace = "([A-Za-z0-9_.]+)"/.exec(body);
        if (ns) cls.namespace = ns[1];
        const p = /Properties = \{/.exec(body);
        const props = p ? tableAt(body, p.index + p[0].length - 1) : null;
        for (const line of (props || '').split('\n')) {
          const pm = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.+?)\s*,?\s*$/.exec(line);
          if (pm) cls.props[pm[1]] = typeOf(pm[2], al);
        }
      }
    }
    out.push(cls);
  });
  return out;
}

// game path of a screen: "Workspace/Views/HUD/PreMatchHUD" -> views/hud/prematchhud.xaml
function xamlPath(viewPath) {
  const p = String(viewPath).replace(/^Workspace\//i, '');
  if (!/^[A-Za-z0-9_]+(\/[A-Za-z0-9_]+){0,7}$/.test(p)) return null;
  return `${p.toLowerCase()}.xaml`;
}

// Every screen one file opens, with the view model when the file shows it:
// a local made just before (local var = nvm_x.NVMThing(...)) or a field of
// the state set somewhere in the same file (self.viewModel = NVMThing(...)).
function screensIn(rel, text) {
  const al = aliases(text);
  const out = [];
  const lines = text.split('\n');
  for (const m of text.matchAll(/loadViewWithVM\("([^"\n]{1,200})",\s*([^,()\n]+(?:\[[^\]\n]*\])?)/g)) {
    const xaml = xamlPath(m[1]);
    if (!xaml) continue;
    const line = lineAt(text, m.index);
    const arg = m[2].trim();
    let ctor = null;
    let v = /^(var_\d+_\d+)$/.exec(arg);
    if (v) {
      for (let i = line - 1; i >= Math.max(0, line - 200) && !ctor; i--) {
        const d = new RegExp(`^\\s*(?:local )?${v[1]} = (${DOTTED})\\(`).exec(lines[i]);
        if (d) ctor = d[1];
        if (/^function |^local function /.test(lines[i])) break;
      }
    }
    v = /^arg_\d+_0\.([A-Za-z_][A-Za-z0-9_]*)$/.exec(arg);
    if (v) {
      const d = new RegExp(`arg_\\d+_0\\.${v[1]} = (${DOTTED})\\(`).exec(text);
      if (d) ctor = d[1];
    }
    let vm = null;
    if (ctor && /^(arg|var)_\d+_\d+$/.test(ctor.split('.')[0]) && !/^var_0_\d+/.test(ctor)) ctor = null;   // a function's argument or local, not a class
    if (ctor) {
      const full = resolve(al, ctor);
      vm = { class: lastPart(full), native: full.startsWith('native.') };
    }
    out.push({ xaml, view: m[1], file: rel, line, vm });
  }
  return out;
}

// Everything game/lua shows: { classes: Map name -> class, screens: [...] }
function scanLua(root) {
  if (!root || !fs.existsSync(root)) throw new ScreensError('No game/lua here. Run ec-feature game pull first.');
  const classes = new Map();
  const screens = [];
  for (const f of luaFiles(root)) {
    const text = read(f.abs, MAX_FILE);
    if (text === null) continue;
    if (text.includes('ns.Class(')) for (const c of classesIn(f.rel, text)) if (!classes.has(c.name)) classes.set(c.name, c);
    if (text.includes('loadViewWithVM(')) screens.push(...screensIn(f.rel, text));
  }
  screens.sort((a, b) => (a.xaml < b.xaml ? -1 : a.xaml > b.xaml ? 1 : a.file < b.file ? -1 : a.file > b.file ? 1 : a.line - b.line));
  return { classes, screens };
}

// A class's properties with its bases' (nearest wins); `from` names the class
// each came from. Bases outside game/lua (the game's own C++) add nothing.
function allProps(classes, name) {
  const out = {};
  const seen = new Set();
  for (let c = classes.get(name); c && !seen.has(c.name); c = c.nativeBase ? null : classes.get(c.base)) {
    seen.add(c.name);
    for (const [k, t] of Object.entries(c.props)) if (!out[k]) out[k] = { ...t, from: c.name };
  }
  return out;
}

// ── XAML ─────────────────────────────────────────────────────────────────
// Read as tags only (a tolerant tokenizer; the files are the game's own).
function tags(text) {
  const out = [];
  const re = /<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<\?[\s\S]*?\?>|<(\/?)([A-Za-z_][\w.:-]*)((?:\s+[\w.:-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>/g;
  for (const m of text.matchAll(re)) {
    if (!m[2]) continue;
    const attrs = {};
    for (const a of (m[3] || '').matchAll(/([\w.:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) attrs[a[1]] = a[2] !== undefined ? a[2] : a[3];
    out.push({ close: m[1] === '/', name: m[2], attrs, self: m[4] === '/', line: lineAt(text, m.index) });
  }
  return out;
}

// {Binding X.Y}, {Binding Path=X.Y, ...}: the path, or null for a binding
// that does not read the data context (ElementName, RelativeSource, Source).
function bindingPath(value) {
  // inner markup (Converter={StaticResource C}) is a value, not the path
  let v = String(value).trim();
  for (let i = 0; i < 4 && /=\s*\{[^{}]*\}/.test(v); i++) v = v.replace(/=\s*\{[^{}]*\}/g, '=_');
  const m = /^\{\s*Binding\b\s*([^{}]*)\}$/.exec(v);
  if (!m) return null;
  const parts = m[1].split(',').map((s) => s.trim()).filter(Boolean);
  let p = '';
  for (const part of parts) {
    const kv = /^([A-Za-z]+)\s*=\s*(.*)$/.exec(part);
    if (!kv) { p = part; continue; }
    if (/^(ElementName|RelativeSource|Source)$/.test(kv[1])) return null;
    if (kv[1] === 'Path') p = kv[2];
  }
  return /^[A-Za-z_][A-Za-z0-9_]*(\.[A-Za-z_][A-Za-z0-9_]*)*$/.test(p) ? p : (p === '' || p === '.' ? '.' : null);
}

const TEMPLATED = /(^|[.:])(Resources|DataTemplate|HierarchicalDataTemplate|ControlTemplate|ItemsPanelTemplate|Style|Template)$/;

// What one XAML file binds, relative to its own data context: each binding
// path with its line, and each smaller control it uses with the data context
// handed to it. ctrlFile maps a tag to a XAML file under game/xaml (or null).
function readXaml(text, ctrlFile) {
  const ts = tags(text);
  const bindings = [];
  const controls = [];
  const stack = [];   // data context path of each open element ('' = the file's own)
  const join = (base, p) => (p === '.' ? base : base ? `${base}.${p}` : p);
  const prefixes = {};
  for (const t of ts) {
    if (t.close) { stack.pop(); continue; }
    for (const [k, v] of Object.entries(t.attrs)) {
      const x = /^xmlns:([A-Za-z_][\w-]*)$/.exec(k);
      if (x) { const c = /^clr-namespace:([A-Za-z0-9_.]+)/.exec(v); if (c) prefixes[x[1]] = c[1]; }
    }
    const here = stack.length ? stack[stack.length - 1] : '';
    let ctx = here;
    // inside a template, style or resources the data is a list item or
    // wherever the style lands: not known from here
    if (TEMPLATED.test(t.name)) ctx = null;
    else if (t.attrs.DataContext !== undefined) {
      const p = bindingPath(t.attrs.DataContext);
      ctx = p === null ? null : here === null ? null : join(here, p);
    }
    for (const [k, v] of Object.entries(t.attrs)) {
      if (k === 'DataContext') continue;
      const p = bindingPath(v);
      if (p && p !== '.' && ctx !== null) bindings.push({ path: join(ctx, p), attr: k, tag: t.name, line: t.line });
    }
    const colon = t.name.indexOf(':');
    if (colon > 0 && ctrlFile) {
      const ns = prefixes[t.name.slice(0, colon)];
      const file = ns ? ctrlFile(ns, t.name.slice(colon + 1)) : null;
      if (file) controls.push({ file, tag: t.name, context: ctx, line: t.line });
    }
    if (!t.self) stack.push(ctx);
  }
  return { bindings, controls };
}

// game/xaml files by lower-case path, and a lookup from a clr namespace
// (Workspace.Views.HUD) and a tag name to a file there.
function xamlIndex(root) {
  const files = new Map();
  const walk = (dir, rel, depth) => {
    if (depth > 10) return;
    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      if (e.isSymbolicLink()) continue;
      const p = path.join(dir, e.name), r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) walk(p, r, depth + 1);
      else if (e.isFile() && e.name.toLowerCase().endsWith('.xaml')) files.set(r.toLowerCase(), p);
    }
  };
  walk(root, '', 0);
  const byName = new Map();
  for (const rel of files.keys()) {
    const base = rel.split('/').pop();
    if (!byName.has(base)) byName.set(base, []);
    byName.get(base).push(rel);
  }
  const ctrlFile = (ns, name) => {
    const base = `${name.toLowerCase()}.xaml`;
    const dir = ns.replace(/^Workspace\.?/, '').toLowerCase().split('.').filter(Boolean).join('/');
    const exact = dir ? `${dir}/${base}` : base;
    if (files.has(exact)) return exact;
    const any = byName.get(base) || [];
    return any.length === 1 ? any[0] : null;
  };
  return { files, ctrlFile };
}

// Does a class stand on a base in the game's own code that may have
// properties of its own (a grid), not only on the plain Lua view model?
function nativeExtra(classes, name) {
  const seen = new Set();
  let c = classes.get(name);
  while (c && !c.nativeBase && classes.has(c.base) && !seen.has(c.name)) { seen.add(c.name); c = classes.get(c.base); }
  if (!c) return true;
  if (c.nativeBase) return c.base !== 'CNoesisBaseViewModelLua';
  return !!c.base && !classes.has(c.base) && c.base !== c.name;
}

// Follow a binding path from a class: the type at its end, or why not.
function walkPath(classes, cls, p) {
  let cur = cls;
  const parts = p.split('.');
  for (let i = 0; i < parts.length; i++) {
    if (!cur) return { ok: false, unknown: true };
    const c = classes.get(cur);
    if (!c) return { ok: false, unknown: true };
    const t = allProps(classes, cur)[parts[i]];
    if (!t) return { ok: false, unknown: nativeExtra(classes, cur), missing: parts[i], on: cur };
    if (i === parts.length - 1) return { ok: true, type: t };
    cur = t.kind === 'view model' ? t.class : null;
  }
  return { ok: false, unknown: true };
}

// The detail for one screen: its view model and, with XAML, what it binds and
// the controls it is made of (followed 3 levels down), each with the class
// its data context is when that can be told.
function detail(lua, xaml, file, vmClass) {
  const out = { file, vm: vmClass, bindings: [], controls: [] };
  if (!xaml) return out;
  const seen = new Set();
  const visit = (rel, cls, depth, via) => {
    const key = `${rel}|${cls}`;
    if (seen.has(key) || depth > 3) return;
    seen.add(key);
    const abs = xaml.files.get(rel);
    const text = abs ? read(abs, MAX_XAML) : null;
    if (text === null) return;
    const r = readXaml(text, xaml.ctrlFile);
    if (depth > 0) out.controls.push({ file: rel, vm: cls, via, depth });
    for (const b of r.bindings) {
      const res = cls ? walkPath(lua.classes, cls, b.path) : { ok: false, unknown: true };
      out.bindings.push({ file: rel, ...b, ...res });
    }
    for (const c of r.controls) {
      let sub = null;
      if (c.context === '') sub = cls;
      else if (c.context && cls) { const w = walkPath(lua.classes, cls, c.context); if (w.ok && w.type.kind === 'view model') sub = w.type.class; }
      visit(c.file, sub, depth + 1, c.context === null ? null : c.context || '(same)');
    }
  };
  visit(file, vmClass, 0, null);
  return out;
}

// What `query` names: a screen (its XAML path or part of it) or a class.
function lookup(lua, query) {
  const q = String(query).toLowerCase().replace(/\\/g, '/');
  if (lua.classes.has(query)) return { kind: 'class', name: query };
  const ci = [...lua.classes.keys()].filter((n) => n.toLowerCase() === q);
  if (ci.length === 1) return { kind: 'class', name: ci[0] };
  const xs = [...new Set(lua.screens.map((s) => s.xaml))];
  const exact = xs.filter((x) => x === q || x === `${q}.xaml` || x === `views/${q}` || x === `views/${q}.xaml` || x.endsWith(`/${q}.xaml`) || x.endsWith(`/${q}`));
  if (exact.length) return exact.length === 1 ? { kind: 'screen', xaml: exact[0] } : { kind: 'many', list: exact };
  const part = xs.filter((x) => x.includes(q));
  if (part.length === 1) return { kind: 'screen', xaml: part[0] };
  if (part.length > 1) return { kind: 'many', list: part };
  return { kind: 'none' };
}

const typeText = (t) => (t.kind === 'view model' ? t.class : t.kind === 'game object' ? `${t.class} (the game's own)` : t.kind === 'other' ? `(${t.raw})` : t.kind);

// A class and its properties, nested view models shown to `depth` levels.
function renderClass(classes, name, depth = 2) {
  const lines = [];
  const c = classes.get(name);
  if (!c) return [`  ${name}: built into the game (not in game/lua): its properties cannot be listed, and props cannot add to it.`];
  lines.push(`  ${name}  (${c.file}:${c.line})`);
  if (!c.bindable) lines.push('    no Bindings: nothing on it can be bound');
  const walk = (cls, indent, d, seen) => {
    const props = allProps(classes, cls);
    const keys = Object.keys(props).sort((a, b) => a.localeCompare(b));
    if (!keys.length) lines.push(`${indent}(no properties)`);
    for (const k of keys) {
      const t = props[k];
      lines.push(`${indent}${k}  ${typeText(t)}${t.from !== cls ? `  (from ${t.from})` : ''}`);
      if (t.kind === 'view model' && d > 0 && classes.has(t.class) && !seen.has(t.class)) walk(t.class, `${indent}  `, d - 1, new Set([...seen, t.class]));
    }
  };
  walk(name, '    ', depth, new Set([name]));
  return lines;
}

function propsSnippet(c) {
  return `  "props": [ { "file": "${c.file}", "class": "${c.name}", "add": { "EcMyText": "string" } } ]`;
}

// Which view models each XAML file shows, as far as it can be told: the
// screens the Lua opens and the controls they are made of. A control used on
// several screens can be given a different one on each: all are kept.
function contexts(lua, xaml) {
  const out = new Map();
  const add = (file, cls) => { if (!out.has(file)) out.set(file, []); if (!out.get(file).includes(cls)) out.get(file).push(cls); };
  const done = new Set();
  for (const s of lua.screens) {
    if (!s.vm || s.vm.native || !lua.classes.has(s.vm.class)) continue;
    const key = `${s.xaml}|${s.vm.class}`;
    if (done.has(key)) continue;   // opened in more than one place: read once
    done.add(key);
    add(s.xaml, s.vm.class);
    if (xaml) for (const c of detail(lua, xaml, s.xaml, s.vm.class).controls) if (c.vm) add(c.file, c.vm);
  }
  return out;
}

const distance = (a, b) => {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1].toLowerCase() === b[j - 1].toLowerCase() ? 0 : 1));
  return d[a.length][b.length];
};

// ui.json bindings that name nothing: each {Binding ...} an edit adds to a
// file whose view model is known (with the feature's own props added),
// where the path names no property. In the game such a binding shows
// nothing, without an error. One line each, with a near name when there is one.
// A binding is noted only when it names nothing on every view model the
// file is shown with.
function bindingNotes(lua, ctxMap, file, stockText, editedText, props = []) {
  const known = [].concat(ctxMap.get(file) || []);
  if (!known.length) return [];
  const classes = new Map(lua.classes);
  for (const p of props) {
    const c = classes.get(p.class);
    if (!c) continue;
    const mine = {};
    for (const [k, t] of Object.entries(p.add || {})) mine[k] = { kind: t === 'image' ? 'picture' : t === 'bool' ? 'true/false' : t === 'string' ? 'text' : t === 'int' ? 'whole number' : 'number', yours: true };
    classes.set(c.name, { ...c, props: { ...c.props, ...mine } });
  }
  const before = new Set(readXaml(stockText, null).bindings.map((b) => b.path));
  const out = [];
  for (const b of readXaml(editedText, null).bindings) {
    if (before.has(b.path)) continue;
    const tries = known.map((cls) => walkPath(classes, cls, b.path));
    if (tries.some((t) => t.ok || t.unknown)) continue;
    const w = tries[0];
    const names = Object.keys(allProps(classes, w.on));
    const near = names.filter((n) => distance(n, w.missing) <= 2).sort((x, y) => distance(x, w.missing) - distance(y, w.missing))[0];
    out.push(`${file}: {Binding ${b.path}} names nothing on ${w.on} (it has no ${w.missing}), so it shows nothing in the game.${near ? ` Did you mean ${near}?` : /^Ec[A-Z]/.test(w.missing) ? ` Add it in hooks.json props for ${w.on}.` : ''}`);
  }
  return [...new Set(out)];
}

// The command's answer, as lines.
function report(lua, xaml, query, { all = false } = {}) {
  const out = [];
  const say = (l = '') => out.push(l);
  const vmText = (vm) => (!vm ? '(view model not shown in this file)' : vm.native || !lua.classes.has(vm.class) ? `${vm.class} (built into the game)` : vm.class);
  if (!query) {
    const by = new Map();
    for (const s of lua.screens) { if (!by.has(s.xaml)) by.set(s.xaml, s); else if (!by.get(s.xaml).vm && s.vm) by.set(s.xaml, s); }
    say(`Screens the game opens (${by.size}), with the view model each shows:`);
    const width = Math.min(60, Math.max(...[...by.keys()].map((x) => x.length)));
    for (const [x, s] of by) say(`  ${x.padEnd(width)}  ${vmText(s.vm)}`);
    say('');
    say('ec-feature screens <screen or ViewModelClass> shows what one offers to bind.');
    if (!xaml) say('With the game\'s XAML pulled (ec-feature game pull), it also shows what each screen binds and the controls it is made of.');
    return out;
  }
  const hit = lookup(lua, query);
  if (hit.kind === 'none') { say(`No screen or view model named "${query}" in game/lua. ec-feature screens lists them.`); return out; }
  if (hit.kind === 'many') { say(`"${query}" is more than one screen:`); hit.list.forEach((x) => say(`  ${x}`)); return out; }
  if (hit.kind === 'class') {
    const c = lua.classes.get(hit.name);
    say(`View model ${c.name}:`);
    renderClass(lua.classes, c.name, all ? 4 : 2).forEach((l) => say(l));
    const opened = lua.screens.filter((s) => s.vm && s.vm.class === c.name);
    const shown = [];
    if (xaml) {
      for (const x of new Set(lua.screens.filter((s) => s.vm && lua.classes.has(s.vm.class)).map((s) => s.xaml))) {
        const top = lua.screens.find((s) => s.xaml === x && s.vm);
        for (const ctl of detail(lua, xaml, x, top.vm.class).controls) if (ctl.vm === c.name) shown.push(`${ctl.file} (in ${x})`);
      }
    }
    say('');
    if (opened.length || shown.length) {
      say('Shown on:');
      for (const s of opened) say(`  ${s.xaml}  (opened in ${s.file}:${s.line})`);
      for (const s of [...new Set(shown)]) say(`  ${s}`);
    } else say(xaml ? 'Not found on a screen: it may be part of a list, or set from the game\'s own code.' : 'Pull the game\'s XAML (ec-feature game pull) to see which controls show it.');
    say('');
    if (!c.bindable) say('It has no Bindings, so props cannot add to it.');
    else {
      say('To show a value of your own here, add a property and bind it (see FORMAT.md, "Showing your values in the game\'s UI"):');
      say(propsSnippet(c));
      say('  ui.json: <TextBlock Text="{Binding EcMyText}" />, then ctx.ui.set(viewModel, "EcMyText", "...")');
    }
    return out;
  }
  const opens = lua.screens.filter((s) => s.xaml === hit.xaml);
  const vm = (opens.find((s) => s.vm) || {}).vm || null;
  say(`Screen ${hit.xaml}`);
  for (const s of opens.slice(0, all ? opens.length : 5)) say(`  opened in ${s.file}:${s.line}`);
  if (!all && opens.length > 5) say(`  (${opens.length - 5} more: --all)`);
  say('');
  say(`View model: ${vmText(vm)}`);
  const lua0 = vm && !vm.native && lua.classes.has(vm.class) ? vm.class : null;
  if (lua0) renderClass(lua.classes, lua0, all ? 4 : 1).forEach((l) => say(l));
  else if (vm) say('  Its properties are in the game\'s own code, not game/lua: they cannot be listed here, and props cannot add to it. Bindings in the XAML show what it has.');
  if (!xaml) {
    say('');
    say('Pull the game\'s XAML (ec-feature game pull) to see what this screen binds and the controls it is made of.');
  } else if (!xaml.files.has(hit.xaml)) {
    say('');
    say(`${hit.xaml} is not in game/xaml: pull it again (ec-feature game pull --xaml-only).`);
  }
  const d = xaml && xaml.files.has(hit.xaml) ? detail(lua, xaml, hit.xaml, lua0) : null;
  if (d) {
    if (d.controls.length) {
      say('');
      say('Made of these controls (their view model, where it can be told):');
      for (const c of d.controls) say(`  ${'  '.repeat(c.depth - 1)}${c.file}  ${c.vm || '(not known)'}${c.via && c.via !== '(same)' ? `  from {Binding ${c.via}}` : ''}`);
    }
    const own = d.bindings.filter((b) => b.file === hit.xaml);
    const missing = d.bindings.filter((b) => !b.ok && !b.unknown);
    say('');
    say(`Bindings in ${hit.xaml}: ${own.length}${own.length && !all ? ' (--all lists them)' : ''}.`);
    if (all) for (const b of own) say(`  ${b.line}: ${b.tag} ${b.attr}="{Binding ${b.path}}"${b.ok ? `  ${typeText(b.type)}` : b.unknown ? '' : '  (no such property)'}`);
    if (missing.length) {
      say(`Bindings that name a property its view model does not have (${missing.length}): the game's own code may give them, or they show nothing.`);
      for (const b of missing.slice(0, all ? missing.length : 10)) say(`  ${b.file}:${b.line}  {Binding ${b.path}}  (${b.on} has no ${b.missing})`);
      if (!all && missing.length > 10) say(`  (${missing.length - 10} more: --all)`);
    }
  }
  const editable = [lua0, ...(d ? d.controls.map((c) => c.vm) : [])].filter((n) => n && lua.classes.get(n) && lua.classes.get(n).bindable);
  if (editable.length) {
    say('');
    say('To show a value of your own on this screen, add a property to one of these and bind it where its data is in scope:');
    for (const n of [...new Set(editable)]) say(`  ${n}  (${lua.classes.get(n).file})`);
    say(`  e.g. ${propsSnippet(lua.classes.get(editable[0])).trim()}`);
  }
  return out;
}

module.exports = { report, contexts, bindingNotes, nativeExtra, ScreensError, scanLua, classesIn, screensIn, xamlPath, allProps, readXaml, bindingPath, xamlIndex, walkPath, detail, lookup, renderClass, propsSnippet, typeText, tags };
