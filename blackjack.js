// One blackjack table, run by the server. Dealer stands on 17, blackjack pays 3 to 2.
const crypto = require('crypto');

const SEATS = 6;
const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];

function shoe() {
  const cards = [];
  for (let d = 0; d < 6; d++) for (const s of 'SHDC') for (const r of RANKS) cards.push(r + s);
  for (let i = cards.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [cards[i], cards[j]] = [cards[j], cards[i]];
  }
  return cards;
}

function value(hand) {
  let total = 0;
  let aces = 0;
  for (const c of hand) {
    const r = c.slice(0, -1);
    if (r === 'A') aces++;
    total += r === 'A' ? 11 : Number(r) || 10;
  }
  while (total > 21 && aces--) total -= 10;
  return total;
}
const worth = card => value([card]);
// hand: {cards, bet, split, result, won}. 21 on a split hand is not a blackjack.
const natural = h => !h.split && h.cards.length === 2 && value(h.cards) === 21;
const canSplit = s => s.hands.length === 1 && s.hands[0].cards.length === 2 && worth(s.hands[0].cards[0]) === worth(s.hands[0].cards[1]);

class Table {
  // pay(player, amount): amount is negative when a bet is taken. changed(): tell everyone.
  // allIn(player, amount): someone just put their last gold on the table.
  constructor({ pay, changed, allIn = () => {}, times = {}, cards = shoe }) {
    Object.assign(this, { pay, changed, allIn, cards });
    this.times = { bet: 15000, turn: 25000, done: 6000, ...times };
    this.seats = [];
    this.shoe = [];
    this.dealer = [];
    this.phase = 'bet'; // bet -> play -> done -> bet
    this.turn = null; // the seat to move, and which of its hands
    this.at = 0;
    this.round = 0;
    this.timer = null;
    this.deadline = 0;
  }

  wait(ms, then) {
    clearTimeout(this.timer);
    this.timer = then ? setTimeout(then, ms) : null;
    this.timer?.unref?.();
    this.deadline = then ? Date.now() + ms : 0;
  }

  sit(player) {
    if (this.seats.length >= SEATS) return false;
    this.seats.push({ player, bet: 0, hands: [], allIn: false });
    this.changed();
    return true;
  }

  leave(player) {
    const i = this.seats.findIndex(s => s.player === player);
    if (i < 0) return;
    const [seat] = this.seats.splice(i, 1);
    if (this.phase === 'bet' && seat.bet) this.pay(player, seat.bet); // nothing dealt yet
    if (!this.seats.length) {
      this.wait(0);
      Object.assign(this, { phase: 'bet', dealer: [], turn: null });
    } else if (this.phase === 'bet') this.maybeDeal();
    else if (this.phase === 'play' && this.turn === seat) this.next(i);
    this.changed();
  }

  stake(seat, amount) {
    this.pay(seat.player, -amount);
    seat.bet += amount;
    if (seat.player.gold > 0 || seat.allIn) return;
    seat.allIn = true;
    this.allIn(seat.player, seat.bet);
  }

  bet(player, amount) {
    const s = this.seats.find(x => x.player === player);
    if (!s || this.phase !== 'bet' || s.bet || !Number.isSafeInteger(amount) || amount < 1 || amount > player.gold) return;
    this.stake(s, amount);
    if (!this.deadline) this.wait(this.times.bet, () => this.deal());
    this.maybeDeal();
    this.changed();
  }

  maybeDeal() {
    if (this.seats.some(s => s.bet) && this.seats.every(s => s.bet)) this.deal();
    else if (!this.seats.some(s => s.bet)) this.wait(0);
  }

  draw(hand) { hand.push(this.shoe.pop()); }

  deal() {
    if (this.shoe.length < 80) this.shoe = this.cards();
    this.phase = 'play';
    this.round++;
    this.dealer = [];
    const inPlay = this.seats.filter(s => s.bet);
    for (const s of inPlay) s.hands = [{ cards: [], bet: s.bet, split: false, result: '', won: 0 }];
    for (let k = 0; k < 2; k++) {
      for (const s of inPlay) this.draw(s.hands[0].cards);
      this.draw(this.dealer);
    }
    if (this.dealerHas()) this.finish();
    else this.next(0);
    this.changed();
  }

  dealerHas() { return natural({ cards: this.dealer }); }

  // Gives the turn to the first seat from i on that still has a decision to make.
  next(i) {
    this.turn = this.seats.slice(i).find(s => s.bet && !natural(s.hands[0])) || null;
    this.at = 0;
    if (this.turn) this.clock();
    else this.finish();
  }
  clock() { this.wait(this.times.turn, () => this.move(this.turn.player, 'stand')); }

  move(player, what) {
    const s = this.turn;
    if (this.phase !== 'play' || !s || s.player !== player) return;
    const h = s.hands[this.at];
    let over = what === 'stand';
    if (what === 'hit') {
      this.draw(h.cards);
      over = value(h.cards) >= 21;
    } else if (what === 'double') {
      if (h.cards.length !== 2 || player.gold < h.bet) return;
      this.stake(s, h.bet);
      h.bet *= 2;
      this.draw(h.cards);
      over = true;
    } else if (what === 'split') {
      if (!canSplit(s) || player.gold < h.bet) return;
      this.stake(s, h.bet);
      const aces = worth(h.cards[0]) === 11;
      s.hands = h.cards.map(c => ({ ...h, cards: [c], split: true }));
      for (const x of s.hands) this.draw(x.cards);
      if (aces) this.at = 1; // split aces get one card each and no more moves
      over = aces || value(s.hands[0].cards) === 21;
    } else if (what !== 'stand') return;
    // On to this seat's second hand, then to the next seat.
    while (over && this.at + 1 < s.hands.length) {
      this.at++;
      over = value(s.hands[this.at].cards) === 21;
    }
    if (over) this.next(this.seats.indexOf(s) + 1);
    else this.clock();
    this.changed();
  }

  finish() {
    this.turn = null;
    this.phase = 'done';
    const hands = this.seats.flatMap(s => s.hands.map(h => [s, h]));
    if (hands.some(([, h]) => value(h.cards) <= 21 && !natural(h))) while (value(this.dealer) < 17) this.draw(this.dealer);
    const d = value(this.dealer);
    const has = this.dealerHas();
    for (const [s, h] of hands) {
      const v = value(h.cards);
      let back = 0;
      if (v > 21) h.result = 'bust';
      else if (natural(h) && !has) [h.result, back] = ['blackjack', h.bet + Math.floor(h.bet * 1.5)];
      else if (has && !natural(h)) h.result = 'lose';
      else if (d > 21 || v > d) [h.result, back] = ['win', h.bet * 2];
      else if (v === d) [h.result, back] = ['push', h.bet];
      else h.result = 'lose';
      h.won = back - h.bet;
      if (back) this.pay(s.player, back);
    }
    this.wait(this.times.done, () => {
      for (const s of this.seats) Object.assign(s, { bet: 0, hands: [], allIn: false });
      this.dealer = [];
      this.phase = 'bet';
      this.wait(0);
      this.changed();
    });
  }

  view() {
    const hide = this.phase === 'play';
    return {
      phase: this.phase,
      round: this.round,
      left: this.deadline ? Math.max(0, this.deadline - Date.now()) : 0,
      dealer: this.dealer.map((c, i) => (hide && i === 1 ? '?' : c)),
      dealerValue: this.dealer.length ? value(hide ? this.dealer.slice(0, 1) : this.dealer) : 0,
      seats: this.seats.map(s => ({
        id: s.player.pub, bet: s.bet, allIn: s.allIn, turn: s === this.turn, split: s === this.turn && canSplit(s),
        won: s.hands.reduce((n, h) => n + h.won, 0),
        hands: s.hands.map((h, i) => ({ cards: h.cards, bet: h.bet, value: value(h.cards), result: h.result, won: h.won, turn: s === this.turn && i === this.at })),
      })),
    };
  }
}

module.exports = { Table, value, SEATS };
