// Suits and Ranks constants
const SUITS = {
  SPADES: '♠',
  HEARTS: '♥',
  DIAMONDS: '♦',
  CLUBS: '♣'
};

const SUIT_ORDER = ['♠', '♥', '♣', '♦'];

const TRUMP_SUIT = SUITS.SPADES; // Default before a round is dealt.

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
  DEALING: 'DEALING',
  BIDDING: 'BIDDING',
  PLAYING: 'PLAYING',
  ROUND_END: 'ROUND_END',
  GAME_OVER: 'GAME_OVER'
};

module.exports = {
  SUITS,
  SUIT_ORDER,
  TRUMP_SUIT,
  RANKS,
  RANK_VALUES,
  GAME_PHASES
};
