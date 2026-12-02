"use client";

import React, { useEffect, useState } from "react";
import {
  ArrowLeft,
  Calendar,
  MapPin,
  Link as LinkIcon,
  Camera,
  Shield,
  Crown,
  CheckCircle2,
  X,
  CreditCard,
  Download,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslation } from "react-i18next";
import { useAuth } from "@/context/AuthContext";
import { Button } from "./ui/button";
import { Avatar, AvatarFallback, AvatarImage } from "./ui/avatar";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "./ui/tabs";
import TweetCard, { Tweet } from "./TweetCard";
import { Card, CardContent } from "./ui/card";
import EditProfile from "./Editprofile";
import UserBadge from "./UserBadge";
import NotificationSettingsCard from "./NotificationSettingsCard";
import LoginHistorySection from "./LoginHistorySection";
import LanguageSwitcherCard from "./LanguageSwitcherCard";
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
  createdAt?: string;
  email?: string;
  phone?: string;
  phoneVerified?: boolean;
  interests?: string[];
  notificationsEnabled?: boolean;
  isVerified?: boolean;
  verifiedBadge?: string;
  hasGoldBadge?: boolean;
  subscription?: string;
  subscriptionExpiry?: string | null;
  tweetsThisMonth?: number;
  accountStatus?: string;
  followers?: string[];
  following?: string[];
  followersCount?: number;
  followingCount?: number;
  isFollowing?: boolean;
}

interface ReplyItem {
  _id: string;
  content: string;
  createdAt: string;
  tweetId?: {
    _id: string;
    content: string;
    author?: {
      _id: string;
      username: string;
      displayName: string;
      avatar: string;
      isVerified?: boolean;
      verifiedBadge?: string;
      subscription?: string;
    };
  };
}

interface TransactionItem {
  _id: string;
  plan: string;
  amount: number;
  status: string;
  razorpayOrderId?: string;
  razorpayPaymentId?: string;
  invoiceNumber?: string;
  createdAt: string;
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
  const { t } = useTranslation();
  const router = useRouter();
  const { user, refreshUser } = useAuth();
  const [activeTab, setActiveTab] = useState("posts");
  const [showEditModal, setShowEditModal] = useState(false);
  const [tweets, setTweets] = useState<Tweet[]>([]);
  const [replies, setReplies] = useState<ReplyItem[]>([]);
  const [transactions, setTransactions] = useState<TransactionItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadingReplies, setLoadingReplies] = useState(false);
  const [downloadingTxId, setDownloadingTxId] = useState<string | null>(null);
  const [profileUser, setProfileUser] = useState<ProfileUser | null>(null);
  const [togglingFollow, setTogglingFollow] = useState(false);

  // Followers / Following modal state
  const [followModalType, setFollowModalType] = useState<
    "followers" | "following" | null
  >(null);
  const [followList, setFollowList] = useState<ProfileUser[]>([]);
  const [loadingFollowList, setLoadingFollowList] = useState(false);

  const isOwnProfile =
    !viewedIdentifier ||
    viewedIdentifier.toLowerCase() === user?.username?.toLowerCase() ||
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

  const activeProfile: ProfileUser | null = profileUser || user;

  useEffect(() => {
    if (!activeProfile?._id) return;
    if (activeTab === "replies") {
      setLoadingReplies(true);
      axiosInstance
        .get<ReplyItem[]>(`/api/users/${activeProfile._id}/replies`)
        .then((res) => setReplies(res.data || []))
        .catch(() => {})
        .finally(() => setLoadingReplies(false));
    }
    if (activeTab === "account" && isOwnProfile) {
      axiosInstance
        .get<TransactionItem[]>("/api/payment/transactions")
        .then((res) => setTransactions(res.data || []))
        .catch(() => {});
    }
  }, [activeTab, activeProfile?._id, isOwnProfile]);

  if (!user || !activeProfile) return null;

  const userTweets = tweets.filter(
    (tweet) => tweet.author?._id === activeProfile._id
  );
  const mediaTweets = userTweets.filter(
    (tweet) => Boolean(tweet.image) || (tweet.isAudioTweet && Boolean(tweet.audioUrl))
  );

  const followersCount =
    activeProfile.followersCount ?? activeProfile.followers?.length ?? 0;
  const followingCount =
    activeProfile.followingCount ?? activeProfile.following?.length ?? 0;

  const isFollowingViewed = Boolean(
    activeProfile.isFollowing ?? user.following?.includes(activeProfile._id)
  );

  const openFollowModal = async (type: "followers" | "following") => {
    setFollowModalType(type);
    setLoadingFollowList(true);
    try {
      const res = await axiosInstance.get<ProfileUser[]>(
        `/api/users/${activeProfile._id}/${type}`
      );
      setFollowList(res.data || []);
    } catch {
      setFollowList([]);
    } finally {
      setLoadingFollowList(false);
    }
  };

  const handleDownloadInvoice = async (tx: TransactionItem) => {
    try {
      setDownloadingTxId(tx._id);
      const res = await axiosInstance.get<Blob>(
        `/api/payment/invoices/${tx._id}/download`,
        { responseType: "blob" }
      );
      const blobUrl = URL.createObjectURL(res.data);
      const anchor = document.createElement("a");
      anchor.href = blobUrl;
      anchor.download = `${tx.invoiceNumber || "mavix-invoice"}.pdf`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(blobUrl);
    } catch {
      alert("Unable to download invoice right now.");
    } finally {
      setDownloadingTxId(null);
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

  const handleListUserFollow = async (target: ProfileUser) => {
    try {
      const action = target.isFollowing ? "unfollow" : "follow";
      const res = await axiosInstance.post(`/api/users/${target._id}/${action}`);
      setFollowList((prev) =>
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
      console.error("Follow list toggle error:", err);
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

  const currentPlan = (user.subscription || "free").toUpperCase();

  return (
    <div className="min-h-screen bg-background text-foreground">
      {/* Header */}
      <div className="sticky top-0 bg-background/85 backdrop-blur-md border-b border-border z-10">
        <div className="flex items-center px-4 py-3 space-x-5">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => (onBack ? onBack() : router.push("/"))}
            className="p-2 rounded-full hover:bg-accent"
            aria-label="Go back"
          >
            <ArrowLeft className="h-5 w-5 text-foreground" />
          </Button>
          <div>
            <div className="flex items-center gap-1.5">
              <h1 className="text-xl font-extrabold text-foreground">
                {activeProfile.displayName}
              </h1>
              <UserBadge user={activeProfile} />
            </div>
            <p className="text-sm text-muted-foreground">
              {userTweets.length} {userTweets.length === 1 ? "post" : "posts"}
            </p>
          </div>
        </div>
      </div>

      {/* Cover & Avatar */}
      <div className="relative">
        <div className="h-44 sm:h-48 mavix-gradient-bg relative">
          {isOwnProfile && (
            <Button
              variant="ghost"
              size="sm"
              aria-label="Edit profile photo"
              onClick={() => setShowEditModal(true)}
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
            <AvatarFallback>
              {activeProfile.displayName?.[0] ?? "U"}
            </AvatarFallback>
          </Avatar>
        </div>

        <div className="flex justify-end p-4">
          {isOwnProfile ? (
            <Button
              variant="outline"
              className="border-border text-foreground hover:border-[#00B8FF]/60 hover:bg-accent rounded-full px-6"
              onClick={() => setShowEditModal(true)}
            >
              {t("profile.editProfile")}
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
              {isFollowingViewed ? t("profile.following") : t("profile.follow")}
            </Button>
          )}
        </div>
      </div>

      {/* Info & Interests */}
      <div className="px-4 pb-4 mt-10 sm:mt-12 space-y-3">
        <div className="flex items-start justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-extrabold text-foreground">
                {activeProfile.displayName}
              </h1>
              <UserBadge user={activeProfile} showLabels />
            </div>
            <p className="text-muted-foreground">@{activeProfile.username}</p>
          </div>
        </div>

        {activeProfile.bio && (
          <p className="text-foreground">{activeProfile.bio}</p>
        )}

        <div className="flex flex-wrap items-center gap-4 text-muted-foreground text-sm">
          {activeProfile.location && (
            <div className="flex items-center space-x-1">
              <MapPin className="h-4 w-4" />
              <span>{activeProfile.location}</span>
            </div>
          )}
          {activeProfile.website && (
            <div className="flex items-center space-x-1">
              <LinkIcon className="h-4 w-4" />
              <span className="text-[#00B8FF]">{activeProfile.website}</span>
            </div>
          )}
          <div className="flex items-center space-x-1">
            <Calendar className="h-4 w-4" />
            <span>
              Joined{" "}
              {new Date(
                activeProfile.joinedDate || activeProfile.createdAt || Date.now()
              ).toLocaleDateString("en-US", {
                month: "long",
                year: "numeric",
              })}
            </span>
          </div>
        </div>

        {/* User Interests */}
        {activeProfile.interests && activeProfile.interests.length > 0 && (
          <div className="flex flex-wrap gap-1.5 pt-1">
            {activeProfile.interests.map((interest) => (
              <span
                key={interest}
                className="text-xs font-medium px-2.5 py-1 rounded-full bg-[#00B8FF]/10 border border-[#00B8FF]/25 text-[#00B8FF]"
              >
                {interest}
              </span>
            ))}
          </div>
        )}

        {/* Clickable Followers / Following counts */}
        <div className="flex items-center space-x-5 text-sm pt-1">
          <button
            type="button"
            onClick={() => openFollowModal("following")}
            className="hover:underline cursor-pointer"
          >
            <strong className="text-foreground">{followingCount}</strong>{" "}
            <span className="text-muted-foreground">{t("profile.following")}</span>
          </button>
          <button
            type="button"
            onClick={() => openFollowModal("followers")}
            className="hover:underline cursor-pointer"
          >
            <strong className="text-foreground">{followersCount}</strong>{" "}
            <span className="text-muted-foreground">{t("profile.followers")}</span>
          </button>
        </div>

        {isOwnProfile && (
          <div className="pt-2">
            <NotificationSettingsCard />
          </div>
        )}
      </div>

      {/* Profile Tabs */}
      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList
          className={`grid w-full ${
            isOwnProfile ? "grid-cols-4" : "grid-cols-3"
          } bg-transparent border-b border-border rounded-none h-11 p-0`}
        >
          <TabsTrigger
            value="posts"
            className="rounded-none h-full data-[state=active]:bg-transparent data-[state=active]:text-[#00B8FF] data-[state=active]:border-b-2 data-[state=active]:border-[#00B8FF] data-[state=active]:shadow-none text-xs sm:text-sm font-semibold"
          >
            {t("profile.posts")}
          </TabsTrigger>
          <TabsTrigger
            value="replies"
            className="rounded-none h-full data-[state=active]:bg-transparent data-[state=active]:text-[#00B8FF] data-[state=active]:border-b-2 data-[state=active]:border-[#00B8FF] data-[state=active]:shadow-none text-xs sm:text-sm font-semibold"
          >
            {t("profile.replies")}
          </TabsTrigger>
          <TabsTrigger
            value="media"
            className="rounded-none h-full data-[state=active]:bg-transparent data-[state=active]:text-[#00B8FF] data-[state=active]:border-b-2 data-[state=active]:border-[#00B8FF] data-[state=active]:shadow-none text-xs sm:text-sm font-semibold"
          >
            {t("profile.media")}
          </TabsTrigger>
          {isOwnProfile && (
            <TabsTrigger
              value="account"
              className="rounded-none h-full data-[state=active]:bg-transparent data-[state=active]:text-[#00B8FF] data-[state=active]:border-b-2 data-[state=active]:border-[#00B8FF] data-[state=active]:shadow-none text-xs sm:text-sm font-semibold"
            >
              {t("profile.account")}
            </TabsTrigger>
          )}
        </TabsList>

        <TabsContent value="posts" className="mt-0">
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

        <TabsContent value="replies" className="mt-0">
          <div className="divide-y divide-border">
            {loadingReplies ? (
              <p className="py-12 text-center text-muted-foreground">
                Loading replies...
              </p>
            ) : replies.length === 0 ? (
              <p className="py-12 text-center text-muted-foreground">
                No replies yet.
              </p>
            ) : (
              replies.map((reply) => (
                <div key={reply._id} className="p-4 space-y-1.5">
                  {reply.tweetId?.author && (
                    <p className="text-xs text-muted-foreground">
                      Replying to{" "}
                      <button
                        type="button"
                        onClick={() =>
                          reply.tweetId?.author?.username &&
                          onUserClick?.(reply.tweetId.author.username)
                        }
                        className="text-[#00B8FF] hover:underline cursor-pointer"
                      >
                        @{reply.tweetId.author.username}
                      </button>
                      : &ldquo;{reply.tweetId.content.slice(0, 80)}&rdquo;
                    </p>
                  )}
                  <p className="text-foreground text-sm">{reply.content}</p>
                  <p className="text-xs text-muted-foreground">
                    {new Date(reply.createdAt).toLocaleString()}
                  </p>
                </div>
              ))
            )}
          </div>
        </TabsContent>

        <TabsContent value="media" className="mt-0">
          <div className="divide-y divide-border">
            {mediaTweets.length === 0 ? (
              <p className="py-12 text-center text-muted-foreground">
                No image or audio posts yet.
              </p>
            ) : (
              mediaTweets.map((tweet) => (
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

        {isOwnProfile && (
          <TabsContent value="account" className="p-4 space-y-4 mt-0">
            <Card className="bg-card border-border rounded-2xl">
              <CardContent className="p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Shield className="h-5 w-5 text-[#00B8FF]" />
                    <h2 className="text-lg font-extrabold">
                      {t("profile.accountMembership")}
                    </h2>
                  </div>
                  <Button
                    size="sm"
                    onClick={() => router.push("/subscription")}
                    className="mavix-gradient-bg text-white rounded-full border-0"
                  >
                    <Crown className="h-3.5 w-3.5 mr-1.5" />
                    {t("profile.managePlan")}
                  </Button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
                  <div className="p-3 rounded-xl bg-muted/40 border border-border">
                    <p className="text-xs text-muted-foreground">Username</p>
                    <p className="font-semibold">@{user.username}</p>
                  </div>

                  <div className="p-3 rounded-xl bg-muted/40 border border-border">
                    <p className="text-xs text-muted-foreground">Email Address</p>
                    <p className="font-semibold truncate">{user.email}</p>
                  </div>

                  <div className="p-3 rounded-xl bg-muted/40 border border-border">
                    <p className="text-xs text-muted-foreground">Phone Number</p>
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold">
                        {user.phone || "Not provided"}
                      </span>
                      <span
                        className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${
                          user.phoneVerified
                            ? "bg-emerald-500/10 text-emerald-500 border border-emerald-500/30"
                            : "bg-muted text-muted-foreground border border-border"
                        }`}
                      >
                        {user.phoneVerified ? "Verified" : "Unverified"}
                      </span>
                    </div>
                  </div>

                  <div className="p-3 rounded-xl bg-muted/40 border border-border">
                    <p className="text-xs text-muted-foreground">
                      Account Created
                    </p>
                    <p className="font-semibold">
                      {new Date(
                        user.createdAt || user.joinedDate
                      ).toLocaleDateString()}
                    </p>
                  </div>

                  <div className="p-3 rounded-xl bg-muted/40 border border-border">
                    <p className="text-xs text-muted-foreground">
                      Current Subscription Plan
                    </p>
                    <p className="font-bold text-[#00B8FF]">
                      {currentPlan} (
                      {currentPlan === "GOLD"
                        ? "Unlimited posts"
                        : `${user.tweetsThisMonth ?? 0} used this month`}
                      )
                    </p>
                  </div>

                  <div className="p-3 rounded-xl bg-muted/40 border border-border">
                    <p className="text-xs text-muted-foreground">
                      Membership Expiry
                    </p>
                    <p className="font-semibold">
                      {user.subscriptionExpiry
                        ? new Date(user.subscriptionExpiry).toLocaleDateString()
                        : currentPlan === "FREE"
                        ? "No expiry (Free plan)"
                        : "Active"}
                    </p>
                  </div>

                  <div className="p-3 rounded-xl bg-muted/40 border border-border">
                    <p className="text-xs text-muted-foreground">
                      Verification Status
                    </p>
                    <div className="flex items-center gap-1.5 font-semibold">
                      {user.isVerified ? (
                        <>
                          <CheckCircle2 className="h-4 w-4 text-[#00B8FF]" />
                          <span>Verified Account</span>
                        </>
                      ) : (
                        <span className="text-muted-foreground">
                          Not Verified (Admin granted only)
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="p-3 rounded-xl bg-muted/40 border border-border">
                    <p className="text-xs text-muted-foreground">
                      Account Status
                    </p>
                    <p
                      className={`font-semibold capitalize ${
                        user.accountStatus === "suspended"
                          ? "text-destructive"
                          : "text-emerald-500"
                      }`}
                    >
                      {user.accountStatus || "active"}
                    </p>
                  </div>
                </div>
              </CardContent>
            </Card>

            <Card className="bg-card border-border rounded-2xl">
              <CardContent className="p-5 space-y-3">
                <div className="flex items-center gap-2">
                  <CreditCard className="h-4 w-4 text-[#7047FF]" />
                  <h3 className="font-bold">
                    {t("profile.paymentHistoryTitle")} (Razorpay Test Mode)
                  </h3>
                </div>
                {transactions.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    {t("subscription.noTransactions")}
                  </p>
                ) : (
                  <div className="space-y-2">
                    {transactions.map((tx) => {
                      const isCaptured =
                        tx.status === "CAPTURED" || tx.status === "SUCCESS";
                      return (
                        <div
                          key={tx._id}
                          className="flex flex-wrap items-center justify-between gap-2 text-sm p-3 rounded-xl bg-muted/30 border border-border"
                        >
                          <div>
                            <p className="font-semibold">
                              {tx.plan} Plan — ₹{tx.amount}
                            </p>
                            <p className="text-xs text-muted-foreground">
                              {new Date(tx.createdAt).toLocaleString()}
                              {tx.invoiceNumber ? ` • ${tx.invoiceNumber}` : ""}
                            </p>
                          </div>
                          <div className="flex items-center gap-2">
                            <span
                              className={`text-xs font-semibold px-2.5 py-0.5 rounded-full ${
                                isCaptured
                                  ? "bg-emerald-500/10 text-emerald-500"
                                  : tx.status === "FAILED"
                                  ? "bg-destructive/10 text-destructive"
                                  : "bg-muted text-muted-foreground"
                              }`}
                            >
                              {tx.status}
                            </span>
                            {isCaptured && (
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                disabled={downloadingTxId === tx._id}
                                onClick={() => handleDownloadInvoice(tx)}
                                className="h-7 rounded-full text-xs"
                              >
                                <Download className="h-3 w-3 mr-1" />
                                {t("subscription.downloadInvoice")}
                              </Button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Login History & Active Sessions inside Profile */}
            <LoginHistorySection />

            {/* Verified Language Switcher inside Profile */}
            <LanguageSwitcherCard
              onMissingPhoneAction={() => setShowEditModal(true)}
            />
          </TabsContent>
        )}
      </Tabs>

      {/* Followers / Following List Modal */}
      {followModalType && (
        <div className="fixed inset-0 bg-black/75 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <Card className="w-full max-w-md bg-card border-border text-card-foreground rounded-2xl max-h-[80vh] flex flex-col">
            <div className="flex items-center justify-between p-4 border-b border-border">
              <h3 className="text-lg font-extrabold capitalize">
                {followModalType}
              </h3>
              <Button
                variant="ghost"
                size="icon"
                onClick={() => setFollowModalType(null)}
                className="rounded-full"
              >
                <X className="h-4 w-4" />
              </Button>
            </div>

            <div className="overflow-y-auto divide-y divide-border p-2">
              {loadingFollowList ? (
                <p className="py-8 text-center text-sm text-muted-foreground">
                  Loading...
                </p>
              ) : followList.length === 0 ? (
                <p className="py-8 text-center text-sm text-muted-foreground">
                  No {followModalType} yet.
                </p>
              ) : (
                followList.map((item) => {
                  const isSelf = item._id === user._id;
                  return (
                    <div
                      key={item._id}
                      className="flex items-center justify-between gap-3 p-3"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setFollowModalType(null);
                          onUserClick?.(item.username);
                        }}
                        className="flex items-center gap-3 min-w-0 text-left flex-1 cursor-pointer"
                      >
                        <Avatar className="h-10 w-10">
                          <AvatarImage src={item.avatar} />
                          <AvatarFallback>
                            {item.displayName?.[0] ?? "U"}
                          </AvatarFallback>
                        </Avatar>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1">
                            <span className="font-bold truncate hover:text-[#00B8FF]">
                              {item.displayName}
                            </span>
                            <UserBadge user={item} />
                          </div>
                          <p className="text-xs text-muted-foreground truncate">
                            @{item.username}
                          </p>
                        </div>
                      </button>
                      {!isSelf && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => handleListUserFollow(item)}
                          className={
                            item.isFollowing
                              ? "rounded-full"
                              : "mavix-gradient-bg text-white border-0 rounded-full"
                          }
                        >
                          {item.isFollowing ? "Following" : "Follow"}
                        </Button>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </Card>
        </div>
      )}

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
