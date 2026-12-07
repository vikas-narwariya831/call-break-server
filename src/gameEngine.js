const { TRUMP_SUIT, GAME_PHASES } = require('./constants');
const DeckService = require('./core/deck');

class CallBreakGame {
  constructor(roomId, options = {}) {
    this.roomId = roomId;
    this.totalRounds = options.totalRounds || 5; // Typically 5 rounds in a full match
    this.currentRoundIndex = 0; // 0 to totalRounds - 1
    
    // Players list: 4 seats (index 0, 1, 2, 3)
    this.players = [null, null, null, null];
    
    // Game phase
    this.phase = GAME_PHASES.LOBBY;
    
    // Dealer index rotates clockwise
    this.dealerIndex = 0;
    
    // Current turn index
    this.currentTurnIndex = 0;
    
    // Bidding phase state
    this.bids = [0, 0, 0, 0];
    this.bidsPlaced = [false, false, false, false];
    
    // Trick phase state (13 tricks per round)
    this.currentTrickIndex = 0; // 0 to 12
    this.currentTrick = []; // [{ playerId, playerIndex, card }]
    this.tricksWon = [0, 0, 0, 0];
    this.trickHistory = []; // All completed tricks in current round
    
    // Round score history & cumulative score
    // Each round score object: { round: 1, scores: [ { bid, won, points, circle } ] }
    this.roundHistory = [];
    this.totalScores = [0, 0, 0, 0];
    this.totalCircles = [0, 0, 0, 0];
    
    // Cards currently held by each seat
    this.hands = [[], [], [], []];
    this.trumpCard = null;
    this.trumpSeatIndex = null;
  }

  get trumpSuit() {
    return this.trumpCard?.suit ?? TRUMP_SUIT;
  }

  addPlayer(player, seatIndex = -1) {
    if (seatIndex !== -1 && !this.players[seatIndex]) {
      this.players[seatIndex] = player;
      return seatIndex;
    }
    const emptyIndex = this.players.findIndex(p => p === null);
    if (emptyIndex !== -1) {
      this.players[emptyIndex] = player;
      return emptyIndex;
    }
    return -1;
  }

  removePlayer(playerId) {
    const index = this.players.findIndex(p => p && p.id === playerId);
    if (index !== -1) {
      this.players[index] = null;
    }
    return index;
  }

  fillWithBots() {
    const botNames = ['Aryan (Bot)', 'Kabir (Bot)', 'Rohan (Bot)', 'Simran (Bot)'];
    let botNameIdx = 0;
    for (let i = 0; i < 4; i++) {
      if (!this.players[i]) {
        this.players[i] = {
          id: `bot_${i}_${Date.now()}`,
          name: botNames[botNameIdx++] || `Bot ${i + 1}`,
          isBot: true,
          seatIndex: i
        };
      }
    }
  }

  startNewRound() {
    this.currentRoundIndex++;
    this.phase = GAME_PHASES.DEALING;
    
    // Shuffle and deal
    const { trumpCard, trumpSeatIndex, hands } = DeckService.dealRound(this.dealerIndex);
    this.trumpCard = trumpCard;
    this.trumpSeatIndex = trumpSeatIndex;
    this.hands = hands;
    
    // Reset round states
    this.bids = [0, 0, 0, 0];
    this.bidsPlaced = [false, false, false, false];
    this.tricksWon = [0, 0, 0, 0];
    this.currentTrickIndex = 0;
    this.currentTrick = [];
    this.trickHistory = [];
    
    // Bidding starts to the left of the dealer
    this.currentTurnIndex = (this.dealerIndex + 1) % 4;
    this.phase = GAME_PHASES.BIDDING;
  }

  placeBid(seatIndex, bidValue) {
    if (this.phase !== GAME_PHASES.BIDDING) {
      throw new Error("Not in bidding phase");
    }
    if (seatIndex !== this.currentTurnIndex) {
      throw new Error("Not your turn to bid");
    }
    const bid = parseInt(bidValue, 10);
    if (isNaN(bid) || bid < 1 || bid > 13) {
      throw new Error("Bid must be between 1 and 13");
    }
    
    this.bids[seatIndex] = bid;
    this.bidsPlaced[seatIndex] = true;
    
    // Check if all players have bid
    const allBid = this.bidsPlaced.every(Boolean);
    if (allBid) {
      this.phase = GAME_PHASES.PLAYING;
      this.currentTrickIndex = 0;
      this.currentTrick = [];
      this.currentTurnIndex = this.trumpSeatIndex;
    } else {
      this.currentTurnIndex = (this.currentTurnIndex + 1) % 4;
    }
    
    return { allBid };
  }

  /**
   * Evaluates which cards in hand are legally playable for a player
   */
  getLegalMoves(seatIndex) {
    const hand = this.hands[seatIndex];
    if (!hand || hand.length === 0) return [];
    
    // If leading the trick, any card can be played
    if (this.currentTrick.length === 0) {
      return hand;
    }
    
    const leadCard = this.currentTrick[0].card;
    const leadSuit = leadCard.suit;
    
    // Cards matching the lead suit
    const matchingSuitCards = hand.filter(c => c.suit === leadSuit);
    
    if (matchingSuitCards.length > 0) {
      // Must follow suit!
      // In Call Break, playing higher card of lead suit if possible is standard
      const currentHighestLead = this.currentTrick
        .filter(t => t.card.suit === leadSuit)
        .reduce((max, t) => (t.card.value > max ? t.card.value : max), 0);
      
      const higherCards = matchingSuitCards.filter(c => c.value > currentHighestLead);
      if (higherCards.length > 0) {
        return higherCards;
      }
      return matchingSuitCards;
    }
    
    // Player does NOT have the lead suit:
    // Can play Turap to cut, or discard any other suit.
    const trumpCards = hand.filter(c => c.suit === this.trumpSuit);
    if (trumpCards.length > 0) {
      // Check if another player has already trumped
      const currentHighestTrump = this.currentTrick
        .filter(t => t.card.suit === this.trumpSuit)
        .reduce((max, t) => (t.card.value > max ? t.card.value : max), 0);
      
      const higherTrumps = trumpCards.filter(c => c.value > currentHighestTrump);
      if (higherTrumps.length > 0) {
        // Can play a higher trump or any non-trump card
        return [...higherTrumps, ...hand.filter(c => c.suit !== this.trumpSuit)];
      }
      // If no higher trump can be played, any trump or any card is allowed
      return hand;
    }
    
    // No lead suit and no trumps: can play any card
    return hand;
  }

  playCard(seatIndex, cardId) {
    if (this.phase !== GAME_PHASES.PLAYING) {
      throw new Error("Not in playing phase");
    }
    if (seatIndex !== this.currentTurnIndex) {
      throw new Error("Not your turn to play");
    }
    
    const hand = this.hands[seatIndex];
    const cardIndex = hand.findIndex(c => c.id === cardId);
    if (cardIndex === -1) {
      throw new Error("Card not found in hand");
    }
    
    const card = hand[cardIndex];
    const legalMoves = this.getLegalMoves(seatIndex);
    const isLegal = legalMoves.some(c => c.id === cardId);
    if (!isLegal) {
      throw new Error("Illegal move! You must follow suit or rule.");
    }
    
    // Remove card from player's hand
    hand.splice(cardIndex, 1);
    
    // Add to current trick
    this.currentTrick.push({
      playerId: this.players[seatIndex].id,
      playerIndex: seatIndex,
      card
    });
    
    // Check if trick is complete (4 cards played)
    if (this.currentTrick.length === 4) {
      const winner = this.evaluateTrickWinner(this.currentTrick);
      this.tricksWon[winner.playerIndex]++;
      
      const completedTrick = {
        trickIndex: this.currentTrickIndex,
        cards: [...this.currentTrick],
        winnerIndex: winner.playerIndex,
        winningCard: winner.card
      };
      this.trickHistory.push(completedTrick);
      this.currentTrick = [];
      this.currentTrickIndex++;
      
      // Trick winner leads the next trick
      this.currentTurnIndex = winner.playerIndex;
      
      // Check if all 13 tricks in the round are done
      if (this.currentTrickIndex === 13) {
        const roundResult = this.finalizeRound();
        return {
          trickCompleted: true,
          trickWinner: winner.playerIndex,
          winningCard: winner.card,
          roundCompleted: true,
          roundResult
        };
      }
      
      return {
        trickCompleted: true,
        trickWinner: winner.playerIndex,
        winningCard: winner.card,
        roundCompleted: false
      };
    } else {
      this.currentTurnIndex = (this.currentTurnIndex + 1) % 4;
      return {
        trickCompleted: false,
        roundCompleted: false
      };
    }
  }

  evaluateTrickWinner(trick) {
    const leadCard = trick[0].card;
    const leadSuit = leadCard.suit;
    
    // Filter for trump cards
    const trumpCards = trick.filter(t => t.card.suit === this.trumpSuit);
    
    if (trumpCards.length > 0) {
      // Highest trump wins
      let winningPlay = trumpCards[0];
      for (let i = 1; i < trumpCards.length; i++) {
        if (trumpCards[i].card.value > winningPlay.card.value) {
          winningPlay = trumpCards[i];
        }
      }
      return winningPlay;
    }
    
    // No trump was played: highest card of the lead suit wins
    const leadSuitCards = trick.filter(t => t.card.suit === leadSuit);
    let winningPlay = leadSuitCards[0];
    for (let i = 1; i < leadSuitCards.length; i++) {
      if (leadSuitCards[i].card.value > winningPlay.card.value) {
        winningPlay = leadSuitCards[i];
      }
    }
    return winningPlay;
  }

  /**
   * Scoring calculation according to the exact user rules:
   * 1. If won >= bid:
   *    Base score = bid * 10
   *    Extra tricks = (won - bid) * 1
   *    Total = (bid * 10) + (won - bid)
   *    e.g. Bid 2, won 2 => 20
   *    e.g. Bid 2, won 6 => 24
   * 2. If won < bid:
   *    Circle is placed!
   *    Score = -(bid * 10)
   *    e.g. Bid 2, won 1 => -20 with circle ⭕
   */
  finalizeRound() {
    this.phase = GAME_PHASES.ROUND_END;
    
    const roundScores = [];
    for (let i = 0; i < 4; i++) {
      const bid = this.bids[i];
      const won = this.tricksWon[i];
      let points = 0;
      let circle = false;
      
      if (won >= bid) {
        // Target achieved!
        points = (bid * 10) + (won - bid);
      } else {
        // Failed target - Circle applied!
        circle = true;
        points = -(bid * 10);
        this.totalCircles[i]++;
      }
      
      this.totalScores[i] += points;
      
      roundScores.push({
        seatIndex: i,
        playerName: this.players[i]?.name || `Player ${i + 1}`,
        bid,
        won,
        points,
        circle,
        totalScore: this.totalScores[i],
        totalCircles: this.totalCircles[i]
      });
    }
    
    const roundRecord = {
      roundIndex: this.currentRoundIndex,
      scores: roundScores
    };
    this.roundHistory.push(roundRecord);
    
    // Rotate dealer for the next round
    this.dealerIndex = (this.dealerIndex + 1) % 4;
    
    if (this.currentRoundIndex >= this.totalRounds) {
      this.phase = GAME_PHASES.GAME_OVER;
    }
    
    return roundRecord;
  }

  getGameState(forSeatIndex = -1) {
    return {
      roomId: this.roomId,
      phase: this.phase,
      currentRoundIndex: this.currentRoundIndex,
      trumpCard: this.trumpCard,
      trumpSeatIndex: this.trumpSeatIndex,
      trumpSuit: this.trumpSuit,
      totalRounds: this.totalRounds,
      dealerIndex: this.dealerIndex,
      currentTurnIndex: this.currentTurnIndex,
      bids: this.bids,
      bidsPlaced: this.bidsPlaced,
      tricksWon: this.tricksWon,
      currentTrickIndex: this.currentTrickIndex,
      currentTrick: this.currentTrick,
      trickHistory: this.trickHistory,
      roundHistory: this.roundHistory,
      totalScores: this.totalScores,
      totalCircles: this.totalCircles,
      players: this.players.map((p, idx) => p ? {
        id: p.id,
        name: p.name,
        isBot: !!p.isBot,
        seatIndex: idx,
        cardCount: this.hands[idx] ? this.hands[idx].length : 0
      } : null),
      // Reveal hand only for the requested seat; others see card count
      myHand: forSeatIndex >= 0 && forSeatIndex < 4 ? this.hands[forSeatIndex] : [],
      legalMoves: (forSeatIndex === this.currentTurnIndex && this.phase === GAME_PHASES.PLAYING)
        ? this.getLegalMoves(forSeatIndex).map(c => c.id)
        : []
    };
  }
}

module.exports = CallBreakGame;
