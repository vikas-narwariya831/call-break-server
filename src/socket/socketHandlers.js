const roomManager = require('../managers/roomManager');
const BotStrategy = require('../ai/botStrategy');
const { GAME_PHASES, DEFAULT_CONFIG } = require('../constants/gameConstants');

function setupSocketHandlers(io) {
  io.on('connection', (socket) => {
    let currentRoomId = null;
    let mySeatIndex = -1;

    function broadcastRoomState(room) {
      if (!room) return;
      // Send tailored state to each seated socket
      for (let i = 0; i < 4; i++) {
        const player = room.players[i];
        if (player && !player.isBot && player.socketId) {
          io.to(player.socketId).emit('game_state_update', room.getClientState(i));
        }
      }
    }

    function checkAndTriggerBotAction(room) {
      if (!room) return;
      if (room.phase !== GAME_PHASES.BIDDING && room.phase !== GAME_PHASES.PLAYING) return;

      const currentSeat = room.currentTurnIndex;
      const currentPlayer = room.players[currentSeat];

      if (currentPlayer && currentPlayer.isBot) {
        setTimeout(() => {
          // Double check room still exists and it's still this bot's turn
          // (a human may also have taken over this seat in the meantime)
          if (roomManager.getRoom(room.roomId) !== room) return;
          if (room.currentTurnIndex !== currentSeat || !room.players[currentSeat]?.isBot) return;

          if (room.phase === GAME_PHASES.BIDDING) {
            // Bot calculates bid
            const botHand = room.hands[currentSeat];
            const botBid = BotStrategy.calculateBid(botHand);
            try {
              room.submitBid(currentSeat, botBid);
              broadcastRoomState(room);
              checkAndTriggerBotAction(room);
            } catch (err) {
              console.error('Bot bid error:', err.message);
            }
          } else if (room.phase === GAME_PHASES.PLAYING) {
            // Bot plays card
            const botHand = room.hands[currentSeat];
            const botCard = BotStrategy.chooseCardToPlay(
              botHand,
              room.currentTrick,
              room.bids[currentSeat],
              room.tricksWon[currentSeat]
            );

            try {
              const result = room.submitCard(currentSeat, botCard.id);
              broadcastRoomState(room);

              if (result.trickDone) {
                // Delay before clearing trick so players can see who won
                setTimeout(() => {
                  room.advanceToNextTrick();
                  broadcastRoomState(room);
                  checkAndTriggerBotAction(room);
                }, DEFAULT_CONFIG.TRICK_CLEAR_DELAY_MS);
              } else {
                checkAndTriggerBotAction(room);
              }
            } catch (err) {
              console.error('Bot play error:', err.message);
            }
          }
        }, DEFAULT_CONFIG.BOT_TURN_DELAY_MS);
      }
    }

    // 1. Create Room
    socket.on('create_room', ({ playerName, vsBots, totalRounds } = {}, callback) => {
      try {
        const roomId = Math.random().toString(36).substring(2, 8).toUpperCase();
        const hostPlayer = {
          id: socket.id,
          name: playerName || 'Player 1',
          socketId: socket.id
        };

        const room = roomManager.createRoom(roomId, hostPlayer, { vsBots, totalRounds });
        currentRoomId = roomId;
        mySeatIndex = 0;

        socket.join(roomId);
        if (typeof callback === 'function') {
          callback({ success: true, roomId, seatIndex: 0 });
        }
        broadcastRoomState(room);
      } catch (err) {
        if (typeof callback === 'function') callback({ success: false, message: err.message });
      }
    });

    // 2. Join Room
    socket.on('join_room', ({ roomId, playerName } = {}, callback) => {
      try {
        const room = roomManager.getRoom(roomId?.toUpperCase());
        if (!room) {
          return callback && callback({ success: false, message: 'Room not found' });
        }

        const player = {
          id: socket.id,
          name: playerName || 'Guest',
          socketId: socket.id
        };

        const seatIndex = room.joinPlayer(player);
        currentRoomId = room.roomId;
        mySeatIndex = seatIndex;

        socket.join(room.roomId);
        if (typeof callback === 'function') {
          callback({ success: true, roomId: room.roomId, seatIndex });
        }
        broadcastRoomState(room);
      } catch (err) {
        if (typeof callback === 'function') callback({ success: false, message: err.message });
      }
    });

    // 3. Start Game
    socket.on('start_game', () => {
      if (!currentRoomId) return;
      const room = roomManager.getRoom(currentRoomId);
      if (!room || room.hostId !== socket.id || room.phase !== GAME_PHASES.LOBBY) return;

      // Ensure 4 seats are occupied (auto fill with bots if requested or seats open)
      room.autoFillBots();
      room.startRound();
      broadcastRoomState(room);
      checkAndTriggerBotAction(room);
    });

    // 4. Place Bid
    socket.on('place_bid', ({ bid } = {}, callback) => {
      if (!currentRoomId) return;
      const room = roomManager.getRoom(currentRoomId);
      if (!room) return;

      try {
        room.submitBid(mySeatIndex, bid);
        if (typeof callback === 'function') callback({ success: true });
        broadcastRoomState(room);
        checkAndTriggerBotAction(room);
      } catch (err) {
        if (typeof callback === 'function') callback({ success: false, message: err.message });
      }
    });

    // 5. Play Card
    socket.on('play_card', ({ cardId } = {}, callback) => {
      if (!currentRoomId) return;
      const room = roomManager.getRoom(currentRoomId);
      if (!room) return;

      try {
        const result = room.submitCard(mySeatIndex, cardId);
        if (typeof callback === 'function') callback({ success: true });
        broadcastRoomState(room);

        if (result.trickDone) {
          setTimeout(() => {
            room.advanceToNextTrick();
            broadcastRoomState(room);
            checkAndTriggerBotAction(room);
          }, DEFAULT_CONFIG.TRICK_CLEAR_DELAY_MS);
        } else {
          checkAndTriggerBotAction(room);
        }
      } catch (err) {
        if (typeof callback === 'function') callback({ success: false, message: err.message });
      }
    });

    // 6. Next Round
    socket.on('next_round', () => {
      if (!currentRoomId) return;
      const room = roomManager.getRoom(currentRoomId);
      if (!room || room.hostId !== socket.id) return;

      if (room.phase === GAME_PHASES.ROUND_END || room.phase === GAME_PHASES.GAME_OVER) {
        if (room.phase === GAME_PHASES.GAME_OVER) room.resetMatch();
        room.startRound();
        broadcastRoomState(room);
        checkAndTriggerBotAction(room);
      }
    });

    // 7. Disconnect
    socket.on('disconnect', () => {
      if (currentRoomId) {
        const room = roomManager.getRoom(currentRoomId);
        if (room) {
          const seat = room.players.findIndex(p => p && p.id === socket.id);
          room.removePlayer(socket.id);

          if (!room.hasHumans()) {
            roomManager.deleteRoom(currentRoomId);
            return;
          }

          broadcastRoomState(room);
          // If it was the leaving player's turn, the replacement bot must act
          if (seat === room.currentTurnIndex) checkAndTriggerBotAction(room);
        }
      }
    });
  });
}

module.exports = setupSocketHandlers;
