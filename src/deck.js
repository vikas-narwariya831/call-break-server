const { SUITS, SUIT_ORDER, RANKS, RANK_VALUES, TRUMP_SUIT } = require('./constants');

/**
 * Creates a standard 52-card deck
 */
function createDeck() {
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
 * Shuffles deck using Fisher-Yates algorithm
 */
function shuffle(deck) {
  const shuffled = [...deck];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return shuffled;
}

/**
 * Sorts cards by Suit (♠ Spades, ♥ Hearts, ♣ Clubs, ♦ Diamonds) and then by Rank (low to high)
 */
function sortHand(cards) {
  return [...cards].sort((a, b) => {
    const suitDiff = SUIT_ORDER.indexOf(a.suit) - SUIT_ORDER.indexOf(b.suit);
    if (suitDiff !== 0) return suitDiff;
    return a.value - b.value;
  });
}

/**
 * Deals 13 cards to each of the 4 players
 */
function dealHands(shuffledDeck) {
  const hands = [[], [], [], []];
  for (let i = 0; i < 52; i++) {
    hands[i % 4].push(shuffledDeck[i]);
  }
  return hands.map(sortHand);
}

module.exports = {
  createDeck,
  shuffle,
  sortHand,
  dealHands
};
