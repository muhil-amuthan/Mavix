// src/lib/axios.ts
// Central axios instance used by all components.
// Automatically attaches Firebase ID token or Mavix Auth token + active session header.
import axios from "axios";
import { auth } from "@/context/firebase";
import { getBackendUrl } from "@/lib/env";

const API_BASE = getBackendUrl();

export const SESSION_TOKEN_KEY = "mavix-session-token";
export const AUTH_TOKEN_KEY = "mavix-auth-token";

const axiosInstance = axios.create({
  baseURL: API_BASE,
  withCredentials: true,
});

axiosInstance.interceptors.request.use(async (config) => {
  config.headers = config.headers || {};

  try {
    if (!config.headers.Authorization) {
      const currentUser = auth.currentUser;
      if (currentUser) {
        const idToken = await currentUser.getIdToken();
        config.headers.Authorization = `Bearer ${idToken}`;
      } else if (typeof window !== "undefined") {
        const mavixAuthToken = localStorage.getItem(AUTH_TOKEN_KEY);
        if (mavixAuthToken) {
          config.headers.Authorization = `Bearer ${mavixAuthToken}`;
        }
      }
    }

    if (typeof window !== "undefined" && !config.headers["x-mavix-session"]) {
      const sessionToken = localStorage.getItem(SESSION_TOKEN_KEY);
      if (sessionToken) {
        config.headers["x-mavix-session"] = sessionToken;
      }
    }
  } catch {
    // Proceed cleanly if auth state is not initialized yet
  }
  return config;
});

axiosInstance.interceptors.response.use(
  (response) => response,
  (error) => {
    const code = error?.response?.data?.code;
    if (
      typeof window !== "undefined" &&
      error?.response?.status === 401 &&
      (code === "SESSION_REVOKED" || code === "SESSION_INVALID")
    ) {
      localStorage.removeItem(SESSION_TOKEN_KEY);
      localStorage.removeItem(AUTH_TOKEN_KEY);
      localStorage.removeItem("twitter-user");
      window.dispatchEvent(new CustomEvent("mavix:session-revoked"));
    }
    return Promise.reject(error);
  }
);

export default axiosInstance;
