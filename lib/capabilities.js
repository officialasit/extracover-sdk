'use strict';

// Feature capabilities (docs/rules/FEATURES.md → "Capabilities").
//
// A feature is a small core (hooks into named game functions) plus the
// capabilities it opts into. Each capability is owned by Extra Cover (the
// host code that does the risky part), has a stand-in in the SDK's mocks, a
// line players read before installing, and a note for the signing review.
//
// A recipe may list what it uses in `needs` (the SDK writes it). Extra Cover
// checks that list FIRST, so a feature made for a newer Extra Cover is
// refused as "needs a newer Extra Cover" rather than as a damaged recipe; and
// the list must match what the recipe actually uses.
//
// The SDK keeps an identical copy of this list (lib/capabilities.js);
// tools/feature-sdk-compat-test.js holds the two equal.

const CAPABILITIES = Object.freeze([
  // id, what a player reads ("This feature can: ..."), what the review checks
  { id: 'changes-play', player: 'change what the game does', review: 'prefix/postfix hooks: read every answer they give' },
  { id: 'holds', player: 'hold the game in a step for a few seconds', review: 'each hold: what the player sees meanwhile, that it lets go by itself long before its max, and that the held function only waits (nothing else in the game needs it to run)' },
  { id: 'lines', player: 'change what the game does inside its functions', review: 'every line hook: the locals it gets, every answer M.line gives, and each canReturn (it ends the game function early)' },
  { id: 'writes', player: 'change values inside the game that it lists', review: 'every declared field: what it sets, and that it goes through ctx.game.set' },
  { id: 'imports', player: "use more of the game's own code", review: 'each game module it imports: what it calls there' },
  { id: 'anywhere', player: 'also run in online, ranked and co-op matches', review: 'runsIn "anywhere": confirm it cannot change play' },
  { id: 'outside-matches', player: 'run in menus, while a match is set up, and in online, ranked and co-op matches', review: 'each hook marked runsIn "anywhere" runs in every mode: confirm it checks ctx.offline before changing play, and changes nothing in online, ranked or co-op matches' },
  { id: 'tune', player: "change how the game looks (lighting, weather visuals, menu labels)", review: 'every tuned value: it applies in every mode, online included, so it must only change looks' },
  { id: 'events', player: 'hear match moments (deliveries, boundaries, wickets)', review: 'onGameEvent keeps no game object after it returns' },
  // moments by name (features/moments.js): onMoment gets nothing from the game
  { id: 'moments', player: 'hear match moments (deliveries, boundaries, wickets)', review: 'what it does at each moment is plain to the player (it gets no game object, so it can keep none)' },
  { id: 'overlay', player: 'draw on screen during matches', review: 'stays small, readable and clear of the score bar' },
  { id: 'images', player: 'show pictures on screen during matches', review: 'every picture it shows: the game\'s own UI textures by name, or pictures it made; nothing that passes for the game\'s own screens or adverts' },
  { id: 'match', player: 'read the score and the players in the middle', review: 'copes with any value of ctx.match.get() being nil (a game update can move one)' },
  { id: 'players', player: 'see who is on the field, where they stand and where the ball is', review: 'copes with nobody on the field and with any value being nil; what it shows gives no unfair help a player would object to' },
  { id: 'camera', player: 'move the camera for a few seconds between balls', review: 'each shot: short, off the players and stands, never in place of a scene the game is showing (the host allows it only while the ball is dead)' },
  { id: 'time', player: 'slow the game down for a few seconds between balls', review: 'when it slows the game and for how long (the host allows it only while the ball is dead, and always puts the speed back)' },
  { id: 'input', player: 'react to keys or controller buttons you press during matches', review: 'each key or button it names: what it does is plain to the player, and it does not get in the way of the game\'s own use of that button' },
  // the D-pad and the sticks; no line of its own for the
  // player ('input' says it), only so an older Extra Cover asks for an update
  { id: 'pad', player: null, review: 'each D-pad direction, stick or trigger it reads: it does not fight the game\'s own use of it (the left stick moves players, the right stick aims shots and spin)' },
  { id: 'ui', player: "change the game's interface", review: "read every UI edit's text" },
  { id: 'props', player: "show its own values on the game's screens", review: 'what it puts in each property is short and plain' },
  { id: 'pictures', player: 'make pictures to show on screen', review: 'what it renders or reads back, and that it frees what it makes' },
  { id: 'sound', player: "play the game's own sounds", review: 'never over commentary, never every frame' },
  { id: 'controls', player: 'have settings you can change', review: 'the code is safe at every value a control allows' },
  { id: 'menu', player: "add a page with its settings to the game's pause menu", review: 'onSettings copes with a change at any moment of a match, not only between matches' },
  // a text box or colour picker among its controls; no line of its own for
  // the player ('controls' says it), only so an older Extra Cover asks for an update
  { id: 'text-controls', player: null, review: 'text a player types reaches the code: it is shown or compared, never used as code, a path or a pattern' },
  { id: 'store', player: 'remember a few values between sessions', review: 'nothing personal; copes with any value read back' },
  { id: 'files', player: 'keep files in its own folder', review: 'nothing personal; copes with any file read back (players can edit them)' },
  { id: 'data', player: 'bring its own data files', review: 'read every data file: no game content, nothing personal' },
  { id: 'own-sounds', player: 'play its own sounds in matches (in place of the local multiplayer side-swap sounds)', review: 'listen to every sound: short, not too loud, never over commentary, nothing that passes for one of the game\'s own announcements' },
  { id: 'debug', player: 'show a debug panel while developer mode is on', review: 'nothing in its debug rows a player should not see (it shows only in developer mode)' },
  { id: 'fast', player: 'run its code at full speed', review: 'every loop is bounded and no call can run long: Extra Cover cannot stop a runaway loop in code the JIT compiles' },
]);
const IDS = Object.freeze(CAPABILITIES.map((c) => c.id));
const KNOWN = new Set(IDS);

// What a validated recipe uses, in the list's order.
function of(recipe) {
  if (!recipe || typeof recipe !== 'object') return [];
  const hooks = [recipe, ...(recipe.more || [])].flatMap((p) => p.hooks || []);
  const lineHooks = [recipe, ...(recipe.more || [])].flatMap((p) => p.lines || []);
  const used = {
    'changes-play': hooks.some((h) => h.call === 'prefix' || h.call === 'postfix'),
    holds: hooks.some((h) => h.call === 'hold'),
    lines: lineHooks.length > 0,
    writes: Array.isArray(recipe.writes) && recipe.writes.length > 0,
    imports: Array.isArray(recipe.imports) && recipe.imports.length > 0,
    anywhere: recipe.runsIn === 'anywhere',
    'outside-matches': hooks.some((h) => h.runsIn === 'anywhere') || lineHooks.some((l) => l.runsIn === 'anywhere'),
    tune: Array.isArray(recipe.tune) && recipe.tune.length > 0,
    events: Array.isArray(recipe.events) && recipe.events.length > 0,
    moments: Array.isArray(recipe.moments) && recipe.moments.length > 0,
    overlay: recipe.overlay === true,
    images: recipe.images === true,
    input: Array.isArray(recipe.input) && recipe.input.length > 0,
    pad: Array.isArray(recipe.input) && recipe.input.some((k) => /^(dpad-|[lr]joy-)/.test(k)),
    match: recipe.match === true,
    players: recipe.players === true,
    camera: recipe.camera === true,
    time: recipe.time === true,
    ui: Array.isArray(recipe.ui) && recipe.ui.length > 0,
    props: Array.isArray(recipe.props) && recipe.props.length > 0,
    pictures: recipe.pictures === true,
    sound: recipe.sound === true,
    controls: !!recipe.controls && Object.keys(recipe.controls).length > 0,
    'text-controls': !!recipe.controls && Object.values(recipe.controls).some((c) => c && (c.type === 'text' || c.type === 'colour')),
    menu: typeof recipe.menu === 'string',
    store: recipe.store === true,
    files: recipe.files === true,
    data: !!recipe.data && Object.keys(recipe.data).length > 0,
    fast: recipe.fast === true,
    debug: recipe.debug === true,
    'own-sounds': !!recipe.sounds && Object.keys(recipe.sounds).length > 0,
  };
  return IDS.filter((id) => used[id]);
}

// How proven each capability is (the SDK's docs/COMPATIBILITY.md, "How proven
// each part is"): stable = seen working in a real match; experimental = built
// and tested without the game, not yet seen (or seen only in part); developer
// = developer-mode tools, never in a signed feature's use. A capability moves
// to stable only when the in-game checklist records it seen.
const TIER = Object.freeze({
  'changes-play': 'stable', lines: 'stable', writes: 'experimental', imports: 'stable',
  anywhere: 'experimental', 'outside-matches': 'experimental', tune: 'experimental',
  events: 'stable', overlay: 'stable', images: 'stable', match: 'stable', input: 'stable',
  ui: 'stable', props: 'stable', pictures: 'stable', sound: 'experimental',
  controls: 'stable', 'text-controls': 'stable', store: 'stable', files: 'stable',
  data: 'stable', 'own-sounds': 'stable', debug: 'developer', fast: 'experimental',
  players: 'experimental', menu: 'stable', camera: 'stable', time: 'stable', pad: 'stable', moments: 'stable', holds: 'stable',
});
const tierOf = (id) => TIER[id] || 'experimental';
// What a recipe uses, by tier: { stable: [...], experimental: [...], developer: [...] }
function tiers(recipe) {
  const out = { stable: [], experimental: [], developer: [] };
  for (const id of of(recipe)) out[tierOf(id)].push(id);
  return out;
}

// What a player reads before installing: one line each, in the list's order.
const forPlayer = (recipe) => [...new Set(of(recipe).map((id) => CAPABILITIES.find((c) => c.id === id).player).filter(Boolean))];
// What the signing review is reminded to check.
const forReview = (recipe) => of(recipe).map((id) => { const c = CAPABILITIES.find((x) => x.id === id); return `${c.id}: ${c.review}`; });

// `needs` as a recipe carries it: names it does not know (a newer feature),
// or null when the list is well formed.
function unknownNeeds(needs) {
  if (!Array.isArray(needs)) return null;
  const unknown = needs.filter((n) => typeof n !== 'string' || !KNOWN.has(n)).map((n) => String(n).slice(0, 32));
  return unknown.length ? unknown : null;
}

module.exports = { CAPABILITIES, IDS, KNOWN, TIER, tierOf, tiers, of, forPlayer, forReview, unknownNeeds };
