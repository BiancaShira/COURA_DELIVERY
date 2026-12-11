import { io, Socket } from 'socket.io-client';
import { getStoredToken } from './api';

let socket: Socket | null = null;
let connectedToken: string | null = null;

export function connectSocket(): Socket {
  const token = getStoredToken();
  if (socket && socket.connected && connectedToken === token) {
    return socket;
  }
  if (socket) {
    socket.disconnect();
    socket = null;
  }
  connectedToken = token;
  socket = io('/', {
    auth: { token },
    transports: ['websocket', 'polling'],
  });
  return socket;
}

export function getSocket(): Socket | null {
  const token = getStoredToken();
  if (token && (!socket || connectedToken !== token)) {
    return connectSocket();
  }
  return socket;
}

export function disconnectSocket(): void {
  if (socket) {
    socket.disconnect();
    socket = null;
  }
  connectedToken = null;
}
