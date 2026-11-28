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
  email: string;
  phone?: string;
  interests?: string[];
  website: string;
  location: string;
  notificationsEnabled: boolean;
  subscription?: string;
  tweetsThisMonth?: number;
  followers?: string[];
  following?: string[];
}

interface AuthContextType {
  user: User | null;
  login: (email: string, password: string) => Promise<void>;
  signup: (
    email: string,
    password: string,
    username: string,
    displayName: string,
    phone: string,
    interests: string[]
  ) => Promise<void>;
  updateProfile: (profileData: {
    displayName: string;
    bio: string;
    location: string;
    website: string;
    avatar: string;
    notificationsEnabled?: boolean;
  }) => Promise<void>;
  refreshUser: () => Promise<void>;
  logout: () => void;
  isLoading: boolean;
  googlesignin: () => Promise<void>;
  setUser: React.Dispatch<React.SetStateAction<User | null>>;
}

// ----------------------- Helpers -----------------------
const isDev = process.env.NODE_ENV === "development";

function formatAuthError(err: unknown, fallback: string): string {
  const anyErr = err as { code?: string; message?: string; response?: { data?: { message?: string; error?: string } } };
  if (isDev) {
    if (anyErr?.code) {
      return `Firebase Error (${anyErr.code}): ${anyErr.message || fallback}`;
    }
    if (anyErr?.response?.data?.message || anyErr?.response?.data?.error) {
      return `Backend Error: ${anyErr.response.data.message || anyErr.response.data.error}`;
    }
    if (anyErr?.message) {
      return `${fallback} (${anyErr.message})`;
    }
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

  // ----------------------- Sync Firebase + backend -----------------------
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      try {
        if (firebaseUser?.email) {
          try {
            const res = await axiosInstance.get<User>("/loggedinuser", {
              params: { email: firebaseUser.email },
            });
            if (res.data) {
              setUser(res.data);
              localStorage.setItem("twitter-user", JSON.stringify(res.data));
            }
          } catch (backendErr: any) {
            if (!backendErr?.response) {
              // Backend server is not running yet (e.g. before MongoDB setup)
              if (isDev) {
                console.warn(
                  "Firebase authenticated, but backend is unreachable. Using Firebase profile temporarily:",
                  firebaseUser.email
                );
              }
              const fallbackUser = buildFallbackUserFromFirebase(firebaseUser);
              setUser(fallbackUser);
              localStorage.setItem("twitter-user", JSON.stringify(fallbackUser));
            } else {
              console.error("Auth sync error:", backendErr);
            }
          }
        } else {
          setUser(null);
          localStorage.removeItem("twitter-user");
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
      const usercred = await signInWithEmailAndPassword(auth, email, password);
      const firebaseUser = usercred.user;

      if (firebaseUser.email) {
        try {
          const res = await axiosInstance.get<User>("/loggedinuser", {
            params: { email: firebaseUser.email },
          });
          if (res.data) {
            setUser(res.data);
            localStorage.setItem("twitter-user", JSON.stringify(res.data));
          }
        } catch (backendErr: any) {
          if (!backendErr?.response) {
            const fallbackUser = buildFallbackUserFromFirebase(firebaseUser);
            setUser(fallbackUser);
            localStorage.setItem("twitter-user", JSON.stringify(fallbackUser));
          } else {
            throw backendErr;
          }
        }
      }
    } catch (err) {
      console.error("Login error:", err);
      const msg = formatAuthError(err, "Login failed");
      alert(msg);
      throw new Error(msg);
    } finally {
      setIsLoading(false);
    }
  };

  // ----------------------- Signup -----------------------
  const signup = async (
    email: string,
    password: string,
    username: string,
    displayName: string,
    phone: string,
    interests: string[]
  ) => {
    setIsLoading(true);
    try {
      const usercred = await createUserWithEmailAndPassword(auth, email, password);
      const firebaseUser = usercred.user;

      const newUser: Partial<User> = {
        username,
        displayName,
        phone,
        interests,
        avatar:
          firebaseUser.photoURL ||
          "https://images.pexels.com/photos/1139743/pexels-photo-1139743.jpeg",
        email: firebaseUser.email || email,
        joinedDate: new Date().toISOString(),
        bio: "",
        location: "",
        website: "",
        notificationsEnabled: true,
      };

      try {
        const idToken = await firebaseUser.getIdToken();
        // Use /api/auth/register if your authRoutes have /register
        const res = await axiosInstance.post<User>("/register", newUser, {
          headers: { Authorization: `Bearer ${idToken}` },
        });

        if (res.data) {
          setUser(res.data);
          localStorage.setItem("twitter-user", JSON.stringify(res.data));
        }
      } catch (backendErr: any) {
        // Do not leave a Firebase-only account when MongoDB registration fails.
        // This keeps Firebase and the application user database consistent.
        try {
          await deleteUser(firebaseUser);
        } catch (cleanupError) {
          console.error("Could not roll back incomplete Firebase signup:", cleanupError);
        }
        throw backendErr;
      }
    } catch (err) {
      console.error("Signup error:", err);
      const msg = formatAuthError(err, "Signup failed");
      alert(msg);
      throw new Error(msg);
    } finally {
      setIsLoading(false);
    }
  };

  // ----------------------- Logout -----------------------
  const logout = async () => {
    setUser(null);
    await signOut(auth);
    localStorage.removeItem("twitter-user");
  };

  // ----------------------- Update Profile -----------------------
  const updateProfile = async (profileData: {
    displayName: string;
    bio: string;
    location: string;
    website: string;
    avatar: string;
    notificationsEnabled?: boolean;
  }) => {
    if (!user) return;

    setIsLoading(true);
    try {
      const res = await axiosInstance.patch<User>(
        `/userupdate/${user.email}`,
        profileData
      );

      if (res.data) {
        setUser(res.data);
        localStorage.setItem("twitter-user", JSON.stringify(res.data));
      }
    } catch (err) {
      console.error("Profile update error:", err);
      throw err;
    } finally {
      setIsLoading(false);
    }
  };

  // ----------------------- Refresh current user from MongoDB -----------------------
  const refreshUser = async () => {
    const email = auth.currentUser?.email || user?.email;
    if (!email) return;
    try {
      const res = await axiosInstance.get<User>("/loggedinuser", {
        params: { email },
      });
      if (res.data) {
        setUser(res.data);
        localStorage.setItem("twitter-user", JSON.stringify(res.data));
      }
    } catch (err) {
      console.error("Failed to refresh user:", err);
    }
  };

  // ----------------------- Google Sign-In -----------------------
  const googlesignin = async () => {
    setIsLoading(true);
    try {
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: "select_account" });

      const result = await signInWithPopup(auth, provider);
      const firebaseUser = result.user;

      if (!firebaseUser.email) throw new Error("No email from Google");

      let userData: User | null = null;

      // Try fetch existing user from backend
      try {
        const res = await axiosInstance.get<User>("/loggedinuser", {
          params: { email: firebaseUser.email },
        });
        userData = res.data;
      } catch (fetchErr: any) {
        if (!fetchErr?.response) {
          // Backend is not running yet (e.g. before MongoDB setup)
          if (isDev) {
            console.warn(
              "Firebase Google Sign-In succeeded, but backend is unreachable. Using Firebase profile temporarily:",
              firebaseUser.email
            );
          }
          userData = buildFallbackUserFromFirebase(firebaseUser);
        } else {
          // User not found in backend -> register in MongoDB
          const newUser: Partial<User> = {
            username: firebaseUser.email.split("@")[0],
            displayName: firebaseUser.displayName || "User",
            avatar:
              firebaseUser.photoURL ||
              "https://images.pexels.com/photos/1139743/pexels-photo-1139743.jpeg",
            email: firebaseUser.email,
            joinedDate: new Date().toISOString(),
            bio: "",
            location: "",
            website: "",
            notificationsEnabled: true,
          };

          const idToken = await firebaseUser.getIdToken();
          const registerRes = await axiosInstance.post<User>("/register", newUser, {
            headers: { Authorization: `Bearer ${idToken}` },
          });
          userData = registerRes.data;
        }
      }

      if (!userData) throw new Error("User creation failed");

      setUser(userData);
      localStorage.setItem("twitter-user", JSON.stringify(userData));
    } catch (err: any) {
      console.error("Google Sign-In Error:", {
        code: err?.code,
        message: err?.message,
        projectId: auth.app.options.projectId,
        authDomain: auth.app.options.authDomain,
        err,
      });
      alert(formatAuthError(err, "Google sign-in failed. Please try again."));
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
        updateProfile,
        refreshUser,
        logout,
        isLoading,
        googlesignin,
        setUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};
