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
  SCORE_CLOSE,
  OVERTIME_INTRO_TIME,
  OVERTIME_SECONDS,
  PULLFIELD,
  PUSHFIELD,
  SHOT_SPEED,
  TICK_DT,
} from "./constants";
import { makeStorm, stepStorm } from "./storm";
import type {
  ControlInput,
  Craft,
  Facing,
  GameEvent,
  GameState,
  Goal,
  MatchConfig,
  PlayerCount,
  PlayerId,
} from "./types";
import { EMPTY_INPUT, opponentId, playerIds } from "./types";

export { craftInStormShadow, disableStorm, forceStorm, setStormChance, stormShadowArea, gridArea } from "./storm";

const FACING_X: Record<Facing, number> = { 0: 1, 1: 0, 2: -1, 3: 0 };
const FACING_Z: Record<Facing, number> = { 0: 0, 1: 1, 2: 0, 3: -1 };

const HOME_SPAWN: Record<PlayerId, { x: number; z: number; facing: Facing }> = {
  0: { x: -HALF_LENGTH + 18, z: 0, facing: 0 },
  1: { x: HALF_LENGTH - 18, z: 0, facing: 2 },
  2: { x: 0, z: -HALF_WIDTH + 18, facing: 1 },
  3: { x: 0, z: HALF_WIDTH - 18, facing: 3 },
};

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

export function homeGoalIndex(id: PlayerId): PlayerId {
  return id;
}

export function attackGoalIndex(id: PlayerId): PlayerId {
  return opponentId(id);
}

export function attackFacing(id: PlayerId): Facing {
  if (id === 0) return 0;
  if (id === 1) return 2;
  if (id === 2) return 1;
  return 3;
}

export function createMatch(config: MatchConfig): GameState {
  const duration = Math.max(1, Math.min(9, config.minutes)) * 60;
  const playerCount: PlayerCount = config.controllers.length >= 4 ? 4 : 2;
  const ids = playerIds(playerCount);
  const state: GameState = {
    tick: 0,
    timeLeft: duration,
    duration,
    phase: "faceoff",
    phaseTimer: FACEOFF_TIME,
    playerCount,
    scores: ids.map(() => 0),
    goalsScored: 0,
    overtime: false,
    overtimeIntro: 0,
    winner: null,
    crafts: ids.map((id) => makeCraft(id)),
    ball: { x: 0, z: 0, vx: 0, vz: 0, heldBy: null },
    goals: ids.map((id) => makeGoal(id)),
    faceoffSide: 1,
    lastTouch: null,
    lastShotBy: null,
    events: [],
    storm: makeStorm(duration),
  };
  resetFaceoff(state, false);
  return state;
}

function makeCraft(id: PlayerId): Craft {
  const spawn = HOME_SPAWN[id];
  return {
    x: spawn.x,
    z: spawn.z,
    vx: 0,
    vz: 0,
    facing: spawn.facing,
    hasBall: false,
    captureCooldown: 0,
    stunTimer: 0,
    stormStruck: false,
    lightningTimer: 0,
  };
}

function makeGoal(id: PlayerId): Goal {
  if (id === 0) {
    return { x: -HALF_LENGTH, z: 0, dir: 1, width: GOAL_START_WIDTH, axis: "x" };
  }
  if (id === 1) {
    return { x: HALF_LENGTH, z: 0, dir: -1, width: GOAL_START_WIDTH, axis: "x" };
  }
  if (id === 2) {
    return { x: 0, z: -HALF_WIDTH, dir: 1, width: GOAL_START_WIDTH, axis: "z" };
  }
  return { x: 0, z: HALF_WIDTH, dir: -1, width: GOAL_START_WIDTH, axis: "z" };
}

export function cloneState(state: GameState): GameState {
  return structuredClone(state);
}

export function stepMatch(
  state: GameState,
  inputs: ControlInput[],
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
    for (const id of playerIds(state.playerCount)) {
      integrateCraft(state, id, inputs[id] ?? EMPTY_INPUT, dt);
    }
    resolveCraftCollisions(state);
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

  if (state.overtimeIntro > 0) {
    state.overtimeIntro = Math.max(0, state.overtimeIntro - dt);
  } else {
    state.timeLeft = Math.max(0, state.timeLeft - dt);
  }

  for (const id of playerIds(state.playerCount)) {
    integrateCraft(state, id, inputs[id] ?? EMPTY_INPUT, dt);
  }

  resolveCraftCollisions(state);
  handleFields(state, inputs, dt);
  integrateBall(state, dt);
  checkGoals(state);
  updateFacing(state);
  stepStorm(state, dt);

  if (state.timeLeft <= 0 && state.phase === "play") {
    if (state.overtime) {
      endDraw(state);
    } else {
      settleRegulation(state);
    }
  }

  return state;
}

function parkCraftsForFaceoff(state: GameState): void {
  for (const id of playerIds(state.playerCount)) {
    state.crafts[id] = makeCraft(id);
  }
  parkBallForFaceoff(state);
}

function parkBallForFaceoff(state: GameState): void {
  state.ball.heldBy = null;
  if (state.playerCount === 2) {
    state.ball.x = 0;
    state.ball.z = state.faceoffSide * (HALF_WIDTH - 8);
  } else {
    state.ball.x = 0;
    state.ball.z = 0;
  }
  state.ball.vx = 0;
  state.ball.vz = 0;
}

function launchFaceoff(state: GameState): void {
  parkBallForFaceoff(state);
  if (state.playerCount === 2) {
    state.ball.vz = -state.faceoffSide * FACEOFF_SPEED;
  } else {
    state.ball.vx = state.faceoffSide * FACEOFF_SPEED;
  }
  state.ball.heldBy = null;
}

function resetFaceoff(state: GameState, flip: boolean): void {
  if (flip) {
    state.faceoffSide = state.faceoffSide === 1 ? -1 : 1;
  }
  state.phase = "faceoff";
  state.phaseTimer = FACEOFF_TIME;
  state.lastShotBy = null;
  parkCraftsForFaceoff(state);
}

function moveGoals(state: GameState, dt: number): void {
  const width = goalWidthFor(state.goalsScored);
  for (const goal of state.goals) {
    goal.width = width;
    if (goal.axis === "x") {
      const limit = HALF_WIDTH - width / 2 - 1.5;
      goal.z += goal.dir * GOAL_SPEED * dt;
      if (goal.z > limit) {
        goal.z = limit;
        goal.dir = -1;
      } else if (goal.z < -limit) {
        goal.z = -limit;
        goal.dir = 1;
      }
    } else {
      const limit = HALF_LENGTH - width / 2 - 1.5;
      goal.x += goal.dir * GOAL_SPEED * dt;
      if (goal.x > limit) {
        goal.x = limit;
        goal.dir = -1;
      } else if (goal.x < -limit) {
        goal.x = -limit;
        goal.dir = 1;
      }
    }
  }
}

function integrateCraft(
  state: GameState,
  id: PlayerId,
  input: ControlInput,
  dt: number,
): void {
  const craft = state.crafts[id]!;
  craft.captureCooldown = Math.max(0, craft.captureCooldown - dt);

  if (craft.stunTimer > 0) {
    craft.vx = 0;
    craft.vz = 0;
    return;
  }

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

function resolveCraftCollisions(state: GameState): void {
  const ids = playerIds(state.playerCount);
  for (let i = 0; i < ids.length; i += 1) {
    for (let j = i + 1; j < ids.length; j += 1) {
      resolveCraftPair(state, ids[i]!, ids[j]!);
    }
  }
}

function resolveCraftPair(state: GameState, aId: PlayerId, bId: PlayerId): void {
  const a = state.crafts[aId]!;
  const b = state.crafts[bId]!;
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
  inputs: ControlInput[],
  _dt: number,
): void {
  const ball = state.ball;
  const ids = playerIds(state.playerCount);

  if (ball.heldBy !== null) {
    const holder = ball.heldBy;
    const craft = state.crafts[holder]!;
    attachBall(state, holder);
    if (inputs[holder]?.fire && craft.stunTimer <= 0) {
      shootBall(state, holder);
      return;
    }
    let thief: PlayerId | null = null;
    let thiefDist = PUSHFIELD;
    for (const id of ids) {
      if (id === holder || !inputs[id]?.fire || state.crafts[id]!.stunTimer > 0) {
        continue;
      }
      const d = dist(state.crafts[id]!, ball);
      if (d <= thiefDist) {
        thief = id;
        thiefDist = d;
      }
    }
    if (thief !== null) {
      stealBall(state, thief);
    }
    return;
  }

  for (const id of ids) {
    const craft = state.crafts[id]!;
    const d = dist(craft, ball);
    if (inputs[id]?.fire && d <= PUSHFIELD && craft.captureCooldown <= 0 && craft.stunTimer <= 0) {
      dribbleBall(state, id);
    }
  }

  if (ball.heldBy !== null) {
    return;
  }

  let best: PlayerId | null = null;
  let bestDist = PULLFIELD;
  for (const id of ids) {
    const craft = state.crafts[id]!;
    if (craft.captureCooldown > 0 || craft.stunTimer > 0 || inputs[id]?.fire) {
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
  const craft = state.crafts[holder]!;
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
  for (const other of playerIds(state.playerCount)) {
    state.crafts[other]!.hasBall = other === id;
  }
  state.lastTouch = id;
  attachBall(state, id);
  pushEvent(state, { type: "capture", player: id });
}

function shootBall(state: GameState, id: PlayerId): void {
  const craft = state.crafts[id]!;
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
  const craft = state.crafts[thief]!;
  const ball = state.ball;
  const eject = stealEjectDirection(craft.facing);
  state.crafts[holder]!.hasBall = false;
  state.crafts[holder]!.captureCooldown = CAPTURE_COOLDOWN;
  craft.captureCooldown = CAPTURE_COOLDOWN * 0.5;
  ball.heldBy = null;
  ball.vx = eject.x * (SHOT_SPEED * 0.72);
  ball.vz = eject.z * (SHOT_SPEED * 0.72);
  state.lastTouch = thief;
  state.lastShotBy = thief;
  pushEvent(state, { type: "steal", player: thief });
}

export function stealEjectDirection(
  facing: Facing,
  unitRandom = Math.random(),
): { x: number; z: number } {
  const forward = facingVector(facing);
  const right = rightVector(facing);
  const angle = (unitRandom * 2 - 1) * (Math.PI / 2);
  const x = forward.x * Math.cos(angle) + right.x * Math.sin(angle);
  const z = forward.z * Math.cos(angle) + right.z * Math.sin(angle);
  const mag = Math.hypot(x, z) || 1;
  return { x: x / mag, z: z / mag };
}

function dribbleBall(state: GameState, id: PlayerId): void {
  const craft = state.crafts[id]!;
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

  for (const id of playerIds(state.playerCount)) {
    bounceBallOffCraft(state, id);
  }

  bounceBallOffWalls(state);
}

function bounceBallOffWalls(state: GameState): void {
  const ball = state.ball;
  const minX = -HALF_LENGTH + BALL_RADIUS;
  const maxX = HALF_LENGTH - BALL_RADIUS;
  const minZ = -HALF_WIDTH + BALL_RADIUS;
  const maxZ = HALF_WIDTH - BALL_RADIUS;

  if (ball.x < minX && !ballInGoal(state, 0)) {
    ball.x = minX;
    ball.vx = Math.abs(ball.vx) * BALL_WALL_BOUNCE;
    pushEvent(state, { type: "wall" });
  } else if (ball.x > maxX && !ballInGoal(state, 1)) {
    ball.x = maxX;
    ball.vx = -Math.abs(ball.vx) * BALL_WALL_BOUNCE;
    pushEvent(state, { type: "wall" });
  }

  if (state.playerCount === 2) {
    if (ball.z < minZ) {
      ball.z = minZ;
      ball.vz = Math.abs(ball.vz) * BALL_WALL_BOUNCE;
      pushEvent(state, { type: "wall" });
    } else if (ball.z > maxZ) {
      ball.z = maxZ;
      ball.vz = -Math.abs(ball.vz) * BALL_WALL_BOUNCE;
      pushEvent(state, { type: "wall" });
    }
    return;
  }

  if (ball.z < minZ && !ballInGoal(state, 2)) {
    ball.z = minZ;
    ball.vz = Math.abs(ball.vz) * BALL_WALL_BOUNCE;
    pushEvent(state, { type: "wall" });
  } else if (ball.z > maxZ && !ballInGoal(state, 3)) {
    ball.z = maxZ;
    ball.vz = -Math.abs(ball.vz) * BALL_WALL_BOUNCE;
    pushEvent(state, { type: "wall" });
  }
}

function bounceBallOffCraft(state: GameState, id: PlayerId): void {
  const craft = state.crafts[id]!;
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

export function ballInGoal(state: GameState, goalIndex: number): boolean {
  const goal = state.goals[goalIndex];
  if (!goal) {
    return false;
  }
  if (goal.axis === "x") {
    return Math.abs(state.ball.z - goal.z) <= goal.width / 2;
  }
  return Math.abs(state.ball.x - goal.x) <= goal.width / 2;
}

function crossedGoalLine(state: GameState, goalIndex: number, held: boolean): boolean {
  const goal = state.goals[goalIndex];
  if (!goal || !ballInGoal(state, goalIndex)) {
    return false;
  }
  const ball = state.ball;
  const pad = held ? 0.2 : 0;
  if (goal.axis === "x") {
    return goal.x < 0 ? ball.x <= -HALF_LENGTH + pad : ball.x >= HALF_LENGTH - pad;
  }
  return goal.z < 0 ? ball.z <= -HALF_WIDTH + pad : ball.z >= HALF_WIDTH - pad;
}

function checkGoals(state: GameState): void {
  const held = state.ball.heldBy;
  for (let i = 0; i < state.goals.length; i += 1) {
    if (!crossedGoalLine(state, i, held !== null)) {
      continue;
    }
    const owner = i as PlayerId;
    if (held === owner) {
      continue;
    }
    const scorer = opponentId(owner);
    if (scorer >= state.playerCount) {
      continue;
    }
    scoreGoal(state, scorer, owner);
    return;
  }
}

function scoreGoal(state: GameState, scorer: PlayerId, goalIndex: PlayerId): void {
  const craft = state.crafts[scorer]!;
  const goal = state.goals[goalIndex]!;
  const distance = goal.axis === "x"
    ? Math.abs(craft.x - goal.x)
    : Math.abs(craft.z - goal.z);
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
  for (const id of playerIds(state.playerCount)) {
    state.crafts[id]!.hasBall = false;
  }
  pushEvent(state, { type: "goal", player: scorer, points });

  if (state.overtime) {
    endMatch(state, scorer);
    return;
  }
  if ((state.scores[scorer] ?? 0) >= MAX_COMBINED_SCORE) {
    endMatch(state, scorer);
  }
}

function applyScore(state: GameState, scorer: PlayerId, points: number): void {
  state.scores[scorer] = (state.scores[scorer] ?? 0) + points;
  const other = opponentId(scorer);
  const total = (state.scores[scorer] ?? 0) + (state.scores[other] ?? 0);
  if (total > MAX_COMBINED_SCORE) {
    const overflow = total - MAX_COMBINED_SCORE;
    state.scores[other] = Math.max(0, (state.scores[other] ?? 0) - overflow);
    state.scores[scorer] = Math.min(MAX_COMBINED_SCORE, state.scores[scorer] ?? 0);
  }
}

function settleRegulation(state: GameState): void {
  const best = Math.max(...state.scores);
  const leaders = playerIds(state.playerCount).filter((id) => state.scores[id] === best);
  if (leaders.length !== 1) {
    beginOvertime(state);
    return;
  }
  endMatch(state, leaders[0]!);
}

function beginOvertime(state: GameState): void {
  state.overtime = true;
  state.overtimeIntro = OVERTIME_INTRO_TIME;
  state.timeLeft = OVERTIME_SECONDS;
  pushEvent(state, { type: "overtime" });
}

function endMatch(state: GameState, winner: PlayerId): void {
  state.winner = winner;
  state.phase = "goal";
  state.phaseTimer = GOAL_CELEBRATION_TIME;
}

function endDraw(state: GameState): void {
  state.winner = "draw";
  state.phase = "goal";
  state.phaseTimer = GOAL_CELEBRATION_TIME;
}

function updateFacing(state: GameState): void {
  for (const id of playerIds(state.playerCount)) {
    const craft = state.crafts[id]!;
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
  const craft = state.crafts[id]!;
  if (craft.hasBall) {
    return attackFacing(id);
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
  if (!craft) {
    return 0;
  }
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
    crafts: state.crafts.map((craft) => ({ ...craft })),
    ball: { ...state.ball },
    goals: state.goals.map((goal) => ({ ...goal })),
    scores: [...state.scores],
    events: [...state.events],
    storm: { ...state.storm },
  };
}
