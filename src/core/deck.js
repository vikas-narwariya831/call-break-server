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
   * Shuffles using Fisher-Yates
   */
  static shuffle(deck) {
    const array = [...deck];
    for (let i = array.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [array[i], array[j]] = [array[j], array[i]];
    }
    return array;
  }

  static dealRound(dealerIndex = 0) {
    const firstSeat = (dealerIndex + 1) % 4;
    const deck = this.shuffle(this.generateDeck());
    const firstJackIndex = deck.findIndex(card => card.rank === 'J');
    const trumpCard = { ...deck[firstJackIndex], isTrump: true };
    const trumpSeatIndex = (firstSeat + firstJackIndex) % 4;
    return { trumpCard, trumpSeatIndex, hands: this.deal(deck, trumpCard.suit, firstSeat) };
  }

  /**
   * Deals 13 cards to each of the 4 players and sorts each hand
   */
  static deal(deck, trumpSuit = TRUMP_SUIT, firstSeat = 0) {
    const hands = [[], [], [], []];
    for (let i = 0; i < 52; i++) {
      const card = deck[i];
      hands[(firstSeat + i) % 4].push({ ...card, isTrump: card.suit === trumpSuit });
    }
    return hands.map(hand => this.sortHand(hand, trumpSuit));
  }

  /**
   * Sorts Turap first, then other suits, with values ascending within each suit.
   */
  static sortHand(hand, trumpSuit = TRUMP_SUIT) {
    const suitOrder = [trumpSuit, ...SUIT_ORDER.filter(suit => suit !== trumpSuit)];
    return [...hand].sort((a, b) => {
      const suitDiff = suitOrder.indexOf(a.suit) - suitOrder.indexOf(b.suit);
      if (suitDiff !== 0) return suitDiff;
      return a.value - b.value;
    });
  }
}

module.exports = DeckService;
