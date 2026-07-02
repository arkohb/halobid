import axios from "axios";
export const API_URL = import.meta.env.VITE_API_URL || "http://localhost:8080";
const api = axios.create({ baseURL: API_URL + "/api" });
api.interceptors.request.use((c) => {
  const t = localStorage.getItem("halobid_token");
  if (t) c.headers.Authorization = `Bearer ${t}`;
  return c;
});
export default api;
