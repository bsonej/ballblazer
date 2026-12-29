import {
  CRAFT_RADIUS,
  FIELD_LENGTH,
  FIELD_WIDTH,
  HALF_LENGTH,
  HALF_WIDTH,
  STORM_CHANCE,
  STORM_EARLIEST,
  STORM_LATEST_PAD,
  STORM_LIGHTNING_SECONDS,
  STORM_OFFGRID,
  STORM_SHADOW_RADIUS,
  STORM_SPEED,
  STORM_STUN_SECONDS,
} from "./constants";
import type { Craft, GameState, PlayerId, StormState } from "./types";
import { playerIds } from "./types";

let stormChance = STORM_CHANCE;

export function setStormChance(chance: number): void {
  stormChance = Math.max(0, Math.min(1, chance));
}

export function stormShadowArea(): number {
  return Math.PI * STORM_SHADOW_RADIUS * STORM_SHADOW_RADIUS;
}

export function gridArea(): number {
  return FIELD_LENGTH * FIELD_WIDTH;
}

export function makeStorm(duration: number, random = Math.random): StormState {
  const latest = Math.max(STORM_EARLIEST + 4, duration - STORM_LATEST_PAD);
  return {
    willSpawn: random() < stormChance,
    spawned: false,
    active: false,
    spawnAt: STORM_EARLIEST + random() * Math.max(0.1, latest - STORM_EARLIEST),
    playTime: 0,
    x: 0,
    z: 0,
    vx: 0,
    vz: 0,
    radius: STORM_SHADOW_RADIUS,
  };
}

export function forceStorm(state: GameState, random = Math.random): void {
  state.storm.willSpawn = true;
  state.storm.spawned = false;
  state.storm.active = false;
  state.storm.spawnAt = state.storm.playTime;
  spawnStorm(state, random);
}

export function disableStorm(state: GameState): void {
  state.storm.willSpawn = false;
  state.storm.active = false;
  state.storm.spawned = true;
}

export function stepStorm(state: GameState, dt: number, random = Math.random): void {
  for (const id of playerIds(state.playerCount)) {
    const craft = state.crafts[id]!;
    craft.stunTimer = Math.max(0, craft.stunTimer - dt);
    craft.lightningTimer = Math.max(0, craft.lightningTimer - dt);
  }

  if (state.phase !== "play" || state.overtimeIntro > 0) {
    return;
  }

  state.storm.playTime += dt;
  if (!state.storm.spawned && state.storm.willSpawn && state.storm.playTime >= state.storm.spawnAt) {
    spawnStorm(state, random);
  }
  if (!state.storm.active) {
    return;
  }

  state.storm.x += state.storm.vx * dt;
  state.storm.z += state.storm.vz * dt;
  if (stormHasLeft(state.storm)) {
    state.storm.active = false;
  }

  for (const id of playerIds(state.playerCount)) {
    maybeStrike(state, id);
  }
}

export function craftInStormShadow(state: GameState, craft: Craft): boolean {
  if (!state.storm.active) {
    return false;
  }
  return Math.hypot(craft.x - state.storm.x, craft.z - state.storm.z) <= state.storm.radius + CRAFT_RADIUS;
}

function spawnStorm(state: GameState, random: () => number): void {
  const storm = state.storm;
  const side = Math.floor(random() * 4);
  const along = (random() * 2 - 1) * 0.28;
  if (side === 0) {
    storm.x = -HALF_LENGTH - STORM_OFFGRID;
    storm.z = (random() * 2 - 1) * (HALF_WIDTH - 8);
    storm.vx = STORM_SPEED;
    storm.vz = STORM_SPEED * along;
  } else if (side === 1) {
    storm.x = HALF_LENGTH + STORM_OFFGRID;
    storm.z = (random() * 2 - 1) * (HALF_WIDTH - 8);
    storm.vx = -STORM_SPEED;
    storm.vz = STORM_SPEED * along;
  } else if (side === 2) {
    storm.x = (random() * 2 - 1) * (HALF_LENGTH - 12);
    storm.z = -HALF_WIDTH - STORM_OFFGRID;
    storm.vx = STORM_SPEED * along;
    storm.vz = STORM_SPEED;
  } else {
    storm.x = (random() * 2 - 1) * (HALF_LENGTH - 12);
    storm.z = HALF_WIDTH + STORM_OFFGRID;
    storm.vx = STORM_SPEED * along;
    storm.vz = -STORM_SPEED;
  }
  storm.spawned = true;
  storm.active = true;
  storm.willSpawn = false;
  state.events.push({ type: "storm" });
}

function stormHasLeft(storm: StormState): boolean {
  return (
    storm.x < -HALF_LENGTH - STORM_OFFGRID - storm.radius ||
    storm.x > HALF_LENGTH + STORM_OFFGRID + storm.radius ||
    storm.z < -HALF_WIDTH - STORM_OFFGRID - storm.radius ||
    storm.z > HALF_WIDTH + STORM_OFFGRID + storm.radius
  );
}

function maybeStrike(state: GameState, id: PlayerId): void {
  const craft = state.crafts[id]!;
  if (craft.stormStruck || !craftInStormShadow(state, craft)) {
    return;
  }
  craft.stormStruck = true;
  craft.stunTimer = STORM_STUN_SECONDS;
  craft.lightningTimer = STORM_LIGHTNING_SECONDS;
  craft.vx = 0;
  craft.vz = 0;
  state.events.push({ type: "lightning", player: id });
}
