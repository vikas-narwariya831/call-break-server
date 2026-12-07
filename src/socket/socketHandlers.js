const { createHash, randomBytes, randomInt } = require('node:crypto');
const roomManager = require('../managers/roomManager');
const BotStrategy = require('../ai/botStrategy');
const { GAME_PHASES, DEFAULT_CONFIG, REACTIONS } = require('../constants/gameConstants');

function setupSocketHandlers(io) {
  const pendingTurns = new Map();

  function broadcast(room) {
    for (const [seat, player] of room.players.entries()) {
      if (player?.socketId) {
        io.to(player.socketId).emit('game_state_update', room.getClientState(seat));
      }
    }
  }

  function scheduleTurn(room) {
    const { phase, currentTurnIndex: seat } = room;
    const clearingTrick = phase === GAME_PHASES.TRICK_WON;
    const botActing = [GAME_PHASES.BIDDING, GAME_PHASES.PLAYING].includes(phase)
      && !room.players[seat]?.socketId;
    const delay = clearingTrick ? DEFAULT_CONFIG.TRICK_CLEAR_DELAY_MS : DEFAULT_CONFIG.BOT_TURN_DELAY_MS;
    const key = clearingTrick || botActing ? phase + ':' + seat : null;
    const pending = pendingTurns.get(room);
    if (pending?.key === key) return;
    clearTimeout(pending?.timer);
    pendingTurns.delete(room);
    if (!key) return;

    const timer = setTimeout(() => {
      pendingTurns.delete(room);
      if (roomManager.getRoom(room.roomId) !== room) return;

      if (clearingTrick) {
        room.advanceToNextTrick();
      } else if (phase === GAME_PHASES.BIDDING) {
        room.submitBid(seat, BotStrategy.calculateBid(room.hands[seat], room.difficulty, room.trumpSuit));
      } else {
        const card = BotStrategy.chooseCardToPlay(
          room.hands[seat], room.currentTrick, room.bids[seat], room.tricksWon[seat],
          room.difficulty, room.completedTricks, room.trumpSuit
        );
        room.submitCard(seat, card.id);
      }
      publish(room);
    }, delay);
    pendingTurns.set(room, { key, timer });
  }

  function publish(room) {
    broadcast(room);
    scheduleTurn(room);
  }

  function seatReleased(room) {
    if (room.hasHumans()) {
      publish(room);
      return;
    }
    clearTimeout(pendingTurns.get(room)?.timer);
    pendingTurns.delete(room);
    roomManager.deleteRoom(room.roomId);
  }

  io.on('connection', (socket) => {
    let currentRoom = null;
    let seat = -1;
    let lastReactionAt = 0;

    function currentPlayer() {
      const player = currentRoom?.players[seat];
      return player?.socketId === socket.id ? player : null;
    }

    function attach(event, getRoom) {
      socket.on(event, (data, callback) => {
        const reply = typeof callback === 'function' ? callback : () => {};
        try {
          if (currentPlayer() && currentRoom.roomId !== data?.roomId) {
            throw new Error('Leave your current table first');
          }
          const { profileToken, playerName, avatar } = data || {};
          const token = typeof profileToken === 'string' && /^[a-f0-9]{32}$/.test(profileToken)
            ? profileToken
            : randomBytes(16).toString('hex');
          const makePlayer = roomId => ({
            id: createHash('sha256').update(roomId + ':' + token).digest('hex'),
            name: typeof playerName === 'string' ? playerName.trim().slice(0, 14) || 'Player' : 'Player',
            avatar: Number.isInteger(avatar) && avatar >= 0 && avatar <= 6 ? avatar : null,
            socketId: socket.id
          });
          const room = getRoom(data || {}, makePlayer);
          seat = room.joinPlayer(makePlayer(room.roomId));
          currentRoom = room;
          if (room.phase === GAME_PHASES.LOBBY) {
            room.autoFillBots();
            room.startRound();
          }
          reply({ success: true, roomId: room.roomId, seatIndex: seat, state: room.getClientState(seat) });
          publish(room);
        } catch (err) {
          reply({ success: false, message: err.message });
        }
      });
    }

    attach('create_room', ({ totalRounds, difficulty, vsBots }, makePlayer) => {
      let roomId;
      do {
        roomId = randomInt(36 ** 6).toString(36).padStart(6, '0').toUpperCase();
      } while (roomManager.getRoom(roomId) || roomManager.getGroup(roomId));
      return roomManager.createRoom(roomId, makePlayer(roomId), {
        totalRounds: [3, 5].includes(totalRounds) ? totalRounds : DEFAULT_CONFIG.TOTAL_ROUNDS,
        difficulty: ['easy', 'hard'].includes(difficulty) ? difficulty : 'normal',
        vsBots: vsBots === true
      });
    });

    attach('join_room', ({ roomId, resume }, makePlayer) => {
      const code = typeof roomId === 'string' ? roomId.trim().toUpperCase() : '';
      const room = roomManager.getRoom(code);
      if (resume) {
        const playerId = makePlayer(code).id;
        const player = room?.players.find(p => p?.id === playerId);
        if (!player || (player.reservedUntil && player.reservedUntil <= Date.now())) {
          throw new Error('Your seat reservation expired. Join the table again to take an open seat.');
        }
      }
      if (room) {
        const now = Date.now();
        for (const [seat, player] of room.players.entries()) {
          if (player?.reservedUntil && player.reservedUntil <= now) room.releaseSeat(seat);
        }
        return room;
      }
      if (roomManager.getGroup(code)) return roomManager.createRoom(code, makePlayer(code));
      throw new Error('Room not found');
    });

    function action(event, apply) {
      socket.on(event, (data, callback) => {
        const reply = typeof callback === 'function' ? callback : () => {};
        try {
          if (!currentPlayer()) throw new Error('Reconnect to your table first');
          apply(currentRoom, data || {});
          reply({ success: true });
          publish(currentRoom);
        } catch (err) {
          reply({ success: false, message: err.message });
        }
      });
    }

    action('place_bid', (room, { bid }) => room.submitBid(seat, bid));
    action('play_card', (room, { cardId }) => room.submitCard(seat, cardId));
    action('next_round', room => {
      if (room.phase !== GAME_PHASES.ROUND_END || room.hostId !== currentPlayer().id) {
        throw new Error('The host can deal when the round is complete');
      }
      room.startRound();
    });
    action('play_again', room => {
      if (room.phase !== GAME_PHASES.GAME_OVER) throw new Error('The match is still in progress');
      room.resetMatch();
      room.startRound();
    });

    socket.on('table_reaction', data => {
      const index = data?.index;
      const player = currentPlayer();
      if (!player || !Number.isInteger(index) || !REACTIONS[index] || Date.now() - lastReactionAt < 900) return;
      lastReactionAt = Date.now();
      for (const member of currentRoom.players) {
        if (member?.socketId) {
          io.to(member.socketId).emit('table_reaction', {
            roomId: currentRoom.roomId, seat, text: REACTIONS[index]
          });
        }
      }
    });

    socket.on('leave_room', () => {
      if (!currentPlayer()) return;
      currentRoom.releaseSeat(seat);
      seatReleased(currentRoom);
      currentRoom = null;
      seat = -1;
    });

    socket.on('disconnect', () => {
      const player = currentPlayer();
      if (!player) return;
      const room = currentRoom;
      const reservedSeat = seat;
      const reservedUntil = Date.now() + DEFAULT_CONFIG.RECONNECT_GRACE_MS;
      player.socketId = null;
      player.reservedUntil = reservedUntil;
      const expires = setTimeout(() => {
        if (room.players[reservedSeat] !== player || player.reservedUntil !== reservedUntil) return;
        room.releaseSeat(reservedSeat);
        seatReleased(room);
      }, DEFAULT_CONFIG.RECONNECT_GRACE_MS);
      expires.unref();
      publish(room);
    });
  });
}

module.exports = setupSocketHandlers;
