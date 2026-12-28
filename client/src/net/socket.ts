import { io, type Socket } from 'socket.io-client';

const SERVER_URL =
  import.meta.env.VITE_SERVER_URL ||
  (typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3001');

export const socket: Socket = io(SERVER_URL, {
  autoConnect: true,
  transports: ['websocket'],
  reconnection: true,
  reconnectionAttempts: Infinity,
  reconnectionDelay: 800,
  reconnectionDelayMax: 4000,
});

export interface AckResponse {
  ok: boolean;
  error?: string;
  [key: string]: unknown;
}

export function emitAck<T extends AckResponse = AckResponse>(
  event: string,
  ...args: unknown[]
): Promise<T> {
  return new Promise((resolve) => {
    socket.emit(event, ...args, (res: T) => {
      resolve(res ?? ({ ok: false, error: 'Aucune réponse du serveur.' } as T));
    });
  });
}

export interface SavedSession {
  roomCode: string;
  playerId: string;
  playerToken: string;
  playerName: string;
}

const SESSION_KEY = 'monopole3d_session_v1';

export function saveSession(session: SavedSession | null): void {
  try {
    if (!session) {
      localStorage.removeItem(SESSION_KEY);
    } else {
      localStorage.setItem(SESSION_KEY, JSON.stringify(session));
    }
  } catch {
    // ignore storage quota errors
  }
}

export function loadSession(): SavedSession | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as SavedSession;
  } catch {
    return null;
  }
}
