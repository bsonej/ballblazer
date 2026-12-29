export type PlayerId = 0 | 1 | 2 | 3;
export type PlayerCount = 2 | 4;
export type Facing = 0 | 1 | 2 | 3;
export type Phase = "faceoff" | "play" | "goal" | "over";
export type ControllerKind = "human" | "droid";
export type GoalAxis = "x" | "z";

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
  stunTimer: number;
  stormStruck: boolean;
  lightningTimer: number;
}

export interface Ball {
  x: number;
  z: number;
  vx: number;
  vz: number;
  heldBy: PlayerId | null;
}

export interface Goal {
  x: number;
  z: number;
  dir: number;
  width: number;
  axis: GoalAxis;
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
  | "overtime"
  | "win"
  | "storm"
  | "lightning";

export interface GameEvent {
  type: GameEventType;
  player?: PlayerId;
  points?: number;
}

export interface StormState {
  willSpawn: boolean;
  spawned: boolean;
  active: boolean;
  spawnAt: number;
  playTime: number;
  x: number;
  z: number;
  vx: number;
  vz: number;
  radius: number;
}

export interface GameState {
  tick: number;
  timeLeft: number;
  duration: number;
  phase: Phase;
  phaseTimer: number;
  playerCount: PlayerCount;
  scores: number[];
  goalsScored: number;
  overtime: boolean;
  overtimeIntro: number;
  winner: PlayerId | "draw" | null;
  crafts: Craft[];
  ball: Ball;
  goals: Goal[];
  faceoffSide: 1 | -1;
  lastTouch: PlayerId | null;
  lastShotBy: PlayerId | null;
  events: GameEvent[];
  storm: StormState;
}

export interface MatchConfig {
  minutes: number;
  controllers: ControllerKind[];
  droidLevels: number[];
}

export const EMPTY_INPUT: ControlInput = {
  forward: false,
  back: false,
  left: false,
  right: false,
  fire: false,
};

export function playerIds(count: number): PlayerId[] {
  return Array.from({ length: count }, (_, i) => i as PlayerId);
}

export function opponentId(id: PlayerId): PlayerId {
  return (id ^ 1) as PlayerId;
}
