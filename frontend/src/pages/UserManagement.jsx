import { useEffect, useState } from "react";
import {
  UserPlus,
  Copy,
  Check,
  Power,
  Shield,
  Users,
  X,
  AlertCircle,
  Loader2,
} from "lucide-react";
import AppShell from "../components/AppShell";
import apiClient from "../api/client";

const ROLE_OPTIONS = ["Administrator", "Fleet Manager", "Dispatcher", "Driver"];

const ROLE_BADGE_STYLES = {
  Administrator: "bg-indigo-100 text-indigo-800 border-indigo-200",
  "Fleet Manager": "bg-teal-100 text-teal-800 border-teal-200",
  Dispatcher: "bg-amber-100 text-amber-800 border-amber-200",
  Driver: "bg-slate-100 text-slate-700 border-slate-200",
};

export default function UserManagement() {
  const currentRole = (localStorage.getItem("role") || "Administrator").trim();
  const isAdmin = currentRole === "Administrator";
  const isFleetManager = currentRole === "Fleet Manager";

  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // Add User modal state (Admin only)
  const [showAddModal, setShowAddModal] = useState(false);
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState("Administrator");
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState("");

  // Copy Credentials modal state
  const [credentials, setCredentials] = useState(null);
  const [copied, setCopied] = useState(false);

  const fetchUsers = async () => {
    try {
      setLoading(true);
      setError("");
      const res = await apiClient.get("/auth/users");
      setUsers(res.data || []);
    } catch (err) {
      setError(
        err.response?.data?.detail || "Failed to load users. Please try again."
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchUsers();
  }, []);

  const openAddModal = () => {
    setFormError("");
    setFullName("");
    setEmail("");
    setRole("Administrator");
    setShowAddModal(true);
  };

  const handleProvisionUser = async (e) => {
    e.preventDefault();
    setFormError("");
    setSubmitting(true);

    try {
      const res = await apiClient.post("/auth/provision-user", {
        full_name: fullName.trim(),
        email: email.trim().toLowerCase(),
        role,
      });

      const createdUser = res.data.user;
      const tempPassword = res.data.temporary_password;

      setShowAddModal(false);
      setCredentials({
        heading: "Account Provisioned",
        full_name: createdUser.full_name,
        email: createdUser.email,
        role: createdUser.role,
        temporary_password: tempPassword,
      });
      setCopied(false);
      await fetchUsers();
    } catch (err) {
      const detail = err.response?.data?.detail;
      setFormError(
        typeof detail === "string"
          ? detail
          : "Could not create user. Please check the email and role."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleActive = async (user) => {
    try {
      setError("");
      await apiClient.patch(`/auth/users/${user.id}/toggle-active`);
      await fetchUsers();
    } catch (err) {
      setError(
        err.response?.data?.detail || "Unable to update user status."
      );
    }
  };

  const handleCopyCredentials = async () => {
    if (!credentials) return;
    const loginUrl = window.location.origin;
    const message = [
      `Welcome to FleetFlow!`,
      `Name: ${credentials.full_name}`,
      `Role: ${credentials.role}`,
      `Login URL: ${loginUrl}`,
      `Email: ${credentials.email}`,
      `Temporary Password: ${credentials.temporary_password}`,
    ].join("\n");

    try {
      await navigator.clipboard.writeText(message);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setCopied(false);
    }
  };

  return (
    <AppShell
      title="User Management"
      subtitle={
        isAdmin
          ? "View platform user counts and provision new Administrator accounts."
          : "View registered Fleet Managers, Dispatchers, and Drivers."
      }
      actions={
        isAdmin && (
          <button
            onClick={openAddModal}
            className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-amber-400 to-orange-500 hover:from-amber-300 hover:to-orange-400 text-slate-950 font-bold text-xs shadow-md shadow-amber-500/25 flex items-center gap-2 transition"
          >
            <UserPlus className="w-4 h-4" /> Add User
          </button>
        )
      }
    >
      {error && (
        <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-700 text-sm flex items-center gap-2.5">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Summary Bar */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-xs">
          <div className="text-xs font-semibold text-slate-500 flex items-center gap-1.5">
            <Users className="w-3.5 h-3.5 text-indigo-600" /> Total Users
          </div>
          <div className="text-2xl font-extrabold text-slate-900 mt-1">
            {users.length}
          </div>
        </div>
        <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-xs">
          <div className="text-xs font-semibold text-slate-500">Active</div>
          <div className="text-2xl font-extrabold text-emerald-600 mt-1">
            {users.filter((u) => u.is_active).length}
          </div>
        </div>
        <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-xs">
          <div className="text-xs font-semibold text-slate-500">Fleet Managers</div>
          <div className="text-2xl font-extrabold text-teal-600 mt-1">
            {users.filter((u) => u.role === "Fleet Manager").length}
          </div>
        </div>
        <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-xs">
          <div className="text-xs font-semibold text-slate-500">
            Dispatchers & Drivers
          </div>
          <div className="text-2xl font-extrabold text-amber-600 mt-1">
            {
              users.filter(
                (u) => u.role === "Dispatcher" || u.role === "Driver"
              ).length
            }
          </div>
        </div>
      </div>

      {/* Provisioned Accounts Table — Visible ONLY to Fleet Manager */}
      {isFleetManager && (
        <div className="bg-white rounded-3xl border border-slate-200/80 shadow-xs overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Shield className="w-4 h-4 text-indigo-600" /> Provisioned Accounts
            </h2>
          </div>

          {loading ? (
            <div className="py-16 flex items-center justify-center gap-2 text-slate-500 text-sm">
              <Loader2 className="w-4 h-4 animate-spin" /> Loading accounts...
            </div>
          ) : users.length === 0 ? (
            <div className="py-16 text-center text-sm text-slate-500">
              No registered accounts found yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs font-bold uppercase tracking-wider text-slate-500 border-b border-slate-100">
                  <tr>
                    <th className="px-6 py-3.5">Name</th>
                    <th className="px-6 py-3.5">Email</th>
                    <th className="px-6 py-3.5">Role</th>
                    <th className="px-6 py-3.5">Status</th>
                    <th className="px-6 py-3.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {users.map((u) => (
                    <tr key={u.id} className="hover:bg-slate-50/70 transition">
                      <td className="px-6 py-4 font-semibold text-slate-900">
                        {u.full_name}
                      </td>
                      <td className="px-6 py-4 text-slate-600 font-mono text-xs">
                        {u.email}
                      </td>
                      <td className="px-6 py-4">
                        <span
                          className={`inline-flex px-2.5 py-1 rounded-full text-[11px] font-bold border ${
                            ROLE_BADGE_STYLES[u.role] || ROLE_BADGE_STYLES.Driver
                          }`}
                        >
                          {u.role}
                        </span>
                      </td>
                      <td className="px-6 py-4">
                        <span
                          className={`inline-flex items-center gap-1.5 text-xs font-semibold ${
                            u.is_active ? "text-emerald-700" : "text-rose-600"
                          }`}
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${
                              u.is_active ? "bg-emerald-500" : "bg-rose-500"
                            }`}
                          />
                          {u.is_active ? "Active" : "Deactivated"}
                        </span>
                      </td>
                      <td className="px-6 py-4 text-right whitespace-nowrap">
                        {u.role !== "Administrator" && (
                          <button
                            onClick={() => handleToggleActive(u)}
                            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold transition ${
                              u.is_active
                                ? "border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100"
                                : "border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                            }`}
                          >
                            <Power className="w-3.5 h-3.5" />
                            {u.is_active ? "Deactivate" : "Activate"}
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Add User Modal */}
      {showAddModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setShowAddModal(false)}
        >
          <div
            className="bg-white w-full max-w-md rounded-3xl shadow-2xl border border-slate-100 overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="h-2 bg-gradient-to-r from-indigo-600 via-violet-600 to-teal-500" />
            <div className="p-6 sm:p-7">
              <div className="flex items-center justify-between mb-5">
                <div>
                  <h3 className="text-lg font-extrabold text-slate-900">
                    Provision New Account
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    A temporary password will be generated automatically.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {formError && (
                <div className="mb-4 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{formError}</span>
                </div>
              )}

              <form onSubmit={handleProvisionUser} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Full Name
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g., Arjun Mehta"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-600"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Work Email
                  </label>
                  <input
                    type="email"
                    required
                    placeholder="arjun@company.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-600"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Role
                  </label>
                  <select
                    value={role}
                    onChange={(e) => setRole(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-600"
                  >
                    {ROLE_OPTIONS.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex items-center justify-end gap-2.5 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowAddModal(false)}
                    className="px-4 py-2.5 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 disabled:opacity-60 text-white text-xs font-bold shadow-md shadow-indigo-600/20 flex items-center gap-1.5"
                  >
                    {submitting ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" /> Creating...
                      </>
                    ) : (
                      <>
                        <UserPlus className="w-3.5 h-3.5" /> Create &amp; Generate Password
                      </>
                    )}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* Copy Credentials Modal */}
      {credentials && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setCredentials(null)}
        >
          <div
            className="bg-white w-full max-w-md rounded-3xl shadow-2xl border border-slate-100 overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="h-2 bg-gradient-to-r from-teal-500 to-emerald-500" />
            <div className="p-6 sm:p-7 space-y-5">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-lg font-extrabold text-slate-900">
                    {credentials.heading}
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Copy and share these credentials securely with {credentials.full_name}.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setCredentials(null)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-2.5 text-xs">
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500 font-medium">Role</span>
                  <span className="font-bold text-slate-900">{credentials.role}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500 font-medium">Email</span>
                  <span className="font-mono font-bold text-slate-900">
                    {credentials.email}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500 font-medium">Temp Password</span>
                  <span className="font-mono font-bold text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded-md border border-indigo-200">
                    {credentials.temporary_password}
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={handleCopyCredentials}
                  className="flex-1 py-2.5 rounded-xl bg-gradient-to-r from-teal-600 to-emerald-600 hover:from-teal-500 hover:to-emerald-500 text-white font-bold text-xs shadow-sm flex items-center justify-center gap-2 transition"
                >
                  {copied ? (
                    <>
                      <Check className="w-4 h-4" /> Copied to Clipboard
                    </>
                  ) : (
                    <>
                      <Copy className="w-4 h-4" /> Copy Credentials
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setCredentials(null)}
                  className="px-4 py-2.5 rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50 text-xs font-semibold"
                >
                  Done
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}