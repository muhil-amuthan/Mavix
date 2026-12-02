"use client";

const KEYWORDS = ["cricket", "science"];
const STORAGE_KEY = "mavix-notified-tweet-ids";
const PERMISSION_ASKED_KEY = "mavix-notif-permission-requested";
const MAX_STORED_IDS = 250;

const sessionNotifiedIds = new Set<string>();

export function containsTrackedKeyword(text: string): boolean {
  const lower = String(text || "").toLowerCase();
  return KEYWORDS.some((k) => lower.includes(k));
}

export function isBrowserNotificationSupported(): boolean {
  return typeof window !== "undefined" && "Notification" in window;
}

export function getBrowserNotificationPermission():
  | NotificationPermission
  | "unsupported" {
  if (!isBrowserNotificationSupported()) return "unsupported";
  return Notification.permission;
}

function getPersistedNotifiedIds(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function hasTweetBeenNotified(tweetId: string): boolean {
  if (!tweetId) return false;
  if (sessionNotifiedIds.has(tweetId)) return true;
  return getPersistedNotifiedIds().includes(tweetId);
}

export function markTweetAsNotified(tweetId: string): void {
  if (!tweetId) return;
  sessionNotifiedIds.add(tweetId);
  if (typeof window === "undefined") return;
  try {
    const existing = getPersistedNotifiedIds().filter((id) => id !== tweetId);
    existing.push(tweetId);
    const trimmed = existing.slice(-MAX_STORED_IDS);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(trimmed));
  } catch {
    // Ignore storage quota errors
  }
}

/**
 * Requests notification permission gracefully without nagging repeatedly.
 * Pass `explicitUserAction: true` when triggered by an explicit toggle/button click.
 */
export async function requestNotificationPermissionOnce(
  explicitUserAction = false
): Promise<NotificationPermission | "unsupported"> {
  if (!isBrowserNotificationSupported()) return "unsupported";

  if (Notification.permission !== "default") {
    return Notification.permission;
  }

  if (!explicitUserAction) {
    try {
      if (localStorage.getItem(PERMISSION_ASKED_KEY) === "1") {
        return Notification.permission;
      }
      localStorage.setItem(PERMISSION_ASKED_KEY, "1");
    } catch {
      // Ignore storage errors
    }
  }

  try {
    return await Notification.requestPermission();
  } catch {
    return Notification.permission;
  }
}

export interface NotifiableTweet {
  _id: string;
  content: string;
  author?: {
    username?: string;
    displayName?: string;
    avatar?: string;
  };
}

/**
 * Triggers a native browser notification for a newly created/received tweet
 * if it matches "cricket" or "science" (case-insensitive), the user has enabled
 * notifications, browser permission is granted, and the tweet hasn't been notified yet.
 */
export function notifyKeywordTweet(
  tweet: NotifiableTweet | null | undefined,
  userNotificationsEnabled?: boolean,
  titlePrefix = "Important Tweet"
): boolean {
  if (!userNotificationsEnabled) return false;
  if (!isBrowserNotificationSupported()) return false;
  if (Notification.permission !== "granted") return false;
  if (!tweet?._id || !tweet?.content) return false;
  if (!containsTrackedKeyword(tweet.content)) return false;
  if (hasTweetBeenNotified(tweet._id)) return false;

  markTweetAsNotified(tweet._id);

  const authorHandle = tweet.author?.username
    ? `@${tweet.author.username}`
    : tweet.author?.displayName || "Mavix";

  try {
    new Notification(`${titlePrefix} · ${authorHandle}`, {
      body: tweet.content, // Complete tweet content
      tag: `mavix-tweet-${tweet._id}`,
      icon: "/mavix-icon.svg",
    });
    return true;
  } catch {
    return false;
  }
}
