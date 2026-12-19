'use strict';

// How much of the game's time a feature takes, from the lines Extra Cover's code
// in the game writes to the feature's log about once a minute:
//   21:14:07 cost: 4650 calls in 60 s, 8.67 ms a second, slowest 1.0 ms (draw)
// The same file in the SDK and in Extra Cover (held like the parts).
//
// 10 ms a second is 1% of the time. From NOTICE a player may see it; from HEAVY
// the game's own code warns (host.js TIME_LIMITS.warn is the same 5%).

const NOTICE = 10, HEAVY = 50;
const LINE = /^\d\d:\d\d:\d\d cost: (\d+) calls in (\d+) s, ([\d.]+) ms a second, slowest ([\d.]+) ms \(([^)]{0,80})\)\s*$/;
const STOPPED = /^\d\d:\d\d:\d\d switched off for this session: (.{1,200})$/;
const MINUTES = 30;   // the last half hour of play

// { level: 'light' | 'noticeable' | 'heavy', msPerSecond, worst, slowest: { ms, what }, minutes, stopped? },
// or null when it never ran long enough to be measured.
function read(text) {
  const rows = [];
  let stopped = null;
  for (const line of String(text || '').split(/\r?\n/)) {
    const m = LINE.exec(line);
    if (m) { rows.push({ calls: Number(m[1]), seconds: Number(m[2]), ms: Number(m[3]), slow: Number(m[4]), what: m[5] }); stopped = null; continue; }
    const s = STOPPED.exec(line);
    if (s) stopped = s[1];
  }
  // a line from the menus covers minutes with a call or two in them: not play
  const played = rows.filter((r) => r.seconds <= 90 && r.calls >= r.seconds).slice(-MINUTES);
  const used = played.length ? played : rows.slice(-MINUTES);
  if (!used.length) return stopped ? { level: 'heavy', msPerSecond: null, worst: null, slowest: null, minutes: 0, stopped } : null;
  const seconds = used.reduce((n, r) => n + r.seconds, 0);
  const msPerSecond = used.reduce((n, r) => n + r.ms * r.seconds, 0) / Math.max(1, seconds);
  const top = used.reduce((a, r) => (r.slow > a.slow ? r : a));
  const level = stopped || msPerSecond >= HEAVY ? 'heavy' : msPerSecond >= NOTICE ? 'noticeable' : 'light';
  return { level, msPerSecond: Math.round(msPerSecond * 100) / 100, worst: Math.max(...used.map((r) => r.ms)), slowest: { ms: top.slow, what: top.what }, minutes: Math.max(1, Math.round(seconds / 60)), ...(stopped ? { stopped } : {}) };
}

// The same as one plain sentence.
const percent = (ms) => (ms < 10 ? 'under 1%' : `about ${Math.round(ms / 10)}%`);
function say(s) {
  if (!s) return 'Not measured yet: play a match with it.';
  if (s.stopped) return `Extra Cover switched it off in the last match: ${s.stopped}.`;
  if (s.level === 'light') return `Light: it uses ${percent(s.msPerSecond)} of the game's time.`;
  if (s.level === 'noticeable') return `Noticeable: it uses ${percent(s.msPerSecond)} of the game's time.`;
  return `Heavy: it uses ${percent(s.msPerSecond)} of the game's time. If the game stutters, turn this one off first.`;
}

module.exports = { read, say, NOTICE, HEAVY };
