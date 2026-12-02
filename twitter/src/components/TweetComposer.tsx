"use client";
import React, { useState, useRef } from "react";
import { useAuth } from "@/context/AuthContext";

import { Card, CardContent } from "./ui/card";
import { Avatar, AvatarFallback, AvatarImage } from "./ui/avatar";
import { Textarea } from "./ui/textarea";
import { Button } from "./ui/button";

import {
  Image as ImageIcon,
  Mic,
  Smile,
  Calendar,
  MapPin,
  BarChart3,
  X,
} from "lucide-react";

import axios from "@/lib/axios";
import { MAX_TWEET_LENGTH } from "@/lib/validation";

interface TweetComposerProps {
  onTweetPosted: (tweet: any) => void;
}

const TweetComposer: React.FC<TweetComposerProps> = ({ onTweetPosted }) => {
  const { user } = useAuth();

  const [content, setContent] = useState("");
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [imagePublicId, setImagePublicId] = useState<string | null>(null);
  const [audioFile, setAudioFile] = useState<File | null>(null);
  const [audioDuration, setAudioDuration] = useState<number | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const [otp, setOtp] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [otpVerified, setOtpVerified] = useState(false);
  const [otpSending, setOtpSending] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const audioInputRef = useRef<HTMLInputElement | null>(null);

  if (!user) return null;

  const maxLength = MAX_TWEET_LENGTH;
  const isOverLimit = content.length > maxLength;

  /* ---------------- OTP ---------------- */

  const sendOtp = async () => {
    if (otpSending) return;
    try {
      setOtpSending(true);
      await axios.post("/otp/send", {
        userId: user._id,
        email: user.email,
        purpose: "audio-tweet",
      });
      setOtpSent(true);
    } catch (err: any) {
      alert(err?.response?.data?.message || "Failed to send OTP");
    } finally {
      setOtpSending(false);
    }
  };

  const verifyOtp = async () => {
    try {
      const res = await axios.post("/otp/verify", {
        userId: user._id,
        email: user.email,
        otp: otp.trim(),
        purpose: "audio-tweet",
      });

      if (res.data?.verified) {
        setOtpVerified(true);
      } else {
        alert("Invalid OTP");
      }
    } catch (err: any) {
      alert(err?.response?.data?.message || "Invalid OTP");
    }
  };

  /* ---------------- AUDIO TIME WINDOW ---------------- */

  const isWithinAudioTimeWindow = () => {
    const ist = new Date(
      new Date().toLocaleString("en-US", { timeZone: "Asia/Kolkata" })
    );
    const hour = ist.getHours();
    return hour >= 14 && hour < 19;
  };

  /* ---------------- AUDIO UPLOAD ---------------- */

  const handleAudioUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!isWithinAudioTimeWindow()) {
      alert("Audio tweets allowed only between 2–7 PM IST");
      e.target.value = "";
      return;
    }

    if (file.size > 100 * 1024 * 1024) {
      alert("Audio must be 100 MB or smaller.");
      e.target.value = "";
      return;
    }

    const objectUrl = URL.createObjectURL(file);
    const audio = new Audio(objectUrl);

    audio.onloadedmetadata = () => {
      if (!Number.isFinite(audio.duration) || audio.duration <= 0 || audio.duration > 300) {
        alert("Audio must be no longer than 5 minutes.");
        URL.revokeObjectURL(objectUrl);
        e.target.value = "";
        return;
      }

      setAudioFile(file);
      setAudioDuration(audio.duration);
      setOtp("");
      setOtpSent(false);
      setOtpVerified(false);
      URL.revokeObjectURL(objectUrl);
    };
  };

  /* ---------------- IMAGE UPLOAD (CLOUDINARY) ---------------- */

  const handlePhotoUpload = async (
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

    if (file.size > 10 * 1024 * 1024) {
      alert("Image must be under 10 MB.");
      e.target.value = "";
      return;
    }

    const formData = new FormData();
    formData.append("image", file);

    try {
      setIsLoading(true);

      const res = await axios.post<{ url: string; publicId: string }>(
        "/api/media/upload/image",
        formData,
        { headers: { "Content-Type": "multipart/form-data" } }
      );

      if (!res.data?.url) {
        throw new Error("Image upload failed");
      }

      setImageUrl(res.data.url);
      setImagePublicId(res.data.publicId || null);
    } catch (err: any) {
      alert(err?.response?.data?.error || "Image upload failed");
    } finally {
      setIsLoading(false);
    }
  };

  /* ---------------- POST ---------------- */

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (isLoading) return;

    const trimmedContent = content.trim();
    if (!trimmedContent || isOverLimit) return;
    if (audioFile && !otpVerified) return;

    try {
      setIsLoading(true);

      let audioUrl: string | null = null;
      let audioPublicId: string | null = null;

      if (audioFile) {
        const formData = new FormData();
        formData.append("audio", audioFile);
        formData.append("audioDuration", String(audioDuration ?? 0));

        const uploadRes = await axios.post<{ url: string; publicId: string }>(
          "/api/media/upload/audio",
          formData,
          { headers: { "Content-Type": "multipart/form-data" } }
        );

        audioUrl = uploadRes.data?.url || null;
        audioPublicId = uploadRes.data?.publicId || null;
      }

      const payload = {
        author: user._id,
        content: trimmedContent,
        image: imageUrl,
        imagePublicId,
        audioUrl,
        audioPublicId,
        audioDuration,
        isAudioTweet: Boolean(audioFile),
      };

      const res = await axios.post("/post", payload);

      if (!res.data) throw new Error();

      onTweetPosted(res.data);

      // reset
      setContent("");
      setImageUrl(null);
      setImagePublicId(null);
      setAudioFile(null);
      setAudioDuration(null);
      setOtp("");
      setOtpSent(false);
      setOtpVerified(false);

      if (fileInputRef.current) fileInputRef.current.value = "";
      if (audioInputRef.current) audioInputRef.current.value = "";
    } catch (err: any) {
      alert(
        err?.response?.data?.message ||
          err?.response?.data?.error ||
          "Failed to post tweet"
      );
    } finally {
      setIsLoading(false);
    }
  };

  /* ---------------- UI ---------------- */

  return (
    <Card className="bg-background border-border border-x-0 border-t-0 rounded-none shadow-none">
      <CardContent className="p-4">
        <div className="flex space-x-4">
          <Avatar className="h-12 w-12">
            <AvatarImage src={user.avatar} />
            <AvatarFallback>{user.displayName?.[0]}</AvatarFallback>
          </Avatar>

          <div className="flex-1">
            <form onSubmit={handleSubmit}>
              <Textarea
                placeholder="What's happening?"
                value={content}
                onChange={(e) => setContent(e.target.value)}
                className="bg-transparent border-none text-lg sm:text-xl text-foreground placeholder:text-muted-foreground resize-none min-h-[110px] shadow-none focus-visible:ring-0 px-0"
              />

              {imageUrl && (
                <div className="relative mt-3 rounded-2xl overflow-hidden border border-border">
                  <img
                    src={imageUrl}
                    alt="preview"
                    className="w-full max-h-80 object-cover"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const pid = imagePublicId;
                      setImageUrl(null);
                      setImagePublicId(null);
                      if (fileInputRef.current) fileInputRef.current.value = "";
                      if (pid) {
                        axios
                          .delete("/api/media", { data: { publicId: pid } })
                          .catch(() => {});
                      }
                    }}
                    className="absolute top-2 right-2 bg-black/70 p-1.5 rounded-full hover:bg-black"
                  >
                    <X className="h-4 w-4 text-white" />
                  </button>
                </div>
              )}

              {audioFile && (
                <div className="mt-3 text-sm text-foreground flex items-center gap-2 bg-muted/60 px-3 py-2 rounded-xl">
                  <Mic className="h-4 w-4 text-[#00B8FF]" />
                  <span className="truncate">{audioFile.name}</span>
                  <button
                    type="button"
                    className="ml-auto text-destructive text-xs font-semibold hover:underline"
                    onClick={() => {
                      setAudioFile(null);
                      setOtp("");
                      setOtpSent(false);
                      setOtpVerified(false);
                    }}
                  >
                    Remove
                  </button>
                </div>
              )}

              {audioFile && !otpVerified && (
                <div className="mt-3">
                  {!otpSent ? (
                    <Button
                      type="button"
                      onClick={sendOtp}
                      disabled={otpSending}
                      className="mavix-gradient-bg text-white rounded-full border-0"
                    >
                      {otpSending ? "Sending..." : "Send OTP"}
                    </Button>
                  ) : (
                    <div className="flex gap-2 mt-2">
                      <input
                        value={otp}
                        onChange={(e) => setOtp(e.target.value)}
                        placeholder="Enter OTP"
                        className="bg-card border border-input rounded-xl px-3 py-2 text-foreground focus:outline-none focus:border-[#00B8FF]"
                      />
                      <Button
                        type="button"
                        onClick={verifyOtp}
                        className="mavix-gradient-bg text-white rounded-full border-0"
                      >
                        Verify
                      </Button>
                    </div>
                  )}
                </div>
              )}

              <div className="flex items-center justify-between mt-4 pt-3 border-t border-border/60">
                <div className="flex items-center space-x-4 text-[#00B8FF]">
                  <label className="cursor-pointer p-1.5 rounded-full hover:bg-[#00B8FF]/10 transition-colors">
                    <ImageIcon className="h-5 w-5" />
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={handlePhotoUpload}
                    />
                  </label>

                  <label className="cursor-pointer p-1.5 rounded-full hover:bg-[#00B8FF]/10 transition-colors">
                    <Mic className="h-5 w-5" />
                    <input
                      ref={audioInputRef}
                      type="file"
                      accept="audio/*"
                      className="hidden"
                      onChange={handleAudioUpload}
                    />
                  </label>

                  <Smile className="h-5 w-5 opacity-75" />
                  <Calendar className="h-5 w-5 opacity-75" />
                  <MapPin className="h-5 w-5 opacity-75 hidden sm:block" />
                  <BarChart3 className="h-5 w-5 opacity-75 hidden sm:block" />
                </div>

                <div className="flex items-center gap-3">
                  <span
                    className={`text-xs font-medium ${
                      isOverLimit ? "text-destructive" : "text-muted-foreground"
                    }`}
                  >
                    {content.length}/{maxLength}
                  </span>
                  <Button
                    type="submit"
                    disabled={
                      isLoading ||
                      !content.trim() ||
                      isOverLimit ||
                      Boolean(audioFile && !otpVerified)
                    }
                    className="mavix-gradient-bg text-white font-semibold rounded-full px-6 border-0 shadow-[0_4px_14px_rgba(0,184,255,0.25)]"
                  >
                    {isLoading ? "Posting..." : "Post"}
                  </Button>
                </div>
              </div>
            </form>
          </div>
        </div>
      </CardContent>
    </Card>
  );
};

export default TweetComposer;
