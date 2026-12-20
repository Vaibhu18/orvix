import React, { useState, useRef } from "react";
import { useAuthStore } from "@/store/useAuthStore";
import { useUIStore } from "@/store/useUIStore";
import { UserAvatar } from "@/components/common/UserAvatar";
import { api } from "@/services/api";
import { toast } from "@/store/useToastStore";
import { IoArrowBack, IoCameraOutline, IoCheckmark, IoPencilOutline, IoTrashOutline } from "react-icons/io5";

export function ProfilePanel() {
  const user = useAuthStore((s) => s.user);
  const setUser = useAuthStore((s) => s.setUser);
  const setActiveTab = useUIStore((s) => s.setActiveTab);

  const [editingName, setEditingName] = useState(false);
  const [name, setName] = useState(user?.name || "");
  const [editingAbout, setEditingAbout] = useState(false);
  const [about, setAbout] = useState(user?.about || "");
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef(null);

  const handleSaveName = async () => {
    if (!name.trim()) return;
    try {
      const { data } = await api.patch("/users/profile", { name: name.trim() });
      setUser(data.user);
      setEditingName(false);
      toast.success("Display name updated");
    } catch (err) {
      toast.error(err.userMessage || "Failed to update name");
    }
  };

  const handleSaveAbout = async () => {
    try {
      const { data } = await api.patch("/users/profile", { about: about.trim() });
      setUser(data.user);
      setEditingAbout(false);
      toast.success("About updated");
    } catch (err) {
      toast.error(err.userMessage || "Failed to update about");
    }
  };

  const handleAvatarChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("avatar", file);
      const { data } = await api.post("/users/avatar", fd);
      setUser(data.user);
      toast.success("Profile picture updated");
    } catch (err) {
      toast.error(err.userMessage || "Failed to upload photo");
    } finally {
      setUploading(false);
    }
  };

  const handleRemoveAvatar = async () => {
    try {
      const { data } = await api.delete("/users/avatar");
      setUser(data.user);
      toast.success("Profile picture removed");
    } catch {
      toast.error("Failed to remove photo");
    }
  };

  return (
    <div className="flex h-full w-full flex-col bg-wa-panel">
      <header className="flex h-[60px] shrink-0 items-center gap-4 border-b border-wa-border bg-wa-header px-4 pt-safe">
        <button
          type="button"
          onClick={() => setActiveTab("chats")}
          className="rounded-full p-1.5 text-wa-icon hover:bg-wa-hover cursor-pointer"
        >
          <IoArrowBack className="size-5" />
        </button>
        <h1 className="text-[19px] font-medium text-wa-text">Profile</h1>
      </header>

      <div className="flex-1 overflow-y-auto wa-scrollbar pb-24">
        <div className="flex flex-col items-center py-8">
          <div className="group relative">
            <UserAvatar src={user?.avatar} name={user?.name} size="2xl" />
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              disabled={uploading}
              className="absolute inset-0 flex flex-col items-center justify-center rounded-full bg-black/50 text-white opacity-0 transition group-hover:opacity-100 cursor-pointer"
            >
              <IoCameraOutline className="size-7" />
              <span className="mt-1 text-[11px] uppercase tracking-wide">
                {uploading ? "Uploading..." : "Change photo"}
              </span>
            </button>
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={handleAvatarChange}
            />
          </div>
          {user?.avatar && (
            <button
              type="button"
              onClick={handleRemoveAvatar}
              className="mt-3 flex items-center gap-1 text-xs text-wa-text-secondary hover:text-wa-danger cursor-pointer"
            >
              <IoTrashOutline className="size-3.5" /> Remove photo
            </button>
          )}
        </div>

        {/* Name */}
        <div className="border-y border-wa-border px-6 py-4">
          <p className="text-xs font-medium text-wa-teal">Your name</p>
          {editingName ? (
            <div className="mt-2 flex items-center gap-2 border-b-2 border-wa-teal pb-1">
              <input
                autoFocus
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={60}
                className="flex-1 bg-transparent text-[15px] text-wa-text focus:outline-none"
              />
              <button type="button" onClick={handleSaveName} className="text-wa-teal cursor-pointer">
                <IoCheckmark className="size-5" />
              </button>
            </div>
          ) : (
            <div className="mt-2 flex items-center justify-between gap-2">
              <span className="text-[16px] text-wa-text">{user?.name}</span>
              <button
                type="button"
                onClick={() => {
                  setName(user?.name || "");
                  setEditingName(true);
                }}
                className="text-wa-icon hover:text-wa-text cursor-pointer"
              >
                <IoPencilOutline className="size-5" />
              </button>
            </div>
          )}
          <p className="mt-3 text-xs text-wa-text-secondary">
            This name will be visible to your contacts and in group chats.
          </p>
        </div>

        {/* About */}
        <div className="border-b border-wa-border px-6 py-4">
          <p className="text-xs font-medium text-wa-teal">About</p>
          {editingAbout ? (
            <div className="mt-2 flex items-center gap-2 border-b-2 border-wa-teal pb-1">
              <input
                autoFocus
                value={about}
                onChange={(e) => setAbout(e.target.value)}
                maxLength={139}
                className="flex-1 bg-transparent text-[15px] text-wa-text focus:outline-none"
              />
              <button type="button" onClick={handleSaveAbout} className="text-wa-teal cursor-pointer">
                <IoCheckmark className="size-5" />
              </button>
            </div>
          ) : (
            <div className="mt-2 flex items-center justify-between gap-2">
              <span className="text-[15px] text-wa-text">
                {user?.about || "Hey there! I am using Orvix."}
              </span>
              <button
                type="button"
                onClick={() => {
                  setAbout(user?.about || "");
                  setEditingAbout(true);
                }}
                className="text-wa-icon hover:text-wa-text cursor-pointer"
              >
                <IoPencilOutline className="size-5" />
              </button>
            </div>
          )}
        </div>

        {/* Email */}
        <div className="px-6 py-4">
          <p className="text-xs font-medium text-wa-teal">Google account</p>
          <p className="mt-1.5 text-[14px] text-wa-text-secondary">{user?.email}</p>
        </div>
      </div>
    </div>
  );
}
