import { io } from "socket.io-client";
import { getToken } from "./api.js";

let socket = null;

export function getSocket() {
  if (!socket) {
    socket = io("/", {
      auth: { token: getToken() },
      autoConnect: false,
      transports: ["websocket", "polling"],
    });
    const banned = (detail) => window.dispatchEvent(new CustomEvent("account:banned", { detail }));
    socket.on("account:banned", banned);
    socket.on("connect_error", (e) => e.data?.code === "banned" && banned(e.data));
  }
  return socket;
}

export function connectSocket() {
  const s = getSocket();
  s.auth = { token: getToken() };
  if (!s.connected) s.connect();
  return s;
}

export function disconnectSocket() {
  if (socket) {
    socket.disconnect();
    socket = null;
  }
}
