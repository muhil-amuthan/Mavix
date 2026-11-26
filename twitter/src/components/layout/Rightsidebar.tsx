"use client";

import React, { useEffect, useState } from "react";
import { Search, Sparkles } from "lucide-react";
import { Input } from "../ui/input";
import { Card, CardContent } from "../ui/card";
import { Button } from "../ui/button";
import { Avatar, AvatarFallback, AvatarImage } from "../ui/avatar";
import { useRouter } from "next/navigation";
import axiosInstance from "@/lib/axios";
import { useAuth } from "@/context/AuthContext";

interface SuggestedUser {
  _id: string;
  username: string;
  displayName: string;
  avatar: string;
  followersCount?: number;
  followingCount?: number;
  isFollowing?: boolean;
}

interface RightSidebarProps {
  onSearch?: (query: string) => void;
  onSelectUser?: (identifier: string) => void;
}

export default function RightSidebar({
  onSearch,
  onSelectUser,
}: RightSidebarProps) {
  const router = useRouter();
  const { user, refreshUser } = useAuth();
  const [searchText, setSearchText] = useState("");
  const [suggestions, setSuggestions] = useState<SuggestedUser[]>([]);
  const [loadingFollowId, setLoadingFollowId] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;
    const fetchSuggestions = async () => {
      try {
        const res = await axiosInstance.get<SuggestedUser[]>(
          "/api/users/suggestions"
        );
        setSuggestions(res.data || []);
      } catch (err) {
        console.error("Failed to fetch suggested users:", err);
      }
    };
    fetchSuggestions();
  }, [user?._id, user?.following?.length]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchText.trim();
    if (!q) return;
    onSearch?.(q);
  };

  const toggleFollow = async (target: SuggestedUser) => {
    if (loadingFollowId) return;
    try {
      setLoadingFollowId(target._id);
      const action = target.isFollowing ? "unfollow" : "follow";
      const res = await axiosInstance.post(
        `/api/users/${target._id}/${action}`
      );
      setSuggestions((prev) =>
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
      console.error("Follow toggle error:", err);
    } finally {
      setLoadingFollowId(null);
    }
  };

  return (
    <div className="sticky top-0 w-80 p-4 space-y-4">
      {/* Search */}
      <form onSubmit={handleSearchSubmit} className="relative">
        <Search className="absolute left-4 top-1/2 transform -translate-y-1/2 text-muted-foreground h-4 w-4" />
        <Input
          placeholder="Search Mavix..."
          value={searchText}
          onChange={(e) => setSearchText(e.target.value)}
          className="pl-11 h-11 bg-card border-border text-foreground placeholder:text-muted-foreground rounded-full focus-visible:border-[#00B8FF]"
        />
      </form>

      {/* Premium Card */}
      <Card className="bg-card border-border rounded-2xl overflow-hidden shadow-sm">
        <CardContent className="p-5">
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#00B8FF] mb-2">
            <Sparkles className="h-3.5 w-3.5" />
            <span>Mavix Premium</span>
          </div>

          <h3 className="text-foreground text-lg font-extrabold mb-1.5">
            Subscribe to Premium
          </h3>

          <p className="text-muted-foreground text-sm mb-4">
            Unlock unlimited posts, audio tweets, and priority features across
            Mavix.
          </p>

          <Button
            className="mavix-gradient-bg text-white font-semibold rounded-full px-5 shadow-[0_4px_16px_rgba(0,184,255,0.25)] border-0"
            onClick={() => router.push("/subscription")}
          >
            Subscribe
          </Button>

          <p className="text-muted-foreground text-xs mt-3">
            Current Plan: {(user?.subscription || "free").toUpperCase()} (
            {user?.subscription === "gold"
              ? "Unlimited"
              : `${user?.tweetsThisMonth ?? 0} used`}
            )
          </p>
        </CardContent>
      </Card>

      {/* Who to follow */}
      <Card className="bg-card border-border rounded-2xl shadow-sm">
        <CardContent className="p-5">
          <h3 className="text-foreground text-lg font-extrabold mb-4">
            Who to follow
          </h3>

          {suggestions.length === 0 ? (
            <p className="text-muted-foreground text-sm">
              No other users to follow yet.
            </p>
          ) : (
            <div className="space-y-4">
              {suggestions.slice(0, 5).map((suggested) => (
                <div
                  key={suggested._id}
                  className="flex items-center justify-between gap-2"
                >
                  <button
                    type="button"
                    onClick={() => onSelectUser?.(suggested.username)}
                    className="flex items-center space-x-3 text-left min-w-0 flex-1 cursor-pointer"
                  >
                    <Avatar className="h-10 w-10">
                      <AvatarImage src={suggested.avatar} />
                      <AvatarFallback>
                        {suggested.displayName?.[0] ?? "U"}
                      </AvatarFallback>
                    </Avatar>

                    <div className="min-w-0">
                      <span className="text-foreground font-semibold block truncate hover:text-[#00B8FF] transition-colors">
                        {suggested.displayName}
                      </span>

                      <div className="text-muted-foreground text-sm truncate">
                        @{suggested.username}
                      </div>
                    </div>
                  </button>

                  <Button
                    variant="outline"
                    disabled={loadingFollowId === suggested._id}
                    onClick={() => toggleFollow(suggested)}
                    className={
                      suggested.isFollowing
                        ? "bg-transparent text-foreground border-border hover:border-destructive/50 hover:text-destructive rounded-full px-4"
                        : "mavix-gradient-bg text-white border-0 rounded-full px-4 shadow-sm"
                    }
                  >
                    {suggested.isFollowing ? "Following" : "Follow"}
                  </Button>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
