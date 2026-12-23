import type { ClientMessage, ServerMessage } from "../shared/protocol";

export class NetClient {
  private ws: WebSocket | null = null;
  onMessage: (msg: ServerMessage) => void = () => undefined;
  onClose: () => void = () => undefined;

  connect(): Promise<void> {
    this.close();
    const proto = location.protocol === "https:" ? "wss" : "ws";
    const url = `${proto}://${location.host}/ws`;
    this.ws = new WebSocket(url);
    return new Promise((resolve, reject) => {
      if (!this.ws) {
        reject(new Error("No socket"));
        return;
      }
      this.ws.addEventListener("open", () => resolve());
      this.ws.addEventListener("error", () => reject(new Error("Could not reach the Grid server")));
      this.ws.addEventListener("message", (event) => {
        this.onMessage(JSON.parse(String(event.data)) as ServerMessage);
      });
      this.ws.addEventListener("close", () => this.onClose());
    });
  }

  send(msg: ClientMessage): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(msg));
    }
  }

  close(): void {
    this.ws?.close();
    this.ws = null;
  }
}
