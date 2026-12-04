"use client";

import {
  createUserWithEmailAndPassword,
  deleteUser,
  getRedirectResult,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  signOut,
} from "firebase/auth";
import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  useRef,
} from "react";
import { auth } from "./firebase";
import axiosInstance, {
  AUTH_TOKEN_KEY,
  SESSION_TOKEN_KEY,
} from "@/lib/axios";
import { applyVerifiedLanguage } from "@/lib/i18n";

export interface User {
  _id: string;
  firebaseUid?: string;
  username: string;
  displayName: string;
  avatar: string;
  bio?: string;
  joinedDate: string;
  createdAt?: string;
  email: string;
  emailVerified?: boolean;
  phone?: string;
  phoneVerified?: boolean;
  interests?: string[];
  onboardingCompleted?: boolean;
  profileCompleted?: boolean;
  role?: "user" | "admin";
  isAdmin?: boolean;
  isVerified?: boolean;
  verifiedBadge?: "none" | "blue" | "gold" | "admin";
  hasGoldBadge?: boolean;
  effectiveBadge?: string;
  accountStatus?: "active" | "suspended" | "deactivated";
  website: string;
  location: string;
  notificationsEnabled: boolean;
  preferredLanguage?: string;
  subscription?: string;
  subscriptionExpiry?: string | null;
  tweetsThisMonth?: number;
  followers?: string[];
  following?: string[];
  followersCount?: number;
  followingCount?: number;
}

export interface SignupPayload {
  email: string;
  password: string;
  username: string;
  displayName: string;
  phone: string;
  interests: string[];
}

export interface OnboardingPayload {
  displayName: string;
  username: string;
  phone: string;
  interests: string[];
}

export interface ChromeLoginChallenge {
  loginChallengeToken: string;
  maskedEmail: string;
  expiresAt?: string;
  environment?: {
    browser: string;
    browserVersion: string;
    browserDisplay: string;
    os: string;
    deviceCategory: string;
    ipAddress?: string;
  };
}

interface AuthContextType {
  user: User | null;
  login: (email: string, password: string) => Promise<{ requiresOtp?: boolean }>;
  signup: (payload: SignupPayload) => Promise<User>;
  completeOnboarding: (payload: OnboardingPayload) => Promise<User>;
  updateProfile: (profileData: {
    displayName: string;
    username?: string;
    bio: string;
    location: string;
    website: string;
    avatar: string;
    phone?: string;
    interests?: string[];
    notificationsEnabled?: boolean;
  }) => Promise<User | undefined>;
  refreshUser: () => Promise<void>;
  logout: () => Promise<void>;
  isLoading: boolean;
  isAuthenticating: boolean;
  authError: string;
  clearAuthError: () => void;
  googlesignin: () => Promise<User | null>;
  setUser: React.Dispatch<React.SetStateAction<User | null>>;
  chromeChallenge: ChromeLoginChallenge | null;
  verifyChromeLoginOtp: (otp: string) => Promise<User>;
  resendChromeLoginOtp: () => Promise<void>;
  cancelChromeLoginChallenge: () => Promise<void>;
}

// ----------------------- Helpers -----------------------
function formatAuthError(err: unknown, fallback: string): string {
  const anyErr = err as {
    code?: string;
    message?: string;
    response?: { data?: { message?: string; error?: string } };
  };
  if (anyErr?.response?.data?.error || anyErr?.response?.data?.message) {
    return anyErr.response.data.error || anyErr.response.data.message || fallback;
  }
  if (anyErr?.code) {
    if (anyErr.code === "auth/email-already-in-use") {
      return "An account with this email already exists. Please sign in instead.";
    }
    if (anyErr.code === "auth/invalid-credential" || anyErr.code === "auth/wrong-password") {
      return "Invalid email or password.";
    }
    if (anyErr.code === "auth/user-not-found") {
      return "No account found with this email.";
    }
    if (anyErr.code === "auth/weak-password") {
      return "Password must be at least 6 characters.";
    }
    if (anyErr.code === "auth/popup-closed-by-user") {
      return "Google sign-in popup was closed before completing.";
    }
    if (anyErr.code === "auth/unauthorized-domain") {
      return "This domain is not authorized in Firebase Authentication settings.";
    }
    return anyErr.message || fallback;
  }
  if (anyErr?.message) {
    return anyErr.message;
  }
  return fallback;
}

/**
 * Provides a non-authoritative Desktop vs Laptop hint ONLY when screen size indicates
 * a laptop form factor. Mobile detection is ALWAYS enforced strictly on the backend.
 */
function getNonMobileFormFactorHint(): "Laptop" | "" {
  if (typeof window === "undefined") return "";
  const w = window.screen?.width || window.innerWidth || 0;
  const h = window.screen?.height || window.innerHeight || 0;
  const hasCoarse = window.matchMedia?.("(pointer: coarse)")?.matches;
  if (!hasCoarse && w >= 1024 && w <= 1600 && h <= 1050) {
    return "Laptop";
  }
  return "";
}

// ----------------------- AuthContext -----------------------
const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used within AuthProvider");
  return context;
};

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isAuthenticating, setIsAuthenticating] = useState(false);
  const [authError, setAuthError] = useState("");
  const [chromeChallenge, setChromeChallenge] =
    useState<ChromeLoginChallenge | null>(null);

  const clearAuthError = () => setAuthError("");

  // Prevents onAuthStateChanged from auto-logging in before login/Google preflight completes
  const authFlowActiveRef = useRef(false);
  const chromeChallengeRef = useRef<ChromeLoginChallenge | null>(null);
  const googleResolverRef = useRef<((u: User | null) => void) | null>(null);

  const setChallengeState = (next: ChromeLoginChallenge | null) => {
    chromeChallengeRef.current = next;
    setChromeChallenge(next);
  };

  const persistUser = (u: User | null) => {
    setUser(u);
    if (typeof window !== "undefined") {
      if (u) {
        localStorage.setItem("twitter-user", JSON.stringify(u));
        if (u.preferredLanguage) {
          applyVerifiedLanguage(u.preferredLanguage);
        }
      } else {
        localStorage.removeItem("twitter-user");
      }
    }
  };

  const clearAuthStorage = () => {
    if (typeof window !== "undefined") {
      localStorage.removeItem(SESSION_TOKEN_KEY);
      localStorage.removeItem(AUTH_TOKEN_KEY);
      localStorage.removeItem("twitter-user");
    }
  };

  // Handle global session revocation events from axios interceptor
  useEffect(() => {
    const onRevoked = () => {
      clearAuthStorage();
      persistUser(null);
      setChallengeState(null);
      signOut(auth).catch(() => {});
    };
    window.addEventListener("mavix:session-revoked", onRevoked);
    return () => window.removeEventListener("mavix:session-revoked", onRevoked);
  }, []);

  const initiateBackendSession = async (idToken: string): Promise<{
    requiresOtp: boolean;
    user?: User;
  }> => {
    const res = await axiosInstance.post<{
      requiresOtp?: boolean;
      loginChallengeToken?: string;
      maskedEmail?: string;
      expiresAt?: string;
      environment?: ChromeLoginChallenge["environment"];
      sessionToken?: string;
      authToken?: string;
      user?: User;
    }>(
      "/api/auth/session/initiate",
      { hardwareFormFactor: getNonMobileFormFactorHint() },
      { headers: { Authorization: `Bearer ${idToken}` } }
    );

    if (res.data.requiresOtp && res.data.loginChallengeToken) {
      setChallengeState({
        loginChallengeToken: res.data.loginChallengeToken,
        maskedEmail: res.data.maskedEmail || "",
        expiresAt: res.data.expiresAt,
        environment: res.data.environment,
      });
      return { requiresOtp: true };
    }

    if (res.data.sessionToken && typeof window !== "undefined") {
      localStorage.setItem(SESSION_TOKEN_KEY, res.data.sessionToken);
    }
    if (res.data.user) {
      persistUser(res.data.user);
    }
    return { requiresOtp: false, user: res.data.user };
  };

  // ----------------------- Sync Firebase / Mavix Session on mount -----------------------
  useEffect(() => {
    getRedirectResult(auth).catch((redirectErr) => {
      const msg = formatAuthError(
        redirectErr,
        "Google sign-in redirect could not complete."
      );
      setAuthError(msg);
    });

    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      try {
        if (authFlowActiveRef.current || chromeChallengeRef.current) {
          return;
        }

        if (firebaseUser?.email) {
          const idToken = await firebaseUser.getIdToken();
          const existingSession =
            typeof window !== "undefined"
              ? localStorage.getItem(SESSION_TOKEN_KEY)
              : null;

          if (!existingSession) {
            // Ensure browser/mobile rules & Chrome OTP run even for cached Firebase sessions
            try {
              try {
                await axiosInstance.get<User>("/loggedinuser", {
                  headers: { Authorization: `Bearer ${idToken}` },
                });
              } catch (lookupErr: any) {
                if (lookupErr?.response?.status === 404) {
                  await axiosInstance.post(
                    "/api/auth/firebase-sync",
                    {},
                    { headers: { Authorization: `Bearer ${idToken}` } }
                  );
                } else {
                  throw lookupErr;
                }
              }

              await initiateBackendSession(idToken);
            } catch (initErr: any) {
              const status = initErr?.response?.status;
              setAuthError(
                formatAuthError(
                  initErr,
                  "Unable to verify your login session with the server."
                )
              );
              if (status === 401 || status === 403 || status === 404) {
                clearAuthStorage();
                persistUser(null);
                await signOut(auth).catch(() => {});
              }
            }
            return;
          }

          try {
            const res = await axiosInstance.get<User>("/loggedinuser", {
              headers: {
                Authorization: `Bearer ${idToken}`,
                "x-mavix-session": existingSession,
              },
            });
            if (res.data) {
              persistUser(res.data);
            }
          } catch (backendErr: any) {
            const status = backendErr?.response?.status;
            if (status === 401) {
              clearAuthStorage();
              persistUser(null);
              await signOut(auth).catch(() => {});
            } else if (status === 404) {
              try {
                await axiosInstance.post(
                  "/api/auth/firebase-sync",
                  {},
                  { headers: { Authorization: `Bearer ${idToken}` } }
                );
                await initiateBackendSession(idToken);
              } catch {
                persistUser(null);
              }
            }
          }
        } else {
          // Check for Mavix local-password JWT session (after password reset)
          const mavixAuthToken =
            typeof window !== "undefined"
              ? localStorage.getItem(AUTH_TOKEN_KEY)
              : null;
          const existingSession =
            typeof window !== "undefined"
              ? localStorage.getItem(SESSION_TOKEN_KEY)
              : null;

          if (mavixAuthToken && existingSession) {
            try {
              const res = await axiosInstance.get<User>("/loggedinuser", {
                headers: {
                  Authorization: `Bearer ${mavixAuthToken}`,
                  "x-mavix-session": existingSession,
                },
              });
              if (res.data) {
                persistUser(res.data);
                return;
              }
            } catch {
              clearAuthStorage();
            }
          }
          persistUser(null);
        }
      } catch (err) {
        console.error("Auth sync error:", err);
      } finally {
        setIsLoading(false);
      }
    });

    return () => unsubscribe();
  }, []);

  // ----------------------- Login -----------------------
  const login = async (
    email: string,
    password: string
  ): Promise<{ requiresOtp?: boolean }> => {
    setIsAuthenticating(true);
    setAuthError("");
    authFlowActiveRef.current = true;

    try {
      let idToken: string | null = null;

      try {
        const usercred = await signInWithEmailAndPassword(
          auth,
          email.trim(),
          password
        );
        idToken = await usercred.user.getIdToken();
      } catch (fbErr: any) {
        // Fallback to local bcrypt verification if password was updated via Forgot Password
        if (
          fbErr?.code === "auth/invalid-credential" ||
          fbErr?.code === "auth/wrong-password" ||
          fbErr?.code === "auth/user-not-found"
        ) {
          const localRes = await axiosInstance.post<{
            requiresOtp?: boolean;
            loginChallengeToken?: string;
            maskedEmail?: string;
            expiresAt?: string;
            environment?: ChromeLoginChallenge["environment"];
            sessionToken?: string;
            authToken?: string;
            user?: User;
          }>("/api/auth/login", {
            email: email.trim(),
            password,
            hardwareFormFactor: getNonMobileFormFactorHint(),
          });

          if (localRes.data.requiresOtp && localRes.data.loginChallengeToken) {
            setChallengeState({
              loginChallengeToken: localRes.data.loginChallengeToken,
              maskedEmail: localRes.data.maskedEmail || "",
              expiresAt: localRes.data.expiresAt,
              environment: localRes.data.environment,
            });
            return { requiresOtp: true };
          }

          if (typeof window !== "undefined") {
            if (localRes.data.sessionToken) {
              localStorage.setItem(SESSION_TOKEN_KEY, localRes.data.sessionToken);
            }
            if (localRes.data.authToken) {
              localStorage.setItem(AUTH_TOKEN_KEY, localRes.data.authToken);
            }
          }
          if (localRes.data.user) {
            persistUser(localRes.data.user);
          }
          return { requiresOtp: false };
        }
        throw fbErr;
      }

      if (!idToken) {
        throw new Error("Authentication token unavailable");
      }

      try {
        const outcome = await initiateBackendSession(idToken);
        return { requiresOtp: outcome.requiresOtp };
      } catch (sessionErr: any) {
        if (sessionErr?.response?.status === 404) {
          await axiosInstance.post(
            "/api/auth/firebase-sync",
            {},
            { headers: { Authorization: `Bearer ${idToken}` } }
          );
          const retryOutcome = await initiateBackendSession(idToken);
          return { requiresOtp: retryOutcome.requiresOtp };
        }
        // Enforce restriction before leaving Firebase signed in
        clearAuthStorage();
        await signOut(auth).catch(() => {});
        throw sessionErr;
      }
    } catch (err) {
      const msg = formatAuthError(err, "Login failed");
      setAuthError(msg);
      throw new Error(msg);
    } finally {
      authFlowActiveRef.current = false;
      setIsAuthenticating(false);
    }
  };

  // ----------------------- Signup -----------------------
  const signup = async ({
    email,
    password,
    username,
    displayName,
    phone,
    interests,
  }: SignupPayload): Promise<User> => {
    setIsAuthenticating(true);
    setAuthError("");
    authFlowActiveRef.current = true;
    let createdFirebaseUser: any = null;
    try {
      const usercred = await createUserWithEmailAndPassword(
        auth,
        email.trim(),
        password
      );
      createdFirebaseUser = usercred.user;
      const idToken = await createdFirebaseUser.getIdToken();

      const res = await axiosInstance.post<User>(
        "/register",
        {
          username,
          displayName,
          phone,
          interests,
          avatar:
            createdFirebaseUser.photoURL ||
            "https://images.pexels.com/photos/1139743/pexels-photo-1139743.jpeg",
          bio: "",
          location: "",
          website: "",
          notificationsEnabled: true,
        },
        {
          headers: { Authorization: `Bearer ${idToken}` },
        }
      );

      // Establish active session (or trigger mobile/Chrome policy)
      try {
        const sessionOutcome = await initiateBackendSession(idToken);
        if (sessionOutcome.user) {
          return sessionOutcome.user;
        }
        if (sessionOutcome.requiresOtp) {
          return res.data;
        }
      } catch (sessionErr: any) {
        const msg = formatAuthError(
          sessionErr,
          "Account created, but session verification could not complete."
        );
        setAuthError(msg);
        clearAuthStorage();
        await signOut(auth).catch(() => {});
        throw new Error(msg);
      }

      persistUser(res.data);
      return res.data;
    } catch (err: any) {
      if (createdFirebaseUser && err?.response && err?.config?.url === "/register") {
        await deleteUser(createdFirebaseUser).catch(() => {});
      }
      const msg = formatAuthError(err, "Signup failed");
      setAuthError(msg);
      throw new Error(msg);
    } finally {
      authFlowActiveRef.current = false;
      setIsAuthenticating(false);
    }
  };

  // ----------------------- Complete Onboarding -----------------------
  const completeOnboarding = async (
    payload: OnboardingPayload
  ): Promise<User> => {
    const firebaseUser = auth.currentUser;
    const headers: Record<string, string> = {};
    if (firebaseUser) {
      headers.Authorization = `Bearer ${await firebaseUser.getIdToken()}`;
    }

    const res = await axiosInstance.post<User>(
      "/api/users/complete-onboarding",
      payload,
      { headers }
    );
    persistUser(res.data);
    return res.data;
  };

  // ----------------------- Logout -----------------------
  const logout = async () => {
    try {
      await axiosInstance.post("/api/auth/logout").catch(() => {});
    } finally {
      clearAuthStorage();
      setChallengeState(null);
      persistUser(null);
      await signOut(auth).catch(() => {});
    }
  };

  // ----------------------- Update Profile -----------------------
  const updateProfile = async (profileData: {
    displayName: string;
    username?: string;
    bio: string;
    location: string;
    website: string;
    avatar: string;
    phone?: string;
    interests?: string[];
    notificationsEnabled?: boolean;
  }): Promise<User | undefined> => {
    if (!user) return undefined;

    try {
      const res = await axiosInstance.patch<User>(
        "/api/users/me",
        profileData
      );
      if (res.data) {
        persistUser(res.data);
        return res.data;
      }
      return undefined;
    } catch (err) {
      console.error("Profile update error:", err);
      throw new Error(formatAuthError(err, "Failed to update profile"));
    }
  };

  // ----------------------- Refresh current user from MongoDB -----------------------
  const refreshUser = async () => {
    const currentFb = auth.currentUser;
    const mavixAuthToken =
      typeof window !== "undefined" ? localStorage.getItem(AUTH_TOKEN_KEY) : null;

    if (!currentFb && !mavixAuthToken) return;
    try {
      const token = currentFb ? await currentFb.getIdToken() : mavixAuthToken!;
      const res = await axiosInstance.get<User>("/loggedinuser", {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.data) {
        persistUser(res.data);
      }
    } catch (err) {
      console.error("Failed to refresh user:", err);
    }
  };

  // ----------------------- Google Sign-In -----------------------
  const googlesignin = async (): Promise<User | null> => {
    setIsAuthenticating(true);
    setAuthError("");
    authFlowActiveRef.current = true;
    try {
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: "select_account" });

      let result;
      try {
        result = await signInWithPopup(auth, provider);
      } catch (popupErr: any) {
        if (
          popupErr?.code === "auth/popup-blocked" ||
          popupErr?.code === "auth/operation-not-supported-in-this-environment"
        ) {
          await signInWithRedirect(auth, provider);
          return null;
        }
        throw popupErr;
      }

      const firebaseUser = result.user;
      if (!firebaseUser.email) throw new Error("No email from Google");

      const idToken = await firebaseUser.getIdToken();

      // Step 1: Sync Google user in MongoDB
      await axiosInstance.post<User>(
        "/api/auth/google-sync",
        {},
        { headers: { Authorization: `Bearer ${idToken}` } }
      );

      // Step 2: Run Mobile window & Chrome OTP policy before activating session
      try {
        const outcome = await initiateBackendSession(idToken);
        if (outcome.requiresOtp) {
          setIsAuthenticating(false);
          // Wait until Chrome OTP modal resolves or is cancelled
          return await new Promise<User | null>((resolve) => {
            googleResolverRef.current = resolve;
          });
        }
        return outcome.user || null;
      } catch (sessionErr) {
        clearAuthStorage();
        await signOut(auth).catch(() => {});
        throw sessionErr;
      }
    } catch (err: any) {
      const msg = formatAuthError(err, "Google sign-in failed. Please try again.");
      setAuthError(msg);
      return null;
    } finally {
      authFlowActiveRef.current = false;
      setIsAuthenticating(false);
    }
  };

  // ----------------------- Chrome OTP Verification -----------------------
  const verifyChromeLoginOtp = async (otp: string): Promise<User> => {
    const activeChallenge = chromeChallengeRef.current;
    if (!activeChallenge) {
      throw new Error("No active login verification challenge");
    }

    try {
      const res = await axiosInstance.post<{
        verified: boolean;
        sessionToken: string;
        authToken?: string;
        user: User;
      }>("/api/auth/session/verify-otp", {
        loginChallengeToken: activeChallenge.loginChallengeToken,
        otp: otp.trim(),
      });

      if (typeof window !== "undefined") {
        if (res.data.sessionToken) {
          localStorage.setItem(SESSION_TOKEN_KEY, res.data.sessionToken);
        }
        if (res.data.authToken) {
          localStorage.setItem(AUTH_TOKEN_KEY, res.data.authToken);
        }
      }

      persistUser(res.data.user);
      setChallengeState(null);

      if (googleResolverRef.current) {
        googleResolverRef.current(res.data.user);
        googleResolverRef.current = null;
      }

      return res.data.user;
    } catch (err: any) {
      throw new Error(formatAuthError(err, "Invalid or expired OTP"));
    }
  };

  const resendChromeLoginOtp = async () => {
    const activeChallenge = chromeChallengeRef.current;
    if (!activeChallenge) return;
    try {
      await axiosInstance.post("/api/auth/session/resend-otp", {
        loginChallengeToken: activeChallenge.loginChallengeToken,
      });
    } catch (err: any) {
      throw new Error(formatAuthError(err, "Failed to resend OTP"));
    }
  };

  const cancelChromeLoginChallenge = async () => {
    setChallengeState(null);
    clearAuthStorage();
    await signOut(auth).catch(() => {});
    if (googleResolverRef.current) {
      googleResolverRef.current(null);
      googleResolverRef.current = null;
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        login,
        signup,
        completeOnboarding,
        updateProfile,
        refreshUser,
        logout,
        isLoading,
        isAuthenticating,
        authError,
        clearAuthError,
        googlesignin,
        setUser: persistUser as React.Dispatch<React.SetStateAction<User | null>>,
        chromeChallenge,
        verifyChromeLoginOtp,
        resendChromeLoginOtp,
        cancelChromeLoginChallenge,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};
