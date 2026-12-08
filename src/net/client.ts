import type { ClientMessage, ServerMessage } from './protocol';
import { DEFAULT_PORT } from './protocol';

export function defaultServerUrl(): string {
  // Set VITE_SERVER_URL at build time to point the hosted game at its server.
  const configured = import.meta.env.VITE_SERVER_URL as string | undefined;
  if (configured) return configured;
  const host = window.location.hostname || 'localhost';
  return `ws://${host}:${DEFAULT_PORT}`;
}

/** HTTP base of the same server, used for the shared-worlds API. */
export function httpServerUrl(): string {
  return defaultServerUrl().replace(/^ws/, 'http');
}

/** Thin wrapper over the WebSocket speaking the JSON protocol in `protocol.ts`. */
export class GameClient {
  private socket: WebSocket | null = null;
  onMessage: (message: ServerMessage) => void = () => {};
  onClose: () => void = () => {};

  connect(url: string): Promise<void> {
    return new Promise((resolve, reject) => {
      let socket: WebSocket;
      try {
        socket = new WebSocket(url);
      } catch {
        reject(new Error('Invalid server address.'));
        return;
      }
      this.socket = socket;
      socket.onopen = () => resolve();
      socket.onerror = () => reject(new Error(`Could not reach the server at ${url}.`));
      socket.onmessage = (e) => this.onMessage(JSON.parse(String(e.data)) as ServerMessage);
      socket.onclose = () => this.onClose();
    });
  }

  send(message: ClientMessage): void {
    if (this.socket?.readyState === WebSocket.OPEN) this.socket.send(JSON.stringify(message));
  }

  close(): void {
    const socket = this.socket;
    this.socket = null;
    if (socket) {
      socket.onclose = null;
      socket.close();
    }
  }
}
