'use strict';
const $ = id => document.getElementById(id);
const id = [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, '0')).join('');

// ---- server link -------------------------------------------------------
let seq = 0;
let chain = Promise.resolve();
function send(msg) {
  const body = JSON.stringify({ ...msg, seq: ++seq });
  chain = chain.then(async () => {
    for (let i = 0; i < 12; i++) {
      try {
        const r = await fetch('/send?id=' + id, { method: 'POST', body });
        if (r.ok || r.status === 410) return;
      } catch { /* retry below */ }
      await new Promise(f => setTimeout(f, 800));
    }
  });
}

// ---- game --------------------------------------------------------------
window.RufflePlayer = window.RufflePlayer || {};
const player = window.RufflePlayer.newest().createPlayer();
$('stage').append(player);
let loaded = false;
let match = null;   // {name, mode, picking, turn, mine, team, result, prize}
let lastDna = null;
let players = [];
let me = 0;
let challenger = null;
let note = '';

const MODES = {
  versus: { button: 'Duel', invite: 'challenges you to a duel. The winner earns gold.' },
  sandbox: { button: 'Sandbox', invite: 'challenges you to a sandbox duel. You each pick a fighter, level and gear. No gold.' },
  coop: { button: 'Co-op 2v2', invite: 'wants you as a partner against two computer gladiators. You both earn gold if you win.' },
};

const toGame = line => player.mpToGame(line);

// Called by the game. Deferred, because Flash is still mid-script here.
window.mpFromGame = line => { setTimeout(() => fromGame(line), 0); };

function fromGame(line) {
  const [kind, a, b] = line.split(';');
  if (kind === 'loaded') {
    loaded = true;
    showCrowd();
  }
  else if (kind === 'visit') visit(a);
  else if (kind === 'player' && lastDna && !match && !room) openPlayers(Number(a));
  else if (kind === 'act' && match) {
    match.turn = 'Fighting…';
    match.mine = false;
    send({ t: 'act', line });
  } else if (kind === 'turn' && match) {
    match.mine = a === 'you';
    match.turn = match.mine ? 'Your turn. Choose an action.' : `Waiting for ${match.name}…`;
  } else if (kind === 'team' && match) match.team = line.split(';').slice(1).map(Number);
  else if (kind === 'end' && match) {
    match.prize = Number(b) || 0;
    finish(a, true);
  } else if (kind === 'prize' && match) match.prize = Number(a) || 0;
  else if (kind === 'refused') {
    send({ t: 'leave' });
    match = null;
    note = 'You need to be in the town square to fight.';
  }
  draw();
}

// Everyone else who is in the town square, for the game to draw there.
let crowdLine = 'town';
function showCrowd() {
  const line = ['town', ...players.filter(p => p.id !== me && p.dna).map(p => `${p.id}:${p.dna}`)].join(';');
  if (!loaded || line === crowdLine) return;
  crowdLine = line;
  toGame(line);
}

function finish(result, tell) {
  if (match.result) return;
  match.result = result;
  if (tell) send({ t: 'end', result });
}

function leave() {
  if (!match) return;
  const { picking } = match;
  send({ t: 'leave', finished: !!match.result });
  toGame(picking ? 'preview' : 'leave');
  match = null;
  draw();
}

function poll() {
  if (!loaded || match) return;
  const s = player.mpStatus().split(';');
  const dna = s[0] === 'true' ? s.slice(5).join(';') : '';
  if (dna !== lastDna) {
    lastDna = dna;
    send({ t: 'status', dna });
    draw();
  }
}
setInterval(poll, 700);

// ---- messages ----------------------------------------------------------
const on = {
  lobby(m) {
    me = m.me;
    players = m.players;
    showCrowd();
    if (challenger && !players.some(p => p.id === challenger.from && p.state === 'ready')) challenger = null;
  },
  challenge(m) { if (!match) challenger = m; },
  declined(m) { note = `${m.name} declined your challenge.`; },
  gone() { note = 'That player is no longer available.'; },
  full() { note = 'There is no room left inside.'; },
  room(m) {
    if (match) return;
    room = m;
    challenger = invite = null;
    shopping = false;
    if (justBought) roomMenu = 'decorate';
    justBought = false;
    showRoom();
  },
  table(m) {
    if (!room) return;
    const seats = v => v?.seats.map(s => s.id).join();
    const moved = seats(tableView) !== seats(m);
    if (m.phase === 'bet' && tableView?.phase !== 'bet') $('betAmount').value = Math.min(lastBet, gold());
    tableView = m;
    tableAt = Date.now();
    if (moved) showRoom();
  },
  pay(m) { toGame('pay;' + m.amount); poll(); },
  invited(m) { if (!match && !room) invite = m; },
  closed(m) { closeRoom(); note = `${m.name} left, so you are back in town.`; },
  pick(m) {
    challenger = null;
    note = '';
    match = { name: m.name, mode: 'sandbox', picking: true, result: null };
    openSelect();
  },
  peerpick(m) { if (match) match.theirPick = `${m.char}, level ${m.level}`; },
  peerready(m) { if (match) match.theirReady = m.ready; },
  badloadout() { note = 'The server rejected that loadout.'; leave(); },
  start(m) {
    challenger = null;
    note = '';
    match = { name: m.name, mode: m.mode, result: null, prize: 0, turn: 'The fight is starting…', names: [m.first ? m.mine : m.theirs, m.first ? m.theirs : m.mine, ...m.foes].map(d => d.split(',')[0]) };
    lastDna = null;
    toGame(['start', m.mode, m.first ? 1 : 0, m.arena, m.mine, m.theirs, ...m.foes].join(';'));
  },
  act(m) {
    if (!match) return;
    if (match.mode === 'coop' && !match.mine) match.turn = `${match.name} is fighting…`;
    toGame(m.line);
  },
  peerend(m) {
    // Normally both games reach the same ending on their own. This is a fallback.
    const current = match;
    setTimeout(() => {
      if (match && match === current && !match.result) toGame('force;' + m.result);
    }, 10000);
  },
  peerleft(m) {
    if (!match || match.result) return;
    if (match.picking) {
      match = null;
      toGame('preview');
      note = `${m.reason}.`;
      return;
    }
    match.result = 'left';
    match.reason = m.reason;
    toGame('claim'); // a win by forfeit still pays, once the fight was under way
  },
};
const events = new EventSource('/events?id=' + id);
events.onmessage = e => {
  const m = JSON.parse(e.data);
  if (on[m.t]) on[m.t](m);
  draw();
};
let online = true;
events.onopen = () => { online = true; draw(); };
events.onerror = () => { online = false; draw(); };

// ---- side panel --------------------------------------------------------
$('accept').onclick = () => { send({ t: 'accept', to: challenger.from }); challenger = null; draw(); };
$('decline').onclick = () => { send({ t: 'decline', to: challenger.from }); challenger = null; draw(); };
$('leave').onclick = leave;
$('tag').onclick = () => toGame('tag');

// ---- sandbox character select ------------------------------------------
const C = window.Catalog;
const PIECES = { helmet: 'Helmet', shoulderguard: 'Shoulders', breastplate: 'Breastplate', gauntlet: 'Gauntlets', greaves: 'Greaves', shinguard: 'Shin guards', boot: 'Boots', shield: 'Shield' };
let fighter = null; // the loadout being built
let slot = null;    // gear slot whose choices are showing
let ready = false;

const nameIn = (list, id) => list.find(x => x[0] === id)?.[1] || 'Empty';
const damage = w => `${Math.min(w[2], w[3])}–${Math.max(w[2], w[3])} damage`;

// Everything that can go in a slot: {id, name, note, level, icon}
function choices(key) {
  if (key === 'weapon' || key === 'ranged') {
    const list = (key === 'weapon' ? C.melee : C.ranged).map(w => ({ id: w[0], name: w[1], note: damage(w), level: C.weaponLevel(w[0]), icon: 'weapon' + w[0] }));
    return key === 'ranged' ? [...list, { id: 0, name: 'None', level: 0 }] : list;
  }
  if (key.startsWith('item')) return [...C.items.map(i => ({ id: i[0], name: i[1], note: i[2], level: C.itemLevel(i[0]), icon: 'item' + i[0] })), { id: 1, name: 'Empty', level: 0 }];
  if (key === 'set') return C.armour.map(a => ({ id: a[0], name: a[1], level: C.armourLevel(a[0]), icon: 'breastplate' + a[0] }));
  return [...C.armourFor(key).map(a => ({ id: a[0], name: a[1], level: C.armourLevel(a[0]), icon: key + a[0] })), { id: 0, name: 'None', level: 0 }];
}
const valueOf = key => (key === 'set' ? null : key.startsWith('item') ? fighter.items[key[4]] : fighter[key]);

function tile(label, name, icon, extra = {}) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'tile';
  if (icon) {
    const img = new Image();
    img.src = `gear/${icon}.svg`;
    img.alt = '';
    img.loading = 'lazy';
    b.append(img);
  } else b.append(Object.assign(document.createElement('i'), { textContent: '–' }));
  if (label) b.append(Object.assign(document.createElement('small'), { textContent: label }));
  b.append(Object.assign(document.createElement('span'), { textContent: name }));
  if (extra.title) b.title = extra.title;
  b.setAttribute('aria-pressed', !!extra.on);
  b.disabled = !!extra.locked || ready;
  b.onclick = extra.click;
  return b;
}

function change(patch) {
  Object.assign(fighter, patch);
  drawSelect();
}
function put(key, id) {
  if (key === 'set') {
    const patch = {};
    for (const p of C.pieces) if (p !== 'shield') patch[p] = id;
    change(patch);
  } else if (key.startsWith('item')) change({ items: fighter.items.map((v, i) => (i === Number(key[4]) ? id : v)) });
  else change({ [key]: id });
}
function pickKit(char, level) {
  fighter = C.kit(char, level);
  slot = null;
  send({ t: 'picking', char, level });
  drawSelect();
}

function drawSelect() {
  const focus = document.activeElement?.dataset?.key;
  const keyed = (el, key) => { el.dataset.key = key; return el; };
  $('chars').replaceChildren(...C.characters.map(c => {
    const b = keyed(tile(c.about, c.name, null, { on: c.id === fighter.char, click: () => pickKit(c.id, fighter.level) }), 'char-' + c.id);
    const img = new Image();
    img.src = `portraits/${c.id}.png`;
    img.alt = '';
    b.firstChild.replaceWith(img);
    return b;
  }));
  $('levels').replaceChildren(...C.levels.map(([n, name]) => {
    const b = keyed(document.createElement('button'), 'level-' + n);
    b.className = 'level';
    b.disabled = ready;
    b.setAttribute('aria-pressed', n === fighter.level);
    b.append(Object.assign(document.createElement('b'), { textContent: n }), ' ' + name);
    b.onclick = () => pickKit(fighter.char, n);
    return b;
  }));
  $('stats').replaceChildren(...C.statsFor(fighter.char, fighter.level).map((v, i) => {
    const d = document.createElement('div');
    const m = document.createElement('meter');
    m.max = 50;
    m.value = v;
    m.setAttribute('aria-label', C.statNames[i]);
    d.append(C.statNames[i], m, String(v));
    return d;
  }));

  const slotTile = (key, label) => {
    const c = choices(key).find(x => x.id === valueOf(key));
    return keyed(tile(label, c.name, c.icon, { on: slot === key, title: c.note, click: () => { slot = slot === key ? null : key; drawSelect(); } }), 'slot-' + key);
  };
  $('gear').replaceChildren(
    slotTile('weapon', 'Main weapon'), slotTile('ranged', 'Ranged'),
    ...C.pieces.map(p => slotTile(p, PIECES[p])),
    ...fighter.items.slice(0, C.slots(fighter.level)).map((_, i) => slotTile('item' + i, `Item ${i + 1}`)));

  $('picker').hidden = !slot;
  if (slot) {
    const armour = slot in PIECES && slot !== 'shield';
    $('pickerTitle').textContent = slot in PIECES ? PIECES[slot] : slot === 'weapon' ? 'Main weapon' : slot === 'ranged' ? 'Ranged weapon' : `Item ${Number(slot[4]) + 1}`;
    const ench = slot === 'weapon' || slot === 'ranged' ? slot + 'Enchant' : null;
    $('enchants').hidden = !ench;
    $('enchants').replaceChildren(...(ench ? C.enchantments.map(([id, name]) => {
      const b = keyed(document.createElement('button'), 'ench-' + id);
      b.className = 'level';
      b.disabled = ready;
      b.textContent = id ? name : 'No enchantment';
      b.setAttribute('aria-pressed', fighter[ench] === id);
      b.onclick = () => change({ [ench]: id });
      return b;
    }) : []));
    $('wholeSet').hidden = !armour || !valueOf(slot);
    $('wholeSet').disabled = ready;
    $('wholeSet').textContent = `Wear the whole ${nameIn(C.armour, valueOf(slot))} set`;
    $('wholeSet').onclick = () => put('set', valueOf(slot));
    $('options').replaceChildren(...choices(slot).sort((a, b) => a.level - b.level).map(c => {
      const locked = c.level > fighter.level;
      return keyed(tile(locked ? `Level ${c.level}` : slot === 'weapon' || slot === 'ranged' ? c.note : '', c.name, c.icon, { on: c.id === valueOf(slot), locked, title: c.note, click: () => put(slot, c.id) }), 'opt-' + c.id);
    }));
  }
  $('ready').textContent = ready ? 'Change my mind' : 'Ready';
  if (focus) document.querySelector(`[data-key="${focus}"]`)?.focus({ preventScroll: true });

  // The game draws the fighter, so what you see is what will fight.
  const f = C.sandboxDna(fighter, myName).split(',');
  if (slot === 'ranged' && fighter.ranged) f[49] = 2;
  if (slot === 'weapon') f[49] = 1;
  toGame('preview;' + f.join(','));
}

let myName = '';
function openSelect() {
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem('sandboxFighter')); } catch { /* start fresh */ }
  myName = (lastDna || 'You').split(',')[0];
  fighter = C.sandboxDna(saved, myName) ? saved : C.kit('gladiator', 20);
  slot = null;
  ready = false;
  send({ t: 'picking', char: fighter.char, level: fighter.level });
  drawSelect();
}
$('ready').onclick = () => {
  ready = !ready;
  if (ready) {
    localStorage.setItem('sandboxFighter', JSON.stringify(fighter));
    send({ t: 'loadout', loadout: fighter });
  } else send({ t: 'unready' });
  drawSelect();
};
$('cancelSelect').onclick = leave;

// ---- rooms: casino and houses ------------------------------------------
const R = window.Rooms;
let room = null;       // latest room message
let tableView = null;  // latest blackjack state
let tableAt = 0;
let invite = null;     // {from, name}
let shopping = false;  // looking at homes for sale
let homeSlot = 'wall';
let justBought = false;
let lastBet = 100;

const gold = () => Number((lastDna || '').split(',')[29]) || 0;
const coins = n => n.toLocaleString('en-US') + ' gold';

// Homes are kept in this browser, one per gladiator:
// {type, wall, floor, slots, owned: [everything bought]}
function readHomes() {
  try { return JSON.parse(localStorage.getItem('homes')) || {}; } catch { return {}; }
}
let home = null;
const loadHome = () => { const h = readHomes()[player.mpWho()]; home = R.cleanHouse(h) ? h : null; };
function saveHome() {
  localStorage.setItem('homes', JSON.stringify({ ...readHomes(), [player.mpWho()]: home }));
  if (room?.owner === me) send({ t: 'decorate', house: home });
}
function spend(price) {
  if (gold() < price) return false;
  if (price) {
    toGame('pay;' + -price);
    poll();
  }
  return true;
}

function visit(where) {
  if (match || room || !lastDna) return;
  note = '';
  if (where === 'casino') send({ t: 'casino' });
  else {
    loadHome();
    if (home) send({ t: 'home', house: home });
    else shopping = true;
  }
  draw();
}
function closeRoom() {
  room = tableView = null;
  shopping = false;
  toGame('room');
}
$('exitRoom').onclick = () => {
  if (room) send({ t: 'exit' });
  closeRoom();
  draw();
};

function showRoom() {
  const put = ([x, y, s], dna) => `${x},${y},${s}:${dna}`;
  if (room.kind === 'casino') {
    const seats = tableView ? tableView.seats : [];
    const people = room.people.map(p => [seats.findIndex(s => s.id === p.id), p]).filter(([i]) => i >= 0);
    const dealer = 'Dealer,1,1,1,3,2,8,8,8,0,8,8,8,1,0,0,9' + ',9'.repeat(7) + ',9,0,125,1,0,0,1,0,0,0,1,1,1,1,1,1,1,0,1,0,0,0,0,0,5,1';
    toGame(['room', R.encode(R.casinoBack()), R.encode(R.casinoFront()), put(R.dealerSpot, dealer), ...people.map(([i, p]) => put(R.casinoSpots[i], p.dna))].join(';'));
  } else {
    toGame(['room', R.encode(R.houseScene(room.house)), '', ...room.people.map((p, i) => put(R.houseSpots[i], p.dna))].join(';'));
  }
}

const RESULTS = { win: 'Win', lose: 'Lose', push: 'Push', bust: 'Bust', blackjack: 'Blackjack!' };
function cardRow(cards, x, y) {
  const d = document.createElement('div');
  d.className = 'cards';
  d.style.left = x / 6.4 + '%';
  d.style.top = y / 4.2 + '%';
  for (const c of cards) {
    const e = document.createElement('span');
    const suit = c.slice(-1);
    e.className = c === '?' ? 'card back' : 'HD'.includes(suit) ? 'card red' : 'card';
    if (c !== '?') e.append(c.slice(0, -1), document.createElement('br'), { S: '♠', H: '♥', D: '♦', C: '♣' }[suit]);
    d.append(e);
  }
  return d;
}

function drawCasino() {
  const v = tableView;
  $('felt').hidden = !v;
  if (!v) return;
  const label = (text, x, y, cls = '') => {
    const e = Object.assign(document.createElement('div'), { className: 'chip ' + cls, textContent: text });
    e.style.left = x / 6.4 + '%';
    e.style.top = y / 4.2 + '%';
    return e;
  };
  const bits = [];
  if (v.dealer.length) bits.push(cardRow(v.dealer, 320, 268), label(v.dealerValue, 320, 308));
  v.seats.forEach((s, i) => {
    const [x] = R.casinoSpots[i];
    if (s.hand.length) bits.push(cardRow(s.hand, x, 310));
    if (s.bet) bits.push(label(s.result ? `${RESULTS[s.result]}${s.won > 0 ? ' +' + s.won.toLocaleString('en-US') : ''}` : `${s.hand.length ? s.value + ' · ' : ''}bet ${s.bet.toLocaleString('en-US')}`, x, 353, s.turn ? 'turn' : s.won > 0 ? 'good' : ''));
  });
  $('felt').replaceChildren(...bits);

  const mine = v.seats.find(s => s.id === me);
  const secs = v.left ? ` ${Math.ceil(Math.max(0, v.left - (Date.now() - tableAt)) / 1000)}s` : '';
  const who = v.seats.find(s => s.turn);
  const name = who && room.people.find(p => p.id === who.id)?.name;
  $('tableText').textContent =
    !mine ? 'Taking a seat…'
    : v.phase === 'bet' ? (mine.bet ? `Bet placed. Waiting for the others…${secs}` : `Place your bet.${secs}`)
    : v.phase === 'play' ? (mine.turn ? `You have ${mine.value}. Your move.${secs}` : who ? `${name} is playing…${secs}` : 'Dealing…')
    : !mine.bet ? 'Next round starts soon.'
    : mine.result === 'push' ? 'A tie. You get your bet back.'
    : mine.won > 0 ? `You won ${coins(mine.won)}!` : `You lost ${coins(mine.bet)}.`;
  $('betForm').hidden = !(mine && v.phase === 'bet' && !mine.bet);
  $('moves').hidden = !mine?.turn;
  $('double').disabled = !mine || mine.hand.length !== 2 || gold() < mine.bet;
}
setInterval(() => { if (tableView) drawCasino(); }, 1000);
function bet(amount) {
  const n = Math.floor(Number(amount));
  if (!(n >= 1)) return;
  if (n > gold()) {
    $('tableText').textContent = `You only have ${coins(gold())}.`;
    return;
  }
  lastBet = n;
  send({ t: 'bet', amount: n });
}
$('betForm').onsubmit = e => { e.preventDefault(); bet($('betAmount').value); };
for (const b of document.querySelectorAll('[data-bet]')) b.onclick = () => {
  const now = Number($('betAmount').value) || 0;
  $('betAmount').value = Math.max(1, Math.min(gold(), b.dataset.bet === 'all' ? gold() : now + Number(b.dataset.bet)));
};
$('clearBet').onclick = () => { $('betAmount').value = 0; };
for (const id of ['hit', 'stand', 'double']) $(id).onclick = () => send({ t: 'play', move: id });

function shopTile(key, name, price, svg, on, click) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'tile';
  b.dataset.key = key;
  const pic = document.createElement('div');
  pic.className = 'pic';
  pic.innerHTML = svg; // built from our own tables, never from other players
  const owned = !price || home?.owned.includes(key);
  const cost = document.createElement('small');
  cost.textContent = on ? 'In use' : owned ? (price ? 'Owned' : '') : coins(price);
  b.append(pic, Object.assign(document.createElement('span'), { textContent: name }), cost);
  b.setAttribute('aria-pressed', on);
  b.disabled = !owned && gold() < price;
  b.onclick = () => {
    if (!owned && !spend(price)) return;
    click();
    if (!owned) home.owned.push(key);
    saveHome();
    draw();
  };
  return b;
}
const BOX = { wall: [-50, -50, 100, 100], floor: [-70, -165, 140, 170], rug: [-185, -50, 370, 100], ceiling: [-70, -5, 140, 90] };

function drawHome() {
  const focus = document.activeElement?.dataset?.key;
  $('homeText').textContent = shopping ? 'Buy a home, then decorate it and invite your friends.' : 'Pick a place, then what goes there.';
  $('homeTypes').replaceChildren(...Object.entries(R.homes).map(([k, [price, name, slots]]) => {
    const look = { type: k, wall: home?.wall || 'planks', floor: home?.floor || 'dirt', slots: home?.slots || {} };
    return shopTile('home-' + k, `${name}, ${slots.length} places`, price, R.toSvg(R.houseScene(look)), home?.type === k, () => {
      const first = !home;
      if (first) home = { type: k, wall: 'planks', floor: 'dirt', slots: {}, owned: [] };
      home.type = k;
      if (first) {
        shopping = false;
        justBought = true;
        send({ t: 'home', house: home });
      }
    });
  }));
  $('homeDecor').hidden = shopping;
  if (shopping) return;

  const places = { wall: 'Wallpaper', floor: 'Floor' };
  for (const s of R.homes[home.type][2]) places['slot-' + s] = R.SLOTS[s][3];
  if (!places[homeSlot]) homeSlot = 'wall';
  $('homeSlots').replaceChildren(...Object.entries(places).map(([k, name]) => {
    const b = Object.assign(document.createElement('button'), { className: 'level', textContent: name });
    b.dataset.key = 'place-' + k;
    b.setAttribute('aria-pressed', k === homeSlot);
    b.onclick = () => { homeSlot = k; draw(); };
    return b;
  }));
  if (homeSlot === 'wall' || homeSlot === 'floor') {
    const list = homeSlot === 'wall' ? R.walls : R.floors;
    $('homeOptions').replaceChildren(...Object.entries(list).map(([k, w]) =>
      shopTile(`${homeSlot}-${k}`, w[1], w[0], homeSlot === 'wall' ? R.toSvg(R.wallShapes(w), '60 20 200 130') : R.toSvg(R.floorShapes(w), '200 235 240 156'), home[homeSlot] === k, () => { home[homeSlot] = k; })));
  } else {
    const s = homeSlot.slice(5);
    const kind = R.SLOTS[s][0];
    $('homeOptions').replaceChildren(
      shopTile('empty', 'Nothing', 0, '', !home.slots[s], () => { delete home.slots[s]; }),
      ...Object.entries(R.furniture).filter(([, f]) => f[2] === kind).map(([k, f]) =>
        shopTile('item-' + k, f[1], f[0], R.toSvg(f[3](0, 0), BOX[kind].join(' ')), home.slots[s] === k, () => { home.slots[s] = k; })));
  }
  const others = players.filter(p => p.id !== me && !room.people.some(q => q.id === p.id));
  $('guestList').replaceChildren(...(others.length ? others : [null]).map(p => {
    const li = document.createElement('li');
    if (!p) {
      li.textContent = 'Nobody else to invite right now.';
      return li;
    }
    li.append(p.name + ' ');
    if (p.state === 'ready') {
      const b = document.createElement('button');
      const sent = invited.has(p.id);
      b.textContent = sent ? 'Invited' : 'Invite';
      b.disabled = sent;
      b.onclick = () => {
        invited.add(p.id);
        setTimeout(() => { invited.delete(p.id); draw(); }, 15000);
        send({ t: 'invite', to: p.id });
        draw();
      };
      li.append(b);
    } else li.append(Object.assign(document.createElement('small'), { textContent: 'Busy right now' }));
    return li;
  }));
  if (focus) document.querySelector(`[data-key="${focus}"]`)?.focus({ preventScroll: true });
}
const invited = new Set();
$('goCasino').onclick = () => visit('casino');
$('goHome').onclick = () => visit('home');
$('acceptInvite').onclick = () => { send({ t: 'visit', to: invite.from }); invite = null; draw(); };
$('declineInvite').onclick = () => { invite = null; draw(); };

// ---- menus drawn over the game -----------------------------------------
let listOpen = false; // the players menu
let chosen = null;    // only show this player in it (their gladiator was clicked)
let asking = false;   // "forfeit?" is showing
let roomMenu = '';    // 'decorate' or 'invite'
let noteShown = '';
let noteTimer = 0;
const openPlayers = who => { chosen = who; listOpen = true; draw(); };
$('openPlayers').onclick = () => { if (listOpen) { listOpen = false; draw(); } else openPlayers(null); };
$('closePlayers').onclick = () => { listOpen = false; draw(); };
$('forfeit').onclick = () => { asking = !asking; draw(); };
$('stay').onclick = () => { asking = false; draw(); };
const toggleMenu = name => () => { roomMenu = roomMenu === name ? '' : name; draw(); };
$('goDecorate').onclick = toggleMenu('decorate');
$('goInvite').onclick = toggleMenu('invite');
$('closeGuests').onclick = toggleMenu('invite');

function draw() {
  const ready = !!lastDna;
  const inside = !match && !!(room || shopping);
  const inCasino = inside && room?.kind === 'casino';
  const mine = inside && !inCasino && (shopping || room.owner === me);
  if (!ready || match || inside) listOpen = false;
  if (!match || match.result) asking = false;
  if (!mine || shopping) roomMenu = '';

  // Notes fade after a while; loading and connection messages stay.
  if (note !== noteShown) {
    noteShown = note;
    clearTimeout(noteTimer);
    if (note) noteTimer = setTimeout(() => { note = ''; draw(); }, 9000);
  }
  const text = !online ? 'Lost the connection to the server. Reconnecting…' : !loaded ? 'Loading the game…' : note;
  $('status').textContent = text;
  $('status').hidden = !text;

  const others = players.filter(p => p.id !== me);
  $('openPlayers').hidden = !ready || !!match || inside;
  $('openPlayers').textContent = `Players: ${others.length}`;
  $('forfeit').hidden = !match || !!match.picking || !!match.result;
  $('lobby').hidden = !listOpen;
  const one = others.find(p => p.id === chosen);
  $('goCasino').hidden = $('goHome').hidden = !!one;
  $('lobbyTitle').textContent = one ? 'Challenge' : 'Players';

  const popup = !match && !inside;
  $('challenge').hidden = !popup || !challenger;
  if (challenger) $('challengeText').textContent = `${challenger.name} (level ${challenger.level}) ${MODES[challenger.mode].invite}`;
  $('invite').hidden = !popup || !invite || !!challenger;
  if (invite) $('inviteText').textContent = `${invite.name} invites you to their home.`;
  if (popup && (challenger || invite)) $('lobby').hidden = true;

  $('casino').hidden = !inCasino;
  $('felt').hidden = !(inCasino && tableView);
  $('roomBar').hidden = !inside;
  $('purse').textContent = inCasino || mine ? coins(gold()) : `${room?.ownerName}'s home`;
  $('betForm').hidden = $('moves').hidden = true;
  $('goDecorate').hidden = $('goInvite').hidden = !mine || shopping;
  $('goDecorate').textContent = roomMenu === 'decorate' ? 'Done decorating' : 'Decorate';
  $('exitRoom').textContent = shopping ? 'Back' : 'Leave';
  $('home').hidden = !mine || !(shopping || roomMenu === 'decorate');
  $('home').classList.toggle('short', shopping);
  $('guests').hidden = roomMenu !== 'invite';
  if (inCasino) drawCasino();
  if (mine) drawHome();
  // While decorating, the room shrinks so all of it shows beside the menu.
  if (room) toGame(roomMenu === 'decorate' ? 'roomview;6;95;38.5' : 'roomview;0;0;100');

  $('match').hidden = !match || !!match.picking;
  $('select').hidden = !match?.picking;
  if (match?.picking) $('theirPick').textContent = `${match.name}: ${match.theirPick || 'choosing…'}${match.theirReady ? ' (ready)' : ''}`;
  if (match) {
    $('turn').textContent =
      match.result === 'win' ? 'You won!'
      : match.result === 'lose' ? 'You lost.'
      : match.result === 'left' ? `${match.reason}.`
      : asking ? 'Give up this fight?'
      : match.turn;
    const over = !!match.result || asking;
    $('match').classList.toggle('over', over);
    $('leave').hidden = !over;
    $('stay').hidden = !asking;
    $('prize').hidden = !match.prize;
    $('prize').textContent = `You earned ${coins(match.prize || 0)}.`;
    const t = match.team;
    $('team').hidden = !t || asking;
    if (t) {
      $('team').replaceChildren(...match.names.map((name, i) => {
        const li = document.createElement('li');
        const active = i < 2 ? t[0] === i : t[1] === i - 2;
        const hp = t[2 + i * 2];
        li.textContent = name;
        const s = document.createElement('small');
        s.textContent = `${i < 2 ? 'ally' : 'enemy'}, ${hp > 0 ? `${hp} / ${t[3 + i * 2]}` : 'defeated'}${active && hp > 0 ? ', fighting' : ''}`;
        li.append(s);
        return li;
      }));
    }
    $('tag').hidden = !(t && match.mine && !match.result && t[2 + 2 * (1 - t[0])] > 0);
    $('leave').textContent = match.result ? 'Return to town' : 'Forfeit';
  }
  $('players').replaceChildren(...(one ? [one] : others.length ? others : [null]).map(p => {
    const li = document.createElement('li');
    if (!p) {
      li.textContent = 'Nobody else is here yet.';
      return li;
    }
    li.textContent = p.name;
    const info = document.createElement('small');
    info.textContent = `Level ${p.level}, ${p.state === 'ready' ? 'in the town square' : ({ busy: 'away from the town square', casino: 'in the casino', house: 'in a house' })[p.state] || 'in a match'}`;
    li.append(info);
    if (p.state === 'ready' && ready) {
      for (const mode in MODES) {
        const b = document.createElement('button');
        b.textContent = MODES[mode].button;
        b.dataset.mode = mode;
        b.onclick = () => {
          note = `Waiting for ${p.name} to answer…`;
          listOpen = false;
          send({ t: 'challenge', to: p.id, mode });
          draw();
        };
        li.append(b, ' ');
      }
    }
    return li;
  }));
}
draw();

player.ruffle().load({
  url: 'game.swf',
  allowScriptAccess: true,
  autoplay: 'on',
  unmuteOverlay: 'hidden',
  letterbox: 'on',
  openUrlMode: 'deny',
  allowNetworking: 'all',
  warnOnUnsupportedContent: false,
}).catch(e => { $('status').textContent = 'The game failed to load: ' + e.message; });
