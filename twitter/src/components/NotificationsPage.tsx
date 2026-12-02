"use client";

import React, { useEffect, useState } from "react";
import { Heart, MessageCircle, Repeat2, UserPlus, Check } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Avatar, AvatarFallback, AvatarImage } from "./ui/avatar";
import { Button } from "./ui/button";
import { Card, CardContent } from "./ui/card";
import LoadingSpinner from "./loading-spinner";
import UserBadge from "./UserBadge";
import axiosInstance from "@/lib/axios";

interface NotificationItem {
  _id: string;
  type: "follow" | "like" | "comment" | "retweet";
  read: boolean;
  createdAt: string;
  sender?: {
    _id: string;
    username: string;
    displayName: string;
    avatar: string;
    isVerified?: boolean;
    verifiedBadge?: string;
    subscription?: string;
    hasGoldBadge?: boolean;
  };
  tweet?: {
    _id: string;
    content: string;
  };
  comment?: {
    _id: string;
    content: string;
  };
}

interface NotificationsPageProps {
  onUnreadCountChange?: (count: number) => void;
  onUserClick?: (identifier: string) => void;
}

export default function NotificationsPage({
  onUnreadCountChange,
  onUserClick,
}: NotificationsPageProps) {
  const { t } = useTranslation();
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(true);

  const fetchNotifications = async () => {
    try {
      setLoading(true);
      const res = await axiosInstance.get<{
        notifications: NotificationItem[];
        unreadCount: number;
      }>("/api/notifications");

      setNotifications(res.data.notifications || []);
      const count = res.data.unreadCount ?? 0;
      setUnreadCount(count);
      onUnreadCountChange?.(count);
    } catch (err) {
      console.error("Failed to fetch notifications:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchNotifications();
  }, []);

  const markRead = async (item: NotificationItem) => {
    if (item.read) return;
    try {
      const res = await axiosInstance.patch<{ unreadCount: number }>(
        `/api/notifications/${item._id}/read`
      );
      setNotifications((prev) =>
        prev.map((n) => (n._id === item._id ? { ...n, read: true } : n))
      );
      const count = res.data.unreadCount ?? Math.max(0, unreadCount - 1);
      setUnreadCount(count);
      onUnreadCountChange?.(count);
    } catch (err) {
      console.error("Failed to mark notification read:", err);
    }
  };

  const markAllRead = async () => {
    if (unreadCount === 0) return;
    try {
      await axiosInstance.patch("/api/notifications/read-all");
      setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
      setUnreadCount(0);
      onUnreadCountChange?.(0);
    } catch (err) {
      console.error("Failed to mark all read:", err);
    }
  };

  const renderIcon = (type: NotificationItem["type"]) => {
    switch (type) {
      case "follow":
        return <UserPlus className="h-5 w-5 text-[#00B8FF]" />;
      case "like":
        return <Heart className="h-5 w-5 text-rose-500" />;
      case "retweet":
        return <Repeat2 className="h-5 w-5 text-emerald-500" />;
      case "comment":
        return <MessageCircle className="h-5 w-5 text-[#7047FF]" />;
    }
  };

  const renderLabel = (item: NotificationItem) => {
    switch (item.type) {
      case "follow":
        return t("notifications.followedYou");
      case "like":
        return t("notifications.likedPost");
      case "retweet":
        return t("notifications.repostedPost");
      case "comment":
        return t("notifications.repliedPost");
    }
  };

  return (
    <div className="min-h-screen bg-background text-foreground">
      <div className="sticky top-0 bg-background/85 backdrop-blur-md border-b border-border z-10 px-4 py-3 flex items-center justify-between">
        <div>
          <h1 className="text-xl font-extrabold text-foreground">
            {t("notifications.title")}
          </h1>
          {unreadCount > 0 && (
            <p className="text-xs font-medium text-[#00B8FF]">
              {unreadCount} {t("notifications.unread")}
            </p>
          )}
        </div>

        {unreadCount > 0 && (
          <Button
            variant="outline"
            size="sm"
            onClick={markAllRead}
            className="border-border text-foreground hover:border-[#00B8FF]/60 hover:text-[#00B8FF] rounded-full"
          >
            <Check className="mr-1 h-4 w-4" />
            {t("notifications.markAllRead")}
          </Button>
        )}
      </div>

      <div className="divide-y divide-border">
        {loading ? (
          <Card className="bg-transparent border-none shadow-none">
            <CardContent className="py-12 text-center">
              <LoadingSpinner size="lg" className="mx-auto mb-4" />
              <p className="text-muted-foreground">{t("notifications.loading")}</p>
            </CardContent>
          </Card>
        ) : notifications.length === 0 ? (
          <Card className="bg-transparent border-none shadow-none">
            <CardContent className="py-12 text-center text-muted-foreground">
              {t("notifications.empty")}
            </CardContent>
          </Card>
        ) : (
          notifications.map((item) => (
            <div
              key={item._id}
              onClick={() => markRead(item)}
              className={`p-4 flex items-start space-x-3 cursor-pointer hover:bg-muted/30 transition-colors ${
                !item.read ? "bg-[#00B8FF]/5" : ""
              }`}
            >
              <div className="mt-1">{renderIcon(item.type)}</div>

              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      if (item.sender?.username) {
                        onUserClick?.(item.sender.username);
                      }
                    }}
                    className="flex items-center space-x-2 text-left cursor-pointer"
                  >
                    <Avatar className="h-8 w-8">
                      <AvatarImage src={item.sender?.avatar} />
                      <AvatarFallback>
                        {item.sender?.displayName?.[0] ?? "U"}
                      </AvatarFallback>
                    </Avatar>
                    <span className="font-bold text-foreground hover:text-[#00B8FF] hover:underline">
                      {item.sender?.displayName || "Someone"}
                    </span>
                    <UserBadge user={item.sender} />
                    <span className="text-muted-foreground text-sm">
                      {renderLabel(item)}
                    </span>
                  </button>

                  {!item.read && (
                    <span className="h-2.5 w-2.5 rounded-full bg-[#00B8FF] flex-shrink-0" />
                  )}
                </div>

                {item.comment?.content && (
                  <p className="text-foreground/90 text-sm mt-2">
                    &ldquo;{item.comment.content}&rdquo;
                  </p>
                )}

                {item.tweet?.content && (
                  <p className="text-muted-foreground text-sm mt-1 truncate">
                    {item.tweet.content}
                  </p>
                )}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
