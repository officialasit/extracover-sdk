'use strict';

// What docs/GAME_MAP.md says that a folder of real game Lua does not hold:
// every file is there and something loads it, every function named beside it is
// defined exactly once in it (so a hook can name it), every event is one the
// game's code uses.

const fs = require('fs');
const path = require('path');

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function mapProblems(map, root) {
  const wrong = [], files = new Map();
  let all = '';
  const walk = (dir, rel) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) walk(path.join(dir, e.name), r);
      else if (e.name.endsWith('.lua')) {
        files.set(r, fs.readFileSync(path.join(dir, e.name), 'utf8'));
        if (!/debughook/.test(r)) all += `${files.get(r)}\n`;
      }
    }
  };
  walk(root, '');
  const lower = all.toLowerCase();
  for (const line of map.split(/\r?\n/)) {
    const cells = line.split('|').map((c) => c.trim());
    const file = cells.length === 5 && /^`([\w/.-]+\.lua)`$/.exec(cells[2]);
    if (file) {
      const src = files.get(file[1]);
      if (!src) { wrong.push(`no ${file[1]}`); continue; }
      const dotted = file[1].replace(/(_cricket)?\.lua$/, '').replace(/\//g, '.');
      if (!lower.includes(`"${dotted}"`)) wrong.push(`nothing loads ${file[1]}`);
      for (const [, name] of cells[3].matchAll(/`([\w.]+)`/g)) {
        if (name === 'tune') continue;
        const at = name.split('.'), last = at.pop();
        const owned = at.length ? `${esc(at.join('.'))}[.:]${last}` : last;
        const times = [...src.matchAll(new RegExp(`^(?:function ${owned}\\(|${owned} = function\\()`, 'gm'))].length;
        if (times !== 1) wrong.push(`${name} is defined ${times} times in ${file[1]}`);
      }
    }
    for (const [, dir] of line.matchAll(/`([a-z][\w/]*\/)`/g)) if (!dir.startsWith('game/lua') && ![...files.keys()].some((f) => f.startsWith(dir))) wrong.push(`no folder ${dir}`);
    for (const [, name] of line.matchAll(/`(\w+Event)`/g)) if (!all.includes(`"${name}"`)) wrong.push(`no event ${name}`);
  }
  return wrong;
}

module.exports = { mapProblems };
