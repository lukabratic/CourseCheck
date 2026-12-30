"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Layers, ListOrdered, Plus, Search, Sparkles } from "lucide-react";
import type { RaceScoutingReport } from "@/lib/types";
import { useRunnerStore } from "@/components/RunnerStoreProvider";
import { ListCard } from "@/components/ListCard";

const TAG_FILTERS = [
  "All",
  "Your Lists",
  "BQ",
  "PR Chasing",
  "Cool Weather",
  "Half Marathon",
  "Small Town",
  "Bucket List",
  "Crowds",
];

export function ListsHubClient({ races }: { races: RaceScoutingReport[] }) {
  const router = useRouter();
  const { allLists, createCustomList } = useRunnerStore();
  const [selectedTag, setSelectedTag] = useState("All");
  const [query, setQuery] = useState("");
  const [showCreate, setShowCreate] = useState(false);

  // Create List form state
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [isRanked, setIsRanked] = useState(true);
  const [tagsInput, setTagsInput] = useState("PR Chasing, 2027");
  const [selectedSlugs, setSelectedSlugs] = useState<string[]>([
    "chicago-marathon",
    "bayshore-marathon-traverse-city",
  ]);

  const racesBySlug = useMemo(() => {
    const record: Record<string, RaceScoutingReport> = {};
    for (const r of races) record[r.slug] = r;
    return record;
  }, [races]);

  const filteredLists = useMemo(() => {
    return allLists.filter((list) => {
      if (selectedTag === "Your Lists" && !list.isCustom) return false;
      if (
        selectedTag !== "All" &&
        selectedTag !== "Your Lists" &&
        !list.tags.some((t) => t.toLowerCase() === selectedTag.toLowerCase())
      ) {
        return false;
      }
      if (query.trim()) {
        const q = query.trim().toLowerCase();
        return (
          list.title.toLowerCase().includes(q) ||
          list.description.toLowerCase().includes(q) ||
          list.curatorName.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [allLists, selectedTag, query]);

  function togglePickSlug(slug: string) {
    setSelectedSlugs((prev) =>
      prev.includes(slug) ? prev.filter((s) => s !== slug) : [...prev, slug]
    );
  }

  function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim() || selectedSlugs.length === 0) return;
    const tags = tagsInput
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean);
    const created = createCustomList({
      title,
      description,
      isRanked,
      tags,
      raceSlugs: selectedSlugs,
    });
    setShowCreate(false);
    setTitle("");
    setDescription("");
    router.push(`/lists/${created.slug}`);
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
      {/* Header Banner */}
      <section className="rounded-3xl bg-slate-950 text-white p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div className="space-y-2 max-w-2xl">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/10 border border-white/15 text-xs font-bold text-orange-300">
            <Layers className="w-3.5 h-3.5" /> Curated Community Lists
          </div>
          <h1 className="text-3xl sm:text-4xl font-black tracking-tight">
            Collect, rank & share your favorite courses.
          </h1>
          <p className="text-sm text-slate-300 leading-relaxed">
            Explore runner-curated lists for flat BQ chases, cool fall starts, and bucket-list
            finishes—or build your own ranked shortlist and track how many you've completed.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowCreate((v) => !v)}
          className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-orange-600 text-white text-sm font-bold hover:bg-orange-700 transition-colors cursor-pointer shrink-0"
        >
          <Plus className="w-4 h-4" />
          {showCreate ? "Close List Builder" : "Start a New List"}
        </button>
      </section>

      {/* Create List Builder */}
      {showCreate && (
        <form
          onSubmit={handleCreate}
          className="bg-white rounded-3xl border-2 border-orange-300 p-6 space-y-5 shadow-sm"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-extrabold text-slate-950 flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-orange-600" /> Create a Curated Race List
            </h2>
            <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={isRanked}
                onChange={(e) => setIsRanked(e.target.checked)}
                className="accent-orange-600 w-4 h-4"
              />
              <ListOrdered className="w-4 h-4 text-orange-600" />
              Ranked list (#1, #2, #3...)
            </label>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <input
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="List title (e.g. 'My Dream Sub-3:00 Marathon Shortlist')"
              className="px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm font-medium"
            />
            <input
              value={tagsInput}
              onChange={(e) => setTagsInput(e.target.value)}
              placeholder="Tags (comma-separated, e.g. BQ, Fall, Flat)"
              className="px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm"
            />
          </div>

          <textarea
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Why do these races belong together?"
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm"
          />

          <div className="space-y-2">
            <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Select Races ({selectedSlugs.length} selected — click in desired order)
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {races.map((race) => {
                const idx = selectedSlugs.indexOf(race.slug);
                const selected = idx !== -1;
                return (
                  <button
                    key={race.slug}
                    type="button"
                    onClick={() => togglePickSlug(race.slug)}
                    className={`flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl border text-left text-xs transition-all cursor-pointer ${
                      selected
                        ? "bg-orange-50 border-orange-400 text-slate-950 font-bold"
                        : "bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100"
                    }`}
                  >
                    <span className="truncate">
                      {race.name} ({race.state})
                    </span>
                    {selected ? (
                      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-orange-600 text-white text-[10px] font-black shrink-0">
                        {isRanked ? `#${idx + 1}` : <Check className="w-3 h-3" />}
                      </span>
                    ) : (
                      <Plus className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="submit"
              disabled={selectedSlugs.length === 0}
              className="px-5 py-2.5 rounded-xl bg-orange-600 text-white text-sm font-bold hover:bg-orange-700 disabled:opacity-50 cursor-pointer"
            >
              Publish List ({selectedSlugs.length} races)
            </button>
            <button
              type="button"
              onClick={() => setShowCreate(false)}
              className="px-4 py-2.5 rounded-xl border border-slate-200 text-sm font-semibold text-slate-600 cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {/* Filter & Search Bar */}
      <section className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {TAG_FILTERS.map((tag) => (
            <button
              key={tag}
              type="button"
              onClick={() => setSelectedTag(tag)}
              className={`px-3 py-1.5 rounded-full text-xs font-bold transition-colors cursor-pointer ${
                selectedTag === tag
                  ? "bg-slate-950 text-white"
                  : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-100"
              }`}
            >
              {tag}
            </button>
          ))}
        </div>

        <div className="relative w-full md:w-72">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search lists or curators..."
            className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 bg-white text-sm"
          />
        </div>
      </section>

      {/* Lists Grid */}
      <section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        {filteredLists.map((list) => (
          <ListCard key={list.id} list={list} racesBySlug={racesBySlug} />
        ))}
      </section>
    </div>
  );
}
