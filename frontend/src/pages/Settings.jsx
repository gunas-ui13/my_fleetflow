import { useEffect, useState } from "react";
import {
  User,
  Lock,
  CheckCircle2,
  AlertCircle,
  Loader2,
  ShieldCheck,
  SlidersHorizontal,
  Save,
} from "lucide-react";
import AppShell from "../components/AppShell";
import apiClient from "../api/client";

export default function Settings() {
  const [profile, setProfile] = useState({
    full_name: localStorage.getItem("full_name") || "Fleet User",
    email: "",
    role: localStorage.getItem("role") || "Dispatcher",
    phone: "",
    notify_email: true,
    notify_push: true,
    theme: localStorage.getItem("theme") || "light",
  });

  const [savingProfile, setSavingProfile] = useState(false);
  const [profileMsg, setProfileMsg] = useState({ type: "", text: "" });

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [savingPwd, setSavingPwd] = useState(false);
  const [pwdMsg, setPwdMsg] = useState({ type: "", text: "" });

  const isDark =
    profile.theme === "dark" ||
    (profile.theme === "system" &&
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-color-scheme: dark)").matches);

  useEffect(() => {
    apiClient
      .get("/auth/me")
      .then((res) => {
        if (res.data) {
          const loadedTheme = res.data.theme || "light";
          setProfile({
            full_name: res.data.full_name || "",
            email: res.data.email || "",
            role: res.data.role || localStorage.getItem("role") || "Dispatcher",
            phone: res.data.phone || "",
            notify_email: res.data.notify_email ?? true,
            notify_push: res.data.notify_push ?? true,
            theme: loadedTheme,
          });
          localStorage.setItem("theme", loadedTheme);
          window.dispatchEvent(new Event("fleetflow-theme-change"));
        }
      })
      .catch(() => {});
  }, []);

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    setProfileMsg({ type: "", text: "" });
    setSavingProfile(true);
    try {
      const res = await apiClient.patch("/auth/me", {
        full_name: profile.full_name,
        phone: profile.phone,
        notify_email: profile.notify_email,
        notify_push: profile.notify_push,
        theme: profile.theme,
      });
      if (res.data?.full_name) {
        localStorage.setItem("full_name", res.data.full_name);
      }
      if (res.data?.theme) {
        localStorage.setItem("theme", res.data.theme);
        window.dispatchEvent(new Event("fleetflow-theme-change"));
      }
      setProfileMsg({ type: "success", text: "Profile and preferences saved." });
    } catch (err) {
      setProfileMsg({
        type: "error",
        text: err.response?.data?.detail || "Failed to save profile changes.",
      });
    } finally {
      setSavingProfile(false);
    }
  };

  const handlePasswordChange = async (e) => {
    e.preventDefault();
    setPwdMsg({ type: "", text: "" });

    if (newPassword !== confirmPassword) {
      setPwdMsg({ type: "error", text: "New passwords do not match." });
      return;
    }

    setSavingPwd(true);
    try {
      await apiClient.post("/auth/change-password", {
        current_password: currentPassword,
        new_password: newPassword,
      });
      setPwdMsg({ type: "success", text: "Your password has been updated." });
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
    } catch (err) {
      setPwdMsg({
        type: "error",
        text: err.response?.data?.detail || "Failed to update password.",
      });
    } finally {
      setSavingPwd(false);
    }
  };

  const cardClass = isDark
    ? "bg-slate-900 border-slate-800 text-slate-100"
    : "bg-white border-slate-200/80 text-slate-900";

  const labelClass = isDark ? "text-slate-300" : "text-slate-700";

  const inputClass = isDark
    ? "bg-slate-800 border-slate-700 text-slate-100 placeholder-slate-400"
    : "bg-white border-slate-200 text-slate-900";

  const dividerClass = isDark ? "border-slate-800" : "border-slate-100";

  return (
    <AppShell
      title="Profile & Settings"
      subtitle="Manage your profile details, notification preferences, and account password."
    >
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Editable Profile & Account Preferences */}
        <form
          onSubmit={handleSaveProfile}
          className={`rounded-3xl p-6 border shadow-xs space-y-5 transition-colors duration-200 ${cardClass}`}
        >
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-indigo-500 to-teal-500 text-white font-extrabold text-lg flex items-center justify-center">
                {(profile.full_name || "U").charAt(0).toUpperCase()}
              </div>
              <div>
                <h2 className="text-base font-bold">
                  {profile.full_name || "Fleet User"}
                </h2>
                <p className={`text-xs ${isDark ? "text-slate-400" : "text-slate-500"}`}>
                  {profile.email || "Loading..."}
                </p>
              </div>
            </div>
            <span
              className={`px-2.5 py-1 rounded-full border text-xs font-bold inline-flex items-center gap-1 ${
                isDark
                  ? "bg-indigo-950/60 text-indigo-300 border-indigo-800/70"
                  : "bg-indigo-50 text-indigo-700 border-indigo-200"
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              {profile.role}
            </span>
          </div>

          {profileMsg.text && (
            <div
              className={`p-3 rounded-xl text-xs flex items-center gap-2 border ${
                profileMsg.type === "success"
                  ? "bg-emerald-50 border-emerald-200 text-emerald-700"
                  : "bg-rose-50 border-rose-200 text-rose-700"
              }`}
            >
              {profileMsg.type === "success" ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0" />
              )}
              <span>{profileMsg.text}</span>
            </div>
          )}

          <div className={`space-y-4 pt-2 border-t ${dividerClass}`}>
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
              <User className="w-3.5 h-3.5" /> Profile Details
            </h3>

            <div>
              <label className={`block text-xs font-semibold mb-1 ${labelClass}`}>
                Full Name
              </label>
              <input
                type="text"
                required
                value={profile.full_name}
                onChange={(e) => setProfile({ ...profile, full_name: e.target.value })}
                className={`w-full px-3.5 py-2.5 rounded-xl border text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 ${inputClass}`}
              />
            </div>

            <div>
              <label className={`block text-xs font-semibold mb-1 ${labelClass}`}>
                Phone Number
              </label>
              <input
                type="tel"
                placeholder="+91 98765 43210"
                value={profile.phone}
                onChange={(e) => setProfile({ ...profile, phone: e.target.value })}
                className={`w-full px-3.5 py-2.5 rounded-xl border text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 ${inputClass}`}
              />
            </div>
          </div>

          <div className={`space-y-3 pt-2 border-t ${dividerClass}`}>
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
              <SlidersHorizontal className="w-3.5 h-3.5" /> Account Preferences
            </h3>

            <label
              className={`flex items-center justify-between py-1.5 text-sm cursor-pointer ${labelClass}`}
            >
              <span>Email Alerts & Dispatch Summaries</span>
              <input
                type="checkbox"
                checked={profile.notify_email}
                onChange={(e) =>
                  setProfile({ ...profile, notify_email: e.target.checked })
                }
                className="w-4 h-4 accent-indigo-600 rounded"
              />
            </label>

            <label
              className={`flex items-center justify-between py-1.5 text-sm cursor-pointer ${labelClass}`}
            >
              <span>In-App Push Notifications</span>
              <input
                type="checkbox"
                checked={profile.notify_push}
                onChange={(e) =>
                  setProfile({ ...profile, notify_push: e.target.checked })
                }
                className="w-4 h-4 accent-indigo-600 rounded"
              />
            </label>

            <div>
              <label className={`block text-xs font-semibold mb-1 ${labelClass}`}>
                Workspace Theme Preference
              </label>
              <select
                value={profile.theme}
                onChange={(e) => setProfile({ ...profile, theme: e.target.value })}
                className={`w-full px-3.5 py-2.5 rounded-xl border text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 ${inputClass}`}
              >
                <option value="light">Light (Default)</option>
                <option value="dark">Dark</option>
                <option value="system">System Default</option>
              </select>
            </div>
          </div>

          <button
            type="submit"
            disabled={savingProfile}
            className="w-full py-2.5 px-4 rounded-xl bg-teal-600 hover:bg-teal-700 text-white font-semibold text-sm flex items-center justify-center gap-2 transition disabled:opacity-60"
          >
            {savingProfile ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Save className="w-4 h-4" />
            )}
            Save Profile & Preferences
          </button>
        </form>

        {/* Change Password Form */}
        <div
          className={`rounded-3xl p-6 border shadow-xs h-fit transition-colors duration-200 ${cardClass}`}
        >
          <h2 className="text-base font-bold flex items-center gap-2 mb-4">
            <Lock className="w-4 h-4 text-indigo-500" />
            Change Password
          </h2>

          {pwdMsg.text && (
            <div
              className={`mb-4 p-3 rounded-xl text-xs flex items-center gap-2 border ${
                pwdMsg.type === "success"
                  ? "bg-emerald-50 border-emerald-200 text-emerald-700"
                  : "bg-rose-50 border-rose-200 text-rose-700"
              }`}
            >
              {pwdMsg.type === "success" ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0" />
              )}
              <span>{pwdMsg.text}</span>
            </div>
          )}

          <form onSubmit={handlePasswordChange} className="space-y-4">
            <div>
              <label className={`block text-xs font-semibold mb-1 ${labelClass}`}>
                Current Password
              </label>
              <input
                type="password"
                required
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className={`w-full px-3.5 py-2.5 rounded-xl border text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 ${inputClass}`}
              />
            </div>

            <div>
              <label className={`block text-xs font-semibold mb-1 ${labelClass}`}>
                New Password
              </label>
              <input
                type="password"
                required
                minLength={6}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className={`w-full px-3.5 py-2.5 rounded-xl border text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 ${inputClass}`}
              />
            </div>

            <div>
              <label className={`block text-xs font-semibold mb-1 ${labelClass}`}>
                Confirm New Password
              </label>
              <input
                type="password"
                required
                minLength={6}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className={`w-full px-3.5 py-2.5 rounded-xl border text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 ${inputClass}`}
              />
            </div>

            <button
              type="submit"
              disabled={savingPwd}
              className="w-full py-2.5 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-sm flex items-center justify-center gap-2 transition disabled:opacity-60"
            >
              {savingPwd && <Loader2 className="w-4 h-4 animate-spin" />}
              Update Password
            </button>
          </form>
        </div>
      </div>
    </AppShell>
  );
}