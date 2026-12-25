// LAN server for Swords and Sandals 2 multiplayer. No dependencies.
// Browser -> server: POST /send. Server -> browser: server-sent events on /events.
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { sandboxDna, characters, levels } = require('./public/catalog.js');
const { foe } = require('./foes.js');
const { cleanHouse, houseSpots } = require('./public/rooms.js');
const { Table } = require('./blackjack.js');

const PORT = Number(process.argv[2] || process.env.PORT || 8080);
const PUBLIC = path.join(__dirname, 'public');
const GRACE_MS = Number(process.env.GRACE_MS || 12000); // time to reconnect before losing the match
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
const MODES = ['versus', 'sandbox', 'coop'];

function push(c, msg) {
  const id = ++c.lastEvent;
  c.log.push([id, JSON.stringify(msg)]);
  if (c.log.length > 100) c.log.shift();
  if (c.res) c.res.write(`id: ${id}\ndata: ${JSON.stringify(msg)}\n\n`);
}
const byPub = pub => [...clients.values()].find(c => c.pub === pub);

function lobby() {
  const all = [...clients.values()].filter(c => c.name);
  for (const c of clients.values()) {
    push(c, { t: 'lobby', me: c.pub, players: all.map(o => ({ id: o.pub, name: o.name, level: o.level, state: o.peer ? 'fighting' : o.room ? (o.room === casino ? 'casino' : 'house') : o.dna ? 'ready' : 'busy', dna: o.peer || o.room ? null : o.dna })) });
  }
}

// ---- Rooms: the casino, and one house per owner while they are at home ----
const casino = { kind: 'casino', people: [] };
const table = new Table({
  pay(c, amount) {
    c.gold += amount;
    push(c, { t: 'pay', amount });
  },
  changed() { for (const c of casino.people) push(c, { t: 'table', ...table.view() }); },
});
const free = c => c && c.dna && !c.peer && !c.room;

function showRoom(room) {
  const people = room.people.map(p => ({ id: p.pub, name: p.name, dna: p.dna }));
  for (const c of room.people) push(c, { t: 'room', kind: room.kind, owner: room.owner?.pub, ownerName: room.owner?.name, house: room.house, people });
}
function enter(c, room) {
  c.room = room;
  room.people.push(c);
  c.invites.clear();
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

function endMatch(c, reason) {
  const p = c.peer;
  c.peer = c.loadout = null;
  if (p) {
    p.peer = p.loadout = null;
    push(p, { t: 'peerleft', reason });
  }
}

// Both players are paired and, in sandbox, have picked a loadout.
function begin(c, o) {
  const sandbox = c.mode === 'sandbox';
  const sheet = p => (sandbox ? p.loadout : p.dna);
  const base = { t: 'start', mode: c.mode, arena: crypto.randomInt(1, 7), foes: [] };
  if (c.mode === 'coop') {
    const a = foe(c.level);
    base.foes = [a, foe(o.level, a.split(',')[0])];
  }
  const cFirst = crypto.randomInt(2) === 0;
  push(c, { ...base, name: o.name, mine: sheet(c), theirs: sheet(o), first: cFirst });
  push(o, { ...base, name: c.name, mine: sheet(o), theirs: sheet(c), first: !cFirst });
}

function drop(c) {
  if (!clients.delete(c.id)) return;
  for (const o of clients.values()) if (o.challenged?.to === c.pub) o.challenged = null;
  endMatch(c, 'Opponent disconnected');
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
const goodAct = l => {
  const p = typeof l === 'string' && l.length < 2000 ? l.split(';') : [];
  return p.length === 5 && p[0] === 'act' && /^[a-z_]{3,30}$/.test(p[1]) && /^\d{1,10}$/.test(p[2]) && /^(0|[01][01])$/.test(p[3]) && STATE.test(p[4]);
};

function handle(c, m) {
  if (m.t === 'status') {
    if (c.peer) return; // the sheet is fixed until the match is over
    const dna = m.dna ? cleanDna(m.dna) : null;
    c.dna = dna;
    if (dna) {
      c.name = dna.split(',')[0];
      c.level = Number(dna.split(',')[24]);
      c.gold = Number(dna.split(',')[29]);
    } else exitRoom(c);
    if (c.room) showRoom(c.room);
    if (!dna) {
      c.invites.clear();
    }
    lobby();
  } else if (m.t === 'challenge') {
    const o = byPub(m.to);
    if (MODES.includes(m.mode) && o !== c && free(o) && free(c)) {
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
    if (!o || o.challenged?.to !== c.pub || !free(o) || !free(c)) return push(c, { t: 'gone' });
    c.mode = o.mode = o.challenged.mode;
    o.challenged = c.challenged = null;
    c.loadout = o.loadout = null;
    c.peer = o;
    o.peer = c;
    if (c.mode === 'sandbox') {
      push(c, { t: 'pick', name: o.name });
      push(o, { t: 'pick', name: c.name });
    } else begin(c, o);
    lobby();
  } else if (m.t === 'loadout') {
    if (!c.peer || c.mode !== 'sandbox' || c.loadout) return;
    c.loadout = sandboxDna(m.loadout, c.name);
    if (!c.loadout) push(c, { t: 'badloadout' });
    else if (c.peer.loadout) begin(c, c.peer);
    else push(c.peer, { t: 'peerready', ready: true });
  } else if (m.t === 'unready') {
    // Too late once both are ready: the match has started.
    if (c.peer && c.loadout && !c.peer.loadout) {
      c.loadout = null;
      push(c.peer, { t: 'peerready', ready: false });
    }
  } else if (m.t === 'picking') {
    const who = characters.find(x => x.id === m.char);
    const level = levels.find(x => x[0] === m.level);
    if (c.peer && who && level) push(c.peer, { t: 'peerpick', char: who.name, level: level[0] });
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
    if (c.room?.owner === c && free(o)) {
      o.invites.add(c.pub);
      push(o, { t: 'invited', from: c.pub, name: c.name });
    }
  } else if (m.t === 'visit') {
    const o = byPub(m.to);
    if (!free(c) || !c.invites.has(m.to)) return;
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
    if (!c.peer) return;
    if (goodAct(m.line)) push(c.peer, { t: 'act', line: m.line });
    else {
      console.log('rejected a malformed action from', c.name);
      push(c, { t: 'peerleft', reason: 'The match went out of sync' });
      endMatch(c, 'The match went out of sync');
    }
  } else if (m.t === 'end') {
    const won = (m.result === 'win') === (c.mode === 'coop'); // teammates share the result
    if (c.peer) push(c.peer, { t: 'peerend', result: won ? 'win' : 'lose' });
  } else if (m.t === 'leave') {
    endMatch(c, m.finished ? 'finished' : 'Opponent left the match');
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
      c = { id, pub: nextPub++, name: '', level: 0, dna: null, peer: null, mode: 'versus', loadout: null, room: null, gold: 0, invites: new Set(), challenged: null, res: null, log: [], lastEvent: 0, lastSeq: 0, timer: null };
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
