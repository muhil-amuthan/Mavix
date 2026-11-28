"use client";

import React, { useEffect, useState, useRef } from "react";
import Image from "next/image";
import { Avatar, AvatarFallback, AvatarImage } from "./ui/avatar";
import { Button } from "./ui/button";
import { Card, CardContent } from "./ui/card";
import { Textarea } from "./ui/textarea";
import { Input } from "./ui/input";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "./ui/dropdown-menu";
import {
  Heart,
  MessageCircle,
  Repeat2,
  Share,
  MoreHorizontal,
  Pencil,
  Trash2,
  Flag,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import UserBadge from "./UserBadge";
import axios from "@/lib/axios";
import { MAX_TWEET_LENGTH } from "@/lib/validation";

const KEYWORDS = ["cricket", "science"];

const containsKeyword = (text: string) =>
  KEYWORDS.some((k) => text.toLowerCase().includes(k));

interface Author {
  _id: string;
  username: string;
  displayName: string;
  avatar: string;
  isVerified?: boolean;
  verifiedBadge?: string;
  subscription?: string;
  hasGoldBadge?: boolean;
}

export interface Tweet {
  _id: string;
  author: Author;
  content: string;
  image?: string;
  audioUrl?: string;
  audioDuration?: number;
  isAudioTweet?: boolean;
  likes: number;
  retweets: number;
  comments: number;
  likedBy?: string[];
  retweetedBy?: string[];
  isEdited?: boolean;
  editedAt?: string;
  createdAt?: string;
}

interface CommentItem {
  _id: string;
  tweetId: string;
  author: Author;
  content: string;
  createdAt: string;
}

interface TweetCardProps {
  tweet: Tweet;
  onTweetUpdated?: (updated: Tweet) => void;
  onTweetDeleted?: (tweetId: string) => void;
  onUserClick?: (identifier: string) => void;
}

export default function TweetCard({
  tweet,
  onTweetUpdated,
  onTweetDeleted,
  onUserClick,
}: TweetCardProps) {
  const { user } = useAuth();
  const [tweetState, setTweetState] = useState<Tweet>(tweet);
  const notifiedRef = useRef(false);

  // Edit / Delete state
  const [isEditing, setIsEditing] = useState(false);
  const [editContent, setEditContent] = useState(tweet.content);
  const [savingEdit, setSavingEdit] = useState(false);
  const [deleting, setDeleting] = useState(false);

  // Comments state
  const [showComments, setShowComments] = useState(false);
  const [commentsList, setCommentsList] = useState<CommentItem[]>([]);
  const [loadingComments, setLoadingComments] = useState(false);
  const [commentText, setCommentText] = useState("");
  const [postingComment, setPostingComment] = useState(false);

  useEffect(() => {
    setTweetState(tweet);
    setEditContent(tweet.content);
  }, [tweet]);

  useEffect(() => {
    if (!user || !user.notificationsEnabled) return;
    if (!("Notification" in window)) return;

    const notify = async () => {
      if (Notification.permission === "default") {
        await Notification.requestPermission();
      }

      if (
        Notification.permission === "granted" &&
        containsKeyword(tweetState.content) &&
        !notifiedRef.current
      ) {
        new Notification("Important Tweet 🚨", {
          body: tweetState.content,
        });
        notifiedRef.current = true;
      }
    };

    notify();
  }, [tweetState.content, user]);

  const isOwner = Boolean(
    user?._id && tweetState.author?._id && user._id === tweetState.author._id
  );

  const likeTweet = async () => {
    if (!user) return;
    const res = await axios.post(`/like/${tweetState._id}`, {
      userId: user._id,
    });
    setTweetState(res.data);
    onTweetUpdated?.(res.data);
  };

  const retweetTweet = async () => {
    if (!user) return;
    const res = await axios.post(`/retweet/${tweetState._id}`, {
      userId: user._id,
    });
    setTweetState(res.data);
    onTweetUpdated?.(res.data);
  };

  const handleSaveEdit = async () => {
    const trimmed = editContent.trim();
    if (!trimmed || trimmed.length > MAX_TWEET_LENGTH || savingEdit) return;
    try {
      setSavingEdit(true);
      const res = await axios.patch(`/api/tweets/${tweetState._id}`, {
        content: trimmed,
      });
      setTweetState(res.data);
      setIsEditing(false);
      onTweetUpdated?.(res.data);
    } catch (err: any) {
      alert(err?.response?.data?.error || "Failed to update tweet");
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDelete = async () => {
    if (deleting) return;
    if (!window.confirm("Delete this tweet?")) return;
    try {
      setDeleting(true);
      await axios.delete(`/api/tweets/${tweetState._id}`);
      onTweetDeleted?.(tweetState._id);
    } catch (err: any) {
      alert(err?.response?.data?.error || "Failed to delete tweet");
      setDeleting(false);
    }
  };

  const handleReportPost = async () => {
    const reason = window.prompt(
      "Why are you reporting this post? (e.g. Spam, Harassment, Misinformation)",
      "Inappropriate content"
    );
    if (!reason || !reason.trim()) return;
    try {
      await axios.post(`/api/tweets/${tweetState._id}/report`, {
        reason: reason.trim(),
      });
      alert("Post reported for administrator review.");
    } catch (err: any) {
      alert(err?.response?.data?.error || "Could not submit report");
    }
  };

  const toggleComments = async () => {
    const nextState = !showComments;
    setShowComments(nextState);
    if (nextState) {
      try {
        setLoadingComments(true);
        const res = await axios.get<CommentItem[]>(
          `/api/tweets/${tweetState._id}/comments`
        );
        setCommentsList(res.data || []);
      } catch (err) {
        console.error("Failed to fetch comments:", err);
      } finally {
        setLoadingComments(false);
      }
    }
  };

  const handleAddComment = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = commentText.trim();
    if (!trimmed || !user || postingComment) return;

    try {
      setPostingComment(true);
      const res = await axios.post<{
        comment: CommentItem;
        commentsCount: number;
      }>(`/api/tweets/${tweetState._id}/comments`, {
        content: trimmed,
      });

      setCommentsList((prev) => [...prev, res.data.comment]);
      const updated = { ...tweetState, comments: res.data.commentsCount };
      setTweetState(updated);
      onTweetUpdated?.(updated);
      setCommentText("");
    } catch (err: any) {
      alert(err?.response?.data?.error || "Failed to add comment");
    } finally {
      setPostingComment(false);
    }
  };

  const isLiked = tweetState.likedBy?.includes(user?._id || "");
  const isRetweet = tweetState.retweetedBy?.includes(user?._id || "");

  return (
    <Card className="bg-background border-border border-x-0 border-t-0 rounded-none shadow-none hover:bg-muted/20 transition-colors">
      <CardContent className="p-4">
        <div className="flex space-x-3">
          <button
            type="button"
            onClick={() =>
              tweetState.author?.username &&
              onUserClick?.(tweetState.author.username)
            }
            className="self-start cursor-pointer"
          >
            <Avatar className="h-12 w-12">
              <AvatarImage src={tweetState.author?.avatar} />
              <AvatarFallback>
                {tweetState.author?.displayName?.[0] ?? "U"}
              </AvatarFallback>
            </Avatar>
          </button>

          <div className="flex-1 min-w-0">
            <div className="flex items-center justify-between mb-1.5">
              <div className="flex items-center space-x-2 min-w-0">
                <button
                  type="button"
                  onClick={() =>
                    tweetState.author?.username &&
                    onUserClick?.(tweetState.author.username)
                  }
                  className="font-bold text-foreground hover:text-[#00B8FF] hover:underline truncate transition-colors cursor-pointer"
                >
                  {tweetState.author?.displayName || "Unknown"}
                </button>
                <UserBadge user={tweetState.author} />
                <span className="text-muted-foreground truncate text-sm">
                  @{tweetState.author?.username || "user"}
                </span>
                {tweetState.isEdited && (
                  <span className="text-[#7047FF] text-xs font-medium">
                    · Edited
                  </span>
                )}
              </div>

              {user && (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-label="Post actions"
                      className="text-muted-foreground hover:text-[#00B8FF] h-8 w-8 p-0 rounded-full"
                    >
                      <MoreHorizontal className="h-4 w-4" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent className="bg-popover border-border text-popover-foreground">
                    {isOwner ? (
                      <>
                        <DropdownMenuItem
                          onClick={() => {
                            setEditContent(tweetState.content);
                            setIsEditing(true);
                          }}
                          className="cursor-pointer hover:bg-accent"
                        >
                          <Pencil className="mr-2 h-4 w-4 text-[#00B8FF]" />
                          Edit
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          onClick={handleDelete}
                          disabled={deleting}
                          className="cursor-pointer text-destructive hover:bg-accent focus:text-destructive"
                        >
                          <Trash2 className="mr-2 h-4 w-4" />
                          {deleting ? "Deleting..." : "Delete"}
                        </DropdownMenuItem>
                      </>
                    ) : (
                      <DropdownMenuItem
                        onClick={handleReportPost}
                        className="cursor-pointer hover:bg-accent"
                      >
                        <Flag className="mr-2 h-4 w-4 text-amber-500" />
                        Report post
                      </DropdownMenuItem>
                    )}
                  </DropdownMenuContent>
                </DropdownMenu>
              )}
            </div>

            {isEditing ? (
              <div className="mb-3 space-y-2">
                <Textarea
                  value={editContent}
                  onChange={(e) => setEditContent(e.target.value)}
                  maxLength={MAX_TWEET_LENGTH}
                  className="bg-card border-input text-foreground resize-none rounded-xl"
                />
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs text-muted-foreground">
                    {editContent.length}/{MAX_TWEET_LENGTH}
                  </span>
                  <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setIsEditing(false)}
                    disabled={savingEdit}
                    className="rounded-full"
                  >
                    Cancel
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    onClick={handleSaveEdit}
                    disabled={
                      savingEdit ||
                      !editContent.trim() ||
                      editContent.trim().length > MAX_TWEET_LENGTH
                    }
                    className="mavix-gradient-bg text-white rounded-full border-0"
                  >
                    {savingEdit ? "Saving..." : "Save"}
                  </Button>
                  </div>
                </div>
              </div>
            ) : (
              <p className="text-foreground mb-3 break-words leading-relaxed">
                {tweetState.content}
              </p>
            )}

            {/* Image */}
            {tweetState.image && (
              <div className="mb-3 rounded-2xl overflow-hidden border border-border">
                <Image
                  src={tweetState.image}
                  alt="Tweet image"
                  width={600}
                  height={400}
                  className="w-full object-cover"
                />
              </div>
            )}

            {/* Audio */}
            {tweetState.isAudioTweet && tweetState.audioUrl && (
              <div className="mb-3">
                <audio controls className="w-full">
                  <source src={tweetState.audioUrl} />
                </audio>
              </div>
            )}

            <div className="flex justify-between max-w-md text-muted-foreground">
              <Button
                variant="ghost"
                size="sm"
                onClick={toggleComments}
                className={`rounded-full hover:text-[#00B8FF] hover:bg-[#00B8FF]/10 ${
                  showComments ? "text-[#00B8FF]" : ""
                }`}
              >
                <MessageCircle className="mr-1 h-4 w-4" />
                {tweetState.comments}
              </Button>

              <Button
                variant="ghost"
                size="sm"
                onClick={retweetTweet}
                className={`rounded-full hover:text-emerald-500 hover:bg-emerald-500/10 ${
                  isRetweet ? "text-emerald-500" : ""
                }`}
              >
                <Repeat2 className="mr-1 h-4 w-4" />
                {tweetState.retweets}
              </Button>

              <Button
                variant="ghost"
                size="sm"
                onClick={likeTweet}
                className={`rounded-full hover:text-rose-500 hover:bg-rose-500/10 ${
                  isLiked ? "text-rose-500" : ""
                }`}
              >
                <Heart className="mr-1 h-4 w-4" />
                {tweetState.likes}
              </Button>

              <Button
                variant="ghost"
                size="sm"
                className="rounded-full hover:text-[#00B8FF] hover:bg-[#00B8FF]/10"
              >
                <Share className="h-4 w-4" />
              </Button>
            </div>

            {/* Comments Thread */}
            {showComments && (
              <div className="mt-4 pt-3 border-t border-border space-y-3">
                {user && (
                  <form onSubmit={handleAddComment} className="flex gap-2">
                    <Input
                      placeholder="Post your reply"
                      value={commentText}
                      onChange={(e) => setCommentText(e.target.value)}
                      maxLength={280}
                      className="bg-card border-input text-foreground rounded-full"
                    />
                    <Button
                      type="submit"
                      size="sm"
                      disabled={postingComment || !commentText.trim()}
                      className="mavix-gradient-bg text-white rounded-full px-4 border-0"
                    >
                      {postingComment ? "..." : "Reply"}
                    </Button>
                  </form>
                )}

                {loadingComments ? (
                  <p className="text-sm text-muted-foreground">
                    Loading comments...
                  </p>
                ) : commentsList.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    No replies yet.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {commentsList.map((comment) => (
                      <div key={comment._id} className="flex space-x-2 text-sm">
                        <Avatar className="h-7 w-7">
                          <AvatarImage src={comment.author?.avatar} />
                          <AvatarFallback>
                            {comment.author?.displayName?.[0] ?? "U"}
                          </AvatarFallback>
                        </Avatar>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center space-x-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                comment.author?.username &&
                                onUserClick?.(comment.author.username)
                              }
                              className="font-semibold text-foreground hover:text-[#00B8FF] hover:underline cursor-pointer"
                            >
                              {comment.author?.displayName || "User"}
                            </button>
                            <UserBadge user={comment.author} />
                            <span className="text-muted-foreground">
                              @{comment.author?.username || "user"}
                            </span>
                          </div>
                          <p className="text-foreground/90 break-words">
                            {comment.content}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
