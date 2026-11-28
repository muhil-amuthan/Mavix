"use client";

import {
  createUserWithEmailAndPassword,
  deleteUser,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
} from "firebase/auth";
import React, { createContext, useContext, useState, useEffect } from "react";
import { auth } from "./firebase";
import axiosInstance from "@/lib/axios";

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

interface AuthContextType {
  user: User | null;
  login: (email: string, password: string) => Promise<void>;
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
  googlesignin: () => Promise<User | null>;
  setUser: React.Dispatch<React.SetStateAction<User | null>>;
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

function buildFallbackUserFromFirebase(firebaseUser: {
  uid: string;
  email: string | null;
  displayName: string | null;
  photoURL: string | null;
}): User {
  const email = firebaseUser.email || "";
  return {
    _id: firebaseUser.uid,
    username: email.split("@")[0] || "user",
    displayName: firebaseUser.displayName || email.split("@")[0] || "User",
    avatar:
      firebaseUser.photoURL ||
      "https://images.pexels.com/photos/1139743/pexels-photo-1139743.jpeg",
    email,
    phone: "",
    phoneVerified: false,
    interests: [],
    onboardingCompleted: false,
    profileCompleted: false,
    joinedDate: new Date().toISOString(),
    bio: "",
    location: "",
    website: "",
    notificationsEnabled: true,
  };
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

  const persistUser = (u: User | null) => {
    setUser(u);
    if (typeof window !== "undefined") {
      if (u) {
        localStorage.setItem("twitter-user", JSON.stringify(u));
      } else {
        localStorage.removeItem("twitter-user");
      }
    }
  };

  // ----------------------- Sync Firebase + backend -----------------------
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      try {
        if (firebaseUser?.email) {
          const idToken = await firebaseUser.getIdToken();
          try {
            const res = await axiosInstance.get<User>("/loggedinuser", {
              headers: { Authorization: `Bearer ${idToken}` },
            });
            if (res.data) {
              persistUser(res.data);
            }
          } catch (backendErr: any) {
            if (!backendErr?.response) {
              persistUser(buildFallbackUserFromFirebase(firebaseUser));
            } else if (backendErr?.response?.status === 404) {
              // Auto-sync Google accounts if Firebase session exists without Mongo record
              const providerId = firebaseUser.providerData?.[0]?.providerId;
              if (providerId === "google.com") {
                try {
                  const syncRes = await axiosInstance.post<User>(
                    "/api/auth/google-sync",
                    {},
                    { headers: { Authorization: `Bearer ${idToken}` } }
                  );
                  persistUser(syncRes.data);
                } catch {
                  persistUser(null);
                }
              } else {
                persistUser(null);
              }
            } else {
              console.error("Auth sync error:", backendErr);
            }
          }
        } else {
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
  const login = async (email: string, password: string) => {
    setIsLoading(true);
    try {
      const usercred = await signInWithEmailAndPassword(
        auth,
        email.trim(),
        password
      );
      const firebaseUser = usercred.user;
      const idToken = await firebaseUser.getIdToken();

      try {
        const res = await axiosInstance.get<User>("/loggedinuser", {
          headers: { Authorization: `Bearer ${idToken}` },
        });
        if (res.data) {
          persistUser(res.data);
        }
      } catch (backendErr: any) {
        if (!backendErr?.response) {
          persistUser(buildFallbackUserFromFirebase(firebaseUser));
        } else {
          throw backendErr;
        }
      }
    } catch (err) {
      const msg = formatAuthError(err, "Login failed");
      throw new Error(msg);
    } finally {
      setIsLoading(false);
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
    setIsLoading(true);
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

      persistUser(res.data);
      return res.data;
    } catch (err: any) {
      // Roll back orphan Firebase auth user if MongoDB validation/uniqueness failed
      if (createdFirebaseUser && err?.response) {
        await deleteUser(createdFirebaseUser).catch(() => {});
      }
      const msg = formatAuthError(err, "Signup failed");
      throw new Error(msg);
    } finally {
      setIsLoading(false);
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
    persistUser(null);
    await signOut(auth);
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
    if (!currentFb) return;
    try {
      const idToken = await currentFb.getIdToken();
      const res = await axiosInstance.get<User>("/loggedinuser", {
        headers: { Authorization: `Bearer ${idToken}` },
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
    setIsLoading(true);
    try {
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: "select_account" });

      const result = await signInWithPopup(auth, provider);
      const firebaseUser = result.user;
      if (!firebaseUser.email) throw new Error("No email from Google");

      const idToken = await firebaseUser.getIdToken();
      try {
        const syncRes = await axiosInstance.post<User>(
          "/api/auth/google-sync",
          {},
          { headers: { Authorization: `Bearer ${idToken}` } }
        );
        persistUser(syncRes.data);
        return syncRes.data;
      } catch (backendErr: any) {
        if (!backendErr?.response) {
          const fallback = buildFallbackUserFromFirebase(firebaseUser);
          persistUser(fallback);
          return fallback;
        }
        throw backendErr;
      }
    } catch (err: any) {
      const msg = formatAuthError(err, "Google sign-in failed. Please try again.");
      alert(msg);
      return null;
    } finally {
      setIsLoading(false);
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
        googlesignin,
        setUser: persistUser as React.Dispatch<React.SetStateAction<User | null>>,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};
