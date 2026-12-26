import { createServer } from "node:http";
import { readFileSync, existsSync, statSync } from "node:fs";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { WebSocketServer, type WebSocket } from "ws";
import { OnlineServer } from "../shared/online-server";

const PORT = Number(process.env.PORT ?? 3001);
const ROOT = fileURLToPath(new URL("..", import.meta.url));
const DIST = join(ROOT, "dist");
const game = new OnlineServer();

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".json": "application/json",
  ".map": "application/json",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".mp3": "audio/mpeg",
};

const server = createServer((req, res) => {
  const url = req.url === "/" ? "/index.html" : (req.url ?? "/index.html");
  if (url.startsWith("/ws")) {
    res.writeHead(426);
    res.end("Upgrade required");
    return;
  }
  if (!existsSync(DIST)) {
    res.writeHead(200, { "content-type": "text/plain; charset=utf-8" });
    res.end("BallBlazer server is running. Start the Vite client with npm run dev.");
    return;
  }
  const safe = normalize(url).replace(/^(\.\.[/\\])+/, "");
  let file = join(DIST, safe);
  if (!file.startsWith(DIST) || !existsSync(file) || statSync(file).isDirectory()) {
    file = join(DIST, "index.html");
  }
  const body = readFileSync(file);
  res.writeHead(200, { "content-type": MIME[extname(file)] ?? "application/octet-stream" });
  res.end(body);
});

const wss = new WebSocketServer({ server, path: "/ws" });

wss.on("connection", (ws) => {
  const session = game.connect({
    send(data) {
      if (ws.readyState === ws.OPEN) {
        ws.send(data);
      }
    },
    get open() {
      return ws.readyState === ws.OPEN;
    },
  });

  ws.on("message", (raw) => {
    session.message(String(raw));
  });

  ws.on("close", () => {
    session.close();
  });
});

server.listen(PORT, () => {
  console.log(`BallBlazer server listening on http://localhost:${PORT}`);
});
