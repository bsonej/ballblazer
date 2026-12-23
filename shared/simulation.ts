import {
  BALL_FRICTION,
  BALL_RADIUS,
  BALL_WALL_BOUNCE,
  CAPTURE_COOLDOWN,
  CRAFT_ACCEL,
  CRAFT_FRICTION,
  CRAFT_RADIUS,
  CRAFT_SPEED,
  CRAFT_SPEED_WITH_BALL,
  FACEOFF_SPEED,
  FACEOFF_TIME,
  GOAL_CELEBRATION_TIME,
  GOAL_MIN_WIDTH,
  GOAL_SHRINK_GOALS,
  GOAL_SPEED,
  GOAL_START_WIDTH,
  HALF_LENGTH,
  HALF_WIDTH,
  HOLD_DISTANCE,
  HORIZON_DISTANCE,
  MAX_COMBINED_SCORE,
  PULLFIELD,
  PUSHFIELD,
  SCORE_CLOSE,
  SHOT_SPEED,
  TICK_DT,
} from "./constants";
import type {
  ControlInput,
  Craft,
  Facing,
  GameEvent,
  GameState,
  Goal,
  MatchConfig,
  PlayerId,
} from "./types";
import { EMPTY_INPUT } from "./types";

const FACING_X: Record<Facing, number> = { 0: 1, 1: 0, 2: -1, 3: 0 };
const FACING_Z: Record<Facing, number> = { 0: 0, 1: 1, 2: 0, 3: -1 };

export function facingVector(facing: Facing): { x: number; z: number } {
  return { x: FACING_X[facing], z: FACING_Z[facing] };
}

export function rightVector(facing: Facing): { x: number; z: number } {
  return { x: -FACING_Z[facing], z: FACING_X[facing] };
}

export function goalWidthFor(goalsScored: number): number {
  const t = Math.min(1, goalsScored / GOAL_SHRINK_GOALS);
  return GOAL_START_WIDTH + (GOAL_MIN_WIDTH - GOAL_START_WIDTH) * t;
}

export function createMatch(config: MatchConfig): GameState {
  const duration = Math.max(1, Math.min(9, config.minutes)) * 60;
  const state: GameState = {
    tick: 0,
    timeLeft: duration,
    duration,
    phase: "faceoff",
    phaseTimer: FACEOFF_TIME,
    scores: [0, 0],
    goalsScored: 0,
    overtime: false,
    winner: null,
    crafts: [makeCraft(-HALF_LENGTH + 18, 0), makeCraft(HALF_LENGTH - 18, 0)],
    ball: { x: 0, z: 0, vx: 0, vz: 0, heldBy: null },
    goals: [makeGoal(1), makeGoal(-1)],
    faceoffSide: 1,
    lastTouch: null,
    lastShotBy: null,
    events: [],
  };
  resetFaceoff(state, false);
  return state;
}

function makeCraft(x: number, z: number): Craft {
  return {
    x,
    z,
    vx: 0,
    vz: 0,
    facing: x < 0 ? 0 : 2,
    hasBall: false,
    captureCooldown: 0,
  };
}

function makeGoal(dir: number): Goal {
  return { z: 0, dir, width: GOAL_START_WIDTH };
}

export function cloneState(state: GameState): GameState {
  return structuredClone(state);
}

export function stepMatch(
  state: GameState,
  inputs: [ControlInput, ControlInput],
  dt = TICK_DT,
): GameState {
  state.events = [];
  state.tick += 1;

  if (state.phase === "over") {
    return state;
  }

  moveGoals(state, dt);

  if (state.phase === "faceoff") {
    state.phaseTimer -= dt;
    parkBallForFaceoff(state);
    for (const id of [0, 1] as PlayerId[]) {
      integrateCraft(state, id, inputs[id] ?? EMPTY_INPUT, dt);
    }
    resolveCraftCollision(state);
    updateFacing(state);
    if (state.phaseTimer <= 0) {
      launchFaceoff(state);
      state.phase = "play";
      pushEvent(state, { type: "faceoff" });
    }
    return state;
  }

  if (state.phase === "goal") {
    state.phaseTimer -= dt;
    if (state.phaseTimer <= 0) {
      if (state.winner !== null) {
        state.phase = "over";
        pushEvent(state, { type: "win", player: state.winner === "draw" ? undefined : state.winner });
      } else {
        resetFaceoff(state, true);
      }
    }
    return state;
  }

  if (!state.overtime) {
    state.timeLeft = Math.max(0, state.timeLeft - dt);
  }

  for (const id of [0, 1] as PlayerId[]) {
    integrateCraft(state, id, inputs[id] ?? EMPTY_INPUT, dt);
  }

  resolveCraftCollision(state);
  handleFields(state, inputs, dt);
  integrateBall(state, dt);
  checkGoals(state);
  updateFacing(state);

  if (!state.overtime && state.timeLeft <= 0 && state.phase === "play") {
    if (state.scores[0] === state.scores[1]) {
      state.overtime = true;
    } else {
      endMatch(state, state.scores[0] > state.scores[1] ? 0 : 1);
    }
  }

  return state;
}

function parkCraftsForFaceoff(state: GameState): void {
  state.crafts[0].x = -HALF_LENGTH + 18;
  state.crafts[0].z = 0;
  state.crafts[0].vx = 0;
  state.crafts[0].vz = 0;
  state.crafts[1].x = HALF_LENGTH - 18;
  state.crafts[1].z = 0;
  state.crafts[1].vx = 0;
  state.crafts[1].vz = 0;
  state.crafts[0].hasBall = false;
  state.crafts[1].hasBall = false;
  parkBallForFaceoff(state);
}

function parkBallForFaceoff(state: GameState): void {
  state.ball.heldBy = null;
  state.ball.x = 0;
  state.ball.z = state.faceoffSide * (HALF_WIDTH - 8);
  state.ball.vx = 0;
  state.ball.vz = 0;
}

function launchFaceoff(state: GameState): void {
  state.ball.x = 0;
  state.ball.z = state.faceoffSide * (HALF_WIDTH - 8);
  state.ball.vx = 0;
  state.ball.vz = -state.faceoffSide * FACEOFF_SPEED;
  state.ball.heldBy = null;
}

function resetFaceoff(state: GameState, flip: boolean): void {
  if (flip) {
    state.faceoffSide = state.faceoffSide === 1 ? -1 : 1;
  }
  state.phase = "faceoff";
  state.phaseTimer = FACEOFF_TIME;
  state.lastShotBy = null;
  state.crafts[0] = makeCraft(-HALF_LENGTH + 18, 0);
  state.crafts[1] = makeCraft(HALF_LENGTH - 18, 0);
  parkCraftsForFaceoff(state);
}

function moveGoals(state: GameState, dt: number): void {
  const width = goalWidthFor(state.goalsScored);
  for (const goal of state.goals) {
    goal.width = width;
    const limit = HALF_WIDTH - width / 2 - 1.5;
    goal.z += goal.dir * GOAL_SPEED * dt;
    if (goal.z > limit) {
      goal.z = limit;
      goal.dir = -1;
    } else if (goal.z < -limit) {
      goal.z = -limit;
      goal.dir = 1;
    }
  }
}

function integrateCraft(
  state: GameState,
  id: PlayerId,
  input: ControlInput,
  dt: number,
): void {
  const craft = state.crafts[id];
  craft.captureCooldown = Math.max(0, craft.captureCooldown - dt);

  const facing = facingVector(craft.facing);
  const right = rightVector(craft.facing);
  let ax = 0;
  let az = 0;
  if (input.forward) {
    ax += facing.x;
    az += facing.z;
  }
  if (input.back) {
    ax -= facing.x;
    az -= facing.z;
  }
  if (input.right) {
    ax += right.x;
    az += right.z;
  }
  if (input.left) {
    ax -= right.x;
    az -= right.z;
  }

  const mag = Math.hypot(ax, az);
  if (mag > 0) {
    ax /= mag;
    az /= mag;
    craft.vx += ax * CRAFT_ACCEL * dt;
    craft.vz += az * CRAFT_ACCEL * dt;
  } else {
    const damp = Math.max(0, 1 - CRAFT_FRICTION * dt);
    craft.vx *= damp;
    craft.vz *= damp;
  }

  const maxSpeed = craft.hasBall ? CRAFT_SPEED_WITH_BALL : CRAFT_SPEED;
  const speed = Math.hypot(craft.vx, craft.vz);
  if (speed > maxSpeed) {
    craft.vx = (craft.vx / speed) * maxSpeed;
    craft.vz = (craft.vz / speed) * maxSpeed;
  }

  craft.x += craft.vx * dt;
  craft.z += craft.vz * dt;
  clampCraft(craft);
}

function clampCraft(craft: Craft): void {
  const minX = -HALF_LENGTH + CRAFT_RADIUS;
  const maxX = HALF_LENGTH - CRAFT_RADIUS;
  const minZ = -HALF_WIDTH + CRAFT_RADIUS;
  const maxZ = HALF_WIDTH - CRAFT_RADIUS;
  if (craft.x < minX) {
    craft.x = minX;
    craft.vx = Math.abs(craft.vx) * 0.2;
  } else if (craft.x > maxX) {
    craft.x = maxX;
    craft.vx = -Math.abs(craft.vx) * 0.2;
  }
  if (craft.z < minZ) {
    craft.z = minZ;
    craft.vz = Math.abs(craft.vz) * 0.2;
  } else if (craft.z > maxZ) {
    craft.z = maxZ;
    craft.vz = -Math.abs(craft.vz) * 0.2;
  }
}

function resolveCraftCollision(state: GameState): void {
  const a = state.crafts[0];
  const b = state.crafts[1];
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const dist = Math.hypot(dx, dz);
  const minDist = CRAFT_RADIUS * 2 + 0.4;
  if (dist === 0 || dist >= minDist) {
    return;
  }
  const nx = dx / dist;
  const nz = dz / dist;
  const overlap = minDist - dist;
  a.x -= nx * overlap * 0.5;
  a.z -= nz * overlap * 0.5;
  b.x += nx * overlap * 0.5;
  b.z += nz * overlap * 0.5;
  const rvx = b.vx - a.vx;
  const rvz = b.vz - a.vz;
  const closing = rvx * nx + rvz * nz;
  if (closing < 0) {
    const impulse = -closing * 0.85;
    a.vx -= impulse * nx;
    a.vz -= impulse * nz;
    b.vx += impulse * nx;
    b.vz += impulse * nz;
    pushEvent(state, { type: "bounce" });
  }
  clampCraft(a);
  clampCraft(b);
}

function handleFields(
  state: GameState,
  inputs: [ControlInput, ControlInput],
  _dt: number,
): void {
  const ball = state.ball;

  if (ball.heldBy !== null) {
    const holder = ball.heldBy;
    const craft = state.crafts[holder];
    attachBall(state, holder);
    if (inputs[holder].fire) {
      shootBall(state, holder);
      return;
    }
    const thief = (1 - holder) as PlayerId;
    if (inputs[thief].fire && dist(state.crafts[thief], ball) <= PUSHFIELD) {
      stealBall(state, thief);
    }
    return;
  }

  for (const id of [0, 1] as PlayerId[]) {
    const craft = state.crafts[id];
    const d = dist(craft, ball);
    if (inputs[id].fire && d <= PUSHFIELD && craft.captureCooldown <= 0) {
      dribbleBall(state, id);
    }
  }

  if (ball.heldBy !== null) {
    return;
  }

  let best: PlayerId | null = null;
  let bestDist = PULLFIELD;
  for (const id of [0, 1] as PlayerId[]) {
    const craft = state.crafts[id];
    if (craft.captureCooldown > 0 || inputs[id].fire) {
      continue;
    }
    const d = dist(craft, ball);
    if (d < bestDist) {
      best = id;
      bestDist = d;
    }
  }
  if (best !== null) {
    captureBall(state, best);
  }
}

function attachBall(state: GameState, holder: PlayerId): void {
  const craft = state.crafts[holder];
  const facing = facingVector(craft.facing);
  state.ball.x = craft.x + facing.x * HOLD_DISTANCE;
  state.ball.z = craft.z + facing.z * HOLD_DISTANCE;
  state.ball.vx = craft.vx;
  state.ball.vz = craft.vz;
  state.ball.heldBy = holder;
  craft.hasBall = true;
}

function captureBall(state: GameState, id: PlayerId): void {
  state.ball.heldBy = id;
  state.crafts[id].hasBall = true;
  state.crafts[1 - id].hasBall = false;
  state.lastTouch = id;
  attachBall(state, id);
  pushEvent(state, { type: "capture", player: id });
}

function shootBall(state: GameState, id: PlayerId): void {
  const craft = state.crafts[id];
  const facing = facingVector(craft.facing);
  const right = rightVector(craft.facing);
  const lateral = ((state.ball.z - craft.z) * right.z + (state.ball.x - craft.x) * right.x) / HOLD_DISTANCE;
  const dirX = facing.x + right.x * lateral * 0.35;
  const dirZ = facing.z + right.z * lateral * 0.35;
  const mag = Math.hypot(dirX, dirZ) || 1;
  state.ball.heldBy = null;
  craft.hasBall = false;
  craft.captureCooldown = CAPTURE_COOLDOWN;
  state.ball.vx = (dirX / mag) * SHOT_SPEED + craft.vx * 0.25;
  state.ball.vz = (dirZ / mag) * SHOT_SPEED + craft.vz * 0.25;
  craft.vx -= facing.x * 18;
  craft.vz -= facing.z * 18;
  state.lastTouch = id;
  state.lastShotBy = id;
  pushEvent(state, { type: "shot", player: id });
}

function stealBall(state: GameState, thief: PlayerId): void {
  const holder = state.ball.heldBy;
  if (holder === null) {
    return;
  }
  const craft = state.crafts[thief];
  const ball = state.ball;
  let dx = ball.x - craft.x;
  let dz = ball.z - craft.z;
  const mag = Math.hypot(dx, dz) || 1;
  dx /= mag;
  dz /= mag;
  state.crafts[holder].hasBall = false;
  state.crafts[holder].captureCooldown = CAPTURE_COOLDOWN;
  craft.captureCooldown = CAPTURE_COOLDOWN * 0.5;
  ball.heldBy = null;
  ball.vx = dx * (SHOT_SPEED * 0.72) + craft.vx * 0.2;
  ball.vz = dz * (SHOT_SPEED * 0.72) + craft.vz * 0.2;
  state.lastTouch = thief;
  state.lastShotBy = thief;
  pushEvent(state, { type: "steal", player: thief });
}

function dribbleBall(state: GameState, id: PlayerId): void {
  const craft = state.crafts[id];
  const ball = state.ball;
  let dx = ball.x - craft.x;
  let dz = ball.z - craft.z;
  const mag = Math.hypot(dx, dz) || 1;
  dx /= mag;
  dz /= mag;
  ball.vx += dx * 38;
  ball.vz += dz * 38;
  const speed = Math.hypot(ball.vx, ball.vz);
  if (speed > SHOT_SPEED) {
    ball.vx = (ball.vx / speed) * SHOT_SPEED;
    ball.vz = (ball.vz / speed) * SHOT_SPEED;
  }
  state.lastTouch = id;
}

function integrateBall(state: GameState, dt: number): void {
  const ball = state.ball;
  if (ball.heldBy !== null) {
    return;
  }

  ball.vx *= Math.max(0, 1 - BALL_FRICTION * dt);
  ball.vz *= Math.max(0, 1 - BALL_FRICTION * dt);
  ball.x += ball.vx * dt;
  ball.z += ball.vz * dt;

  const minZ = -HALF_WIDTH + BALL_RADIUS;
  const maxZ = HALF_WIDTH - BALL_RADIUS;
  if (ball.z < minZ) {
    ball.z = minZ;
    ball.vz = Math.abs(ball.vz) * BALL_WALL_BOUNCE;
    pushEvent(state, { type: "wall" });
  } else if (ball.z > maxZ) {
    ball.z = maxZ;
    ball.vz = -Math.abs(ball.vz) * BALL_WALL_BOUNCE;
    pushEvent(state, { type: "wall" });
  }

  for (const id of [0, 1] as PlayerId[]) {
    bounceBallOffCraft(state, id);
  }

  const minX = -HALF_LENGTH + BALL_RADIUS;
  const maxX = HALF_LENGTH - BALL_RADIUS;
  if (ball.x < minX && !ballInGoal(state, 0)) {
    ball.x = minX;
    ball.vx = Math.abs(ball.vx) * BALL_WALL_BOUNCE;
    pushEvent(state, { type: "wall" });
  } else if (ball.x > maxX && !ballInGoal(state, 1)) {
    ball.x = maxX;
    ball.vx = -Math.abs(ball.vx) * BALL_WALL_BOUNCE;
    pushEvent(state, { type: "wall" });
  }
}

function bounceBallOffCraft(state: GameState, id: PlayerId): void {
  const craft = state.crafts[id];
  const ball = state.ball;
  const dx = ball.x - craft.x;
  const dz = ball.z - craft.z;
  const d = Math.hypot(dx, dz);
  const minDist = CRAFT_RADIUS + BALL_RADIUS + 0.15;
  if (d === 0 || d >= minDist) {
    return;
  }
  if (craft.captureCooldown <= 0 && d < PULLFIELD) {
    return;
  }
  const nx = dx / d;
  const nz = dz / d;
  ball.x = craft.x + nx * minDist;
  ball.z = craft.z + nz * minDist;
  const rel = (ball.vx - craft.vx) * nx + (ball.vz - craft.vz) * nz;
  if (rel < 0) {
    ball.vx -= 1.7 * rel * nx;
    ball.vz -= 1.7 * rel * nz;
    pushEvent(state, { type: "bounce" });
  }
}

function ballInGoal(state: GameState, goalIndex: 0 | 1): boolean {
  const goal = state.goals[goalIndex];
  return Math.abs(state.ball.z - goal.z) <= goal.width / 2;
}

function checkGoals(state: GameState): void {
  const ball = state.ball;
  if (ball.heldBy !== null) {
    const holder = ball.heldBy;
    if (holder === 0 && ball.x >= HALF_LENGTH - 0.2 && ballInGoal(state, 1)) {
      scoreGoal(state, 0);
    } else if (holder === 1 && ball.x <= -HALF_LENGTH + 0.2 && ballInGoal(state, 0)) {
      scoreGoal(state, 1);
    }
    return;
  }

  if (ball.x >= HALF_LENGTH && ballInGoal(state, 1)) {
    scoreGoal(state, 0);
  } else if (ball.x <= -HALF_LENGTH && ballInGoal(state, 0)) {
    scoreGoal(state, 1);
  }
}

function scoreGoal(state: GameState, scorer: PlayerId): void {
  const craft = state.crafts[scorer];
  const goalX = scorer === 0 ? HALF_LENGTH : -HALF_LENGTH;
  const distance = Math.abs(craft.x - goalX);
  let points = 1;
  if (distance >= HORIZON_DISTANCE) {
    points = 3;
  } else if (distance >= SCORE_CLOSE) {
    points = 2;
  }

  applyScore(state, scorer, points);
  state.goalsScored += 1;
  state.phase = "goal";
  state.phaseTimer = GOAL_CELEBRATION_TIME;
  state.ball.vx = 0;
  state.ball.vz = 0;
  state.ball.heldBy = null;
  state.crafts[0].hasBall = false;
  state.crafts[1].hasBall = false;
  pushEvent(state, { type: "goal", player: scorer, points });

  if (state.overtime) {
    endMatch(state, scorer);
    return;
  }
  if (state.scores[scorer] >= MAX_COMBINED_SCORE) {
    endMatch(state, scorer);
  }
}

function applyScore(state: GameState, scorer: PlayerId, points: number): void {
  state.scores[scorer] += points;
  const total = state.scores[0] + state.scores[1];
  if (total > MAX_COMBINED_SCORE) {
    const overflow = total - MAX_COMBINED_SCORE;
    const other = (1 - scorer) as PlayerId;
    state.scores[other] = Math.max(0, state.scores[other] - overflow);
    state.scores[scorer] = Math.min(MAX_COMBINED_SCORE, state.scores[scorer]);
  }
}

function endMatch(state: GameState, winner: PlayerId): void {
  state.winner = winner;
  state.phase = "goal";
  state.phaseTimer = GOAL_CELEBRATION_TIME;
}

function updateFacing(state: GameState): void {
  for (const id of [0, 1] as PlayerId[]) {
    const craft = state.crafts[id];
    const next = desiredFacing(state, id);
    if (next !== craft.facing) {
      craft.facing = next;
      if (state.phase === "play") {
        pushEvent(state, { type: "snap", player: id });
      }
    }
  }
  if (state.ball.heldBy !== null) {
    attachBall(state, state.ball.heldBy);
  }
}

function desiredFacing(state: GameState, id: PlayerId): Facing {
  const craft = state.crafts[id];
  if (craft.hasBall) {
    return id === 0 ? 0 : 2;
  }
  return facingToward(craft.x, craft.z, state.ball.x, state.ball.z, craft.facing);
}

export function facingToward(
  x: number,
  z: number,
  tx: number,
  tz: number,
  current: Facing,
): Facing {
  const dx = tx - x;
  const dz = tz - z;
  const ax = Math.abs(dx);
  const az = Math.abs(dz);
  const preferX = current === 0 || current === 2;
  if (preferX) {
    if (az > ax * 1.18) {
      return dz >= 0 ? 1 : 3;
    }
    return dx >= 0 ? 0 : 2;
  }
  if (ax > az * 1.18) {
    return dx >= 0 ? 0 : 2;
  }
  return dz >= 0 ? 1 : 3;
}

export function buzzStrength(state: GameState, id: PlayerId): number {
  const craft = state.crafts[id];
  const holder = state.ball.heldBy;
  if (holder === null || holder === id) {
    if (state.ball.heldBy === null) {
      const d = dist(craft, state.ball);
      if (d < PUSHFIELD) {
        return 1 - d / PUSHFIELD;
      }
    }
    return 0;
  }
  const d = dist(craft, state.ball);
  if (d >= PUSHFIELD) {
    return 0;
  }
  return 1 - d / PUSHFIELD;
}

function dist(a: { x: number; z: number }, b: { x: number; z: number }): number {
  return Math.hypot(a.x - b.x, a.z - b.z);
}

function pushEvent(state: GameState, event: GameEvent): void {
  state.events.push(event);
}

export function serializeState(state: GameState): GameState {
  return {
    ...state,
    crafts: [{ ...state.crafts[0] }, { ...state.crafts[1] }],
    ball: { ...state.ball },
    goals: [{ ...state.goals[0] }, { ...state.goals[1] }],
    scores: [state.scores[0], state.scores[1]],
    events: [...state.events],
  };
}
