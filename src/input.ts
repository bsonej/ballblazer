import type { ControlInput, PlayerId } from "../shared/types";
import { EMPTY_INPUT } from "../shared/types";

const keys = new Set<string>();
const touch: ControlInput = { ...EMPTY_INPUT };

export function bindInput(): void {
  window.addEventListener("keydown", (event) => {
    keys.add(event.code);
    if (["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(event.code)) {
      event.preventDefault();
    }
  });
  window.addEventListener("keyup", (event) => {
    keys.delete(event.code);
  });
  bindTouch();
}

export function readLocalInput(player: PlayerId, scheme: "split" | "solo"): ControlInput {
  const pad = readGamepad(player);
  if (scheme === "solo" || player === 0) {
    return merge(merge(keyboardPurple(), touch), pad);
  }
  if (player === 1) {
    return merge(keyboardOrange(), pad);
  }
  return pad;
}

function keyboardPurple(): ControlInput {
  return {
    forward: keys.has("KeyW"),
    back: keys.has("KeyS"),
    left: keys.has("KeyA"),
    right: keys.has("KeyD"),
    fire: keys.has("Space"),
  };
}

function keyboardOrange(): ControlInput {
  return {
    forward: keys.has("ArrowUp"),
    back: keys.has("ArrowDown"),
    left: keys.has("ArrowLeft"),
    right: keys.has("ArrowRight"),
    fire: keys.has("Enter") || keys.has("NumpadEnter") || keys.has("ShiftRight"),
  };
}

function readGamepad(player: PlayerId): ControlInput {
  const pads = navigator.getGamepads?.() ?? [];
  const pad = pads[player];
  if (!pad) {
    return { ...EMPTY_INPUT };
  }
  const ax = pad.axes[0] ?? 0;
  const ay = pad.axes[1] ?? 0;
  return {
    forward: ay < -0.35 || Boolean(pad.buttons[12]?.pressed),
    back: ay > 0.35 || Boolean(pad.buttons[13]?.pressed),
    left: ax < -0.35 || Boolean(pad.buttons[14]?.pressed),
    right: ax > 0.35 || Boolean(pad.buttons[15]?.pressed),
    fire: Boolean(pad.buttons[0]?.pressed || pad.buttons[1]?.pressed || pad.buttons[7]?.pressed),
  };
}

function merge(a: ControlInput, b: ControlInput): ControlInput {
  return {
    forward: a.forward || b.forward,
    back: a.back || b.back,
    left: a.left || b.left,
    right: a.right || b.right,
    fire: a.fire || b.fire,
  };
}

function bindTouch(): void {
  const stick = document.getElementById("stick");
  const knob = document.getElementById("knob");
  const fire = document.getElementById("fire-btn");
  if (!stick || !knob || !fire) {
    return;
  }

  const setKnob = (x: number, y: number) => {
    knob.style.left = `${39 + x * 36}px`;
    knob.style.top = `${39 + y * 36}px`;
  };

  const updateStick = (event: PointerEvent) => {
    const rect = stick.getBoundingClientRect();
    const x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    const y = ((event.clientY - rect.top) / rect.height) * 2 - 1;
    const mag = Math.hypot(x, y) || 1;
    const nx = mag > 1 ? x / mag : x;
    const ny = mag > 1 ? y / mag : y;
    setKnob(nx, ny);
    touch.left = nx < -0.3;
    touch.right = nx > 0.3;
    touch.forward = ny < -0.3;
    touch.back = ny > 0.3;
  };

  const clearStick = () => {
    setKnob(0, 0);
    touch.left = false;
    touch.right = false;
    touch.forward = false;
    touch.back = false;
  };

  stick.addEventListener("pointerdown", (event) => {
    stick.setPointerCapture(event.pointerId);
    updateStick(event);
  });
  stick.addEventListener("pointermove", (event) => {
    if (stick.hasPointerCapture(event.pointerId)) {
      updateStick(event);
    }
  });
  stick.addEventListener("pointerup", clearStick);
  stick.addEventListener("pointercancel", clearStick);

  fire.addEventListener("pointerdown", () => {
    touch.fire = true;
  });
  fire.addEventListener("pointerup", () => {
    touch.fire = false;
  });
  fire.addEventListener("pointercancel", () => {
    touch.fire = false;
  });
}
