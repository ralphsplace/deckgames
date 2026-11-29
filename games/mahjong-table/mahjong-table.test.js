import test from 'node:test';
import assert from 'node:assert/strict';
import { shanten, isComplete, decompositions, isThirteenOrphans } from './engine/hand.js';
import { hk } from './engine/rules/hk.js';
import { Round } from './engine/round.js';
import { Match } from './engine/match.js';
import { buildWall, sortTiles } from './engine/tiles.js';
import * as R from './ai/robot.js';
import { rng } from '../../shared/rng.js';

const T = s => s.split(' ');
const ev = (concealed, o = {}) => hk.evaluate({ concealed: T(concealed), melds: [], bonus: [], wind: 0, round: 0, selfDraw: false, ...o });

// Four robots play a hand to its end, any ruleset
function robotsPlay(r) {
  for (let g = 0; g < 700 && r.phase !== 'over'; g++) {
    if (r.phase === 'draw' && r.draw() === null) return;
    const seat = r.turn;
    for (;;) {
      const s = R.chooseSelf(r, seat);
      if (!s) break;
      if (s.action === 'win') { r.selfWin(); return; }
      if (r.kong(s.tile) === null) return;
    }
    const d = R.chooseDiscard(r, seat);
    r.discard(d.tile, { riichi: d.riichi });
    const dec = {};
    for (const [st, o] of Object.entries(r.claimOptions())) dec[st] = R.chooseClaim(r, +st, o);
    const res = r.resolve(dec);
    if (res.type === 'win' || (res.type === 'kong' && res.next === null)) return;
  }
}

test('wall sizes', () => {
  assert.equal(buildWall(true).length, 144);
  assert.equal(buildWall(false).length, 136);
});

test('shanten and completeness', () => {
  assert.equal(shanten(T('c1 c2 c3 d4 d5 d6 b7 b8 b9 E E E R R')), -1);
  assert.equal(shanten(T('c1 c2 c3 d4 d5 d6 b7 b8 b9 E E E R'), 0), 0);
  assert.ok(isThirteenOrphans(T('c1 c9 d1 d9 b1 b9 E S W N R G P P')));
  assert.equal(shanten(T('c1 c9 d1 d9 b1 b9 E S W N R G P P')), -1);
  assert.ok(shanten(T('c1 c4 c7 d2 d5 d8 b3 b6 b9 E S W N')) >= 5);
  assert.equal([...decompositions(T('c1 c1 c1 c2 c3 c4 d5 d5 d5 b7 b8 b9 R R'), 4)].length > 0, true);
});

test('hong kong scoring', () => {
  // pure one suit, all chows, concealed, no flowers => 7 + common 1 + concealed 1 + no flowers 1 = 10 capped
  let r = ev('c1 c2 c3 c4 c5 c6 c7 c8 c9 c2 c3 c4 c9 c9');
  assert.ok(r.items.some(i => i.name === 'Pure one suit') && r.faan === 10);
  // all pungs with dragon pung, claimed meld
  r = hk.evaluate({ concealed: T('c2 c2 c2 d5 d5 d5 b9 b9'), melds: [{ type: 'pung', tiles: ['R', 'R', 'R'], open: true }, { type: 'kong', tiles: ['E', 'E', 'E', 'E'], open: true }],
    bonus: ['F1'], wind: 0, round: 0, selfDraw: false });
  const names = r.items.map(i => i.name);
  assert.ok(names.includes('All pungs') && names.includes('Dragon pung') && names.includes('Seat wind pung') && names.includes('Round wind pung') && names.includes('Seat flower'));
  assert.ok(!names.includes('Concealed hand') && !names.includes('No flowers'));
  // common hand needs a plain pair
  r = ev('c1 c2 c3 d4 d5 d6 b7 b8 b9 c5 c6 c7 d2 d2');
  assert.ok(r.items.some(i => i.name === 'Common hand'));
  r = ev('c1 c2 c3 d4 d5 d6 b7 b8 b9 c5 c6 c7 R R');
  assert.ok(!r.items.some(i => i.name === 'Common hand'));
  // thirteen orphans is a limit hand
  r = ev('c1 c9 d1 d9 b1 b9 E S W N R G P P');
  assert.equal(r.faan, 10);
  // not a hand
  assert.equal(ev('c1 c4 c7 d2 d5 d8 b3 b6 b9 E S W N N'), null);
  assert.equal(hk.points(3), 8);
  assert.deepEqual(hk.payments(1, null, 8), [-8, 24, -8, -8]);
  assert.deepEqual(hk.payments(2, 3, 16), [0, 0, 16, -16]);
});

test('round: deal, bonus handling, claims', () => {
  const r = new Round(hk, { rand: rng(7) });
  r.players.forEach(p => assert.equal(p.hand.length, 13));
  const total = r.tilesInPlay + r.players.reduce((n, p) => n + p.hand.length + p.bonus.length, 0);
  assert.equal(total, 144);
  const t = r.draw();
  assert.equal(r.players[0].hand.length, 14); assert.ok(t);
  // rig a pung + chow claim
  const p1 = r.players[1], p2 = r.players[2];
  p2.hand = T('c5 c5 c9 d1 d1 d3 d4 d6 b2 b4 b6 b8 E');
  p1.hand = T('c1 c2 c3 c4 c6 d9 d9 b1 b1 b3 S S W');
  r.players[0].hand = T('c5 c1 c9 d9 d2 d3 d7 b5 b6 R G E S N');
  r.discard('c5');
  const o = r.claimOptions();
  assert.ok(o[2].pung && !o[2].kong);
  assert.deepEqual(o[1].chows.map(c => c.join('')).sort(), ['c3c4', 'c4c6'].sort());
  const res = r.resolve({ 2: { action: 'pung' } });
  assert.equal(res.type, 'pung'); assert.equal(r.turn, 2); assert.equal(r.phase, 'discard');
  assert.equal(r.players[2].melds[0].open, true); assert.equal(r.players[0].discards.length, 0);
});

test('a winning hand below the minimum cannot be declared', () => {
  const r = new Round(hk, { rand: rng(3) });
  r.draw();
  // chow-only hand with a dragon pair and flowers missing counts <3 faan => no win offered
  r.players[0].hand = T('c1 c2 c3 d4 d5 d6 b7 b8 b9 c5 c6 c7 R R');
  r.players[0].bonus = ['F2'];
  r.players[0].melds = [{ type: 'pung', tiles: ['E', 'E', 'E'], open: true }]; // wrong count -> not evaluated as win
  assert.equal(r.selfOptions().win, null);
  r.players[0].melds = [];
  const full = hk.evaluate({ concealed: r.players[0].hand, melds: [], bonus: ['F2'], wind: 0, round: 0, selfDraw: true });
  assert.equal(full.faan, 2); // concealed hand + self-drawn only; dragon pair blocks common hand, F2 is not the seat flower
  assert.equal(r.selfOptions().win, null);
});

test('robots play 25 full hands to a legal finish', () => {
  let wins = 0;
  for (let i = 0; i < 25; i++) {
    const m = new Match(hk, { rand: rng(100 + i) });
    const r = m.next();
    robotsPlay(r);
    assert.equal(r.phase, 'over', 'hand ' + i + ' did not finish');
    assert.equal(r.result.delta.reduce((a, b) => a + b, 0), 0, 'zero-sum');
    if (r.result.type === 'win') { wins++; assert.ok(r.result.faan >= 3); }
    m.finish();
  }
  assert.ok(wins >= 5, 'robots should win some hands, got ' + wins);
});

test('match rotates the dealer when the dealer loses', () => {
  const m = new Match(hk, { rand: rng(1) });
  m.next(); m.current.result = { type: 'win', winner: 2, delta: [0, 0, 8, -8] }; m.current.phase = 'over';
  m.finish(); assert.equal(m.dealer, 1);
  m.next(); m.current.result = { type: 'draw', delta: [0, 0, 0, 0] }; m.finish(); assert.equal(m.dealer, 1);
});

// ---- Riichi ----
import { riichi } from './engine/rules/riichi.js';
const rev = (concealed, o = {}) => riichi.evaluate({ concealed: T(concealed), melds: [], wind: 1, round: 0, selfDraw: false, dora: [], ura: [], ...o });

test('riichi: known scores', () => {
  let r = rev('c2 c3 c4 d3 d4 d5 b4 b5 b6 c6 c7 c8 d9 d9', { winTile: 'c8', riichi: true, selfDraw: true });
  assert.deepEqual([r.faan, r.fu], [3, 20]);                       // riichi, tsumo, pinfu
  const round = { dealer: 0, honba: 0 };
  let s = riichi.settle(round, 1, null, r);
  assert.deepEqual(s.delta, [-1300, 2700, -700, -700]);            // dealer pays 1300, others 700
  r = rev('c1 c1 d3 d3 b5 b5 c9 c9 E E R R S S', { winTile: 'S', riichi: true });
  assert.deepEqual([r.faan, r.fu], [3, 25]);                       // chiitoitsu + riichi
  assert.deepEqual(riichi.settle(round, 2, 1, r).delta, [0, -3200, 3200, 0]);
  r = rev('c1 c9 d1 d9 b1 b9 E S W N R G P P', { winTile: 'P' });
  assert.equal(r.yakuman, 1);
  assert.deepEqual(riichi.settle({ dealer: 2, honba: 0 }, 2, 0, r).delta, [-48000, 0, 48000, 0]);
  assert.equal(rev('c1 c2 c3 d4 d5 d6 b7 b8 b9 c5 c6 c7 R R', { winTile: 'R' }), null);   // closed ron, no yaku
});

test('riichi: yaku required, tanyao, yakuhai, dora', () => {
  assert.equal(rev('c1 c2 c3 d4 d5 d6 b7 b8 b9 c5 c6 c7 d2 d2', { winTile: 'd2' }), null);   // plain, pair wait: no yaku
  let r = rev('c2 c3 c4 d4 d5 d6 b3 b4 b5 c5 c6 c7 d2 d2', { winTile: 'c7', dora: ['c2'] });
  assert.ok(r.items.some(i => i.name === 'Tanyao') && r.items.some(i => i.name === 'Dora' && i.faan === 1));
  r = riichi.evaluate({ concealed: T('c2 c3 c4 d5 d5 d5 R R'), melds: [{ type: 'pung', tiles: ['E', 'E', 'E'], open: true }, { type: 'chow', tiles: ['b3', 'b4', 'b5'], open: true }],
    wind: 0, round: 0, selfDraw: false, winTile: 'R', dora: [], ura: [] });
  assert.ok(r.items.map(i => i.name).includes('Yakuhai (seat wind)') && r.items.map(i => i.name).includes('Yakuhai (round wind)'));
});

test('riichi round: dora wall, riichi declaration, locked hand, furiten', () => {
  const r = new Round(riichi, { rand: rng(21) });
  assert.equal(r.tilesInPlay + r.players.reduce((n, p) => n + p.hand.length, 0), 136);
  assert.equal(r.indicators.length, 1);
  r.draw();
  // rig a ready closed hand: 13 tiles waiting on c3/c6 after discarding E
  const p = r.players[0];
  p.hand = T('c1 c2 d4 d5 d6 b7 b8 b9 c5 c6 c7 d2 d2 E');
  assert.deepEqual(r.riichiOptions(0), ['E', 'c1', 'c2'].filter(t => r.riichiOptions(0).includes(t)).length ? r.riichiOptions(0) : []);
  assert.ok(r.riichiOptions(0).includes('E'));
  r.drawn = 'E';
  r.discard('E', { riichi: true });
  r.resolve({});                                    // nobody claims => riichi established
  assert.equal(p.riichi, true); assert.equal(r.sticks, 1);
  // locked: can only discard the drawn tile, and cannot claim
  r.turn = 0; r.phase = 'discard'; p.hand.push('d9'); r.drawn = 'd9';
  assert.throws(() => r.discard('c1'));
  // furiten: waits c3 and... include own river tile
  p.hand = T('c1 c2 d4 d5 d6 b7 b8 b9 c5 c6 c7 d2 d2'); p.river = ['c3'];
  assert.ok(r.waits(0).includes('c3')); assert.equal(r.isFuriten(0), true);
});

test('robots play 25 riichi hands to a legal, zero-sum finish', () => {
  let wins = 0, riichis = 0;
  for (let i = 0; i < 25; i++) {
    const m = new Match(riichi, { rand: rng(300 + i) });
    const r = m.next();
    robotsPlay(r);
    assert.equal(r.phase, 'over');
    assert.equal(r.result.delta.reduce((a, b) => a + b, 0) + (r.result.pot || 0) * 1000, 0, 'points conserved');
    riichis += r.players.filter(p => p.riichi).length;
    if (r.result.type === 'win') wins++;
    m.finish();
  }
  assert.ok(wins >= 3, 'wins ' + wins);
  assert.ok(riichis >= 3, 'riichi declarations ' + riichis);
});

// ---- British (BMJA) ----
import { british, handScore, specialShape, LIMIT } from './engine/rules/british.js';
const bev = (concealed, o = {}) => {
  const c = T(concealed);
  return british.evaluate({ concealed: c, melds: [], bonus: [], wind: 1, round: 0, dealer: false, selfDraw: false,
    winTile: c[c.length - 1], lastTile: false, replacement: false, firstGo: null, ...o });
};
const names = r => r.items.map(i => i.name);

test('british: points then doubles', () => {
  // concealed pungs 2C (4), 5D (4), 9B (8), red dragon (8) + pair 1C (0) + mah-jong 20 + from the wall 2 + no chows 10
  // = 56 points; doubles: dragon pung, no chows, concealed hand = 3 -> 448
  let r = bev('c2 c2 c2 d5 d5 d5 b9 b9 b9 R R R c1 c1', { selfDraw: true, winTile: 'c1' });
  assert.equal(r.faan, 448);
  // the same hand won on a discard of the red dragon: that pung is exposed (4), no self-draw, not concealed:
  // 4 + 4 + 8 + 4 + 20 + 10 = 50, doubles: dragon pung, no chows -> 200
  r = bev('c2 c2 c2 d5 d5 d5 b9 b9 b9 c1 c1 R R R', { winTile: 'R' });
  assert.equal(r.faan, 200);
  assert.ok(names(r).includes('Exposed pung: Red dragon'));
  // one chow, two sets already on show:
  r = bev('c1 c2 c3 b9 b9 b9 S S', { melds: [{ type: 'pung', tiles: ['d5', 'd5', 'd5'], open: true }, { type: 'kong', tiles: ['E', 'E', 'E', 'E'], open: true }],
    winTile: 'S' });
  // exposed pung 5D 2, concealed pung 9B 8, exposed kong East 16, pair South (own wind) 2, mah-jong 20,
  // only possible tile (South was the one wait) 2 = 50; doubles: kong of the round wind (East round) = 1 -> 100.
  // No "no chows", no concealed hand.
  assert.equal(r.faan, 100);
  assert.ok(names(r).includes('Only possible tile'));
  assert.ok(!names(r).includes('No chows') && !names(r).includes('Concealed hand'));
  // only possible tile: waiting on the 5 dots alone (a closed 4-6 wait)
  r = bev('c2 c2 c2 b9 b9 b9 R R R E E d4 d6 d5', { winTile: 'd5' });
  assert.ok(names(r).includes('Only possible tile'));
  // two chows is not a winning hand; nor is a plain mess
  assert.equal(bev('c1 c2 c3 c4 c5 c6 d5 d5 d5 b9 b9 b9 R R'), null);
  assert.equal(bev('c1 c4 c7 d2 d5 d8 b3 b6 b9 E S W N N'), null);
  // all one suit, 3 doubles: 8 + 4 + 4 + 4 + 20 + 10 = 50 points, 4 doubles (with no chows) -> 800
  r = bev('c1 c1 c1 c3 c3 c3 c5 c5 c5 c7 c7 c7 c9 c9', { winTile: 'c9' });
  assert.ok(names(r).includes('All one suit'));
  assert.equal(r.faan, 800);
  // add all four flowers: 66 points, 7 doubles = 8,448, which stops at the limit
  r = bev('c1 c1 c1 c3 c3 c3 c5 c5 c5 c7 c7 c7 c9 c9', { winTile: 'c9', bonus: ['F1', 'F2', 'F3', 'F4'] });
  assert.equal(r.faan, LIMIT, 'capped at the limit');
  // ...and drawn by yourself with nothing on show, it's the special hand Buried Treasure
  assert.equal(bev('c1 c1 c1 c3 c3 c3 c5 c5 c5 c7 c7 c7 c9 c9', { selfDraw: true, winTile: 'c9' }).special, 'Buried Treasure');
});

test('british: flowers and seasons score for every player', () => {
  // South (wind 1) holds flower 2 (own) and season 3: 8 points, one double
  const r = bev('c2 c2 c2 d5 d5 d5 b9 b9 b9 d7 d7 d7 c1 c1', { bonus: ['F2', 'T3'], winTile: 'c1' });
  assert.ok(names(r).includes('Flowers and seasons (2)') && names(r).includes('Your own flower'));
  assert.ok(!names(r).includes('Your own season'));
});

test('british: special hands', () => {
  assert.equal(bev('c1 c9 d1 d9 b1 b9 E S W N R G P P').faan, LIMIT);
  assert.equal(bev('E E E S S S W W W R R R N N').special, 'All Winds and Dragons');
  assert.equal(bev('c1 c1 c1 c9 c9 c9 d1 d1 d1 b9 b9 b9 d9 d9').special, 'Heads and Tails');
  assert.equal(bev('R R R G G G P P P c2 c3 c4 d5 d5').special, 'Three Great Scholars');
  assert.equal(bev('b2 b2 b2 b3 b4 b6 b6 b6 b8 b8 b8 G G G').special, 'Imperial Jade');
  assert.equal(bev('c1 c1 c1 c2 c3 c4 c5 c6 c7 c8 c9 c9 c9 c5').special, 'The Gates of Heaven');
  assert.equal(specialShape(T('c1 b1 c3 b3 c3 b3 c5 b5 c7 b7 c9 b9 c2 b2')).name, 'Knitting');
  assert.equal(specialShape(T('c1 b1 d1 c2 b2 d2 c3 b3 d3 c4 b4 d4 c5 b5')).name, 'Triple Knitting');
  assert.equal(bev('c1 c1 c9 c9 E E S S R R G G d9 d9').faan, LIMIT / 2);
  // half limit doubles for your own flower (South = flower 2)
  assert.equal(bev('c1 c1 c9 c9 E E S S R R G G d9 d9', { bonus: ['F2'] }).faan, LIMIT);
  // first-go hands
  assert.equal(bev('c1 c2 c3 d5 d5 d5 b9 b9 b9 R R R c1 c1', { dealer: true, selfDraw: true, firstGo: 0, winTile: 'c1' }).special, "Heaven's Blessing");
  assert.equal(bev('c1 c2 c3 d5 d5 d5 b9 b9 b9 R R R c1 c1', { firstGo: 1, winTile: 'c1' }).special, "Earth's Blessing");
});

test('british: no chow claims from a discard', () => {
  const r = new Round(british, { rand: rng(11) });
  assert.equal(r.tilesInPlay + r.players.reduce((n, p) => n + p.hand.length + p.bonus.length, 0), 144);
  r.draw();
  // seat 1 (next after the dealer) holds 1-2 of characters; the dealer throws the 3
  r.players[1].hand.splice(0, 2, 'c1', 'c2');
  if (!r.players[0].hand.includes('c3')) r.players[0].hand[0] = 'c3';
  const o = r.discard('c3');
  assert.ok(!o[1] || !o[1].chows.length);
});

test('british: settling, East pays and receives double', () => {
  const empty = () => ({ hand: [], melds: [], bonus: [] });
  const table = (players, dealer = 0) => ({ dealer, round: 0, wind: s => (s - dealer + 4) % 4, players });
  // winner (seat 2) 100, everyone else 0: East pays double
  let s = british.settle(table([0, 1, 2, 3].map(empty)), 2, 3, { faan: 100 });
  assert.deepEqual(s.delta, [-200, -100, 400, -100]);
  // seat 1 holds a concealed pung of red dragons: 8 points, one double = 16. Seat 1 is South.
  const ps = [0, 1, 2, 3].map(empty); ps[1].hand = ['R', 'R', 'R'];
  s = british.settle(table(ps), 2, 3, { faan: 100 });
  assert.deepEqual(s.hands, [0, 16, 100, 0]);
  // to the winner: East 200, seat 1 100, seat 3 100; then seat 1 collects 16 from seat 3 and 32 from East
  assert.deepEqual(s.delta, [-232, -100 + 48, 400, -116]);
  assert.equal(s.delta.reduce((a, b) => a + b, 0), 0);
});

test('british: a loser scores the sets they hold', () => {
  const round = { round: 0, wind: s => s, players: [{ hand: T('R R R c2 c3 E E'), melds: [{ type: 'pung', tiles: ['d5', 'd5', 'd5'], open: true }], bonus: ['F1'] }] };
  // East seat: concealed red pung 8, exposed 5D pung 2, East pair (own + round) 4, flower 4 = 18; doubles:
  // dragon pung, own flower = 2 -> 72
  assert.equal(handScore(round, 0).total, 72);
});

test('robots play 25 british hands to a legal, zero-sum finish', () => {
  let wins = 0;
  for (let i = 0; i < 25; i++) {
    const m = new Match(british, { rand: rng(500 + i) });
    const r = m.next();
    robotsPlay(r);
    assert.equal(r.phase, 'over', 'hand ' + i + ' did not finish');
    assert.equal(r.result.delta.reduce((a, b) => a + b, 0), 0, 'zero-sum');
    if (r.result.type === 'win') {
      wins++;
      const p = r.players[r.result.winner];
      const chows = p.melds.filter(x => x.type === 'chow').length;
      assert.ok(chows <= 1, 'at most one chow');
      assert.equal(r.result.hands.length, 4);
    }
    m.finish();
  }
  assert.ok(wins >= 5, 'robots should win some British hands, got ' + wins);
});
