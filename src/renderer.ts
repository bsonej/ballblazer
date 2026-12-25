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
  PLAYER_COLORS,
  PLAYER_LIGHT_COLORS,
  SKY_COLOR,
  SQUARE,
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

    this.scene.add(new THREE.HemisphereLight(0xd7ecff, 0x3d5a28, 1.15));
    const sun = new THREE.DirectionalLight(0xfff4d2, 1.15);
    sun.position.set(40, 80, 20);
    this.scene.add(sun);

    this.field = this.makeField();
    this.scene.add(this.field);

    this.crafts = PLAYER_COLORS.map((color) => this.makeCraft(color));
    this.scene.add(...this.crafts);

    this.ball = new THREE.Mesh(
      new THREE.SphereGeometry(BALL_RADIUS * 1.45, 32, 24),
      new THREE.MeshStandardMaterial({
        color: BALL_YELLOW,
        emissive: BALL_YELLOW,
        emissiveIntensity: 0.55,
        roughness: 0.25,
        metalness: 0.15,
      }),
    );
    this.ballGlow = new THREE.Mesh(
      new THREE.SphereGeometry(BALL_RADIUS * 2.4, 24, 16),
      new THREE.MeshBasicMaterial({
        color: BALL_YELLOW,
        transparent: true,
        opacity: 0.18,
        depthWrite: false,
      }),
    );
    this.scene.add(this.ball, this.ballGlow);

    this.goals = PLAYER_COLORS.map(() => this.makeGoal());
    this.scene.add(...this.goals);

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
    if (now >= this.flashUntil) {
      this.renderer.setClearColor(SKY_COLOR, 1);
      return;
    }
    const t = (now - this.flashStart) / 1000;
    const pulse = Math.abs(Math.sin(t * Math.PI * 3.2));
    const color = this.skyColor.clone().lerp(this.flashColor, pulse);
    this.renderer.setClearColor(color, 1);
  }

  private prepareView(state: GameState, player: PlayerId, aspect: number): void {
    const craft = state.crafts[player]!;
    const camera = this.cameras[player]!;
    const facing = facingVector(craft.facing);
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
    camera.position.set(craft.x, CRAFT_HEIGHT + 0.15, craft.z);
    camera.lookAt(craft.x + facing.x * 24, CRAFT_HEIGHT + 0.15, craft.z + facing.z * 24);
    camera.updateMatrixWorld();

    for (const id of playerIds(4)) {
      this.crafts[id]!.visible = id < state.playerCount && id !== player;
      this.crafts[id]!.position.y = 0.15;
    }
    this.ball.position.y = BALL_HEIGHT;
    this.ballGlow.position.y = BALL_HEIGHT;
    for (const goal of this.goals) {
      const left = goal.getObjectByName("left")!;
      const right = goal.getObjectByName("right")!;
      left.position.y = GOAL_HEIGHT / 2;
      right.position.y = GOAL_HEIGHT / 2;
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
    return new THREE.PerspectiveCamera(74, 1.8, 0.1, 1200);
  }

  private makeField(): THREE.Mesh {
    const geometry = new THREE.PlaneGeometry(1600, 1600, 1, 1);
    geometry.rotateX(-Math.PI / 2);
    const material = new THREE.ShaderMaterial({
      uniforms: {
        uLight: { value: new THREE.Color(FIELD_LIGHT) },
        uDark: { value: new THREE.Color(FIELD_DARK) },
        uApron: { value: new THREE.Color(APRON_COLOR) },
        uSquare: { value: SQUARE },
        uHalfL: { value: HALF_LENGTH },
        uHalfW: { value: HALF_WIDTH },
      },
      vertexShader: `
        varying vec3 vWorld;
        void main() {
          vec4 world = modelMatrix * vec4(position, 1.0);
          vWorld = world.xyz;
          gl_Position = projectionMatrix * viewMatrix * world;
        }
      `,
      fragmentShader: `
        uniform vec3 uLight;
        uniform vec3 uDark;
        uniform vec3 uApron;
        uniform float uSquare;
        uniform float uHalfL;
        uniform float uHalfW;
        varying vec3 vWorld;
        void main() {
          vec3 color;
          if (abs(vWorld.x) > uHalfL || abs(vWorld.z) > uHalfW) {
            color = uApron;
          } else {
            float checker = mod(floor(vWorld.x / uSquare) + floor(vWorld.z / uSquare), 2.0);
            color = mix(uDark, uLight, checker);
          }
          gl_FragColor = vec4(color, 1.0);
        }
      `,
    });
    return new THREE.Mesh(geometry, material);
  }

  private makeCraft(color: number): THREE.Group {
    const group = new THREE.Group();
    const body = new THREE.MeshStandardMaterial({
      color,
      roughness: 0.4,
      metalness: 0.12,
      flatShading: true,
    });
    const padMat = new THREE.MeshStandardMaterial({
      color: 0x1a1220,
      roughness: 0.5,
      metalness: 0.22,
      flatShading: true,
    });
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(1.26, 1.32, 0.2, 18), padMat);
    pad.position.y = 0.12;
    const hull = new THREE.Mesh(this.makeRotofoilHull(), body);
    const visorShade = new THREE.Color(color).lerp(new THREE.Color(0xffffff), 0.42);
    const visor = new THREE.Mesh(
      new THREE.BoxGeometry(1.05, 0.42, 0.07),
      new THREE.MeshStandardMaterial({
        color: visorShade,
        emissive: color,
        emissiveIntensity: 0.35,
        roughness: 0.28,
        metalness: 0.04,
        flatShading: true,
      }),
    );
    visor.name = "visor";
    visor.position.set(0, 0.78, 0.62);
    visor.rotation.x = -0.62;
    group.add(pad, hull, visor);
    return group;
  }

  private makeRotofoilHull(): THREE.BufferGeometry {
    const geometry = new THREE.ConeGeometry(1.52, 1.18, 4, 1);
    geometry.rotateY(Math.PI / 4);
    const position = geometry.getAttribute("position");
    const halfHeight = 0.59;
    const lean = 0.22;
    for (let i = 0; i < position.count; i += 1) {
      const t = (position.getY(i) + halfHeight) / (halfHeight * 2);
      position.setZ(i, position.getZ(i) + t * lean);
      position.setX(i, position.getX(i) * 1.08);
    }
    position.needsUpdate = true;
    geometry.computeVertexNormals();
    geometry.translate(0, 0.79, -0.04);
    return geometry;
  }

  private makeGoal(): THREE.Group {
    const group = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({
      color: PLAYER_COLORS[0],
      emissive: PLAYER_COLORS[0],
      emissiveIntensity: 0.85,
      roughness: 0.2,
    });
    const left = new THREE.Mesh(new THREE.CylinderGeometry(GOAL_POST_RADIUS * 1.35, GOAL_POST_RADIUS * 1.35, GOAL_HEIGHT, 16), mat);
    const right = left.clone();
    right.material = mat.clone();
    left.name = "left";
    right.name = "right";
    group.add(left, right);
    return group;
  }
}

function goalFadeAmount(timeSec: number): number {
  const cycle = GOAL_FADE_STEP * 2;
  const t = ((timeSec % cycle) + cycle) % cycle;
  return t < GOAL_FADE_STEP ? t / GOAL_FADE_STEP : 1 - (t - GOAL_FADE_STEP) / GOAL_FADE_STEP;
}
