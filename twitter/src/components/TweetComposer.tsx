"use client";

import React, { useState, useRef, useEffect } from "react";
import { useTranslation } from "react-i18next";
import { useAuth } from "@/context/AuthContext";

import { Card, CardContent } from "./ui/card";
import { Avatar, AvatarFallback, AvatarImage } from "./ui/avatar";
import { Textarea } from "./ui/textarea";
import { Button } from "./ui/button";

import {
  Image as ImageIcon,
  Mic,
  Square,
  Upload,
  Smile,
  Calendar,
  MapPin,
  BarChart3,
  X,
  Clock,
  CheckCircle2,
  AlertCircle,
} from "lucide-react";

import axios from "@/lib/axios";
import { MAX_TWEET_LENGTH } from "@/lib/validation";

const MAX_AUDIO_SIZE_BYTES = 100 * 1024 * 1024; // 100 MB
const MAX_AUDIO_SECONDS = 300; // 5 minutes

interface TweetComposerProps {
  onTweetPosted: (tweet: any) => void;
}

function formatSeconds(sec: number | null) {
  if (sec === null || !Number.isFinite(sec)) return "00:00";
  const total = Math.max(0, Math.floor(sec));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

const TweetComposer: React.FC<TweetComposerProps> = ({ onTweetPosted }) => {
  const { t } = useTranslation();
  const { user } = useAuth();

  const [content, setContent] = useState("");
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [imagePublicId, setImagePublicId] = useState<string | null>(null);

  // Audio state (supports both browser recording and file upload)
  const [audioFile, setAudioFile] = useState<File | null>(null);
  const [audioPreviewUrl, setAudioPreviewUrl] = useState<string | null>(null);
  const [audioDuration, setAudioDuration] = useState<number | null>(null);
  const [recording, setRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [audioWindowAllowed, setAudioWindowAllowed] = useState<boolean | null>(
    null
  );
  const [audioError, setAudioError] = useState<string>("");

  // Email OTP state before audio upload
  const [otp, setOtp] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [otpVerified, setOtpVerified] = useState(false);
  const [audioOtpToken, setAudioOtpToken] = useState<string | null>(null);
  const [otpSending, setOtpSending] = useState(false);
  const [otpVerifying, setOtpVerifying] = useState(false);

  const [isLoading, setIsLoading] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const audioInputRef = useRef<HTMLInputElement | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const recDurationRef = useRef<number>(0);

  useEffect(() => {
    axios
      .get<{ allowed: boolean }>("/api/media/audio/window-status")
      .then((res) => setAudioWindowAllowed(Boolean(res.data?.allowed)))
      .catch(() => {});
  }, []);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
      if (audioPreviewUrl) URL.revokeObjectURL(audioPreviewUrl);
      mediaRecorderRef.current?.stream
        ?.getTracks()
        .forEach((track) => track.stop());
    };
  }, [audioPreviewUrl]);

  if (!user) return null;

  const maxLength = MAX_TWEET_LENGTH;
  const isOverLimit = content.length > maxLength;

  const resetAudioState = () => {
    if (audioPreviewUrl) URL.revokeObjectURL(audioPreviewUrl);
    setAudioFile(null);
    setAudioPreviewUrl(null);
    setAudioDuration(null);
    setRecordingSeconds(0);
    setOtp("");
    setOtpSent(false);
    setOtpVerified(false);
    setAudioOtpToken(null);
    setAudioError("");
    if (audioInputRef.current) audioInputRef.current.value = "";
  };

  const checkServerAudioWindow = async (): Promise<boolean> => {
    try {
      const res = await axios.get<{ allowed: boolean }>(
        "/api/media/audio/window-status"
      );
      const allowed = Boolean(res.data?.allowed);
      setAudioWindowAllowed(allowed);
      if (!allowed) {
        setAudioError(t("audio.windowClosed"));
      }
      return allowed;
    } catch {
      return true; // Backend upload endpoint still enforces IST window authoritatively
    }
  };

  /* ---------------- BROWSER RECORDING ---------------- */

  const startRecording = async () => {
    setAudioError("");
    const allowed = await checkServerAudioWindow();
    if (!allowed) return;

    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        setAudioError("Audio recording is not supported in this browser.");
        return;
      }

      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const preferredMime = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
        ? "audio/webm;codecs=opus"
        : MediaRecorder.isTypeSupported("audio/webm")
        ? "audio/webm"
        : "";

      const mediaRecorder = preferredMime
        ? new MediaRecorder(stream, { mimeType: preferredMime })
        : new MediaRecorder(stream);

      mediaRecorderRef.current = mediaRecorder;
      chunksRef.current = [];
      recDurationRef.current = 0;
      setRecordingSeconds(0);

      mediaRecorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          chunksRef.current.push(event.data);
        }
      };

      mediaRecorder.onstop = () => {
        const mimeType = mediaRecorder.mimeType || "audio/webm";
        const blob = new Blob(chunksRef.current, { type: mimeType });
        if (blob.size > MAX_AUDIO_SIZE_BYTES) {
          setAudioError(t("audio.exceedsSize"));
          return;
        }
        const file = new File([blob], `mavix-recording-${Date.now()}.webm`, {
          type: mimeType.split(";")[0],
        });
        if (audioPreviewUrl) URL.revokeObjectURL(audioPreviewUrl);
        setAudioFile(file);
        setAudioPreviewUrl(URL.createObjectURL(blob));
        setAudioDuration(Math.max(1, recDurationRef.current));
        setOtp("");
        setOtpSent(false);
        setOtpVerified(false);
        setAudioOtpToken(null);
      };

      mediaRecorder.start(250);
      setRecording(true);

      timerRef.current = setInterval(() => {
        recDurationRef.current += 1;
        setRecordingSeconds(recDurationRef.current);
        if (recDurationRef.current >= MAX_AUDIO_SECONDS) {
          stopRecording();
        }
      }, 1000);
    } catch {
      setAudioError("Microphone access denied or unavailable.");
    }
  };

  const stopRecording = () => {
    if (
      mediaRecorderRef.current &&
      mediaRecorderRef.current.state !== "inactive"
    ) {
      mediaRecorderRef.current.stop();
    }
    mediaRecorderRef.current?.stream
      ?.getTracks()
      .forEach((track) => track.stop());

    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    setRecording(false);
  };

  /* ---------------- AUDIO FILE UPLOAD ---------------- */

  const handleAudioUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setAudioError("");
    const allowed = await checkServerAudioWindow();
    if (!allowed) {
      e.target.value = "";
      return;
    }

    if (file.size > MAX_AUDIO_SIZE_BYTES) {
      setAudioError(t("audio.exceedsSize"));
      e.target.value = "";
      return;
    }

    const objectUrl = URL.createObjectURL(file);
    const audio = new Audio(objectUrl);

    audio.onloadedmetadata = () => {
      if (Number.isFinite(audio.duration) && audio.duration > MAX_AUDIO_SECONDS) {
        setAudioError(t("audio.exceedsDuration"));
        URL.revokeObjectURL(objectUrl);
        e.target.value = "";
        return;
      }

      if (audioPreviewUrl) URL.revokeObjectURL(audioPreviewUrl);
      setAudioFile(file);
      setAudioPreviewUrl(objectUrl);
      setAudioDuration(
        Number.isFinite(audio.duration) ? Math.round(audio.duration) : null
      );
      setOtp("");
      setOtpSent(false);
      setOtpVerified(false);
      setAudioOtpToken(null);
    };

    audio.onerror = () => {
      setAudioError("Unsupported or unreadable audio file.");
      URL.revokeObjectURL(objectUrl);
      e.target.value = "";
    };
  };

  /* ---------------- AUDIO EMAIL OTP ---------------- */

  const sendOtp = async () => {
    if (otpSending) return;
    try {
      setOtpSending(true);
      setAudioError("");
      await axios.post("/otp/send", {
        purpose: "audio-tweet",
      });
      setOtpSent(true);
    } catch (err: any) {
      setAudioError(
        err?.response?.data?.message ||
          err?.response?.data?.error ||
          "Failed to send email OTP"
      );
    } finally {
      setOtpSending(false);
    }
  };

  const verifyOtp = async () => {
    if (otpVerifying || !otp.trim()) return;
    try {
      setOtpVerifying(true);
      setAudioError("");
      const res = await axios.post<{
        verified: boolean;
        audioVerificationToken?: string;
      }>("/otp/verify", {
        otp: otp.trim(),
        purpose: "audio-tweet",
      });

      if (res.data?.verified && res.data?.audioVerificationToken) {
        setOtpVerified(true);
        setAudioOtpToken(res.data.audioVerificationToken);
      } else {
        setAudioError("Invalid OTP");
      }
    } catch (err: any) {
      setAudioError(err?.response?.data?.message || "Invalid or expired OTP");
    } finally {
      setOtpVerifying(false);
    }
  };

  /* ---------------- IMAGE UPLOAD (CLOUDINARY) ---------------- */

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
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
      if (!res.data?.url) throw new Error("Image upload failed");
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
    if (isLoading || recording) return;

    const trimmedContent = content.trim();
    if (!trimmedContent || isOverLimit) return;
    if (audioFile && (!otpVerified || !audioOtpToken)) return;

    try {
      setIsLoading(true);
      setAudioError("");

      let audioUrl: string | null = null;
      let audioPublicId: string | null = null;
      let audioAttachmentToken: string | null = null;
      let verifiedDuration: number | null = audioDuration;

      if (audioFile && audioOtpToken) {
        const formData = new FormData();
        formData.append("audio", audioFile);

        const uploadRes = await axios.post<{
          url: string;
          publicId: string;
          durationSeconds?: number | null;
          audioAttachmentToken: string;
        }>("/api/media/upload/audio", formData, {
          headers: {
            "Content-Type": "multipart/form-data",
            "x-audio-otp-token": audioOtpToken,
          },
        });

        audioUrl = uploadRes.data?.url || null;
        audioPublicId = uploadRes.data?.publicId || null;
        audioAttachmentToken = uploadRes.data?.audioAttachmentToken || null;
        if (typeof uploadRes.data?.durationSeconds === "number") {
          verifiedDuration = uploadRes.data.durationSeconds;
        }
      }

      const payload = {
        content: trimmedContent,
        image: imageUrl,
        imagePublicId,
        audioUrl,
        audioPublicId,
        audioDuration: verifiedDuration,
        audioAttachmentToken,
        isAudioTweet: Boolean(audioFile),
      };

      const res = await axios.post("/post", payload);
      if (!res.data) throw new Error();

      onTweetPosted(res.data);

      setContent("");
      setImageUrl(null);
      setImagePublicId(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
      resetAudioState();
    } catch (err: any) {
      const msg =
        err?.response?.data?.message ||
        err?.response?.data?.error ||
        "Failed to post tweet";
      if (audioFile) {
        setAudioError(msg);
      } else {
        alert(msg);
      }
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <Card className="bg-background border-border border-x-0 border-t-0 rounded-none shadow-none">
      <CardContent className="p-4">
        <div className="flex space-x-4">
          <Avatar className="h-12 w-12">
            <AvatarImage src={user.avatar} />
            <AvatarFallback>{user.displayName?.[0]}</AvatarFallback>
          </Avatar>

          <div className="flex-1 min-w-0">
            <form onSubmit={handleSubmit}>
              <Textarea
                placeholder={t("feed.whatsHappening")}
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

              {/* Active Browser Recording Indicator */}
              {recording && (
                <div className="mt-3 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 flex items-center justify-between gap-2 text-sm">
                  <div className="flex items-center gap-2 text-rose-500 font-semibold">
                    <span className="h-2.5 w-2.5 rounded-full bg-rose-500 animate-pulse" />
                    <span>
                      {t("audio.recording")} {formatSeconds(recordingSeconds)} / 05:00
                    </span>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    onClick={stopRecording}
                    className="bg-rose-500 hover:bg-rose-600 text-white rounded-full h-7 px-3 border-0"
                  >
                    <Square className="h-3 w-3 mr-1" />
                    {t("audio.stopRecording")}
                  </Button>
                </div>
              )}

              {/* Selected or Recorded Audio Preview + Email OTP Gate */}
              {audioFile && (
                <div className="mt-3 rounded-2xl border border-border bg-muted/40 p-3.5 space-y-3">
                  <div className="flex items-center justify-between gap-2 text-sm">
                    <div className="flex items-center gap-2 min-w-0">
                      <Mic className="h-4 w-4 text-[#00B8FF] shrink-0" />
                      <span className="font-semibold truncate">
                        {audioFile.name}
                      </span>
                      <span className="text-xs text-muted-foreground shrink-0">
                        ({(audioFile.size / (1024 * 1024)).toFixed(2)} MB
                        {audioDuration !== null
                          ? ` • ${formatSeconds(audioDuration)}`
                          : ""}
                        )
                      </span>
                    </div>
                    <button
                      type="button"
                      className="text-destructive text-xs font-semibold hover:underline shrink-0 cursor-pointer"
                      onClick={resetAudioState}
                    >
                      {t("audio.removeAudio")}
                    </button>
                  </div>

                  {audioPreviewUrl && (
                    <audio controls src={audioPreviewUrl} className="w-full" />
                  )}

                  {otpVerified ? (
                    <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-500">
                      <CheckCircle2 className="h-4 w-4" />
                      <span>{t("audio.otpVerifiedBadge")}</span>
                    </div>
                  ) : (
                    <div className="space-y-2 pt-1 border-t border-border/60">
                      <p className="text-xs text-muted-foreground">
                        {t("audio.otpRequired")}
                      </p>
                      {!otpSent ? (
                        <Button
                          type="button"
                          size="sm"
                          onClick={sendOtp}
                          disabled={otpSending}
                          className="mavix-gradient-bg text-white rounded-full border-0"
                        >
                          {otpSending
                            ? t("common.loading")
                            : t("audio.sendEmailOtp")}
                        </Button>
                      ) : (
                        <div className="flex flex-wrap gap-2">
                          <input
                            value={otp}
                            onChange={(e) => setOtp(e.target.value)}
                            placeholder="Enter 6-digit email OTP"
                            maxLength={8}
                            className="bg-card border border-input rounded-xl px-3 py-1.5 text-sm text-foreground focus:outline-none focus:border-[#00B8FF]"
                          />
                          <Button
                            type="button"
                            size="sm"
                            onClick={verifyOtp}
                            disabled={otpVerifying || !otp.trim()}
                            className="mavix-gradient-bg text-white rounded-full border-0"
                          >
                            {otpVerifying
                              ? t("common.loading")
                              : t("audio.verifyEmailOtp")}
                          </Button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {audioError && (
                <div className="mt-2 rounded-xl bg-destructive/10 border border-destructive/30 px-3 py-2 text-xs text-destructive flex items-center gap-2">
                  <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                  <span>{audioError}</span>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 mt-4 pt-3 border-t border-border/60">
                <div className="flex items-center space-x-2 text-[#00B8FF]">
                  <label
                    title="Upload image"
                    className="cursor-pointer p-1.5 rounded-full hover:bg-[#00B8FF]/10 transition-colors"
                  >
                    <ImageIcon className="h-5 w-5" />
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={handlePhotoUpload}
                    />
                  </label>

                  <button
                    type="button"
                    title={
                      recording
                        ? t("audio.stopRecording")
                        : t("audio.recordAudio")
                    }
                    onClick={recording ? stopRecording : startRecording}
                    className={`cursor-pointer p-1.5 rounded-full transition-colors ${
                      recording
                        ? "bg-rose-500/15 text-rose-500"
                        : "hover:bg-[#00B8FF]/10"
                    }`}
                  >
                    {recording ? (
                      <Square className="h-5 w-5" />
                    ) : (
                      <Mic className="h-5 w-5" />
                    )}
                  </button>

                  <label
                    title={t("audio.uploadAudio")}
                    className="cursor-pointer p-1.5 rounded-full hover:bg-[#00B8FF]/10 transition-colors"
                  >
                    <Upload className="h-5 w-5" />
                    <input
                      ref={audioInputRef}
                      type="file"
                      accept="audio/*"
                      className="hidden"
                      onChange={handleAudioUpload}
                    />
                  </label>

                  <Smile className="h-5 w-5 opacity-60 hidden sm:block" />
                  <Calendar className="h-5 w-5 opacity-60 hidden sm:block" />
                  <MapPin className="h-5 w-5 opacity-60 hidden sm:block" />
                  <BarChart3 className="h-5 w-5 opacity-60 hidden sm:block" />

                  {audioWindowAllowed === false && (
                    <span className="hidden md:inline-flex items-center gap-1 text-[11px] text-amber-500 pl-1">
                      <Clock className="h-3 w-3" />
                      2–7 PM IST
                    </span>
                  )}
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
                      recording ||
                      !content.trim() ||
                      isOverLimit ||
                      Boolean(audioFile && !otpVerified)
                    }
                    className="mavix-gradient-bg text-white font-semibold rounded-full px-6 border-0 shadow-[0_4px_14px_rgba(0,184,255,0.25)]"
                  >
                    {isLoading ? t("feed.posting") : t("nav.post")}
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
