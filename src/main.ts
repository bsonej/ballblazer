import "./style.css";
import { droidInput, resetDroids } from "../shared/ai";
import { TICK_DT } from "../shared/constants";
import { buzzStrength, createMatch, stepMatch } from "../shared/simulation";
import type { GameState, MatchConfig, PlayerId } from "../shared/types";
import { EMPTY_INPUT } from "../shared/types";
import { GameAudio } from "./audio";
import { randomGalaxyCupFinal } from "./galaxies";
import { Hud } from "./hud";
import { applyDeviceClass, isMobileDevice } from "./device";
import { bindInput, readLocalInput, setMousePlayActive } from "./input";
import { NetClient } from "./net";
import { GridRenderer } from "./renderer";
import { GAME_VERSION } from "./version";

type Mode = "menu" | "local" | "online";

const view = document.getElementById("view") as HTMLCanvasElement;
const hudCanvas = document.getElementById("hud") as HTMLCanvasElement;
const menu = document.getElementById("menu")!;
const onlinePanel = document.getElementById("online")!;
const lobby = document.getElementById("lobby")!;
const result = document.getElementById("result")!;
const statusEl = document.getElementById("status")!;
const onlineStatusEl = document.getElementById("online-status")!;
const touch = document.getElementById("touch")!;

const renderer = new GridRenderer(view);
const hud = new Hud(hudCanvas);
const audio = new GameAudio();
const net = new NetClient();

let mode: Mode = "menu";
let state: GameState | null = null;
let config: MatchConfig | null = null;
let localPlayer: PlayerId = 0;
let split = true;
let online = false;
let host = false;
let callsigns = ["Purple", "Orange"];
let seq = 0;
let last = performance.now();
let acc = 0;
let resultTimer = 0;
const RESULT_WAIT_MS = 10_000;
let attract: GameState | null = createMatch({
  minutes: 3,
  controllers: ["droid", "droid"],
  droidLevels: [6, 6],
});

const versionEl = document.getElementById("game-version");
if (versionEl) {
  versionEl.textContent = GAME_VERSION;
}

applyDeviceClass();
bindInput();
setHelpText();
showMenu();
window.addEventListener(
  "pointerdown",
  () => {
    void unlockAudio();
  },
  { once: true },
);
requestAnimationFrame(loop);

function loop(now: number): void {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  acc += dt;

  if (mode === "menu" && attract) {
    while (acc >= TICK_DT) {
      stepMatch(attract, [
        droidInput(attract, 0, 6),
        droidInput(attract, 1, 6),
      ]);
      acc -= TICK_DT;
      if (attract.phase === "over") {
        attract = createMatch({
          minutes: 3,
          controllers: ["droid", "droid"],
          droidLevels: [6, 6],
        });
      }
    }
    renderer.render(attract, [0, 1], true);
    hud.draw(attract, true, 0, "", false, false);
  } else if (state && config) {
    if (!online) {
      while (acc >= TICK_DT) {
        const inputs = localInputs();
        stepMatch(state, inputs);
        handleEvents(state);
        acc -= TICK_DT;
      }
    } else {
      acc = 0;
      sendOnlineInput();
    }
    renderer.render(state, split ? [0, 1] : [localPlayer], split);
    hud.draw(state, split, localPlayer);
    audio.setBuzz(buzzStrength(state, localPlayer));
    audio.updateMatch(state, localPlayer);
    if (state.phase === "over") {
      showResult();
    }
  }

  requestAnimationFrame(loop);
}

function localInputs(): typeof EMPTY_INPUT[] {
  if (!config || !state) {
    return [{ ...EMPTY_INPUT }, { ...EMPTY_INPUT }];
  }
  const humans = config.controllers.filter((kind) => kind === "human").length;
  const scheme = humans === 1 ? "solo" : split ? "split" : "solo";
  return config.controllers.map((kind, index) => {
    const id = index as PlayerId;
    if (kind === "droid") {
      return droidInput(state!, id, config!.droidLevels[index] ?? 5);
    }
    return readLocalInput(id, scheme);
  });
}

function sendOnlineInput(): void {
  seq += 1;
  net.send({ type: "input", seq, input: readLocalInput(localPlayer, "solo") });
}

function handleEvents(current: GameState): void {
  for (const event of current.events) {
    if (event.type === "snap" && event.player === localPlayer) audio.snap();
    if (event.type === "capture") audio.capture();
    if (event.type === "shot") audio.shot();
    if (event.type === "steal") audio.steal();
    if (event.type === "lightning") audio.lightning();
    if (event.type === "bounce") audio.bounce();
    if (event.type === "wall") audio.wall();
    if (event.type === "faceoff") audio.faceoff();
    if (event.type === "overtime") audio.overtime();
    if (event.type === "win" && current.winner !== "draw") audio.win();
    if (event.type === "goal" && event.player !== undefined) {
      audio.goal(current.winner !== null);
      renderer.pulseGoal(event.player);
    }
  }
}

async function unlockAudio(): Promise<void> {
  await audio.unlock();
  audio.startMusic();
}

function showMenu(): void {
  clearResultTimer();
  mode = "menu";
  online = false;
  state = null;
  menu.classList.remove("hidden");
  onlinePanel.classList.add("hidden");
  lobby.classList.add("hidden");
  result.classList.add("hidden");
  touch.classList.add("hidden");
  setMousePlayActive(false);
  net.send({ type: "leave" });
  setStatus("");
  setCupTitle();
  audio.stopMatchAudio();
  audio.startMusic(true);
}

function setCupTitle(): void {
  const tag = document.getElementById("cup-title");
  if (tag) {
    tag.textContent = randomGalaxyCupFinal();
  }
}

function clearResultTimer(): void {
  if (resultTimer) {
    window.clearTimeout(resultTimer);
    resultTimer = 0;
  }
}

function startLocal(next: MatchConfig, useSplit: boolean): void {
  resetDroids();
  config = next;
  state = createMatch(next);
  mode = "local";
  online = false;
  split = useSplit;
  localPlayer = 0;
  menu.classList.add("hidden");
  onlinePanel.classList.add("hidden");
  result.classList.add("hidden");
  setTouchVisible(humanCount(next) === 1);
  setMousePlayActive(humanCount(next) === 1);
  clearResultTimer();
  setCupTitle();
  blurActiveControl();
  audio.stopMusic();
  audio.gameStart();
}

function startOnline(next: MatchConfig, playerId: PlayerId, names: string[] = callsigns): void {
  config = next;
  state = createMatch(next);
  mode = "online";
  online = true;
  split = true;
  localPlayer = playerId;
  callsigns = names.length >= 2 ? names : callsigns;
  menu.classList.add("hidden");
  onlinePanel.classList.add("hidden");
  lobby.classList.add("hidden");
  result.classList.add("hidden");
  setTouchVisible(true);
  setMousePlayActive(true);
  clearResultTimer();
  setCupTitle();
  blurActiveControl();
  audio.stopMusic();
  audio.gameStart();
}

function showResult(): void {
  if (!state || !result.classList.contains("hidden")) {
    return;
  }
  const title = document.getElementById("result-title")!;
  const score = document.getElementById("result-score")!;
  if (state.winner === 0) title.textContent = "Purple wins";
  else if (state.winner === 1) title.textContent = "Orange wins";
  else if (state.winner === 2) title.textContent = "Cyan wins";
  else if (state.winner === 3) title.textContent = "Lime wins";
  else if (state.winner === "draw") title.textContent = "Draw";
  else title.textContent = "Match over";
  score.textContent = state.scores.join("  —  ");
  result.classList.remove("hidden");
  setMousePlayActive(false);
  audio.stopMatchAudio();
  audio.startMusic();
  clearResultTimer();
  resultTimer = window.setTimeout(() => {
    resultTimer = 0;
    showMenu();
  }, RESULT_WAIT_MS);
}

function minutes(): number {
  return Number((document.getElementById("minutes") as HTMLSelectElement).value);
}

function droidLevel(): number {
  return Number((document.getElementById("droid") as HTMLSelectElement).value);
}

function humanCount(next: MatchConfig): number {
  return next.controllers.filter((kind) => kind === "human").length;
}

function setTouchVisible(visible: boolean): void {
  touch.classList.toggle("hidden", !visible || !isMobileDevice());
}

function setHelpText(): void {
  const help = document.querySelector(".help");
  if (!help) {
    return;
  }
  help.innerHTML = isMobileDevice()
    ? "Phones and tablets use touch or a gamepad.<br />Fire shoots or steals the Plasmorb."
    : "Purple: WASD + Space &nbsp;·&nbsp; Orange: Arrows + Enter<br />Computers use keyboard, mouse, or a gamepad. Drag the mouse to move, click to fire.";
}

function blurActiveControl(): void {
  const active = document.activeElement;
  if (active instanceof HTMLElement) {
    active.blur();
  }
}

function callsign(): string {
  return (document.getElementById("name") as HTMLInputElement).value;
}

function setStatus(text: string): void {
  statusEl.textContent = text;
  onlineStatusEl.textContent = text;
}

function showOnline(): void {
  menu.classList.add("hidden");
  onlinePanel.classList.remove("hidden");
  lobby.classList.add("hidden");
  result.classList.add("hidden");
  setStatus("");
}

document.getElementById("btn-droid")!.addEventListener("click", async () => {
  await unlockAudio();
  startLocal(
    {
      minutes: minutes(),
      controllers: ["human", "droid"],
      droidLevels: [droidLevel(), droidLevel()],
    },
    true,
  );
});

document.getElementById("btn-local")!.addEventListener("click", async () => {
  await unlockAudio();
  startLocal(
    {
      minutes: minutes(),
      controllers: ["human", "human"],
      droidLevels: [5, 5],
    },
    true,
  );
});

document.getElementById("btn-demo")!.addEventListener("click", async () => {
  await unlockAudio();
  startLocal(
    {
      minutes: minutes(),
      controllers: ["droid", "droid"],
      droidLevels: [droidLevel(), Math.max(1, droidLevel() - 1)],
    },
    true,
  );
});

document.getElementById("btn-four")!.addEventListener("click", async () => {
  await unlockAudio();
  startLocal(
    {
      minutes: minutes(),
      controllers: ["human", "droid", "droid", "droid"],
      droidLevels: [droidLevel(), droidLevel(), droidLevel(), droidLevel()],
    },
    true,
  );
});

document.getElementById("btn-demo4")!.addEventListener("click", async () => {
  await unlockAudio();
  startLocal(
    {
      minutes: minutes(),
      controllers: ["droid", "droid", "droid", "droid"],
      droidLevels: [droidLevel(), droidLevel(), Math.max(1, droidLevel() - 1), Math.max(1, droidLevel() - 1)],
    },
    true,
  );
});

document.getElementById("btn-online")!.addEventListener("click", async () => {
  await unlockAudio();
  showOnline();
});

document.getElementById("btn-online-back")!.addEventListener("click", () => {
  showMenu();
});

document.getElementById("btn-quick")!.addEventListener("click", async () => {
  await unlockAudio();
  await ensureNet();
  net.send({ type: "quick", name: callsign(), minutes: minutes() });
  setStatus("Searching the ethercast for an opponent...");
});

document.getElementById("btn-create")!.addEventListener("click", async () => {
  await unlockAudio();
  await ensureNet();
  net.send({ type: "create", name: callsign(), minutes: minutes() });
});

document.getElementById("btn-join")!.addEventListener("click", async () => {
  await unlockAudio();
  await ensureNet();
  const room = (document.getElementById("room") as HTMLInputElement).value;
  net.send({ type: "join", name: callsign(), room });
});

document.getElementById("btn-start")!.addEventListener("click", () => {
  net.send({ type: "start" });
});

document.getElementById("btn-lobby-leave")!.addEventListener("click", () => {
  net.send({ type: "leave" });
  showMenu();
});

document.getElementById("btn-again")!.addEventListener("click", () => {
  clearResultTimer();
  result.classList.add("hidden");
  if (online) {
    net.send({ type: "rematch" });
    setMousePlayActive(true);
    return;
  }
  if (config) {
    startLocal(config, split);
  }
});

document.getElementById("btn-menu")!.addEventListener("click", () => {
  showMenu();
});

window.addEventListener("keydown", (event) => {
  if (event.code === "KeyM") {
    audio.setMuted(!audio.muted);
  }
  if (event.code === "Escape") {
    showMenu();
    audio.startMusic();
  }
});

async function ensureNet(): Promise<void> {
  net.onMessage = (msg) => {
    if (msg.type === "welcome") {
      host = msg.host;
      localPlayer = msg.playerId;
      menu.classList.add("hidden");
      onlinePanel.classList.add("hidden");
      lobby.classList.remove("hidden");
      (document.getElementById("lobby-title") as HTMLElement).textContent = `Room ${msg.room}`;
    } else if (msg.type === "lobby") {
      callsigns = msg.players.length >= 2 ? msg.players : [msg.players[0] ?? callsign(), "Orange"];
      (document.getElementById("lobby-players") as HTMLElement).textContent =
        msg.players.join("  vs  ") +
        (msg.players.length < 2
          ? "  · waiting for opponent"
          : msg.host
            ? ""
            : "  · waiting for host to start");
      document.getElementById("btn-start")!.classList.toggle("hidden", !msg.host || msg.players.length < 2);
    } else if (msg.type === "queued") {
      setStatus("Waiting in the quick-match queue...");
    } else if (msg.type === "start") {
      startOnline(msg.config, msg.playerId, msg.names);
    } else if (msg.type === "state") {
      if (state) {
        handleEvents(msg.state);
      }
      state = msg.state;
    } else if (msg.type === "error") {
      setStatus(msg.message);
    } else if (msg.type === "opponentLeft") {
      setStatus("Opponent left the Grid.");
      showMenu();
    }
  };
  net.onClose = () => {
    if (mode === "online") {
      setStatus("Lost connection to the Grid.");
      showMenu();
    }
  };
  try {
    await net.connect();
  } catch (error) {
    setStatus(error instanceof Error ? error.message : "Network error");
    throw error;
  }
}

void host;
