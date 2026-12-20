'use strict';

// Properties added to a game view model (a class its screens bind to), set with
// ctx.ui.set and bound from the feature's own UI edits: [{ file, class, add:
// { EcName: type } }]. Named Ec + a capital letter, so never the game's own.
const { LIMITS, CLASS_RE, RESERVED, isPlain, short, gameFileOk } = require('./base.js');
const NAME_RE = /^Ec[A-Z][A-Za-z0-9_]{0,29}$/;
const TYPES = Object.freeze(['string', 'bool', 'number', 'int', 'image']);

module.exports = {
  id: 'props', field: 'props', from: 'hooks', tier: 'stable',
  files: (v) => v.map((p) => p.file),
  NAME_RE, TYPES,
  read(v, c) {
    if (!Array.isArray(v) || !v.length || v.length > LIMITS.propClasses) { c.bad(`${c.at}: a list of 1-${LIMITS.propClasses} view model classes`); return []; }
    const seen = new Set(), out = [];
    v.forEach((p, i) => {
      const at = `${c.at} ${i + 1}`;
      if (!isPlain(p)) { c.bad(`${at}: an object { file, class, add }`); return; }
      c.only(p, ['file', 'class', 'add'], at);
      if (!gameFileOk(p.file)) c.bad(`${at}: file must be a game Lua path (a-z, 0-9, _ and /, ending .lua)`);
      if (typeof p.class !== 'string' || !CLASS_RE.test(p.class) || RESERVED.has(p.class)) c.bad(`${at}: class must be the name of a game view model class`);
      else if (seen.has(p.class)) c.bad(`${at}: ${p.class} is listed twice`);
      seen.add(p.class);
      const add = {};
      if (!isPlain(p.add) || !Object.keys(p.add).length || Object.keys(p.add).length > LIMITS.props) c.bad(`${at}: add is 1-${LIMITS.props} properties, name → type`);
      else for (const [name, type] of Object.entries(p.add)) {
        if (!NAME_RE.test(name)) c.bad(`${at}: "${short(name, 40)}" must start with Ec and a capital letter (letters, digits and _, up to 32)`);
        else if (!TYPES.includes(type)) c.bad(`${at}: ${name} is "string", "bool", "number", "int" or "image"`);
        else add[name] = type;
      }
      out.push({ file: p.file, class: p.class, add });
    });
    return out;
  },
  says: (r) => `props: ${r.props.map((p) => `${Object.keys(p.add).join(', ')} on ${p.class}`).join('; ')}`,
  player: "show its own values on the game's screens",
  review: 'what it puts in each property is short and plain, and its UI edits use them sensibly',
  schema: { type: 'array', minItems: 1, maxItems: LIMITS.propClasses, items: { type: 'object', required: ['file', 'class', 'add'], additionalProperties: false,
    properties: { file: { $ref: '#/definitions/file' }, class: { type: 'string', pattern: CLASS_RE.source }, add: { type: 'object', minProperties: 1, maxProperties: LIMITS.props, propertyNames: { pattern: NAME_RE.source }, additionalProperties: { enum: [...TYPES] } } } } },
  types: { ui: 'ExtraCoverUi  Only with "props" in hooks.json.' },
};
