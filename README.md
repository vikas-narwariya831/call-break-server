# Call Break — Server

Real-time multiplayer **Call Break (Turap / Lakdi)** game server built with Node.js, Express, and Socket.IO.

## Features
- **Room & Seat Management**: Create/join 4-player rooms with automatic AI bot filling.
- **Game Engine**: 52-card Fisher-Yates shuffle, 13-card deal, suit-following & Spades (Turap) trump validation.
- **Trick & Score Calculation**: Standard Call Break scoring with over-trick points and circle penalties.
- **AI Bot Strategy**: Automated bidding and card-play logic.

## Tech Stack
- Node.js + Express
- Socket.IO

## Getting Started

```bash
npm install
npm start
```

The server listens on port `4000`.
