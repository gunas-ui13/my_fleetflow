import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Truck, Loader2, AlertCircle, ArrowRight } from "lucide-react";
import apiClient from "../api/client";

export default function Register() {
  const navigate = useNavigate();
  const [form, setForm] = useState({
    full_name: "",
    email: "",
    password: "",
    role: "Fleet Manager",
    phone: "",
    license_number: "",
    license_type: "LMV",
    license_expiry: "",
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const handleChange = (e) => {
    setForm((prev) => ({ ...prev, [e.target.name]: e.target.value }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const payload = {
        full_name: form.full_name.trim(),
        email: form.email.trim().toLowerCase(),
        password: form.password,
        role: form.role,
      };
      if (form.role === "Driver") {
        payload.phone = form.phone.trim() || null;
        payload.license_number = form.license_number.trim() || null;
        payload.license_type = form.license_type || "LMV";
        payload.license_expiry = form.license_expiry || null;
      }

      await apiClient.post("/auth/register", payload);
      navigate("/", { replace: true, state: { openLogin: true } });
    } catch (err) {
      setError(
        err.response?.data?.detail ||
          "Registration failed. Please check your details."
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen relative overflow-hidden bg-gradient-to-br from-[#0F172A] via-[#1E1B4B] to-[#0F766E] flex items-center justify-center p-4 font-sans antialiased">
      {/* Ambient Background Grid & Orbs (matches Home/Login page) */}
      <div
        className="absolute inset-0 opacity-15 pointer-events-none"
        style={{
          backgroundImage:
            "radial-gradient(circle at 2px 2px, rgba(255,255,255,0.45) 1px, transparent 0)",
          backgroundSize: "30px 30px",
        }}
      />
      <div className="absolute -top-24 left-1/4 w-96 h-96 bg-indigo-500/30 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute -bottom-24 right-1/4 w-96 h-96 bg-teal-400/25 rounded-full blur-3xl pointer-events-none" />

      <div className="relative z-10 w-full max-w-md bg-white rounded-3xl shadow-2xl border border-slate-100 overflow-hidden">
        {/* Top Accent Bar (matches Sign In Modal) */}
        <div className="h-2 bg-gradient-to-r from-indigo-600 via-violet-600 to-teal-500" />

        <div className="p-7 sm:p-8">
          <div className="flex items-center gap-2.5 mb-6">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-indigo-600 via-violet-600 to-teal-500 text-white flex items-center justify-center shadow-md shadow-indigo-600/20">
              <Truck className="w-5 h-5" />
            </div>
            <div>
              <span className="font-extrabold text-lg tracking-tight text-slate-900 block leading-none">
                FleetFlow
              </span>
              <span className="text-[10px] font-bold uppercase tracking-widest text-indigo-600">
                Logistics Cloud
              </span>
            </div>
          </div>

          <div className="mb-5">
            <h1 className="text-xl font-extrabold text-slate-900">
              Create your account
            </h1>
            <p className="text-xs text-slate-500 mt-1">
              Sign up as a Fleet Manager, Dispatcher, or Driver.
            </p>
          </div>

          {error && (
            <div className="mb-4 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} autoComplete="off" className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Full Name
              </label>
              <input
                type="text"
                name="full_name"
                required
                autoComplete="off"
                value={form.full_name}
                onChange={handleChange}
                placeholder="e.g. Rajesh Kumar"
                className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-600 transition"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Email Address
              </label>
              <input
                type="email"
                name="email"
                required
                autoComplete="off"
                value={form.email}
                onChange={handleChange}
                placeholder="name@company.com"
                className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-600 transition"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Password
              </label>
              <input
                type="password"
                name="password"
                required
                minLength={6}
                autoComplete="new-password"
                value={form.password}
                onChange={handleChange}
                placeholder="Minimum 6 characters"
                className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-600 transition"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Select Role
              </label>
              <select
                name="role"
                value={form.role}
                onChange={handleChange}
                className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-600 transition"
              >
                <option value="Fleet Manager">Fleet Manager</option>
                <option value="Dispatcher">Dispatcher</option>
                <option value="Driver">Driver</option>
              </select>
            </div>

            {form.role === "Driver" && (
              <div className="p-4 rounded-2xl bg-indigo-50/60 border border-indigo-100 space-y-3">
                <p className="text-xs font-bold text-indigo-900">
                  Driver Profile Details
                </p>
                <input
                  type="text"
                  name="phone"
                  required
                  autoComplete="off"
                  value={form.phone}
                  onChange={handleChange}
                  placeholder="Phone Number"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-600"
                />
                <input
                  type="text"
                  name="license_number"
                  required
                  autoComplete="off"
                  value={form.license_number}
                  onChange={handleChange}
                  placeholder="License Number (e.g. KA01-2026-0001)"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-600"
                />
                <div className="grid grid-cols-2 gap-2">
                  <select
                    name="license_type"
                    value={form.license_type}
                    onChange={handleChange}
                    className="px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-600"
                  >
                    <option value="LMV">LMV</option>
                    <option value="HMV">HMV</option>
                    <option value="TRANS">TRANS</option>
                  </select>
                  <input
                    type="date"
                    name="license_expiry"
                    required
                    value={form.license_expiry}
                    onChange={handleChange}
                    className="px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-600"
                  />
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 disabled:opacity-60 text-white font-semibold py-3 rounded-xl text-sm shadow-md shadow-indigo-600/20 flex items-center justify-center gap-2 transition mt-2"
            >
              {loading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <>
                  Create Account <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </form>

          <p className="text-center text-xs text-slate-500 mt-5">
            Already have an account?{" "}
            <Link
              to="/"
              state={{ openLogin: true }}
              className="text-indigo-600 font-semibold hover:underline"
            >
              Sign in
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}