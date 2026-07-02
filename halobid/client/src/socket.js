import { io } from "socket.io-client";
import { API_URL } from "./api";
let socket;
export function getSocket() {
  if (!socket) {
    socket = io(API_URL, { auth: { token: localStorage.getItem("halobid_token") } });
  }
  return socket;
}
export function resetSocket() {
  if (socket) { socket.disconnect(); socket = null; }
}
