import { HORIZON_DISTANCE, PULLFIELD, PUSHFIELD } from "./constants";
import { attackGoalIndex, facingVector, rightVector } from "./simulation";
import type { ControlInput, GameState, Goal, PlayerId } from "./types";
import { EMPTY_INPUT } from "./types";

interface Brain {
  wait: number;
  jitter: number;
  recover: number;
  hadBall: boolean;
}

const brains: Brain[] = [
  { wait: 0, jitter: 0, recover: 0, hadBall: false },
  { wait: 0, jitter: 0, recover: 0, hadBall: false },
  { wait: 0, jitter: 0, recover: 0, hadBall: false },
  { wait: 0, jitter: 0, recover: 0, hadBall: false },
];

export function resetDroids(): void {
  for (let i = 0; i < brains.length; i += 1) {
    brains[i] = { wait: 0, jitter: 0, recover: 0, hadBall: false };
  }
}

export function droidInput(state: GameState, id: PlayerId, level: number): ControlInput {
  const brain = brains[id]!;
  if (state.phase !== "play") {
    brain.hadBall = false;
    brain.recover = 0;
    return { ...EMPTY_INPUT, forward: state.phase === "faceoff" };
  }

  const skill = Math.max(1, Math.min(9, level));
  const craft = state.crafts[id]!;
  if (craft.stunTimer > 0) {
    brain.hadBall = craft.hasBall;
    return { ...EMPTY_INPUT };
  }
  if (brain.hadBall && !craft.hasBall) {
    brain.recover = Math.max(0.32, 0.98 - skill * 0.07);
  }
  brain.hadBall = craft.hasBall;
  brain.recover = Math.max(0, brain.recover - 1 / 60);
  if (brain.recover > 0 && !craft.hasBall) {
    return { ...EMPTY_INPUT };
  }

  brain.wait -= 1 / 60;
  if (brain.wait > 0) {
    return holdToward(state, id, brain.jitter);
  }
  brain.wait = Math.max(0.02, 0.22 - skill * 0.02);
  brain.jitter = (Math.random() - 0.5) * (10 - skill) * 1.4;

  const attackGoal = state.goals[attackGoalIndex(id)]!;
  const homeGoal = state.goals[id]!;

  if (state.storm.active && !craft.stormStruck) {
    const dx = craft.x - state.storm.x;
    const dz = craft.z - state.storm.z;
    const distStorm = Math.hypot(dx, dz);
    if (distStorm < state.storm.radius + 10) {
      const awayX = craft.x + (dx || 1) * 8;
      const awayZ = craft.z + (dz || 0) * 8;
      return steer(state, id, awayX, awayZ, false);
    }
  }

  if (craft.hasBall) {
    const distGoal = distanceToGoal(craft, attackGoal);
    const aligned = goalAligned(state, attackGoal, 0.18 + (9 - skill) * 0.03);
    const wantOth = skill >= 5 && distGoal < HORIZON_DISTANCE + 8 && distGoal > HORIZON_DISTANCE - 18;
    const closeShot = distGoal < 28 + skill * 2;
    if (aligned && (closeShot || wantOth || distGoal < 55)) {
      return { ...EMPTY_INPUT, fire: true, back: wantOth };
    }
    const approach = approachPoint(craft, attackGoal, 12, brain.jitter * 0.15);
    return steer(state, id, approach.x, approach.z, false);
  }

  const holder = state.ball.heldBy;
  if (holder !== null && holder !== id) {
    const opponent = state.crafts[holder]!;
    const side = Math.sign((craft.z - opponent.z) || (craft.x - opponent.x) || 1);
    const input = steer(state, id, opponent.x + side * 3, opponent.z + side * 3, false);
    const d = Math.hypot(craft.x - state.ball.x, craft.z - state.ball.z);
    if (d < PUSHFIELD - (9 - skill) * 0.35) {
      input.fire = true;
    }
    return input;
  }

  const ball = state.ball;
  const ownGoalDanger = distanceToGoal(ball, homeGoal) < 40 && Math.hypot(ball.vx, ball.vz) > 8;
  if (ownGoalDanger && skill >= 3) {
    if (homeGoal.axis === "x") {
      return steer(state, id, homeGoal.x + (homeGoal.x < 0 ? 16 : -16), ball.z, false);
    }
    return steer(state, id, ball.x, homeGoal.z + (homeGoal.z < 0 ? 16 : -16), false);
  }

  const leadX = ball.x + ball.vx * (0.18 + skill * 0.02);
  const leadZ = ball.z + ball.vz * (0.18 + skill * 0.02);
  const input = steer(state, id, leadX, leadZ, false);
  const d = Math.hypot(craft.x - ball.x, craft.z - ball.z);
  if (skill <= 3 && d < PULLFIELD + 2 && Math.random() < 0.08) {
    input.fire = true;
  }
  return input;
}

function holdToward(state: GameState, id: PlayerId, jitter: number): ControlInput {
  const craft = state.crafts[id]!;
  if (craft.hasBall) {
    const goal = state.goals[attackGoalIndex(id)]!;
    const target = approachPoint(craft, goal, 0, jitter * 0.1);
    return steer(state, id, target.x, target.z, false);
  }
  return steer(state, id, state.ball.x, state.ball.z, false);
}

function distanceToGoal(point: { x: number; z: number }, goal: Goal): number {
  return goal.axis === "x" ? Math.abs(point.x - goal.x) : Math.abs(point.z - goal.z);
}

function goalAligned(state: GameState, goal: Goal, slack: number): boolean {
  if (goal.axis === "x") {
    return Math.abs(state.ball.z - goal.z) < goal.width * slack;
  }
  return Math.abs(state.ball.x - goal.x) < goal.width * slack;
}

function approachPoint(
  from: { x: number; z: number },
  goal: Goal,
  advance: number,
  jitter: number,
): { x: number; z: number } {
  if (goal.axis === "x") {
    const dir = Math.sign(goal.x - from.x) || Math.sign(goal.x) || 1;
    return { x: from.x + dir * advance, z: goal.z + jitter };
  }
  const dir = Math.sign(goal.z - from.z) || Math.sign(goal.z) || 1;
  return { x: goal.x + jitter, z: from.z + dir * advance };
}

function steer(
  state: GameState,
  id: PlayerId,
  tx: number,
  tz: number,
  fire: boolean,
): ControlInput {
  const craft = state.crafts[id]!;
  const facing = facingVector(craft.facing);
  const right = rightVector(craft.facing);
  const dx = tx - craft.x;
  const dz = tz - craft.z;
  const forward = dx * facing.x + dz * facing.z;
  const strafe = dx * right.x + dz * right.z;
  return {
    forward: forward > 1.2,
    back: forward < -1.2,
    right: strafe > 1.2,
    left: strafe < -1.2,
    fire,
  };
}
