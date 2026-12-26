// LAN server for Swords and Sandals 2 multiplayer. No dependencies.
// Browser -> server: POST /send. Server -> browser: server-sent events on /events.
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { sandboxDna, characters, levels, kit, gearFields } = require('./public/catalog.js');
const { foe, botName } = require('./foes.js');
const { cleanHouse, houseSpots } = require('./public/rooms.js');
const { Table } = require('./blackjack.js');
const tournaments = require('./tournaments.js');

const PORT = Number(process.argv[2] || process.env.PORT || 8080);
const PUBLIC = path.join(__dirname, 'public');
const GRACE_MS = Number(process.env.GRACE_MS || 12000); // time to reconnect before losing the match
const MERCY_MS = Number(process.env.MERCY_MS || 30000); // time to choose between sparing and killing
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.wasm': 'application/wasm', '.swf': 'application/x-shockwave-flash', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.ttf': 'font/ttf' };

// Only files present at startup can be served.
const files = new Map();
(function scan(dir, url) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.isDirectory()) scan(path.join(dir, e.name), url + e.name + '/');
    else files.set(url + e.name, path.join(dir, e.name));
  }
})(PUBLIC, '/');
files.set('/', path.join(PUBLIC, 'index.html'));

const clients = new Map(); // secret id -> client
let nextPub = 1;
const MODES = ['versus', 'coop', 'trade']; // what one player can challenge another to

function push(c, msg) {
  const id = ++c.lastEvent;
  c.log.push([id, JSON.stringify(msg)]);
  if (c.log.length > 100) c.log.shift();
  if (c.res) c.res.write(`id: ${id}\ndata: ${JSON.stringify(msg)}\n\n`);
}
const byPub = pub => [...clients.values()].find(c => c.pub === pub);

const stateOf = o =>
  o.match ? 'fighting' : o.tour ? 'tournament' : o.party ? 'party'
  : o.trade ? 'trading'
  : o.room ? (o.room === casino ? 'casino' : 'house')
  : o.dna ? 'ready' : o.menu ? 'menu' : 'busy';

function lobby() {
  const players = [...clients.values()].filter(c => c.name).map(o => {
    const state = stateOf(o);
    return { id: o.pub, name: o.name, level: o.menu ? 0 : o.level, state, dna: state === 'ready' || state === 'party' ? o.dna : null };
  });
  for (const c of clients.values()) push(c, { t: 'lobby', me: c.pub, players });
}

// ---- Rooms: the casino, and one house per owner while they are at home ----
const casino = { kind: 'casino', people: [] };
const table = new Table({
  pay(c, amount) {
    c.gold += amount;
    push(c, { t: 'pay', amount });
  },
  allIn(c, amount) { for (const p of casino.people) push(p, { t: 'allin', id: c.pub, name: c.name, amount }); },
  changed() { for (const c of casino.people) push(c, { t: 'table', ...table.view() }); },
});
const idle = c => c && !c.match && !c.room && !c.party && !c.tour && !c.trade;
const free = c => idle(c) && c.dna;
// Anyone who is online can be invited, whatever they are doing. They answer when they can.
const online = (o, c) => o && o !== c && o.name;
const CANT_NOW = 'Finish what you are doing and go to the town square first';
// Sandbox needs no gladiator, so it can also be joined from the title screen.
const freeFor = (c, kind) => (kind === 'sandbox' ? idle(c) && c.name && (c.dna || c.menu) : free(c));

function showRoom(room) {
  const people = room.people.map(p => ({ id: p.pub, name: p.name, dna: p.dna }));
  for (const c of room.people) push(c, { t: 'room', kind: room.kind, owner: room.owner?.pub, ownerName: room.owner?.name, house: room.house, people });
}
function enter(c, room) {
  c.room = room;
  room.people.push(c);
  showRoom(room);
  if (room === casino) table.sit(c);
  lobby();
}
function exitRoom(c) {
  const room = c.room;
  if (!room) return;
  if (room === casino) table.leave(c);
  c.room = null;
  room.people = room.people.filter(p => p !== c);
  if (room.owner === c) {
    for (const p of room.people) {
      p.room = null;
      push(p, { t: 'closed', name: c.name });
    }
    room.people = [];
  } else showRoom(room);
}

// ---- Matches: two sides of one or two fighters, each a player or the computer ----
// slot: {c, name, dna, bot}
const player = c => ({ c, name: c.name, dna: c.dna, bot: false });
const computer = dna => ({ c: null, name: dna.split(',')[0], dna, bot: true });
const people = m => m.sides.flat().filter(s => s.c);
const sideOf = (m, c) => m.sides.findIndex(side => side.some(s => s.c === c));
const toOthers = (m, c, msg) => { for (const s of people(m)) if (s.c !== c) push(s.c, msg); };

function createMatch(mode, sides, extra = {}) {
  const m = { mode, sides, over: false, turn: 0, ...extra };
  for (const s of people(m)) {
    s.c.match = m;
    s.c.challenged = null;
  }
  return m;
}
function begin(m, arena = crypto.randomInt(1, 7)) {
  m.started = true;
  const firstSide = crypto.randomInt(2);
  const show = side => side.map(({ name, dna, bot }) => ({ name, dna, bot }));
  m.sides.forEach((side, i) => side.forEach((s, me) => {
    if (s.c) push(s.c, { t: 'start', mode: m.mode, arena, first: i === firstSide, side: i, me, team: show(side), foes: show(m.sides[1 - i]) });
  }));
}
// The first report decides it. Every game reaches the same result on its own.
function decided(m, winner) {
  if (m.over) return;
  m.over = true;
  clearTimeout(m.timer);
  if (m.bout) settleBout(m.bout, winner);
}

// A duel's loser is at the winner's mercy until the winner chooses, or time runs out.
function fall(m, loser) {
  if (m.mode !== 'versus' || m.loser || m.over) return;
  m.loser = loser;
  for (const s of people(m)) push(s.c, { t: 'mercy', you: s.c !== loser, seconds: Math.round(MERCY_MS / 1000) });
  m.timer = setTimeout(() => fate(m, false), MERCY_MS);
}
function fate(m, kill) {
  if (m.fated) return;
  m.fated = true;
  clearTimeout(m.timer);
  for (const s of people(m)) push(s.c, { t: 'fate', kill, result: s.c === m.loser ? 'lose' : 'win' });
  decided(m, 1 - sideOf(m, m.loser));
}

function leaveMatch(c, reason) {
  const m = c.match;
  if (!m) return;
  const i = sideOf(m, c);
  const slot = m.sides[i].find(s => s.c === c);
  if (m.loser && !m.fated) fate(m, false); // nobody left to choose, or to kill
  c.match = null;
  slot.c = null;
  slot.bot = true;
  const rest = people(m);
  if (!m.started) {
    for (const s of rest) {
      s.c.match = null;
      push(s.c, { t: 'peerleft', reason });
    }
  } else if (!m.over) {
    if (m.sides.every(side => side.some(s => s.c))) {
      for (const s of rest) push(s.c, { t: 'gone', name: c.name, side: i, idx: m.sides[i].indexOf(slot) });
    } else {
      // Nobody is left to fight for one side, unless that side is the computer's.
      const won = !m.sides[i].some(s => s.c) && m.sides[1 - i].some(s => s.c);
      for (const s of rest) push(s.c, { t: 'peerleft', reason, won });
      decided(m, 1 - i);
    }
  }
}

function readyUp(m) {
  if (people(m).some(s => !s.loadout)) return;
  const level = people(m)[0].loadout.level;
  const names = [];
  for (const s of m.sides.flat()) {
    if (s.c) s.dna = sandboxDna(s.loadout, s.c.name);
    else {
      const who = characters[crypto.randomInt(characters.length)];
      Object.assign(s, computer(sandboxDna(kit(who.id, level), botName(names))));
    }
    names.push(s.name);
  }
  begin(m);
}

// ---- Trading: two players swap what they have in the chosen slots, and any gold ----
// {people: [c, c], gold: [n, n], slots: Set, ok: [bool, bool]}
function startTrade(a, b) {
  const t = { people: [a, b], gold: [0, 0], slots: new Set(), ok: [false, false] };
  for (const c of t.people) {
    c.trade = t;
    c.challenged = null;
  }
  showTrade(t);
}
function showTrade(t) {
  const side = i => ({ name: t.people[i].name, gold: t.gold[i], ok: t.ok[i], has: t.people[i].gold, dna: t.people[i].dna });
  t.people.forEach((c, i) => push(c, { t: 'trade', mine: side(i), theirs: side(1 - i), slots: [...t.slots] }));
}
function endTrade(t, msg) {
  for (const c of t.people) {
    c.trade = null;
    push(c, { t: 'tradeend', ...msg });
  }
}
function changeTrade(c, m) {
  const t = c.trade;
  const i = t.people.indexOf(c);
  if (m.t === 'tradegold') {
    if (!Number.isSafeInteger(m.amount) || m.amount < 0) return;
    t.gold[i] = Math.min(m.amount, Math.max(0, c.gold));
  } else if (m.t === 'tradeslot') {
    if (!Object.hasOwn(gearFields, m.slot)) return;
    if (!t.slots.delete(m.slot)) t.slots.add(m.slot);
  } else if (m.t === 'tradeok') {
    // Only counts for exactly the deal this player was looking at.
    if (m.deal !== JSON.stringify([t.gold[i], t.gold[1 - i], [...t.slots]])) return showTrade(t);
    t.ok[i] = !!m.ok;
    return t.ok[0] && t.ok[1] ? settleTrade(t) : showTrade(t);
  }
  t.ok = [false, false];
  showTrade(t);
}
function settleTrade(t) {
  const sheets = t.people.map(c => c.dna.split(','));
  if (!t.slots.size && !t.gold[0] && !t.gold[1]) return endTrade(t, { reason: 'Nothing was traded' });
  t.people.forEach((c, i) => {
    const fields = [...t.slots].flatMap(s => gearFields[s]).map(n => [n, sheets[1 - i][n]]);
    const gold = t.gold[1 - i] - t.gold[i];
    push(c, { t: 'traded', gold, fields });
    const f = [...sheets[i]];
    for (const [n, x] of fields) f[n] = x;
    c.gold += gold;
    f[29] = c.gold;
    c.dna = f.join(',');
  });
  endTrade(t, { done: true });
}

// ---- Parties: friends gathering for a sandbox fight, a 2v2 battle or a tournament ----
// Seats 0 and 1 are one side, 2 and 3 the other. The computer takes the empty ones.
const seatsIn = p => (p.kind === 'tournament' ? [0, 1, 2, 3, 4, 5, 6, 7] : p.format === 2 ? [0, 2, 1, 3] : [0, 2]);
function showParty(p) {
  const list = p.people.map(({ c, seat }) => ({ id: c.pub, name: c.name, level: c.menu ? 0 : c.level, seat }));
  for (const { c } of p.people) push(c, { t: 'party', kind: p.kind, format: p.format, name: p.name, host: p.host.pub, people: list });
}
const freeSeat = p => seatsIn(p).find(n => !p.people.some(x => x.seat === n));
function joinParty(p, c) {
  const seat = freeSeat(p);
  if (seat === undefined) return push(c, { t: 'full' });
  c.party = p;
  c.challenged = null;
  p.people.push({ c, seat });
  showParty(p);
}
function quitParty(c) {
  const p = c.party;
  if (!p) return;
  c.party = null;
  p.people = p.people.filter(x => x.c !== c);
  if (!p.people.length) return;
  if (p.host === c) p.host = p.people[0].c;
  showParty(p);
}
function closeParty(p) { for (const { c } of p.people) c.party = null; }

function go(c) {
  const p = c.party;
  if (!p || p.host !== c) return;
  if (p.kind === 'tournament') {
    closeParty(p);
    return startTournament(p);
  }
  const at = n => p.people.find(x => x.seat === n)?.c;
  const sides = (p.format === 2 ? [[0, 1], [2, 3]] : [[0], [2]]).map(side => side.map(at));
  // Battles for gold are between players. Sandbox can be played alone.
  if (p.kind === 'team' && sides.some((side, i) => side.some(x => !x) && !sides[1 - i].some(x => x))) {
    return push(c, { t: 'cant', reason: 'A 2v2 needs at least two players. The computer can fill the other places.' });
  }
  closeParty(p);
  if (p.kind === 'sandbox') {
    const m = createMatch('sandbox', sides.map(side => side.map(x => (x ? player(x) : { c: null, name: '', bot: true }))));
    for (const s of people(m)) push(s.c, { t: 'pick', others: people(m).filter(o => o !== s).map(o => ({ id: o.c.pub, name: o.name, ally: sideOf(m, o.c) === sideOf(m, s.c) })), computers: m.sides.flat().some(o => o.bot) });
    return;
  }
  const levels = p.people.map(x => x.c.level);
  const level = levels.reduce((a, b) => a + b, 0) / levels.length;
  const names = p.people.map(x => x.c.name);
  begin(createMatch('team', sides.map(side => side.map(x => {
    if (x) return player(x);
    const bot = computer(foe(level, names));
    names.push(bot.name);
    return bot;
  }))));
}

// ---- Tournaments: eight gladiators, three rounds ----
// entrant: {c, name, dna, power}. A round is a list of bouts {a, b, winner, playing}.
function startTournament(p) {
  const [need, arena, name, champion] = tournaments[p.number - 1];
  const list = p.people.map(x => x.c);
  for (let i = list.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [list[i], list[j]] = [list[j], list[i]];
  }
  const level = list.reduce((n, c) => n + c.level, 0) / list.length;
  const entrants = Array(8);
  // Spread the players out, so they meet as late as possible.
  [0, 4, 2, 6, 1, 5, 3, 7].forEach((at, i) => {
    const c = list[i];
    if (c) entrants[at] = { c, name: c.name };
  });
  const names = list.map(c => c.name);
  if (!entrants[7]) entrants[7] = { c: null, ...computer(champion), power: level + 12 };
  for (let i = 0; i < 8; i++) {
    if (entrants[i]) continue;
    const dna = foe(level + crypto.randomInt(-1, 2), names);
    entrants[i] = { c: null, ...computer(dna), power: Number(dna.split(',')[24]) };
    names.push(entrants[i].name);
  }
  const t = { number: p.number, need, arena, name, rounds: [], watching: new Set(list), champion: null };
  for (const c of list) {
    c.tour = t;
    c.nextFor = 0;
  }
  nextRound(t, entrants);
}
function nextRound(t, entrants) {
  const bouts = [];
  for (let i = 0; i < entrants.length; i += 2) bouts.push({ t, a: entrants[i], b: entrants[i + 1], winner: null, playing: false });
  t.rounds.push(bouts);
  for (const b of bouts) {
    if (b.a.gone || b.b.gone) b.winner = b.a.gone ? b.b : b.a;
    else if (!b.a.c && !b.b.c) b.winner = crypto.randomInt(1000) / 1000 < b.a.power ** 2 / (b.a.power ** 2 + b.b.power ** 2) ? b.a : b.b;
  }
  checkRound(t);
}
const open = t => t.rounds.at(-1).filter(b => !b.winner);
function settleBout(b, side) {
  if (b.winner) return;
  b.winner = side === 0 ? b.a : b.b;
  checkRound(b.t);
}
function checkRound(t) {
  if (!open(t).length) {
    const winners = t.rounds.at(-1).map(b => b.winner);
    if (winners.length > 1) return nextRound(t, winners);
    t.champion = winners[0];
    showBracket(t);
    if (t.champion.c) push(t.champion.c, { t: 'champion', number: t.number, need: t.need, name: t.name });
    for (const c of t.watching) c.tour = null;
    return lobby();
  }
  showBracket(t);
  // Wait until everyone still in is back in town.
  const waiting = open(t).filter(b => !b.playing);
  const here = waiting.flatMap(b => [b.a, b.b]).filter(e => e.c);
  if (waiting.length !== open(t).length || here.some(e => e.c.nextFor !== t.rounds.length || e.c.match || !e.c.dna)) return;
  for (const b of waiting) {
    b.playing = true;
    begin(createMatch('tournament', [b.a, b.b].map(e => [e.c ? player(e.c) : computer(e.dna)]), { bout: b }), t.arena);
  }
  showBracket(t);
  lobby();
}
function showBracket(t) {
  const rounds = t.rounds.map(r => r.map(({ a, b, winner, playing }) => ({ names: [a.name, b.name], ids: [a.c?.pub, b.c?.pub], winner: winner ? (winner === a ? 0 : 1) : -1, playing: playing && !winner })));
  for (const c of t.watching) {
    const mine = open(t).some(b => b.a.c === c || b.b.c === c);
    push(c, { t: 'bracket', name: t.name, rounds, round: t.rounds.length, champion: t.champion?.name, won: t.champion?.c === c, in: mine || t.rounds.at(-1).some(b => b.winner?.c === c) });
  }
}
function quitTour(c) {
  const t = c.tour;
  if (!t) return;
  c.tour = null;
  t.watching.delete(c);
  const b = open(t).find(x => x.a.c === c || x.b.c === c);
  const side = b && b.a.c === c ? 1 : 0;
  // If they had already won this round, their next opponent goes straight through.
  for (const x of t.rounds.at(-1)) for (const e of [x.a, x.b]) if (e.c === c) Object.assign(e, { c: null, gone: true });
  if (b) settleBout(b, side);
}

function drop(c) {
  if (!clients.delete(c.id)) return;
  for (const o of clients.values()) if (o.challenged?.to === c.pub) o.challenged = null;
  leaveMatch(c, `${c.name} disconnected`);
  quitTour(c);
  quitParty(c);
  if (c.trade) endTrade(c.trade, { reason: `${c.name} disconnected` });
  exitRoom(c);
  if (c.res) c.res.end();
  lobby();
}

const text = (v, max) => String(v || '').replace(/[^\p{L}\p{N} '_.!-]/gu, '').trim().slice(0, max);

// Character sheet: 50 fields, all plain numbers except the name and "most powerful foe".
function cleanDna(v) {
  if (typeof v !== 'string' || v.length > 1500) return null;
  const f = v.split(',').slice(0, 50);
  if (f.length < 50) return null;
  f[0] = text(f[0], 30) || 'Nameless';
  f[28] = '0';
  return f.every((x, i) => i === 0 || /^-?\d{1,12}(\.\d{1,12})?$/.test(x)) ? f.join(',') : null;
}

const STATE = /^(left|right)(\|-?[\d.]+(,-?[\d.]+){40,60}){2}$/;
const SQUAD = /^(-?[\d.]+(,-?[\d.]+){40,60}(\||$)){4}$/; // all four fighters of a 2v2
const goodAct = (l, squad) => {
  const p = typeof l === 'string' && l.length < 4000 ? l.split(';') : [];
  if (p[0] !== 'act' || !/^[a-z_]{3,30}$/.test(p[1]) || !/^\d{1,10}$/.test(p[2]) || !/^[01]$/.test(p[5])) return false;
  if (!squad) return p.length === 6 && p[3] === '00' && STATE.test(p[4]);
  return p.length === 8 && /^([01][23]|[23][01])$/.test(p[3]) && SQUAD.test(p[4]) && /^\d{1,6}$/.test(p[6]) && /^-?\d{1,4}$/.test(p[7]);
};

function handle(c, m) {
  if (m.t === 'status') {
    if (c.match) return; // the sheet is fixed until the match is over
    const dna = m.dna ? cleanDna(m.dna) : null;
    c.dna = dna;
    c.menu = !dna && !!m.menu;
    if (dna) {
      c.name = dna.split(',')[0];
      c.level = Number(dna.split(',')[24]);
      c.gold = Number(dna.split(',')[29]);
    } else {
      exitRoom(c);
      if (c.menu) c.name = text(m.name, 20) || `Player ${c.pub}`;
      if (!c.menu || (c.party && c.party.kind !== 'sandbox')) {
        quitParty(c);
      }
    }
    if (c.trade) {
      if (dna) changeTrade(c, { t: 'sheet' });
      else endTrade(c.trade, { reason: `${c.name} left` });
    }
    if (c.room) showRoom(c.room);
    if (c.party) showParty(c.party);
    if (c.tour) checkRound(c.tour);
    lobby();
  } else if (m.t === 'challenge') {
    const o = byPub(m.to);
    if (MODES.includes(m.mode) && online(o, c) && free(c)) {
      c.challenged = { to: o.pub, mode: m.mode };
      push(o, { t: 'challenge', from: c.pub, name: c.name, level: c.level, mode: m.mode });
    }
  } else if (m.t === 'decline') {
    const o = byPub(m.to);
    if (o && o.challenged?.to === c.pub) {
      o.challenged = null;
      push(o, { t: 'declined', name: c.name });
    }
  } else if (m.t === 'accept') {
    const o = byPub(m.to);
    if (!o || o.challenged?.to !== c.pub || !free(o)) return push(c, { t: 'gone' });
    if (!free(c)) return push(c, { t: 'cant', reason: CANT_NOW });
    const mode = o.challenged.mode;
    if (mode === 'trade') {
      startTrade(o, c);
      return lobby();
    }
    if (mode === 'coop') {
      const names = [o.name, c.name];
      const bots = [o.level, c.level].map(level => {
        const bot = computer(foe(level, names));
        names.push(bot.name);
        return bot;
      });
      begin(createMatch('coop', [[player(o), player(c)], bots]));
    } else begin(createMatch('versus', [[player(o)], [player(c)]]));
    lobby();
  } else if (m.t === 'loadout') {
    const s = c.match && !c.match.started && c.match.sides.flat().find(x => x.c === c);
    if (!s || s.loadout) return;
    if (!sandboxDna(m.loadout, c.name)) return push(c, { t: 'badloadout' });
    s.loadout = m.loadout;
    toOthers(c.match, c, { t: 'peerready', id: c.pub, ready: true });
    readyUp(c.match);
  } else if (m.t === 'unready') {
    // Too late once everyone is ready: the match has started.
    if (c.match && !c.match.started) {
      c.match.sides.flat().find(x => x.c === c).loadout = null;
      toOthers(c.match, c, { t: 'peerready', id: c.pub, ready: false });
    }
  } else if (m.t === 'picking') {
    const who = characters.find(x => x.id === m.char);
    const level = levels.find(x => x[0] === m.level);
    if (c.match && !c.match.started && who && level) toOthers(c.match, c, { t: 'peerpick', id: c.pub, char: who.name, level: level[0] });
  } else if (m.t === 'host') {
    if (!['sandbox', 'team', 'tournament'].includes(m.kind) || !freeFor(c, m.kind)) return;
    const p = { kind: m.kind, format: m.kind === 'team' ? 2 : 1, host: c, people: [], name: '' };
    if (m.kind === 'tournament') {
      p.number = Math.max(1, Math.min(18, Number(c.dna.split(',')[30]) || 1));
      const [need, , name] = tournaments[p.number - 1];
      p.name = name;
      if (c.level < need) return push(c, { t: 'cant', reason: `You need to be level ${need} to host the ${name}. You can still be invited to one` });
    }
    joinParty(p, c);
    lobby();
  } else if (m.t === 'ask') {
    const o = byPub(m.to);
    if (c.party && online(o, c) && o.party !== c.party) {
      o.invites.add(c.pub);
      push(o, { t: 'invited', from: c.pub, name: c.name, kind: c.party.kind, event: c.party.name });
    }
  } else if (m.t === 'join') {
    const o = byPub(m.to);
    if (!c.invites.has(m.to)) return;
    if (o?.party && !freeFor(c, o.party.kind)) return push(c, { t: 'cant', reason: CANT_NOW });
    c.invites.delete(m.to);
    if (!o?.party) return push(c, { t: 'gone' });
    joinParty(o.party, c);
    lobby();
  } else if (m.t === 'seat') {
    const p = c.party;
    if (!p || p.kind === 'tournament' || !seatsIn(p).includes(m.seat) || p.people.some(x => x.seat === m.seat)) return;
    p.people.find(x => x.c === c).seat = m.seat;
    showParty(p);
  } else if (m.t === 'format') {
    const p = c.party;
    if (!p || p.host !== c || p.kind !== 'sandbox' || ![1, 2].includes(m.format)) return;
    if (m.format === 1 && p.people.length > 2) return push(c, { t: 'cant', reason: 'Only two players fit in a 1v1' });
    p.format = m.format;
    if (m.format === 1) p.people.forEach((x, i) => { x.seat = i * 2; });
    showParty(p);
  } else if (m.t === 'go') {
    go(c);
    lobby();
  } else if (m.t === 'quit') {
    quitParty(c);
    lobby();
  } else if (m.t === 'next') {
    if (!c.tour) return;
    c.nextFor = m.round;
    checkRound(c.tour);
  } else if (m.t === 'quittour') {
    leaveMatch(c, `${c.name} left the match`);
    quitTour(c);
    lobby();
  } else if (['tradegold', 'tradeslot', 'tradeok'].includes(m.t)) {
    if (c.trade) {
      changeTrade(c, m);
      if (!c.trade) lobby();
    }
  } else if (m.t === 'tradequit') {
    if (c.trade) endTrade(c.trade, { reason: `${c.name} called off the trade` });
    lobby();
  } else if (m.t === 'casino') {
    if (!free(c)) return;
    if (casino.people.length < 6) enter(c, casino);
    else push(c, { t: 'full' });
  } else if (m.t === 'home') {
    const house = cleanHouse(m.house);
    if (house && free(c)) enter(c, { kind: 'house', owner: c, house, people: [] });
  } else if (m.t === 'decorate') {
    const house = cleanHouse(m.house);
    if (house && c.room?.owner === c) {
      c.room.house = house;
      showRoom(c.room);
    }
  } else if (m.t === 'invite') {
    const o = byPub(m.to);
    if (c.room?.owner === c && online(o, c) && o.room !== c.room) {
      o.invites.add(c.pub);
      push(o, { t: 'invited', from: c.pub, name: c.name, kind: 'house' });
    }
  } else if (m.t === 'refuse') {
    if (c.invites.delete(m.to)) {
      const o = byPub(m.to);
      if (o) push(o, { t: 'declined', name: c.name });
    }
  } else if (m.t === 'visit') {
    const o = byPub(m.to);
    if (!c.invites.has(m.to)) return;
    if (!free(c)) return push(c, { t: 'cant', reason: CANT_NOW });
    c.invites.delete(m.to);
    if (!o || o.room?.owner !== o) push(c, { t: 'gone' });
    else if (o.room.people.length >= houseSpots.length) push(c, { t: 'full' });
    else enter(c, o.room);
  } else if (m.t === 'exit') {
    exitRoom(c);
    lobby();
  } else if (m.t === 'bet') {
    if (c.room === casino) table.bet(c, m.amount);
  } else if (m.t === 'play') {
    if (c.room === casino) table.move(c, m.move);
  } else if (m.t === 'act') {
    const match = c.match;
    if (!match?.started || match.over || match.loser) return;
    const squad = match.sides[0].length > 1;
    if (goodAct(m.line, squad)) {
      if (!squad) return toOthers(match, c, { t: 'act', line: m.line });
      // Teammates choose at the same time. The first choice to arrive for each turn
      // counts, and everyone plays it, including whoever sent it.
      if (Number(m.line.split(';')[6]) !== match.turn) return;
      match.turn += 1;
      for (const s of people(match)) push(s.c, { t: 'act', line: m.line });
    }
    else {
      console.log('rejected a malformed action from', c.name);
      push(c, { t: 'peerleft', reason: 'The match went out of sync' });
      leaveMatch(c, 'The match went out of sync');
    }
  } else if (m.t === 'fallen') {
    if (c.match?.mode === 'versus') fall(c.match, m.me ? c : people(c.match).find(s => s.c !== c)?.c);
  } else if (m.t === 'yield') {
    if (c.match?.started) fall(c.match, c);
  } else if (m.t === 'verdict') {
    if (c.match?.loser && c.match.loser !== c) fate(c.match, m.kill === true);
  } else if (m.t === 'end') {
    const match = c.match;
    if (!match?.started) return;
    const side = sideOf(match, c);
    const winner = m.result === 'win' ? side : 1 - side;
    for (const s of people(match)) if (s.c !== c) push(s.c, { t: 'peerend', result: sideOf(match, s.c) === winner ? 'win' : 'lose' });
    decided(match, winner);
  } else if (m.t === 'leave') {
    leaveMatch(c, `${c.name} left the match`);
    lobby();
  }
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  const id = url.searchParams.get('id') || '';
  if (req.method === 'GET' && url.pathname === '/events') {
    if (!/^[0-9a-f]{32}$/.test(id)) return res.writeHead(400).end();
    let c = clients.get(id);
    if (!c) {
      if (clients.size >= 32) return res.writeHead(503).end();
      c = { id, pub: nextPub++, name: '', level: 0, dna: null, menu: false, match: null, party: null, tour: null, trade: null, nextFor: 0, room: null, gold: 0, invites: new Set(), challenged: null, res: null, log: [], lastEvent: 0, lastSeq: 0, timer: null };
      clients.set(id, c);
    }
    clearTimeout(c.timer);
    if (c.res) c.res.end();
    c.res = res;
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store' });
    res.write('retry: 1000\n\n');
    const seen = Number(req.headers['last-event-id'] || 0);
    for (const [n, data] of c.log) if (n > seen) res.write(`id: ${n}\ndata: ${data}\n\n`);
    res.on('close', () => {
      if (c.res !== res) return;
      c.res = null;
      c.timer = setTimeout(() => drop(c), GRACE_MS);
    });
    return lobby();
  }
  if (req.method === 'POST' && url.pathname === '/send') {
    let body = '';
    req.on('data', d => {
      body += d;
      if (body.length > 8000) req.destroy();
    });
    req.on('end', () => {
      const c = clients.get(id);
      let m;
      try { m = JSON.parse(body); } catch { return res.writeHead(400).end(); }
      if (!c || !m) return res.writeHead(410).end();
      res.writeHead(204).end();
      if (!(m.seq > c.lastSeq)) return; // a retry of something already handled
      c.lastSeq = m.seq;
      handle(c, m);
    });
    return;
  }
  const file = req.method === 'GET' && files.get(url.pathname);
  if (!file) return res.writeHead(404).end('Not found');
  res.writeHead(200, {
    'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream',
    'Cache-Control': 'no-cache',
    // Keeps the game from calling its long-dead ad and tracking servers.
    // 'unsafe-eval' is needed by Ruffle's bridge between the game and the page.
    'Content-Security-Policy': "default-src 'self' data: blob:; script-src 'self' 'unsafe-eval'; style-src 'self' 'unsafe-inline'; connect-src 'self' data: blob:",
  });
  fs.createReadStream(file).pipe(res);
});

setInterval(() => { for (const c of clients.values()) if (c.res) c.res.write(': ping\n\n'); }, 5000).unref();
server.on('error', e => {
  console.error(e.code === 'EADDRINUSE' ? `Port ${PORT} is already in use. Try: node server.js 8081` : e.message);
  process.exit(1);
});
server.listen(PORT, () => {
  console.log('Swords and Sandals 2 multiplayer is running.\n');
  console.log(`  On this PC:       http://localhost:${PORT}`);
  for (const [name, list] of Object.entries(os.networkInterfaces()))
    for (const a of list) if (a.family === 'IPv4' && !a.internal) console.log(`  Other players:    http://${a.address}:${PORT}   (${name})`);
  console.log('\nLeave this window open while you play. Ctrl+C stops it.');
});
