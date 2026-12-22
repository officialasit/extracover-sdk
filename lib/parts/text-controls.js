'use strict';

// A text box or colour picker among the controls. No line of its own for the
// player ("controls" says it): it is here so an older Extra Cover asks for an update.
module.exports = {
  id: 'text-controls', adds: ['controls'], tier: 'stable',
  used: (r) => !!r.controls && Object.values(r.controls).some((c) => c && (c.type === 'text' || c.type === 'colour')),
  says: () => 'controls: a text box or a colour',
  player: null,
  review: 'text a player types reaches the code: it is shown or compared, never used as code, a path or a pattern',
};
