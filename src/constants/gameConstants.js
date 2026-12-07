const SUITS = {
  SPADES: '♠',
  HEARTS: '♥',
  DIAMONDS: '♦',
  CLUBS: '♣'
};

const SUIT_ORDER = ['♠', '♥', '♣', '♦'];

// Default for standalone deck and rules helpers. Live rooms set Turap on each deal.
const TRUMP_SUIT = SUITS.SPADES;

const RANKS = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];

const RANK_VALUES = {
  '2': 2,
  '3': 3,
  '4': 4,
  '5': 5,
  '6': 6,
  '7': 7,
  '8': 8,
  '9': 9,
  '10': 10,
  'J': 11,
  'Q': 12,
  'K': 13,
  'A': 14
};

const GAME_PHASES = {
  LOBBY: 'LOBBY',
  BIDDING: 'BIDDING',
  PLAYING: 'PLAYING',
  TRICK_WON: 'TRICK_WON',
  ROUND_END: 'ROUND_END',
  GAME_OVER: 'GAME_OVER'
};

const REACTIONS = ['😂', '👏', '🔥', 'Kya chaal hai!', 'Turap mast tha!', 'Badhiya khele!'];

const DEFAULT_CONFIG = {
  TOTAL_ROUNDS: 5,
  TOTAL_TRICKS: 13,
  BOT_TURN_DELAY_MS: 1100,
  TRICK_CLEAR_DELAY_MS: 1600,
  RECONNECT_GRACE_MS: 75_000
};

module.exports = {
  SUITS,
  SUIT_ORDER,
  TRUMP_SUIT,
  RANKS,
  RANK_VALUES,
  GAME_PHASES,
  REACTIONS,
  DEFAULT_CONFIG
};
