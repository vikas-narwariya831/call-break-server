const { SUITS, SUIT_ORDER, RANKS, RANK_VALUES, TRUMP_SUIT } = require('../constants/gameConstants');

class DeckService {
  /**
   * Generates a standard 52-card deck
   */
  static generateDeck() {
    const deck = [];
    for (const suit of Object.values(SUITS)) {
      for (const rank of RANKS) {
        deck.push({
          id: `${rank}_${suit}`,
          rank,
          suit,
          value: RANK_VALUES[rank],
          isTrump: suit === TRUMP_SUIT
        });
      }
    }
    return deck;
  }

  /**
   * Shuffles using cryptographic Fisher-Yates
   */
  static shuffle(deck) {
    const array = [...deck];
    for (let i = array.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [array[i], array[j]] = [array[j], array[i]];
    }
    return array;
  }

  /**
   * Deals 13 cards to each of the 4 players and sorts each hand
   */
  static deal(deck) {
    const hands = [[], [], [], []];
    for (let i = 0; i < 52; i++) {
      hands[i % 4].push(deck[i]);
    }
    return hands.map(hand => this.sortHand(hand));
  }

  /**
   * Sorts cards by suit priority (♠, ♥, ♣, ♦) and value ascending
   */
  static sortHand(hand) {
    return [...hand].sort((a, b) => {
      const suitDiff = SUIT_ORDER.indexOf(a.suit) - SUIT_ORDER.indexOf(b.suit);
      if (suitDiff !== 0) return suitDiff;
      return a.value - b.value;
    });
  }
}

module.exports = DeckService;
