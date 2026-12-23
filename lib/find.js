'use strict';
// ec-feature find: where a name is in your game's Lua (game/lua, from
// `ec-feature game pull`). Read only; nothing leaves your computer.
//
//   find <Name.fn | fn>      where it is defined (and whether a hook can
//                            name it), where it is called, where it is
//                            referred to without a call (registrations)
//   find <SomethingEvent>    where the game sends it and who listens
//   find --events            every game event name, with how often it appears
//   find --text <text>       every line holding the text (plain, not a pattern)

const fs = require('fs');
const path = require('path');

const MAX_FILE = 8 * 1024 * 1024;
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

class FindError extends Error {}

// every .lua under root, as game paths with forward slashes; links never followed
function luaFiles(root) {
  const out = [];
  const walk = (dir, rel) => {
    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      if (e.isSymbolicLink()) continue;
      const p = path.join(dir, e.name), r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) walk(p, r);
      else if (e.isFile() && e.name.endsWith('.lua')) out.push({ abs: p, rel: r });
    }
  };
  walk(root, '');
  return out.sort((a, b) => (a.rel < b.rel ? -1 : a.rel > b.rel ? 1 : 0));
}

function readLines(abs) {
  try {
    const st = fs.statSync(abs);
    if (st.size > MAX_FILE) return [];
    return fs.readFileSync(abs, 'utf8').replace(/^﻿/, '').split(/\r?\n/);
  } catch { return []; }
}

const NAME_RE = /^[A-Za-z_][A-Za-z0-9_]*(\.[A-Za-z_][A-Za-z0-9_]*){0,3}$/;

// One pass over every file: each line against each matcher.
function scan(root, matchers, limit) {
  const found = {};
  for (const k of Object.keys(matchers)) found[k] = { hits: [], total: 0 };
  for (const f of luaFiles(root)) {
    const lines = readLines(f.abs);
    for (let i = 0; i < lines.length; i++) {
      for (const [k, test] of Object.entries(matchers)) {
        const why = test(lines[i], lines, i);
        if (!why) continue;
        const slot = found[k];
        slot.total++;
        if (slot.hits.length < limit) slot.hits.push({ file: f.rel, line: i + 1, text: lines[i].trim().slice(0, 160), note: why === true ? '' : why });
      }
    }
  }
  return found;
}

function findName(root, name, limit) {
  const parts = name.split('.');
  const last = parts[parts.length - 1];
  const owner = parts.slice(0, -1).join('.');
  const L = esc(last);
  const defRe = owner
    ? new RegExp(`^\\s*(function\\s+${esc(owner)}[.:]${L}\\s*\\(|${esc(owner)}\\.${L}\\s*=\\s*function\\s*\\()`)
    : new RegExp(`^\\s*(function\\s+([A-Za-z_][\\w.]*[.:])?${L}\\s*\\(|([A-Za-z_][\\w.]*\\.)?${L}\\s*=\\s*function\\s*\\(|local\\s+function\\s+${L}\\s*\\()`);
  const callRe = new RegExp(`(^|[^\\w])${L}\\s*\\(`);
  // any definition of a function by this last name (another owner's too):
  // never listed as a call or a reference
  const anyDefRe = new RegExp(`^\\s*(local\\s+)?function\\s+([A-Za-z_][\\w.]*[.:])?${L}\\s*\\(|^\\s*([A-Za-z_][\\w.]*\\.)?${L}\\s*=\\s*function\\s*\\(`);
  const refRe = new RegExp(`[.:]${L}\\b(?!\\s*\\()`);
  return scan(root, {
    defs: (l) => {
      const m = defRe.exec(l);
      if (!m) return false;
      if (/^\s*local\s+function/.test(l)) return 'a local function: hooks cannot name it, a line hook inside it can';
      if (/^\s+[A-Za-z_]\w*\s*=\s*function/.test(l)) return 'a field of a table built here: a hook can name it only through a game table that holds it';
      if (/^\s/.test(l) && !/^\s*function\s+[A-Za-z_][\w.]*[.:]/.test(l) && !/^\s*[A-Za-z_][\w]*\.[\w.]+\s*=/.test(l)) return 'written inside another function: hooks cannot name it';
      const t = /function\s+([A-Za-z_][\w.:]*)\s*\(/.exec(l) || /^\s*([A-Za-z_][\w.]*)\s*=\s*function/.exec(l);
      const target = t ? t[1].replace(':', '.') : name;
      return `a hook can name it: "target": "${target}"`;
    },
    calls: (l) => !anyDefRe.test(l) && callRe.test(l) && !/^\s*--/.test(l),
    refs: (l) => !anyDefRe.test(l) && !callRe.test(l) && refRe.test(l) && !/^\s*--/.test(l),
  }, limit);
}

function findEvent(root, name, limit) {
  const N = esc(name);
  return scan(root, {
    sent: (l) => new RegExp(`type\\s*=\\s*"${N}"|"${N}"`).test(l) && !new RegExp(`${N}\\s*=`).test(l),
    listened: (l) => new RegExp(`(^|[^\\w"])${N}\\s*=|function\\s+[\\w.]+[.:]on${N}\\s*\\(`).test(l),
  }, limit);
}

function findText(root, text, limit) {
  return scan(root, { lines: (l) => l.includes(text) }, limit);
}

// every "...Event" string, with how many lines mention it
function listEvents(root) {
  const counts = new Map();
  const re = /"([A-Z][A-Za-z0-9]*Event)"/g;
  for (const f of luaFiles(root)) {
    for (const l of readLines(f.abs)) {
      let m;
      re.lastIndex = 0;
      while ((m = re.exec(l))) counts.set(m[1], (counts.get(m[1]) || 0) + 1);
    }
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
}

function find(root, query, { limit = 20, text = false, events = false } = {}) {
  if (!fs.existsSync(root)) throw new FindError('game/lua is not here: run ec-feature game pull first (it puts your game\'s Lua in game/lua).');
  if (events) return { kind: 'events', events: listEvents(root) };
  if (typeof query !== 'string' || !query) throw new FindError('Usage: ec-feature find <Name.fn | fn | SomethingEvent> [folder], or --events, or --text <text>');
  if (text) return { kind: 'text', query, ...findText(root, query, limit) };
  if (!NAME_RE.test(query)) throw new FindError(`"${query}" is not a name: give a function (Name.fn or fn) or an event (SomethingEvent), or use --text for any text.`);
  if (/^[A-Z][A-Za-z0-9]*Event$/.test(query)) return { kind: 'event', query, ...findEvent(root, query, limit) };
  return { kind: 'name', query, ...findName(root, query, limit) };
}

// The report as lines of text.
function render(r) {
  const out = [];
  const list = (title, slot, none) => {
    out.push(`${title} (${slot.total}):`);
    if (!slot.total) { out.push(`  ${none}`); return; }
    for (const h of slot.hits) out.push(`  ${h.file}:${h.line}  ${h.text}${h.note ? `\n      ${h.note}` : ''}`);
    if (slot.total > slot.hits.length) out.push(`  ... and ${slot.total - slot.hits.length} more (--all shows every one)`);
  };
  if (r.kind === 'events') {
    out.push(`${r.events.length} game event names in game/lua (lines mentioning each):`);
    for (const [n, c] of r.events) out.push(`  ${n}  ${c}`);
    out.push('Hear one with "events" in hooks.json and onGameEvent; ec-feature find <Name>Event shows where it is sent and heard.');
  } else if (r.kind === 'event') {
    list(`Where ${r.query} is named as a string (sent, or registered)`, r.sent, 'nowhere: the game does not use this event name');
    list(`Who listens for it`, r.listened, 'no listener found');
    out.push('To hear it: "events": ["' + r.query + '"] in hooks.json, then onGameEvent(name, event, ...). Read only fields you see the game\'s own listeners read.');
  } else if (r.kind === 'text') {
    list(`Lines with "${r.query}"`, r.lines, 'none');
  } else {
    list(`Where ${r.query} is defined`, r.defs, `nowhere in game/lua: check the name (or pull the file with ec-feature game pull --only <path>). For part of a name: ec-feature find --text "${r.query}"; for a topic: ec-feature docs game-map`);
    list(`Where ${r.query.includes('.') ? `a function named ${r.query.split('.').pop()} is` : 'it is'} called${r.query.includes('.') ? ' (any owner: a call site usually goes through an instance, self:fn or x.fn)' : ''}`, r.calls, 'no calls found (it may be called through a table, see below)');
    list('Where it is referred to without a call (registrations, callbacks)', r.refs, 'none');
  }
  return out;
}

module.exports = { find, render, FindError, luaFiles };
