import { HALF_LENGTH, HORIZON_DISTANCE, PULLFIELD, PUSHFIELD } from "./constants";
import { facingVector, rightVector } from "./simulation";
import type { ControlInput, GameState, PlayerId } from "./types";
import { EMPTY_INPUT } from "./types";

interface Brain {
  wait: number;
  jitter: number;
}

const brains: [Brain, Brain] = [
  { wait: 0, jitter: 0 },
  { wait: 0, jitter: 0 },
];

export function resetDroids(): void {
  brains[0] = { wait: 0, jitter: 0 };
  brains[1] = { wait: 0, jitter: 0 };
}

export function droidInput(state: GameState, id: PlayerId, level: number): ControlInput {
  if (state.phase !== "play") {
    return { ...EMPTY_INPUT, forward: state.phase === "faceoff" };
  }

  const skill = Math.max(1, Math.min(9, level));
  const brain = brains[id];
  brain.wait -= 1 / 60;
  if (brain.wait > 0) {
    return holdToward(state, id, brain.jitter);
  }
  brain.wait = Math.max(0.02, 0.22 - skill * 0.02);
  brain.jitter = (Math.random() - 0.5) * (10 - skill) * 1.4;

  const craft = state.crafts[id];
  const opponent = state.crafts[1 - id];
  const attackX = id === 0 ? HALF_LENGTH : -HALF_LENGTH;
  const defendX = id === 0 ? -HALF_LENGTH : HALF_LENGTH;
  const goal = state.goals[id === 0 ? 1 : 0];

  if (craft.hasBall) {
    const distGoal = Math.abs(craft.x - attackX);
    const aligned = Math.abs(state.ball.z - goal.z) < goal.width * (0.18 + (9 - skill) * 0.03);
    const wantOth = skill >= 5 && distGoal < HORIZON_DISTANCE + 8 && distGoal > HORIZON_DISTANCE - 18;
    const closeShot = distGoal < 28 + skill * 2;
    if (aligned && (closeShot || wantOth || distGoal < 55)) {
      return { ...EMPTY_INPUT, fire: true, back: wantOth };
    }
    const targetZ = goal.z + brain.jitter * 0.15;
    return steer(state, id, craft.x + (id === 0 ? 12 : -12), targetZ, false);
  }

  if (state.ball.heldBy === (1 - id)) {
    const side = Math.sign(craft.z - opponent.z || 1);
    const chaseX = opponent.x + (id === 0 ? -4 : 4);
    const chaseZ = opponent.z + side * 4;
    const input = steer(state, id, chaseX, chaseZ, false);
    const d = Math.hypot(craft.x - state.ball.x, craft.z - state.ball.z);
    if (d < PUSHFIELD - (9 - skill) * 0.35) {
      input.fire = true;
    }
    return input;
  }

  const ball = state.ball;
  const ownGoalDanger = Math.abs(ball.x - defendX) < 40 && Math.abs(ball.vx) > 8;
  if (ownGoalDanger && skill >= 3) {
    return steer(state, id, defendX + (id === 0 ? 16 : -16), ball.z, false);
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
  const craft = state.crafts[id];
  if (craft.hasBall) {
    const goal = state.goals[id === 0 ? 1 : 0];
    return steer(state, id, craft.x, goal.z + jitter * 0.1, false);
  }
  return steer(state, id, state.ball.x, state.ball.z, false);
}

function steer(
  state: GameState,
  id: PlayerId,
  tx: number,
  tz: number,
  fire: boolean,
): ControlInput {
  const craft = state.crafts[id];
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
