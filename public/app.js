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
let match = null;   // {name, mode, side, picking, turn, mine, team, names, mercy, fate, result, prize}
let lastDna = null;
let players = [];
let me = 0;
let challenger = null;
let note = '';
let place = '';       // 'title', 'menu', 'town', 'desk' (the arena's front desk) or ''
let atMenu = false;
let party = null;     // latest party message
let bracket = null;   // latest tournament message
let readyFor = 0;     // tournament round we have reported in for
let trade = null;     // latest trade message
let crown = null;     // a tournament prize to collect in town
let nick = localStorage.getItem('playerName') || '';

const MODES = {
  versus: { button: 'Duel', invite: 'challenges you to a duel. The winner earns gold and decides whether the loser lives. If your gladiator is killed, they are gone for good.' },
  trade: { button: 'Trade or give', invite: 'wants to trade gold, weapons or armour with you.' },
  coop: { button: 'Co-op 2v2', invite: 'wants you as a partner against two computer gladiators. You both earn gold if you win.' },
};

const toGame = line => player.mpToGame(line);

// Called by the game. Deferred, because Flash is still mid-script here.
window.mpFromGame = line => { setTimeout(() => fromGame(line), 0); };

function fromGame(line) {
  const [kind, a, b] = line.split(';');
  if (kind === 'loaded') {
    loaded = true;
    $('intro').classList.add('done');
    showCrowd();
  }
  else if (kind === 'visit') visit(a);
  else if (kind === 'player' && lastDna && !match && !room && !party && !bracket && !trade) openPlayers(Number(a));
  else if (kind === 'act' && match) {
    match.turn = 'Fighting…';
    match.mine = false;
    send({ t: 'act', line });
  } else if (kind === 'turn' && match) {
    match.mine = a === 'you';
    match.turn = match.mine ? (match.allies ? 'Your turn. Choose an action, or click an enemy to aim at them.' : 'Your turn. Choose an action.') : match.foes > 1 || match.allies ? 'Waiting for the others…' : `Waiting for ${match.name}…`;
  } else if (kind === 'fallen' && match) send({ t: 'fallen', me: a === 'me' });
  else if (kind === 'team' && match) {
    const [, aimed, actor, due, ...n] = line.split(';');
    match.team = { aimed: Number(aimed), actor: Number(actor), due, stats: n.map(Number) };
  }
  else if (kind === 'end' && match) {
    match.prize = Number(b) || 0;
    finish(a, true);
  } else if (kind === 'prize' && match) match.prize = Number(a) || 0;
  else if (kind === 'refused') {
    send({ t: 'leave' });
    match = null;
    note = 'You need to be in the town square to fight.';
    if (bracket) quitBracket();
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
  if (bracket) {
    const done = match;
    setTimeout(() => { if (match === done) leave(); }, 7000); // the others are waiting
  }
}

function leave() {
  if (!match) return;
  const { picking, fate } = match;
  send({ t: 'leave' });
  if (picking) toGame('preview');
  toGame(picking ? 'menu' : 'leave');
  if (fate === 'killed') dropHome();
  match = null;
  draw();
}

function poll() {
  if (!loaded || match) return;
  const s = player.mpStatus().split(';');
  const dna = s[0] === 'true' ? s.slice(5).join(';') : '';
  const frame = Number(s[1]);
  const where = dna ? (frame >= 229 ? 'desk' : 'town') : frame >= 40 && frame <= 65 ? 'title' : frame > 65 && frame <= 84 ? 'menu' : '';
  const menu = where === 'title' || where === 'menu';
  if (dna !== lastDna || menu !== atMenu) {
    lastDna = dna;
    atMenu = menu;
    send({ t: 'status', dna, menu, name: nick });
  }
  if (where !== place) {
    place = where;
    draw();
  }
  // Back in town between tournament rounds: ready for the next one.
  if (dna && bracket?.in && !bracket.champion && readyFor !== bracket.round) {
    readyFor = bracket.round;
    send({ t: 'next', round: bracket.round });
  }
  if (dna && crown) {
    toGame(`champion;${crown.number};${crown.need}`);
    crown = null;
    poll();
  }
}
setInterval(poll, 700);

// ---- messages ----------------------------------------------------------
const on = {
  lobby(m) {
    me = m.me;
    players = m.players;
    showCrowd();
    if (challenger && !players.some(p => p.id === challenger.from)) challenger = null;
    if (invite && !players.some(p => p.id === invite.from)) invite = null;
  },
  challenge(m) { challenger = m; tellLater(m.name, false); },
  declined(m) { note = `${m.name} declined.`; },
  gone(m) {
    if (m.side === undefined) note = 'That player is no longer available.';
    else if (match) {
      note = `${m.name} left. The computer plays on for them.`;
      toGame(`gone;${m.side};${m.idx}`);
    }
  },
  cant(m) { note = `${m.reason}.`.replace('..', '.'); },
  full() { note = 'There is no room left inside.'; },
  room(m) {
    if (match) return;
    room = m;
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
  invited(m) { invite = m; tellLater(m.name, m.kind === 'sandbox'); },
  closed(m) { closeRoom(); note = `${m.name} left, so you are back in town.`; },
  party(m) {
    if (!party) {
      listOpen = false;
      if (atMenu) toGame('prepare');
    }
    party = m;
  },
  pick(m) {
    party = null;
    note = '';
    match = { mode: 'sandbox', picking: true, result: null, others: m.others, computers: m.computers };
    openSelect();
  },
  peerpick(m) { const o = match?.others?.find(x => x.id === m.id); if (o) o.pick = `${m.char}, level ${m.level}`; },
  peerready(m) { const o = match?.others?.find(x => x.id === m.id); if (o) o.ready = m.ready; },
  badloadout() { note = 'The server rejected that loadout.'; leave(); },
  start(m) {
    party = null;
    note = '';
    listOpen = false;
    match = { name: m.foes[0].name, mode: m.mode, side: m.side, me: m.me, menu: atMenu, allies: m.team.length - 1, foes: m.foes.length, result: null, prize: 0, turn: 'The fight is starting…', names: [...m.team, ...m.foes].map(f => f.name) };
    lastDna = null;
    atMenu = false;
    $('team').replaceChildren();
    const bots = list => list.map(f => (f.bot ? 1 : 0)).join('');
    toGame(['start', m.mode, m.first ? 1 : 0, m.arena, m.side, m.me, bots(m.team), bots(m.foes), ...[...m.team, ...m.foes].map(f => f.dna)].join(';'));
  },
  mercy(m) {
    if (!match) return;
    match.mercy = m.you ? 'choose' : 'wait';
    match.mercyEnds = Date.now() + m.seconds * 1000;
    asking = false;
  },
  fate(m) {
    if (!match) return;
    match.mercy = null;
    match.fate = m.kill ? (m.result === 'lose' ? 'killed' : 'slew') : m.result === 'lose' ? 'spared' : 'mercy';
    toGame(`fate;${m.kill ? 'kill' : 'spare'};${m.result}`);
  },
  bracket(m) {
    if (!bracket) readyFor = 0;
    party = null;
    listOpen = false;
    bracket = m;
  },
  champion(m) { crown = m; },
  trade(m) {
    if (!trade) {
      note = '';
      listOpen = false;
      $('giveGold').value = 0;
    }
    trade = m;
  },
  traded(m) {
    toGame(['traded', m.gold, ...m.fields.map(([n, v]) => `${n}:${v}`)].join(';'));
    poll();
  },
  tradeend(m) {
    trade = null;
    note = m.done ? 'The trade is done.' : `${m.reason}.`;
  },
  allin(m) { if (room?.kind === 'casino') showAllIn(m); },
  act(m) {
    if (!match) return;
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
      toGame('menu');
      note = `${m.reason}.`;
      return;
    }
    match.reason = m.reason;
    finish('left', false);
    if (m.won) toGame('claim'); // a win by forfeit still pays, once the fight was under way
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
// An invitation can come at any time. It waits until this player is able to answer.
const canAnswer = sandbox => loaded && !match && !bracket && (!!lastDna || (sandbox && atMenu));
function tellLater(name, sandbox) {
  if (!canAnswer(sandbox)) note = `${name} sent you an invitation. You can answer when you are ${match || bracket ? 'done fighting' : 'in the town square'}.`;
}
// Accepting takes you out of whatever you are in: the casino, a home, a party or a trade.
function dropEverything() {
  if (trade) send({ t: 'tradequit' });
  if (party) send({ t: 'quit' });
  if (party && atMenu) toGame('menu');
  if (room) send({ t: 'exit' });
  if (room || shopping) closeRoom();
  trade = party = null;
}
$('accept').onclick = () => { dropEverything(); send({ t: 'accept', to: challenger.from }); challenger = null; draw(); };
$('decline').onclick = () => { send({ t: 'decline', to: challenger.from }); challenger = null; draw(); };
$('leave').onclick = () => {
  // Giving up a duel leaves your fate to the other player, like losing it.
  if (match?.mode === 'versus' && !match.result) {
    asking = false;
    send({ t: 'yield' });
    draw();
  } else leave();
};
// 2v2: a card for each fighter. An enemy's card can be clicked to aim at them.
const BARS = ['health', 'energy', 'armour'];
function drawTeam() {
  const { aimed, actor, due, stats } = match.team;
  const cards = $('team');
  if (cards.children.length !== 4) {
    cards.replaceChildren(...match.names.map((name, i) => {
      const card = document.createElement(i < 2 ? 'div' : 'button');
      card.className = i < 2 ? 'ally' : 'enemy';
      const top = document.createElement('span');
      const b = document.createElement('b');
      b.textContent = name;
      top.append(b, document.createElement('small'));
      card.append(top, ...BARS.map(kind => {
        const bar = document.createElement('i');
        bar.className = kind;
        bar.append(document.createElement('u'), document.createElement('em'));
        return bar;
      }));
      if (i > 1) card.onclick = () => toGame('aim;' + i);
      return card;
    }));
  }
  [...cards.children].forEach((card, i) => {
    const down = stats[i * 6] <= 0;
    card.classList.toggle('down', down);
    card.classList.toggle('aimed', i === aimed);
    card.classList.toggle('acting', i === actor || (due[i] === '1' && actor < 0));
    card.querySelector('b').textContent = match.names[i];
    card.querySelector('small').textContent = down ? 'defeated' : i === aimed ? 'target' : i === actor ? 'acting' : i === match.me ? 'you' : '';
    if (i > 1) card.disabled = down || !!match.result;
    BARS.forEach((kind, k) => {
      const [now, max] = [stats[i * 6 + k * 2], stats[i * 6 + k * 2 + 1]];
      const bar = card.children[k + 1];
      bar.firstChild.style.width = `${max > 0 ? Math.min(100, (now / max) * 100) : 0}%`;
      bar.lastChild.textContent = `${now} / ${max}`;
      bar.title = `${kind}: ${now} / ${max}`;
    });
  });
}
$('spare').onclick = () => send({ t: 'verdict', kill: false });
$('kill').onclick = () => send({ t: 'verdict', kill: true });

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
  myName = lastDna ? lastDna.split(',')[0] : nick || 'You';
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
function dropHome() {
  const all = readHomes();
  delete all[player.mpWho()];
  localStorage.setItem('homes', JSON.stringify(all));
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
  if (match || room || party || bracket || trade || !lastDna) return;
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
  clearFelt();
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
// Everything on the felt is kept between updates, so only what is new gets animated.
const onFelt = new Map(); // key -> element
let paidRound = -1;
let feltShown = '';
const feltAt = (e, x, y) => { e.style.left = x / 6.4 + '%'; e.style.top = y / 4.2 + '%'; };
const cqw = n => n / 6.4 + 'cqw'; // stage units to the page's
function clearFelt() {
  onFelt.clear();
  feltShown = '';
  $('felt').replaceChildren();
  $('allin').hidden = true;
}
function piece(key, cls, x, y, make) {
  let e = onFelt.get(key);
  const fresh = !e;
  if (fresh) {
    e = document.createElement('div');
    onFelt.set(key, e);
    $('felt').append(e);
    make?.(e);
  }
  e.className = cls;
  e.dataset.used = '1';
  feltAt(e, x, y);
  return fresh;
}
const SHOE = [600, 40];
function putCard(key, card, x, y, delay, tight = '') {
  const face = e => {
    const suit = card.slice(-1);
    e.replaceChildren(...(card === '?' ? [] : [card.slice(0, -1), document.createElement('br'), { S: '♠', H: '♥', D: '♦', C: '♣' }[suit]]));
    e.dataset.card = card;
  };
  const cls = (card === '?' ? 'card back' : 'HD'.includes(card.slice(-1)) ? 'card red' : 'card') + tight;
  const fresh = piece(key, cls, x, y, face);
  const e = onFelt.get(key);
  if (fresh) {
    e.style.setProperty('--dx', cqw(SHOE[0] - x));
    e.style.setProperty('--dy', cqw(SHOE[1] - y));
    e.style.animation = `deal .45s ${delay}ms cubic-bezier(.2,.7,.3,1) backwards`;
  } else if (e.dataset.card !== card) {
    face(e);
    e.style.animation = 'flip .45s ease-out';
  }
  return fresh;
}
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
// Gold coins flying from one place on the table to another.
function coinsFly(from, to, count, delay = 0) {
  if (reduced.matches) return;
  for (let i = 0; i < count; i++) {
    const e = Object.assign(document.createElement('div'), { className: 'coin' });
    const [x, y] = [from[0] + Math.random() * 24 - 12, from[1] + Math.random() * 12 - 6];
    feltAt(e, x, y);
    e.style.setProperty('--dx', cqw(to[0] - x));
    e.style.setProperty('--dy', cqw(to[1] - y));
    e.style.animation = `coin .7s ${delay + i * 55}ms ease-in-out both`;
    e.onanimationend = () => e.remove();
    $('felt').append(e);
  }
}
let allInTimer = 0;
function showAllIn(m) {
  const e = $('allin');
  e.replaceChildren(Object.assign(document.createElement('b'), { textContent: 'ALL IN!' }), m.id === me ? `You bet everything: ${coins(m.amount)}` : `${m.name} bets everything: ${coins(m.amount)}`);
  e.hidden = true;
  void e.offsetWidth; // restart the animation
  e.hidden = false;
  clearTimeout(allInTimer);
  allInTimer = setTimeout(() => { e.hidden = true; }, 3500);
}

function drawFelt(v) {
  for (const e of onFelt.values()) delete e.dataset.used;
  let fresh = 0;
  const r = v.round;
  const seatX = v.seats.map((s, i) => R.casinoSpots[i][0]);
  // In the order they are dealt: one card each, then a second.
  const most = Math.max(v.dealer.length, ...v.seats.flatMap(s => s.hands.map(h => h.cards.length)), 0);
  for (let k = 0; k < most; k++) {
    v.seats.forEach((s, i) => s.hands.forEach((h, n) => {
      if (k >= h.cards.length) return;
      const two = s.hands.length > 1;
      const gap = two ? 10 : 22;
      const x = seatX[i] + (two ? (n ? 25 : -25) : 0) + (k - (h.cards.length - 1) / 2) * gap;
      // The second card of a split pair is the same card, moved to its own hand.
      const key = n && !k ? `c${r}-${s.id}-0-1` : two && !n && k === 1 ? `c${r}-${s.id}-0-1b` : `c${r}-${s.id}-${n}-${k}`;
      if (putCard(key, h.cards[k], x, 310, fresh * 130, two ? ' tight' : '')) fresh++;
    }));
    if (k < v.dealer.length && putCard(`d${r}-${k}`, v.dealer[k], 320 + (k - (v.dealer.length - 1) / 2) * 22, 268, fresh * (v.phase === 'done' ? 350 : 130))) fresh++;
  }
  if (v.dealer.length) {
    piece(`dv${r}`, 'chip', 320, 308);
    onFelt.get(`dv${r}`).textContent = v.dealerValue;
  }
  v.seats.forEach((s, i) => {
    const two = s.hands.length > 1;
    const chip = (key, text, x, y, cls) => {
      piece(key, `chip ${cls}`, x, y);
      onFelt.get(key).textContent = text;
    };
    if (s.bet) {
      const key = `bet${s.id}`;
      const had = onFelt.get(key);
      piece(key, 'stack', seatX[i], 292, e => { for (let n = 0; n < Math.min(5, 1 + Math.floor(Math.log10(s.bet))); n++) e.append(document.createElement('i')); });
      if (!had || had.dataset.bet !== String(s.bet)) coinsFly([seatX[i], 250], [seatX[i], 292], had ? 4 : 6);
      onFelt.get(key).dataset.bet = s.bet;
      if (s.allIn) chip(`all${s.id}`, 'ALL IN', seatX[i], 278, 'all');
      if (!s.hands.length) chip(`l${s.id}`, `bet ${s.bet.toLocaleString('en-US')}`, seatX[i], 353, '');
    }
    s.hands.forEach((h, n) => {
      const text = h.result ? `${RESULTS[h.result]}${h.won > 0 ? ' +' + h.won.toLocaleString('en-US') : ''}` : two ? String(h.value) : `${h.value} · bet ${h.bet.toLocaleString('en-US')}`;
      chip(`h${r}-${s.id}-${n}`, text, seatX[i] + (two ? (n ? 25 : -25) : 0), two && h.result && n ? 364 : 353, (two ? 'small ' : '') + (h.turn ? 'turn' : h.won > 0 ? 'good' : h.result && h.result !== 'push' ? 'bad' : ''));
    });
  });
  for (const [key, e] of onFelt) if (!e.dataset.used) {
    onFelt.delete(key);
    e.remove();
  }
  if (v.phase === 'done' && paidRound !== r) {
    paidRound = r;
    v.seats.forEach((s, i) => {
      if (!s.bet) return;
      if (s.won > 0) coinsFly([320, 230], [seatX[i], 250], s.hands.some(h => h.result === 'blackjack') ? 26 : 12, 500);
      else if (s.won < 0) coinsFly([seatX[i], 292], [320, 230], 6, 500);
    });
  }
}

function drawCasino() {
  const v = tableView;
  $('felt').hidden = !v;
  if (!v) return;
  const now = JSON.stringify({ ...v, left: 0 });
  if (now !== feltShown) {
    feltShown = now;
    drawFelt(v);
  }
  const mine = v.seats.find(s => s.id === me);
  const hand = mine?.hands.find(h => h.turn);
  const secs = v.left ? ` ${Math.ceil(Math.max(0, v.left - (Date.now() - tableAt)) / 1000)}s` : '';
  const who = v.seats.find(s => s.turn);
  const name = who && room.people.find(p => p.id === who.id)?.name;
  $('tableText').textContent =
    !mine ? 'Taking a seat…'
    : v.phase === 'bet' ? (mine.bet ? `Bet placed. Waiting for the others…${secs}` : `Place your bet.${secs}`)
    : v.phase === 'play' ? (hand ? `${mine.hands.length > 1 ? (hand === mine.hands[0] ? 'First hand: ' : 'Second hand: ') : 'You have '}${hand.value}. Your move.${secs}` : who ? `${name} is playing…${secs}` : 'Dealing…')
    : !mine.bet ? 'Next round starts soon.'
    : mine.won > 0 ? `You won ${coins(mine.won)}!`
    : mine.won < 0 ? `You lost ${coins(-mine.won)}.`
    : 'You get your bet back.';
  $('betForm').hidden = !(mine && v.phase === 'bet' && !mine.bet);
  $('moves').hidden = !hand;
  $('double').disabled = !hand || hand.cards.length !== 2 || gold() < hand.bet;
  $('split').hidden = !mine?.split;
  $('split').disabled = !hand || gold() < hand.bet;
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
for (const id of ['hit', 'stand', 'double', 'split']) $(id).onclick = () => send({ t: 'play', move: id });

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
    {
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
      li.append(b, whereabouts(p));
    }
    return li;
  }));
  if (focus) document.querySelector(`[data-key="${focus}"]`)?.focus({ preventScroll: true });
}
const invited = new Set();
const WHERE = { ready: 'in the town square', menu: 'at the main menu', busy: 'away from the town square', casino: 'in the casino', house: 'in a house', trading: 'trading', party: 'in a party', tournament: 'in a tournament', fighting: 'in a fight' };
const whereabouts = p => Object.assign(document.createElement('small'), { textContent: ` ${WHERE[p.state]} ` });
$('goTeam').onclick = () => send({ t: 'host', kind: 'team' });
$('goCasino').onclick = () => visit('casino');
$('goHome').onclick = () => visit('home');
$('acceptInvite').onclick = () => { dropEverything(); send({ t: invite.kind === 'house' ? 'visit' : 'join', to: invite.from }); invite = null; draw(); };
$('declineInvite').onclick = () => { send({ t: 'refuse', to: invite.from }); invite = null; draw(); };

// ---- parties and tournaments --------------------------------------------
const KINDS = {
  sandbox: { title: () => 'Sandbox', text: 'Everyone picks a fighter, a level and gear. The computer takes the empty places. Nobody dies and no gold is at stake.', invite: () => 'invites you to a sandbox fight. You pick a ready-made fighter, so your own gladiator is safe.' },
  team: { title: () => '2v2 battle', text: 'Two teams fight with their own gladiators, all four in the arena together. On your team’s turn you both choose at the same time. The winners earn gold and nobody dies. The computer takes the empty places.', invite: () => 'invites you to a 2v2 battle. The winners earn gold and nobody dies.' },
  tournament: { title: p => p.name, text: 'Eight gladiators, three rounds. Lose once and you are out, but nobody dies. Computer gladiators and the champion take the empty places. Win it all for the emperor’s prize.', invite: m => `invites you to compete in the ${m.event}. Losing knocks you out, but nobody dies.` },
};
$('menuSandbox').onclick = () => send({ t: 'host', kind: 'sandbox' });
$('deskTournament').onclick = () => send({ t: 'host', kind: 'tournament' });
$('partyGo').onclick = () => send({ t: 'go' });
$('partyQuit').onclick = () => {
  send({ t: 'quit' });
  party = null;
  if (atMenu) toGame('menu');
  draw();
};
$('nameForm').onsubmit = e => { e.preventDefault(); $('nick').blur(); };
$('nick').onchange = () => {
  nick = $('nick').value.trim();
  localStorage.setItem('playerName', nick);
  send({ t: 'status', dna: '', menu: true, name: nick });
};
function quitBracket() {
  if (!bracket.champion) send({ t: 'quittour' });
  bracket = null;
  draw();
}
$('bracketQuit').onclick = quitBracket;

function drawParty() {
  const kind = KINDS[party.kind];
  const host = party.host === me;
  $('partyTitle').textContent = kind.title(party);
  $('partyText').textContent = kind.text;
  $('nameForm').hidden = !atMenu;
  const mine = party.people.find(p => p.id === me);
  if (document.activeElement !== $('nick')) $('nick').value = mine?.name || '';
  $('formats').hidden = party.kind !== 'sandbox';
  $('formats').replaceChildren(...[1, 2].map(n => {
    const b = Object.assign(document.createElement('button'), { className: 'level', textContent: `${n}v${n}`, disabled: !host });
    b.setAttribute('aria-pressed', party.format === n);
    b.onclick = () => send({ t: 'format', format: n });
    return b;
  }));
  const seat = n => {
    const p = party.people.find(x => x.seat === n);
    const e = document.createElement(p || party.kind === 'tournament' ? 'div' : 'button');
    e.className = p?.id === me ? 'seat me' : 'seat';
    e.textContent = p ? p.name + (p.level && party.kind !== 'sandbox' ? `, level ${p.level}` : '') : 'Computer';
    if (!p && party.kind !== 'tournament') {
      e.append(Object.assign(document.createElement('small'), { textContent: ' (move here)' }));
      e.onclick = () => send({ t: 'seat', seat: n });
    }
    return e;
  };
  const columns = party.kind === 'tournament' ? [['', [0, 1, 2, 3]], ['', [4, 5, 6, 7]]] : party.format === 2 ? [['Team 1', [0, 1]], ['Team 2', [2, 3]]] : [['Fighter 1', [0]], ['Fighter 2', [2]]];
  $('sides').replaceChildren(...columns.map(([title, seats]) => {
    const d = document.createElement('div');
    if (title) d.append(Object.assign(document.createElement('h3'), { textContent: title }));
    d.append(...seats.map(seat));
    return d;
  }));
  const others = players.filter(p => p.id !== me && !party.people.some(q => q.id === p.id));
  $('askList').replaceChildren(...(others.length ? others : [null]).map(p => {
    const li = document.createElement('li');
    if (!p) {
      li.textContent = 'Nobody else is online right now.';
      return li;
    }
    li.append(p.name);
    {
      const sent = invited.has(p.id);
      const b = Object.assign(document.createElement('button'), { textContent: sent ? 'Invited' : 'Invite', disabled: sent });
      b.onclick = () => {
        invited.add(p.id);
        setTimeout(() => { invited.delete(p.id); draw(); }, 15000);
        send({ t: 'ask', to: p.id });
        draw();
      };
      li.append(whereabouts(p), b);
    }
    return li;
  }));
  $('partyGo').disabled = !host;
  $('partyGo').textContent = host ? 'Start' : `Waiting for ${party.people.find(p => p.id === party.host)?.name} to start`;
}

function drawBracket() {
  $('bracketTitle').textContent = bracket.name;
  $('rounds').replaceChildren(...[0, 1, 2].map(r => {
    const col = document.createElement('div');
    for (let i = 0; i < 4 >> r; i++) {
      const b = bracket.rounds[r]?.[i];
      const box = Object.assign(document.createElement('div'), { className: b?.playing ? 'bout playing' : 'bout' });
      for (const k of [0, 1]) {
        const line = Object.assign(document.createElement('p'), { textContent: b ? b.names[k] : '…' });
        if (b && b.winner >= 0 && b.winner !== k) line.classList.add('out');
        if (b && b.ids[k] === me) line.classList.add('me');
        box.append(line);
      }
      col.append(box);
    }
    return col;
  }));
  $('bracketText').textContent =
    bracket.won ? `You won the ${bracket.name}! The emperor’s prize is yours.`
    : bracket.champion ? `${bracket.champion} won the ${bracket.name}.`
    : !bracket.in ? 'You are out. You can stay and see who wins.'
    : 'You are through. The next round starts when the other fights are over.';
  $('bracketQuit').textContent = bracket.champion ? 'Return to town' : bracket.in ? 'Withdraw' : 'Leave';
}

// ---- trading -----------------------------------------------------------
const SLOT_NAMES = { weapon: 'Weapon', ranged: 'Ranged', ...PIECES };
const dealKey = () => JSON.stringify([trade.mine.gold, trade.theirs.gold, trade.slots]);
function drawTrade() {
  const { mine, theirs, slots } = trade;
  $('tradeTitle').textContent = `Trade with ${theirs.name}`;
  $('tradeWith').textContent = theirs.name;
  if (document.activeElement !== $('giveGold')) $('giveGold').value = mine.gold;
  $('giveGold').max = mine.has;
  $('tradePurse').textContent = `of ${coins(mine.has)}`;
  $('theirGold').textContent = `Gives ${coins(theirs.gold)}`;
  const piece = (dna, slot) => {
    const f = dna.split(',').map(Number);
    const [at, , type] = C.gearFields[slot];
    const id = f[at];
    const e = document.createElement('span');
    if (!id) {
      e.textContent = 'Nothing';
      return e;
    }
    const weapon = slot === 'weapon' || slot === 'ranged';
    const name = [...(weapon ? [...C.melee, ...C.ranged] : C.armour)].find(x => x[0] === id)?.[1] || 'Champion’s';
    const img = new Image();
    img.src = `gear/${weapon ? 'weapon' : slot}${id}.svg`;
    img.alt = '';
    img.onerror = () => img.remove();
    const magic = type && f[type] ? C.enchantments.find(x => x[0] === f[type])?.[1] : '';
    e.append(img, `${name}${magic ? ` (${magic})` : ''}`);
    return e;
  };
  const rows = Object.keys(SLOT_NAMES).filter(s => [mine, theirs].some(p => Number(p.dna.split(',')[C.gearFields[s][0]])));
  const focus = document.activeElement?.dataset?.key;
  $('tradeSlots').replaceChildren(...rows.map(s => {
    const row = Object.assign(document.createElement('div'), { className: 'deal' });
    const b = Object.assign(document.createElement('button'), { className: 'level', textContent: `⇄ ${SLOT_NAMES[s]}` });
    b.dataset.key = 'trade-' + s;
    b.setAttribute('aria-pressed', slots.includes(s));
    b.onclick = () => send({ t: 'tradeslot', slot: s });
    row.append(piece(mine.dna, s), b, piece(theirs.dna, s));
    return row;
  }));
  if (focus?.startsWith('trade-')) document.querySelector(`[data-key="${focus}"]`)?.focus({ preventScroll: true });
  const empty = !slots.length && !mine.gold && !theirs.gold;
  $('tradeText').textContent = empty ? 'Nothing is on the table yet.' : mine.ok ? `Waiting for ${theirs.name} to agree…` : theirs.ok ? `${theirs.name} agrees to this deal.` : 'Any change means you both have to agree again.';
  $('tradeOk').textContent = mine.ok ? 'Take back' : 'Agree';
  $('tradeOk').disabled = empty;
}
$('giveGold').onfocus = () => $('giveGold').select();
$('giveGold').oninput = () => {
  const n = Math.min(Math.floor(Number($('giveGold').value)) || 0, trade?.mine.has || 0);
  if (trade && n >= 0) send({ t: 'tradegold', amount: n });
};
$('tradeOk').onclick = () => send({ t: 'tradeok', ok: !trade.mine.ok, deal: dealKey() });
$('tradeQuit').onclick = () => send({ t: 'tradequit' });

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
  if (!ready || match || inside || party || bracket || trade) listOpen = false;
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
  const busy = !!(match || party || bracket || trade);
  $('shade').hidden = !!match || !(party || bracket || trade);
  $('trade').hidden = !trade || !!match;
  if (trade && !match) drawTrade();
  $('menuSandbox').hidden = place !== 'title' || busy;
  $('deskTournament').hidden = place !== 'desk' || busy || inside;
  $('party').hidden = !party || !!match;
  if (party && !match) drawParty();
  $('bracket').hidden = !bracket || !!match;
  if (bracket && !match) drawBracket();
  $('openPlayers').hidden = !ready || busy || inside;
  $('openPlayers').textContent = `Players: ${others.length}`;
  $('forfeit').hidden = !match || !!match.picking || !!match.result || !!match.mercy;
  $('lobby').hidden = !listOpen;
  const one = others.find(p => p.id === chosen);
  $('goTeam').hidden = $('goCasino').hidden = $('goHome').hidden = !!one;
  $('lobbyTitle').textContent = one ? 'Challenge' : 'Players';

  // The challenger has to be free too, or there is nobody to fight yet.
  const asked = !!challenger && canAnswer(false) && players.some(p => p.id === challenger.from && p.state === 'ready');
  const called = !asked && !!invite && canAnswer(invite.kind === 'sandbox');
  const leaving = trade ? 'Accepting calls off this trade.' : party ? 'Accepting leaves this party.' : room?.kind === 'casino' ? 'Accepting leaves the casino, and any bet on the table is lost.' : room ? 'Accepting leaves this home.' : '';
  $('challengeLeave').textContent = $('inviteLeave').textContent = leaving;
  $('challenge').hidden = !asked;
  if (challenger) $('challengeText').textContent = `${challenger.name} (level ${challenger.level}) ${MODES[challenger.mode].invite}`;
  $('invite').hidden = !called;
  if (invite) $('inviteText').textContent = `${invite.name} ${invite.kind === 'house' ? 'invites you to their home.' : KINDS[invite.kind].invite(invite)}`;
  $('acceptInvite').textContent = invite?.kind === 'house' ? 'Visit' : 'Join';
  if (asked || called) $('lobby').hidden = true;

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
  if (match?.picking) $('theirPick').textContent = [...match.others.map(o => `${o.name}${match.others.length > 1 && o.ally ? ' (your team)' : ''}: ${o.pick || 'choosing…'}${o.ready ? ' (ready)' : ''}`), ...(match.computers ? ['Computer fighters match the first player’s level.'] : [])].join('  ');
  if (match) {
    $('turn').textContent =
      match.mercy === 'choose' ? `${match.name} is at your mercy.`
      : match.mercy === 'wait' ? `${match.name} is deciding your fate…`
      : match.result && match.fate === 'killed' ? `${match.name} killed you. ${match.names[0]} is gone for good.`
      : match.result && match.fate === 'spared' ? `You lost, but ${match.name} spared you.`
      : match.result && match.fate === 'slew' ? `You won! ${match.name} is dead.`
      : match.result && match.fate === 'mercy' ? `You won! You spared ${match.name}.`
      : match.result === 'win' ? 'You won!'
      : match.result === 'lose' ? 'You lost.'
      : match.result === 'left' ? `${match.reason}.`
      : asking ? (match.mode === 'versus' ? `Give up? ${match.name} will decide whether you live.` : 'Give up this fight?')
      : match.turn;
    const over = !!match.result || asking || !!match.mercy;
    $('match').classList.toggle('over', over);
    $('leave').hidden = !over || !!match.mercy;
    $('spare').hidden = $('kill').hidden = match.mercy !== 'choose';
    if (match.mercy === 'choose') $('spare').textContent = `Spare (${Math.max(0, Math.ceil((match.mercyEnds - Date.now()) / 1000))}s)`;
    $('stay').hidden = !asking;
    $('prize').hidden = !match.prize;
    $('prize').textContent = `You earned ${coins(match.prize || 0)}.`;
    $('team').hidden = !match.team || asking;
    if (match.team) drawTeam();
    $('leave').textContent = !match.result ? 'Forfeit' : bracket ? 'Continue' : match.menu || match.fate === 'killed' ? 'Main menu' : 'Return to town';
  }
  $('players').replaceChildren(...(one ? [one] : others.length ? others : [null]).map(p => {
    const li = document.createElement('li');
    if (!p) {
      li.textContent = 'Nobody else is here yet.';
      return li;
    }
    li.textContent = p.name;
    const info = document.createElement('small');
    info.textContent = (p.level ? `Level ${p.level}, ` : '') + WHERE[p.state];
    li.append(info);
    if (ready) {
      for (const mode in MODES) {
        const b = document.createElement('button');
        b.textContent = MODES[mode].button;
        b.dataset.mode = mode;
        b.onclick = () => {
          note = p.state === 'ready' ? `Waiting for ${p.name} to answer…` : `${p.name} is ${WHERE[p.state]} and can answer after that.`;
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
setInterval(() => { if (match?.mercy) draw(); }, 1000);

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
