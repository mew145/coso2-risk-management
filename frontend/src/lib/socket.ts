import { io, type Socket } from 'socket.io-client';

// Default mismo origen: /socket.io lo proxya Vite (dev) o nginx (prod).
const WS_URL = (import.meta.env.VITE_WS_URL as string | undefined) || window.location.origin;

let socket: Socket | null = null;

export function getSocket(): Socket {
  if (!socket) {
    socket = io(WS_URL, {
      autoConnect: false,
      auth: (cb) => {
        cb({ token: localStorage.getItem('accessToken') });
      },
    });
  }
  return socket;
}

export function connectSocket(): void {
  getSocket().connect();
}

export function disconnectSocket(): void {
  socket?.disconnect();
  socket = null;
}
