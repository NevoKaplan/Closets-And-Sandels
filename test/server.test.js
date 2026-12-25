// node --test test/
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const { spawn } = require('node:child_process');
const http = require('node:http');
const path = require('node:path');
const crypto = require('node:crypto');

const PORT = 8390;
const BASE = `http://localhost:${PORT}`;
const DNA = n => `${n},` + Array(27).fill(1).join(',') + ',Some, foe'.replace(', ', ' ') + ',' + Array(21).fill(1).join(',');
const STATE = 'right|' + [1, 2].map(() => Array(47).fill(5).join(',')).join('|');
const ACT = `act;normal_attack;123;0;${STATE}`;
let proc;
const open = [];

before(async () => {
  proc = spawn(process.execPath, [path.join(__dirname, '..', 'server.js'), PORT], { env: { ...process.env, GRACE_MS: '400' } });
  await new Promise(r => proc.stdout.once('data', r));
});
after(() => { open.forEach(c => c.close()); proc.kill(); });

class Client {
  constructor() { this.id = crypto.randomBytes(16).toString('hex'); this.seq = 0; this.msgs = []; this.last = 0; open.push(this); }
  connect() {
    return new Promise((ok, bad) => {
      this.req = http.get(`${BASE}/events?id=${this.id}`, { headers: this.last ? { 'last-event-id': this.last } : {} }, res => {
        let buf = '';
        res.on('error', () => {});
        res.on('data', d => {
          buf += d;
          for (let i; (i = buf.indexOf('\n\n')) >= 0; buf = buf.slice(i + 2)) {
            const m = /id: (\d+)\ndata: (.*)/.exec(buf.slice(0, i));
            if (m) { this.last = +m[1]; this.msgs.push(JSON.parse(m[2])); }
          }
        });
        ok(this);
      });
      this.req.on('error', bad);
    });
  }
  close() { this.req?.on('error', () => {}); this.req?.destroy(); }
  post(m) { return fetch(`${BASE}/send?id=${this.id}`, { method: 'POST', body: JSON.stringify(m) }); }
  send(m) { return this.post({ ...m, seq: ++this.seq }); }
  async wait(t, ok = () => true) {
    for (let i = 0; i < 150; i++) {
      const k = this.msgs.findIndex(m => m.t === t && ok(m));
      if (k >= 0) return this.msgs.splice(k, 1)[0];
      await new Promise(r => setTimeout(r, 20));
    }
    assert.fail(`no "${t}" message`);
  }
}
async function pair(a = 'Ann', b = 'Bob', mode = 'versus') {
  const [x, y] = [await new Client().connect(), await new Client().connect()];
  await x.send({ t: 'status', dna: DNA(a) });
  await y.send({ t: 'status', dna: DNA(b) });
  const l = await x.wait('lobby', m => m.players.some(p => p.name === b));
  await x.send({ t: 'challenge', to: l.players.find(p => p.name === b).id, mode });
  const c = await y.wait('challenge');
  assert.strictEqual(c.mode, mode);
  await y.send({ t: 'accept', to: c.from });
  if (mode === 'sandbox') return [x, y];
  return [x, y, await x.wait('start'), await y.wait('start')];
}

test('a challenge starts a match with opposite turn order and the same arena', async () => {
  const [, , sx, sy] = await pair('A1', 'B1');
  assert.notStrictEqual(sx.first, sy.first);
  assert.strictEqual(sx.arena, sy.arena);
  assert.ok(sx.theirs.startsWith('B1,') && sy.theirs.startsWith('A1,') && sx.mine === sy.theirs);
});

test('actions are relayed once, even if the browser retries', async () => {
  const [x, y] = await pair('A2', 'B2');
  await x.send({ t: 'act', line: ACT });
  await x.post({ t: 'act', line: ACT, seq: x.seq });
  assert.strictEqual((await y.wait('act')).line, ACT);
  await new Promise(r => setTimeout(r, 100));
  assert.ok(!y.msgs.some(m => m.t === 'act'));
});

test('malformed actions never reach the opponent', async () => {
  const [x, y] = await pair('A3', 'B3');
  await x.send({ t: 'act', line: 'act;<b>;1;0;x' });
  await y.wait('peerleft');
  assert.ok(!y.msgs.some(m => m.t === 'act'));
});

test('a short drop is resumed without losing messages', async () => {
  const [x, y] = await pair('A4', 'B4');
  y.close();
  await new Promise(r => setTimeout(r, 100));
  await x.send({ t: 'act', line: ACT });
  await y.connect();
  await y.wait('act');
  await new Promise(r => setTimeout(r, 600));
  assert.ok(!x.msgs.some(m => m.t === 'peerleft'));
});

test('closing the tab or forfeiting ends the match for the other player', async () => {
  const [x, y] = await pair('A5', 'B5');
  y.close();
  assert.match((await x.wait('peerleft')).reason, /disconnected/);
  const [v, w] = await pair('A6', 'B6');
  await v.send({ t: 'leave' });
  assert.match((await w.wait('peerleft')).reason, /left/);
});

test('cannot accept a challenge that was never made', async () => {
  const x = await new Client().connect(), y = await new Client().connect();
  await x.send({ t: 'status', dna: DNA('A7') });
  await y.send({ t: 'status', dna: DNA('B7') });
  const l = await y.wait('lobby', m => m.players.some(p => p.name === 'A7'));
  await y.send({ t: 'accept', to: l.players.find(p => p.name === 'A7').id });
  await y.wait('gone');
  assert.ok(!x.msgs.some(m => m.t === 'start'));
});

test('bad input gets an error and only public files are served', async () => {
  const c = await new Client().connect();
  assert.strictEqual((await fetch(`${BASE}/send?id=${c.id}`, { method: 'POST', body: '{' })).status, 400);
  assert.strictEqual((await fetch(`${BASE}/send?id=nope`, { method: 'POST', body: '{}' })).status, 410);
  assert.strictEqual((await c.post(null)).status, 410);
  await c.send({ t: 'status', dna: 'junk' });
  await c.send({ t: 'challenge', to: {} });
  assert.strictEqual((await fetch(`${BASE}/..%2fserver.js`)).status, 404);
  assert.strictEqual((await fetch(`${BASE}/server.js`)).status, 404);
  assert.strictEqual((await fetch(`${BASE}/`)).status, 200);
});

test('sandbox starts once both loadouts are in, and rejects invalid ones', async () => {
  const { kit } = require('../public/catalog.js');
  const mage = kit('mage', 20);
  const [x, y] = await pair('A8', 'B8', 'sandbox');
  await x.wait('pick');
  await x.send({ t: 'loadout', loadout: { ...mage, weapon: 20 } });
  await x.wait('badloadout');
  await x.send({ t: 'picking', char: 'mage', level: 20 });
  assert.deepStrictEqual(await y.wait('peerpick'), { t: 'peerpick', char: 'Mage', level: 20 });
  await x.send({ t: 'loadout', loadout: mage });
  assert.ok((await y.wait('peerready')).ready);
  await x.send({ t: 'unready' });
  assert.ok(!(await y.wait('peerready')).ready);
  await x.send({ t: 'loadout', loadout: mage });
  await new Promise(r => setTimeout(r, 100));
  assert.ok(!y.msgs.some(m => m.t === 'start'));
  await y.send({ t: 'loadout', loadout: kit('guardian', 50) });
  const [sx, sy] = [await x.wait('start'), await y.wait('start')];
  assert.strictEqual(sx.mode, 'sandbox');
  assert.ok(sx.mine.startsWith('A8,') && sx.mine.split(',')[24] === '20' && sx.theirs.split(',')[13] === '60');
  assert.strictEqual(sx.mine, sy.theirs);
});

test('co-op gives both players the same two enemies and the same result', async () => {
  const [x, y, sx, sy] = await pair('A9', 'B9', 'coop');
  assert.deepStrictEqual(sx.foes, sy.foes);
  assert.strictEqual(sx.foes.length, 2);
  await x.send({ t: 'act', line: ACT.replace(';0;', ';01;') });
  await y.wait('act');
  await x.send({ t: 'end', result: 'win' });
  assert.strictEqual((await y.wait('peerend')).result, 'win');
});

test('every ready-made fighter is valid at every level, and icons exist for all gear', () => {
  const C = require('../public/catalog.js');
  const fs = require('node:fs');
  const icon = n => assert.ok(fs.existsSync(path.join(__dirname, '../public/gear', n + '.svg')), n);
  for (const c of C.characters) for (const [l] of C.levels) assert.ok(C.sandboxDna(C.kit(c.id, l), 'X'), `${c.id} ${l}`);
  for (const w of [...C.melee, ...C.ranged]) icon('weapon' + w[0]);
  for (const i of C.items) icon('item' + i[0]);
  for (const p of C.pieces) for (const a of C.armourFor(p)) icon(p + a[0]);
  for (const c of C.characters) assert.ok(fs.existsSync(path.join(__dirname, `../public/portraits/${c.id}.png`)));
});

test('blackjack: bets, turns, dealer rules and payouts', () => {
  const { Table, value } = require('../blackjack.js');
  assert.deepStrictEqual([['AS', 'KH'], ['AS', 'AH', '9C'], ['KS', 'QH', '2C'], ['AS', '6D']].map(value), [21, 21, 22, 17]);
  // Cards are dealt from the end: each player, dealer, each player, dealer, then draws.
  const play = (cards, moves, gold = 1000) => {
    const a = { pub: 1, gold };
    const t = new Table({ pay: (p, n) => { p.gold += n; }, changed() {}, cards: () => [...Array(100).fill('2C'), ...[...cards].reverse()] });
    t.sit(a);
    t.bet(a, 5000);
    assert.strictEqual(t.phase, 'bet', 'cannot bet more than you have');
    t.bet(a, 100);
    if (t.phase === 'play') assert.strictEqual(t.view().dealer[1], '?');
    for (const m of moves) t.move(a, m);
    clearTimeout(t.timer);
    return [t.seats[0].result, a.gold];
  };
  assert.deepStrictEqual(play(['AS', '9H', 'KS', '9D'], []), ['blackjack', 1150]);
  assert.deepStrictEqual(play(['AS', 'AH', 'KS', 'KD'], []), ['push', 1000]);
  assert.deepStrictEqual(play(['TS', 'AH', '9S', 'KD'].map(c => c.replace('T', '10')), []), ['lose', 900]);
  assert.deepStrictEqual(play(['KS', 'KH', '6S', '7D', 'QD'], ['hit']), ['bust', 900]);
  assert.deepStrictEqual(play(['6S', 'KH', '5S', '6D', 'KD', 'QS'], ['double']), ['win', 1200]);
  assert.deepStrictEqual(play(['KS', 'KH', '7S', '7D'], ['stand']), ['push', 1000]);
  assert.deepStrictEqual(play(['6S', 'KH', '5S', '7D', 'KD'], ['double'], 150), ['', 50], 'cannot double without the gold');
});

test('casino: two players share a table, and leaving before the deal refunds the bet', async () => {
  const x = await new Client().connect(), y = await new Client().connect();
  const rich = n => DNA(n).split(',').map((v, i) => (i === 29 ? 500 : v)).join(',');
  await x.send({ t: 'status', dna: rich('A10') });
  await y.send({ t: 'status', dna: rich('B10') });
  await x.send({ t: 'casino' });
  await y.send({ t: 'casino' });
  await x.wait('table', m => m.seats.length === 2);
  await x.send({ t: 'bet', amount: 501 });
  await x.send({ t: 'bet', amount: 200 });
  assert.strictEqual((await x.wait('pay')).amount, -200);
  await y.wait('table', m => m.seats[0].bet === 200);
  await x.send({ t: 'exit' });
  assert.strictEqual((await x.wait('pay')).amount, 200);
  await y.wait('table', m => m.seats.length === 1);
  await y.send({ t: 'bet', amount: 50 });
  await y.wait('table', m => m.phase !== 'bet' && m.seats[0].hand.length === 2);
  await y.send({ t: 'exit' });
});

test('houses: only invited players get in, and guests see changes', async () => {
  const x = await new Client().connect(), y = await new Client().connect();
  await x.send({ t: 'status', dna: DNA('A11') });
  await y.send({ t: 'status', dna: DNA('B11') });
  const l = await x.wait('lobby', m => m.players.some(p => p.name === 'B11'));
  const id = n => l.players.find(p => p.name === n).id;
  const house = { type: 'cottage', wall: 'red', floor: 'boards', slots: { floor1: 'bed', wall1: 'bed', ceiling: 'goldlight', rug: '__proto__' } };
  await x.send({ t: 'home', house });
  assert.deepStrictEqual((await x.wait('room')).house.slots, { floor1: 'bed' });
  await y.send({ t: 'visit', to: id('A11') });
  await new Promise(r => setTimeout(r, 100));
  assert.ok(!y.msgs.some(m => m.t === 'room'));
  await x.send({ t: 'invite', to: id('B11') });
  assert.strictEqual((await y.wait('invited')).name, 'A11');
  await y.send({ t: 'visit', to: id('A11') });
  assert.strictEqual((await y.wait('room')).people.length, 2);
  await x.send({ t: 'decorate', house: { ...house, wall: 'gold' } });
  assert.strictEqual((await y.wait('room', m => m.house.wall === 'gold')).ownerName, 'A11');
  await y.send({ t: 'decorate', house });
  await x.send({ t: 'exit' });
  await y.wait('closed');
});
