import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import {
  LayoutDashboard,
  Package,
  CalendarClock,
  Route,
  Radio,
  LogOut,
  Truck,
  Sparkles,
  UserCheck,
  Wrench,
  BarChart3,
  Activity,
  Fuel,
  Cpu,
  Users,
  FileDown,
  Bell,
  Settings as SettingsIcon,
} from "lucide-react";
import apiClient from "../api/client";

const ALL_MENU_GROUPS = [
  {
    heading: "ADMINISTRATION",
    items: [
      {
        label: "User Management",
        path: "/users",
        icon: Users,
        roles: ["Administrator"],
      },
      {
        label: "Background Jobs",
        path: "/jobs",
        icon: Cpu,
        roles: ["Administrator", "Fleet Manager"],
      },
    ],
  },
  {
    heading: "COMMAND",
    items: [
      {
        label: "Control Tower",
        path: "/dashboard",
        icon: LayoutDashboard,
        roles: ["Administrator", "Fleet Manager", "Dispatcher"],
      },
      {
        label: "My Portal",
        path: "/driver-portal",
        icon: LayoutDashboard,
        roles: ["Driver"],
      },
      {
        label: "Shipments",
        path: "/shipments",
        icon: Package,
        roles: ["Fleet Manager", "Dispatcher"],
      },
      {
        label: "Driver Roster",
        path: "/drivers",
        icon: UserCheck,
        roles: ["Fleet Manager", "Dispatcher"],
      },
      {
        label: "Maintenance",
        path: "/maintenance",
        icon: Wrench,
        roles: ["Fleet Manager"],
      },
      {
        label: "Analytics",
        path: "/analytics",
        icon: BarChart3,
        roles: ["Fleet Manager"],
      },
      {
        label: "Fleet Performance",
        path: "/fleet-performance",
        icon: Activity,
        roles: ["Fleet Manager"],
      },
      {
        label: "Fuel Monitoring",
        path: "/fuel-monitoring",
        icon: Fuel,
        roles: ["Fleet Manager"],
      },
      {
        label: "Reports & Export",
        path: "/reports",
        icon: FileDown,
        roles: ["Fleet Manager"],
      },
      {
        label: "Alerts",
        path: "/alerts",
        icon: Bell,
        roles: ["Administrator", "Fleet Manager", "Dispatcher", "Driver"],
      },
      {
        label: "Settings",
        path: "/settings",
        icon: SettingsIcon,
        roles: ["Administrator", "Fleet Manager", "Dispatcher", "Driver"],
      },
    ],
  },
  {
    heading: "CORRIDOR & DISPATCH",
    items: [
      {
        label: "Route Planner",
        path: "/route-planner",
        icon: Route,
        roles: ["Fleet Manager", "Dispatcher"],
      },
      {
        label: "Trip Scheduling",
        path: "/scheduling",
        icon: CalendarClock,
        roles: ["Fleet Manager", "Dispatcher"],
      },
      {
        label: "Live GPS & ETA",
        path: "/live-tracking",
        icon: Radio,
        roles: ["Fleet Manager", "Dispatcher", "Driver"],
      },
    ],
  },
];

export default function AppShell({ title, subtitle, actions, children }) {
  const navigate = useNavigate();
  const location = useLocation();
  const userRole = localStorage.getItem("role") || "Administrator";
  const userName = localStorage.getItem("full_name") || "Fleet User";
  const isDriver = userRole === "Driver";

  const [theme, setTheme] = useState(localStorage.getItem("theme") || "light");
  const [unreadAlerts, setUnreadAlerts] = useState(0);

  useEffect(() => {
    const syncTheme = () => setTheme(localStorage.getItem("theme") || "light");
    window.addEventListener("fleetflow-theme-change", syncTheme);
    window.addEventListener("storage", syncTheme);
    return () => {
      window.removeEventListener("fleetflow-theme-change", syncTheme);
      window.removeEventListener("storage", syncTheme);
    };
  }, []);

  useEffect(() => {
    let active = true;

    const fetchUnreadCount = async () => {
      if (document.hidden) return;
      try {
        const res = await apiClient.get("/alerts/");
        const list = Array.isArray(res.data) ? res.data : res.data?.alerts || [];
        const count = list.filter((a) => !a.is_read).length;
        if (active) setUnreadAlerts(count);
      } catch {
        // Ignore silently if unauthenticated or endpoint unavailable
      }
    };

    const handleVisibility = () => {
      if (!document.hidden) fetchUnreadCount();
    };

    fetchUnreadCount();
    window.addEventListener("fleetflow-alerts-change", fetchUnreadCount);
    window.addEventListener("focus", fetchUnreadCount);
    document.addEventListener("visibilitychange", handleVisibility);
    const interval = setInterval(fetchUnreadCount, 5000);

    return () => {
      active = false;
      window.removeEventListener("fleetflow-alerts-change", fetchUnreadCount);
      window.removeEventListener("focus", fetchUnreadCount);
      document.removeEventListener("visibilitychange", handleVisibility);
      clearInterval(interval);
    };
  }, [location.pathname]);

  const isDark =
    theme === "dark" ||
    (theme === "system" &&
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-color-scheme: dark)").matches);

  // Filter menu groups & items based on the logged-in user's role
  const menuGroups = ALL_MENU_GROUPS.map((group) => ({
    ...group,
    items: group.items.filter((item) => item.roles.includes(userRole)),
  })).filter((group) => group.items.length > 0);

  const handleLogout = () => {
    localStorage.clear();
    navigate("/");
  };

  return (
    <div
      className={`min-h-screen font-sans antialiased flex transition-colors duration-200 ${
        isDark
          ? "bg-slate-950 text-slate-100"
          : "bg-gradient-to-br from-[#EEF2FF] via-[#F8FAFC] to-[#ECFEFF] text-slate-900"
      }`}
    >
      {/* Left Deep Indigo-to-Teal Sidebar */}
      <aside className="w-64 bg-gradient-to-b from-[#0F172A] via-[#1E1B4B] to-[#0F766E] text-white flex flex-col justify-between shrink-0 sticky top-0 h-screen shadow-xl relative overflow-hidden">
        <div className="absolute -top-20 -left-20 w-56 h-56 bg-indigo-500/20 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute -bottom-20 -right-20 w-56 h-56 bg-teal-400/20 rounded-full blur-3xl pointer-events-none" />

        <div className="relative z-10 overflow-y-auto">
          {/* Brand Header */}
          <div className="h-16 px-6 flex items-center gap-3 border-b border-white/10">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-amber-400 to-orange-500 text-slate-950 flex items-center justify-center shadow-md shadow-amber-500/20">
              <Truck className="w-4 h-4 stroke-[2.5]" />
            </div>
            <div>
              <span className="font-extrabold text-base tracking-tight text-white block leading-none">
                FleetFlow
              </span>
              <span className="text-[10px] font-bold uppercase tracking-widest text-teal-300 mt-1 block">
                Logistics Cloud
              </span>
            </div>
          </div>

          {/* Navigation Groups */}
          <nav className="p-4 space-y-6">
            {menuGroups.map((group) => (
              <div key={group.heading}>
                <div className="px-3 mb-2 text-[10px] font-bold uppercase tracking-[0.18em] text-indigo-300/70">
                  {group.heading}
                </div>
                <div className="space-y-1.5">
                  {group.items.map((item) => {
                    const Icon = item.icon;
                    const active = location.pathname === item.path;
                    return (
                      <button
                        key={item.path}
                        onClick={() => navigate(item.path)}
                        className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm font-semibold transition ${
                          active
                            ? "bg-gradient-to-r from-amber-400 to-orange-500 text-slate-950 shadow-md shadow-amber-500/25"
                            : "text-indigo-100/80 hover:bg-white/10 hover:text-white"
                        }`}
                      >
                        <span className="flex items-center gap-3">
                          <Icon
                            className={`w-4 h-4 ${
                              active ? "text-slate-950" : "text-teal-300"
                            }`}
                          />
                          <span>{item.label}</span>
                        </span>

                        {item.path === "/alerts" && unreadAlerts > 0 && (
                          <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-rose-500 text-white text-[11px] font-bold flex items-center justify-center shadow-sm">
                            {unreadAlerts > 99 ? "99+" : unreadAlerts}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </nav>
        </div>

        {/* Bottom Operator Card & Sign Out */}
        <div className="relative z-10 p-4 border-t border-white/10 space-y-3">
          <div className="flex items-center gap-3 px-3 py-2.5 rounded-xl bg-white/10 backdrop-blur-xs border border-white/15">
            <div className="w-8 h-8 rounded-full bg-gradient-to-br from-teal-400 to-emerald-400 text-slate-950 font-extrabold text-xs flex items-center justify-center shrink-0">
              {userName.charAt(0).toUpperCase()}
            </div>
            <div className="min-w-0">
              <div className="text-xs font-bold text-white truncate">{userName}</div>
              <div className="text-[11px] font-medium text-teal-200 truncate">
                {userRole}
              </div>
            </div>
          </div>

          <button
            onClick={handleLogout}
            className="w-full flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl border border-white/15 bg-white/5 hover:bg-rose-500/20 hover:border-rose-400/40 text-xs font-semibold text-indigo-100 hover:text-rose-200 transition"
          >
            <LogOut className="w-3.5 h-3.5" /> Sign Out
          </button>
        </div>
      </aside>

      {/* Right Workspace Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Frosted System Status Strip */}
        <header
          className={`h-14 backdrop-blur-md border-b px-8 flex items-center justify-between sticky top-0 z-30 transition-colors duration-200 ${
            isDark
              ? "bg-slate-900/85 border-slate-800"
              : "bg-white/80 border-indigo-100/80"
          }`}
        >
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <span
              className={`font-semibold ${
                isDark ? "text-slate-200" : "text-slate-700"
              }`}
            >
              FleetFlow Enterprise
            </span>
            <span className="text-indigo-300">/</span>
            <span
              className={`font-bold ${
                isDark ? "text-teal-300" : "text-indigo-600"
              }`}
            >
              {title}
            </span>
          </div>

          <div className="flex items-center gap-3">
            <span
              className={`inline-flex items-center gap-1.5 text-[11px] font-semibold border px-3 py-1 rounded-full ${
                isDark
                  ? "text-teal-300 bg-teal-950/60 border-teal-800/80"
                  : "text-teal-800 bg-teal-50 border-teal-200/80"
              }`}
            >
              <span className="w-1.5 h-1.5 rounded-full bg-teal-500 animate-pulse" />
              PostgreSQL & OSRM Active
            </span>
            <span
              className={`px-3 py-1 rounded-full border text-[11px] font-bold ${
                isDark
                  ? "bg-indigo-950/60 text-indigo-300 border-indigo-800/70"
                  : "bg-indigo-50 text-indigo-700 border-indigo-200/70"
              }`}
            >
              {userRole}
            </span>
          </div>
        </header>

        {/* Vibrant Indigo-Teal Gradient Page Banner */}
        <div className="max-w-7xl w-full mx-auto px-8 pt-6">
          <div className="relative overflow-hidden rounded-3xl bg-gradient-to-r from-[#0F172A] via-[#1E1B4B] to-[#0F766E] text-white p-6 sm:p-7 shadow-lg shadow-indigo-950/10 flex flex-wrap items-center justify-between gap-4">
            <div
              className="absolute inset-0 opacity-15 pointer-events-none"
              style={{
                backgroundImage:
                  "radial-gradient(circle at 2px 2px, rgba(255,255,255,0.45) 1px, transparent 0)",
                backgroundSize: "24px 24px",
              }}
            />
            <div className="relative z-10">
              <div className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-widest text-teal-300 mb-1">
                <Sparkles className="w-3 h-3 text-amber-300" />
                {isDriver ? "Driver Field Console" : "Live Operations Workspace"}
              </div>
              <h1 className="text-2xl font-extrabold tracking-tight text-white">
                {title}
              </h1>
              {subtitle && (
                <p className="text-xs sm:text-sm text-indigo-100/85 mt-1">
                  {subtitle}
                </p>
              )}
            </div>
            {actions && (
              <div className="relative z-10 flex items-center gap-3">{actions}</div>
            )}
          </div>
        </div>

        {/* Page Body */}
        <main className="flex-1 max-w-7xl w-full mx-auto px-8 py-6 space-y-6">
          {children}
        </main>
      </div>
    </div>
  );
}