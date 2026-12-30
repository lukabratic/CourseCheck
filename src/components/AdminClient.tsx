"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  BadgeCheck,
  Check,
  Database,
  Edit3,
  ExternalLink,
  MapPin,
  RefreshCw,
  Shield,
  Sparkles,
  Upload,
  X,
} from "lucide-react";

interface AdminStats {
  totalRaces: number;
  runsignupRaces: number;
  curatedRaces: number;
  verifiedGpxCount: number;
  totalReviews: number;
  totalUsers: number;
  totalLists: number;
  pendingEdits: number;
  pendingClaims: number;
}

interface AdminEditRow {
  id: string;
  raceName: string;
  raceSlug: string;
  submittedBy: string;
  field: string;
  proposedValue: string;
  rationale: string;
  status: "pending" | "approved" | "rejected";
  createdAt: string;
}

interface AdminClaimRow {
  id: string;
  raceName: string;
  raceSlug: string;
  directorName: string;
  directorEmail: string;
  organization: string;
  proofUrl: string | null;
  notes: string;
  status: "pending" | "approved" | "rejected";
  createdAt: string;
}

interface AdminCourseRow {
  id: string;
  raceName: string;
  raceSlug: string;
  distanceCategory: string;
  source: string;
  totalGainFt: number;
  measuredMiles: number;
  verified: boolean;
  uploadedBy: string | null;
  createdAt: string;
}

interface AdminOverviewResponse {
  connected: boolean;
  stats: AdminStats;
  edits: AdminEditRow[];
  claims: AdminClaimRow[];
  recentCourses: AdminCourseRow[];
}

const FIELD_LABELS: Record<string, string> = {
  parkingNotes: "Parking Logistics",
  shuttleNotes: "Shuttle Info",
  portaPottyNotes: "Porta-Potties & Staging",
  aidStationNotes: "Aid Stations & Gels",
  medalSwagNotes: "Medal & Swag",
  courseSummary: "Course Summary",
  raceDate: "Race Date",
};

export function AdminClient() {
  const [data, setData] = useState<AdminOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<"edits" | "claims" | "sync">("edits");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Live RunSignup Sync form state
  const [syncStates, setSyncStates] = useState("GA,VA,TN");
  const [syncLimit, setSyncLimit] = useState(15);
  const [syncWeather, setSyncWeather] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [syncResults, setSyncResults] = useState<
    Array<{ name: string; city: string; state: string; slug: string }>
  >([]);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/overview");
      if (res.ok) {
        const json = (await res.json()) as AdminOverviewResponse;
        setData(json);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  async function handleEditDecision(id: string, decision: "approved" | "rejected") {
    setBusyId(id);
    setToast(null);
    try {
      const res = await fetch(`/api/admin/edits/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ decision }),
      });
      if (res.ok) {
        setToast(
          decision === "approved"
            ? "Wiki edit approved and applied live to the race scouting report!"
            : "Wiki edit rejected."
        );
        await loadOverview();
      }
    } finally {
      setBusyId(null);
    }
  }

  async function handleClaimDecision(id: string, decision: "approved" | "rejected") {
    setBusyId(id);
    setToast(null);
    try {
      const res = await fetch(`/api/admin/claims/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ decision }),
      });
      if (res.ok) {
        setToast(
          decision === "approved"
            ? "Race Director verified! Verified badge is now live on the race page."
            : "Director claim rejected."
        );
        await loadOverview();
      }
    } finally {
      setBusyId(null);
    }
  }

  async function handleTriggerSync(e: React.FormEvent) {
    e.preventDefault();
    setSyncing(true);
    setToast(null);
    setSyncResults([]);
    try {
      const res = await fetch("/api/admin/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          states: syncStates,
          limit: syncLimit,
          withWeather: syncWeather,
        }),
      });
      const json = (await res.json()) as {
        upserted?: number;
        races?: Array<{ name: string; city: string; state: string; slug: string }>;
        error?: string;
      };
      if (!res.ok) {
        setToast(json.error ?? "RunSignup sync failed.");
        return;
      }
      setSyncResults(json.races ?? []);
      setToast(`Synced ${json.upserted ?? 0} real RunSignup races into PostgreSQL!`);
      await loadOverview();
    } finally {
      setSyncing(false);
    }
  }

  const stats = data?.stats;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
      {/* Header */}
      <section className="bg-slate-950 text-white rounded-3xl p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1.5">
          <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-orange-400">
            <Shield className="w-4 h-4" /> CourseCheck Operations Console
          </div>
          <h1 className="text-3xl font-black tracking-tight">
            Wiki Moderation, Race Directors & Data Sync
          </h1>
          <p className="text-sm text-slate-300 max-w-2xl">
            Approve community logistics edits (auto-applied to PostgreSQL), verify Race Director
            claims, audit crowdsourced GPX tracks, and run targeted RunSignup imports.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadOverview()}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-bold cursor-pointer shrink-0"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} /> Refresh DB Stats
        </button>
      </section>

      {toast && (
        <div className="rounded-2xl bg-emerald-50 border border-emerald-200 px-4 py-3 text-sm font-semibold text-emerald-800 flex items-center justify-between gap-2">
          <span>{toast}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="text-emerald-700 hover:text-emerald-950 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Live PostgreSQL KPI Strip */}
      {stats && (
        <section className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          {[
            { label: "Total Races", val: stats.totalRaces, sub: `${stats.runsignupRaces} RunSignup` },
            { label: "Verified GPX", val: stats.verifiedGpxCount, sub: "courses mapped" },
            { label: "Reviews", val: stats.totalReviews, sub: "structured logs" },
            { label: "Runners / Lists", val: `${stats.totalUsers} / ${stats.totalLists}`, sub: "accounts & lists" },
            {
              label: "Pending Edits",
              val: stats.pendingEdits,
              sub: "wiki queue",
              highlight: stats.pendingEdits > 0,
            },
            {
              label: "Pending Claims",
              val: stats.pendingClaims,
              sub: "director queue",
              highlight: stats.pendingClaims > 0,
            },
          ].map((card) => (
            <div
              key={card.label}
              className={`rounded-2xl border p-4 ${
                card.highlight
                  ? "bg-orange-50 border-orange-300"
                  : "bg-white border-slate-200"
              }`}
            >
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                {card.label}
              </div>
              <div className="text-2xl font-black text-slate-950 mt-1">{card.val}</div>
              <div className="text-[11px] text-slate-500">{card.sub}</div>
            </div>
          ))}
        </section>
      )}

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
        <button
          type="button"
          onClick={() => setTab("edits")}
          className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold cursor-pointer ${
            tab === "edits"
              ? "bg-slate-950 text-white"
              : "bg-white border border-slate-200 text-slate-700 hover:bg-slate-50"
          }`}
        >
          <Edit3 className="w-3.5 h-3.5" />
          Wiki Edits ({data?.edits.length ?? 0})
        </button>

        <button
          type="button"
          onClick={() => setTab("claims")}
          className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold cursor-pointer ${
            tab === "claims"
              ? "bg-slate-950 text-white"
              : "bg-white border border-slate-200 text-slate-700 hover:bg-slate-50"
          }`}
        >
          <BadgeCheck className="w-3.5 h-3.5" />
          Race Director Claims ({data?.claims.length ?? 0})
        </button>

        <button
          type="button"
          onClick={() => setTab("sync")}
          className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold cursor-pointer ${
            tab === "sync"
              ? "bg-slate-950 text-white"
              : "bg-white border border-slate-200 text-slate-700 hover:bg-slate-50"
          }`}
        >
          <Database className="w-3.5 h-3.5" />
          RunSignup Sync & GPX Audit
        </button>
      </div>

      {/* TAB 1: Wiki Edit Queue */}
      {tab === "edits" && (
        <section className="space-y-3">
          {!data?.edits.length ? (
            <div className="bg-white rounded-3xl border border-slate-200 p-10 text-center space-y-2">
              <p className="font-bold text-slate-800">No community wiki edit suggestions yet.</p>
              <p className="text-xs text-slate-500">
                Open any race scouting report and click <strong>Suggest Wiki Edit</strong> to test
                the live moderation workflow.
              </p>
            </div>
          ) : (
            data.edits.map((edit) => (
              <article
                key={edit.id}
                className="bg-white rounded-2xl border border-slate-200 p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
              >
                <div className="space-y-2 flex-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span
                      className={`px-2 py-0.5 rounded-full font-bold uppercase text-[10px] ${
                        edit.status === "approved"
                          ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                          : edit.status === "rejected"
                          ? "bg-rose-50 text-rose-700 border border-rose-200"
                          : "bg-amber-50 text-amber-800 border border-amber-200"
                      }`}
                    >
                      {edit.status}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-slate-100 font-bold text-slate-700">
                      {FIELD_LABELS[edit.field] ?? edit.field}
                    </span>
                    <Link
                      href={`/races/${edit.raceSlug}`}
                      className="font-extrabold text-slate-950 hover:text-orange-600"
                    >
                      {edit.raceName}
                    </Link>
                    <span className="text-slate-400">by {edit.submittedBy}</span>
                  </div>

                  <p className="text-sm text-slate-800 bg-slate-50 rounded-xl p-3 border border-slate-200/70">
                    {edit.proposedValue}
                  </p>
                  <p className="text-xs text-slate-500">
                    <strong>Rationale:</strong> {edit.rationale}
                  </p>
                </div>

                {edit.status === "pending" && (
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={busyId === edit.id}
                      onClick={() => void handleEditDecision(edit.id, "approved")}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                    >
                      <Check className="w-3.5 h-3.5" /> Approve & Apply Live
                    </button>
                    <button
                      type="button"
                      disabled={busyId === edit.id}
                      onClick={() => void handleEditDecision(edit.id, "rejected")}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold cursor-pointer disabled:opacity-50"
                    >
                      <X className="w-3.5 h-3.5" /> Reject
                    </button>
                  </div>
                )}
              </article>
            ))
          )}
        </section>
      )}

      {/* TAB 2: Race Director Claims */}
      {tab === "claims" && (
        <section className="space-y-3">
          {!data?.claims.length ? (
            <div className="bg-white rounded-3xl border border-slate-200 p-10 text-center space-y-2">
              <p className="font-bold text-slate-800">No Race Director claims submitted yet.</p>
              <p className="text-xs text-slate-500">
                Visit any race page and click <strong>Claim Race (Director)</strong> to submit a
                claim and verify it here.
              </p>
            </div>
          ) : (
            data.claims.map((claim) => (
              <article
                key={claim.id}
                className="bg-white rounded-2xl border border-slate-200 p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
              >
                <div className="space-y-1.5 flex-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span
                      className={`px-2 py-0.5 rounded-full font-bold uppercase text-[10px] ${
                        claim.status === "approved"
                          ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                          : claim.status === "rejected"
                          ? "bg-rose-50 text-rose-700 border border-rose-200"
                          : "bg-amber-50 text-amber-800 border border-amber-200"
                      }`}
                    >
                      {claim.status}
                    </span>
                    <Link
                      href={`/races/${claim.raceSlug}`}
                      className="font-extrabold text-slate-950 hover:text-orange-600 text-sm"
                    >
                      {claim.raceName}
                    </Link>
                  </div>

                  <div className="text-xs text-slate-700">
                    <strong>{claim.directorName}</strong> · {claim.organization} ·{" "}
                    <span className="font-mono text-slate-500">{claim.directorEmail}</span>
                  </div>

                  {claim.proofUrl && (
                    <a
                      href={claim.proofUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-semibold text-orange-600 hover:underline"
                    >
                      Proof URL <ExternalLink className="w-3 h-3" />
                    </a>
                  )}

                  {claim.notes && <p className="text-xs text-slate-600">{claim.notes}</p>}
                </div>

                {claim.status === "pending" && (
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={busyId === claim.id}
                      onClick={() => void handleClaimDecision(claim.id, "approved")}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                    >
                      <BadgeCheck className="w-3.5 h-3.5" /> Verify Director
                    </button>
                    <button
                      type="button"
                      disabled={busyId === claim.id}
                      onClick={() => void handleClaimDecision(claim.id, "rejected")}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold cursor-pointer disabled:opacity-50"
                    >
                      <X className="w-3.5 h-3.5" /> Reject
                    </button>
                  </div>
                )}
              </article>
            ))
          )}
        </section>
      )}

      {/* TAB 3: Live RunSignup Sync + GPX Audit */}
      {tab === "sync" && (
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <form
            onSubmit={handleTriggerSync}
            className="lg:col-span-5 bg-white rounded-3xl border border-slate-200 p-6 space-y-4"
          >
            <div>
              <h2 className="font-extrabold text-slate-950 flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-orange-600" /> On-Demand RunSignup Sync
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Pull clean Half & Full Marathons by state with 50-state geocoding & Open-Meteo weather.
              </p>
            </div>

            <label className="block text-xs font-bold text-slate-700 space-y-1">
              <span>States (comma-separated 2-letter codes)</span>
              <input
                required
                value={syncStates}
                onChange={(e) => setSyncStates(e.target.value.toUpperCase())}
                placeholder="GA,VA,TN"
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm uppercase font-mono"
              />
            </label>

            <div className="flex flex-wrap gap-1.5">
              {[
                { label: "Southeast", val: "NC,SC,GA,FL,VA,TN" },
                { label: "Northeast", val: "NY,PA,MA,NJ,CT,ME,VT,NH" },
                { label: "Midwest", val: "IL,MI,OH,IN,WI,MN,MO,IA" },
                { label: "Mountain/West", val: "CA,WA,OR,CO,UT,AZ,NV,MT" },
                { label: "South Central", val: "TX,LA,OK,AR,AL,MS,KY" },
              ].map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => setSyncStates(preset.val)}
                  className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-orange-50 hover:text-orange-700 text-[11px] font-bold text-slate-600 cursor-pointer"
                >
                  {preset.label}
                </button>
              ))}
            </div>

            <label className="block text-xs font-bold text-slate-700 space-y-1">
              <span>Max Races (1–30, split evenly across states)</span>
              <input
                type="number"
                min={1}
                max={30}
                value={syncLimit}
                onChange={(e) => setSyncLimit(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
              />
            </label>

            <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={syncWeather}
                onChange={(e) => setSyncWeather(e.target.checked)}
                className="accent-orange-600 w-4 h-4"
              />
              Enrich with 5-year Open-Meteo historical weather
            </label>

            <button
              type="submit"
              disabled={syncing}
              className="w-full py-2.5 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-sm font-bold disabled:opacity-50 cursor-pointer"
            >
              {syncing ? "Syncing from RunSignup..." : "Run Live Sync Now"}
            </button>

            {syncResults.length > 0 && (
              <div className="pt-3 border-t border-slate-100 space-y-1.5 max-h-60 overflow-y-auto">
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Synced Races ({syncResults.length})
                </div>
                {syncResults.map((r) => (
                  <Link
                    key={r.slug}
                    href={`/races/${r.slug}`}
                    className="flex items-center justify-between text-xs py-1 hover:text-orange-600"
                  >
                    <span className="font-semibold truncate">{r.name}</span>
                    <span className="text-slate-400 shrink-0 ml-2 inline-flex items-center gap-0.5">
                      <MapPin className="w-3 h-3" /> {r.city}, {r.state}
                    </span>
                  </Link>
                ))}
              </div>
            )}
          </form>

          <div className="lg:col-span-7 bg-white rounded-3xl border border-slate-200 overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <h2 className="font-extrabold text-slate-950 flex items-center gap-2 text-sm">
                <Upload className="w-4 h-4 text-orange-600" /> Recent Course GPX Tracks
              </h2>
              <Link href="/gpx-lab" className="text-xs font-bold text-orange-600 hover:underline">
                Open GPX Lab →
              </Link>
            </div>
            <div className="divide-y divide-slate-100 max-h-[420px] overflow-y-auto">
              {(data?.recentCourses ?? []).map((c) => (
                <div
                  key={c.id}
                  className="px-6 py-3 flex flex-wrap items-center justify-between gap-2 text-xs"
                >
                  <div>
                    <Link
                      href={`/races/${c.raceSlug}`}
                      className="font-bold text-slate-950 hover:text-orange-600"
                    >
                      {c.raceName}
                    </Link>
                    <div className="text-slate-500">
                      Source: <strong className="capitalize">{c.source.replace("_", " ")}</strong>
                      {c.uploadedBy ? ` · by ${c.uploadedBy}` : ""}
                    </div>
                  </div>
                  <div className="text-right font-mono font-bold text-slate-800">
                    {c.measuredMiles} mi · +{c.totalGainFt} ft
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
