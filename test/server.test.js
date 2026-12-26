// node --test test/
const { test, before, after, afterEach } = require('node:test');
const assert = require('node:assert');
const { spawn } = require('node:child_process');
const http = require('node:http');
const path = require('node:path');
const crypto = require('node:crypto');

const PORT = 8390;
const BASE = `http://localhost:${PORT}`;
const DNA = n => `${n},` + Array(27).fill(1).join(',') + ',Some, foe'.replace(', ', ' ') + ',' + Array(21).fill(1).join(',');
const STATE = 'right|' + [1, 2].map(() => Array(47).fill(5).join(',')).join('|');
const ACT = `act;normal_attack;123;00;${STATE};0`;
const SQUAD = (who, turn) => `act;walkright;123;${who};${[1, 2, 3, 4].map(() => Array(47).fill(5).join(',')).join('|')};0;${turn};1`;
let proc;
const open = [];

before(async () => {
  proc = spawn(process.execPath, [path.join(__dirname, '..', 'server.js'), PORT], { env: { ...process.env, GRACE_MS: '400', MERCY_MS: '700' } });
  await new Promise(r => proc.stdout.once('data', r));
});
afterEach(async () => { open.splice(0).forEach(c => c.close()); await new Promise(r => setTimeout(r, 500)); }); // the server holds 32 players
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
  return [x, y, await x.wait('start'), await y.wait('start')];
}

test('a challenge starts a match with opposite turn order and the same arena', async () => {
  const [, , sx, sy] = await pair('A1', 'B1');
  assert.notStrictEqual(sx.first, sy.first);
  assert.strictEqual(sx.arena, sy.arena);
  assert.notStrictEqual(sx.side, sy.side);
  assert.ok(sx.foes[0].dna.startsWith('B1,') && sy.foes[0].dna.startsWith('A1,') && sx.team[0].dna === sy.foes[0].dna);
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
  await x.send({ t: 'act', line: 'act;<b>;1;00;x;0' });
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

// Gathers players in a party of the given kind. The first one hosts.
async function gather(kind, names, level = 20) {
  const all = [];
  for (const n of names) {
    const c = await new Client().connect();
    await c.send(kind === 'sandbox' ? { t: 'status', dna: '', menu: true, name: n } : { t: 'status', dna: DNA(n).split(',').map((v, i) => (i === 24 ? level : v)).join(',') });
    all.push(c);
  }
  const [host, ...guests] = all;
  const l = await host.wait('lobby', m => names.every(n => m.players.some(p => p.name === n)));
  await host.send({ t: 'host', kind });
  await host.wait('party');
  for (let i = 0; i < guests.length; i++) {
    await host.send({ t: 'ask', to: l.players.find(p => p.name === names[i + 1]).id });
    const inv = await guests[i].wait('invited');
    assert.strictEqual(inv.kind, kind);
    await guests[i].send({ t: 'join', to: inv.from });
    await host.wait('party', m => m.people.length === i + 2);
  }
  return all;
}
const quiet = ms => new Promise(r => setTimeout(r, ms));

test('sandbox from the title screen: starts once all loadouts are in, and rejects invalid ones', async () => {
  const { kit } = require('../public/catalog.js');
  const mage = kit('mage', 20);
  const [x, y] = await gather('sandbox', ['A8', 'B8']);
  await y.send({ t: 'go' });
  await quiet(80);
  assert.ok(!y.msgs.some(m => m.t === 'pick'), 'only the host can start');
  await x.send({ t: 'go' });
  assert.strictEqual((await x.wait('pick')).others[0].name, 'B8');
  await x.send({ t: 'loadout', loadout: { ...mage, weapon: 20 } });
  await x.wait('badloadout');
  await x.send({ t: 'picking', char: 'mage', level: 20 });
  assert.strictEqual((await y.wait('peerpick')).char, 'Mage');
  await x.send({ t: 'loadout', loadout: mage });
  assert.ok((await y.wait('peerready')).ready);
  await x.send({ t: 'unready' });
  assert.ok(!(await y.wait('peerready')).ready);
  await x.send({ t: 'loadout', loadout: mage });
  await quiet(100);
  assert.ok(!y.msgs.some(m => m.t === 'start'));
  await y.send({ t: 'loadout', loadout: kit('guardian', 50) });
  const [sx, sy] = [await x.wait('start'), await y.wait('start')];
  assert.strictEqual(sx.mode, 'sandbox');
  assert.ok(sx.team[0].dna.startsWith('A8,') && sx.team[0].dna.split(',')[24] === '20' && sx.foes[0].dna.split(',')[13] === '60');
  assert.strictEqual(sx.team[0].dna, sy.foes[0].dna);
});

test('sandbox alone is a fight against the computer', async () => {
  const { kit } = require('../public/catalog.js');
  const [x] = await gather('sandbox', ['A12']);
  await x.send({ t: 'go' });
  await x.wait('pick');
  await x.send({ t: 'loadout', loadout: kit('archer', 30) });
  const s = await x.wait('start');
  assert.ok(s.foes[0].bot && s.foes[0].dna.split(',')[24] === '30');
});

test('co-op gives both players the same two enemies and the same result', async () => {
  const [x, y, sx, sy] = await pair('A9', 'B9', 'coop');
  assert.deepStrictEqual(sx.foes, sy.foes);
  assert.ok(sx.foes.length === 2 && sx.foes.every(f => f.bot) && sx.side === sy.side && sx.me !== sy.me);
  // Teammates may choose at the same moment: one choice per turn, the same for everyone.
  await x.send({ t: 'act', line: SQUAD('02', 0) });
  await y.send({ t: 'act', line: SQUAD('13', 0) });
  await y.send({ t: 'act', line: SQUAD('13', 1) });
  for (const c of [x, y]) {
    assert.strictEqual((await c.wait('act')).line, SQUAD('02', 0));
    assert.strictEqual((await c.wait('act')).line, SQUAD('13', 1));
    assert.ok(!c.msgs.some(m => m.t === 'act'));
  }
  await x.send({ t: 'end', result: 'win' });
  assert.strictEqual((await y.wait('peerend')).result, 'win');
});

test('duel: only the winner chooses, and running out of time spares the loser', async () => {
  const [x, y] = await pair('A13', 'B13');
  await x.send({ t: 'fallen', me: false });
  await y.send({ t: 'fallen', me: true });
  assert.ok((await x.wait('mercy')).you && !(await y.wait('mercy')).you);
  await y.send({ t: 'verdict', kill: false });
  await quiet(80);
  assert.ok(!y.msgs.some(m => m.t === 'fate'), 'the loser cannot choose');
  await x.send({ t: 'verdict', kill: true });
  assert.deepStrictEqual(await y.wait('fate'), { t: 'fate', kill: true, result: 'lose' });
  assert.deepStrictEqual(await x.wait('fate'), { t: 'fate', kill: true, result: 'win' });
  const [v, w] = await pair('A14', 'B14');
  await w.send({ t: 'yield' });
  assert.ok((await v.wait('mercy')).you);
  assert.strictEqual((await w.wait('fate')).kill, false);
});

test('2v2: teams, computer partners, and a player who leaves is replaced', async () => {
  const [a, b, c] = await gather('team', ['A15', 'B15', 'C15']);
  await a.send({ t: 'go' });
  const [sa, sb, sc] = [await a.wait('start'), await b.wait('start'), await c.wait('start')];
  assert.strictEqual(sa.mode, 'team');
  assert.ok(sa.side === sc.side && sa.side !== sb.side, 'seats fill the other side first');
  assert.ok(!sb.team[0].bot && sb.team[1].bot && sb.me === 0);
  await c.send({ t: 'leave' });
  assert.deepStrictEqual(await b.wait('gone', m => m.name), { t: 'gone', name: 'C15', side: sc.side, idx: sc.me });
  await b.send({ t: 'leave' });
  assert.ok((await a.wait('peerleft')).won);
  const [d] = await gather('team', ['D15']);
  await d.send({ t: 'go' });
  assert.match((await d.wait('cant')).reason, /two players/);
});

test('tournament: players and computers fight through three rounds to one champion', async () => {
  const [a, b] = await gather('tournament', ['A16', 'B16']);
  await a.send({ t: 'go' });
  const first = await a.wait('bracket');
  assert.strictEqual(first.rounds[0].flatMap(x => x.names).length, 8);
  await a.send({ t: 'next', round: 1 });
  await quiet(80);
  assert.ok(!a.msgs.some(m => m.t === 'start'), 'waits for everyone');
  for (let round = 1; round <= 3; round++) {
    if (round > 1) await a.send({ t: 'next', round });
    await b.send({ t: 'next', round });
    const s = await a.wait('start');
    if (round < 3) {
      assert.ok(s.foes[0].bot, 'players are kept apart until the final');
      await b.wait('start');
      await b.send({ t: 'end', result: 'win' });
      await b.send({ t: 'leave' });
    } else assert.strictEqual(s.foes[0].name, 'B16');
    await a.send({ t: 'end', result: 'win' });
    await a.send({ t: 'leave' });
  }
  assert.strictEqual((await a.wait('champion')).number, 1);
  assert.strictEqual((await b.wait('bracket', m => m.champion)).champion, 'A16');
  assert.ok(!b.msgs.some(m => m.t === 'champion'));
});

test('tournament: quitting between rounds lets the next opponent through, and hosting needs the level', async () => {
  const [a, b] = await gather('tournament', ['A17', 'B17']);
  await a.send({ t: 'go' });
  for (const c of [a, b]) await c.send({ t: 'next', round: 1 });
  await b.wait('start');
  await b.send({ t: 'end', result: 'win' });
  await b.send({ t: 'leave' });
  await b.send({ t: 'quittour' });
  await a.wait('start');
  await a.send({ t: 'end', result: 'win' });
  await a.send({ t: 'leave' });
  await a.send({ t: 'next', round: 2 });
  assert.ok((await a.wait('start')).foes[0].bot);
  await a.send({ t: 'end', result: 'lose' });
  const end = await a.wait('bracket', m => m.champion);
  assert.ok(!end.won && end.champion !== 'B17');
  const c = await new Client().connect();
  await c.send({ t: 'status', dna: DNA('C17') });
  await c.send({ t: 'host', kind: 'tournament' });
  assert.match((await c.wait('cant')).reason, /level 4/);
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
  const play = (cards, moves, gold = 1000, calls = false) => {
    const a = { pub: 1, gold };
    let called = 0;
    const t = new Table({ pay: (p, n) => { p.gold += n; }, changed() {}, allIn: (p, n) => { called = n; }, cards: () => [...Array(100).fill('2C'), ...[...cards].reverse()] });
    t.sit(a);
    t.bet(a, 5000);
    assert.strictEqual(t.phase, 'bet', 'cannot bet more than you have');
    t.bet(a, 100);
    if (t.phase === 'play') assert.strictEqual(t.view().dealer[1], '?');
    for (const m of moves) t.move(a, m);
    clearTimeout(t.timer);
    if (calls) return called;
    return [t.seats[0].hands.map(h => h.result).join(), a.gold];
  };
  assert.deepStrictEqual(play(['AS', '9H', 'KS', '9D'], []), ['blackjack', 1150]);
  assert.deepStrictEqual(play(['AS', 'AH', 'KS', 'KD'], []), ['push', 1000]);
  assert.deepStrictEqual(play(['TS', 'AH', '9S', 'KD'].map(c => c.replace('T', '10')), []), ['lose', 900]);
  assert.deepStrictEqual(play(['KS', 'KH', '6S', '7D', 'QD'], ['hit']), ['bust', 900]);
  assert.deepStrictEqual(play(['6S', 'KH', '5S', '6D', 'KD', 'QS'], ['double']), ['win', 1200]);
  assert.deepStrictEqual(play(['KS', 'KH', '7S', '7D'], ['stand']), ['push', 1000]);
  assert.deepStrictEqual(play(['6S', 'KH', '5S', '7D', 'KD'], ['double'], 150), ['', 50], 'cannot double without the gold');
  // Split: each hand gets a card and its own bet, and plays on its own.
  assert.deepStrictEqual(play(['8S', 'KH', '8D', '7D', '3C', '10D', 'KC', '9C'], ['split', 'hit', 'stand']), ['win,win', 1200]);
  assert.deepStrictEqual(play(['8S', 'KH', '8D', '7D', '3C', '2D', 'KC', 'KD', 'KS'], ['split', 'double', 'hit', 'hit']), ['win,bust', 1100]);
  assert.deepStrictEqual(play(['AS', 'KH', 'AD', '7D', 'KC', '5D'], ['split', 'hit']), ['win,lose', 1000], 'aces get one card, and 21 is not a blackjack');
  assert.deepStrictEqual(play(['KS', 'KH', 'QD', '7D', 'AC', 'AD'], ['split']), ['win,win', 1200], 'any two tens');
  assert.deepStrictEqual(play(['8S', 'KH', '9D', '7D'], ['split']), ['', 900], 'only pairs');
  assert.deepStrictEqual(play(['8S', 'KH', '8D', '7D'], ['split'], 150), ['', 50], 'not without the gold');
  assert.strictEqual(play(['8S', 'KH', '8D', '7D', '3C', '10D'], ['split'], 200, true), 200, 'going all in is called out');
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
  await y.send({ t: 'bet', amount: 500 });
  assert.strictEqual((await y.wait('allin')).amount, 500);
  await y.wait('table', m => m.phase !== 'bet' && m.seats[0].hands[0].cards.length === 2);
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

test('trade: swaps the chosen slots and gold only when both agree to the same deal', async () => {
  const x = await new Client().connect(), y = await new Client().connect();
  const sheet = (n, o) => DNA(n).split(',').map((v, i) => o[i] ?? v).join(',');
  await x.send({ t: 'status', dna: sheet('A20', { 9: 8, 13: 20, 29: 500, 32: 3, 33: 4 }) });
  await y.send({ t: 'status', dna: sheet('B20', { 9: 0, 13: 5, 29: 50, 32: 0, 33: 0 }) });
  const l = await x.wait('lobby', m => m.players.some(p => p.name === 'B20'));
  await x.send({ t: 'challenge', to: l.players.find(p => p.name === 'B20').id, mode: 'trade' });
  await y.send({ t: 'accept', to: (await y.wait('challenge')).from });
  await x.wait('trade');
  await x.send({ t: 'tradegold', amount: 900 });
  assert.strictEqual((await y.wait('trade', m => m.theirs.gold)).theirs.gold, 500, 'no more than you have');
  await x.send({ t: 'tradegold', amount: 200 });
  await x.send({ t: 'tradeslot', slot: 'helmet' });
  await x.send({ t: 'tradeslot', slot: '__proto__' });
  await x.wait('trade', m => m.slots.length === 1);
  await x.send({ t: 'tradeok', ok: true, deal: JSON.stringify([200, 0, ['helmet']]) });
  await y.wait('trade', m => m.theirs.ok);
  await y.send({ t: 'tradeslot', slot: 'weapon' });
  await y.send({ t: 'tradeok', ok: true, deal: JSON.stringify([0, 200, ['helmet']]) }); // saw the old deal
  await new Promise(r => setTimeout(r, 80));
  assert.ok(![...x.msgs, ...y.msgs].some(m => m.t === 'traded'), 'a change cancels both answers');
  await x.send({ t: 'tradeok', ok: true, deal: JSON.stringify([200, 0, ['helmet', 'weapon']]) });
  await y.send({ t: 'tradeok', ok: true, deal: JSON.stringify([0, 200, ['helmet', 'weapon']]) });
  const pick = (m, n) => m.fields.find(f => f[0] === n)[1];
  const [a, b] = [await x.wait('traded'), await y.wait('traded')];
  assert.deepStrictEqual([a.gold, pick(a, 9), pick(a, 13), pick(a, 33)], [-200, '0', '5', '0']);
  assert.deepStrictEqual([b.gold, pick(b, 9), pick(b, 13), pick(b, 33)], [200, '8', '20', '4']);
  assert.ok((await x.wait('tradeend')).done);
});

test('invitations reach busy players, who answer once they are free', async () => {
  const [x, y, z] = [await new Client().connect(), await new Client().connect(), await new Client().connect()];
  await x.send({ t: 'status', dna: DNA('A30') });
  await y.send({ t: 'status', dna: DNA('B30') });
  await z.send({ t: 'status', dna: DNA('C30') });
  const l = await x.wait('lobby', m => ['B30', 'C30'].every(n => m.players.some(p => p.name === n)));
  const id = n => l.players.find(p => p.name === n).id;
  await y.send({ t: 'casino' });
  await z.send({ t: 'status', dna: '' }); // in a shop, say
  await quiet(80);
  await x.send({ t: 'challenge', to: id('B30'), mode: 'versus' });
  await y.wait('challenge');
  await y.send({ t: 'accept', to: id('A30') });
  assert.match((await y.wait('cant')).reason, /town square/);
  await y.send({ t: 'exit' });
  await x.send({ t: 'host', kind: 'team' });
  await x.send({ t: 'ask', to: id('B30') });
  await x.send({ t: 'ask', to: id('C30') });
  await z.wait('invited');
  await z.send({ t: 'join', to: id('A30') });
  await z.wait('cant');
  await z.send({ t: 'status', dna: DNA('C30') });
  await z.send({ t: 'join', to: id('A30') });
  assert.strictEqual((await z.wait('party')).people.length, 2);
  await y.wait('invited');
  await y.send({ t: 'refuse', to: id('A30') });
  assert.strictEqual((await x.wait('declined')).name, 'B30');
});
