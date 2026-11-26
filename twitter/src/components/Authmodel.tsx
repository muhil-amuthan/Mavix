"use client";

import React, { useState, useEffect } from "react";
import { X, Eye, EyeOff } from "lucide-react";
import { sendPasswordResetEmail } from "firebase/auth";
import { auth } from "@/context/firebase";
import { useAuth } from "@/context/AuthContext";
import axios from "@/lib/axios";

import LoadingSpinner from "./loading-spinner";
import { Button } from "./ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "./ui/card";
import { Input } from "./ui/input";
import { Separator } from "./ui/separator";
import { MavixLogo } from "./MavixLogo";

type AuthMode = "login" | "signup" | "forgot";

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialMode?: AuthMode;
}

export default function AuthModal({
  isOpen,
  onClose,
  initialMode = "login",
}: AuthModalProps) {
  const { login, signup, isLoading } = useAuth();

  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [showPassword, setShowPassword] = useState(false);

  const [formData, setFormData] = useState({
    email: "",
    password: "",
    username: "",
    displayName: "",
  });

  const [errors, setErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (isOpen) {
      setMode(initialMode);
      setErrors({});
    }
  }, [initialMode, isOpen]);

  if (!isOpen) return null;

  // ---------- VALIDATION ----------
  const validateForm = () => {
    const newErrors: Record<string, string> = {};

    if (!formData.email.trim()) {
      newErrors.email = "Email is required";
    }

    if (mode !== "forgot" && !formData.password.trim()) {
      newErrors.password = "Password is required";
    }

    if (mode === "signup") {
      if (!formData.username.trim()) {
        newErrors.username = "Username is required";
      }
      if (!formData.displayName.trim()) {
        newErrors.displayName = "Display name is required";
      }
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  // ---------- SUBMIT ----------
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validateForm() || isLoading) return;

    try {
      if (mode === "login") {
        await login(formData.email, formData.password);
        onClose();
      }

      if (mode === "signup") {
        await signup(
          formData.email,
          formData.password,
          formData.username,
          formData.displayName
        );
        onClose();
      }

      if (mode === "forgot") {
        const resetEmail = formData.email.trim();
        await sendPasswordResetEmail(auth, resetEmail);
        await axios.post("/api/auth/forgot-password", {
          email: resetEmail,
          clientResetSent: true,
        });

        alert("Password reset email and security alert sent.");
        setMode("login");
      }

      setFormData({
        email: "",
        password: "",
        username: "",
        displayName: "",
      });
      setErrors({});
    } catch (err: any) {
      setErrors({
        general:
          err?.response?.data?.message ||
          err?.message ||
          "Something went wrong",
      });
    }
  };

  const handleInputChange = (field: string, value: string) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
    if (errors[field]) {
      setErrors((prev) => ({ ...prev, [field]: "" }));
    }
  };

  // ---------- UI ----------
  return (
    <div className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center z-50 p-4">
      <Card className="w-full max-w-md bg-card border-border text-card-foreground shadow-2xl rounded-2xl">
        <CardHeader className="relative pb-4">
          <Button
            variant="ghost"
            size="icon"
            className="absolute right-4 top-4 rounded-full hover:bg-accent"
            onClick={onClose}
          >
            <X className="h-5 w-5" />
          </Button>

          <div className="text-center flex flex-col items-center">
            <MavixLogo
              layout="vertical"
              size="md"
              variant="gradient"
              className="mb-4"
            />
            <CardTitle className="text-2xl font-extrabold tracking-tight">
              {mode === "login" && "Sign in to Mavix"}
              {mode === "signup" && "Create your Mavix account"}
              {mode === "forgot" && "Reset your password"}
            </CardTitle>
            <p className="text-xs text-muted-foreground mt-1">
              Connect. Share. Explore.
            </p>
          </div>
        </CardHeader>

        <CardContent className="space-y-5">
          {errors.general && (
            <div className="rounded-lg bg-destructive/10 border border-destructive/30 px-3 py-2 text-destructive text-sm">
              {errors.general}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === "signup" && (
              <>
                <div>
                  <Input
                    placeholder="Display name"
                    value={formData.displayName}
                    onChange={(e) =>
                      handleInputChange("displayName", e.target.value)
                    }
                    className="h-11 rounded-xl"
                  />
                  {errors.displayName && (
                    <p className="text-xs text-destructive mt-1">
                      {errors.displayName}
                    </p>
                  )}
                </div>

                <div>
                  <Input
                    placeholder="Username"
                    value={formData.username}
                    onChange={(e) =>
                      handleInputChange("username", e.target.value)
                    }
                    className="h-11 rounded-xl"
                  />
                  {errors.username && (
                    <p className="text-xs text-destructive mt-1">
                      {errors.username}
                    </p>
                  )}
                </div>
              </>
            )}

            <div>
              <Input
                type="email"
                placeholder="Email"
                value={formData.email}
                onChange={(e) => handleInputChange("email", e.target.value)}
                className="h-11 rounded-xl"
              />
              {errors.email && (
                <p className="text-xs text-destructive mt-1">{errors.email}</p>
              )}
            </div>

            {mode !== "forgot" && (
              <div>
                <div className="relative">
                  <Input
                    type={showPassword ? "text" : "password"}
                    placeholder="Password"
                    value={formData.password}
                    onChange={(e) =>
                      handleInputChange("password", e.target.value)
                    }
                    className="h-11 rounded-xl pr-10"
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="absolute right-1 top-1/2 -translate-y-1/2 rounded-full"
                    onClick={() => setShowPassword(!showPassword)}
                  >
                    {showPassword ? (
                      <EyeOff className="h-4 w-4 text-muted-foreground" />
                    ) : (
                      <Eye className="h-4 w-4 text-muted-foreground" />
                    )}
                  </Button>
                </div>
                {errors.password && (
                  <p className="text-xs text-destructive mt-1">
                    {errors.password}
                  </p>
                )}
              </div>
            )}

            {mode === "login" && (
              <div className="text-right">
                <button
                  type="button"
                  onClick={() => setMode("forgot")}
                  className="text-sm text-[#00B8FF] hover:text-[#7047FF] hover:underline font-medium cursor-pointer"
                >
                  Forgot password?
                </button>
              </div>
            )}

            <Button
              type="submit"
              disabled={isLoading}
              className="w-full h-11 mavix-gradient-bg text-white font-semibold rounded-full shadow-[0_6px_20px_rgba(0,184,255,0.28)] border-0"
            >
              {isLoading ? <LoadingSpinner size="sm" /> : "Continue"}
            </Button>
          </form>

          <Separator />

          {mode !== "forgot" && (
            <div className="text-center text-sm text-muted-foreground">
              {mode === "login" ? "No account?" : "Already have an account?"}
              <Button
                variant="link"
                className="text-[#00B8FF] hover:text-[#7047FF] font-semibold"
                onClick={() =>
                  setMode(mode === "login" ? "signup" : "login")
                }
              >
                {mode === "login" ? "Sign up" : "Sign in"}
              </Button>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
