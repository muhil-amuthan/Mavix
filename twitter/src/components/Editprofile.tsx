"use client";

import React, { useEffect, useRef, useState } from "react";
import { useAuth } from "@/context/AuthContext";
import { Card, CardContent, CardHeader, CardTitle } from "./ui/card";
import { Button } from "./ui/button";
import { Avatar, AvatarFallback, AvatarImage } from "./ui/avatar";
import { Camera, X } from "lucide-react";
import { Label } from "./ui/label";
import { Input } from "./ui/input";
import { Textarea } from "./ui/textarea";
import axiosInstance from "@/lib/axios";

interface EditProfileProps {
  isOpen: boolean;
  onClose: () => void;
}

interface FormData {
  displayName: string;
  bio: string;
  location: string;
  website: string;
  avatar: string;
}

const EditProfile = ({ isOpen, onClose }: EditProfileProps) => {
  const { user, updateProfile, setUser } = useAuth();
  const [formData, setFormData] = useState<FormData>({
    displayName: "",
    bio: "",
    location: "",
    website: "",
    avatar: "",
  });
  const [isLoading, setIsLoading] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const avatarInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (user) {
      setFormData({
        displayName: user.displayName || "",
        bio: user.bio || "",
        location: user.location || "",
        website: user.website || "",
        avatar: user.avatar || "",
      });
    }
  }, [user]);

  if (!isOpen || !user) return null;

  const handleChange = (field: keyof FormData, value: string) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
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
      alert("Unsupported image type. Use JPEG, PNG, WebP, or GIF.");
      e.target.value = "";
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      alert("Profile picture must be under 5 MB.");
      e.target.value = "";
      return;
    }

    const uploadData = new FormData();
    uploadData.append("file", file);

    try {
      setUploadingAvatar(true);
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
        localStorage.setItem("twitter-user", JSON.stringify(res.data.user));
      }
    } catch (err: any) {
      alert(err?.response?.data?.error || "Profile picture upload failed");
    } finally {
      setUploadingAvatar(false);
      if (avatarInputRef.current) avatarInputRef.current.value = "";
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isLoading || uploadingAvatar) return;

    try {
      setIsLoading(true);
      await updateProfile(formData);
      onClose();
    } catch (err) {
      console.error("Profile update failed:", err);
      alert("Failed to update profile. Try again.");
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center z-50 p-4">
      <Card className="w-full max-w-2xl bg-card border-border text-card-foreground max-h-[90vh] overflow-y-auto rounded-2xl shadow-2xl">
        <CardHeader className="border-b border-border">
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-4">
              <Button
                variant="ghost"
                size="icon"
                onClick={onClose}
                disabled={isLoading || uploadingAvatar}
                className="rounded-full"
              >
                <X className="h-5 w-5" />
              </Button>
              <CardTitle className="text-xl font-extrabold">
                Edit Profile
              </CardTitle>
            </div>

            <Button
              type="submit"
              form="edit-profile-form"
              className="mavix-gradient-bg text-white rounded-full px-6 border-0"
              disabled={isLoading || uploadingAvatar}
            >
              {isLoading ? "Saving..." : "Save"}
            </Button>
          </div>
        </CardHeader>

        <CardContent>
          <form
            id="edit-profile-form"
            onSubmit={handleSubmit}
            className="space-y-6 mt-4"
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

            {/* Name */}
            <div className="space-y-2">
              <Label>Name</Label>
              <Input
                value={formData.displayName}
                onChange={(e) => handleChange("displayName", e.target.value)}
                disabled={isLoading}
              />
            </div>

            {/* Bio */}
            <div className="space-y-2">
              <Label>Bio</Label>
              <Textarea
                value={formData.bio}
                onChange={(e) => handleChange("bio", e.target.value)}
                disabled={isLoading}
              />
            </div>

            {/* Location */}
            <div className="space-y-2">
              <Label>Location</Label>
              <Input
                value={formData.location}
                onChange={(e) => handleChange("location", e.target.value)}
                disabled={isLoading}
              />
            </div>

            {/* Website */}
            <div className="space-y-2">
              <Label>Website</Label>
              <Input
                value={formData.website}
                onChange={(e) => handleChange("website", e.target.value)}
                disabled={isLoading}
              />
            </div>

            {/* Avatar URL */}
            <div className="space-y-2">
              <Label>Avatar URL</Label>
              <Input
                value={formData.avatar}
                onChange={(e) => handleChange("avatar", e.target.value)}
                disabled={isLoading || uploadingAvatar}
              />
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
};

export default EditProfile;
