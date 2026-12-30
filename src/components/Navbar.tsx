"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Activity,
  Compass,
  Layers,
  LogOut,
  Medal,
  PlusCircle,
  Shield,
  Target,
  Upload,
  User,
  X,
} from "lucide-react";
import type { RunnerSessionUser } from "@/lib/types";
import { useRunnerStore } from "@/components/RunnerStoreProvider";

const NAV_ITEMS = [
  { href: "/", label: "Find Races", icon: Compass },
  { href: "/pr-finder", label: "PR Matcher", icon: Target },
  { href: "/lists", label: "Lists", icon: Layers },
  { href: "/gpx-lab", label: "GPX Lab", icon: Upload },
  { href: "/passport", label: "Passport", icon: Medal },
];

export function Navbar() {
  const pathname = usePathname();
  const { refreshFromServer } = useRunnerStore();
  const [user, setUser] = useState<RunnerSessionUser | null>(null);
  const [showAuthModal, setShowAuthModal] = useState(false);

  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [handle, setHandle] = useState("");
  const [homeCity, setHomeCity] = useState("");
  const [homeState, setHomeState] = useState("");
  const [authError, setAuthError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    fetch("/api/auth/me")
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { user?: RunnerSessionUser | null } | null) => {
        if (data?.user) setUser(data.user);
      })
      .catch(() => {});
  }, []);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setAuthError(null);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email,
          name,
          handle: handle || undefined,
          homeCity: homeCity || undefined,
          homeState: homeState || undefined,
        }),
      });
      const data = (await res.json()) as { user?: RunnerSessionUser; error?: string };
      if (!res.ok || !data.user) {
        setAuthError(data.error ?? "Sign-in failed.");
        return;
      }
      setUser(data.user);
      setShowAuthModal(false);
      await refreshFromServer();
    } catch {
      setAuthError("Network error signing in.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    setUser(null);
    await refreshFromServer();
  }

  return (
    <>
      <header className="sticky top-0 z-40 border-b border-slate-200/90 bg-white/95 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-3">
          <Link href="/" className="flex items-center gap-2.5 group shrink-0">
            <div className="w-9 h-9 rounded-xl bg-orange-600 text-white flex items-center justify-center shadow-sm group-hover:bg-orange-700 transition-colors">
              <Activity className="w-5 h-5" />
            </div>
            <div className="leading-tight">
              <div className="font-extrabold tracking-tight text-slate-950 text-lg">
                Course<span className="text-orange-600">Check</span>
              </div>
              <div className="text-[11px] font-medium text-slate-500 hidden md:block">
                Race Scouting & PR Hub
              </div>
            </div>
          </Link>

          <nav className="flex items-center gap-1 overflow-x-auto">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive =
                item.href === "/"
                  ? pathname === "/" || pathname.startsWith("/races/")
                  : pathname.startsWith(item.href);

              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap ${
                    isActive
                      ? "bg-orange-50 text-orange-700 ring-1 ring-orange-200"
                      : "text-slate-600 hover:text-slate-950 hover:bg-slate-100"
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span className="hidden sm:inline">{item.label}</span>
                </Link>
              );
            })}
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <Link
              href="/submit-race"
              className="hidden lg:inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50"
            >
              <PlusCircle className="w-3.5 h-3.5 text-orange-600" /> Add Race
            </Link>
            <Link
              href="/admin"
              title="Admin Moderation Console"
              className={`inline-flex items-center gap-1 px-2.5 py-2 rounded-lg border text-xs font-bold transition-colors ${
                pathname.startsWith("/admin")
                  ? "bg-orange-50 border-orange-300 text-orange-700"
                  : "border-slate-200 text-slate-600 hover:bg-slate-50"
              }`}
            >
              <Shield className="w-3.5 h-3.5" />
              <span className="hidden xl:inline">Admin</span>
            </Link>

            {user ? (
              <div className="inline-flex items-center gap-1.5 pl-2.5 pr-1.5 py-1 rounded-full bg-slate-950 text-white text-xs font-bold">
                <Link href={`/runners/${user.handle}`} className="hover:text-orange-300">
                  @{user.handle}
                </Link>
                <button
                  type="button"
                  onClick={handleLogout}
                  title="Sign out"
                  className="p-1 rounded-full hover:bg-white/15 text-slate-300 cursor-pointer"
                  aria-label="Sign out"
                >
                  <LogOut className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setShowAuthModal(true)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-950 text-white text-xs font-bold hover:bg-orange-600 transition-colors cursor-pointer"
              >
                <User className="w-3.5 h-3.5" /> Sign In
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Signed-Session Runner Account Modal */}
      {showAuthModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl border border-slate-200 max-w-md w-full p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-lg font-black text-slate-950">Sign in to CourseCheck</h2>
                <p className="text-xs text-slate-500">
                  Create your runner handle for reviews, curated lists & Strava sync.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowAuthModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-900 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {authError && (
              <div className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-xs font-semibold text-rose-700">
                {authError}
              </div>
            )}

            <form onSubmit={handleLogin} className="space-y-3">
              <input
                required
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Email address"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm"
              />
              <input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Display Name (e.g. Jordan Rivera)"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm"
              />
              <input
                value={handle}
                onChange={(e) => setHandle(e.target.value)}
                placeholder="Handle (optional, e.g. jordanruns)"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm"
              />
              <div className="grid grid-cols-3 gap-2">
                <input
                  value={homeCity}
                  onChange={(e) => setHomeCity(e.target.value)}
                  placeholder="Home City"
                  className="col-span-2 px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm"
                />
                <input
                  maxLength={2}
                  value={homeState}
                  onChange={(e) => setHomeState(e.target.value.toUpperCase())}
                  placeholder="ST"
                  className="px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm uppercase"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 rounded-xl bg-orange-600 text-white text-sm font-bold hover:bg-orange-700 disabled:opacity-50 cursor-pointer"
              >
                {submitting ? "Signing in..." : "Continue as Runner"}
              </button>
            </form>

            <div className="pt-2 border-t border-slate-100 text-center">
              <a
                href="/api/strava/connect"
                className="inline-flex items-center justify-center gap-2 w-full py-2.5 rounded-xl bg-[#FC4C02] hover:bg-[#e34402] text-white text-xs font-extrabold"
              >
                Connect Directly with Strava
              </a>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
