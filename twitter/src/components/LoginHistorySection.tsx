"use client";

import React, { useEffect, useState } from "react";
import {
  Monitor,
  Laptop,
  Smartphone,
  ShieldAlert,
  RefreshCw,
  LogOut,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import axiosInstance from "@/lib/axios";
import { Card, CardContent } from "./ui/card";
import { Button } from "./ui/button";

interface LoginHistoryItem {
  _id: string;
  sessionId?: string | null;
  browser: string;
  browserVersion: string;
  browserDisplay: string;
  os: string;
  deviceCategory: "Desktop" | "Laptop" | "Mobile";
  ipAddress: string;
  authMethod: string;
  status: string;
  failureReason?: string | null;
  loginAt: string;
  sessionActive?: boolean;
  isCurrentSession?: boolean;
}

export default function LoginHistorySection() {
  const { t } = useTranslation();
  const [history, setHistory] = useState<LoginHistoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [revokingOthers, setRevokingOthers] = useState(false);

  const loadHistory = async () => {
    try {
      setLoading(true);
      const res = await axiosInstance.get<{ history: LoginHistoryItem[] }>(
        "/api/auth/login-history"
      );
      setHistory(res.data?.history || []);
    } catch (err) {
      console.error("Failed to fetch login history:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadHistory();
  }, []);

  const handleRevoke = async (sessionId: string) => {
    try {
      setBusyId(sessionId);
      await axiosInstance.delete(`/api/auth/sessions/${sessionId}`);
      await loadHistory();
    } catch (err) {
      console.error("Session revoke failed:", err);
    } finally {
      setBusyId(null);
    }
  };

  const handleRevokeOthers = async () => {
    try {
      setRevokingOthers(true);
      await axiosInstance.post("/api/auth/sessions/revoke-others");
      await loadHistory();
    } catch (err) {
      console.error("Failed to revoke other sessions:", err);
    } finally {
      setRevokingOthers(false);
    }
  };

  const renderDeviceIcon = (category: LoginHistoryItem["deviceCategory"]) => {
    if (category === "Mobile") return <Smartphone className="h-3.5 w-3.5" />;
    if (category === "Laptop") return <Laptop className="h-3.5 w-3.5" />;
    return <Monitor className="h-3.5 w-3.5" />;
  };

  const statusStyles = (status: string) => {
    if (status === "SUCCESS") return "bg-emerald-500/10 text-emerald-500";
    if (status === "OTP_PENDING") return "bg-amber-500/10 text-amber-500";
    if (status === "REVOKED") return "bg-muted text-muted-foreground";
    return "bg-destructive/10 text-destructive";
  };

  const hasOtherActive = history.some(
    (item) => item.sessionActive && !item.isCurrentSession
  );

  return (
    <Card className="bg-card border-border rounded-2xl">
      <CardContent className="p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <ShieldAlert className="h-4 w-4 text-[#00B8FF]" />
              <h3 className="font-bold text-foreground">
                {t("profile.loginHistoryTitle")}
              </h3>
            </div>
            <p className="text-xs text-muted-foreground mt-0.5">
              {t("profile.loginHistoryDesc")}
            </p>
          </div>

          <div className="flex items-center gap-2">
            {hasOtherActive && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={revokingOthers}
                onClick={handleRevokeOthers}
                className="rounded-full text-xs text-destructive border-destructive/40 hover:bg-destructive/10"
              >
                <LogOut className="h-3.5 w-3.5 mr-1" />
                {t("profile.revokeOthers")}
              </Button>
            )}
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={loading}
              onClick={loadHistory}
              className="rounded-full text-xs"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 mr-1 ${loading ? "animate-spin" : ""}`}
              />
              {t("common.refresh")}
            </Button>
          </div>
        </div>

        {loading ? (
          <p className="text-sm text-muted-foreground py-4">
            {t("common.loading")}
          </p>
        ) : history.length === 0 ? (
          <p className="text-sm text-muted-foreground py-4">
            {t("profile.noLoginHistory")}
          </p>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-border">
            <table className="w-full text-left text-xs">
              <thead className="bg-muted/50 text-muted-foreground uppercase tracking-wider">
                <tr>
                  <th className="px-3 py-2.5">{t("profile.colBrowser")}</th>
                  <th className="px-3 py-2.5">{t("profile.colOs")}</th>
                  <th className="px-3 py-2.5">{t("profile.colDevice")}</th>
                  <th className="px-3 py-2.5">{t("profile.colIp")}</th>
                  <th className="px-3 py-2.5">{t("profile.colTime")}</th>
                  <th className="px-3 py-2.5">{t("profile.colStatus")}</th>
                  <th className="px-3 py-2.5 text-right">
                    {t("profile.colAction")}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {history.map((item) => (
                  <tr key={item._id} className="hover:bg-muted/20">
                    <td className="px-3 py-2.5 font-semibold whitespace-nowrap">
                      {item.browserDisplay ||
                        `${item.browser} ${item.browserVersion}`}
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap">{item.os}</td>
                    <td className="px-3 py-2.5 whitespace-nowrap">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-muted text-foreground font-medium">
                        {renderDeviceIcon(item.deviceCategory)}
                        {item.deviceCategory}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 font-mono whitespace-nowrap">
                      {item.ipAddress}
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap text-muted-foreground">
                      {new Date(item.loginAt).toLocaleString()}
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap">
                      <span
                        className={`px-2 py-0.5 rounded-full font-semibold ${statusStyles(
                          item.status
                        )}`}
                      >
                        {item.status}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-right whitespace-nowrap">
                      {item.isCurrentSession && item.sessionActive ? (
                        <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-[#00B8FF]/15 text-[#00B8FF]">
                          {t("profile.currentSession")}
                        </span>
                      ) : item.sessionActive && item.sessionId ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          disabled={busyId === item.sessionId}
                          onClick={() => handleRevoke(item.sessionId!)}
                          className="h-7 px-2.5 rounded-full text-xs text-destructive hover:bg-destructive/10"
                        >
                          {t("profile.revokeSession")}
                        </Button>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
