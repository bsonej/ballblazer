import { HALF_LENGTH, HALF_WIDTH, OVERTIME_INTRO_TIME, OVERTIME_SECONDS } from "../shared/constants";
import { createMatch, stepMatch } from "../shared/simulation";
import { EMPTY_INPUT } from "../shared/types";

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

console.log("simulation tests passed");
void idle;
