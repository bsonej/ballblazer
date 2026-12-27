import type { GameState, PlayerId } from "../shared/types";

const HINT_SECONDS = 4;
const HINT_TICKS = 60 * HINT_SECONDS;

const MATCH_HINTS = [
  "Wait for the launch.",
  "Run into the Plasmorb.",
  "Fire to shoot or steal.",
  "Carry or shoot to score.",
  "Carry through for one.",
  "Visible shots score two.",
  "Horizon shots score three.",
  "Fire beside them to steal.",
  "Goalbeams shrink after scores.",
  "Ten points wins the match.",
  "Next goal wins.",
] as const;

export function playHint(
  state: GameState,
  _localPlayer: PlayerId = 0,
  _split = true,
): string {
  const index = Math.floor(state.tick / HINT_TICKS);
  if (index >= MATCH_HINTS.length) {
    return "";
  }
  return MATCH_HINTS[index] ?? "";
}
