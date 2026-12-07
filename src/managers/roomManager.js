const { randomUUID } = require('node:crypto');
const { readFileSync, renameSync, writeFileSync } = require('node:fs');
const { join } = require('node:path');
const { GAME_PHASES, DEFAULT_CONFIG, REACTIONS } = require('../constants/gameConstants');
const DeckService = require('../core/deck');
const CardValidator = require('../core/cardValidator');
const TrickEvaluator = require('../core/trickEvaluator');
const ScoreCalculator = require('../core/scoreCalculator');
const BOT_NAMES = ['Aryan', 'Kabir', 'Rohan', 'Simran'];
const GROUP_FILE = process.env.CALL_BREAK_GROUP_FILE || join(__dirname, '../../.callbreak-groups.json');

class GameRoom {
  constructor(roomId, hostPlayer, options = {}) {
    this.roomId = roomId;
    this.preferredHostId = hostPlayer.id;
    this.group = options.group;
    this.difficulty = options.difficulty || 'normal';
    this.profileResults = new Map();
    this.totalRounds = options.totalRounds || DEFAULT_CONFIG.TOTAL_ROUNDS;
    this.resetMatch();
    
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

    this.hands = [[], [], [], []];
  }

  get hostId() {
    return this.players.find(p => p?.id === this.preferredHostId && p.socketId)?.id
      || this.players.find(p => p?.socketId)?.id;
  }

  get trumpSuit() {
    return this.trumpCard?.suit ?? null;
  }

  makeBot(seatIndex) {
    return { id: `bot_${seatIndex}`, name: BOT_NAMES[seatIndex], isBot: true, seatIndex };
  }

  autoFillBots() {
    for (let i = 0; i < 4; i++) {
      this.players[i] ||= this.makeBot(i);
    }
  }

  joinPlayer(player) {
    const existingIndex = this.players.findIndex(p => p && p.id === player.id);
    if (existingIndex !== -1) {
      Object.assign(this.players[existingIndex], player, { reservedUntil: null });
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
    if (this.currentRound === 1 && this.phase === GAME_PHASES.BIDDING && !this.bidsPlaced[availableIndex]) {
      this.matchPlayers[availableIndex] = player.id;
    }
    return availableIndex;
  }

  releaseSeat(index) {
    this.players[index] = this.makeBot(index);
    this.matchPlayers[index] = null;
  }

  hasHumans() {
    return this.players.some(p => p && !p.isBot);
  }

  resetMatch() {
    this.matchId = randomUUID();
    this.matchPlayers = [null, null, null, null];
    this.matchResult = null;
    this.trumpCard = null;
    this.trumpSeatIndex = null;
    this.currentRound = 0;
    this.dealerIndex = 0;
    this.roundHistory = [];
    this.totalScores = [0, 0, 0, 0];
    this.totalCircles = [0, 0, 0, 0];
  }

  startRound() {
    this.currentRound++;
    if (this.currentRound === 1) {
      this.matchPlayers = this.players.map(player => player?.isBot ? null : player?.id);
    }
    
    const { trumpCard, trumpSeatIndex, hands } = DeckService.dealRound(this.dealerIndex);
    this.trumpCard = trumpCard;
    this.trumpSeatIndex = trumpSeatIndex;
    this.hands = hands;

    // 2. Reset round state
    this.bids = [0, 0, 0, 0];
    this.bidsPlaced = [false, false, false, false];
    this.bidOwners = [null, null, null, null];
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
    this.bidOwners[seatIndex] = this.players[seatIndex]?.socketId ? this.players[seatIndex].id : null;

    // Check if everyone has placed bids
    const allDone = this.bidsPlaced.every(Boolean);
    if (allDone) {
      this.phase = GAME_PHASES.PLAYING;
      this.currentTurnIndex = this.trumpSeatIndex;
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
    const isLegal = CardValidator.isValidMove(card, hand, this.currentTrick, this.trumpSuit);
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
      const winner = TrickEvaluator.evaluateWinner(this.currentTrick, this.trumpSuit);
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
    for (const [seat, score] of roundResults.entries()) {
      const playerId = this.bidOwners[seat];
      if (playerId && this.players[seat]?.id === playerId) {
        this.recordProfileResult(playerId, {
          id: `${this.matchId}:${this.currentRound}`,
          at: Date.now(),
          exact: score.bid === score.won
        });
      }
    }

    this.dealerIndex = (this.dealerIndex + 1) % 4;

    if (this.currentRound >= this.totalRounds) {
      this.phase = GAME_PHASES.GAME_OVER;
      this.finishMatch();
    }

    return roundRecord;
  }

  recordProfileResult(playerId, result) {
    if (!this.profileResults.has(playerId)) this.profileResults.set(playerId, []);
    this.profileResults.get(playerId).push(result);
  }

  finishMatch() {
    const topScore = Math.max(...this.totalScores);
    const result = this.players.map((player, seat) => ({
      id: player.id,
      name: player.name,
      avatar: player.avatar,
      score: this.totalScores[seat],
      won: this.totalScores[seat] === topScore,
      eligible: this.matchPlayers[seat] === player.id
    }));
    this.matchResult = result;

    const groupPlayers = result.filter(player => player.eligible);
    for (const player of groupPlayers) {
      if (player.won) this.recordProfileResult(player.id, { id: this.matchId, win: true });
      if (groupPlayers.length < 2 || !this.group) continue;
      const previous = this.group.standings.get(player.id);
      this.group.standings.set(player.id, {
        id: player.id,
        name: player.name,
        avatar: player.avatar,
        wins: (previous?.wins || 0) + Number(player.won),
        matches: (previous?.matches || 0) + 1
      });
    }
    if (groupPlayers.length >= 2) this.group?.save();
  }

  getClientState(seatIndex = -1) {
    const isPlayerTurn = seatIndex === this.currentTurnIndex;
    const hand = (seatIndex >= 0 && seatIndex < 4) ? (this.hands[seatIndex] || []) : [];
    
    let legalMoveIds = [];
    if (isPlayerTurn && this.phase === GAME_PHASES.PLAYING) {
      legalMoveIds = CardValidator.getLegalMoves(hand, this.currentTrick, this.trumpSuit).map(c => c.id);
    }

    return {
      roomId: this.roomId,
      matchId: this.matchId,
      matchResult: this.matchResult,
      reactions: REACTIONS,
      difficulty: this.difficulty,
      groupStandings: [...(this.group?.standings.values() || [])].sort((a, b) => b.wins - a.wins || a.name.localeCompare(b.name)),
      profileResults: this.profileResults.get(this.players[seatIndex]?.id) || [],
      hostId: this.hostId,
      phase: this.phase,
      trumpSuit: this.trumpSuit,
      trumpCard: this.trumpCard,
      trumpSeatIndex: this.trumpSeatIndex,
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
        avatar: p.avatar,
        isBot: !!p.isBot,
        isAway: !!p.reservedUntil,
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
    this.groups = new Map();
    this.saveGroups = this.saveGroups.bind(this);
    this.groupStorageAvailable = true;
    try {
      const stored = JSON.parse(readFileSync(GROUP_FILE, 'utf8'));
      this.groups = new Map(stored.map(([id, { options, standings }]) => [
        id, { options, standings: new Map(standings), save: this.saveGroups }
      ]));
    } catch (err) {
      if (err.code !== 'ENOENT') {
        this.groupStorageAvailable = false;
        console.warn('Could not read Call Break group standings:', err.message);
      }
    }
  }

  saveGroups() {
    if (!this.groupStorageAvailable) return;
    try {
      const stored = Array.from(this.groups, ([id, { options, standings }]) => [
        id, { options, standings: [...standings] }
      ]);
      writeFileSync(GROUP_FILE + '.tmp', JSON.stringify(stored));
      renameSync(GROUP_FILE + '.tmp', GROUP_FILE);
    } catch (err) {
      this.groupStorageAvailable = false;
      console.warn('Could not save Call Break group standings:', err.message);
    }
  }

  createRoom(roomId, hostPlayer, options = {}) {
    const group = this.groups.get(roomId) || {
      options: { totalRounds: options.totalRounds, difficulty: options.difficulty },
      standings: new Map(),
      save: this.saveGroups
    };
    if (!options.vsBots && !this.groups.has(roomId)) {
      this.groups.set(roomId, group);
      this.saveGroups();
    }
    const room = new GameRoom(roomId, hostPlayer, { ...group.options, group });
    this.rooms.set(roomId, room);
    return room;
  }

  getRoom(roomId) {
    return this.rooms.get(roomId);
  }

  getGroup(roomId) {
    return this.groups.get(roomId);
  }

  deleteRoom(roomId) {
    this.rooms.delete(roomId);
  }
}

module.exports = new RoomManager();
