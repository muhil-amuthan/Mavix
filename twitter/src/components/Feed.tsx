"use client";

import React, { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Tabs, TabsList, TabsTrigger } from "./ui/tabs";
import { Card, CardContent } from "./ui/card";
import LoadingSpinner from "./loading-spinner";
import TweetCard, { Tweet } from "./TweetCard";
import TweetComposer from "./TweetComposer";
import axiosInstance from "@/lib/axios";
import { useAuth } from "@/context/AuthContext";
import { notifyKeywordTweet } from "@/lib/browserNotifications";

interface FeedProps {
  onUserClick?: (identifier: string) => void;
}

const Feed = ({ onUserClick }: FeedProps) => {
  const { t } = useTranslation();
  const [tweets, setTweets] = useState<Tweet[]>([]);
  const [loading, setLoading] = useState(false);
  const [activeTab, setActiveTab] = useState<"foryou" | "interests" | "following">("foryou");
  const { user } = useAuth();

  const fetchTweets = async (
    tab: "foryou" | "interests" | "following" = activeTab
  ) => {
    try {
      setLoading(true);
      const url =
        tab === "following"
          ? "/post?feed=following"
          : tab === "interests"
          ? "/post?feed=interests"
          : "/post";
      const res = await axiosInstance.get<Tweet[]>(url);
      setTweets(res.data || []);
    } catch (err) {
      console.error("Error fetching tweets:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (user) {
      fetchTweets(activeTab);
    }
  }, [user?._id, activeTab, user?.following?.length]);

  // Listen for real-time incoming tweets via Socket.IO
  useEffect(() => {
    const onNewSocketTweet = (e: Event) => {
      const custom = e as CustomEvent<Tweet>;
      const incoming = custom.detail;
      if (!incoming?._id) return;
      if (activeTab === "foryou") {
        setTweets((prev) =>
          prev.some((item) => item._id === incoming._id)
            ? prev
            : [incoming, ...prev]
        );
      }
    };
    window.addEventListener("mavix:tweet-new", onNewSocketTweet);
    return () => window.removeEventListener("mavix:tweet-new", onNewSocketTweet);
  }, [activeTab]);

  const handleNewTweet = (newTweet: Partial<Tweet>) => {
    if (!user || !newTweet._id) return;

    const completedTweet: Tweet = {
      _id: newTweet._id,
      content: newTweet.content || "",
      author: newTweet.author || {
        _id: user._id,
        username: user.username,
        displayName: user.displayName,
        avatar: user.avatar,
      },
      likes: newTweet.likes ?? 0,
      retweets: newTweet.retweets ?? 0,
      comments: newTweet.comments ?? 0,
      image: newTweet.image,
      audioUrl: newTweet.audioUrl,
      audioDuration: newTweet.audioDuration,
      audioUploadedAt: newTweet.audioUploadedAt,
      isAudioTweet: newTweet.isAudioTweet,
      likedBy: newTweet.likedBy || [],
      retweetedBy: newTweet.retweetedBy || [],
      isEdited: newTweet.isEdited,
      createdAt: newTweet.createdAt || new Date().toISOString(),
    };

    if (activeTab === "foryou") {
      setTweets((prev) =>
        prev.some((item) => item._id === completedTweet._id)
          ? prev
          : [completedTweet, ...prev]
      );
    }

    notifyKeywordTweet(
      completedTweet,
      Boolean(user.notificationsEnabled),
      t("notifications.importantTweet")
    );
  };

  const handleTweetUpdated = (updated: Tweet) => {
    setTweets((prev) =>
      prev.map((tItem) => (tItem._id === updated._id ? updated : tItem))
    );
  };

  const handleTweetDeleted = (tweetId: string) => {
    setTweets((prev) => prev.filter((tItem) => tItem._id !== tweetId));
  };

  return (
    <div className="min-h-screen bg-background text-foreground">
      <div className="sticky top-0 bg-background/85 backdrop-blur-md border-b border-border z-10">
        <div className="px-4 py-3 flex items-center justify-between">
          <h1 className="text-xl font-extrabold tracking-tight text-foreground">
            {t("feed.home")}
          </h1>
          <span className="text-xs font-medium text-muted-foreground hidden sm:inline">
            {t("brand.tagline")}
          </span>
        </div>

        <Tabs
          value={activeTab}
          onValueChange={(val) =>
            setActiveTab(
              val === "following"
                ? "following"
                : val === "interests"
                ? "interests"
                : "foryou"
            )
          }
        >
          <TabsList className="grid w-full grid-cols-3 bg-transparent border-b border-border rounded-none h-11 p-0">
            <TabsTrigger
              value="foryou"
              className="rounded-none h-full data-[state=active]:bg-transparent data-[state=active]:text-[#00B8FF] data-[state=active]:border-b-2 data-[state=active]:border-[#00B8FF] data-[state=active]:shadow-none font-semibold"
            >
              {t("feed.forYou")}
            </TabsTrigger>
            <TabsTrigger
              value="interests"
              className="rounded-none h-full data-[state=active]:bg-transparent data-[state=active]:text-[#00B8FF] data-[state=active]:border-b-2 data-[state=active]:border-[#00B8FF] data-[state=active]:shadow-none font-semibold"
            >
              {t("feed.interests")}
            </TabsTrigger>
            <TabsTrigger
              value="following"
              className="rounded-none h-full data-[state=active]:bg-transparent data-[state=active]:text-[#00B8FF] data-[state=active]:border-b-2 data-[state=active]:border-[#00B8FF] data-[state=active]:shadow-none font-semibold"
            >
              {t("feed.following")}
            </TabsTrigger>
          </TabsList>
        </Tabs>
      </div>

      <TweetComposer onTweetPosted={handleNewTweet} />

      <div className="divide-y divide-border">
        {loading ? (
          <Card className="bg-transparent border-none shadow-none">
            <CardContent className="py-12 text-center">
              <LoadingSpinner size="lg" className="mx-auto mb-4" />
              <p className="text-muted-foreground">{t("feed.loadingPosts")}</p>
            </CardContent>
          </Card>
        ) : tweets.length === 0 ? (
          <Card className="bg-transparent border-none shadow-none">
            <CardContent className="py-12 text-center text-muted-foreground">
              {activeTab === "following"
                ? t("feed.noPostsFollowing")
                : t("feed.noPosts")}
            </CardContent>
          </Card>
        ) : (
          tweets.map((tweet) => (
            <TweetCard
              key={tweet._id}
              tweet={tweet}
              onTweetUpdated={handleTweetUpdated}
              onTweetDeleted={handleTweetDeleted}
              onUserClick={onUserClick}
            />
          ))
        )}
      </div>
    </div>
  );
};

export default Feed;
