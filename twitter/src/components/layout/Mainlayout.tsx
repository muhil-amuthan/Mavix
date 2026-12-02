"use client";
import { useAuth } from "@/context/AuthContext";
import React, { useEffect, useState } from "react";
import { Bell, Home, LogOut, Search, User, Settings } from "lucide-react";
import { io } from "socket.io-client";
import { useTranslation } from "react-i18next";
import Sidebar from "./Sidebar";
import RightSidebar from "./Rightsidebar";
import ProfilePage from "../ProfilePage";
import SearchPage from "../SearchPage";
import NotificationsPage from "../NotificationsPage";
import Feed from "../Feed";
import ThemeToggle from "../ThemeToggle";
import { MavixLogo } from "../MavixLogo";
import { MavixLoadingScreen, MobileSplashOverlay } from "../MavixSplash";
import OnboardingView from "../OnboardingView";
import axiosInstance from "@/lib/axios";
import { getBackendUrl } from "@/lib/env";
import { notifyKeywordTweet } from "@/lib/browserNotifications";
import SettingsPage from "../SettingsPage";

const Mainlayout = ({
  children,
  initialPage = "home",
}: {
  children: React.ReactNode;
  initialPage?: string;
}) => {
  const { t } = useTranslation();
  const { user, isLoading, logout } = useAuth();
  const [currentPage, setCurrentPage] = useState(initialPage);
  const [viewedProfile, setViewedProfile] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [unreadCount, setUnreadCount] = useState(0);

  useEffect(() => {
    if (!user) return;
    const fetchUnread = async () => {
      try {
        const res = await axiosInstance.get<{ unreadCount: number }>(
          "/api/notifications/unread-count"
        );
        setUnreadCount(res.data?.unreadCount ?? 0);
      } catch {
        // Ignore if backend is offline
      }
    };
    fetchUnread();
  }, [user?._id, currentPage]);

  // Real-time Socket.IO listener for newly created tweets + browser keyword notifications
  useEffect(() => {
    if (!user) return;
    const backendUrl = getBackendUrl();
    if (!backendUrl) return;

    const socket = io(backendUrl, {
      withCredentials: true,
      transports: ["websocket", "polling"],
    });

    socket.on("tweet:new", (newTweet: any) => {
      if (!newTweet?._id) return;
      notifyKeywordTweet(
        newTweet,
        Boolean(user.notificationsEnabled),
        t("notifications.importantTweet")
      );
      window.dispatchEvent(
        new CustomEvent("mavix:tweet-new", { detail: newTweet })
      );
    });

    return () => {
      socket.disconnect();
    };
  }, [user?._id, user?.notificationsEnabled, t]);

  if (isLoading) {
    return <MavixLoadingScreen message={t("brand.tagline")} />;
  }

  // If user is not logged in → show children (landing / login / signup pages)
  if (!user) {
    return <>{children}</>;
  }

  // Enforce onboarding completion (username, phone, >=2 interests) for all accounts
  if (!user.profileCompleted) {
    return <OnboardingView />;
  }

  const handleNavigate = (page: string) => {
    if (page === "profile") {
      setViewedProfile(null);
    }
    setCurrentPage(page);
  };

  const handleOpenUserProfile = (identifier: string) => {
    setViewedProfile(identifier);
    setCurrentPage("profile");
  };

  const handleSearch = (query: string) => {
    setSearchQuery(query);
    setCurrentPage("explore");
  };

  const renderMainContent = () => {
    if (currentPage === "profile") {
      return (
        <ProfilePage
          viewedIdentifier={viewedProfile}
          onBack={() => setCurrentPage("home")}
          onUserClick={handleOpenUserProfile}
        />
      );
    }
    if (currentPage === "explore") {
      return (
        <SearchPage
          initialQuery={searchQuery}
          onUserClick={handleOpenUserProfile}
        />
      );
    }
    if (currentPage === "settings") {
      return <SettingsPage onNavigate={handleNavigate} />;
    }
    if (currentPage === "notifications") {
      return (
        <NotificationsPage
          onUnreadCountChange={setUnreadCount}
          onUserClick={handleOpenUserProfile}
        />
      );
    }
    if (currentPage === "home") {
      return <Feed onUserClick={handleOpenUserProfile} />;
    }
    return children;
  };

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col md:flex-row md:justify-center">
      <MobileSplashOverlay />

      {/* Mobile Top Navbar (< md) */}
      <header className="md:hidden sticky top-0 z-30 flex items-center justify-between px-4 py-2.5 bg-background/90 backdrop-blur-md border-b border-border">
        <button
          type="button"
          onClick={() => handleNavigate("home")}
          className="cursor-pointer"
          aria-label="Mavix Home"
        >
          <MavixLogo layout="horizontal" size="sm" variant="gradient" />
        </button>

        <div className="flex items-center gap-2">
          <ThemeToggle compact />
          <button
            type="button"
            onClick={logout}
            aria-label={t("nav.logout")}
            title={t("nav.logout")}
            className="h-9 w-9 rounded-full border border-border bg-card/80 flex items-center justify-center text-muted-foreground hover:text-destructive hover:border-destructive/50 transition-colors cursor-pointer"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </header>

      {/* Tablet & Desktop Left Sidebar */}
      <aside className="hidden md:block w-20 lg:w-64 shrink-0 border-r border-border">
        <Sidebar
          currentPage={currentPage}
          onNavigate={handleNavigate}
          unreadNotifications={unreadCount}
        />
      </aside>

      {/* Center Column */}
      <main className="flex-1 w-full max-w-2xl md:border-r border-border pb-20 md:pb-0">
        {user.accountStatus === "suspended" && (
          <div className="bg-destructive/15 border-b border-destructive/40 px-4 py-3 text-destructive text-sm font-medium">
            Your Mavix account is currently suspended. Posting, commenting, and uploads are disabled.
          </div>
        )}
        {renderMainContent()}
      </main>

      {/* Desktop Right Sidebar */}
      <aside className="hidden lg:block w-80 shrink-0">
        <RightSidebar
          onSearch={handleSearch}
          onSelectUser={handleOpenUserProfile}
        />
      </aside>

      {/* Mobile Bottom Navigation Bar (< md) */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-background/95 backdrop-blur-md border-t border-border flex items-center justify-around py-2 px-2">
        <button
          type="button"
          onClick={() => handleNavigate("home")}
          aria-label={t("nav.home")}
          className={`p-2.5 rounded-full transition-colors cursor-pointer ${
            currentPage === "home"
              ? "text-[#00B8FF] bg-[#00B8FF]/10"
              : "text-muted-foreground hover:text-[#00B8FF]"
          }`}
        >
          <Home className="h-6 w-6" />
        </button>

        <button
          type="button"
          onClick={() => handleNavigate("explore")}
          aria-label={t("nav.explore")}
          className={`p-2.5 rounded-full transition-colors cursor-pointer ${
            currentPage === "explore"
              ? "text-[#00B8FF] bg-[#00B8FF]/10"
              : "text-muted-foreground hover:text-[#00B8FF]"
          }`}
        >
          <Search className="h-6 w-6" />
        </button>

        <button
          type="button"
          onClick={() => handleNavigate("notifications")}
          aria-label={t("nav.notifications")}
          className={`relative p-2.5 rounded-full transition-colors cursor-pointer ${
            currentPage === "notifications"
              ? "text-[#00B8FF] bg-[#00B8FF]/10"
              : "text-muted-foreground hover:text-[#00B8FF]"
          }`}
        >
          <Bell className="h-6 w-6" />
          {unreadCount > 0 && (
            <span className="absolute top-1 right-1 bg-[#00B8FF] text-[#050B1A] font-bold text-[10px] rounded-full h-4 min-w-4 px-1 flex items-center justify-center">
              {unreadCount > 99 ? "99+" : unreadCount}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => handleNavigate("settings")}
          aria-label={t("nav.settings")}
          className={`p-2.5 rounded-full transition-colors cursor-pointer ${
            currentPage === "settings"
              ? "text-[#00B8FF] bg-[#00B8FF]/10"
              : "text-muted-foreground hover:text-[#00B8FF]"
          }`}
        >
          <Settings className="h-6 w-6" />
        </button>

        <button
          type="button"
          onClick={() => handleNavigate("profile")}
          aria-label={t("nav.profile")}
          className={`p-2.5 rounded-full transition-colors cursor-pointer ${
            currentPage === "profile"
              ? "text-[#00B8FF] bg-[#00B8FF]/10"
              : "text-muted-foreground hover:text-[#00B8FF]"
          }`}
        >
          <User className="h-6 w-6" />
        </button>
      </nav>
    </div>
  );
};

export default Mainlayout;
