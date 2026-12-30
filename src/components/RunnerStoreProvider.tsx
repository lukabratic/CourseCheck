"use client";

import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { INITIAL_DEMO_PASSPORT_LOGS } from "@/data/seed-races";
import { SEED_LISTS } from "@/data/seed-lists";
import type { RaceList, RunnerRaceLogEntry, UserRaceState } from "@/lib/types";

const STORAGE_KEY = "coursecheck_runner_store_v2";

interface PersistedStore {
  raceStates: Record<string, UserRaceState>;
  fourFavorites: string[]; // up to 4 race slugs
  customLists: RaceList[];
  likedListIds: string[];
  likedReviewIds: string[];
  diaryLogs: RunnerRaceLogEntry[];
}

const DEFAULT_STATE: PersistedStore = {
  raceStates: {
    "indianapolis-monumental-marathon": {
      hasRun: true,
      isLiked: true,
      isBucketList: false,
      starRating: 5,
    },
    "bayshore-marathon-traverse-city": {
      hasRun: true,
      isLiked: true,
      isBucketList: false,
      starRating: 4.5,
    },
    "austin-marathon-texas": {
      hasRun: true,
      isLiked: true,
      isBucketList: false,
      starRating: 4,
    },
    "chicago-marathon": {
      hasRun: false,
      isLiked: false,
      isBucketList: true,
      starRating: null,
    },
    "big-sur-international-marathon": {
      hasRun: false,
      isLiked: false,
      isBucketList: true,
      starRating: null,
    },
    "eugene-marathon-oregon": {
      hasRun: false,
      isLiked: false,
      isBucketList: true,
      starRating: null,
    },
  },
  fourFavorites: [
    "indianapolis-monumental-marathon",
    "bayshore-marathon-traverse-city",
    "grandmas-marathon-duluth",
    "chicago-marathon",
  ],
  customLists: [
    {
      id: "list-my-2027-targets",
      slug: "my-2027-pr-shortlist",
      title: "My 2027 Fall PR Shortlist",
      description:
        "Narrowing down my A-race for next autumn—prioritizing flat courses, cool starts, and easy flights.",
      curatorName: "You",
      curatorHandle: "@runner",
      isRanked: true,
      tags: ["Personal", "2027", "PR Chasing"],
      likesCount: 1,
      createdAt: "2026-12-20T12:00:00Z",
      isCustom: true,
      items: [
        {
          raceSlug: "chicago-marathon",
          curatorNote: "Entered the lottery—dream PR course.",
        },
        {
          raceSlug: "wineglass-marathon-corning",
          curatorNote: "Backup if lottery misses; great net drop.",
        },
        {
          raceSlug: "philadelphia-marathon-weekend",
          curatorNote: "Easy train ride + crisp November temps.",
        },
      ],
    },
  ],
  likedListIds: ["list-bq-factories"],
  likedReviewIds: [],
  diaryLogs: INITIAL_DEMO_PASSPORT_LOGS,
};

interface RunnerStoreContextValue {
  raceStates: Record<string, UserRaceState>;
  fourFavorites: string[];
  allLists: RaceList[];
  customLists: RaceList[];
  likedListIds: string[];
  likedReviewIds: string[];
  diaryLogs: RunnerRaceLogEntry[];
  getRaceState: (slug: string) => UserRaceState;
  toggleRan: (slug: string) => void;
  toggleLiked: (slug: string) => void;
  toggleBucketList: (slug: string) => void;
  setStarRating: (slug: string, stars: number | null) => void;
  toggleFavorite: (slug: string) => void;
  toggleLikeList: (listId: string) => void;
  toggleLikeReview: (reviewId: string) => void;
  createCustomList: (input: {
    title: string;
    description: string;
    isRanked: boolean;
    tags: string[];
    raceSlugs: string[];
  }) => RaceList;
  toggleRaceInCustomList: (listId: string, raceSlug: string, curatorNote?: string) => void;
  deleteCustomList: (listId: string) => void;
  addDiaryLog: (entry: RunnerRaceLogEntry) => void;
  deleteDiaryLog: (id: string) => void;
}

const EMPTY_RACE_STATE: UserRaceState = {
  hasRun: false,
  isLiked: false,
  isBucketList: false,
  starRating: null,
};

const RunnerStoreContext = createContext<RunnerStoreContextValue | null>(null);

export function RunnerStoreProvider({ children }: { children: React.ReactNode }) {
  const [store, setStore] = useState<PersistedStore>(DEFAULT_STATE);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<PersistedStore>;
        setStore({
          raceStates: parsed.raceStates ?? DEFAULT_STATE.raceStates,
          fourFavorites: parsed.fourFavorites ?? DEFAULT_STATE.fourFavorites,
          customLists: parsed.customLists ?? DEFAULT_STATE.customLists,
          likedListIds: parsed.likedListIds ?? DEFAULT_STATE.likedListIds,
          likedReviewIds: parsed.likedReviewIds ?? DEFAULT_STATE.likedReviewIds,
          diaryLogs: parsed.diaryLogs ?? DEFAULT_STATE.diaryLogs,
        });
      }
    } catch {
      // ignore invalid storage
    }
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
    } catch {
      // ignore quota errors
    }
  }, [store, hydrated]);

  const value = useMemo<RunnerStoreContextValue>(() => {
    const getRaceState = (slug: string): UserRaceState =>
      store.raceStates[slug] ?? EMPTY_RACE_STATE;

    const updateRaceState = (slug: string, updater: (prev: UserRaceState) => UserRaceState) => {
      setStore((prev) => {
        const current = prev.raceStates[slug] ?? EMPTY_RACE_STATE;
        return {
          ...prev,
          raceStates: {
            ...prev.raceStates,
            [slug]: updater(current),
          },
        };
      });
    };

    return {
      raceStates: store.raceStates,
      fourFavorites: store.fourFavorites,
      allLists: [...store.customLists, ...SEED_LISTS],
      customLists: store.customLists,
      likedListIds: store.likedListIds,
      likedReviewIds: store.likedReviewIds,
      diaryLogs: store.diaryLogs,
      getRaceState,

      toggleRan: (slug) =>
        updateRaceState(slug, (curr) => ({
          ...curr,
          hasRun: !curr.hasRun,
          // Marking as run automatically clears from Bucket List (like Letterboxd Watchlist!)
          isBucketList: !curr.hasRun ? false : curr.isBucketList,
        })),

      toggleLiked: (slug) =>
        updateRaceState(slug, (curr) => ({
          ...curr,
          isLiked: !curr.isLiked,
        })),

      toggleBucketList: (slug) =>
        updateRaceState(slug, (curr) => ({
          ...curr,
          isBucketList: !curr.isBucketList,
        })),

      setStarRating: (slug, stars) =>
        updateRaceState(slug, (curr) => ({
          ...curr,
          starRating: stars,
          // Rating a race implies you ran it and removes it from Bucket List
          hasRun: stars !== null ? true : curr.hasRun,
          isBucketList: stars !== null ? false : curr.isBucketList,
        })),

      toggleFavorite: (slug) => {
        setStore((prev) => {
          const exists = prev.fourFavorites.includes(slug);
          if (exists) {
            return {
              ...prev,
              fourFavorites: prev.fourFavorites.filter((s) => s !== slug),
            };
          }
          // Keep max 4 favorites (drops oldest if full, or appends if < 4)
          const next =
            prev.fourFavorites.length >= 4
              ? [...prev.fourFavorites.slice(0, 3), slug]
              : [...prev.fourFavorites, slug];
          return { ...prev, fourFavorites: next };
        });
      },

      toggleLikeList: (listId) => {
        setStore((prev) => {
          const exists = prev.likedListIds.includes(listId);
          return {
            ...prev,
            likedListIds: exists
              ? prev.likedListIds.filter((id) => id !== listId)
              : [...prev.likedListIds, listId],
          };
        });
      },

      toggleLikeReview: (reviewId) => {
        setStore((prev) => {
          const exists = prev.likedReviewIds.includes(reviewId);
          return {
            ...prev,
            likedReviewIds: exists
              ? prev.likedReviewIds.filter((id) => id !== reviewId)
              : [...prev.likedReviewIds, reviewId],
          };
        });
      },

      createCustomList: (input) => {
        const slugBase = input.title
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-")
          .replace(/^-+|-+$/g, "")
          .slice(0, 50);
        const newList: RaceList = {
          id: `list-custom-${Date.now()}`,
          slug: `${slugBase || "custom-list"}-${Math.random().toString(36).slice(2, 6)}`,
          title: input.title.trim(),
          description: input.description.trim() || "Custom curated race list.",
          curatorName: "You",
          curatorHandle: "@runner",
          isRanked: input.isRanked,
          tags: input.tags.length ? input.tags : ["Personal"],
          likesCount: 1,
          createdAt: new Date().toISOString(),
          isCustom: true,
          items: input.raceSlugs.map((raceSlug) => ({ raceSlug })),
        };
        setStore((prev) => ({
          ...prev,
          customLists: [newList, ...prev.customLists],
          likedListIds: [...prev.likedListIds, newList.id],
        }));
        return newList;
      },

      toggleRaceInCustomList: (listId, raceSlug, curatorNote) => {
        setStore((prev) => ({
          ...prev,
          customLists: prev.customLists.map((list) => {
            if (list.id !== listId) return list;
            const exists = list.items.some((item) => item.raceSlug === raceSlug);
            return {
              ...list,
              items: exists
                ? list.items.filter((item) => item.raceSlug !== raceSlug)
                : [...list.items, { raceSlug, curatorNote }],
            };
          }),
        }));
      },

      deleteCustomList: (listId) => {
        setStore((prev) => ({
          ...prev,
          customLists: prev.customLists.filter((l) => l.id !== listId),
        }));
      },

      addDiaryLog: (entry) => {
        setStore((prev) => {
          const nextStates = { ...prev.raceStates };
          if (entry.seriesSlug) {
            const curr = nextStates[entry.seriesSlug] ?? EMPTY_RACE_STATE;
            nextStates[entry.seriesSlug] = {
              ...curr,
              hasRun: true,
              isBucketList: false,
              isLiked: entry.likedRace ?? curr.isLiked,
              starRating: entry.starRating ?? curr.starRating,
            };
          }
          return {
            ...prev,
            raceStates: nextStates,
            diaryLogs: [entry, ...prev.diaryLogs],
          };
        });
      },

      deleteDiaryLog: (id) => {
        setStore((prev) => ({
          ...prev,
          diaryLogs: prev.diaryLogs.filter((l) => l.id !== id),
        }));
      },
    };
  }, [store]);

  return <RunnerStoreContext.Provider value={value}>{children}</RunnerStoreContext.Provider>;
}

export function useRunnerStore(): RunnerStoreContextValue {
  const ctx = useContext(RunnerStoreContext);
  if (!ctx) {
    throw new Error("useRunnerStore must be used inside RunnerStoreProvider");
  }
  return ctx;
}
