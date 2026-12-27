import type { ControlInput, PlayerId } from "../shared/types";
import { EMPTY_INPUT } from "../shared/types";
import { isMobileDevice } from "./device";

const keys = new Set<string>();
const touch: ControlInput = { ...EMPTY_INPUT };
const mouseMove: ControlInput = { ...EMPTY_INPUT };
let mousePlayActive = false;
let mouseFireHeld = false;
let mouseFirePulse = false;
let mouseDrag: { id: number; x: number; y: number; moved: boolean } | null = null;

export function bindInput(): void {
  window.addEventListener("keydown", (event) => {
    rememberKey(event, true);
    if (["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(event.code) || event.key.startsWith("Arrow")) {
      event.preventDefault();
    }
  });
  window.addEventListener("keyup", (event) => {
    rememberKey(event, false);
  });
  window.addEventListener("blur", () => {
    clearKeys();
    clearMouse();
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      clearKeys();
      clearMouse();
    }
  });
  bindTouch();
  bindMouse();
  bindZoomGuards();
}

export function setMousePlayActive(active: boolean): void {
  mousePlayActive = active && !isMobileDevice();
  if (!mousePlayActive) {
    clearMouse();
  }
}

export function readLocalInput(player: PlayerId, scheme: "split" | "solo"): ControlInput {
  const mobile = isMobileDevice();
  if (scheme === "solo") {
    if (mobile) {
      return merge(merge(touch, readAnyGamepad()), merge(keyboardPurple(), keyboardOrange()));
    }
    return merge(merge(merge(keyboardPurple(), keyboardOrange()), readMouse()), readAnyGamepad());
  }
  const pad = readGamepad(player);
  if (player === 0) {
    const keys = keyboardPurple();
    return mobile ? merge(merge(keys, touch), pad) : merge(keys, pad);
  }
  if (player === 1) {
    return merge(keyboardOrange(), pad);
  }
  return pad;
}

function rememberKey(event: KeyboardEvent, down: boolean): void {
  for (const token of keyTokens(event)) {
    if (down) {
      keys.add(token);
    } else {
      keys.delete(token);
    }
  }
}

function keyTokens(event: KeyboardEvent): string[] {
  const tokens = new Set<string>();
  if (event.code) {
    tokens.add(event.code);
  }
  if (event.key) {
    tokens.add(event.key);
    if (event.key.length === 1) {
      tokens.add(event.key.toLowerCase());
      tokens.add(event.key.toUpperCase());
    }
  }
  return [...tokens];
}

function clearKeys(): void {
  keys.clear();
}

function held(...tokens: string[]): boolean {
  return tokens.some((token) => keys.has(token));
}

function keyboardPurple(): ControlInput {
  return {
    forward: held("KeyW", "w", "W"),
    back: held("KeyS", "s", "S"),
    left: held("KeyA", "a", "A"),
    right: held("KeyD", "d", "D"),
    fire: held("Space", " "),
  };
}

function keyboardOrange(): ControlInput {
  return {
    forward: held("ArrowUp"),
    back: held("ArrowDown"),
    left: held("ArrowLeft"),
    right: held("ArrowRight"),
    fire: held("Enter", "NumpadEnter", "ShiftRight"),
  };
}

function readGamepad(player: PlayerId): ControlInput {
  const pads = navigator.getGamepads?.() ?? [];
  return readPad(pads[player] ?? null);
}

function readAnyGamepad(): ControlInput {
  const pads = navigator.getGamepads?.() ?? [];
  for (const pad of pads) {
    if (pad) {
      return readPad(pad);
    }
  }
  return { ...EMPTY_INPUT };
}

function readPad(pad: Gamepad | null): ControlInput {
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

function readMouse(): ControlInput {
  if (!mousePlayActive) {
    return { ...EMPTY_INPUT };
  }
  const fire = mouseFireHeld || mouseFirePulse;
  mouseFirePulse = false;
  return {
    forward: mouseMove.forward,
    back: mouseMove.back,
    left: mouseMove.left,
    right: mouseMove.right,
    fire,
  };
}

function bindMouse(): void {
  window.addEventListener("contextmenu", (event) => {
    if (mousePlayActive) {
      event.preventDefault();
    }
  });
  window.addEventListener("pointerdown", (event) => {
    if (!mousePlayActive || event.pointerType !== "mouse" || isUiTarget(event)) {
      return;
    }
    if (event.button === 2) {
      mouseFireHeld = true;
      return;
    }
    if (event.button !== 0) {
      return;
    }
    mouseDrag = { id: event.pointerId, x: event.clientX, y: event.clientY, moved: false };
  });
  window.addEventListener("pointermove", (event) => {
    if (!mouseDrag || event.pointerId !== mouseDrag.id) {
      return;
    }
    updateMouseDrag(event.clientX, event.clientY);
  });
  window.addEventListener("pointerup", (event) => {
    if (event.pointerType !== "mouse") {
      return;
    }
    if (event.button === 2) {
      mouseFireHeld = false;
    }
    if (mouseDrag && event.pointerId === mouseDrag.id) {
      if (!mouseDrag.moved) {
        mouseFirePulse = true;
      }
      clearMouseMove();
    }
  });
  window.addEventListener("pointercancel", () => {
    clearMouse();
  });
}

function updateMouseDrag(x: number, y: number): void {
  if (!mouseDrag) {
    return;
  }
  const dx = x - mouseDrag.x;
  const dy = y - mouseDrag.y;
  const mag = Math.hypot(dx, dy);
  if (mag > 10) {
    mouseDrag.moved = true;
  }
  const nx = mag > 0 ? dx / Math.max(mag, 48) : 0;
  const ny = mag > 0 ? dy / Math.max(mag, 48) : 0;
  mouseMove.left = nx < -0.3;
  mouseMove.right = nx > 0.3;
  mouseMove.forward = ny < -0.3;
  mouseMove.back = ny > 0.3;
}

function clearMouseMove(): void {
  mouseDrag = null;
  mouseMove.forward = false;
  mouseMove.back = false;
  mouseMove.left = false;
  mouseMove.right = false;
}

function clearMouse(): void {
  clearMouseMove();
  mouseFireHeld = false;
  mouseFirePulse = false;
}

function isUiTarget(event: PointerEvent): boolean {
  const target = event.target;
  return target instanceof Element && Boolean(target.closest(".panel, button, input, select, a, label"));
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

  let stickPointer: number | null = null;

  stick.addEventListener("pointerdown", (event) => {
    if (!isMobileDevice() || event.pointerType === "mouse") {
      return;
    }
    event.preventDefault();
    stickPointer = event.pointerId;
    try {
      stick.setPointerCapture(event.pointerId);
    } catch {
      // Synthetic or already-released pointers can reject capture.
    }
    updateStick(event);
  });
  stick.addEventListener("pointermove", (event) => {
    if (stickPointer === event.pointerId || stick.hasPointerCapture(event.pointerId)) {
      updateStick(event);
    }
  });
  const endStick = () => {
    stickPointer = null;
    clearStick();
  };
  stick.addEventListener("pointerup", endStick);
  stick.addEventListener("pointercancel", endStick);
  stick.addEventListener("contextmenu", (event) => {
    event.preventDefault();
  });
  fire.addEventListener("contextmenu", (event) => {
    event.preventDefault();
  });

  fire.addEventListener("pointerdown", (event) => {
    if (!isMobileDevice() || event.pointerType === "mouse") {
      return;
    }
    event.preventDefault();
    touch.fire = true;
  });
  fire.addEventListener("pointerup", (event) => {
    event.preventDefault();
    touch.fire = false;
  });
  fire.addEventListener("pointercancel", () => {
    touch.fire = false;
  });
}

function bindZoomGuards(): void {
  const blockGesture = (event: Event) => {
    event.preventDefault();
  };
  document.addEventListener("gesturestart", blockGesture);
  document.addEventListener("gesturechange", blockGesture);
  document.addEventListener("gestureend", blockGesture);
  document.addEventListener(
    "dblclick",
    (event) => {
      event.preventDefault();
    },
    { passive: false },
  );
  document.addEventListener("selectstart", (event) => {
    if (isEditableTarget(event.target)) {
      return;
    }
    event.preventDefault();
  });
  document.addEventListener("contextmenu", (event) => {
    if (isEditableTarget(event.target)) {
      return;
    }
    const target = event.target;
    if (target instanceof Element && target.closest("#touch, #view, #hud, #app")) {
      event.preventDefault();
    }
  });
}

function isEditableTarget(target: EventTarget | null): boolean {
  return target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement;
}
