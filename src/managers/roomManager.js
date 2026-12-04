const { GAME_PHASES, DEFAULT_CONFIG } = require('../constants/gameConstants');
const DeckService = require('../core/deck');
const CardValidator = require('../core/cardValidator');
const TrickEvaluator = require('../core/trickEvaluator');
const ScoreCalculator = require('../core/scoreCalculator');
const BotStrategy = require('../ai/botStrategy');

class GameRoom {
  constructor(roomId, hostPlayer, options = {}) {
    this.roomId = roomId;
    this.hostId = hostPlayer.id;
    this.totalRounds = options.totalRounds || DEFAULT_CONFIG.TOTAL_ROUNDS;
    this.currentRound = 0;
    
    // 4 seats
    this.players = [null, null, null, null];
    this.players[0] = { ...hostPlayer, seatIndex: 0, isBot: false };
    
    this.phase = GAME_PHASES.LOBBY;
    this.dealerIndex = 0;
    this.currentTurnIndex = 0;

    this.bids = [0, 0, 0, 0];
    this.bidsPlaced = [false, false, false, false];

    this.currentTrickIndex = 0;
    this.currentTrick = [];
    this.tricksWon = [0, 0, 0, 0];
    this.completedTricks = [];
    this.lastTrickWinner = null;

    this.roundHistory = [];
    this.totalScores = [0, 0, 0, 0];
    this.totalCircles = [0, 0, 0, 0];

    this.hands = [[], [], [], []];
    this.vsBots = options.vsBots || false;

    if (this.vsBots) {
      this.autoFillBots();
    }
  }

  autoFillBots() {
    const botNames = ['Aryan', 'Kabir', 'Rohan', 'Simran'];
    let nameIdx = 0;
    for (let i = 0; i < 4; i++) {
      if (!this.players[i]) {
        this.players[i] = {
          id: `bot_${i}_${Date.now()}`,
          name: botNames[nameIdx++] || `Player ${i + 1}`,
          isBot: true,
          seatIndex: i
        };
      }
    }
  }

  joinPlayer(player) {
    const existingIndex = this.players.findIndex(p => p && p.id === player.id);
    if (existingIndex !== -1) {
      return existingIndex;
    }

    const availableIndex = this.players.findIndex(p => p === null || p.isBot);
    if (availableIndex === -1) {
      throw new Error('Room is full (4 players already)');
    }

    this.players[availableIndex] = {
      ...player,
      seatIndex: availableIndex,
      isBot: false
    };
    return availableIndex;
  }

  removePlayer(playerId) {
    const index = this.players.findIndex(p => p && p.id === playerId);
    if (index !== -1) {
      if (this.phase === GAME_PHASES.LOBBY) {
        this.players[index] = null;
      } else {
        // Replace with bot in active game
        this.players[index] = {
          id: `bot_${index}_${Date.now()}`,
          name: ['Aryan', 'Kabir', 'Rohan', 'Simran'][index],
          isBot: true,
          seatIndex: index
        };
      }

      // Hand over host rights so the table can still start / deal rounds
      if (this.hostId === playerId) {
        const nextHost = this.players.find(p => p && !p.isBot);
        if (nextHost) this.hostId = nextHost.id;
      }
    }
  }

  hasHumans() {
    return this.players.some(p => p && !p.isBot);
  }

  resetMatch() {
    this.currentRound = 0;
    this.dealerIndex = 0;
    this.roundHistory = [];
    this.totalScores = [0, 0, 0, 0];
    this.totalCircles = [0, 0, 0, 0];
  }

  startRound() {
    this.currentRound++;
    
    // 1. Shuffle & Deal
    const deck = DeckService.shuffle(DeckService.generateDeck());
    this.hands = DeckService.deal(deck);

    // 2. Reset round state
    this.bids = [0, 0, 0, 0];
    this.bidsPlaced = [false, false, false, false];
    this.tricksWon = [0, 0, 0, 0];
    this.currentTrickIndex = 0;
    this.currentTrick = [];
    this.completedTricks = [];
    this.lastTrickWinner = null;

    // 3. Move to Bidding phase
    this.phase = GAME_PHASES.BIDDING;
    this.currentTurnIndex = (this.dealerIndex + 1) % 4;
  }

  submitBid(seatIndex, bid) {
    if (this.phase !== GAME_PHASES.BIDDING) {
      throw new Error('Game is not in bidding phase');
    }
    if (seatIndex !== this.currentTurnIndex) {
      throw new Error(`It is seat ${this.currentTurnIndex}'s turn to bid`);
    }

    const numericBid = parseInt(bid, 10);
    if (isNaN(numericBid) || numericBid < 1 || numericBid > 13) {
      throw new Error('Bid must be between 1 and 13');
    }

    this.bids[seatIndex] = numericBid;
    this.bidsPlaced[seatIndex] = true;

    // Check if everyone has placed bids
    const allDone = this.bidsPlaced.every(Boolean);
    if (allDone) {
      this.phase = GAME_PHASES.PLAYING;
      this.currentTurnIndex = (this.dealerIndex + 1) % 4;
    } else {
      this.currentTurnIndex = (this.currentTurnIndex + 1) % 4;
    }

    return { allDone };
  }

  submitCard(seatIndex, cardId) {
    if (this.phase !== GAME_PHASES.PLAYING) {
      throw new Error('Game is not in playing phase');
    }
    if (seatIndex !== this.currentTurnIndex) {
      throw new Error(`It is seat ${this.currentTurnIndex}'s turn to play`);
    }

    const hand = this.hands[seatIndex];
    const cardIndex = hand.findIndex(c => c.id === cardId);
    if (cardIndex === -1) {
      throw new Error('Card not in hand');
    }

    const card = hand[cardIndex];
    const isLegal = CardValidator.isValidMove(card, hand, this.currentTrick);
    if (!isLegal) {
      throw new Error('Illegal card play! Must follow suit or rules.');
    }

    // Play card
    hand.splice(cardIndex, 1);
    this.currentTrick.push({
      playerIndex: seatIndex,
      playerId: this.players[seatIndex].id,
      card
    });

    // Check if trick completed
    if (this.currentTrick.length === 4) {
      const winner = TrickEvaluator.evaluateWinner(this.currentTrick);
      this.tricksWon[winner.playerIndex]++;
      this.lastTrickWinner = {
        playerIndex: winner.playerIndex,
        winningCard: winner.card,
        trick: [...this.currentTrick]
      };

      this.completedTricks.push({
        trickIndex: this.currentTrickIndex,
        cards: [...this.currentTrick],
        winnerIndex: winner.playerIndex,
        winningCard: winner.card
      });

      this.currentTrickIndex++;
      this.phase = GAME_PHASES.TRICK_WON;

      const isRoundOver = this.currentTrickIndex === 13;
      return {
        trickDone: true,
        winner: winner.playerIndex,
        winningCard: winner.card,
        isRoundOver
      };
    } else {
      this.currentTurnIndex = (this.currentTurnIndex + 1) % 4;
      return {
        trickDone: false,
        isRoundOver: false
      };
    }
  }

  advanceToNextTrick() {
    if (this.phase !== GAME_PHASES.TRICK_WON) return;

    this.currentTrick = [];
    if (this.lastTrickWinner) {
      this.currentTurnIndex = this.lastTrickWinner.playerIndex;
    }

    if (this.currentTrickIndex >= 13) {
      this.finalizeRound();
    } else {
      this.phase = GAME_PHASES.PLAYING;
    }
  }

  finalizeRound() {
    this.phase = GAME_PHASES.ROUND_END;
    const { roundResults, updatedTotals, updatedCircles } = ScoreCalculator.calculateRoundScores(
      this.bids,
      this.tricksWon,
      this.players,
      this.totalScores,
      this.totalCircles
    );

    this.totalScores = updatedTotals;
    this.totalCircles = updatedCircles;

    const roundRecord = {
      roundNumber: this.currentRound,
      scores: roundResults
    };
    this.roundHistory.push(roundRecord);

    this.dealerIndex = (this.dealerIndex + 1) % 4;

    if (this.currentRound >= this.totalRounds) {
      this.phase = GAME_PHASES.GAME_OVER;
    }

    return roundRecord;
  }

  getClientState(seatIndex = -1) {
    const isPlayerTurn = seatIndex === this.currentTurnIndex;
    const hand = (seatIndex >= 0 && seatIndex < 4) ? (this.hands[seatIndex] || []) : [];
    
    let legalMoveIds = [];
    if (isPlayerTurn && this.phase === GAME_PHASES.PLAYING) {
      legalMoveIds = CardValidator.getLegalMoves(hand, this.currentTrick).map(c => c.id);
    }

    return {
      roomId: this.roomId,
      hostId: this.hostId,
      phase: this.phase,
      currentRound: this.currentRound,
      totalRounds: this.totalRounds,
      dealerIndex: this.dealerIndex,
      currentTurnIndex: this.currentTurnIndex,
      bids: this.bids,
      bidsPlaced: this.bidsPlaced,
      tricksWon: this.tricksWon,
      currentTrickIndex: this.currentTrickIndex,
      currentTrick: this.currentTrick,
      lastTrickWinner: this.lastTrickWinner,
      completedTricks: this.completedTricks,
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
      myHand: hand,
      legalMoveIds,
      mySeatIndex: seatIndex
    };
  }
}

class RoomManager {
  constructor() {
    this.rooms = new Map();
  }

  createRoom(roomId, hostPlayer, options = {}) {
    const room = new GameRoom(roomId, hostPlayer, options);
    this.rooms.set(roomId, room);
    return room;
  }

  getRoom(roomId) {
    return this.rooms.get(roomId);
  }

  deleteRoom(roomId) {
    this.rooms.delete(roomId);
  }
}

module.exports = new RoomManager();
