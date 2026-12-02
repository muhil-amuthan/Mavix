"use client";

import React, { useEffect, useState } from "react";
import { Bell, BellOff, AlertTriangle, CheckCircle2 } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useAuth } from "@/context/AuthContext";
import axiosInstance from "@/lib/axios";
import {
  getBrowserNotificationPermission,
  isBrowserNotificationSupported,
  requestNotificationPermissionOnce,
} from "@/lib/browserNotifications";
import { Button } from "./ui/button";

export default function NotificationSettingsCard() {
  const { t } = useTranslation();
  const { user, setUser } = useAuth();
  const [updating, setUpdating] = useState(false);
  const [permission, setPermission] = useState<
    NotificationPermission | "unsupported"
  >("default");
  const [statusNotice, setStatusNotice] = useState<string>("");

  useEffect(() => {
    setPermission(getBrowserNotificationPermission());
  }, []);

  if (!user) return null;

  const isEnabled = Boolean(user.notificationsEnabled);

  const handleToggle = async () => {
    if (updating) return;
    setStatusNotice("");
    const targetValue = !isEnabled;

    try {
      setUpdating(true);

      if (targetValue) {
        if (!isBrowserNotificationSupported()) {
          setPermission("unsupported");
          setStatusNotice(t("notifications.unsupported"));
        } else {
          const result = await requestNotificationPermissionOnce(true);
          setPermission(result);
          if (result === "denied") {
            setStatusNotice(t("notifications.permissionDenied"));
            return;
          }
        }
      }

      const res = await axiosInstance.patch("/api/users/me", {
        notificationsEnabled: targetValue,
      });
      if (res.data) {
        setUser(res.data);
      }
    } catch (err: any) {
      setStatusNotice(
        err?.response?.data?.error ||
          "Failed to update notification preference."
      );
    } finally {
      setUpdating(false);
    }
  };

  return (
    <div className="bg-card border border-border rounded-2xl p-4 space-y-3">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <div
            className={`mt-0.5 p-2 rounded-xl ${
              isEnabled
                ? "bg-[#00B8FF]/15 text-[#00B8FF]"
                : "bg-muted text-muted-foreground"
            }`}
          >
            {isEnabled ? (
              <Bell className="h-5 w-5" />
            ) : (
              <BellOff className="h-5 w-5" />
            )}
          </div>
          <div>
            <p className="text-foreground font-semibold">
              {t("notifications.keywordSettingsTitle")}
            </p>
            <p className="text-sm text-muted-foreground">
              {t("notifications.keywordSettingsDesc")}
            </p>
          </div>
        </div>

        <Button
          type="button"
          onClick={handleToggle}
          disabled={updating}
          className={`rounded-full px-5 shrink-0 ${
            isEnabled
              ? "mavix-gradient-bg text-white border-0"
              : "bg-muted text-muted-foreground hover:bg-accent"
          }`}
        >
          {updating
            ? t("common.loading")
            : isEnabled
            ? t("notifications.disableBtn")
            : t("notifications.enableBtn")}
        </Button>
      </div>

      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground pt-1 border-t border-border/60">
        {permission === "unsupported" ? (
          <span className="inline-flex items-center gap-1.5 text-amber-500">
            <AlertTriangle className="h-3.5 w-3.5" />
            {t("notifications.unsupported")}
          </span>
        ) : permission === "denied" ? (
          <span className="inline-flex items-center gap-1.5 text-destructive">
            <AlertTriangle className="h-3.5 w-3.5" />
            {t("notifications.permissionDenied")}
          </span>
        ) : permission === "granted" ? (
          <span className="inline-flex items-center gap-1.5 text-emerald-500">
            <CheckCircle2 className="h-3.5 w-3.5" />
            {t("notifications.permissionGranted")} (
            {isEnabled ? t("notifications.enabled") : t("notifications.disabled")}
            )
          </span>
        ) : (
          <span>{t("notifications.permissionDefault")}</span>
        )}
      </div>

      {statusNotice && (
        <p className="text-xs text-amber-500 font-medium">{statusNotice}</p>
      )}
    </div>
  );
}
