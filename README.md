# Call Break — Server

Real-time multiplayer **Call Break (Turap / Lakdi)** game server built with Node.js, Express, and Socket.IO.

## Features
- **Room & Seat Management**: Create/join 4-player rooms with automatic AI bot filling.
- **Game Engine**: First Gulam (Jack) sets the round’s Turap and opening player, 13-card hands, suit-following and trump validation.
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

Private table links and their group standings are saved to `.callbreak-groups.json`.
Set `CALL_BREAK_GROUP_FILE` to a file on a persistent writable volume when hosting.
The server keeps live hands and seat reservations in memory. Run a single
Socket.IO server process for a shared set of live tables.
