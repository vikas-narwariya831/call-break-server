const { TRUMP_SUIT } = require('../constants/gameConstants');

class TrickEvaluator {
  /**
   * Evaluates the winning play in a 4-card trick
   * @param {Array} trick - Array of 4 plays: [{ playerIndex, card }]
   * @returns {Object} winning play { playerIndex, card }
   */
  static evaluateWinner(trick) {
    if (!trick || trick.length === 0) return null;
    
    const leadCard = trick[0].card;
    const leadSuit = leadCard.suit;

    // 1. Did anyone play Turap (Spades)?
    const trumpPlays = trick.filter(play => play.card.suit === TRUMP_SUIT);
    if (trumpPlays.length > 0) {
      // Highest Turap wins
      return trumpPlays.reduce((highest, current) => 
        current.card.value > highest.card.value ? current : highest
      , trumpPlays[0]);
    }

    // 2. No Turap played: highest card of lead suit wins
    const leadSuitPlays = trick.filter(play => play.card.suit === leadSuit);
    return leadSuitPlays.reduce((highest, current) => 
      current.card.value > highest.card.value ? current : highest
    , leadSuitPlays[0]);
  }
}

module.exports = TrickEvaluator;
