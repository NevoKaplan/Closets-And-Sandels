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
const natural = hand => hand.length === 2 && value(hand) === 21;

class Table {
  // pay(player, amount): amount is negative when a bet is taken. changed(): tell everyone.
  constructor({ pay, changed, times = {}, cards = shoe }) {
    Object.assign(this, { pay, changed, cards });
    this.times = { bet: 15000, turn: 25000, done: 6000, ...times };
    this.seats = [];
    this.shoe = [];
    this.dealer = [];
    this.phase = 'bet'; // bet -> play -> done -> bet
    this.turn = null;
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
    this.seats.push({ player, bet: 0, hand: [], result: '' });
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

  bet(player, amount) {
    const s = this.seats.find(x => x.player === player);
    if (!s || this.phase !== 'bet' || s.bet || !Number.isSafeInteger(amount) || amount < 1 || amount > player.gold) return;
    s.bet = amount;
    this.pay(player, -amount);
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
    this.dealer = [];
    const inPlay = this.seats.filter(s => s.bet);
    for (let k = 0; k < 2; k++) {
      for (const s of inPlay) this.draw(s.hand);
      this.draw(this.dealer);
    }
    if (natural(this.dealer)) this.finish();
    else this.next(0);
    this.changed();
  }

  // Gives the turn to the first seat from i on that still has a decision to make.
  next(i) {
    this.turn = this.seats.slice(i).find(s => s.bet && !natural(s.hand)) || null;
    if (this.turn) this.wait(this.times.turn, () => this.move(this.turn.player, 'stand'));
    else this.finish();
  }

  move(player, what) {
    const s = this.turn;
    if (this.phase !== 'play' || !s || s.player !== player) return;
    let over = what === 'stand';
    if (what === 'hit') {
      this.draw(s.hand);
      over = value(s.hand) >= 21;
    } else if (what === 'double') {
      if (s.hand.length !== 2 || player.gold < s.bet) return;
      this.pay(player, -s.bet);
      s.bet *= 2;
      this.draw(s.hand);
      over = true;
    } else if (what !== 'stand') return;
    if (over) this.next(this.seats.indexOf(s) + 1);
    else this.wait(this.times.turn, () => this.move(player, 'stand'));
    this.changed();
  }

  finish() {
    this.turn = null;
    this.phase = 'done';
    const inPlay = this.seats.filter(s => s.bet);
    if (inPlay.some(s => value(s.hand) <= 21 && !natural(s.hand))) while (value(this.dealer) < 17) this.draw(this.dealer);
    const d = value(this.dealer);
    for (const s of inPlay) {
      const v = value(s.hand);
      let back = 0;
      if (v > 21) s.result = 'bust';
      else if (natural(s.hand) && !natural(this.dealer)) [s.result, back] = ['blackjack', s.bet + Math.floor(s.bet * 1.5)];
      else if (natural(this.dealer) && !natural(s.hand)) s.result = 'lose';
      else if (d > 21 || v > d) [s.result, back] = ['win', s.bet * 2];
      else if (v === d) [s.result, back] = ['push', s.bet];
      else s.result = 'lose';
      s.won = back - s.bet;
      if (back) this.pay(s.player, back);
    }
    this.wait(this.times.done, () => {
      for (const s of this.seats) Object.assign(s, { bet: 0, hand: [], result: '', won: 0 });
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
      left: this.deadline ? Math.max(0, this.deadline - Date.now()) : 0,
      dealer: this.dealer.map((c, i) => (hide && i === 1 ? '?' : c)),
      dealerValue: this.dealer.length ? value(hide ? this.dealer.slice(0, 1) : this.dealer) : 0,
      seats: this.seats.map(s => ({ id: s.player.pub, bet: s.bet, hand: s.hand, value: value(s.hand), result: s.result, won: s.won || 0, turn: s === this.turn })),
    };
  }
}

module.exports = { Table, value, SEATS };
