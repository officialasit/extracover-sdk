'use strict';

// More edits to the game's screens, or more properties on one of their classes,
// than the first limits. No line of its own for the player ("ui" and "props" say
// it): it is here so an older Extra Cover, which stops at those, asks for an update.
const FIRST = Object.freeze({ files: 16, total: 512 * 1024, props: 128 });
const files = (r) => new Set((r.ui || []).map((e) => e.file)).size;
const total = (r) => (r.ui || []).reduce((n, e) => n + e.find.length + e.text.length, 0);
const most = (r) => Math.max(0, ...(r.props || []).map((p) => Object.keys(p.add).length));

module.exports = {
  id: 'more-ui', adds: ['ui', 'props'], tier: 'experimental',
  used: (r) => files(r) > FIRST.files || total(r) > FIRST.total || most(r) > FIRST.props,
  says: (r) => `${files(r)} screen files, ${Math.ceil(total(r) / 1024)} KB of edits, up to ${most(r)} properties on a class`,
  player: null,
  review: 'why it changes so much of the interface: every screen it edits is still one the mod\'s description explains',
};
