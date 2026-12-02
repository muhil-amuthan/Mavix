"use client";

import React, { useEffect, useState } from "react";
import { Search } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Input } from "./ui/input";
import { Button } from "./ui/button";
import { Avatar, AvatarFallback, AvatarImage } from "./ui/avatar";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "./ui/tabs";
import { Card, CardContent } from "./ui/card";
import LoadingSpinner from "./loading-spinner";
import TweetCard, { Tweet } from "./TweetCard";
import UserBadge from "./UserBadge";
import axiosInstance from "@/lib/axios";
import { useAuth } from "@/context/AuthContext";

interface SearchUser {
  _id: string;
  username: string;
  displayName: string;
  avatar: string;
  bio?: string;
  interests?: string[];
  isVerified?: boolean;
  verifiedBadge?: string;
  subscription?: string;
  hasGoldBadge?: boolean;
  followersCount?: number;
  isFollowing?: boolean;
}

interface SearchPageProps {
  initialQuery?: string;
  onUserClick?: (identifier: string) => void;
}

export default function SearchPage({
  initialQuery = "",
  onUserClick,
}: SearchPageProps) {
  const { t } = useTranslation();
  const { user, refreshUser } = useAuth();
  const [query, setQuery] = useState(initialQuery);
  const [users, setUsers] = useState<SearchUser[]>([]);
  const [tweets, setTweets] = useState<Tweet[]>([]);
  const [loading, setLoading] = useState(false);
  const [activeTab, setActiveTab] = useState<"tweets" | "users">("tweets");

  const runSearch = async (searchQuery: string) => {
    const trimmed = searchQuery.trim();
    if (!trimmed) {
      setUsers([]);
      setTweets([]);
      return;
    }

    try {
      setLoading(true);
      const res = await axiosInstance.get<{
        users: SearchUser[];
        tweets: Tweet[];
      }>("/api/search", { params: { q: trimmed } });

      setUsers(res.data?.users || []);
      setTweets(res.data?.tweets || []);
    } catch (err) {
      console.error("Search error:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setQuery(initialQuery);
    if (initialQuery.trim()) {
      runSearch(initialQuery);
    }
  }, [initialQuery]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    runSearch(query);
  };

  const toggleFollow = async (target: SearchUser) => {
    try {
      const action = target.isFollowing ? "unfollow" : "follow";
      const res = await axiosInstance.post(
        `/api/users/${target._id}/${action}`
      );
      setUsers((prev) =>
        prev.map((u) =>
          u._id === target._id
            ? {
                ...u,
                isFollowing: res.data.following,
                followersCount: res.data.followersCount,
              }
            : u
        )
      );
      await refreshUser();
    } catch (err) {
      console.error("Follow toggle failed:", err);
    }
  };

  return (
    <div className="min-h-screen bg-background text-foreground">
      <div className="sticky top-0 bg-background/85 backdrop-blur-md border-b border-border z-10 p-4">
        <h1 className="text-xl font-extrabold text-foreground mb-3">{t("search.title")}</h1>
        <form onSubmit={handleSubmit} className="relative">
          <Search className="absolute left-4 top-1/2 transform -translate-y-1/2 text-muted-foreground h-4 w-4" />
          <Input
            placeholder={t("search.placeholder")}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="pl-11 h-11 bg-card border-border text-foreground placeholder:text-muted-foreground rounded-full focus-visible:border-[#00B8FF]"
          />
        </form>
      </div>

      <Tabs
        value={activeTab}
        onValueChange={(v) => setActiveTab(v === "users" ? "users" : "tweets")}
      >
        <TabsList className="grid w-full grid-cols-2 bg-transparent border-b border-border rounded-none h-11 p-0">
          <TabsTrigger
            value="tweets"
            className="rounded-none h-full data-[state=active]:bg-transparent data-[state=active]:text-[#00B8FF] data-[state=active]:border-b-2 data-[state=active]:border-[#00B8FF] data-[state=active]:shadow-none font-semibold"
          >
            {t("search.postsTab")} ({tweets.length})
          </TabsTrigger>
          <TabsTrigger
            value="users"
            className="rounded-none h-full data-[state=active]:bg-transparent data-[state=active]:text-[#00B8FF] data-[state=active]:border-b-2 data-[state=active]:border-[#00B8FF] data-[state=active]:shadow-none font-semibold"
          >
            {t("search.usersTab")} ({users.length})
          </TabsTrigger>
        </TabsList>

        {loading ? (
          <Card className="bg-transparent border-none shadow-none">
            <CardContent className="py-12 text-center">
              <LoadingSpinner size="lg" className="mx-auto mb-4" />
              <p className="text-muted-foreground">{t("search.searching")}</p>
            </CardContent>
          </Card>
        ) : (
          <>
            <TabsContent value="tweets" className="divide-y divide-border mt-0">
              {tweets.length === 0 ? (
                <p className="p-8 text-center text-muted-foreground">
                  {query.trim()
                    ? t("search.noPosts")
                    : t("search.enterQuery")}
                </p>
              ) : (
                tweets.map((tweet) => (
                  <TweetCard
                    key={tweet._id}
                    tweet={tweet}
                    onTweetUpdated={(updated) =>
                      setTweets((prev) =>
                        prev.map((t) => (t._id === updated._id ? updated : t))
                      )
                    }
                    onTweetDeleted={(id) =>
                      setTweets((prev) => prev.filter((t) => t._id !== id))
                    }
                    onUserClick={onUserClick}
                  />
                ))
              )}
            </TabsContent>

            <TabsContent value="users" className="divide-y divide-border mt-0">
              {users.length === 0 ? (
                <p className="p-8 text-center text-muted-foreground">
                  {query.trim()
                    ? "No matching users found."
                    : "Enter a name or @username above to search users."}
                </p>
              ) : (
                users.map((item) => {
                  const isSelf = item._id === user?._id;
                  return (
                    <div
                      key={item._id}
                      className="p-4 flex items-center justify-between gap-3 hover:bg-muted/30 transition-colors"
                    >
                      <button
                        type="button"
                        onClick={() => onUserClick?.(item.username)}
                        className="flex items-center space-x-3 text-left min-w-0 flex-1 cursor-pointer"
                      >
                        <Avatar className="h-12 w-12">
                          <AvatarImage src={item.avatar} />
                          <AvatarFallback>
                            {item.displayName?.[0] ?? "U"}
                          </AvatarFallback>
                        </Avatar>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <p className="font-bold text-foreground hover:text-[#00B8FF] hover:underline truncate">
                              {item.displayName}
                            </p>
                            <UserBadge user={item} />
                          </div>
                          <p className="text-muted-foreground text-sm truncate">
                            @{item.username}
                          </p>
                          {item.bio && (
                            <p className="text-foreground/80 text-sm mt-1 truncate">
                              {item.bio}
                            </p>
                          )}
                          {item.interests && item.interests.length > 0 && (
                            <div className="flex flex-wrap gap-1 mt-1.5">
                              {item.interests.slice(0, 3).map((topic) => (
                                <span
                                  key={topic}
                                  className="text-[11px] px-2 py-0.5 rounded-full bg-[#00B8FF]/10 text-[#00B8FF]"
                                >
                                  {topic}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      </button>

                      {!isSelf && (
                        <Button
                          variant="outline"
                          onClick={() => toggleFollow(item)}
                          className={
                            item.isFollowing
                              ? "border-border text-foreground hover:border-destructive/50 hover:text-destructive rounded-full px-5"
                              : "mavix-gradient-bg text-white border-0 rounded-full px-5"
                          }
                        >
                          {item.isFollowing ? "Following" : "Follow"}
                        </Button>
                      )}
                    </div>
                  );
                })
              )}
            </TabsContent>
          </>
        )}
      </Tabs>
    </div>
  );
}
