'use strict';

// The settings a player may change in Extra Cover: setting name → control. The
// setting's own value is the default; a number needs its range. "kind" is
// worked out here and never written by a feature.
const { LIMITS, LABEL_RE, PLAIN_RE, COLOUR_RE, isPlain, isNumber, short } = require('./base.js');
const EXTRA = { number: ['min', 'max', 'step'], toggle: [], choice: ['choices'], text: ['type', 'maxLength'], colour: ['type'] };

module.exports = {
  id: 'controls', field: 'controls', from: 'feature', tier: 'stable',
  read(v, c) {
    const keys = isPlain(v) ? Object.keys(v) : [];
    if (!keys.length || keys.length > LIMITS.controls) { c.bad(`${c.at}: an object of 1-${LIMITS.controls} setting name → control`); return {}; }
    const out = {};
    for (const k of keys) {
      const at = `${c.at} "${short(k, 40)}"`, x = v[k];
      if (!Object.prototype.hasOwnProperty.call(c.settings, k)) { c.bad(`${at}: there is no setting by that name`); continue; }
      if (!isPlain(x)) { c.bad(`${at}: an object { label, ... }`); continue; }
      const def = c.settings[k];
      // a text setting is a choice, or with type "text" or "colour" a field the player fills
      if (x.type !== undefined && (typeof def !== 'string' || !['text', 'colour'].includes(x.type))) { c.bad(`${at}: type is "text" or "colour", for a text setting`); continue; }
      const kind = typeof def === 'number' ? 'number' : typeof def === 'boolean' ? 'toggle' : x.type || 'choice';
      c.only(x, ['label', 'help', ...EXTRA[kind]], at);
      const words = (s, max, what) => { if (typeof s !== 'string' || !s.trim() || s.length > max || !LABEL_RE.test(s)) c.bad(`${at}: ${what} is 1-${max} characters of plain text`); };
      words(x.label, LIMITS.label, 'label');
      if (x.help !== undefined) words(x.help, LIMITS.help, 'help');
      const one = { kind, label: x.label, ...(x.help !== undefined ? { help: x.help } : {}) };
      if (kind === 'number') {
        if (!isNumber(x.min) || !isNumber(x.max) || x.min >= x.max) c.bad(`${at}: min and max are numbers, min below max`);
        else if (def < x.min || def > x.max) c.bad(`${at}: the setting's value ${def} is outside ${x.min}-${x.max}`);
        if (x.step !== undefined && (!isNumber(x.step) || x.step <= 0 || !(x.step <= x.max - x.min))) c.bad(`${at}: step is a number above 0, no more than max - min`);
        Object.assign(one, { min: x.min, max: x.max, ...(x.step !== undefined ? { step: x.step } : {}) });
      } else if (kind === 'choice') {
        if (!Array.isArray(x.choices) || x.choices.length < 2 || x.choices.length > LIMITS.choices) c.bad(`${at}: choices is a list of 2-${LIMITS.choices}`);
        else {
          if (x.choices.some((t) => typeof t !== 'string' || t.length > LIMITS.settingString || !PLAIN_RE.test(t))) c.bad(`${at}: each choice is short plain text`);
          if (new Set(x.choices).size !== x.choices.length) c.bad(`${at}: each choice once`);
          if (!x.choices.includes(def)) c.bad(`${at}: the setting's value "${def}" is not one of its choices`);
          one.choices = [...x.choices];
        }
      } else if (kind === 'text') {
        if (x.maxLength !== undefined && (!Number.isInteger(x.maxLength) || x.maxLength < 1 || x.maxLength > LIMITS.settingString)) c.bad(`${at}: maxLength is a whole number from 1 to ${LIMITS.settingString}`);
        one.type = 'text';
        one.maxLength = Number.isInteger(x.maxLength) ? x.maxLength : 32;
        if (def.length > one.maxLength) c.bad(`${at}: the setting's value is longer than maxLength`);
      } else if (kind === 'colour') {
        if (!COLOUR_RE.test(def)) c.bad(`${at}: the setting's value is a colour, #RRGGBB`);
        one.type = 'colour';
      }
      out[k] = one;
    }
    return out;
  },
  raw: (v) => Object.fromEntries(Object.entries(v).map(([k, { kind, ...x }]) => [k, { ...x, ...(x.choices ? { choices: [...x.choices] } : {}) }])),
  says: (r) => `controls: ${Object.keys(r.controls).join(', ')}`,
  player: 'have settings you can change',
  review: 'the code is safe at every value a control allows',
  schema: { type: 'object', minProperties: 1, maxProperties: LIMITS.controls, description: 'Key = a setting\'s name. Number: min, max, step. Choice: choices. Text or colour: type.',
    additionalProperties: { type: 'object', required: ['label'], additionalProperties: false, properties: {
      label: { type: 'string', minLength: 1, maxLength: LIMITS.label }, help: { type: 'string', minLength: 1, maxLength: LIMITS.help },
      min: { type: 'number' }, max: { type: 'number' }, step: { type: 'number', exclusiveMinimum: 0 },
      choices: { type: 'array', minItems: 2, maxItems: LIMITS.choices, items: { type: 'string' } },
      type: { enum: ['text', 'colour'] }, maxLength: { type: 'integer', minimum: 1, maximum: LIMITS.settingString } } } },
};
