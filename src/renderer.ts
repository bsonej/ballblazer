import * as THREE from "three";
import {
  APRON_COLOR,
  BALL_HEIGHT,
  BALL_RADIUS,
  BALL_YELLOW,
  CRAFT_HEIGHT,
  FIELD_DARK,
  FIELD_LIGHT,
  GOAL_HEIGHT,
  GOAL_POST_RADIUS,
  HALF_LENGTH,
  HALF_WIDTH,
  PLAYER_COLORS,
  SKY_COLOR,
  SQUARE,
} from "../shared/constants";
import { facingVector } from "../shared/simulation";
import type { GameState, PlayerId } from "../shared/types";

interface ViewSlot {
  camera: THREE.PerspectiveCamera;
  player: PlayerId;
}

export class GridRenderer {
  readonly canvas: HTMLCanvasElement;
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private cameras: [THREE.PerspectiveCamera, THREE.PerspectiveCamera];
  private crafts: [THREE.Group, THREE.Group];
  private ball: THREE.Mesh;
  private ballGlow: THREE.Mesh;
  private goals: THREE.Group[] = [];
  private field: THREE.Mesh;
  private flash = 0;
  private flashColor = new THREE.Color(0xffffff);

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

    this.crafts = [this.makeCraft(PLAYER_COLORS[0]), this.makeCraft(PLAYER_COLORS[1])];
    this.scene.add(this.crafts[0], this.crafts[1]);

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

    this.goals = [this.makeGoal(), this.makeGoal()];
    this.scene.add(this.goals[0]!, this.goals[1]!);

    this.cameras = [this.makeCamera(), this.makeCamera()];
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

    if (this.flash > 0) {
      this.renderer.setClearColor(this.flashColor, 1);
      this.flash -= 0.045;
    } else {
      this.renderer.setClearColor(SKY_COLOR, 1);
    }

    if (!split) {
      const player = views[0] ?? 0;
      this.prepareView(state, player, width / height);
      this.renderer.setViewport(0, 0, width, height);
      this.renderer.setScissor(0, 0, width, height);
      this.renderer.render(this.scene, this.cameras[player]);
      this.renderer.setScissorTest(false);
      return;
    }

    const hud = Math.max(54, Math.round(height * 0.08));
    const viewH = Math.floor((height - hud) / 2);
    const slots: ViewSlot[] = [
      { camera: this.cameras[0], player: 0 },
      { camera: this.cameras[1], player: 1 },
    ];

    this.prepareView(state, 0, width / viewH);
    this.renderer.setViewport(0, viewH + hud, width, viewH);
    this.renderer.setScissor(0, viewH + hud, width, viewH);
    this.renderer.render(this.scene, slots[0]!.camera);

    this.prepareView(state, 1, width / viewH);
    this.renderer.setViewport(0, 0, width, viewH);
    this.renderer.setScissor(0, 0, width, viewH);
    this.renderer.render(this.scene, slots[1]!.camera);

    this.renderer.setScissorTest(false);
  }

  pulseGoal(player: PlayerId): void {
    this.flash = 1;
    this.flashColor.set(PLAYER_COLORS[player]);
  }

  private prepareView(state: GameState, player: PlayerId, aspect: number): void {
    const craft = state.crafts[player];
    const camera = this.cameras[player];
    const facing = facingVector(craft.facing);
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
    camera.position.set(craft.x, CRAFT_HEIGHT + 0.15, craft.z);
    camera.lookAt(craft.x + facing.x * 24, CRAFT_HEIGHT + 0.15, craft.z + facing.z * 24);
    camera.updateMatrixWorld();

    this.crafts[0].visible = player !== 0;
    this.crafts[1].visible = player !== 1;

    this.crafts[0].position.y = 0.15;
    this.crafts[1].position.y = 0.15;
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
    for (const id of [0, 1] as PlayerId[]) {
      const craft = state.crafts[id];
      const mesh = this.crafts[id];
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
    const color = held === null ? BALL_YELLOW : PLAYER_COLORS[held];
    ballMat.color.set(color);
    ballMat.emissive.set(color);
    glowMat.color.set(color);

    this.placeGoal(this.goals[0]!, -HALF_LENGTH, state.goals[0].z, state.goals[0].width);
    this.placeGoal(this.goals[1]!, HALF_LENGTH, state.goals[1].z, state.goals[1].width);
  }

  private placeGoal(group: THREE.Group, x: number, z: number, width: number): void {
    const left = group.getObjectByName("left")!;
    const right = group.getObjectByName("right")!;
    left.position.set(x, GOAL_HEIGHT / 2, z - width / 2);
    right.position.set(x, GOAL_HEIGHT / 2, z + width / 2);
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
      roughness: 0.35,
      metalness: 0.25,
    });
    const dark = new THREE.MeshStandardMaterial({
      color: 0x1a1020,
      roughness: 0.4,
      metalness: 0.4,
    });
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(1.25, 1.35, 0.28, 32), dark);
    pad.position.y = 0.2;
    const hull = new THREE.Mesh(new THREE.SphereGeometry(1.05, 32, 20, 0, Math.PI * 2, 0, Math.PI / 1.7), body);
    hull.position.y = 0.42;
    hull.scale.set(1.15, 0.72, 1.15);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1.18, 0.08, 10, 32), body);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.38;
    const visor = new THREE.Mesh(
      new THREE.SphereGeometry(0.42, 24, 16),
      new THREE.MeshStandardMaterial({
        color: 0xf4fbff,
        emissive: color,
        emissiveIntensity: 0.35,
        roughness: 0.15,
        metalness: 0.2,
      }),
    );
    visor.name = "visor";
    visor.position.set(0, 0.95, 0.38);
    visor.scale.set(1.15, 0.7, 0.8);
    group.add(pad, hull, ring, visor);
    return group;
  }

  private makeGoal(): THREE.Group {
    const group = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({
      color: 0xf4f7ff,
      emissive: 0xb9d7ff,
      emissiveIntensity: 0.85,
      roughness: 0.2,
    });
    const left = new THREE.Mesh(new THREE.CylinderGeometry(GOAL_POST_RADIUS * 1.35, GOAL_POST_RADIUS * 1.35, GOAL_HEIGHT, 16), mat);
    const right = left.clone();
    left.name = "left";
    right.name = "right";
    group.add(left, right);
    return group;
  }
}
