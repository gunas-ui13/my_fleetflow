import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import {
  Truck,
  ArrowRight,
  AlertCircle,
  ShieldCheck,
  Navigation,
  Clock,
  Eye,
  EyeOff,
  X,
  Star,
  Fuel,
  Calendar,
  Activity,
  Globe,
  Award,
  CheckCircle2,
} from "lucide-react";
import apiClient from "../api/client";

const ROLE_HOME = {
  Administrator: "/dashboard",
  "Fleet Manager": "/fleet-performance",
  Dispatcher: "/shipments",
  Driver: "/driver-portal",
};

export default function Login() {
  const navigate = useNavigate();
  const location = useLocation();

  // In-page Login Modal state (auto-opens when redirected from /register)
  const [showLoginModal, setShowLoginModal] = useState(
    Boolean(location.state?.openLogin)
  );

  // Clear router state after opening modal so a manual refresh won't reopen it
  useEffect(() => {
    if (location.state?.openLogin) {
      setEmail("");
      setPassword("");
      setShowLoginModal(true);
      window.history.replaceState({}, document.title);
    }
  }, [location.state]);

  // Form fields
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const openLoginModal = () => {
    setEmail("");
    setPassword("");
    setError("");
    setShowLoginModal(true);
  };

  const closeLoginModal = () => {
    setError("");
    setShowLoginModal(false);
  };

  const requestLoginToken = async (userEmail, userPassword) => {
    try {
      const formData = new URLSearchParams();
      formData.append("username", userEmail.trim().toLowerCase());
      formData.append("password", userPassword);
      const res = await apiClient.post("/auth/login", formData, {
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
      });
      return res.data;
    } catch (err) {
      if (err.response?.status === 422) {
        const jsonRes = await apiClient.post("/auth/login", {
          email: userEmail.trim().toLowerCase(),
          password: userPassword,
        });
        return jsonRes.data;
      }
      throw err;
    }
  };

  const completeSignIn = (data, userEmail) => {
    const token = data.access_token || data.token;
    if (!token) {
      throw new Error("No access token returned by server.");
    }
    const userRole = data.role || "Dispatcher";
    localStorage.setItem("fleetflow_token", token);
    localStorage.setItem("access_token", token);
    localStorage.setItem("token", token);
    localStorage.setItem("role", userRole);
    localStorage.setItem(
      "full_name",
      data.full_name || userEmail.split("@")[0]
    );
    navigate(ROLE_HOME[userRole] || "/dashboard");
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setLoading(true);

    const cleanEmail = email.trim().toLowerCase();

    try {
      const authData = await requestLoginToken(cleanEmail, password);
      completeSignIn(authData, cleanEmail);
    } catch (err) {
      const detail = err.response?.data?.detail;
      if (Array.isArray(detail)) {
        setError(detail[0]?.msg || "Please check all required fields.");
      } else if (typeof detail === "string") {
        setError(detail);
      } else {
        setError("Unable to reach server. Please ensure the backend service is running.");
      }
    } finally {
      setLoading(false);
    }
  };

  const features = [
    {
      title: "Traffic-Aware Corridor Routing",
      desc: "Compare highway alternatives in real time with dynamic congestion scoring, fuel consumption estimates, and shortest/fastest modes.",
      icon: Navigation,
      badgeBg: "bg-indigo-50 text-indigo-600",
      borderHover: "hover:border-indigo-200",
    },
    {
      title: "Live WebSocket GPS Telemetry",
      desc: "Stream live vehicle coordinates, speed metrics, and automated delivery state transitions directly to your Control Tower.",
      icon: Activity,
      badgeBg: "bg-teal-50 text-teal-600",
      borderHover: "hover:border-teal-200",
    },
    {
      title: "Dynamic ETA Prediction Engine",
      desc: "Continuous arrival time recalculation factoring live road speeds, remaining distance, and corridor traffic multipliers.",
      icon: Clock,
      badgeBg: "bg-amber-50 text-amber-600",
      borderHover: "hover:border-amber-200",
    },
    {
      title: "Smart Trip & Fleet Scheduling",
      desc: "Prevent vehicle double-booking with automated capacity validation, departure windows, and maintenance lockouts.",
      icon: Calendar,
      badgeBg: "bg-rose-50 text-rose-600",
      borderHover: "hover:border-rose-200",
    },
  ];

  const reviews = [
    {
      quote:
        "FleetFlow cut our inter-city corridor delays by 27% within the first month. Having live OSRM fuel scoring and WebSocket ETAs in one screen changed how our dispatchers work.",
      author: "Arjun Mehta",
      role: "VP of Supply Chain, Deccan Freight Lines",
      initials: "AM",
      accent: "from-indigo-600 to-violet-600",
    },
    {
      quote:
        "The cargo-to-vehicle capacity validation and automated trip timeline completely eliminated scheduling conflicts across our 140-truck South India fleet.",
      author: "Priya Nair",
      role: "Head of Fleet Operations, Apex ColdChain",
      initials: "PN",
      accent: "from-teal-500 to-emerald-600",
    },
    {
      quote:
        "Clean, fast, and effortless for both control tower managers and field dispatchers. Role-based access gives every team member the exact tools they need.",
      author: "Vikramaditya Rao",
      role: "Logistics Director, Horizon Express Cargo",
      initials: "VR",
      accent: "from-amber-500 to-orange-600",
    },
  ];

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-slate-900 font-sans antialiased selection:bg-indigo-600 selection:text-white">
      {/* Sticky Top Navbar */}
      <header className="sticky top-0 z-40 bg-white/85 backdrop-blur-md border-b border-slate-200/80">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between gap-4">
          {/* Brand Logo */}
          <a href="#top" className="flex items-center gap-2.5">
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
          </a>

          {/* Center Navigation Links */}
          <nav className="hidden md:flex items-center gap-8 text-sm font-medium text-slate-600">
            <a href="#features" className="hover:text-indigo-600 transition">
              Platform
            </a>
            <a href="#reviews" className="hover:text-indigo-600 transition">
              Customer Reviews
            </a>
            <a href="#about" className="hover:text-indigo-600 transition">
              About Company
            </a>
          </nav>

          {/* Top-Right Sign Up & Sign In Buttons */}
          <div className="flex items-center gap-2.5">
            <Link
              to="/register"
              className="px-4 py-2 text-sm font-semibold text-indigo-600 hover:bg-indigo-50 rounded-xl border border-indigo-200 transition"
            >
              Sign Up
            </Link>
            <button
              type="button"
              onClick={openLoginModal}
              className="px-5 py-2 text-sm font-semibold text-white bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 rounded-xl shadow-sm shadow-indigo-600/25 flex items-center gap-1.5 transition"
            >
              Sign In <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      {/* HERO SECTION */}
      <section
        id="top"
        className="relative overflow-hidden bg-gradient-to-br from-[#0F172A] via-[#1E1B4B] to-[#0F766E] text-white"
      >
        {/* Colorful Ambient Orbs & Grid */}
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

        <div className="relative z-10 max-w-7xl mx-auto px-6 py-20 lg:py-24 grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
          {/* Left Hero Copy (7 cols) */}
          <div className="lg:col-span-7 space-y-6">
            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white/10 backdrop-blur-xs border border-white/15 text-teal-200 text-xs font-semibold">
              <span className="w-2 h-2 rounded-full bg-teal-400 animate-pulse" />
              Next-Generation Fleet Intelligence & Corridor Dispatch
            </div>

            <h1 className="text-4xl sm:text-5xl lg:text-6xl font-extrabold tracking-tight leading-[1.08]">
              Move freight faster with{" "}
              <span className="bg-gradient-to-r from-amber-300 via-teal-300 to-sky-300 bg-clip-text text-transparent">
                real-time corridor intelligence.
              </span>
            </h1>

            <p className="text-base sm:text-lg text-slate-300 leading-relaxed max-w-2xl">
              FleetFlow unifies live WebSocket GPS tracking, multi-corridor OSRM route optimization, automated trip scheduling, and predictive ETAs into one seamless logistics platform.
            </p>

            <div className="flex flex-wrap items-center gap-3.5 pt-2">
              <button
                type="button"
                onClick={openLoginModal}
                className="px-6 py-3.5 rounded-xl bg-gradient-to-r from-amber-400 to-orange-500 hover:from-amber-300 hover:to-orange-400 text-slate-950 font-bold text-sm shadow-lg shadow-amber-500/25 flex items-center gap-2 transition"
              >
                Sign In to Control Tower <ArrowRight className="w-4 h-4" />
              </button>
              <Link
                to="/register"
                className="px-6 py-3.5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/25 text-white font-semibold text-sm backdrop-blur-xs transition"
              >
                Create an Account
              </Link>
            </div>

            {/* Trust Stats */}
            <div className="grid grid-cols-3 gap-6 pt-6 border-t border-white/15 max-w-lg">
              <div>
                <div className="text-2xl sm:text-3xl font-extrabold text-white">99.9%</div>
                <div className="text-xs text-slate-300 mt-0.5">Live GPS Uptime</div>
              </div>
              <div>
                <div className="text-2xl sm:text-3xl font-extrabold text-teal-300">-18%</div>
                <div className="text-xs text-slate-300 mt-0.5">Fuel Cost Reduction</div>
              </div>
              <div>
                <div className="text-2xl sm:text-3xl font-extrabold text-amber-300">2.5s</div>
                <div className="text-xs text-slate-300 mt-0.5">WebSocket ETA Sync</div>
              </div>
            </div>
          </div>

          {/* Right Live Telemetry Showcase Card (5 cols) */}
          <div className="lg:col-span-5">
            <div className="bg-white/10 backdrop-blur-md border border-white/20 rounded-3xl p-6 shadow-2xl space-y-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-teal-300">
                  Live Corridor Telemetry
                </span>
                <span className="px-2.5 py-1 rounded-full bg-emerald-400/20 text-emerald-300 text-[11px] font-semibold">
                  ● Active Stream
                </span>
              </div>

              <div className="bg-slate-950/70 rounded-2xl p-4 border border-white/10 space-y-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-mono font-bold text-white">SHP-849210 • NH-44</span>
                  <span className="text-amber-300 font-semibold">68 km/h</span>
                </div>
                <div className="text-sm font-semibold text-slate-100">
                  Bengaluru Logistics Hub → Hyderabad Central
                </div>
                <div className="w-full bg-slate-800 h-2 rounded-full overflow-hidden">
                  <div className="bg-gradient-to-r from-indigo-500 via-teal-400 to-emerald-400 h-full w-4/5 rounded-full" />
                </div>
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span>80% Completed</span>
                  <span className="text-teal-300 font-semibold">ETA: 1 hr 18 mins</span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="bg-slate-950/60 rounded-2xl p-3.5 border border-white/10">
                  <Fuel className="w-4 h-4 text-amber-400 mb-1" />
                  <div className="text-xs text-slate-400">Optimal Fuel Est.</div>
                  <div className="text-sm font-bold text-white mt-0.5">142.4 L Diesel</div>
                </div>
                <div className="bg-slate-950/60 rounded-2xl p-3.5 border border-white/10">
                  <ShieldCheck className="w-4 h-4 text-teal-400 mb-1" />
                  <div className="text-xs text-slate-400">Fleet Health</div>
                  <div className="text-sm font-bold text-white mt-0.5">96.4% Ready</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* FEATURES SECTION */}
      <section id="features" className="max-w-7xl mx-auto px-6 py-20">
        <div className="text-center max-w-2xl mx-auto mb-14">
          <span className="text-xs font-bold uppercase tracking-widest text-indigo-600">
            Platform Capabilities
          </span>
          <h2 className="text-3xl sm:text-4xl font-extrabold text-slate-900 tracking-tight mt-2">
            Everything required to run a high-velocity fleet
          </h2>
          <p className="text-sm sm:text-base text-slate-500 mt-3">
            From order creation and vehicle capacity checks to live highway tracking, every workflow is connected.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
          {features.map((f, idx) => {
            const Icon = f.icon;
            return (
              <div
                key={idx}
                className={`bg-white rounded-2xl p-6 border border-slate-200/80 shadow-xs transition hover:shadow-md ${f.borderHover}`}
              >
                <div
                  className={`w-11 h-11 rounded-xl ${f.badgeBg} flex items-center justify-center mb-4`}
                >
                  <Icon className="w-5 h-5" />
                </div>
                <h3 className="text-base font-bold text-slate-900 mb-2">{f.title}</h3>
                <p className="text-xs text-slate-500 leading-relaxed">{f.desc}</p>
              </div>
            );
          })}
        </div>
      </section>

      {/* CUSTOMER REVIEWS SECTION */}
      <section id="reviews" className="bg-gradient-to-b from-indigo-50/60 via-white to-slate-50 py-20 border-y border-slate-200/70">
        <div className="max-w-7xl mx-auto px-6">
          <div className="flex flex-wrap items-end justify-between gap-4 mb-12">
            <div>
              <span className="text-xs font-bold uppercase tracking-widest text-teal-600">
                Trusted by Logistics Leaders
              </span>
              <h2 className="text-3xl font-extrabold text-slate-900 tracking-tight mt-1.5">
                What transport operators say about FleetFlow
              </h2>
            </div>
            <div className="flex items-center gap-2 bg-white px-4 py-2 rounded-full border border-slate-200 shadow-2xs text-xs font-semibold text-slate-700">
              <div className="flex text-amber-400">
                {[...Array(5)].map((_, i) => (
                  <Star key={i} className="w-3.5 h-3.5 fill-amber-400" />
                ))}
              </div>
              <span>4.9/5 Average Operator Rating</span>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {reviews.map((rev, i) => (
              <div
                key={i}
                className="bg-white rounded-2xl p-6 border border-slate-200/80 shadow-xs flex flex-col justify-between space-y-6"
              >
                <div className="space-y-3">
                  <div className="flex text-amber-400 gap-0.5">
                    {[...Array(5)].map((_, idx) => (
                      <Star key={idx} className="w-4 h-4 fill-amber-400" />
                    ))}
                  </div>
                  <p className="text-sm text-slate-600 leading-relaxed">&ldquo;{rev.quote}&rdquo;</p>
                </div>

                <div className="flex items-center gap-3 pt-4 border-t border-slate-100">
                  <div
                    className={`w-10 h-10 rounded-full bg-gradient-to-br ${rev.accent} text-white font-bold text-xs flex items-center justify-center shrink-0`}
                  >
                    {rev.initials}
                  </div>
                  <div>
                    <div className="text-sm font-bold text-slate-900">{rev.author}</div>
                    <div className="text-xs text-slate-500">{rev.role}</div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ABOUT COMPANY SECTION */}
      <section id="about" className="max-w-7xl mx-auto px-6 py-20">
        <div className="bg-white rounded-3xl border border-slate-200/80 p-8 sm:p-12 shadow-xs grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
          <div className="lg:col-span-7 space-y-4">
            <span className="text-xs font-bold uppercase tracking-widest text-indigo-600">
              About FleetFlow Technologies
            </span>
            <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
              Built to eliminate blind spots in commercial road logistics.
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              Founded in Bengaluru, FleetFlow Technologies builds cloud-native dispatch and telemetry software for regional carriers, cold-chain distributors, and enterprise supply chains. Our mission is to replace fragmented spreadsheets and delayed phone check-ins with real-time geospatial intelligence.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-700">
                <CheckCircle2 className="w-4 h-4 text-teal-600 shrink-0" />
                Real-Time OSRM & Leaflet Geospatial Engine
              </div>
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-700">
                <CheckCircle2 className="w-4 h-4 text-teal-600 shrink-0" />
                Enterprise JWT & Role-Based Security
              </div>
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-700">
                <CheckCircle2 className="w-4 h-4 text-teal-600 shrink-0" />
                Automated Fleet Maintenance Compliance
              </div>
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-700">
                <CheckCircle2 className="w-4 h-4 text-teal-600 shrink-0" />
                High-Throughput FastAPI + PostgreSQL Core
              </div>
            </div>
          </div>

          <div className="lg:col-span-5 bg-gradient-to-br from-indigo-600 via-violet-600 to-teal-600 rounded-2xl p-7 text-white space-y-5">
            <div className="flex items-center gap-3">
              <Globe className="w-6 h-6 text-amber-300" />
              <div>
                <div className="text-sm font-bold">Pan-India Corridor Coverage</div>
                <div className="text-xs text-indigo-100">
                  Major metro hubs & national highway networks
                </div>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <Award className="w-6 h-6 text-teal-200" />
              <div>
                <div className="text-sm font-bold">Enterprise Reliability</div>
                <div className="text-xs text-indigo-100">
                  Persistent PostgreSQL state & sub-second WebSockets
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={openLoginModal}
              className="w-full py-3 rounded-xl bg-white text-indigo-700 hover:bg-indigo-50 font-bold text-xs shadow-sm transition"
            >
              Access Control Tower →
            </button>
          </div>
        </div>
      </section>

      {/* CLEAN FOOTER */}
      <footer className="bg-slate-950 text-slate-400 py-10 border-t border-slate-800">
        <div className="max-w-7xl mx-auto px-6 flex flex-wrap items-center justify-between gap-4 text-xs">
          <div className="flex items-center gap-2.5 text-white font-bold">
            <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-indigo-500 to-teal-500 flex items-center justify-center">
              <Truck className="w-4 h-4 text-white" />
            </div>
            <span>FleetFlow Logistics Cloud</span>
          </div>
          <div>© 2026 FleetFlow Technologies Pvt. Ltd. All rights reserved.</div>
        </div>
      </footer>

      {/* IN-PAGE SIGN IN MODAL */}
      {showLoginModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4 animate-fadeIn"
          onClick={closeLoginModal}
        >
          <div
            className="bg-white w-full max-w-md rounded-3xl shadow-2xl border border-slate-100 overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Colorful Top Accent Bar */}
            <div className="h-2 bg-gradient-to-r from-indigo-600 via-violet-600 to-teal-500" />

            <div className="p-7 sm:p-8">
              <div className="flex items-center justify-between mb-6">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-indigo-600 to-teal-500 text-white flex items-center justify-center">
                    <Truck className="w-4 h-4" />
                  </div>
                  <span className="font-bold text-base text-slate-900">FleetFlow</span>
                </div>
                <button
                  type="button"
                  onClick={closeLoginModal}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="mb-5">
                <h3 className="text-xl font-extrabold text-slate-900">
                  Sign in to your workspace
                </h3>
                <p className="text-xs text-slate-500 mt-1">
                  Sign in with your FleetFlow email and password to continue.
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
                    Email Address
                  </label>
                  <input
                    type="email"
                    name="login_email"
                    required
                    autoComplete="off"
                    placeholder="name@company.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-600 transition"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Password
                  </label>
                  <div className="relative">
                    <input
                      type={showPassword ? "text" : "password"}
                      name="login_password"
                      required
                      minLength={6}
                      autoComplete="new-password"
                      placeholder="••••••••"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="w-full px-3.5 pr-10 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-600 transition"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 disabled:opacity-60 text-white font-semibold py-3 rounded-xl text-sm shadow-md shadow-indigo-600/20 flex items-center justify-center gap-2 transition mt-2"
                >
                  {loading ? "Authenticating..." : "Sign In to Control Tower"}
                  <ArrowRight className="w-4 h-4" />
                </button>
              </form>

              <p className="text-xs text-center text-slate-500 mt-5">
                Don&apos;t have an account?{" "}
                <Link
                  to="/register"
                  onClick={closeLoginModal}
                  className="text-indigo-600 font-semibold hover:underline"
                >
                  Create an account
                </Link>
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}