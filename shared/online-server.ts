import { resetDroids } from "./ai";
import { TICK_DT } from "./constants";
import type { ClientMessage, ServerMessage } from "./protocol";
import { createMatch, serializeState, stepMatch } from "./simulation";
import type { ControlInput, GameState, MatchConfig, PlayerId } from "./types";
import { EMPTY_INPUT } from "./types";

export interface OnlineSocket {
  send(data: string): void;
  readonly open: boolean;
}

interface Client {
  socket: OnlineSocket;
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
  timer: ReturnType<typeof setInterval> | null;
}

export class OnlineSession {
  constructor(
    private readonly server: OnlineServer,
    readonly client: Client,
  ) {}

  message(raw: string): void {
    this.server.handleRaw(this.client, raw);
  }

  close(): void {
    this.server.disconnect(this.client);
  }
}

export class OnlineServer {
  private readonly clients = new Set<Client>();
  private readonly rooms = new Map<string, Room>();
  private queue: Client | null = null;

  connect(socket: OnlineSocket): OnlineSession {
    const client: Client = { socket, name: "Blazer", room: null, playerId: null, seq: 0 };
    this.clients.add(client);
    return new OnlineSession(this, client);
  }

  handleRaw(client: Client, raw: string): void {
    let msg: ClientMessage;
    try {
      msg = JSON.parse(raw) as ClientMessage;
    } catch {
      this.send(client, { type: "error", message: "Bad message" });
      return;
    }
    this.handle(client, msg);
  }

  disconnect(client: Client): void {
    if (!this.clients.has(client)) {
      return;
    }
    this.clients.delete(client);
    if (this.queue === client) {
      this.queue = null;
    }
    this.leaveRoom(client);
  }

  private handle(client: Client, msg: ClientMessage): void {
    switch (msg.type) {
      case "create":
        this.leaveRoom(client);
        client.name = sanitize(msg.name);
        this.createRoom(client, msg.minutes);
        break;
      case "join":
        this.leaveRoom(client);
        client.name = sanitize(msg.name);
        this.joinRoom(client, msg.room.trim().toUpperCase());
        break;
      case "quick":
        this.leaveRoom(client);
        client.name = sanitize(msg.name);
        this.quickMatch(client, msg.minutes);
        break;
      case "input":
        this.applyInput(client, msg.seq, msg.input);
        break;
      case "start":
        this.startRoom(client);
        break;
      case "rematch":
        this.rematch(client);
        break;
      case "leave":
        this.leaveRoom(client);
        break;
    }
  }

  private createRoom(client: Client, minutes: number): void {
    const id = this.makeCode();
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
    this.rooms.set(id, room);
    client.room = id;
    client.playerId = 0;
    this.send(client, { type: "welcome", playerId: 0, room: id, host: true });
    this.broadcastLobby(room);
  }

  private joinRoom(client: Client, code: string): void {
    const room = this.rooms.get(code);
    if (!room) {
      this.send(client, { type: "error", message: "Room not found" });
      return;
    }
    if (room.guest || room.started) {
      this.send(client, { type: "error", message: "Room is full" });
      return;
    }
    room.guest = client;
    client.room = room.id;
    client.playerId = 1;
    this.send(client, { type: "welcome", playerId: 1, room: room.id, host: false });
    this.broadcastLobby(room);
  }

  private quickMatch(client: Client, minutes: number): void {
    if (this.queue && this.queue !== client && this.queue.socket.open) {
      const host = this.queue;
      this.queue = null;
      this.createRoom(host, minutes);
      this.joinRoom(client, host.room!);
      this.startRoom(host);
      return;
    }
    this.queue = client;
    this.send(client, { type: "queued" });
  }

  private startRoom(client: Client): void {
    const room = client.room ? this.rooms.get(client.room) : undefined;
    if (!room || room.host !== client) {
      this.send(client, { type: "error", message: "Only the host can start" });
      return;
    }
    if (!room.guest) {
      this.send(client, { type: "error", message: "Waiting for an opponent" });
      return;
    }
    this.beginMatch(room);
  }

  private rematch(client: Client): void {
    const room = client.room ? this.rooms.get(client.room) : undefined;
    if (!room || !room.guest) {
      return;
    }
    this.beginMatch(room);
  }

  private beginMatch(room: Room): void {
    this.stopLoop(room);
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
    this.send(room.host, { type: "start", config, playerId: 0, names });
    if (room.guest) {
      this.send(room.guest, { type: "start", config, playerId: 1, names });
    }
    room.timer = setInterval(() => this.tickRoom(room), TICK_DT * 1000);
  }

  private tickRoom(room: Room): void {
    if (!room.state) {
      return;
    }
    stepMatch(room.state, room.inputs);
    const snapshot = serializeState(room.state);
    this.send(room.host, { type: "state", state: snapshot, ack: room.acks[0] ?? 0 });
    if (room.guest) {
      this.send(room.guest, { type: "state", state: snapshot, ack: room.acks[1] ?? 0 });
    }
  }

  private applyInput(client: Client, seq: number, input: ControlInput): void {
    const room = client.room ? this.rooms.get(client.room) : undefined;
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

  private leaveRoom(client: Client): void {
    if (!client.room) {
      return;
    }
    const room = this.rooms.get(client.room);
    client.room = null;
    client.playerId = null;
    if (!room) {
      return;
    }
    if (room.host === client) {
      this.stopLoop(room);
      if (room.guest) {
        room.guest.room = null;
        room.guest.playerId = null;
        this.send(room.guest, { type: "opponentLeft" });
      }
      this.rooms.delete(room.id);
      return;
    }
    if (room.guest === client) {
      room.guest = null;
      this.stopLoop(room);
      room.started = false;
      room.state = null;
      this.send(room.host, { type: "opponentLeft" });
      this.broadcastLobby(room);
    }
  }

  private broadcastLobby(room: Room): void {
    const players = [room.host.name, room.guest?.name].filter(Boolean) as string[];
    this.send(room.host, {
      type: "lobby",
      room: room.id,
      players,
      minutes: room.minutes,
      host: true,
    });
    if (room.guest) {
      this.send(room.guest, {
        type: "lobby",
        room: room.id,
        players,
        minutes: room.minutes,
        host: false,
      });
    }
  }

  private stopLoop(room: Room): void {
    if (room.timer) {
      clearInterval(room.timer);
      room.timer = null;
    }
  }

  private send(client: Client, msg: ServerMessage): void {
    if (client.socket.open) {
      client.socket.send(JSON.stringify(msg));
    }
  }

  private makeCode(): string {
    const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    let code = "";
    do {
      code = Array.from({ length: 4 }, () => alphabet[Math.floor(Math.random() * alphabet.length)]).join("");
    } while (this.rooms.has(code));
    return code;
  }
}

function sanitize(name: string): string {
  const trimmed = name.trim().slice(0, 16);
  return trimmed || "Blazer";
}

function clampMinutes(minutes: number): number {
  return Math.max(1, Math.min(9, Math.round(minutes) || 3));
}
