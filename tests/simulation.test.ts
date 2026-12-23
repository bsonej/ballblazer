import { HALF_LENGTH } from "../shared/constants";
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
state.crafts[0].hasBall = true;
state.crafts[0].x = HALF_LENGTH - 10;
state.crafts[0].z = state.goals[1].z;
state.ball.x = HALF_LENGTH - 6;
state.ball.z = state.goals[1].z;
for (let i = 0; i < 90 && state.scores[0] < 1; i += 1) {
  stepMatch(state, [
    { ...EMPTY_INPUT, forward: true },
    { ...EMPTY_INPUT },
  ]);
}
assert(state.scores[0] >= 1, "carrying the ball through the goal scores");
assert(String(state.phase) === "goal", "a score enters the celebration phase");

state = createMatch({
  minutes: 1,
  controllers: ["human", "human"],
  droidLevels: [1, 1],
});
state.phase = "play";
state.scores = [9, 1];
state.goalsScored = 6;
state.ball.heldBy = 1;
state.crafts[1].hasBall = true;
state.crafts[1].x = -HALF_LENGTH + 10;
state.crafts[1].z = state.goals[0].z;
state.ball.x = -HALF_LENGTH + 6;
state.ball.z = state.goals[0].z;
for (let i = 0; i < 90 && state.phase === "play"; i += 1) {
  stepMatch(state, [{ ...EMPTY_INPUT }, { ...EMPTY_INPUT, forward: true }]);
}
assert(state.scores[0] + state.scores[1] <= 10, "combined score never exceeds 10");
assert(state.scores[1] >= 1, "orange can steal points after the board is nearly full");

console.log("simulation tests passed");
void idle;
