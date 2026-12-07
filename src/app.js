const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');
const setupSocketHandlers = require('./socket/socketHandlers');

const allowedOrigins = [
  'https://call-break-client.vercel.app',
  'http://localhost:3000',
  'http://localhost:5173'
];

const app = express();
app.use(cors({ origin: allowedOrigins, credentials: true }));
app.use(express.json());

app.get('/', (req, res) => {
  res.json({ status: 'ok', game: 'Call Break Online' });
});

app.get('/health', (req, res) => {
  res.json({ status: 'ok', game: 'Call Break Online' });
});

const server = http.createServer(app);

const io = new Server(server, {
  pingInterval: 8_000,
  pingTimeout: 7_000,
  cors: {
    origin: allowedOrigins,
    methods: ['GET', 'POST'],
    credentials: true
  }
});

setupSocketHandlers(io);

const PORT = process.env.PORT || 4000;
server.listen(PORT, () => {
  console.log(`♠ Call Break Game Server running on port ${PORT}`);
});
