import { Card } from './card.js';

export class Deck {
  static RANKS = ['As', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'Jack', 'Queen', 'King'];
  static SUITS = [Card.Suit.SEKOP, Card.Suit.HATI, Card.Suit.WAJIK, Card.Suit.KERITING];

  constructor(shuffle = true) {
    this.cards = [];
    this._generate(shuffle);
  }

  _generate(shuffle = true) {
    this.cards = [];
    for (let d = 0; d < 2; d++) {
      for (const suit of Deck.SUITS) {
        for (const rank of Deck.RANKS) {
          this.cards.push(new Card(suit, rank, d));
        }
      }
    }
    if (shuffle) this.shuffle();
  }

  shuffle() {
    for (let i = this.cards.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [this.cards[i], this.cards[j]] = [this.cards[j], this.cards[i]];
    }
  }

  deal() {
    const hands = [[], [], [], []];
    for (let i = 0; i < 84; i++) {
      hands[i % 4].push(this.cards[i]);
    }

    const sisa = this.cards.slice(84, 104);
    const jokerIdx = Math.floor(Math.random() * sisa.length);
    const joker = sisa.splice(jokerIdx, 1)[0]; // joker DIHAPUS dari sisa

    return { hands, joker, sisa };
  }
}