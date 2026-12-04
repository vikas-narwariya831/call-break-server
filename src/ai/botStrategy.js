const { TRUMP_SUIT } = require('../constants/gameConstants');
const CardValidator = require('../core/cardValidator');
const TrickEvaluator = require('../core/trickEvaluator');

class BotStrategy {
  /**
   * Intelligently calculates bid for a hand of 13 cards
   * @param {Array} hand 
   * @returns {number} Bid between 1 and 10
   */
  static calculateBid(hand) {
    let expectedTricks = 0;

    // Group cards by suit
    const suitGroups = {
      '♠': hand.filter(c => c.suit === '♠'),
      '♥': hand.filter(c => c.suit === '♥'),
      '♣': hand.filter(c => c.suit === '♣'),
      '♦': hand.filter(c => c.suit === '♦')
    };

    // 1. Spades (Turap) power
    const trumps = suitGroups[TRUMP_SUIT];
    trumps.forEach(c => {
      if (c.rank === 'A') expectedTricks += 1;
      else if (c.rank === 'K') expectedTricks += 0.9;
      else if (c.rank === 'Q') expectedTricks += 0.7;
      else if (c.rank === 'J') expectedTricks += 0.5;
    });

    // Extra length of trumps
    if (trumps.length >= 5) expectedTricks += 1.5;
    else if (trumps.length >= 4) expectedTricks += 1;

    // 2. Non-trump high cards
    ['♥', '♣', '♦'].forEach(suit => {
      const cards = suitGroups[suit];
      const hasAce = cards.some(c => c.rank === 'A');
      const hasKing = cards.some(c => c.rank === 'K');
      const hasQueen = cards.some(c => c.rank === 'Q');

      if (hasAce) expectedTricks += 0.95;
      if (hasKing && cards.length >= 2) expectedTricks += 0.7;
      if (hasQueen && cards.length >= 3) expectedTricks += 0.4;

      // Void or singleton in side suit with trump cards in hand
      if (cards.length <= 1 && trumps.length >= 3) {
        expectedTricks += 0.5;
      }
    });

    const rounded = Math.round(expectedTricks);
    return Math.max(1, Math.min(8, rounded));
  }

  /**
   * Intelligently selects the best card from legal moves
   * @param {Array} hand 
   * @param {Array} currentTrick 
   * @param {number} bid 
   * @param {number} won 
   * @returns {Object} Card to play
   */
  static chooseCardToPlay(hand, currentTrick, bid = 2, won = 0) {
    const legalMoves = CardValidator.getLegalMoves(hand, currentTrick);
    if (legalMoves.length === 1) return legalMoves[0];

    const needsTricks = won < bid;

    // Case 1: Bot is leading the trick (currentTrick is empty)
    if (currentTrick.length === 0) {
      if (needsTricks) {
        // Try leading with a guaranteed Ace
        const aces = legalMoves.filter(c => c.rank === 'A' && c.suit !== TRUMP_SUIT);
        if (aces.length > 0) return aces[0];

        // Otherwise lead high card of longest suit
        const nonTrumps = legalMoves.filter(c => c.suit !== TRUMP_SUIT);
        if (nonTrumps.length > 0) {
          return nonTrumps.sort((a, b) => b.value - a.value)[0];
        }
      }
      // If already met bid or conserving trumps, lead low card
      return legalMoves.sort((a, b) => a.value - b.value)[0];
    }

    // Case 2: Bot is following the trick
    const currentWinningPlay = TrickEvaluator.evaluateWinner(currentTrick);

    if (needsTricks) {
      // Find cards that can currently win the trick
      const winningCards = legalMoves.filter(card => {
        const simulatedTrick = [...currentTrick, { playerIndex: 99, card }];
        const winner = TrickEvaluator.evaluateWinner(simulatedTrick);
        return winner && winner.card.id === card.id;
      });

      if (winningCards.length > 0) {
        // Play the lowest card that still wins the trick (efficient win)
        return winningCards.sort((a, b) => a.value - b.value)[0];
      }
    }

    // If cannot win or doesn't need to win, discard lowest possible card
    // Prefer discarding non-trump low cards before wasting trumps
    const nonTrumps = legalMoves.filter(c => c.suit !== TRUMP_SUIT);
    if (nonTrumps.length > 0) {
      return nonTrumps.sort((a, b) => a.value - b.value)[0];
    }

    return legalMoves.sort((a, b) => a.value - b.value)[0];
  }
}

module.exports = BotStrategy;
