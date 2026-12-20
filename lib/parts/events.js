'use strict';

// Game events by the game's own names, through onGameEvent.
const { LIMITS, GAME, names } = require('./base.js');
const EVENT_RE = /^[A-Z][A-Za-z0-9]{0,58}Event$/;

module.exports = {
  id: 'events', field: 'events', from: 'hooks', file: GAME.events, tier: 'stable',
  EVENT_RE,
  read: (v, c) => names(v, c, { max: LIMITS.events, what: 'game event names', each: 'event', ok: (e) => EVENT_RE.test(e), no: 'is not a game event name (e.g. BowlingStartEvent)' }),
  says: (r) => `game events: ${r.events.join(', ')}`,
  player: 'hear match moments (deliveries, boundaries, wickets)',
  review: 'onGameEvent keeps no game object (event, gamers, players) after it returns, only numbers and text',
  schema: { type: 'array', minItems: 1, maxItems: LIMITS.events, uniqueItems: true, items: { type: 'string', pattern: EVENT_RE.source } },
};
