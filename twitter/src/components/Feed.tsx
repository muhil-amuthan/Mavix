"use client";

import React, { useEffect, useState, useRef } from "react";
import { Tabs, TabsList, TabsTrigger } from "./ui/tabs";
import { Card, CardContent } from "./ui/card";
import LoadingSpinner from "./loading-spinner";
import TweetCard, { Tweet } from "./TweetCard";
import TweetComposer from "./TweetComposer";
import axiosInstance from "@/lib/axios";
import { useAuth } from "@/context/AuthContext";

interface FeedProps {
  onUserClick?: (identifier: string) => void;
}

const Feed = ({ onUserClick }: FeedProps) => {
  const [tweets, setTweets] = useState<Tweet[]>([]);
  const [loading, setLoading] = useState(false);
  const [activeTab, setActiveTab] = useState<"foryou" | "interests" | "following">("foryou");
  const { user } = useAuth();

  const notifiedTweetIds = useRef<Set<string>>(new Set());

  const KEYWORDS = ["cricket", "science"];

  const containsKeyword = (text: string) =>
    KEYWORDS.some((k) => text.toLowerCase().includes(k));

  const showNotification = (tweetContent: string) => {
    if (typeof window === "undefined") return;
    if (!("Notification" in window)) return;
    if (Notification.permission !== "granted") return;

    new Notification("Important Tweet", {
      body: tweetContent,
    });
  };

  useEffect(() => {
    if (typeof window !== "undefined" && "Notification" in window) {
      if (Notification.permission === "default") {
        Notification.requestPermission();
      }
    }
  }, []);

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
      const data = res.data || [];

      setTweets(data);

      if (!user?.notificationsEnabled) return;

      data.forEach((tweet) => {
        if (
          containsKeyword(tweet.content) &&
          !notifiedTweetIds.current.has(tweet._id)
        ) {
          showNotification(tweet.content);
          notifiedTweetIds.current.add(tweet._id);
        }
      });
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

  const handleNewTweet = (newTweet: Partial<Tweet>) => {
    if (!user) return;

    const completedTweet: Tweet = {
      _id: newTweet._id!,
      content: newTweet.content!,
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
      isAudioTweet: newTweet.isAudioTweet,
      likedBy: newTweet.likedBy || [],
      retweetedBy: newTweet.retweetedBy || [],
      isEdited: newTweet.isEdited,
      createdAt: newTweet.createdAt || new Date().toISOString(),
    };

    if (activeTab === "foryou") {
      setTweets((prev) => [completedTweet, ...prev]);
    }

    if (
      user.notificationsEnabled &&
      containsKeyword(completedTweet.content) &&
      !notifiedTweetIds.current.has(completedTweet._id)
    ) {
      showNotification(completedTweet.content);
      notifiedTweetIds.current.add(completedTweet._id);
    }
  };

  const handleTweetUpdated = (updated: Tweet) => {
    setTweets((prev) =>
      prev.map((t) => (t._id === updated._id ? updated : t))
    );
  };

  const handleTweetDeleted = (tweetId: string) => {
    setTweets((prev) => prev.filter((t) => t._id !== tweetId));
  };

  return (
    <div className="min-h-screen bg-background text-foreground">
      <div className="sticky top-0 bg-background/85 backdrop-blur-md border-b border-border z-10">
        <div className="px-4 py-3 flex items-center justify-between">
          <h1 className="text-xl font-extrabold tracking-tight text-foreground">
            Home
          </h1>
          <span className="text-xs font-medium text-muted-foreground hidden sm:inline">
            Connect. Share. Explore.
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
              For you
            </TabsTrigger>
            <TabsTrigger
              value="interests"
              className="rounded-none h-full data-[state=active]:bg-transparent data-[state=active]:text-[#00B8FF] data-[state=active]:border-b-2 data-[state=active]:border-[#00B8FF] data-[state=active]:shadow-none font-semibold"
            >
              Interests
            </TabsTrigger>
            <TabsTrigger
              value="following"
              className="rounded-none h-full data-[state=active]:bg-transparent data-[state=active]:text-[#00B8FF] data-[state=active]:border-b-2 data-[state=active]:border-[#00B8FF] data-[state=active]:shadow-none font-semibold"
            >
              Following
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
              <p className="text-muted-foreground">Loading posts...</p>
            </CardContent>
          </Card>
        ) : tweets.length === 0 ? (
          <Card className="bg-transparent border-none shadow-none">
            <CardContent className="py-12 text-center text-muted-foreground">
              {activeTab === "following"
                ? "No posts yet. Follow users to see their posts here."
                : "No posts yet. Be the first to share on Mavix."}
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
