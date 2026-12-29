export const TICK_HZ = 60;
export const TICK_DT = 1 / TICK_HZ;

export const SQUARE = 5;
export const GRID_SQUARES_X = 55;
export const GRID_SQUARES_Z = 21;
export const FIELD_LENGTH = GRID_SQUARES_X * SQUARE;
export const FIELD_WIDTH = GRID_SQUARES_Z * SQUARE;
export const HALF_LENGTH = FIELD_LENGTH / 2;
export const HALF_WIDTH = FIELD_WIDTH / 2;

export const PLANET_RADIUS = 8000;
export const HORIZON_DISTANCE = 190;
export const SCORE_CLOSE = 22;

export const CRAFT_RADIUS = 1.25;
export const CRAFT_HEIGHT = 2;
export const CRAFT_SPEED = 50;
export const CRAFT_SPEED_WITH_BALL = 37.5;
export const CRAFT_ACCEL = 220;
export const CRAFT_FRICTION = 8;

export const BALL_RADIUS = 0.3125;
export const BALL_HEIGHT = 2;
export const BALL_FRICTION = 0.18;
export const BALL_WALL_BOUNCE = 0.92;
export const SHOT_SPEED = 92;
export const FACEOFF_SPEED = 48;
export const HOLD_DISTANCE = 3.4;

export const PULLFIELD = 7.5;
export const PUSHFIELD = 10;
export const CAPTURE_COOLDOWN = 0.45;

export const GOAL_START_WIDTH = 12.5;
export const GOAL_MIN_WIDTH = 2.5;
export const GOAL_SHRINK_GOALS = 7;
export const GOAL_SPEED = 5;
export const GOAL_HEIGHT = 8;
export const GOAL_POST_RADIUS = 0.16;

export const MAX_COMBINED_SCORE = 10;

export const DEFAULT_MINUTES = 3;
export const FACEOFF_TIME = 1.6;
export const GOAL_CELEBRATION_TIME = 2.4;
export const OVERTIME_SECONDS = 30;
export const OVERTIME_INTRO_TIME = 1;

export const PLAYER_COLORS = [0xb44cff, 0xff8a1e, 0x2ad4ff, 0x8dff3a] as const;
export const PLAYER_CSS = ["#c56bff", "#ff9a33", "#3adfff", "#9dff4a"] as const;
export const PLAYER_LIGHT_COLORS = [0xe4c4ff, 0xffd2a0, 0xb6f1ff, 0xd6ffb0] as const;
export const GOAL_FADE_STEP = 0.5;
export const BALL_YELLOW = 0xffb08a;

export const SKY_COLOR = 0x4846b2;
export const FIELD_LIGHT = 0x8ee04c;
export const FIELD_DARK = 0x2f9a34;
export const APRON_COLOR = 0xb86a32;
export const HORIZON_BAND_HIGH = 0x6d6acf;
export const HORIZON_BAND_MID = 0x4681ff;
export const HORIZON_COLOR = 0x30c3ff;

export const STORM_CHANCE = 0.36;
export const STORM_SHADOW_FRACTION = 0.1;
export const STORM_SHADOW_RADIUS = Math.sqrt(
  (FIELD_LENGTH * FIELD_WIDTH * STORM_SHADOW_FRACTION) / Math.PI,
);
export const STORM_SPEED = CRAFT_SPEED * 0.42;
export const STORM_HEIGHT = 22;
export const STORM_OFFGRID = 92;
export const STORM_STUN_SECONDS = 5;
export const STORM_LIGHTNING_SECONDS = 0.55;
export const STORM_EARLIEST = 16;
export const STORM_LATEST_PAD = 28;
