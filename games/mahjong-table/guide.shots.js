// The pictures in guide/index.html. Run:  npm run shots -- mahjong-table   (see tools/guide-shots/shoot.mjs)
// Real deals from fixed seeds (?seed), robots at full speed (?fast). Where a picture needs a particular hand, ?hand
// and ?draw swap those tiles in from the wall, so every tile count stays legal.

export const viewport = { width: 1000, height: 900 };

// open a match and wait until you have something to do
async function open(page, { variant = 'hk', seed = 3, hand, draw } = {}) {
  await page.evaluate(v => { try { localStorage.setItem('deckgames.mjtable.variant', v); } catch {} }, variant);
  const q = new URLSearchParams({ fast: '', seed: String(seed) });
  if (hand) q.set('hand', hand.join(','));
  if (draw) q.set('draw', draw);
  await page.goto(page.url().split('?')[0] + '?' + q);
  await yourMove(page);
}
const yourMove = page => page.waitForFunction(() =>
  document.querySelector('#hand .tile.pick') || document.querySelector('#actions button') || document.querySelector('#over.show'));
const has = (page, text) => page.locator(`#actions button:has-text("${text}")`).count();
// your next n moves: pass on every claim, throw out the tile you drew (stops early if the hand ends)
async function playOn(page, n) {
  for (let i = 0; i < n && !(await page.locator('#over.show').count()); i++) {
    if (await has(page, 'Pass')) await page.click('#actions button:has-text("Pass")');
    else await page.click('#hand .tile.pick >> nth=-1');
    await yourMove(page);
  }
}

// Play real deals (passing, throwing out what you draw) until a robot throws out a tile you can claim with `button`
async function findClaim(page, variant, button = 'Pung') {
  for (let seed = 1; seed < 40; seed++) {
    await open(page, { variant, seed });
    for (let step = 0; step < 300; step++) {
      if (await page.locator('#over.show').count()) break;
      if (await has(page, button)) return;
      if (await has(page, 'Pass')) await page.click('#actions button:has-text("Pass")');
      else if (await page.locator('#hand .tile.pick').count()) await page.click('#hand .tile.pick >> nth=-1');
      await yourMove(page);
    }
  }
  throw new Error('no ' + button + ' claim found');
}

// A board of real game tiles (the game's own drawings) in captioned rows, in place of the table: for pictures of the
// tiles and of example hands. rows: [{ label, note?, sets: [[tile, ...], ...] }]
async function board(page, rows) {
  await page.evaluate(rows => {
    document.getElementById('app').style.display = 'none';
    const b = document.createElement('div'); b.id = 'board';
    rows.forEach((r, i) => {
      const row = document.createElement('div'); row.className = 'brow'; row.id = 'brow' + i;
      row.innerHTML = `<div class="blabel">${r.label}${r.note ? `<small>${r.note}</small>` : ''}</div>`;
      const sets = document.createElement('div'); sets.className = 'bsets';
      for (const set of r.sets) {
        const g = document.createElement('div'); g.className = 'bset';
        set.forEach(t => g.appendChild(window.deckgame.tile(t)));
        sets.appendChild(g);
      }
      row.appendChild(sets); b.appendChild(row);
    });
    document.body.appendChild(b);
  }, rows);
  await page.addStyleTag({ content: `
    #board { max-width: 980px; margin: 0 auto; padding: 12px; }
    .brow { display: flex; align-items: center; gap: 18px; padding: 10px 12px; margin-bottom: 8px;
            background: rgba(0,0,0,.2); border-radius: 8px; }
    .blabel { width: 190px; flex: none; font-size: 17px; font-weight: bold; }
    .blabel small { display: block; font-weight: normal; font-size: 14px; opacity: .85; margin-top: 2px; }
    .bsets { display: flex; flex-wrap: wrap; gap: 10px; align-items: flex-end; }
    .bset { display: flex; gap: 2px; }` });
}
const boardShot = (name, rows, variant = 'hk') => ({
  name,
  async setup(page, t) { await open(page, { variant }); await board(page, rows); await t.clip('#board', 4); },
});
const nine = s => [1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => s + n);

// the dealer's hand that wins on its first draw with three dragon pungs (3 faan in Hong Kong rules, plus self-draw)
const DRAGONS = { hand: ['R', 'R', 'R', 'G', 'G', 'G', 'P', 'P', 'P', 'b1', 'b2', 'b3', 'd5'], draw: 'd5' };
// ready (one tile from winning, waiting on c3), and the first draw doesn't help: time to declare riichi
const READY = { hand: ['c1', 'c2', 'd4', 'd5', 'd6', 'b7', 'b8', 'b9', 'c5', 'c6', 'c7', 'd2', 'd2'], draw: 'N' };
// ...and the c3 comes on the next draw: declare riichi, then win
const RIICHI_WIN = { ...READY, draw: 'N,c3' };
// British: four pungs (one of red dragons) and a 1 of characters, waiting for the second 1. The first draw (North)
// is thrown out, the second completes the hand. Seed 1: no robot claims anything in between, so the draws land.
const BRITISH = { seed: 1, hand: ['c2', 'c2', 'c2', 'd5', 'd5', 'd5', 'b9', 'b9', 'b9', 'R', 'R', 'R', 'c1'], draw: 'N,c1' };

export const shots = [
  {
    name: 'table',
    async setup(page, t) {
      await open(page);
      await playOn(page, 7);
      await page.waitForSelector('#hand .tile.drawn');
      await t.style('#mid { margin: 40px 0 !important; } #me { margin-top: 40px !important; } #app > .seat#s2 { margin-top: 40px; }');
      await t.label('#info', 'Rules, round, tiles left in the wall', { at: 'bottom', box: true, dx: 260, dy: -6 });
      await t.label('#s2 h3', 'The robots: Across, Left and Right', { at: 'top', box: true, dx: -260 });
      await t.label('#pool', 'Discards, by player; the latest has a gold edge', { at: 'top', box: true });
      await t.label('#hand .tile.drawn', 'Just drawn', { at: 'right', box: true });
      await t.label('#me h3', 'You, your seat wind, and your score', { at: 'top', box: true, dx: -200 });
      await t.clip('#app', 4);
    },
  },
  {
    name: 'discard',
    async setup(page, t) {
      await open(page);
      await t.style('#me { margin-top: 46px !important; padding-bottom: 50px !important; }');
      await t.label('#hand .tile.pick >> nth=4', 'Your turn: click a tile to throw it out', { at: 'bottom', box: true });
      await t.label('#hand .tile.drawn', 'The tile you just drew sits apart', { at: 'top', box: true, dx: -60 });
      await t.clip('#me', 14);
    },
  },
  {
    name: 'claim',
    async setup(page, t) {
      await findClaim(page, 'hk');
      await t.style('#actions { margin: 50px 0 !important; }');
      await t.label('#pool .tile.last', 'A robot threw this out', { at: 'right', box: true });
      await t.label('#actions', 'Take it to make a set, or let it go', { at: 'bottom', box: true });
      await t.hide('#s2, #s1, #s3');
      await t.clip(['#mid', '#actions', '#me'], 10);
    },
  },
  {
    name: 'win',
    async setup(page, t) {
      await open(page, DRAGONS);
      await t.style('#actions { margin: 50px 0 !important; }');
      await t.label('#actions button.win', 'A winning hand: declare it', { at: 'top', box: true });
      await t.label('#hand', 'Three pungs of dragons, a chow and a pair', { at: 'bottom', box: true });
      await t.clip(['#actions', '#me'], 10);
    },
  },
  {
    name: 'win-result',
    async setup(page, t) {
      await open(page, DRAGONS);
      await page.click('#actions button.win');
      await page.waitForSelector('#over.show');
      await t.clip('#over > div', 0);
    },
  },
  {
    name: 'riichi',
    async setup(page, t) {
      await open(page, { variant: 'riichi', ...READY });
      await t.style('#actions { margin: 50px 0 !important; }');
      await t.label('#actions button:has-text("Riichi")', 'One tile from winning? Declare riichi', { at: 'top', box: true, dx: 120 });
      await t.clip(['#actions', '#me'], 10);
    },
  },
  {
    name: 'riichi-discard',
    async setup(page, t) {
      await open(page, { variant: 'riichi', ...READY });
      await page.click('#actions button:has-text("Riichi")');
      await page.waitForSelector('#hand .tile.last');
      await t.style('#actions { margin: 50px 0 !important; } #me { padding-bottom: 50px !important; }');
      await t.label('#actions button:has-text("Cancel riichi")', 'Changed your mind?', { at: 'top', box: true, dx: 40 });
      await t.label('#hand .tile.last >> nth=0', 'Then throw out a gold-edged tile: it keeps you one away', { at: 'bottom', box: true, dx: -60 });
      await t.clip(['#actions', '#me'], 10);
    },
  },
  {
    name: 'rules',
    viewport: { width: 1000, height: 320 },
    async setup(page, t) {
      await open(page, { variant: 'riichi' });
      await page.evaluate(() => { document.getElementById('app').style.paddingTop = '60px'; });
      await t.hide('#msg, #s2, #mid, #actions, #me');
      await t.label('#variant', 'Riichi, Hong Kong or British rules', { at: 'top' });
      await t.label('#new', 'Start again', { at: 'top', dx: 60 });
      await t.label('#info', 'Riichi shows the dora indicator, honba and riichi sticks here', { at: 'bottom', box: true, dx: -40 });
      await t.clip('header', 14);
    },
  },

  // ---- the basics (guide/index.html) ----
  boardShot('tiles', [
    { label: 'Characters', note: 'a suit: 1 to 9', sets: [nine('c')] },
    { label: 'Dots', note: 'a suit: 1 to 9', sets: [nine('d')] },
    { label: 'Bamboo', note: 'a suit: 1 to 9 (the 1 is a bird)', sets: [nine('b')] },
    { label: 'Winds', note: 'East, South, West, North', sets: [['E', 'S', 'W', 'N']] },
    { label: 'Dragons', note: 'red, green, white (the blue frame)', sets: [['R', 'G', 'P']] },
    { label: 'Flowers and seasons', note: 'Hong Kong and British only; one of each', sets: [['F1', 'F2', 'F3', 'F4'], ['T1', 'T2', 'T3', 'T4']] },
  ]),
  boardShot('sets', [
    { label: 'Pung', note: 'three the same', sets: [['d5', 'd5', 'd5'], ['E', 'E', 'E']] },
    { label: 'Kong', note: 'four the same (counts as one set)', sets: [['R', 'R', 'R', 'R']] },
    { label: 'Chow', note: 'three in a row, in one suit', sets: [['b3', 'b4', 'b5'], ['c7', 'c8', 'c9']] },
    { label: 'Pair', note: 'two the same', sets: [['W', 'W'], ['c2', 'c2']] },
    { label: 'Not a chow', note: 'winds and dragons have no order; suits can’t mix', sets: [['E', 'S', 'W'], ['c3', 'd4', 'b5']] },
  ]),
  boardShot('hand', [
    { label: 'A winning hand', note: '4 sets + a pair = 14 tiles', sets: [['c1', 'c2', 'c3'], ['d5', 'd5', 'd5'], ['b9', 'b9', 'b9'], ['R', 'R', 'R'], ['E', 'E']] },
    { label: 'One tile away', note: '13 tiles: a second East wins', sets: [['c1', 'c2', 'c3'], ['d5', 'd5', 'd5'], ['b9', 'b9', 'b9'], ['R', 'R', 'R'], ['E']] },
  ]),

  // ---- Riichi (guide/riichi.html) ----
  boardShot('riichi-yaku', [
    { label: 'All simples', note: 'tanyao: only 2 to 8, no honours', sets: [['c2', 'c3', 'c4'], ['d4', 'd5', 'd6'], ['b6', 'b7', 'b8'], ['c5', 'c5', 'c5'], ['d8', 'd8']] },
    { label: 'Dragon pung', note: 'yakuhai: also your own wind or the round’s', sets: [['G', 'G', 'G'], ['c1', 'c2', 'c3'], ['d7', 'd8', 'd9'], ['b2', 'b3', 'b4'], ['N', 'N']] },
    { label: 'Pinfu', note: 'four chows, a plain pair, concealed', sets: [['c1', 'c2', 'c3'], ['d3', 'd4', 'd5'], ['b6', 'b7', 'b8'], ['c6', 'c7', 'c8'], ['b2', 'b2']] },
    { label: 'Half flush', note: 'honitsu: one suit plus honours', sets: [['b1', 'b2', 'b3'], ['b5', 'b5', 'b5'], ['b7', 'b8', 'b9'], ['W', 'W', 'W'], ['P', 'P']] },
  ], 'riichi'),
  boardShot('riichi-dora', [
    { label: 'Indicator 3 → dora 4', note: 'suits: the next number', sets: [['d3'], ['d4']] },
    { label: 'Indicator 9 → dora 1', note: 'after 9 comes 1 again', sets: [['b9'], ['b1']] },
    { label: 'Indicator N → dora E', note: 'winds: E, S, W, N, E…', sets: [['N'], ['E']] },
    { label: 'Indicator G → dora R', note: 'dragons: white, green, red, white…', sets: [['G'], ['R']] },
  ], 'riichi'),
  {
    name: 'riichi-result',
    async setup(page, t) {
      await open(page, { variant: 'riichi', ...RIICHI_WIN });
      await page.click('#actions button:has-text("Riichi")');
      await page.click('#hand .tile.drawn');
      await page.waitForSelector('#actions button.win');
      await page.click('#actions button.win');
      await page.waitForSelector('#over.show');
      await t.clip('#over > div', 0);
    },
  },

  // ---- Hong Kong (guide/hong-kong.html) ----
  boardShot('hk-faan', [
    { label: 'Common hand · 1', note: 'four chows and a plain pair', sets: [['c1', 'c2', 'c3'], ['d4', 'd5', 'd6'], ['b6', 'b7', 'b8'], ['c5', 'c6', 'c7'], ['d2', 'd2']] },
    { label: 'All pungs · 3', note: 'no chows at all', sets: [['c2', 'c2', 'c2'], ['d7', 'd7', 'd7'], ['b4', 'b4', 'b4'], ['S', 'S', 'S'], ['c9', 'c9']] },
    { label: 'Mixed one suit · 3', note: 'one suit plus honours', sets: [['d1', 'd2', 'd3'], ['d6', 'd6', 'd6'], ['d7', 'd8', 'd9'], ['E', 'E', 'E'], ['G', 'G']] },
    { label: 'Pure one suit · 7', note: 'one suit, nothing else', sets: [['b1', 'b2', 'b3'], ['b4', 'b5', 'b6'], ['b7', 'b8', 'b9'], ['b2', 'b2', 'b2'], ['b5', 'b5']] },
    { label: 'Dragon pung · 1 each', note: 'also your own wind and the round’s', sets: [['R', 'R', 'R'], ['G', 'G', 'G']] },
  ]),
  boardShot('hk-flowers', [
    { label: 'East’s own', note: 'number 1: +1 faan each', sets: [['F1'], ['T1']] },
    { label: 'South’s own', note: 'number 2', sets: [['F2'], ['T2']] },
    { label: 'West’s own', note: 'number 3', sets: [['F3'], ['T3']] },
    { label: 'North’s own', note: 'number 4', sets: [['F4'], ['T4']] },
  ]),

  // ---- British (guide/british.html) ----
  boardShot('british-points', [
    { label: 'Pung of 2 to 8', note: '2 on show, 4 hidden', sets: [['d5', 'd5', 'd5']] },
    { label: 'Pung of 1s, 9s, honours', note: '4 on show, 8 hidden', sets: [['b9', 'b9', 'b9'], ['W', 'W', 'W']] },
    { label: 'Kong', note: '4 times a pung: 8 to 32', sets: [['c7', 'c7', 'c7', 'c7']] },
    { label: 'Chow', note: 'scores nothing; one per hand', sets: [['b3', 'b4', 'b5']] },
    { label: 'Pair', note: '2 for dragons, your wind, the round’s wind', sets: [['R', 'R'], ['E', 'E']] },
    { label: 'Flower or season', note: '4 each', sets: [['F2'], ['T3']] },
  ], 'british'),
  boardShot('british-doubles', [
    { label: 'Dragon pung', note: '1 double, for anyone', sets: [['G', 'G', 'G']] },
    { label: 'Your wind, round wind', note: '1 double each, for anyone', sets: [['E', 'E', 'E']] },
    { label: 'Your own flower, season', note: '1 double each; all four: 2', sets: [['F1'], ['T1']] },
    { label: 'No chows', note: 'winner: +10 points and 1 double', sets: [['c2', 'c2', 'c2'], ['d7', 'd7', 'd7'], ['b4', 'b4', 'b4'], ['S', 'S', 'S'], ['c9', 'c9']] },
    { label: 'One suit', note: 'winner: 3 doubles; with honours: 1', sets: [['b1', 'b1', 'b1'], ['b4', 'b5', 'b6'], ['b7', 'b7', 'b7'], ['b9', 'b9', 'b9'], ['b2', 'b2']] },
  ], 'british'),
  boardShot('british-special', [
    { label: 'Thirteen Unique Wonders', note: 'limit: every 1, 9 and honour, one doubled', sets: [['c1', 'c9', 'd1', 'd9', 'b1', 'b9'], ['E', 'S', 'W', 'N'], ['R', 'G', 'P', 'P']] },
    { label: 'Three Great Scholars', note: 'limit: pungs of all three dragons', sets: [['R', 'R', 'R'], ['G', 'G', 'G'], ['P', 'P', 'P'], ['c4', 'c5', 'c6'], ['d8', 'd8']] },
    { label: 'Heads and Tails', note: 'limit: only 1s and 9s', sets: [['c1', 'c1', 'c1'], ['c9', 'c9', 'c9'], ['d1', 'd1', 'd1'], ['b9', 'b9', 'b9'], ['d9', 'd9']] },
    { label: 'Knitting', note: 'half limit: 7 pairs, each a number in two suits', sets: [['c1', 'b1'], ['c2', 'b2'], ['c3', 'b3'], ['c3', 'b3'], ['c5', 'b5'], ['c7', 'b7'], ['c9', 'b9']] },
    { label: 'All Pair Honours', note: 'half limit: 7 pairs of 1s, 9s and honours', sets: [['c1', 'c1'], ['c9', 'c9'], ['d9', 'd9'], ['E', 'E'], ['S', 'S'], ['R', 'R'], ['G', 'G']] },
  ], 'british'),
  {
    name: 'british-claim',
    async setup(page, t) {
      await findClaim(page, 'british');
      await t.style('#actions { margin: 50px 0 !important; }');
      await t.label('#pool .tile.last', 'A robot threw this out', { at: 'right', box: true });
      await t.label('#actions', 'Pung or pass: no Chow button in British rules', { at: 'bottom', box: true });
      await t.hide('#s2, #s1, #s3');
      await t.clip(['#mid', '#actions', '#me'], 10);
    },
  },
  {
    name: 'british-win',
    async setup(page, t) {
      await open(page, { variant: 'british', ...BRITISH });
      await page.click('#hand .tile.drawn');                       // throw out the North
      await page.waitForSelector('#actions button.win');
      await t.style('#actions { margin: 50px 0 !important; }');
      await t.hide('#s2, #mid');
      await t.label('#actions button.win', 'What the hand is worth, before you declare', { at: 'top', box: true, dx: 80 });
      await t.clip(['#actions', '#me'], 10);
    },
  },
  {
    name: 'british-result',
    async setup(page, t) {
      await open(page, { variant: 'british', ...BRITISH });
      await page.click('#hand .tile.drawn');
      await page.waitForSelector('#actions button.win');
      await page.click('#actions button.win');
      await page.waitForSelector('#over.show');
      await t.clip('#over > div', 0);
    },
  },
];
