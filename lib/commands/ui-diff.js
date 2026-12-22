'use strict';

const fs = require('fs');
const path = require('path');
const Ui = require('../ui.js');
const { say, die, positional } = require('../cli/io.js');
const { LIMITS, readInside, utf8, readJson } = require('../cli/files.js');

function uiDiff(...args) {
  const usage = 'Usage: ec-feature ui-diff <file> <stock.xaml> <edited.xaml> [folder]\n  file: the game path under noesis/workspace/, e.g. hud/prematchhud.xaml';
  const [file, stockPath, editedPath, folder] = positional(args, 4, usage);
  if (!file || !stockPath || !editedPath) die(usage);
  if (!Ui.FILE_RE.test(file)) die('The file is a game XAML path under noesis/workspace/ (a-z, 0-9, _ and /, ending .xaml), e.g. hud/prematchhud.xaml');
  const dir = path.resolve(folder || '.');
  if (!fs.existsSync(path.join(dir, 'feature.json'))) die(`${dir} has no feature.json: run this in your feature's folder (or give the folder last).`);
  const text = (p) => {
    const abs = path.resolve(p);
    return utf8(readInside(path.dirname(abs), path.basename(abs), LIMITS.xaml), p);
  };
  const edited = text(editedPath);
  try { Ui.wellFormed(edited); } catch (err) { die(`${editedPath} is not valid XAML: ${err.message}`); }
  let edits;
  try { edits = Ui.diff(text(stockPath), edited, file); } catch (err) { die(`Could not make the edits: ${err.message}`); }
  if (!edits.length) die('The two files are the same: nothing to write.');
  const current = readJson(dir, 'ui.json', { max: LIMITS.ui, optional: true });
  if (current.error) die(current.error);
  const kept = current.value && Array.isArray(current.value.edits) ? current.value.edits.filter((e) => !e || e.file !== file) : [];
  const next = { edits: [...kept, ...edits] };
  const r = Ui.read(next);
  if (r.problems.length) { r.problems.forEach((p) => say(`  - ${p}`)); die('Not written: the edits break a rule.'); }
  const out = path.join(dir, 'ui.json');
  try { if (fs.lstatSync(out).isSymbolicLink()) die('ui.json must be a plain file, not a link.'); } catch (err) { if (err.code !== 'ENOENT') throw err; }
  fs.writeFileSync(out, `${JSON.stringify(next, null, 2)}\n`);
  say(`Wrote ${edits.length} edit(s) for ${file} to ${out}${kept.length ? ` (kept ${kept.length} for other files)` : ''}.`);
  say('Next: ec-feature check. Edits go in by literal text, so keep them small: a game update that changes that text means a new version of your feature.');
}

module.exports = uiDiff;
