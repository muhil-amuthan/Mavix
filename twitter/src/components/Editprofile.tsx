"use client";

import React, { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useAuth } from "@/context/AuthContext";
import { Card, CardContent, CardHeader, CardTitle } from "./ui/card";
import { Button } from "./ui/button";
import { Avatar, AvatarFallback, AvatarImage } from "./ui/avatar";
import { Camera, X, CheckCircle2, AlertCircle, Loader2 } from "lucide-react";
import { Label } from "./ui/label";
import { Input } from "./ui/input";
import { Textarea } from "./ui/textarea";
import InterestsSelector from "./InterestsSelector";
import axiosInstance from "@/lib/axios";
import {
  normalizeUsername,
  validateUsernameFormat,
  validatePhoneInput,
} from "@/lib/validation";

interface EditProfileProps {
  isOpen: boolean;
  onClose: () => void;
}

interface FormData {
  displayName: string;
  username: string;
  bio: string;
  location: string;
  website: string;
  avatar: string;
  phone: string;
}

const EditProfile = ({ isOpen, onClose }: EditProfileProps) => {
  const { t } = useTranslation();
  const { user, updateProfile, setUser } = useAuth();
  const [formData, setFormData] = useState<FormData>({
    displayName: "",
    username: "",
    bio: "",
    location: "",
    website: "",
    avatar: "",
    phone: "",
  });
  const [interests, setInterests] = useState<string[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [usernameStatus, setUsernameStatus] = useState<{
    checking: boolean;
    available: boolean | null;
    message?: string;
  }>({ checking: false, available: null });
  const avatarInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (user && isOpen) {
      setFormData({
        displayName: user.displayName || "",
        username: user.username || "",
        bio: user.bio || "",
        location: user.location || "",
        website: user.website || "",
        avatar: user.avatar || "",
        phone: user.phone || "",
      });
      setInterests(user.interests || []);
      setErrorMsg("");
      setUsernameStatus({ checking: false, available: null });
    }
  }, [user, isOpen]);

  useEffect(() => {
    if (!isOpen || !user) return;
    const trimmed = normalizeUsername(formData.username);
    if (!trimmed || trimmed === normalizeUsername(user.username)) {
      setUsernameStatus({ checking: false, available: null });
      return;
    }

    const fmt = validateUsernameFormat(trimmed);
    if (!fmt.valid) {
      setUsernameStatus({
        checking: false,
        available: false,
        message: fmt.error,
      });
      return;
    }

    let cancelled = false;
    setUsernameStatus({ checking: true, available: null });
    const timer = setTimeout(async () => {
      try {
        const res = await axiosInstance.get<{
          available: boolean;
          error?: string;
        }>("/api/users/check-username", {
          params: { username: fmt.normalized, excludeUserId: user._id },
        });
        if (!cancelled) {
          setUsernameStatus({
            checking: false,
            available: res.data.available,
            message: res.data.available
              ? `@${fmt.normalized} is available`
              : res.data.error || "Username is already taken",
          });
        }
      } catch {
        if (!cancelled) setUsernameStatus({ checking: false, available: null });
      }
    }, 350);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [formData.username, isOpen, user]);

  if (!isOpen || !user) return null;

  const handleChange = (field: keyof FormData, value: string) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
    if (errorMsg) setErrorMsg("");
  };

  const handleAvatarUpload = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const allowedTypes = [
      "image/jpeg",
      "image/jpg",
      "image/png",
      "image/webp",
      "image/gif",
    ];
    if (!allowedTypes.includes(file.type)) {
      setErrorMsg("Unsupported image type. Use JPEG, PNG, WebP, or GIF.");
      e.target.value = "";
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      setErrorMsg("Profile picture must be under 5 MB.");
      e.target.value = "";
      return;
    }

    const uploadData = new FormData();
    uploadData.append("file", file);

    try {
      setUploadingAvatar(true);
      setErrorMsg("");
      const res = await axiosInstance.post<{ url: string; user?: any }>(
        "/api/media/upload/avatar",
        uploadData,
        { headers: { "Content-Type": "multipart/form-data" } }
      );

      if (res.data?.url) {
        setFormData((prev) => ({ ...prev, avatar: res.data.url }));
      }
      if (res.data?.user) {
        setUser(res.data.user);
      }
    } catch (err: any) {
      setErrorMsg(err?.response?.data?.error || "Profile picture upload failed");
    } finally {
      setUploadingAvatar(false);
      if (avatarInputRef.current) avatarInputRef.current.value = "";
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isLoading || uploadingAvatar) return;

    if (formData.displayName.trim().length < 2) {
      setErrorMsg("Full name must be at least 2 characters.");
      return;
    }

    const uCheck = validateUsernameFormat(formData.username);
    if (!uCheck.valid) {
      setErrorMsg(uCheck.error || "Invalid username.");
      return;
    }
    if (usernameStatus.available === false) {
      setErrorMsg(usernameStatus.message || "Username is already taken.");
      return;
    }

    const pCheck = validatePhoneInput(formData.phone);
    if (!pCheck.valid) {
      setErrorMsg(pCheck.error || "Enter a valid phone number.");
      return;
    }

    if (interests.length < 2) {
      setErrorMsg("Please select at least 2 interests.");
      return;
    }

    try {
      setIsLoading(true);
      setErrorMsg("");
      await updateProfile({
        displayName: formData.displayName.trim(),
        username: uCheck.normalized,
        bio: formData.bio.trim(),
        location: formData.location.trim(),
        website: formData.website.trim(),
        avatar: formData.avatar.trim(),
        phone: pCheck.normalized,
        interests,
      });
      onClose();
    } catch (err: any) {
      setErrorMsg(err?.message || "Failed to update profile. Try again.");
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/75 backdrop-blur-sm flex items-center justify-center z-50 p-3 sm:p-4">
      <Card className="w-full max-w-2xl bg-card border-border text-card-foreground max-h-[92vh] overflow-y-auto rounded-2xl shadow-2xl">
        <CardHeader className="border-b border-border sticky top-0 bg-card z-10">
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-3">
              <Button
                variant="ghost"
                size="icon"
                aria-label="Close edit profile"
                onClick={onClose}
                disabled={isLoading || uploadingAvatar}
                className="rounded-full"
              >
                <X className="h-5 w-5" />
              </Button>
              <CardTitle className="text-xl font-extrabold">
                {t("profile.editProfile")}
              </CardTitle>
            </div>

            <Button
              type="submit"
              form="edit-profile-form"
              className="mavix-gradient-bg text-white rounded-full px-6 border-0"
              disabled={
                isLoading || uploadingAvatar || usernameStatus.available === false
              }
            >
              {isLoading ? t("feed.saving") : t("common.save")}
            </Button>
          </div>
        </CardHeader>

        <CardContent className="pt-5">
          {errorMsg && (
            <div className="mb-4 rounded-xl bg-destructive/10 border border-destructive/30 px-3.5 py-2.5 text-destructive text-sm flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          <form
            id="edit-profile-form"
            onSubmit={handleSubmit}
            className="space-y-5"
          >
            {/* Avatar Upload Preview */}
            <div className="flex items-center gap-4">
              <Avatar className="h-20 w-20 border-2 border-border">
                <AvatarImage src={formData.avatar} alt={formData.displayName} />
                <AvatarFallback>
                  {formData.displayName?.[0] ?? "U"}
                </AvatarFallback>
              </Avatar>

              <div className="space-y-1.5">
                <label className="inline-flex items-center gap-2 px-4 py-2 rounded-full border border-border bg-muted/60 hover:border-[#00B8FF]/60 hover:text-[#00B8FF] text-sm font-semibold cursor-pointer transition-colors">
                  <Camera className="h-4 w-4" />
                  <span>
                    {uploadingAvatar ? "Uploading..." : "Upload Photo"}
                  </span>
                  <input
                    ref={avatarInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    disabled={uploadingAvatar || isLoading}
                    onChange={handleAvatarUpload}
                  />
                </label>
                <p className="text-xs text-muted-foreground">
                  JPEG, PNG, WebP, or GIF up to 5 MB (stored on Cloudinary)
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="edit-fullname">Full Name *</Label>
                <Input
                  id="edit-fullname"
                  value={formData.displayName}
                  onChange={(e) => handleChange("displayName", e.target.value)}
                  disabled={isLoading}
                  className="rounded-xl"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="edit-username">Username *</Label>
                <div className="relative">
                  <Input
                    id="edit-username"
                    value={formData.username}
                    onChange={(e) => handleChange("username", e.target.value)}
                    disabled={isLoading}
                    className="rounded-xl pr-8"
                  />
                  {usernameStatus.checking && (
                    <Loader2 className="h-4 w-4 animate-spin text-muted-foreground absolute right-2.5 top-3" />
                  )}
                  {!usernameStatus.checking && usernameStatus.available === true && (
                    <CheckCircle2 className="h-4 w-4 text-emerald-500 absolute right-2.5 top-3" />
                  )}
                  {!usernameStatus.checking && usernameStatus.available === false && (
                    <AlertCircle className="h-4 w-4 text-destructive absolute right-2.5 top-3" />
                  )}
                </div>
                {usernameStatus.message && (
                  <p
                    className={`text-xs ${
                      usernameStatus.available === false
                        ? "text-destructive"
                        : "text-emerald-500"
                    }`}
                  >
                    {usernameStatus.message}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="edit-phone">Phone Number *</Label>
                <Input
                  id="edit-phone"
                  type="tel"
                  value={formData.phone}
                  onChange={(e) => handleChange("phone", e.target.value)}
                  disabled={isLoading}
                  placeholder="+91 9876543210"
                  className="rounded-xl"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="edit-location">Location</Label>
                <Input
                  id="edit-location"
                  value={formData.location}
                  onChange={(e) => handleChange("location", e.target.value)}
                  disabled={isLoading}
                  className="rounded-xl"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="edit-bio">Bio (max 160 chars)</Label>
              <Textarea
                id="edit-bio"
                maxLength={160}
                value={formData.bio}
                onChange={(e) => handleChange("bio", e.target.value)}
                disabled={isLoading}
                className="rounded-xl"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="edit-website">Website</Label>
                <Input
                  id="edit-website"
                  value={formData.website}
                  onChange={(e) => handleChange("website", e.target.value)}
                  disabled={isLoading}
                  className="rounded-xl"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="edit-avatar-url">Profile Photo URL</Label>
                <Input
                  id="edit-avatar-url"
                  value={formData.avatar}
                  onChange={(e) => handleChange("avatar", e.target.value)}
                  disabled={isLoading || uploadingAvatar}
                  className="rounded-xl"
                />
              </div>
            </div>

            <div className="pt-2 border-t border-border">
              <InterestsSelector
                selected={interests}
                onChange={(next) => {
                  setInterests(next);
                  if (errorMsg) setErrorMsg("");
                }}
                minRequired={2}
                disabled={isLoading}
              />
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
};

export default EditProfile;
