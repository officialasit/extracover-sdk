'use strict';

const fs = require('fs');
const path = require('path');
const Caps = require('../capabilities.js');
const Parts = require('../parts/index.js');
const SelfReview = require('../self-review.js');
const { InputError, say, die, flag, positional } = require('../cli/io.js');
const { inspect } = require('../cli/feature.js');
const { LIMITS, readInside, readData } = require('../cli/files.js');

// Asked of every mod, before what the parts it uses ask.
const ALWAYS = [
  ['sees', 'What does the player see or hear, and when?'],
  ['play', 'Does it change anything in play (the ball, the players, the score, the AI)? If so, what, and when does it stop?'],
  ['keeps', 'What does it keep during a match or between matches, and what clears it?'],
  ['missing', 'What does it do when the game gives no value (nil), or something it uses is gone after a game update?'],
  ['unsaid', 'What does it do that its description does not say?'],
];

function questions(recipe) {
  return [...ALWAYS, ...Parts.usedBy(recipe).map((p) => [`uses-${p.id}`, `${Parts.says(p, recipe)}. The signing review looks at this; how does the code handle it: ${p.review}?`])]
    .slice(0, SelfReview.LIMITS.answers).map(([id, q]) => ({ id: id.slice(0, 40), question: SelfReview.clean(q).slice(0, SelfReview.LIMITS.question) }));
}

// The files the answers are about, as they are in the folder.
function filesOf(r) {
  const out = {};
  for (const f of ['feature.json', 'hooks.json', 'ui.json']) { const b = readInside(r.dir, f, LIMITS.ui, { optional: true }); if (b) out[f] = b; }
  if (r.uiOnly) return out;
  for (const m of ['src/feature.lua', ...r.modules]) out[m] = readInside(r.dir, m, LIMITS.source);
  for (const [n, b] of Object.entries(readData(r.dir))) out[`data/${n}`] = b;
  return out;
}

// Where the feature's review.json stands: { state: 'none' } or what read() says.
function stateOf(r) {
  const buf = readInside(r.dir, SelfReview.FILE, SelfReview.LIMITS.bytes, { optional: true });
  return buf ? SelfReview.read(buf, filesOf(r), { id: r.recipe.id, version: r.recipe.version }) : { state: 'none' };
}

// review [folder]: write review.json with the questions this mod raises, or
// bring one up to date, keeping its answers. --check only says where it stands.
// The answers come from whoever works on the mod: the SDK calls no AI and
// sends nothing.
function review(...args) {
  const only = flag(args, '--check');
  const [folder] = positional(args, 1, 'Usage: ec-feature review [folder] [--check]');
  const r = inspect(path.resolve(folder || '.'));
  if (r.problems.length) { r.problems.forEach((p) => say(`  - ${p}`)); die('Fix these first (ec-feature check), then review the code as it will be sent.'); }
  const now = stateOf(r);
  if (only) {
    if (now.state === 'ok') { say('review.json is finished and about this code. ec-feature submit sends it with your request.'); return now; }
    if (now.state === 'none') die('No review.json yet: ec-feature review writes one with the questions.');
    if (now.state === 'old') die('The code changed since review.json was written. Run ec-feature review, then read each answer again.');
    now.problems.forEach((p) => say(`  - ${p}`));
    die(now.state === 'unfinished' ? 'review.json is not finished.' : 'review.json cannot be used as it is.');
  }
  if (now.state === 'ok') { say('review.json is finished and about this code. Nothing to do.'); return now; }

  let had = {};
  if (now.state !== 'none') {
    try { had = JSON.parse(readInside(r.dir, SelfReview.FILE, SelfReview.LIMITS.bytes).toString('utf8').replace(/^\uFEFF/, '')); } catch (err) {
      if (err instanceof InputError) throw err;
      had = null;
    }
    if (had === null || typeof had !== 'object' || Array.isArray(had)) die('review.json is not valid JSON. Fix it, or delete it and run this again.');
  }
  const before = new Map((Array.isArray(had.answers) ? had.answers : []).filter((a) => a && typeof a === 'object').map((a) => [a.id, a]));
  const answers = questions(r.recipe).map((q) => {
    const a = before.get(q.id) || {};
    return { ...q, answer: typeof a.answer === 'string' ? a.answer : '', where: Array.isArray(a.where) ? a.where : [] };
  });
  const kept = answers.filter((a) => a.answer.trim()).length;
  const doc = {
    format: SelfReview.FORMAT, feature: r.recipe.id, version: r.recipe.version, source: SelfReview.sourceHash(filesOf(r)),
    summary: typeof had.summary === 'string' ? had.summary : '', answers, unsure: Array.isArray(had.unsure) ? had.unsure : [],
  };
  fs.writeFileSync(path.join(r.dir, SelfReview.FILE), `${JSON.stringify(doc, null, 2)}\n`);
  if (now.state === 'none') say(`Wrote review.json: ${answers.length} questions about this mod.`);
  else say(`Brought review.json up to date${kept ? `; ${kept} answer${kept === 1 ? '' : 's'} kept. Read each one again: the code may have changed under it` : ''}.`);
  say('Fill in "summary" and each "answer", with the lines that show it in "where" (src/feature.lua:27).');
  say('Put anything you are not sure about in "unsure": { "text": "...", "where": [] }.');
  say('Your coding agent can do it: ask it to answer review.json from the code. Then: ec-feature review --check');
  return stateOf(r);
}

module.exports = Object.assign(review, { questions, stateOf });
