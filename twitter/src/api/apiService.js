// src/api/apiService.js
// Centralised API calls — base URL is read from environment variables.
import axios from "axios";

const API_BASE =
  process.env.NEXT_PUBLIC_BACKEND_URL || "http://localhost:5001";

// ───────────────────────── AUTH ──────────────────────────────────────────────

export const registerUser = async (data) => {
  return await axios.post(`${API_BASE}/register`, data, {
    withCredentials: true,
  });
};

export const loginUser = async (data) => {
  return await axios.post(`${API_BASE}/api/auth/login`, data, {
    withCredentials: true,
  });
};

// ───────────────────────── USER ──────────────────────────────────────────────

export const fetchLoggedInUser = async (email) => {
  return await axios.get(`${API_BASE}/loggedinuser`, {
    params: { email },
    withCredentials: true,
  });
};

export const updateUser = async (email, data) => {
  return await axios.patch(`${API_BASE}/userupdate/${email}`, data, {
    withCredentials: true,
  });
};

export const updateNotifications = async (email, enabled) => {
  return await axios.patch(
    `${API_BASE}/user/notifications/${email}`,
    { enabled },
    { withCredentials: true }
  );
};

// ───────────────────────── TWEETS ────────────────────────────────────────────

export const postTweet = async (tweetData) => {
  return await axios.post(`${API_BASE}/post`, tweetData, {
    withCredentials: true,
  });
};

export const fetchTweets = async () => {
  return await axios.get(`${API_BASE}/post`, {
    withCredentials: true,
  });
};

export const likeTweet = async (tweetId, userId) => {
  return await axios.post(
    `${API_BASE}/like/${tweetId}`,
    { userId },
    { withCredentials: true }
  );
};

export const retweet = async (tweetId, userId) => {
  return await axios.post(
    `${API_BASE}/retweet/${tweetId}`,
    { userId },
    { withCredentials: true }
  );
};
