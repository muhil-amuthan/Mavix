"use client";

import React, { useState, useRef, useEffect } from "react";
import { Mic, Square, Upload } from "lucide-react";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import axios from "@/lib/axios";
import { useAuth } from "@/context/AuthContext";

const MAX_AUDIO_SIZE_BYTES = 100 * 1024 * 1024;
const MAX_AUDIO_DURATION = 300;

export default function AudioTweetComposer({
  onTweetPosted,
}: {
  onTweetPosted?: (tweet: any) => void;
}) {
  const { user } = useAuth();

  const [recording, setRecording] = useState(false);
  const [audioBlob, setAudioBlob] = useState<Blob | null>(null);
  const [audioURL, setAudioURL] = useState<string | null>(null);
  const [duration, setDuration] = useState(0);
  const [caption, setCaption] = useState("Audio Tweet");

  const [otpSent, setOtpSent] = useState(false);
  const [otpVerified, setOtpVerified] = useState(false);
  const [audioOtpToken, setAudioOtpToken] = useState<string | null>(null);
  const [otpInput, setOtpInput] = useState("");
  const [posting, setPosting] = useState(false);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
      if (audioURL) URL.revokeObjectURL(audioURL);
      mediaRecorderRef.current?.stream
        ?.getTracks()
        .forEach((track) => track.stop());
    };
  }, [audioURL]);

  const startRecording = async () => {
    try {
      if (!navigator.mediaDevices) {
        alert("Recording not supported in this browser");
        return;
      }

      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mediaRecorder = new MediaRecorder(stream);

      mediaRecorderRef.current = mediaRecorder;
      chunksRef.current = [];
      setDuration(0);

      mediaRecorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          chunksRef.current.push(event.data);
        }
      };

      mediaRecorder.onstop = () => {
        const blob = new Blob(chunksRef.current, { type: "audio/webm" });
        if (blob.size > MAX_AUDIO_SIZE_BYTES) {
          alert("Audio exceeds 100 MB limit");
          return;
        }
        if (audioURL) URL.revokeObjectURL(audioURL);
        const url = URL.createObjectURL(blob);
        setAudioBlob(blob);
        setAudioURL(url);
      };

      mediaRecorder.start();
      setRecording(true);

      timerRef.current = setInterval(() => {
        setDuration((prev) => {
          if (prev >= MAX_AUDIO_DURATION) {
            stopRecording();
            alert("Maximum 5 minutes reached");
            return MAX_AUDIO_DURATION;
          }
          return prev + 1;
        });
      }, 1000);
    } catch {
      alert("Microphone access denied");
    }
  };

  const stopRecording = () => {
    mediaRecorderRef.current?.stop();
    mediaRecorderRef.current?.stream
      ?.getTracks()
      .forEach((track) => track.stop());

    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }

    setRecording(false);
  };

  const sendOTP = async () => {
    try {
      await axios.post("/otp/send", {
        purpose: "audio-tweet",
      });
      setOtpSent(true);
      alert("OTP sent to your registered email");
    } catch (err: any) {
      alert(err?.response?.data?.message || "Failed to send OTP");
    }
  };

  const verifyOTP = async () => {
    try {
      const res = await axios.post<{
        verified: boolean;
        audioVerificationToken?: string;
      }>("/otp/verify", {
        otp: otpInput.trim(),
        purpose: "audio-tweet",
      });

      if (res.data?.verified && res.data?.audioVerificationToken) {
        setOtpVerified(true);
        setAudioOtpToken(res.data.audioVerificationToken);
      } else {
        alert("Invalid OTP");
      }
    } catch (err: any) {
      alert(err?.response?.data?.message || "Invalid OTP");
    }
  };

  const uploadAudio = async () => {
    if (!audioBlob || !otpVerified || !audioOtpToken || posting) {
      alert("Complete OTP verification first");
      return;
    }

    if (duration > MAX_AUDIO_DURATION) {
      alert("Audio exceeds 5 minutes");
      return;
    }

    const formData = new FormData();
    formData.append("audio", audioBlob, "audio-tweet.webm");

    try {
      setPosting(true);
      const uploadRes = await axios.post<{
        url: string;
        publicId: string;
        durationSeconds?: number;
        audioAttachmentToken: string;
      }>("/api/media/upload/audio", formData, {
        headers: {
          "Content-Type": "multipart/form-data",
          "x-audio-otp-token": audioOtpToken,
        },
      });

      const postRes = await axios.post("/post", {
        author: user?._id,
        content: caption.trim() || "Audio Tweet",
        audioUrl: uploadRes.data?.url,
        audioPublicId: uploadRes.data?.publicId,
        audioDuration: uploadRes.data?.durationSeconds ?? duration,
        audioAttachmentToken: uploadRes.data?.audioAttachmentToken,
        isAudioTweet: true,
      });

      onTweetPosted?.(postRes.data);

      if (audioURL) URL.revokeObjectURL(audioURL);
      setAudioBlob(null);
      setAudioURL(null);
      setDuration(0);
      setOtpSent(false);
      setOtpVerified(false);
      setAudioOtpToken(null);
      setOtpInput("");
    } catch (err: any) {
      alert(
        err?.response?.data?.message ||
          err?.response?.data?.error ||
          "Upload failed"
      );
    } finally {
      setPosting(false);
    }
  };

  return (
    <div className="bg-card p-4 border border-border rounded-2xl text-card-foreground space-y-4">
      <h2 className="text-lg font-bold">Audio Tweet</h2>

      <Input
        value={caption}
        onChange={(e) => setCaption(e.target.value)}
        placeholder="Describe your audio tweet..."
      />

      <div className="flex gap-3 items-center">
        {!recording ? (
          <Button onClick={startRecording} className="bg-blue-500">
            <Mic className="mr-2" /> Record
          </Button>
        ) : (
          <Button onClick={stopRecording} className="bg-red-500">
            <Square className="mr-2" /> Stop
          </Button>
        )}

        <span>{duration}s / 300s</span>
      </div>

      {audioURL && <audio controls src={audioURL} className="w-full" />}

      {audioBlob && !otpVerified && (
        <div className="space-y-2">
          {!otpSent ? (
            <Button onClick={sendOTP} className="bg-yellow-500">
              Send OTP
            </Button>
          ) : (
            <>
              <Input
                placeholder="Enter OTP"
                value={otpInput}
                onChange={(e) => setOtpInput(e.target.value)}
              />
              <Button onClick={verifyOTP} className="bg-green-600">
                Verify OTP
              </Button>
            </>
          )}
        </div>
      )}

      {otpVerified && (
        <Button
          onClick={uploadAudio}
          disabled={posting}
          className="w-full bg-blue-600"
        >
          <Upload className="mr-2" />
          {posting ? "Posting..." : "Post Audio Tweet"}
        </Button>
      )}
    </div>
  );
}
