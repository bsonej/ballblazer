import * as THREE from "three";
import {
  APRON_COLOR,
  BALL_HEIGHT,
  BALL_RADIUS,
  BALL_YELLOW,
  CRAFT_HEIGHT,
  FIELD_DARK,
  FIELD_LIGHT,
  GOAL_FADE_STEP,
  GOAL_HEIGHT,
  GOAL_POST_RADIUS,
  HALF_LENGTH,
  HALF_WIDTH,
  HORIZON_BAND_HIGH,
  HORIZON_BAND_MID,
  HORIZON_COLOR,
  PLANET_RADIUS,
  PLAYER_COLORS,
  PLAYER_LIGHT_COLORS,
  SKY_COLOR,
  SQUARE,
  STORM_HEIGHT,
} from "../shared/constants";
import { facingVector } from "../shared/simulation";
import type { GameState, PlayerId } from "../shared/types";
import { playerIds } from "../shared/types";
import { hudBarHeight } from "./hud";

export class GridRenderer {
  readonly canvas: HTMLCanvasElement;
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private cameras: THREE.PerspectiveCamera[] = [];
  private crafts: THREE.Group[] = [];
  private ball: THREE.Mesh;
  private ballGlow: THREE.Mesh;
  private goals: THREE.Group[] = [];
  private field: THREE.Mesh;
  private sky: THREE.Mesh;
  private cloud: THREE.Group;
  private bolts: THREE.Group[] = [];
  private flashStart = 0;
  private flashUntil = 0;
  private flashColor = new THREE.Color(0xffffff);
  private skyColor = new THREE.Color(SKY_COLOR);
  private fadeDark = PLAYER_COLORS.map((color) => new THREE.Color(color));
  private fadeLight = PLAYER_LIGHT_COLORS.map((color) => new THREE.Color(color));

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      powerPreference: "high-performance",
    });
    this.renderer.setClearColor(SKY_COLOR, 1);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.NoToneMapping;

    this.scene.add(new THREE.HemisphereLight(0xc9d6ff, 0x3d7a32, 1.05));
    const sun = new THREE.DirectionalLight(0xfff1d0, 0.95);
    sun.position.set(40, 80, 20);
    this.scene.add(sun);

    this.sky = this.makeSky();
    this.scene.add(this.sky);

    this.field = this.makeField();
    this.scene.add(this.field);

    this.crafts = PLAYER_COLORS.map((color) => this.makeCraft(color));
    this.scene.add(...this.crafts);

    this.ball = new THREE.Mesh(
      new THREE.SphereGeometry(BALL_RADIUS * 1.45, 32, 24),
      new THREE.MeshStandardMaterial({
        color: BALL_YELLOW,
        emissive: BALL_YELLOW,
        emissiveIntensity: 0.42,
        roughness: 0.28,
        metalness: 0.08,
      }),
    );
    this.ballGlow = new THREE.Mesh(
      new THREE.SphereGeometry(BALL_RADIUS * 2.05, 24, 16),
      new THREE.MeshBasicMaterial({
        color: BALL_YELLOW,
        transparent: true,
        opacity: 0.1,
        depthWrite: false,
      }),
    );
    this.scene.add(this.ball, this.ballGlow);

    this.goals = PLAYER_COLORS.map(() => this.makeGoal());
    this.scene.add(...this.goals);

    this.cloud = this.makeCloud();
    this.scene.add(this.cloud);
    this.bolts = PLAYER_COLORS.map(() => this.makeBolt());
    this.scene.add(...this.bolts);

    this.cameras = PLAYER_COLORS.map(() => this.makeCamera());
    this.resize();
    window.addEventListener("resize", () => this.resize());
  }

  resize(): void {
    const width = window.innerWidth;
    const height = window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(width, height, false);
  }

  render(state: GameState, views: PlayerId[], split: boolean): void {
    this.syncWorld(state);
    const width = window.innerWidth;
    const height = window.innerHeight;
    this.renderer.setScissorTest(true);
    this.updateSkyPulse();

    if (!split) {
      const player = views[0] ?? 0;
      this.prepareView(state, player, width / height);
      this.renderer.setViewport(0, 0, width, height);
      this.renderer.setScissor(0, 0, width, height);
      this.renderer.render(this.scene, this.cameras[player]!);
      this.renderer.setScissorTest(false);
      return;
    }

    const hud = hudBarHeight(height, state.playerCount);
    if (state.playerCount === 4) {
      const viewW = Math.floor(width / 2);
      const viewH = Math.floor((height - hud) / 2);
      const slots: Array<{ player: PlayerId; x: number; y: number }> = [
        { player: 0, x: 0, y: viewH + hud },
        { player: 1, x: viewW, y: viewH + hud },
        { player: 2, x: 0, y: 0 },
        { player: 3, x: viewW, y: 0 },
      ];
      for (const slot of slots) {
        this.prepareView(state, slot.player, viewW / viewH);
        this.renderer.setViewport(slot.x, slot.y, viewW, viewH);
        this.renderer.setScissor(slot.x, slot.y, viewW, viewH);
        this.renderer.render(this.scene, this.cameras[slot.player]!);
      }
      this.renderer.setScissorTest(false);
      return;
    }

    const viewH = Math.floor((height - hud) / 2);
    this.prepareView(state, 0, width / viewH);
    this.renderer.setViewport(0, viewH + hud, width, viewH);
    this.renderer.setScissor(0, viewH + hud, width, viewH);
    this.renderer.render(this.scene, this.cameras[0]!);

    this.prepareView(state, 1, width / viewH);
    this.renderer.setViewport(0, 0, width, viewH);
    this.renderer.setScissor(0, 0, width, viewH);
    this.renderer.render(this.scene, this.cameras[1]!);

    this.renderer.setScissorTest(false);
  }

  pulseGoal(player: PlayerId): void {
    this.flashColor.set(PLAYER_COLORS[player] ?? 0xffffff);
    this.flashStart = performance.now();
    this.flashUntil = this.flashStart + 2200;
  }

  private updateSkyPulse(): void {
    const now = performance.now();
    const skyMat = this.sky.material as THREE.ShaderMaterial;
    if (now >= this.flashUntil) {
      this.renderer.setClearColor(SKY_COLOR, 1);
      skyMat.uniforms.uFlashAmt!.value = 0;
      return;
    }
    const t = (now - this.flashStart) / 1000;
    const pulse = Math.abs(Math.sin(t * Math.PI * 3.2));
    const color = this.skyColor.clone().lerp(this.flashColor, pulse);
    this.renderer.setClearColor(color, 1);
    skyMat.uniforms.uFlash!.value.copy(this.flashColor).convertLinearToSRGB();
    skyMat.uniforms.uFlashAmt!.value = pulse * 0.82;
  }

  private prepareView(state: GameState, player: PlayerId, aspect: number): void {
    const craft = state.crafts[player]!;
    const camera = this.cameras[player]!;
    const facing = facingVector(craft.facing);
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
    camera.position.set(craft.x, CRAFT_HEIGHT + 0.15, craft.z);
    camera.lookAt(craft.x + facing.x * 28, 1.18, craft.z + facing.z * 28);
    camera.updateMatrixWorld();

    const fieldMat = this.field.material as THREE.ShaderMaterial;
    fieldMat.uniforms.uCam!.value.copy(camera.position);
    this.sky.position.copy(camera.position);
    const skyMat = this.sky.material as THREE.ShaderMaterial;
    skyMat.uniforms.uHorizonElev!.value = horizonElevation(camera.position.y);

    for (const id of playerIds(4)) {
      const mesh = this.crafts[id]!;
      mesh.visible = id < state.playerCount && id !== player;
      const other = state.crafts[id];
      if (!other) {
        continue;
      }
      mesh.position.y = 0.15 - planetDrop(other.x, other.z, craft.x, craft.z);
    }
    const ballDrop = planetDrop(state.ball.x, state.ball.z, craft.x, craft.z);
    this.ball.position.y = BALL_HEIGHT - ballDrop;
    this.ballGlow.position.y = BALL_HEIGHT - ballDrop;
    for (const goal of this.goals) {
      const left = goal.getObjectByName("left")!;
      const right = goal.getObjectByName("right")!;
      left.position.y = GOAL_HEIGHT / 2 - planetDrop(left.position.x, left.position.z, craft.x, craft.z);
      right.position.y = GOAL_HEIGHT / 2 - planetDrop(right.position.x, right.position.z, craft.x, craft.z);
    }
    if (this.cloud.visible) {
      this.cloud.position.y = STORM_HEIGHT - planetDrop(this.cloud.position.x, this.cloud.position.z, craft.x, craft.z);
    }
    for (const id of playerIds(4)) {
      const bolt = this.bolts[id]!;
      const other = state.crafts[id];
      const struck = Boolean(other && other.lightningTimer > 0 && state.storm.active);
      bolt.visible = struck && id !== player;
      if (!bolt.visible || !other) {
        continue;
      }
      bolt.position.y = -planetDrop(other.x, other.z, craft.x, craft.z);
    }
  }

  private syncWorld(state: GameState): void {
    for (const id of playerIds(4)) {
      const mesh = this.crafts[id]!;
      const craft = state.crafts[id];
      mesh.visible = Boolean(craft);
      if (!craft) {
        continue;
      }
      mesh.position.set(craft.x, 0.15, craft.z);
      const facing = facingVector(craft.facing);
      mesh.rotation.y = Math.atan2(facing.x, facing.z);
      const visor = mesh.getObjectByName("visor") as THREE.Mesh | undefined;
      if (visor) {
        const mat = visor.material as THREE.MeshStandardMaterial;
        mat.emissiveIntensity = craft.hasBall ? 1.1 : 0.35;
      }
    }

    this.ball.position.set(state.ball.x, BALL_HEIGHT, state.ball.z);
    this.ballGlow.position.copy(this.ball.position);
    const ballMat = this.ball.material as THREE.MeshStandardMaterial;
    const glowMat = this.ballGlow.material as THREE.MeshBasicMaterial;
    const held = state.ball.heldBy;
    const color = held === null ? BALL_YELLOW : (PLAYER_COLORS[held] ?? BALL_YELLOW);
    ballMat.color.set(color);
    ballMat.emissive.set(color);
    glowMat.color.set(color);

    const fade = goalFadeAmount(performance.now() / 1000);
    for (let i = 0; i < this.goals.length; i += 1) {
      const group = this.goals[i]!;
      const goal = state.goals[i];
      group.visible = Boolean(goal);
      if (!goal) {
        continue;
      }
      this.tintGoal(group, i as PlayerId, fade);
      this.placeGoal(group, goal.x, goal.z, goal.width, goal.axis);
    }

    this.syncStorm(state);
  }

  private syncStorm(state: GameState): void {
    const fieldMat = this.field.material as THREE.ShaderMaterial;
    const storm = state.storm;
    fieldMat.uniforms.uStormOn!.value = storm.active ? 1 : 0;
    fieldMat.uniforms.uStorm!.value.set(storm.x, storm.z);
    fieldMat.uniforms.uStormR!.value = storm.radius;
    this.cloud.visible = storm.active;
    if (storm.active) {
      this.cloud.position.set(storm.x, STORM_HEIGHT, storm.z);
    }

    for (const id of playerIds(4)) {
      const bolt = this.bolts[id]!;
      const craft = state.crafts[id];
      const show = Boolean(craft && craft.lightningTimer > 0 && storm.active);
      bolt.visible = show;
      if (!show || !craft) {
        continue;
      }
      this.placeBolt(bolt, storm.x, storm.z, craft.x, craft.z, state.tick + id * 17);
      const mesh = this.crafts[id]!;
      const visor = mesh.getObjectByName("visor") as THREE.Mesh | undefined;
      if (visor) {
        const mat = visor.material as THREE.MeshStandardMaterial;
        mat.emissiveIntensity = 1.6;
      }
    }
  }

  private tintGoal(group: THREE.Group, player: PlayerId, fade: number): void {
    const color = this.fadeDark[player]!.clone().lerp(this.fadeLight[player]!, fade);
    for (const name of ["left", "right"]) {
      const post = group.getObjectByName(name) as THREE.Mesh;
      const mat = post.material as THREE.MeshStandardMaterial;
      mat.color.copy(color);
      mat.emissive.copy(color);
    }
  }

  private placeGoal(
    group: THREE.Group,
    x: number,
    z: number,
    width: number,
    axis: "x" | "z",
  ): void {
    const left = group.getObjectByName("left")!;
    const right = group.getObjectByName("right")!;
    if (axis === "x") {
      left.position.set(x, GOAL_HEIGHT / 2, z - width / 2);
      right.position.set(x, GOAL_HEIGHT / 2, z + width / 2);
      return;
    }
    left.position.set(x - width / 2, GOAL_HEIGHT / 2, z);
    right.position.set(x + width / 2, GOAL_HEIGHT / 2, z);
  }

  private makeCamera(): THREE.PerspectiveCamera {
    return new THREE.PerspectiveCamera(72, 1.8, 0.1, 1200);
  }

  private makeSky(): THREE.Mesh {
    const material = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        uSky: { value: srgbColor(SKY_COLOR) },
        uBandHigh: { value: srgbColor(HORIZON_BAND_HIGH) },
        uBandMid: { value: srgbColor(HORIZON_BAND_MID) },
        uBandLow: { value: srgbColor(HORIZON_COLOR) },
        uHorizonElev: { value: horizonElevation(CRAFT_HEIGHT + 0.15) },
        uFlash: { value: srgbColor(0xffffff) },
        uFlashAmt: { value: 0 },
      },
      vertexShader: `
        varying vec3 vDir;
        void main() {
          vDir = position;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 uSky;
        uniform vec3 uBandHigh;
        uniform vec3 uBandMid;
        uniform vec3 uBandLow;
        uniform float uHorizonElev;
        uniform vec3 uFlash;
        uniform float uFlashAmt;
        varying vec3 vDir;
        void main() {
          vec3 dir = normalize(vDir);
          float elev = asin(clamp(dir.y, -1.0, 1.0));
          float px = max(fwidth(elev), 1e-5);
          float abovePx = (elev - uHorizonElev) / px;
          vec3 color = uSky;
          if (abovePx >= 0.0 && abovePx < 3.0) {
            color = uBandLow;
          } else if (abovePx < 6.0) {
            color = uBandMid;
          } else if (abovePx < 9.0) {
            color = uBandHigh;
          }
          color = mix(color, uFlash, uFlashAmt);
          gl_FragColor = vec4(color, 1.0);
        }
      `,
    });
    const sky = new THREE.Mesh(new THREE.SphereGeometry(700, 48, 24), material);
    sky.frustumCulled = false;
    sky.renderOrder = -1;
    return sky;
  }

  private makeField(): THREE.Mesh {
    const geometry = new THREE.PlaneGeometry(1600, 1600, 160, 160);
    geometry.rotateX(-Math.PI / 2);
    const material = new THREE.ShaderMaterial({
      uniforms: {
        uLight: { value: new THREE.Color(FIELD_LIGHT) },
        uDark: { value: new THREE.Color(FIELD_DARK) },
        uApron: { value: new THREE.Color(APRON_COLOR) },
        uCam: { value: new THREE.Vector3() },
        uRadius: { value: PLANET_RADIUS },
        uSquare: { value: SQUARE },
        uHalfL: { value: HALF_LENGTH },
        uHalfW: { value: HALF_WIDTH },
        uStormOn: { value: 0 },
        uStorm: { value: new THREE.Vector2() },
        uStormR: { value: 0 },
      },
      vertexShader: `
        uniform vec3 uCam;
        uniform float uRadius;
        varying vec3 vFlat;
        void main() {
          vec4 world = modelMatrix * vec4(position, 1.0);
          vFlat = world.xyz;
          vec2 delta = world.xz - uCam.xz;
          float d2 = dot(delta, delta);
          float r2 = uRadius * uRadius;
          float drop = uRadius - sqrt(max(r2 - min(d2, r2 * 0.999), 0.0));
          world.y -= drop;
          gl_Position = projectionMatrix * viewMatrix * world;
        }
      `,
      fragmentShader: `
        uniform vec3 uLight;
        uniform vec3 uDark;
        uniform vec3 uApron;
        uniform vec3 uCam;
        uniform float uRadius;
        uniform float uSquare;
        uniform float uHalfL;
        uniform float uHalfW;
        uniform float uStormOn;
        uniform vec2 uStorm;
        uniform float uStormR;
        varying vec3 vFlat;
        void main() {
          vec3 color;
          if (abs(vFlat.x) > uHalfL || abs(vFlat.z) > uHalfW) {
            color = uApron;
          } else {
            float checker = mod(floor(vFlat.x / uSquare) + floor(vFlat.z / uSquare), 2.0);
            color = mix(uDark, uLight, checker);
          }
          if (uStormOn > 0.5) {
            vec2 cell = floor(vFlat.xz / (uSquare * 0.5) + 0.5) * (uSquare * 0.5);
            if (distance(cell, uStorm) < uStormR) {
              color *= 0.38;
            }
          }
          gl_FragColor = vec4(color, 1.0);
        }
      `,
    });
    return new THREE.Mesh(geometry, material);
  }

  private makeCraft(color: number): THREE.Group {
    const group = new THREE.Group();
    const bodyColor = new THREE.Color(color);
    const body = new THREE.MeshStandardMaterial({
      color: bodyColor,
      roughness: 0.42,
      metalness: 0.08,
      flatShading: true,
    });
    const hullDark = new THREE.MeshStandardMaterial({
      color: bodyColor.clone().multiplyScalar(0.52),
      roughness: 0.5,
      metalness: 0.1,
      flatShading: true,
    });
    const padMat = new THREE.MeshStandardMaterial({
      color: bodyColor.clone().multiplyScalar(0.78),
      roughness: 0.55,
      metalness: 0.06,
      flatShading: true,
    });
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(1.25, 1.28, 0.1, 20), padMat);
    pad.position.y = 0.05;
    const lower = new THREE.Mesh(makeLowerHull(), hullDark);
    const hull = new THREE.Mesh(makeRotofoilHull(), body);
    const visorShade = bodyColor.clone().lerp(new THREE.Color(0xffffff), 0.52);
    const visor = new THREE.Mesh(
      makeVisor(),
      new THREE.MeshStandardMaterial({
        color: visorShade,
        emissive: color,
        emissiveIntensity: 0.35,
        roughness: 0.22,
        metalness: 0.04,
        flatShading: true,
      }),
    );
    visor.name = "visor";
    group.add(pad, lower, hull, visor);
    return group;
  }

  private makeCloud(): THREE.Group {
    const group = new THREE.Group();
    const dark = new THREE.MeshStandardMaterial({
      color: 0x5b6278,
      roughness: 0.92,
      metalness: 0.02,
      flatShading: true,
    });
    const mid = new THREE.MeshStandardMaterial({
      color: 0x8b93a8,
      roughness: 0.88,
      metalness: 0.02,
      flatShading: true,
    });
    const light = new THREE.MeshStandardMaterial({
      color: 0xd5dbe8,
      roughness: 0.8,
      metalness: 0.02,
      flatShading: true,
    });
    const blocks: Array<[number, number, number, number, THREE.Material]> = [
      [0, 0, 0, 13.4, mid],
      [13, 0, 0, 12.2, dark],
      [-13, 0, 1.5, 12.4, dark],
      [0, 0, 13, 11.6, mid],
      [1.5, 0, -13, 11.8, dark],
      [24, 0, 3, 10.0, mid],
      [-24, 0, -1.5, 10.2, dark],
      [11, 0, 13, 9.6, light],
      [-11, 0, 11, 9.8, mid],
      [10, 0, -13, 9.4, dark],
      [-10, 0, -11, 9.6, mid],
      [0, 9.5, 0, 11.8, light],
      [13, 8, 1.5, 10.0, mid],
      [-13, 8, 0, 10.2, light],
      [1.5, 8, 11, 9.0, mid],
      [0, 8, -11, 9.2, dark],
      [0, 17.5, 0, 8.6, light],
      [9.5, 16, 0, 7.4, mid],
      [-8, 16, 1.5, 7.6, light],
    ];
    for (const [x, y, z, size, mat] of blocks) {
      const cube = new THREE.Mesh(new THREE.BoxGeometry(size, size, size), mat);
      cube.position.set(x, y, z);
      group.add(cube);
    }
    group.visible = false;
    return group;
  }

  private makeBolt(): THREE.Group {
    const group = new THREE.Group();
    const mat = new THREE.MeshBasicMaterial({ color: 0xf4f7ff });
    const core = new THREE.MeshBasicMaterial({ color: 0xfff36a });
    for (let i = 0; i < 14; i += 1) {
      const cube = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.72, 0.72), i % 2 === 0 ? core : mat);
      cube.name = `seg${i}`;
      group.add(cube);
    }
    group.visible = false;
    return group;
  }

  private placeBolt(
    bolt: THREE.Group,
    fromX: number,
    fromZ: number,
    toX: number,
    toZ: number,
    seed: number,
  ): void {
    bolt.position.set(0, 0, 0);
    const segs = bolt.children.length;
    for (let i = 0; i < segs; i += 1) {
      const t = i / (segs - 1);
      const jag = ((seed + i * 13) % 7) - 3;
      const side = ((seed + i * 9) % 5) - 2;
      const cube = bolt.children[i]!;
      const endY = 2.6;
      cube.position.set(
        fromX + (toX - fromX) * t + jag * 0.85,
        STORM_HEIGHT - 3 + (endY - (STORM_HEIGHT - 3)) * t,
        fromZ + (toZ - fromZ) * t + side * 0.85,
      );
    }
  }

  private makeGoal(): THREE.Group {
    const group = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({
      color: PLAYER_COLORS[0],
      emissive: PLAYER_COLORS[0],
      emissiveIntensity: 0.85,
      roughness: 0.2,
    });
    const left = new THREE.Mesh(new THREE.CylinderGeometry(GOAL_POST_RADIUS, GOAL_POST_RADIUS, GOAL_HEIGHT, 10), mat);
    const right = left.clone();
    right.material = mat.clone();
    left.name = "left";
    right.name = "right";
    group.add(left, right);
    return group;
  }
}

function srgbColor(hex: number): THREE.Color {
  return new THREE.Color(hex).convertLinearToSRGB();
}

function horizonElevation(camY: number): number {
  const height = Math.max(camY, 0.4);
  return -Math.acos(Math.min(1, PLANET_RADIUS / (PLANET_RADIUS + height)));
}

function planetDrop(x: number, z: number, camX: number, camZ: number): number {
  const dx = x - camX;
  const dz = z - camZ;
  const r2 = PLANET_RADIUS * PLANET_RADIUS;
  const d2 = Math.min(dx * dx + dz * dz, r2 * 0.999);
  return PLANET_RADIUS - Math.sqrt(r2 - d2);
}

function goalFadeAmount(timeSec: number): number {
  const cycle = GOAL_FADE_STEP * 2;
  const t = ((timeSec % cycle) + cycle) % cycle;
  return t < GOAL_FADE_STEP ? t / GOAL_FADE_STEP : 1 - (t - GOAL_FADE_STEP) / GOAL_FADE_STEP;
}

// Craft front is +Z, matching rotation.y = atan2(facing.x, facing.z).
const HULL = {
  peak: new THREE.Vector3(0, 1.72, -0.72),
  nose: new THREE.Vector3(0, 0.5, 1.18),
  rearL: new THREE.Vector3(-0.98, 0.5, -0.72),
  rearR: new THREE.Vector3(0.98, 0.5, -0.72),
  lowerNose: new THREE.Vector3(0, 0.12, 1.28),
  lowerRearL: new THREE.Vector3(-1.18, 0.12, -0.8),
  lowerRearR: new THREE.Vector3(1.18, 0.12, -0.8),
  deckNose: new THREE.Vector3(0, 0.5, 1.08),
  deckRearL: new THREE.Vector3(-1.04, 0.5, -0.74),
  deckRearR: new THREE.Vector3(1.04, 0.5, -0.74),
};

function makeRotofoilHull(): THREE.BufferGeometry {
  const { peak, nose, rearL, rearR } = HULL;
  return geometryFromFaces([
    [peak, rearR, rearL, new THREE.Vector3(0, 0.2, -1)],
    [peak, nose, rearR, new THREE.Vector3(1, 0.4, 0.2)],
    [peak, rearL, nose, new THREE.Vector3(-1, 0.4, 0.2)],
    [nose, rearL, rearR, new THREE.Vector3(0, -1, 0)],
  ]);
}

function makeLowerHull(): THREE.BufferGeometry {
  const { lowerNose, lowerRearL, lowerRearR, deckNose, deckRearL, deckRearR } = HULL;
  return geometryFromFaces([
    [deckNose, deckRearR, deckRearL, new THREE.Vector3(0, 1, 0)],
    [lowerNose, lowerRearL, lowerRearR, new THREE.Vector3(0, -1, 0)],
    [deckNose, lowerNose, lowerRearR, new THREE.Vector3(1, 0, 0.3)],
    [deckNose, lowerRearR, deckRearR, new THREE.Vector3(1, 0, 0.3)],
    [deckNose, deckRearL, lowerRearL, new THREE.Vector3(-1, 0, 0.3)],
    [deckNose, lowerRearL, lowerNose, new THREE.Vector3(-1, 0, 0.3)],
    [deckRearL, deckRearR, lowerRearR, new THREE.Vector3(0, 0, -1)],
    [deckRearL, lowerRearR, lowerRearL, new THREE.Vector3(0, 0, -1)],
  ]);
}

function makeVisor(): THREE.BufferGeometry {
  const { peak, nose, rearL, rearR } = HULL;
  const right = insetFace(peak, nose, rearR, 0.1, 0.04);
  const left = insetFace(peak, rearL, nose, 0.1, 0.04);
  const rear = rearVisorBand(peak, rearL, rearR, 0.05);
  return geometryFromFaces([
    [right[0]!, right[1]!, right[2]!, new THREE.Vector3(1, 0.4, 0.2)],
    [left[0]!, left[1]!, left[2]!, new THREE.Vector3(-1, 0.4, 0.2)],
    [rear[0]!, rear[1]!, rear[2]!, new THREE.Vector3(0, 0.2, -1)],
    [rear[0]!, rear[2]!, rear[3]!, new THREE.Vector3(0, 0.2, -1)],
  ]);
}

function rearVisorBand(
  peak: THREE.Vector3,
  rearL: THREE.Vector3,
  rearR: THREE.Vector3,
  lift: number,
): [THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3] {
  const topY = peak.y * 0.62 + rearL.y * 0.38;
  const botY = peak.y * 0.38 + rearL.y * 0.62;
  const point = (y: number, side: -1 | 1) => {
    const t = (peak.y - y) / (peak.y - rearL.y);
    const x = THREE.MathUtils.lerp(peak.x, side < 0 ? rearL.x : rearR.x, t) * 0.78;
    return new THREE.Vector3(x, y, peak.z - lift);
  };
  return [point(topY, -1), point(topY, 1), point(botY, 1), point(botY, -1)];
}

function insetFace(
  a: THREE.Vector3,
  b: THREE.Vector3,
  c: THREE.Vector3,
  inset: number,
  lift: number,
): [THREE.Vector3, THREE.Vector3, THREE.Vector3] {
  const centroid = a.clone().add(b).add(c).multiplyScalar(1 / 3);
  const normal = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a)).normalize();
  const pull = (point: THREE.Vector3) =>
    point.clone().lerp(centroid, inset).addScaledVector(normal, lift);
  return [pull(a), pull(b), pull(c)];
}

function geometryFromFaces(
  faces: Array<[THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3]>,
): THREE.BufferGeometry {
  const positions: number[] = [];
  for (const [a, b, c, outward] of faces) {
    const normal = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a));
    if (normal.dot(outward) < 0) {
      positions.push(a.x, a.y, a.z, c.x, c.y, c.z, b.x, b.y, b.z);
    } else {
      positions.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.computeVertexNormals();
  return geometry;
}
