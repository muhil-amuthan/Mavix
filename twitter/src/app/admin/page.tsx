"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ShieldAlert,
  Users,
  BarChart3,
  Crown,
  FileText,
  Flag,
  CheckCircle2,
  AlertCircle,
  BadgeCheck,
  Ban,
  Trash2,
  Save,
  RefreshCw,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import axiosInstance from "@/lib/axios";
import { MavixLogo } from "@/components/MavixLogo";
import ThemeToggle from "@/components/ThemeToggle";
import UserBadge from "@/components/UserBadge";
import { MavixLoadingScreen } from "@/components/MavixSplash";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { SiteContentData, DEFAULT_SITE_CONTENT } from "@/lib/siteContent";

interface AdminStats {
  users: { total: number; active: number; suspended: number; verified: number };
  subscriptions: {
    free: number;
    bronze: number;
    silver: number;
    gold: number;
    capturedPaymentsCount: number;
    testRevenueInr: number;
  };
  content: {
    totalPosts: number;
    audioPosts: number;
    imagePosts: number;
    totalComments: number;
    openReports: number;
  };
}

interface AdminUserItem {
  _id: string;
  username: string;
  displayName: string;
  email: string;
  phone?: string;
  avatar: string;
  role: "user" | "admin";
  isVerified: boolean;
  verifiedBadge: string;
  subscription: string;
  accountStatus: "active" | "suspended" | "deactivated";
  tweetsThisMonth?: number;
  createdAt?: string;
}

interface AdminPlanItem {
  key: "BRONZE" | "SILVER" | "GOLD";
  label: string;
  priceInr: number;
  tweetLimit: number;
  durationDays: number;
  description: string;
  features: string[];
  badgeText?: string;
  highlighted?: boolean;
  isActive?: boolean;
}

interface AdminReportItem {
  _id: string;
  reason: string;
  details?: string;
  status: "OPEN" | "RESOLVED" | "DISMISSED";
  createdAt: string;
  reporterId?: { _id: string; username: string; displayName: string };
  tweetId?: {
    _id: string;
    content: string;
    author?: { _id: string; username: string; displayName: string };
  } | null;
}

interface AdminPostItem {
  _id: string;
  content: string;
  likes: number;
  retweets: number;
  comments: number;
  isAudioTweet?: boolean;
  image?: string | null;
  createdAt: string;
  author?: {
    _id: string;
    username: string;
    displayName: string;
    isVerified?: boolean;
    subscription?: string;
  };
}

export default function AdminDashboardPage() {
  const { user, isLoading } = useAuth();
  const isAdmin = Boolean(user?.isAdmin || user?.role === "admin");

  const [tab, setTab] = useState("overview");
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [users, setUsers] = useState<AdminUserItem[]>([]);
  const [userSearch, setUserSearch] = useState("");
  const [plans, setPlans] = useState<AdminPlanItem[]>([]);
  const [contentForm, setContentForm] =
    useState<SiteContentData>(DEFAULT_SITE_CONTENT);
  const [reports, setReports] = useState<AdminReportItem[]>([]);
  const [posts, setPosts] = useState<AdminPostItem[]>([]);
  const [banner, setBanner] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadAll = async () => {
    try {
      const [statsRes, usersRes, plansRes, contentRes, reportsRes, postsRes] =
        await Promise.all([
          axiosInstance.get<AdminStats>("/api/admin/stats"),
          axiosInstance.get<AdminUserItem[]>("/api/admin/users", {
            params: userSearch.trim() ? { q: userSearch.trim() } : {},
          }),
          axiosInstance.get<AdminPlanItem[]>("/api/admin/plans"),
          axiosInstance.get<SiteContentData>("/api/admin/content"),
          axiosInstance.get<AdminReportItem[]>("/api/admin/reports"),
          axiosInstance.get<AdminPostItem[]>("/api/admin/posts"),
        ]);
      setStats(statsRes.data);
      setUsers(usersRes.data || []);
      setPlans(plansRes.data || []);
      if (contentRes.data) {
        setContentForm({ ...DEFAULT_SITE_CONTENT, ...contentRes.data });
      }
      setReports(reportsRes.data || []);
      setPosts(postsRes.data || []);
    } catch (err: any) {
      setBanner({
        type: "error",
        text: err?.response?.data?.error || "Failed to load admin data",
      });
    }
  };

  useEffect(() => {
    if (user && isAdmin) {
      loadAll();
    }
  }, [user?._id, isAdmin]);

  if (isLoading) {
    return <MavixLoadingScreen message="Verifying administrator session..." />;
  }

  if (!user || !isAdmin) {
    return (
      <div className="min-h-screen bg-background text-foreground flex flex-col items-center justify-center p-6 text-center space-y-4">
        <ShieldAlert className="h-12 w-12 text-destructive" />
        <h1 className="text-2xl font-extrabold">403 — Administrator Access Required</h1>
        <p className="text-sm text-muted-foreground max-w-md">
          This area is protected by backend Firebase RBAC checks. Sign in with an
          authorized administrator account to manage Mavix.
        </p>
        <Link href="/">
          <Button className="mavix-gradient-bg text-white rounded-full border-0 px-6">
            Return to Mavix Home
          </Button>
        </Link>
      </div>
    );
  }

  const toggleVerification = async (target: AdminUserItem) => {
    try {
      setBusyId(target._id);
      const res = await axiosInstance.patch<AdminUserItem>(
        `/api/admin/users/${target._id}/verification`,
        { isVerified: !target.isVerified }
      );
      setUsers((prev) =>
        prev.map((u) => (u._id === target._id ? res.data : u))
      );
      setBanner({
        type: "success",
        text: `${!target.isVerified ? "Granted" : "Revoked"} verification badge for @${target.username}`,
      });
    } catch (err: any) {
      setBanner({
        type: "error",
        text: err?.response?.data?.error || "Failed to update verification",
      });
    } finally {
      setBusyId(null);
    }
  };

  const changeUserMembership = async (target: AdminUserItem, plan: string) => {
    try {
      setBusyId(target._id);
      const res = await axiosInstance.patch<AdminUserItem>(
        `/api/admin/users/${target._id}/membership`,
        { plan }
      );
      setUsers((prev) =>
        prev.map((u) => (u._id === target._id ? res.data : u))
      );
      setBanner({
        type: "success",
        text: `Updated @${target.username} plan to ${plan}`,
      });
    } catch (err: any) {
      setBanner({
        type: "error",
        text: err?.response?.data?.error || "Failed to update membership",
      });
    } finally {
      setBusyId(null);
    }
  };

  const toggleSuspend = async (target: AdminUserItem) => {
    const nextStatus =
      target.accountStatus === "suspended" ? "active" : "suspended";
    try {
      setBusyId(target._id);
      const res = await axiosInstance.patch<AdminUserItem>(
        `/api/admin/users/${target._id}/status`,
        { accountStatus: nextStatus }
      );
      setUsers((prev) =>
        prev.map((u) => (u._id === target._id ? res.data : u))
      );
      setBanner({
        type: "success",
        text: `Set @${target.username} status to ${nextStatus}`,
      });
    } catch (err: any) {
      setBanner({
        type: "error",
        text: err?.response?.data?.error || "Failed to update user status",
      });
    } finally {
      setBusyId(null);
    }
  };

  const savePlan = async (plan: AdminPlanItem) => {
    try {
      setBusyId(plan.key);
      const res = await axiosInstance.put<AdminPlanItem>(
        `/api/admin/plans/${plan.key}`,
        plan
      );
      setPlans((prev) =>
        prev.map((p) => (p.key === plan.key ? res.data : p))
      );
      setBanner({
        type: "success",
        text: `Saved ${plan.label} plan (₹${res.data.priceInr})`,
      });
    } catch (err: any) {
      setBanner({
        type: "error",
        text: err?.response?.data?.error || "Failed to save plan",
      });
    } finally {
      setBusyId(null);
    }
  };

  const saveContent = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setBusyId("site-content");
      const res = await axiosInstance.put<SiteContentData>(
        "/api/admin/content",
        contentForm
      );
      setContentForm({ ...DEFAULT_SITE_CONTENT, ...res.data });
      setBanner({
        type: "success",
        text: "Website content & branding updated in MongoDB.",
      });
    } catch (err: any) {
      setBanner({
        type: "error",
        text: err?.response?.data?.error || "Failed to save website content",
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleDeletePost = async (tweetId: string) => {
    if (!window.confirm("Permanently remove this post?")) return;
    try {
      setBusyId(tweetId);
      await axiosInstance.delete(`/api/admin/posts/${tweetId}`);
      setPosts((prev) => prev.filter((p) => p._id !== tweetId));
      setBanner({ type: "success", text: "Post removed by administrator." });
      loadAll();
    } catch (err: any) {
      setBanner({
        type: "error",
        text: err?.response?.data?.error || "Failed to delete post",
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleResolveReport = async (
    reportId: string,
    status: "RESOLVED" | "DISMISSED",
    deletePost: boolean
  ) => {
    try {
      setBusyId(reportId);
      await axiosInstance.patch(`/api/admin/reports/${reportId}`, {
        status,
        deletePost,
      });
      setBanner({
        type: "success",
        text: deletePost
          ? "Report resolved and post deleted."
          : `Report marked ${status}.`,
      });
      loadAll();
    } catch (err: any) {
      setBanner({
        type: "error",
        text: err?.response?.data?.error || "Failed to process report",
      });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col">
      <header className="border-b border-border bg-card/60 backdrop-blur-md sticky top-0 z-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3.5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="p-2 rounded-full border border-border bg-card hover:border-[#00B8FF]/60"
              aria-label="Back to Feed"
            >
              <ArrowLeft className="h-4 w-4" />
            </Link>
            <MavixLogo layout="horizontal" size="sm" variant="gradient" />
            <span className="hidden sm:inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#7047FF]/15 border border-[#7047FF]/40 text-[#7047FF] text-xs font-bold">
              Admin Console
            </span>
          </div>

          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={loadAll}
              className="rounded-full"
            >
              <RefreshCw className="h-3.5 w-3.5 mr-1.5" />
              Refresh
            </Button>
            <ThemeToggle compact />
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 space-y-6">
        {banner && (
          <div
            className={`rounded-2xl border px-4 py-3 flex items-center justify-between text-sm ${
              banner.type === "success"
                ? "bg-emerald-500/10 border-emerald-500/40 text-emerald-400"
                : "bg-destructive/10 border-destructive/40 text-destructive"
            }`}
          >
            <div className="flex items-center gap-2">
              {banner.type === "success" ? (
                <CheckCircle2 className="h-4 w-4 shrink-0" />
              ) : (
                <AlertCircle className="h-4 w-4 shrink-0" />
              )}
              <span>{banner.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setBanner(null)}
              className="text-xs underline ml-4 cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        <Tabs value={tab} onValueChange={setTab} className="space-y-6">
          <TabsList className="flex flex-wrap gap-1 h-auto bg-card border border-border p-1.5 rounded-2xl">
            <TabsTrigger value="overview" className="rounded-xl gap-1.5">
              <BarChart3 className="h-4 w-4" /> Overview
            </TabsTrigger>
            <TabsTrigger value="users" className="rounded-xl gap-1.5">
              <Users className="h-4 w-4" /> Users &amp; Badges
            </TabsTrigger>
            <TabsTrigger value="plans" className="rounded-xl gap-1.5">
              <Crown className="h-4 w-4" /> Plans &amp; Pricing
            </TabsTrigger>
            <TabsTrigger value="content" className="rounded-xl gap-1.5">
              <FileText className="h-4 w-4" /> Website Content
            </TabsTrigger>
            <TabsTrigger value="moderation" className="rounded-xl gap-1.5">
              <Flag className="h-4 w-4" /> Posts &amp; Reports (
              {stats?.content.openReports ?? 0})
            </TabsTrigger>
          </TabsList>

          {/* OVERVIEW */}
          <TabsContent value="overview">
            {stats ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <Card className="bg-card border-border rounded-2xl">
                  <CardContent className="p-5 space-y-1">
                    <p className="text-xs text-muted-foreground">Total Users</p>
                    <p className="text-3xl font-extrabold">{stats.users.total}</p>
                    <p className="text-xs text-muted-foreground">
                      {stats.users.active} active • {stats.users.suspended} suspended
                    </p>
                  </CardContent>
                </Card>

                <Card className="bg-card border-border rounded-2xl">
                  <CardContent className="p-5 space-y-1">
                    <p className="text-xs text-muted-foreground">Verified &amp; Gold</p>
                    <p className="text-3xl font-extrabold text-[#00B8FF]">
                      {stats.users.verified} / {stats.subscriptions.gold}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      Verified badges / Gold members
                    </p>
                  </CardContent>
                </Card>

                <Card className="bg-card border-border rounded-2xl">
                  <CardContent className="p-5 space-y-1">
                    <p className="text-xs text-muted-foreground">Content Volume</p>
                    <p className="text-3xl font-extrabold">
                      {stats.content.totalPosts}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {stats.content.imagePosts} images • {stats.content.audioPosts} audio •{" "}
                      {stats.content.totalComments} replies
                    </p>
                  </CardContent>
                </Card>

                <Card className="bg-card border-border rounded-2xl">
                  <CardContent className="p-5 space-y-1">
                    <p className="text-xs text-muted-foreground">
                      Test Mode Revenue
                    </p>
                    <p className="text-3xl font-extrabold text-[#7047FF]">
                      ₹{stats.subscriptions.testRevenueInr.toLocaleString("en-IN")}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {stats.subscriptions.capturedPaymentsCount} captured • Bronze:{" "}
                      {stats.subscriptions.bronze}, Silver:{" "}
                      {stats.subscriptions.silver}
                    </p>
                  </CardContent>
                </Card>
              </div>
            ) : (
              <p className="text-muted-foreground text-sm">Loading stats...</p>
            )}
          </TabsContent>

          {/* USERS & BADGES */}
          <TabsContent value="users" className="space-y-4">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                loadAll();
              }}
              className="flex gap-2 max-w-md"
            >
              <Input
                placeholder="Search by username, name, or email..."
                value={userSearch}
                onChange={(e) => setUserSearch(e.target.value)}
                className="rounded-xl"
              />
              <Button type="submit" variant="outline" className="rounded-xl">
                Search
              </Button>
            </form>

            <div className="space-y-3">
              {users.map((u) => (
                <Card key={u._id} className="bg-card border-border rounded-2xl">
                  <CardContent className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-bold">{u.displayName}</span>
                        <UserBadge user={u} showLabels />
                        {u.role === "admin" && (
                          <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-[#7047FF]/15 text-[#7047FF]">
                            ADMIN
                          </span>
                        )}
                        {u.accountStatus === "suspended" && (
                          <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-destructive/15 text-destructive">
                            SUSPENDED
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-muted-foreground truncate">
                        @{u.username} • {u.email}{" "}
                        {u.phone ? `• ${u.phone}` : ""}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        Plan: <strong className="uppercase">{u.subscription}</strong> • Posts:{" "}
                        {u.tweetsThisMonth ?? 0}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busyId === u._id}
                        onClick={() => toggleVerification(u)}
                        className="rounded-full text-xs"
                      >
                        <BadgeCheck className="h-3.5 w-3.5 mr-1 text-[#00B8FF]" />
                        {u.isVerified ? "Revoke Verified" : "Grant Verified"}
                      </Button>

                      <select
                        aria-label={`Plan for ${u.username}`}
                        value={(u.subscription || "free").toUpperCase()}
                        disabled={busyId === u._id}
                        onChange={(e) => changeUserMembership(u, e.target.value)}
                        className="h-8 rounded-full border border-border bg-background px-3 text-xs font-semibold"
                      >
                        <option value="FREE">FREE</option>
                        <option value="BRONZE">BRONZE</option>
                        <option value="SILVER">SILVER</option>
                        <option value="GOLD">GOLD</option>
                      </select>

                      {u._id !== user._id && (
                        <Button
                          size="sm"
                          variant={
                            u.accountStatus === "suspended"
                              ? "default"
                              : "destructive"
                          }
                          disabled={busyId === u._id}
                          onClick={() => toggleSuspend(u)}
                          className="rounded-full text-xs"
                        >
                          <Ban className="h-3.5 w-3.5 mr-1" />
                          {u.accountStatus === "suspended"
                            ? "Reactivate"
                            : "Suspend"}
                        </Button>
                      )}
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          </TabsContent>

          {/* PLANS & PRICING */}
          <TabsContent value="plans" className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {plans.map((plan) => (
              <Card key={plan.key} className="bg-card border-border rounded-2xl">
                <CardHeader>
                  <CardTitle className="flex items-center justify-between">
                    <span>{plan.key} Plan</span>
                    <span className="text-sm text-[#00B8FF]">
                      ₹{plan.priceInr}
                    </span>
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-3 text-sm">
                  <div className="space-y-1">
                    <Label>Display Label</Label>
                    <Input
                      value={plan.label}
                      onChange={(e) =>
                        setPlans((prev) =>
                          prev.map((p) =>
                            p.key === plan.key ? { ...p, label: e.target.value } : p
                          )
                        )
                      }
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div className="space-y-1">
                      <Label>Price (INR)</Label>
                      <Input
                        type="number"
                        value={plan.priceInr}
                        onChange={(e) =>
                          setPlans((prev) =>
                            prev.map((p) =>
                              p.key === plan.key
                                ? { ...p, priceInr: Number(e.target.value) }
                                : p
                            )
                          )
                        }
                      />
                    </div>
                    <div className="space-y-1">
                      <Label>Post Limit (-1 unlim.)</Label>
                      <Input
                        type="number"
                        value={plan.tweetLimit}
                        onChange={(e) =>
                          setPlans((prev) =>
                            prev.map((p) =>
                              p.key === plan.key
                                ? { ...p, tweetLimit: Number(e.target.value) }
                                : p
                            )
                          )
                        }
                      />
                    </div>
                  </div>
                  <div className="space-y-1">
                    <Label>Description</Label>
                    <Textarea
                      value={plan.description}
                      onChange={(e) =>
                        setPlans((prev) =>
                          prev.map((p) =>
                            p.key === plan.key
                              ? { ...p, description: e.target.value }
                              : p
                          )
                        )
                      }
                    />
                  </div>
                  <div className="space-y-1">
                    <Label>Features (one per line)</Label>
                    <Textarea
                      rows={4}
                      value={plan.features.join("\n")}
                      onChange={(e) =>
                        setPlans((prev) =>
                          prev.map((p) =>
                            p.key === plan.key
                              ? { ...p, features: e.target.value.split("\n") }
                              : p
                          )
                        )
                      }
                    />
                  </div>
                  <Button
                    onClick={() => savePlan(plan)}
                    disabled={busyId === plan.key}
                    className="w-full mavix-gradient-bg text-white rounded-full border-0"
                  >
                    <Save className="h-4 w-4 mr-1.5" />
                    {busyId === plan.key ? "Saving..." : `Save ${plan.label}`}
                  </Button>
                </CardContent>
              </Card>
            ))}
          </TabsContent>

          {/* WEBSITE CONTENT */}
          <TabsContent value="content">
            <Card className="bg-card border-border rounded-2xl">
              <CardHeader>
                <CardTitle>Website Content &amp; Branding</CardTitle>
              </CardHeader>
              <CardContent>
                <form onSubmit={saveContent} className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div className="space-y-1">
                      <Label>Brand Name</Label>
                      <Input
                        value={contentForm.brandName}
                        onChange={(e) =>
                          setContentForm((c) => ({ ...c, brandName: e.target.value }))
                        }
                      />
                    </div>
                    <div className="space-y-1">
                      <Label>Primary Tagline</Label>
                      <Input
                        value={contentForm.primaryTagline}
                        onChange={(e) =>
                          setContentForm((c) => ({
                            ...c,
                            primaryTagline: e.target.value,
                          }))
                        }
                      />
                    </div>
                    <div className="space-y-1">
                      <Label>Secondary Tagline</Label>
                      <Input
                        value={contentForm.secondaryTagline}
                        onChange={(e) =>
                          setContentForm((c) => ({
                            ...c,
                            secondaryTagline: e.target.value,
                          }))
                        }
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1">
                      <Label>Hero Headline</Label>
                      <Input
                        value={contentForm.heroHeadline}
                        onChange={(e) =>
                          setContentForm((c) => ({
                            ...c,
                            heroHeadline: e.target.value,
                          }))
                        }
                      />
                    </div>
                    <div className="space-y-1">
                      <Label>About Page Title</Label>
                      <Input
                        value={contentForm.aboutTitle}
                        onChange={(e) =>
                          setContentForm((c) => ({ ...c, aboutTitle: e.target.value }))
                        }
                      />
                    </div>
                  </div>

                  <div className="space-y-1">
                    <Label>Hero Description</Label>
                    <Textarea
                      value={contentForm.heroDescription}
                      onChange={(e) =>
                        setContentForm((c) => ({
                          ...c,
                          heroDescription: e.target.value,
                        }))
                      }
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1">
                      <Label>About Mavix</Label>
                      <Textarea
                        value={contentForm.aboutDescription}
                        onChange={(e) =>
                          setContentForm((c) => ({
                            ...c,
                            aboutDescription: e.target.value,
                          }))
                        }
                      />
                    </div>
                    <div className="space-y-1">
                      <Label>Platform Description</Label>
                      <Textarea
                        value={contentForm.platformDescription}
                        onChange={(e) =>
                          setContentForm((c) => ({
                            ...c,
                            platformDescription: e.target.value,
                          }))
                        }
                      />
                    </div>
                    <div className="space-y-1">
                      <Label>Mission</Label>
                      <Textarea
                        value={contentForm.mission}
                        onChange={(e) =>
                          setContentForm((c) => ({ ...c, mission: e.target.value }))
                        }
                      />
                    </div>
                    <div className="space-y-1">
                      <Label>Vision</Label>
                      <Textarea
                        value={contentForm.vision}
                        onChange={(e) =>
                          setContentForm((c) => ({ ...c, vision: e.target.value }))
                        }
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div className="space-y-1">
                      <Label>Contact Email</Label>
                      <Input
                        value={contentForm.contactEmail}
                        onChange={(e) =>
                          setContentForm((c) => ({
                            ...c,
                            contactEmail: e.target.value,
                          }))
                        }
                      />
                    </div>
                    <div className="space-y-1">
                      <Label>Contact Location</Label>
                      <Input
                        value={contentForm.contactLocation}
                        onChange={(e) =>
                          setContentForm((c) => ({
                            ...c,
                            contactLocation: e.target.value,
                          }))
                        }
                      />
                    </div>
                    <div className="space-y-1">
                      <Label>Footer Text</Label>
                      <Input
                        value={contentForm.footerText}
                        onChange={(e) =>
                          setContentForm((c) => ({
                            ...c,
                            footerText: e.target.value,
                          }))
                        }
                      />
                    </div>
                  </div>

                  <Button
                    type="submit"
                    disabled={busyId === "site-content"}
                    className="mavix-gradient-bg text-white rounded-full px-8 border-0"
                  >
                    <Save className="h-4 w-4 mr-1.5" />
                    {busyId === "site-content"
                      ? "Saving Content..."
                      : "Save Website Content"}
                  </Button>
                </form>
              </CardContent>
            </Card>
          </TabsContent>

          {/* POSTS & REPORTS */}
          <TabsContent value="moderation" className="space-y-6">
            <Card className="bg-card border-border rounded-2xl">
              <CardHeader>
                <CardTitle>Reported Content ({reports.length})</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                {reports.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    No post reports submitted yet.
                  </p>
                ) : (
                  reports.map((rep) => (
                    <div
                      key={rep._id}
                      className="p-4 rounded-xl border border-border bg-muted/20 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-500">
                            {rep.status}
                          </span>
                          <span className="text-sm font-semibold">
                            Reason: {rep.reason}
                          </span>
                        </div>
                        <p className="text-xs text-muted-foreground">
                          Reported by @{rep.reporterId?.username || "unknown"}
                        </p>
                        {rep.tweetId ? (
                          <p className="text-sm text-foreground">
                            &ldquo;{rep.tweetId.content}&rdquo; — @
                            {rep.tweetId.author?.username}
                          </p>
                        ) : (
                          <p className="text-xs italic text-muted-foreground">
                            Post already deleted
                          </p>
                        )}
                      </div>

                      {rep.status === "OPEN" && (
                        <div className="flex gap-2">
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={busyId === rep._id}
                            onClick={() =>
                              handleResolveReport(rep._id, "DISMISSED", false)
                            }
                            className="rounded-full text-xs"
                          >
                            Dismiss
                          </Button>
                          {rep.tweetId && (
                            <Button
                              size="sm"
                              variant="destructive"
                              disabled={busyId === rep._id}
                              onClick={() =>
                                handleResolveReport(rep._id, "RESOLVED", true)
                              }
                              className="rounded-full text-xs"
                            >
                              Delete Post
                            </Button>
                          )}
                        </div>
                      )}
                    </div>
                  ))
                )}
              </CardContent>
            </Card>

            <Card className="bg-card border-border rounded-2xl">
              <CardHeader>
                <CardTitle>Recent Posts ({posts.length})</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2.5">
                {posts.map((p) => (
                  <div
                    key={p._id}
                    className="p-3.5 rounded-xl border border-border flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-xs text-muted-foreground">
                        @{p.author?.username || "unknown"} •{" "}
                        {new Date(p.createdAt).toLocaleString()}
                      </p>
                      <p className="text-sm truncate">{p.content}</p>
                    </div>
                    <Button
                      size="sm"
                      variant="destructive"
                      disabled={busyId === p._id}
                      onClick={() => handleDeletePost(p._id)}
                      className="rounded-full shrink-0"
                    >
                      <Trash2 className="h-3.5 w-3.5 mr-1" /> Delete
                    </Button>
                  </div>
                ))}
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </main>
    </div>
  );
}
