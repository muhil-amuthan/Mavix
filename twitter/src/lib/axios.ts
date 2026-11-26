// src/lib/axios.ts
// Central axios instance used by all components.
// Automatically attaches the signed-in Firebase ID token to protected requests.
import axios from "axios";
import { auth } from "@/context/firebase";

const API_BASE =
  process.env.NEXT_PUBLIC_BACKEND_URL || "http://localhost:5001";

const axiosInstance = axios.create({
  baseURL: API_BASE,
  withCredentials: true,
});

axiosInstance.interceptors.request.use(async (config) => {
  try {
    const currentUser = auth.currentUser;
    if (currentUser && !config.headers?.Authorization) {
      const idToken = await currentUser.getIdToken();
      config.headers = config.headers || {};
      config.headers.Authorization = `Bearer ${idToken}`;
    }
  } catch {
    // Proceed without token if Firebase user is not initialized yet
  }
  return config;
});

export default axiosInstance;
