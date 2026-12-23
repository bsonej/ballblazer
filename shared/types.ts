export type PlayerId = 0 | 1;
export type Facing = 0 | 1 | 2 | 3;
export type Phase = "faceoff" | "play" | "goal" | "over";
export type ControllerKind = "human" | "droid";

export interface ControlInput {
  forward: boolean;
  back: boolean;
  left: boolean;
  right: boolean;
  fire: boolean;
}

export interface Craft {
  x: number;
  z: number;
  vx: number;
  vz: number;
  facing: Facing;
  hasBall: boolean;
  captureCooldown: number;
}

export interface Ball {
  x: number;
  z: number;
  vx: number;
  vz: number;
  heldBy: PlayerId | null;
}

export interface Goal {
  z: number;
  dir: number;
  width: number;
}

export type GameEventType =
  | "snap"
  | "capture"
  | "shot"
  | "steal"
  | "bounce"
  | "wall"
  | "goal"
  | "faceoff"
  | "win";

export interface GameEvent {
  type: GameEventType;
  player?: PlayerId;
  points?: number;
}

export interface GameState {
  tick: number;
  timeLeft: number;
  duration: number;
  phase: Phase;
  phaseTimer: number;
  scores: [number, number];
  goalsScored: number;
  overtime: boolean;
  winner: PlayerId | "draw" | null;
  crafts: [Craft, Craft];
  ball: Ball;
  goals: [Goal, Goal];
  faceoffSide: 1 | -1;
  lastTouch: PlayerId | null;
  lastShotBy: PlayerId | null;
  events: GameEvent[];
}

export interface MatchConfig {
  minutes: number;
  controllers: [ControllerKind, ControllerKind];
  droidLevels: [number, number];
}

export const EMPTY_INPUT: ControlInput = {
  forward: false,
  back: false,
  left: false,
  right: false,
  fire: false,
};
