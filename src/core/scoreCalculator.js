/**
 * Score Calculator implementing traditional Call Break / Lakdi rules
 * as requested:
 * - If target met (won >= bid):
 *     Base score = bid * 10
 *     Bonus points = (won - bid) * 1
 *     Round Points = (bid * 10) + (won - bid)
 *     e.g., bid 2 & won 2 => 20
 *     e.g., bid 2 & won 6 => 24
 * - If target failed (won < bid):
 *     Circle applied: circle = true
 *     Round Points = -(bid * 10)
 *     e.g., bid 2 & won 1 => -20 with Circle ⭕
 */
class ScoreCalculator {
  static calculateRoundScores(bids, tricksWon, players, currentTotals = [0, 0, 0, 0], currentCircles = [0, 0, 0, 0]) {
    const roundResults = [];
    const newTotals = [...currentTotals];
    const newCircles = [...currentCircles];

    for (let i = 0; i < 4; i++) {
      const bid = bids[i] || 1;
      const won = tricksWon[i] || 0;
      let points = 0;
      let circle = false;

      if (won >= bid) {
        // Target achieved
        const base = bid * 10;
        const extra = won - bid;
        points = base + extra;
      } else {
        // Target missed -> Circle ⭕ and negative points
        circle = true;
        points = -(bid * 10);
        newCircles[i] += 1;
      }

      newTotals[i] += points;

      roundResults.push({
        seatIndex: i,
        playerName: players[i]?.name || `Player ${i + 1}`,
        bid,
        won,
        points,
        circle,
        totalScore: newTotals[i],
        totalCircles: newCircles[i]
      });
    }

    return {
      roundResults,
      updatedTotals: newTotals,
      updatedCircles: newCircles
    };
  }
}

module.exports = ScoreCalculator;
