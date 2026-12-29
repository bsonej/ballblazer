import {
  HALF_LENGTH,
  HALF_WIDTH,
  HOLD_DISTANCE,
  OVERTIME_INTRO_TIME,
  OVERTIME_SECONDS,
  STORM_SHADOW_FRACTION,
  STORM_STUN_SECONDS,
} from "../shared/constants";
import {
  createMatch,
  disableStorm,
  facingVector,
  forceStorm,
  gridArea,
  setStormChance,
  stealEjectDirection,
  stepMatch,
  stormShadowArea,
} from "../shared/simulation";
import { EMPTY_INPUT } from "../shared/types";

setStormChance(0);

function assert(cond: unknown, message: string): void {
  if (!cond) {
    throw new Error(message);
  }
}

const idle = [{ ...EMPTY_INPUT }, { ...EMPTY_INPUT }] as const;

let state = createMatch({
  minutes: 3,
  controllers: ["human", "human"],
  droidLevels: [5, 5],
});

assert(state.phase === "faceoff", "match starts in faceoff");
assert(state.timeLeft === 180, "regulation match is three minutes");
assert(state.playerCount === 2, "two controllers make a two-player match");
assert(state.goals.length === 2, "two-player matches keep the end goals");

for (let i = 0; i < 120; i += 1) {
  stepMatch(state, [{ ...EMPTY_INPUT, forward: true }, { ...EMPTY_INPUT, forward: true }]);
}
assert(state.phase === "play", "faceoff launches into play");
assert(Math.abs(state.ball.vz) > 1 || Math.abs(state.ball.z) < 50, "ball is in play");

state = createMatch({
  minutes: 1,
  controllers: ["human", "human"],
  droidLevels: [1, 1],
});
state.phase = "play";
state.ball.heldBy = 0;
state.crafts[0]!.hasBall = true;
state.crafts[0]!.x = HALF_LENGTH - 10;
state.crafts[0]!.z = state.goals[1]!.z;
state.ball.x = HALF_LENGTH - 6;
state.ball.z = state.goals[1]!.z;
for (let i = 0; i < 90 && (state.scores[0] ?? 0) < 1; i += 1) {
  stepMatch(state, [
    { ...EMPTY_INPUT, forward: true },
    { ...EMPTY_INPUT },
  ]);
}
assert((state.scores[0] ?? 0) === 1, "carrying the ball through the goal scores 1");
assert(String(state.phase) === "goal", "a score enters the celebration phase");

function shotGoal(distance: number): number {
  const match = createMatch({
    minutes: 1,
    controllers: ["human", "human"],
    droidLevels: [1, 1],
  });
  match.phase = "play";
  const goal = match.goals[1]!;
  goal.dir = 0;
  match.crafts[0]!.x = goal.x - distance;
  match.crafts[0]!.z = goal.z;
  match.crafts[1]!.z = 40;
  match.ball.heldBy = null;
  match.ball.x = goal.x - 2;
  match.ball.z = goal.z;
  match.ball.vx = 92;
  match.lastShotBy = 0;
  for (let i = 0; i < 30 && match.phase === "play"; i += 1) {
    stepMatch(match, [{ ...EMPTY_INPUT }, { ...EMPTY_INPUT }]);
  }
  return match.scores[0] ?? 0;
}

assert(shotGoal(16) === 1, "a close-in shot scores 1");
assert(shotGoal(50) === 2, "a shot with the goals still visible scores 2");
assert(shotGoal(120) === 2, "a longer visible shot scores 2");
assert(shotGoal(210) === 3, "an over-the-horizon shot scores 3");

state = createMatch({
  minutes: 1,
  controllers: ["human", "human"],
  droidLevels: [1, 1],
});
state.phase = "play";
state.scores = [9, 1];
state.goalsScored = 6;
state.ball.heldBy = 1;
state.crafts[1]!.hasBall = true;
state.crafts[1]!.x = -HALF_LENGTH + 10;
state.crafts[1]!.z = state.goals[0]!.z;
state.ball.x = -HALF_LENGTH + 6;
state.ball.z = state.goals[0]!.z;
for (let i = 0; i < 90 && state.phase === "play"; i += 1) {
  stepMatch(state, [{ ...EMPTY_INPUT }, { ...EMPTY_INPUT, forward: true }]);
}
assert((state.scores[0] ?? 0) + (state.scores[1] ?? 0) <= 10, "combined score never exceeds 10");
assert((state.scores[1] ?? 0) >= 1, "orange can steal points after the board is nearly full");

state = createMatch({
  minutes: 1,
  controllers: ["droid", "droid", "droid", "droid"],
  droidLevels: [5, 5, 5, 5],
});
assert(state.playerCount === 4, "four controllers make a four-player match");
assert(state.goals.length === 4, "four-player matches add the open-side goals");
assert(state.goals[2]!.axis === "z" && state.goals[3]!.axis === "z", "extra goals sit on the open sides");
state.phase = "play";
state.ball.heldBy = 2;
state.crafts[2]!.hasBall = true;
state.crafts[2]!.x = state.goals[3]!.x;
state.crafts[2]!.z = HALF_WIDTH - 10;
state.ball.x = state.goals[3]!.x;
state.ball.z = HALF_WIDTH - 6;
for (let i = 0; i < 90 && (state.scores[2] ?? 0) < 1; i += 1) {
  stepMatch(state, [
    { ...EMPTY_INPUT },
    { ...EMPTY_INPUT },
    { ...EMPTY_INPUT, forward: true },
    { ...EMPTY_INPUT },
  ]);
}
assert((state.scores[2] ?? 0) >= 1, "the side player can score through the opposite open-side goal");

state = createMatch({
  minutes: 1,
  controllers: ["human", "human"],
  droidLevels: [1, 1],
});
state.phase = "play";
state.timeLeft = 0.001;
state.scores = [2, 2];
stepMatch(state, [{ ...EMPTY_INPUT }, { ...EMPTY_INPUT }]);
assert(state.overtime, "a regulation tie starts overtime");
assert(state.timeLeft === OVERTIME_SECONDS, "overtime lasts 30 seconds");
assert(state.overtimeIntro === OVERTIME_INTRO_TIME, "overtime opens with a one-second OVER TIME hold");
assert(state.events.some((event) => event.type === "overtime"), "overtime emits a one-shot cue event");
assert(state.winner === null, "a tied regulation clock does not end the match");
while (state.overtimeIntro > 0) {
  stepMatch(state, [{ ...EMPTY_INPUT }, { ...EMPTY_INPUT }]);
}
assert(state.overtimeIntro === 0, "the OVER TIME hold lasts one second");
assert(state.timeLeft === OVERTIME_SECONDS, "the overtime countdown waits until OVER TIME clears");
stepMatch(state, [{ ...EMPTY_INPUT }, { ...EMPTY_INPUT }]);
assert(state.timeLeft < OVERTIME_SECONDS, "the overtime countdown resumes after OVER TIME");

state = createMatch({
  minutes: 1,
  controllers: ["human", "human"],
  droidLevels: [1, 1],
});
state.phase = "play";
state.timeLeft = 0.001;
state.scores = [3, 1];
stepMatch(state, [{ ...EMPTY_INPUT }, { ...EMPTY_INPUT }]);
assert(state.winner === 0, "the regulation leader wins when time expires");
assert(!state.overtime, "a decided regulation match does not start overtime");

state = createMatch({
  minutes: 1,
  controllers: ["human", "human"],
  droidLevels: [1, 1],
});
state.phase = "play";
state.overtime = true;
state.overtimeIntro = 0;
state.timeLeft = 0.001;
state.scores = [2, 2];
stepMatch(state, [{ ...EMPTY_INPUT }, { ...EMPTY_INPUT }]);
assert(state.winner === "draw", "a still-tied overtime clock ends the match as a draw");
assert(String(state.phase) === "goal", "a tied overtime enters the end-of-match pause");

state = createMatch({
  minutes: 1,
  controllers: ["human", "human"],
  droidLevels: [1, 1],
});
state.phase = "play";
state.overtime = true;
state.overtimeIntro = 0;
state.timeLeft = 18;
state.ball.heldBy = 0;
state.crafts[0]!.hasBall = true;
state.crafts[0]!.x = HALF_LENGTH - 10;
state.crafts[0]!.z = state.goals[1]!.z;
state.ball.x = HALF_LENGTH - 6;
state.ball.z = state.goals[1]!.z;
for (let i = 0; i < 90 && state.winner === null; i += 1) {
  stepMatch(state, [
    { ...EMPTY_INPUT, forward: true },
    { ...EMPTY_INPUT },
  ]);
}
assert(state.winner === 0, "the first overtime goal wins the match");

state = createMatch({
  minutes: 1,
  controllers: ["human", "human"],
  droidLevels: [1, 1],
});
state.phase = "play";
state.scores = [9, 0];
state.ball.heldBy = 0;
state.crafts[0]!.hasBall = true;
state.crafts[0]!.x = HALF_LENGTH - 10;
state.crafts[0]!.z = state.goals[1]!.z;
state.ball.x = HALF_LENGTH - 6;
state.ball.z = state.goals[1]!.z;
for (let i = 0; i < 90 && state.winner === null; i += 1) {
  stepMatch(state, [
    { ...EMPTY_INPUT, forward: true },
    { ...EMPTY_INPUT },
  ]);
}
assert(state.winner === 0, "reaching 10 points is a winning goal");

for (const facing of [0, 1, 2, 3] as const) {
  const forward = facingVector(facing);
  for (const sample of [0, 0.25, 0.5, 0.75, 1]) {
    const dir = stealEjectDirection(facing, sample);
    const along = dir.x * forward.x + dir.z * forward.z;
    assert(along >= -1e-9, `steal eject stays in the forward 180 of facing ${facing}`);
    assert(Math.abs(Math.hypot(dir.x, dir.z) - 1) < 1e-9, "steal eject direction is unit length");
  }
  const left = stealEjectDirection(facing, 0);
  const right = stealEjectDirection(facing, 1);
  assert(left.x * forward.x + left.z * forward.z < 0.05, `steal eject can leave to one side of facing ${facing}`);
  assert(right.x * forward.x + right.z * forward.z < 0.05, `steal eject can leave to the other side of facing ${facing}`);
}

state = createMatch({
  minutes: 1,
  controllers: ["human", "human"],
  droidLevels: [1, 1],
});
state.phase = "play";
state.crafts[0]!.x = 0;
state.crafts[0]!.z = 0;
state.crafts[0]!.facing = 0;
state.crafts[0]!.hasBall = true;
state.ball.heldBy = 0;
state.ball.x = HOLD_DISTANCE;
state.ball.z = 0;
state.crafts[1]!.x = -4;
state.crafts[1]!.z = 0;
state.crafts[1]!.facing = 0;
const thiefForward = facingVector(state.crafts[1]!.facing);
const headings = new Set<string>();
for (let i = 0; i < 24; i += 1) {
  state.ball.heldBy = 0;
  state.crafts[0]!.hasBall = true;
  state.crafts[0]!.captureCooldown = 0;
  state.crafts[1]!.captureCooldown = 0;
  state.crafts[1]!.facing = 0;
  state.ball.x = HOLD_DISTANCE;
  state.ball.z = 0;
  stepMatch(state, [{ ...EMPTY_INPUT }, { ...EMPTY_INPUT, fire: true }]);
  assert(state.ball.heldBy === null, "a close fire knocks the Plasmorb loose");
  const speed = Math.hypot(state.ball.vx, state.ball.vz) || 1;
  const along = (state.ball.vx / speed) * thiefForward.x + (state.ball.vz / speed) * thiefForward.z;
  assert(along >= -0.02, "stolen Plasmorb travels in the thief's forward 180");
  headings.add(`${state.ball.vx.toFixed(2)},${state.ball.vz.toFixed(2)}`);
}
assert(headings.size > 1, "stolen Plasmorb does not always fly the same heading");

assert(Math.abs(stormShadowArea() / gridArea() - STORM_SHADOW_FRACTION) < 1e-9, "storm shadow covers 10% of the grid");

state = createMatch({
  minutes: 1,
  controllers: ["human", "human"],
  droidLevels: [1, 1],
});
disableStorm(state);
state.phase = "play";
forceStorm(state, () => 0.1);
assert(state.storm.active, "a forced storm becomes active");
assert(
  Math.abs(state.storm.x) > HALF_LENGTH || Math.abs(state.storm.z) > HALF_WIDTH,
  "the storm cloud starts off the grid",
);
const stormX0 = state.storm.x;
const stormZ0 = state.storm.z;
for (let i = 0; i < 30; i += 1) {
  stepMatch(state, [{ ...EMPTY_INPUT }, { ...EMPTY_INPUT }]);
}
assert(state.storm.x !== stormX0 || state.storm.z !== stormZ0, "the storm cloud moves");

for (let i = 0; i < 900 && (Math.abs(state.storm.x) > HALF_LENGTH - 4 || Math.abs(state.storm.z) > HALF_WIDTH - 4); i += 1) {
  if (Math.abs(state.storm.z) > HALF_WIDTH - 6) {
    state.storm.vz = 0;
    state.storm.z = Math.max(-HALF_WIDTH + 10, Math.min(HALF_WIDTH - 10, state.storm.z));
  }
  stepMatch(state, [{ ...EMPTY_INPUT }, { ...EMPTY_INPUT }]);
}
assert(Math.abs(state.storm.x) <= HALF_LENGTH && Math.abs(state.storm.z) <= HALF_WIDTH, "the storm cloud reaches the grid");

state.crafts[0]!.x = Math.max(-HALF_LENGTH + 3, Math.min(HALF_LENGTH - 3, state.storm.x));
state.crafts[0]!.z = Math.max(-HALF_WIDTH + 3, Math.min(HALF_WIDTH - 3, state.storm.z));
state.crafts[0]!.vx = 20;
state.crafts[1]!.x = 80;
state.crafts[1]!.z = 40;
stepMatch(state, [{ ...EMPTY_INPUT }, { ...EMPTY_INPUT }]);
assert(state.crafts[0]!.stormStruck, "entering the shadow strikes the Rotofoil");
assert(state.crafts[0]!.stunTimer > STORM_STUN_SECONDS - 0.05, "lightning paralyzes for 5 seconds");
assert(state.events.some((event) => event.type === "lightning" && event.player === 0), "a strike emits a lightning event");
const stunnedX = state.crafts[0]!.x;
const stunnedZ = state.crafts[0]!.z;
for (let i = 0; i < 60; i += 1) {
  stepMatch(state, [{ ...EMPTY_INPUT, forward: true }, { ...EMPTY_INPUT }]);
}
assert(state.crafts[0]!.x === stunnedX && state.crafts[0]!.z === stunnedZ, "a paralyzed Rotofoil cannot move");
assert(state.crafts[0]!.stunTimer > 3.9, "paralysis lasts about 5 seconds");

state.crafts[0]!.x = Math.max(-HALF_LENGTH + 4, Math.min(HALF_LENGTH - 4, state.storm.x + 70));
state.crafts[0]!.z = Math.max(-HALF_WIDTH + 4, Math.min(HALF_WIDTH - 4, state.storm.z));
stepMatch(state, [{ ...EMPTY_INPUT }, { ...EMPTY_INPUT }]);
state.crafts[0]!.x = state.storm.x;
state.crafts[0]!.z = state.storm.z;
stepMatch(state, [{ ...EMPTY_INPUT }, { ...EMPTY_INPUT }]);
assert(state.crafts[0]!.stunTimer > 3.8, "leaving and re-entering the shadow does not start a second stun");

for (let i = 0; i < 250; i += 1) {
  stepMatch(state, [{ ...EMPTY_INPUT }, { ...EMPTY_INPUT }]);
}
assert(state.crafts[0]!.stunTimer === 0, "paralysis ends after 5 seconds");

state.storm.active = false;
state.storm.willSpawn = true;
stepMatch(state, [{ ...EMPTY_INPUT }, { ...EMPTY_INPUT }]);
assert(!state.storm.active, "a match spawns at most one storm");

console.log("simulation tests passed");
void idle;
