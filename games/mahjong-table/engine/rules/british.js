// British Mah-Jong (British Mah-Jong Association style). 144 tiles with flowers and seasons.
// - A winning hand may hold at most one chow, and a chow can't be claimed from a discard except to go mah-jong.
// - Every player's hand scores: points for sets, pairs and bonus tiles, then doubled once per "double", up to the limit.
//   The winner also gets points and doubles for going out. Special hands score the limit or half the limit.
// - Settling: everyone pays the winner the winner's score; the other three then pay each other the differences.
//   East (the dealer) pays and receives double.
// Not yet: robbing the kong, the goulash after a drawn hand, the Wriggling Snake and Twofold Fortune.
import { decompositions, isThirteenOrphans, toCounts, shanten } from '../hand.js';
import { TYPES, isSuited, isHonor, isTerminal, DRAGONS, WINDS, suitOf, rankOf, tileName } from '../tiles.js';

export const LIMIT = 1000;
const major = t => isHonor(t) || isTerminal(t);
const GREEN = new Set(['b2', 'b3', 'b4', 'b6', 'b8', 'G']);

export const british = {
  id: 'british',
  name: 'British (BMJA)',
  guide: 'british.html',  // its page in guide/
  unit: 'points',
  bonusTiles: true,
  minScore: 0,              // any complete hand may go mah-jong
  limit: LIMIT,
  shape: { chows: 1 },      // at most one chow in a hand
  chowClaims: false,        // a discard can be taken for a chow only to go mah-jong (that's a win claim)

  // ctx: { concealed (incl. winning tile), melds, bonus, wind, round, dealer, selfDraw, winTile, lastTile, replacement, firstGo }
  // Returns { faan: the hand's score, limit, items: [{ name, show }] } or null if it isn't a winning hand.
  evaluate(ctx) {
    let best = null;
    const consider = r => { if (r && (!best || r.faan > best.faan)) best = r; };
    if (!ctx.melds.length && ctx.concealed.length === 14) consider(special(ctx, specialShape(ctx.concealed)));
    const meldChows = ctx.melds.filter(m => m.type === 'chow').length;
    let only = null;   // "only possible tile", worked out once if some decomposition needs it
    for (const d of decompositions(ctx.concealed, 4 - ctx.melds.length)) {
      if (meldChows + d.sets.filter(s => s.type === 'chow').length > 1) continue;
      for (const sets of placings(d, ctx)) {
        const all = [...ctx.melds.map(m => ({ type: m.type, tiles: m.tiles, concealed: !m.open })), ...sets];
        const sp = specialSets(ctx, all, d.pair);
        if (sp) { consider(special(ctx, sp)); continue; }
        if (only === null) only = onlyTile(ctx, meldChows);
        consider(winnerScore(ctx, all, d.pair, only));
      }
    }
    return best;
  },

  settle(round, winner, discarder, r) {
    const hands = [0, 1, 2, 3].map(s => (s === winner ? r.faan : handScore(round, s).total));
    const delta = [0, 0, 0, 0];
    const pay = (from, to, amount) => {
      const x = amount * (from === round.dealer || to === round.dealer ? 2 : 1);
      delta[from] -= x; delta[to] += x;
    };
    for (let s = 0; s < 4; s++) if (s !== winner) pay(s, winner, hands[winner]);
    const losers = [0, 1, 2, 3].filter(s => s !== winner);
    for (let a = 0; a < 3; a++) for (let b = a + 1; b < 3; b++) {
      const i = losers[a], j = losers[b], diff = hands[i] - hands[j];
      if (diff > 0) pay(j, i, diff); else if (diff < 0) pay(i, j, -diff);
    }
    return { points: delta[winner], delta, hands };
  },
};

// A hand that didn't win scores what's on show and what's complete in it: its sets, its pair, its flowers and seasons.
export function handScore(round, seat) {
  const p = round.players[seat], wind = round.wind(seat);
  const sets = p.melds.map(m => ({ type: m.type, tiles: m.tiles, concealed: !m.open }));
  const c = toCounts(p.hand), pairs = [];
  TYPES.forEach((t, i) => { if (c[i] >= 3) sets.push({ type: 'pung', tiles: [t, t, t], concealed: true }); });
  const ctx = { wind, round: round.round, bonus: p.bonus };
  TYPES.forEach((t, i) => { if (c[i] === 2 && !pairs.length && pairValue(t, ctx)) pairs.push(t); });
  const { pts, dbl, items } = tally(sets, pairs, ctx);
  return { total: Math.min(LIMIT, pts * 2 ** dbl), items };
}

// Points and doubles every player can score. sets: [{ type, tiles, concealed }], pairs: [tile]
function tally(sets, pairs, ctx) {
  const items = [];
  let pts = 0, dbl = 0;
  const P = (name, n) => { if (n) { pts += n; items.push({ name, show: '+' + n }); } };
  const D = (name, n = 1) => { dbl += n; items.push({ name, show: n > 1 ? `${n} doubles` : 'double' }); };
  const own = WINDS[ctx.wind], prev = WINDS[ctx.round];
  for (const s of sets) {
    if (s.type === 'chow') continue;
    const t = s.tiles[0], kong = s.type === 'kong';
    P(`${s.concealed ? 'Concealed' : 'Exposed'} ${kong ? 'kong' : 'pung'}: ${tileName(t)}`,
      (kong ? 8 : 2) * (major(t) ? 2 : 1) * (s.concealed ? 2 : 1));
    if (DRAGONS.includes(t)) D(`${kong ? 'Kong' : 'Pung'} of dragons`);
    if (t === own) D(`${kong ? 'Kong' : 'Pung'} of your own wind`);
    if (t === prev) D(`${kong ? 'Kong' : 'Pung'} of the round wind`);
  }
  for (const t of pairs) P(`Pair: ${tileName(t)}`, pairValue(t, ctx));
  const flowers = ctx.bonus.filter(b => b[0] === 'F'), seasons = ctx.bonus.filter(b => b[0] === 'T');
  P(`Flowers and seasons (${ctx.bonus.length})`, 4 * ctx.bonus.length);
  if (flowers.includes('F' + (ctx.wind + 1))) D('Your own flower');
  if (seasons.includes('T' + (ctx.wind + 1))) D('Your own season');
  if (flowers.length === 4) D('All four flowers', 2);
  if (seasons.length === 4) D('All four seasons', 2);
  return { pts, dbl, items };
}
// a pair scores 2 for dragons, 2 for your own wind and 2 for the round's wind (4 if East pair in East round as East)
function pairValue(t, ctx) {
  return (DRAGONS.includes(t) ? 2 : 0) + (t === WINDS[ctx.wind] ? 2 : 0) + (t === WINDS[ctx.round] ? 2 : 0);
}

function winnerScore(ctx, sets, pair, only) {
  const { pts: p0, dbl: d0, items } = tally(sets, [pair], ctx);
  let pts = p0, dbl = d0;
  const P = (name, n) => { pts += n; items.push({ name, show: '+' + n }); };
  const D = (name, n = 1) => { dbl += n; items.push({ name, show: n > 1 ? `${n} doubles` : 'double' }); };
  P('Going mah-jong', 20);
  if (ctx.selfDraw) P('Winning tile from the wall', 2);
  if (only) P('Only possible tile', 2);
  const noChows = !sets.some(s => s.type === 'chow');
  if (noChows) { P('No chows', 10); D('No chows'); }
  if (ctx.selfDraw && !ctx.melds.some(m => m.open)) D('Concealed hand');
  const tiles = [...sets.flatMap(s => s.tiles), pair, pair];
  const suits = new Set(tiles.filter(isSuited).map(suitOf)), honours = tiles.some(isHonor);
  if (suits.size === 1 && !honours) D('All one suit', 3);
  else if (suits.size === 1) D('One suit with honours');
  if (tiles.every(major) && honours && suits.size) D('All terminals and honours');
  if (!tiles.some(major)) D('All simples');
  if (ctx.lastTile) D(ctx.selfDraw ? 'Last tile from the wall' : 'Last discard');
  if (ctx.selfDraw && ctx.replacement) D('Loose tile');
  const total = Math.min(LIMIT, pts * 2 ** dbl);
  return { faan: total, limit: total === LIMIT, points: pts, doubles: dbl, items };
}

// Where the winning tile went. Self-drawn: every set is concealed. On a discard, the set the tile completed counts as
// exposed (no difference if it completed the pair or a chow); try each place it could have gone.
function* placings(d, ctx) {
  const sets = d.sets.map(s => ({ ...s, concealed: true }));
  if (ctx.selfDraw) { yield sets; return; }
  const t = ctx.winTile;
  if (d.pair === t || sets.some(s => s.type === 'chow' && s.tiles.includes(t))) yield sets;
  const i = sets.findIndex(s => s.type === 'pung' && s.tiles[0] === t);
  if (i >= 0) yield sets.map((s, j) => (j === i ? { ...s, concealed: false } : s));
}

// true when exactly one kind of tile would have completed the hand
function onlyTile(ctx, meldChows) {
  const rest = ctx.concealed.slice();
  rest.splice(rest.indexOf(ctx.winTile), 1);
  const shape = { chows: 1 - meldChows };
  let n = 0;
  for (const t of TYPES) if (shanten([...rest, t], ctx.melds.length, shape) === -1 && ++n > 1) return false;
  return n === 1;
}

// Special hands made of sets (any decomposition): name and whether it's half the limit
function specialSets(ctx, sets, pair) {
  const tiles = [...sets.flatMap(s => s.tiles), pair, pair];
  const pungs = sets.filter(s => s.type !== 'chow'), chows = sets.length - pungs.length;
  const suited = tiles.filter(isSuited), suits = new Set(suited.map(suitOf));
  const L = name => ({ name, half: false });
  if (ctx.dealer && ctx.selfDraw && ctx.firstGo === 0) return L("Heaven's Blessing");
  if (!ctx.selfDraw && ctx.firstGo === 1) return L("Earth's Blessing");
  if (ctx.selfDraw && ctx.replacement && ctx.winTile === 'd5') return L('Gathering the Plum Blossom from the Roof');
  if (ctx.selfDraw && ctx.lastTile && ctx.winTile === 'd1') return L('Plucking the Moon from the Bottom of the Sea');
  if (!suited.length) return L('All Winds and Dragons');
  if (!chows && tiles.every(isTerminal)) return L('Heads and Tails');
  if (pungs.filter(s => WINDS.includes(s.tiles[0])).length === 4) return L('Four Blessings Hovering over the Door');
  if (pungs.filter(s => DRAGONS.includes(s.tiles[0])).length === 3) return L('Three Great Scholars');
  if (sets.filter(s => s.type === 'kong').length === 4) return L('Fourfold Plenty');
  if (tiles.every(t => GREEN.has(t))) return L('Imperial Jade');
  if (!ctx.melds.some(m => m.open) && ctx.selfDraw && !chows && suits.size === 1) return L('Buried Treasure');
  return null;
}

// Special hands that aren't four sets and a pair (14 concealed tiles)
export function specialShape(tiles) {
  if (isThirteenOrphans(tiles)) return { name: 'The Thirteen Unique Wonders', half: false };
  if (gates(tiles)) return { name: 'The Gates of Heaven', half: false };   // has several chows, so it's checked here
  const c = toCounts(tiles);
  if (tiles.every(major) && c.every(n => n % 2 === 0)) return { name: 'All Pair Honours', half: true };
  if (!tiles.every(isSuited)) return null;
  const bySuit = s => [1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => tiles.filter(t => t === s + n).length);
  const suits = [...new Set(tiles.map(suitOf))];
  if (suits.length === 2) {
    const [a, b] = suits.map(bySuit);
    if (a.every((n, i) => n === b[i])) return { name: 'Knitting', half: true };
  }
  if (suits.length === 3) {
    const [a, b, d] = suits.map(bySuit);
    let triples = 0, pairs = 0;
    for (let i = 0; i < 9; i++) {
      const m = Math.min(a[i], b[i], d[i]);
      const left = [a[i] - m, b[i] - m, d[i] - m];
      triples += m;
      const ones = left.filter(x => x === 1).length;
      if (left.some(x => x > 1) || ones === 1 || ones === 3) return null;
      if (ones === 2) pairs++;
    }
    if (triples === 4 && pairs === 1) return { name: 'Triple Knitting', half: true };
  }
  return null;
}

// 1-1-1-2-3-4-5-6-7-8-9-9-9 in one suit plus any tile of that suit
function gates(tiles) {
  if (tiles.length !== 14 || !tiles.every(isSuited) || new Set(tiles.map(suitOf)).size !== 1) return false;
  const n = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map(r => tiles.filter(t => rankOf(t) === r).length);
  return n[1] >= 3 && n[9] >= 3 && [2, 3, 4, 5, 6, 7, 8].every(r => n[r] >= 1);
}

// A special hand scores the limit (or half), and a half-limit hand is doubled for your own flower and own season.
function special(ctx, sp) {
  if (!sp) return null;
  let value = sp.half ? LIMIT / 2 : LIMIT;
  const items = [{ name: sp.name, show: sp.half ? 'half limit' : 'limit' }];
  if (sp.half) for (const [b, label] of [['F', 'Your own flower'], ['T', 'Your own season']]) {
    if (ctx.bonus.includes(b + (ctx.wind + 1))) { value *= 2; items.push({ name: label, show: 'double' }); }
  }
  value = Math.min(LIMIT, value);
  return { faan: value, limit: value === LIMIT, special: sp.name, items };
}
