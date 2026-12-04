const { TRUMP_SUIT } = require('../constants/gameConstants');

class CardValidator {
  /**
   * Returns list of cards from hand that are legal to play in the current trick
   * @param {Array} hand - player's current hand
   * @param {Array} currentTrick - cards played so far in trick [{ playerIndex, card }]
   */
  static getLegalMoves(hand, currentTrick) {
    if (!hand || hand.length === 0) return [];
    
    // First player can lead with ANY card
    if (!currentTrick || currentTrick.length === 0) {
      return [...hand];
    }
    
    const leadSuit = currentTrick[0].card.suit;
    const sameSuitCards = hand.filter(c => c.suit === leadSuit);
    
    // 1. Must follow lead suit if possible
    if (sameSuitCards.length > 0) {
      // Find highest card of lead suit currently in trick
      const highestLeadCardValue = currentTrick
        .filter(t => t.card.suit === leadSuit)
        .reduce((max, t) => (t.card.value > max ? t.card.value : max), 0);
      
      const higherSameSuit = sameSuitCards.filter(c => c.value > highestLeadCardValue);
      // If higher card of same suit exists, must play higher (standard Call Break rule)
      if (higherSameSuit.length > 0) {
        return higherSameSuit;
      }
      return sameSuitCards;
    }
    
    // 2. Player has NO card of lead suit:
    // Check if player has Turap (Spades)
    const trumpCards = hand.filter(c => c.suit === TRUMP_SUIT);
    
    if (trumpCards.length > 0) {
      // Check if a trump has already been played in this trick
      const highestTrumpPlayedValue = currentTrick
        .filter(t => t.card.suit === TRUMP_SUIT)
        .reduce((max, t) => (t.card.value > max ? t.card.value : max), 0);
      
      const higherTrumps = trumpCards.filter(c => c.value > highestTrumpPlayedValue);
      if (higherTrumps.length > 0) {
        // Can cut with higher trump, or discard any other suit
        const otherSuits = hand.filter(c => c.suit !== TRUMP_SUIT);
        return [...higherTrumps, ...otherSuits];
      }
      
      // If no higher trump can beat it, any trump or any card is allowed
      return [...hand];
    }
    
    // 3. No lead suit and no Turap: can discard any card
    return [...hand];
  }

  static isValidMove(card, hand, currentTrick) {
    const legalMoves = this.getLegalMoves(hand, currentTrick);
    return legalMoves.some(c => c.id === card.id);
  }
}

module.exports = CardValidator;
