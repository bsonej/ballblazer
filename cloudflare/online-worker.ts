import { DurableObject } from "cloudflare:workers";
import { OnlineServer, type OnlineSession } from "../shared/online-server";

export class GameServer extends DurableObject {
  private readonly game = new OnlineServer();

  async fetch(request: Request): Promise<Response> {
    if (request.headers.get("Upgrade") !== "websocket") {
      return new Response("Upgrade required", { status: 426 });
    }

    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    server.accept();

    const session: OnlineSession = this.game.connect({
      send(data) {
        if (server.readyState === WebSocket.OPEN) {
          server.send(data);
        }
      },
      get open() {
        return server.readyState === WebSocket.OPEN;
      },
    });

    server.addEventListener("message", (event) => {
      session.message(readMessage(event.data));
    });
    server.addEventListener("close", () => {
      session.close();
    });
    server.addEventListener("error", () => {
      session.close();
    });

    return new Response(null, { status: 101, webSocket: client });
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === "/ws" || url.pathname.startsWith("/ws")) {
      return env.GAME_SERVER.getByName("grid").fetch(request);
    }
    return new Response("BallBlazer online server", {
      headers: { "content-type": "text/plain; charset=utf-8" },
    });
  },
};

function readMessage(data: string | ArrayBuffer): string {
  return typeof data === "string" ? data : new TextDecoder().decode(data);
}
