"use client";

import React, { useEffect, useState } from "react";
import {
  ArrowLeft,
  Calendar,
  MapPin,
  Link as LinkIcon,
  MoreHorizontal,
  Camera,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { Button } from "./ui/button";
import { Avatar, AvatarFallback, AvatarImage } from "./ui/avatar";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "./ui/tabs";
import TweetCard, { Tweet } from "./TweetCard";
import { Card, CardContent } from "./ui/card";
import EditProfile from "./Editprofile";
import axiosInstance from "@/lib/axios";

interface ProfileUser {
  _id: string;
  username: string;
  displayName: string;
  avatar: string;
  bio?: string;
  location?: string;
  website?: string;
  joinedDate: string;
  email?: string;
  notificationsEnabled?: boolean;
  followers?: string[];
  following?: string[];
  followersCount?: number;
  followingCount?: number;
  isFollowing?: boolean;
}

interface ProfilePageProps {
  viewedIdentifier?: string | null;
  onBack?: () => void;
  onUserClick?: (identifier: string) => void;
}

export default function ProfilePage({
  viewedIdentifier,
  onBack,
  onUserClick,
}: ProfilePageProps) {
  const { user, setUser, refreshUser } = useAuth();
  const [activeTab, setActiveTab] = useState("posts");
  const [showEditModal, setShowEditModal] = useState(false);
  const [tweets, setTweets] = useState<Tweet[]>([]);
  const [loading, setLoading] = useState(false);
  const [updatingNotif, setUpdatingNotif] = useState(false);
  const [profileUser, setProfileUser] = useState<ProfileUser | null>(null);
  const [togglingFollow, setTogglingFollow] = useState(false);

  const isOwnProfile =
    !viewedIdentifier ||
    viewedIdentifier === user?.username ||
    viewedIdentifier === user?._id;

  const fetchTweets = async () => {
    try {
      setLoading(true);
      const res = await axiosInstance.get<Tweet[]>("/post");
      setTweets(res.data || []);
    } catch (err) {
      console.error("Error fetching tweets:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!user) return;
    fetchTweets();
  }, [user?._id]);

  useEffect(() => {
    if (!user) return;
    if (isOwnProfile) {
      setProfileUser(user);
      return;
    }

    const fetchOtherProfile = async () => {
      try {
        const res = await axiosInstance.get<ProfileUser>(
          `/api/users/${viewedIdentifier}`
        );
        setProfileUser(res.data);
      } catch (err) {
        console.error("Error fetching user profile:", err);
      }
    };
    fetchOtherProfile();
  }, [viewedIdentifier, user, isOwnProfile]);

  if (!user) return null;

  const activeProfile: ProfileUser = profileUser || user;
  const userTweets = tweets.filter(
    (tweet) => tweet.author?._id === activeProfile._id
  );

  const followersCount =
    activeProfile.followersCount ?? activeProfile.followers?.length ?? 0;
  const followingCount =
    activeProfile.followingCount ?? activeProfile.following?.length ?? 0;

  const isFollowingViewed = Boolean(
    activeProfile.isFollowing ??
      user.following?.includes(activeProfile._id)
  );

  const toggleNotifications = async () => {
    if (typeof window === "undefined" || !("Notification" in window)) {
      alert("Notifications are not supported in this browser.");
      return;
    }

    try {
      setUpdatingNotif(true);

      if (!user.notificationsEnabled) {
        const permission = await Notification.requestPermission();
        if (permission !== "granted") {
          alert("Notification permission denied.");
          return;
        }
      }

      const updatedValue = !user.notificationsEnabled;
      const res = await axiosInstance.patch(`/userupdate/${user.email}`, {
        notificationsEnabled: updatedValue,
      });
      setUser(res.data);
    } catch (err) {
      console.error("Failed to update notification preference:", err);
    } finally {
      setUpdatingNotif(false);
    }
  };

  const handleFollowToggle = async () => {
    if (isOwnProfile || togglingFollow) return;
    try {
      setTogglingFollow(true);
      const action = isFollowingViewed ? "unfollow" : "follow";
      const res = await axiosInstance.post(
        `/api/users/${activeProfile._id}/${action}`
      );
      setProfileUser((prev) =>
        prev
          ? {
              ...prev,
              isFollowing: res.data.following,
              followersCount: res.data.followersCount,
              followingCount: res.data.followingCount,
            }
          : prev
      );
      await refreshUser();
    } catch (err) {
      console.error("Follow toggle error:", err);
    } finally {
      setTogglingFollow(false);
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
      {/* Header */}
      <div className="sticky top-0 bg-background/85 backdrop-blur-md border-b border-border z-10">
        <div className="flex items-center px-4 py-3 space-x-6">
          <Button
            variant="ghost"
            size="sm"
            onClick={onBack}
            className="p-2 rounded-full hover:bg-accent"
          >
            <ArrowLeft className="h-5 w-5 text-foreground" />
          </Button>
          <div>
            <h1 className="text-xl font-extrabold text-foreground">
              {activeProfile.displayName}
            </h1>
            <p className="text-sm text-muted-foreground">
              {userTweets.length} posts
            </p>
          </div>
        </div>
      </div>

      {/* Cover & Profile */}
      <div className="relative">
        <div className="h-44 sm:h-48 mavix-gradient-bg relative">
          {isOwnProfile && (
            <Button
              variant="ghost"
              size="sm"
              className="absolute top-4 right-4 p-2 rounded-full bg-black/40 hover:bg-black/60"
            >
              <Camera className="h-5 w-5 text-white" />
            </Button>
          )}
        </div>

        <div className="absolute -bottom-14 sm:-bottom-16 left-4">
          <Avatar className="h-28 w-28 sm:h-32 sm:w-32 border-4 border-background shadow-lg">
            <AvatarImage
              src={activeProfile.avatar}
              alt={activeProfile.displayName}
            />
            <AvatarFallback>{activeProfile.displayName?.[0] ?? "U"}</AvatarFallback>
          </Avatar>
        </div>

        <div className="flex justify-end p-4">
          {isOwnProfile ? (
            <Button
              variant="outline"
              className="border-border text-foreground hover:border-[#00B8FF]/60 hover:bg-accent rounded-full px-6"
              onClick={() => setShowEditModal(true)}
            >
              Edit profile
            </Button>
          ) : (
            <Button
              variant="outline"
              disabled={togglingFollow}
              onClick={handleFollowToggle}
              className={
                isFollowingViewed
                  ? "border-border text-foreground hover:border-destructive/50 hover:text-destructive rounded-full px-6"
                  : "mavix-gradient-bg text-white border-0 rounded-full px-6"
              }
            >
              {isFollowingViewed ? "Following" : "Follow"}
            </Button>
          )}
        </div>
      </div>

      {/* Info & Notification Toggle */}
      <div className="px-4 pb-4 mt-10 sm:mt-12">
        {isOwnProfile && (
          <div className="flex items-center justify-between bg-card border border-border rounded-2xl p-4 mb-4">
            <div>
              <p className="text-foreground font-semibold">
                Keyword Notifications
              </p>
              <p className="text-sm text-muted-foreground">
                Get notified for tweets about cricket or science
              </p>
            </div>
            <Button
              onClick={toggleNotifications}
              disabled={updatingNotif}
              className={`rounded-full px-5 ${
                user.notificationsEnabled
                  ? "mavix-gradient-bg text-white border-0"
                  : "bg-muted text-muted-foreground hover:bg-accent"
              }`}
            >
              {user.notificationsEnabled ? "ON" : "OFF"}
            </Button>
          </div>
        )}

        <div className="flex items-start justify-between mb-3">
          <div>
            <h1 className="text-2xl font-extrabold text-foreground">
              {activeProfile.displayName}
            </h1>
            <p className="text-muted-foreground">@{activeProfile.username}</p>
          </div>
          <Button variant="ghost" size="sm" className="rounded-full">
            <MoreHorizontal className="h-5 w-5 text-muted-foreground" />
          </Button>
        </div>

        {activeProfile.bio && (
          <p className="text-foreground mb-3">{activeProfile.bio}</p>
        )}

        <div className="flex flex-wrap items-center gap-4 text-muted-foreground text-sm mb-3">
          <div className="flex items-center space-x-1">
            <MapPin className="h-4 w-4" />
            <span>{activeProfile.location || "Earth"}</span>
          </div>
          <div className="flex items-center space-x-1">
            <LinkIcon className="h-4 w-4" />
            <span className="text-[#00B8FF]">
              {activeProfile.website || "mavix.app"}
            </span>
          </div>
          <div className="flex items-center space-x-1">
            <Calendar className="h-4 w-4" />
            <span>
              Joined{" "}
              {new Date(activeProfile.joinedDate).toLocaleDateString("en-US", {
                month: "long",
                year: "numeric",
              })}
            </span>
          </div>
        </div>

        {/* Follower / Following counts */}
        <div className="flex items-center space-x-5 text-sm">
          <span>
            <strong className="text-foreground">{followingCount}</strong>{" "}
            <span className="text-muted-foreground">Following</span>
          </span>
          <span>
            <strong className="text-foreground">{followersCount}</strong>{" "}
            <span className="text-muted-foreground">Followers</span>
          </span>
        </div>
      </div>

      {/* Tabs */}
      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList className="grid w-full grid-cols-5 bg-transparent border-b border-border rounded-none h-11 p-0">
          {["posts", "replies", "highlights", "articles", "media"].map((tab) => (
            <TabsTrigger
              key={tab}
              value={tab}
              className="rounded-none h-full data-[state=active]:bg-transparent data-[state=active]:text-[#00B8FF] data-[state=active]:border-b-2 data-[state=active]:border-[#00B8FF] data-[state=active]:shadow-none text-xs sm:text-sm font-semibold"
            >
              {tab.charAt(0).toUpperCase() + tab.slice(1)}
            </TabsTrigger>
          ))}
        </TabsList>

        <TabsContent value="posts">
          <div className="divide-y divide-border">
            {loading ? (
              <Card className="bg-transparent border-none shadow-none">
                <CardContent className="py-12 text-center text-muted-foreground">
                  Loading...
                </CardContent>
              </Card>
            ) : userTweets.length === 0 ? (
              <Card className="bg-transparent border-none shadow-none">
                <CardContent className="py-12 text-center text-muted-foreground">
                  No posts yet.
                </CardContent>
              </Card>
            ) : (
              userTweets.map((tweet) => (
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
        </TabsContent>
      </Tabs>

      {/* Edit Profile Modal */}
      {isOwnProfile && (
        <EditProfile
          isOpen={showEditModal}
          onClose={() => setShowEditModal(false)}
        />
      )}
    </div>
  );
}
