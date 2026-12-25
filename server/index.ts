import { createServer } from "node:http";
import { readFileSync, existsSync, statSync } from "node:fs";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { WebSocketServer, type WebSocket } from "ws";
import { resetDroids } from "../shared/ai";
import { TICK_DT } from "../shared/constants";
import type { ClientMessage, ServerMessage } from "../shared/protocol";
import { createMatch, serializeState, stepMatch } from "../shared/simulation";
import type { ControlInput, GameState, MatchConfig, PlayerId } from "../shared/types";
import { EMPTY_INPUT } from "../shared/types";

const PORT = Number(process.env.PORT ?? 3001);
const ROOT = fileURLToPath(new URL("..", import.meta.url));
const DIST = join(ROOT, "dist");

interface Client {
  ws: WebSocket;
  name: string;
  room: string | null;
  playerId: PlayerId | null;
  seq: number;
}

interface Room {
  id: string;
  host: Client;
  guest: Client | null;
  minutes: number;
  started: boolean;
  state: GameState | null;
  inputs: ControlInput[];
  acks: number[];
  timer: NodeJS.Timeout | null;
}

const clients = new Set<Client>();
const rooms = new Map<string, Room>();
let queue: Client | null = null;

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".json": "application/json",
  ".map": "application/json",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".mp3": "audio/mpeg",
};

const server = createServer((req, res) => {
  const url = req.url === "/" ? "/index.html" : (req.url ?? "/index.html");
  if (url.startsWith("/ws")) {
    res.writeHead(426);
    res.end("Upgrade required");
    return;
  }
  if (!existsSync(DIST)) {
    res.writeHead(200, { "content-type": "text/plain; charset=utf-8" });
    res.end("BallBlazer server is running. Start the Vite client with npm run dev.");
    return;
  }
  const safe = normalize(url).replace(/^(\.\.[/\\])+/, "");
  let file = join(DIST, safe);
  if (!file.startsWith(DIST) || !existsSync(file) || statSync(file).isDirectory()) {
    file = join(DIST, "index.html");
  }
  const body = readFileSync(file);
  res.writeHead(200, { "content-type": MIME[extname(file)] ?? "application/octet-stream" });
  res.end(body);
});

const wss = new WebSocketServer({ server, path: "/ws" });

wss.on("connection", (ws) => {
  const client: Client = { ws, name: "Blazer", room: null, playerId: null, seq: 0 };
  clients.add(client);

  ws.on("message", (raw) => {
    let msg: ClientMessage;
    try {
      msg = JSON.parse(String(raw)) as ClientMessage;
    } catch {
      send(client, { type: "error", message: "Bad message" });
      return;
    }
    handle(client, msg);
  });

  ws.on("close", () => {
    clients.delete(client);
    if (queue === client) {
      queue = null;
    }
    leaveRoom(client);
  });
});

function handle(client: Client, msg: ClientMessage): void {
  switch (msg.type) {
    case "create":
      leaveRoom(client);
      client.name = sanitize(msg.name);
      createRoom(client, msg.minutes);
      break;
    case "join":
      leaveRoom(client);
      client.name = sanitize(msg.name);
      joinRoom(client, msg.room.trim().toUpperCase());
      break;
    case "quick":
      leaveRoom(client);
      client.name = sanitize(msg.name);
      quickMatch(client, msg.minutes);
      break;
    case "input":
      applyInput(client, msg.seq, msg.input);
      break;
    case "start":
      startRoom(client);
      break;
    case "rematch":
      rematch(client);
      break;
    case "leave":
      leaveRoom(client);
      break;
  }
}

function createRoom(client: Client, minutes: number): void {
  const id = makeCode();
  const room: Room = {
    id,
    host: client,
    guest: null,
    minutes: clampMinutes(minutes),
    started: false,
    state: null,
    inputs: [{ ...EMPTY_INPUT }, { ...EMPTY_INPUT }],
    acks: [0, 0],
    timer: null,
  };
  rooms.set(id, room);
  client.room = id;
  client.playerId = 0;
  send(client, { type: "welcome", playerId: 0, room: id, host: true });
  broadcastLobby(room);
}

function joinRoom(client: Client, code: string): void {
  const room = rooms.get(code);
  if (!room) {
    send(client, { type: "error", message: "Room not found" });
    return;
  }
  if (room.guest || room.started) {
    send(client, { type: "error", message: "Room is full" });
    return;
  }
  room.guest = client;
  client.room = room.id;
  client.playerId = 1;
  send(client, { type: "welcome", playerId: 1, room: room.id, host: false });
  broadcastLobby(room);
}

function quickMatch(client: Client, minutes: number): void {
  if (queue && queue !== client && queue.ws.readyState === queue.ws.OPEN) {
    const host = queue;
    queue = null;
    createRoom(host, minutes);
    joinRoom(client, host.room!);
    startRoom(host);
    return;
  }
  queue = client;
  send(client, { type: "queued" });
}

function startRoom(client: Client): void {
  const room = client.room ? rooms.get(client.room) : undefined;
  if (!room || room.host !== client) {
    send(client, { type: "error", message: "Only the host can start" });
    return;
  }
  if (!room.guest) {
    send(client, { type: "error", message: "Waiting for an opponent" });
    return;
  }
  beginMatch(room);
}

function rematch(client: Client): void {
  const room = client.room ? rooms.get(client.room) : undefined;
  if (!room || !room.guest) {
    return;
  }
  beginMatch(room);
}

function beginMatch(room: Room): void {
  stopLoop(room);
  resetDroids();
  const config: MatchConfig = {
    minutes: room.minutes,
    controllers: ["human", "human"],
    droidLevels: [5, 5],
  };
  room.started = true;
  room.state = createMatch(config);
  room.inputs = [{ ...EMPTY_INPUT }, { ...EMPTY_INPUT }];
  room.acks = [0, 0];
  const names = [room.host.name, room.guest?.name ?? "Orange"];
  send(room.host, { type: "start", config, playerId: 0, names });
  if (room.guest) {
    send(room.guest, { type: "start", config, playerId: 1, names });
  }
  room.timer = setInterval(() => tickRoom(room), TICK_DT * 1000);
}

function tickRoom(room: Room): void {
  if (!room.state) {
    return;
  }
  stepMatch(room.state, room.inputs);
  const snapshot = serializeState(room.state);
  send(room.host, { type: "state", state: snapshot, ack: room.acks[0] ?? 0 });
  if (room.guest) {
    send(room.guest, { type: "state", state: snapshot, ack: room.acks[1] ?? 0 });
  }
}

function applyInput(client: Client, seq: number, input: ControlInput): void {
  const room = client.room ? rooms.get(client.room) : undefined;
  if (!room || client.playerId === null || !room.started) {
    return;
  }
  room.inputs[client.playerId] = {
    forward: Boolean(input.forward),
    back: Boolean(input.back),
    left: Boolean(input.left),
    right: Boolean(input.right),
    fire: Boolean(input.fire),
  };
  room.acks[client.playerId] = seq;
  client.seq = seq;
}

function leaveRoom(client: Client): void {
  if (!client.room) {
    return;
  }
  const room = rooms.get(client.room);
  client.room = null;
  client.playerId = null;
  if (!room) {
    return;
  }
  if (room.host === client) {
    stopLoop(room);
    if (room.guest) {
      room.guest.room = null;
      room.guest.playerId = null;
      send(room.guest, { type: "opponentLeft" });
    }
    rooms.delete(room.id);
    return;
  }
  if (room.guest === client) {
    room.guest = null;
    stopLoop(room);
    room.started = false;
    room.state = null;
    send(room.host, { type: "opponentLeft" });
    broadcastLobby(room);
  }
}

function broadcastLobby(room: Room): void {
  const players = [room.host.name, room.guest?.name].filter(Boolean) as string[];
  send(room.host, {
    type: "lobby",
    room: room.id,
    players,
    minutes: room.minutes,
    host: true,
  });
  if (room.guest) {
    send(room.guest, {
      type: "lobby",
      room: room.id,
      players,
      minutes: room.minutes,
      host: false,
    });
  }
}

function stopLoop(room: Room): void {
  if (room.timer) {
    clearInterval(room.timer);
    room.timer = null;
  }
}

function send(client: Client, msg: ServerMessage): void {
  if (client.ws.readyState === client.ws.OPEN) {
    client.ws.send(JSON.stringify(msg));
  }
}

function makeCode(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = "";
  do {
    code = Array.from({ length: 4 }, () => alphabet[Math.floor(Math.random() * alphabet.length)]).join("");
  } while (rooms.has(code));
  return code;
}

function sanitize(name: string): string {
  const trimmed = name.trim().slice(0, 16);
  return trimmed || "Blazer";
}

function clampMinutes(minutes: number): number {
  return Math.max(1, Math.min(9, Math.round(minutes) || 3));
}

server.listen(PORT, () => {
  console.log(`BallBlazer server listening on http://localhost:${PORT}`);
});
