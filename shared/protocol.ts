import type { ControlInput, GameState, MatchConfig, PlayerId } from "./types";

export type ClientMessage =
  | { type: "create"; name: string; minutes: number }
  | { type: "join"; name: string; room: string }
  | { type: "quick"; name: string; minutes: number }
  | { type: "input"; seq: number; input: ControlInput }
  | { type: "start" }
  | { type: "rematch" }
  | { type: "leave" };

export type ServerMessage =
  | { type: "welcome"; playerId: PlayerId; room: string; host: boolean }
  | { type: "lobby"; room: string; players: string[]; minutes: number; host: boolean }
  | { type: "queued" }
  | { type: "start"; config: MatchConfig; playerId: PlayerId; names: string[] }
  | { type: "state"; state: GameState; ack: number }
  | { type: "error"; message: string }
  | { type: "opponentLeft" };
