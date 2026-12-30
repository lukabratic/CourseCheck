"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { INITIAL_DEMO_PASSPORT_LOGS } from "@/data/seed-races";
import { SEED_LISTS } from "@/data/seed-lists";
import type { RaceList, RunnerRaceLogEntry, RunnerSessionUser, UserRaceState } from "@/lib/types";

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
  customLists: [],
  likedListIds: ["list-bq-factories"],
  likedReviewIds: [],
  diaryLogs: INITIAL_DEMO_PASSPORT_LOGS,
};

interface RunnerStoreContextValue {
  syncMode: "postgres" | "local";
  sessionUser: RunnerSessionUser | null;
  raceStates: Record<string, UserRaceState>;
  fourFavorites: string[];
  allLists: RaceList[];
  customLists: RaceList[];
  likedListIds: string[];
  likedReviewIds: string[];
  diaryLogs: RunnerRaceLogEntry[];
  refreshFromServer: () => Promise<void>;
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
  const [serverLists, setServerLists] = useState<RaceList[]>(SEED_LISTS);
  const [syncMode, setSyncMode] = useState<"postgres" | "local">("local");
  const [sessionUser, setSessionUser] = useState<RunnerSessionUser | null>(null);
  const [hydrated, setHydrated] = useState(false);

  const refreshFromServer = useCallback(async () => {
    try {
      const [meRes, listsRes] = await Promise.all([
        fetch("/api/me/state"),
        fetch("/api/lists"),
      ]);

      if (listsRes.ok) {
        const listsData = (await listsRes.json()) as { lists?: RaceList[] };
        if (listsData.lists && listsData.lists.length > 0) {
          setServerLists(listsData.lists);
        }
      }

      if (meRes.ok) {
        const meData = (await meRes.json()) as {
          authenticated?: boolean;
          persisted?: boolean;
          user?: RunnerSessionUser | null;
          raceStates?: Record<string, UserRaceState>;
          fourFavorites?: string[];
          diaryLogs?: RunnerRaceLogEntry[];
          customLists?: RaceList[];
        };

        setSessionUser(meData.user ?? null);

        if (meData.persisted) {
          setSyncMode("postgres");
          setStore((prev) => ({
            ...prev,
            raceStates: meData.raceStates ?? {},
            fourFavorites: meData.fourFavorites ?? [],
            diaryLogs: meData.diaryLogs ?? [],
            customLists: meData.customLists ?? [],
          }));
          return;
        }
      }

      setSyncMode("local");
    } catch {
      setSyncMode("local");
    }
  }, []);

  // Hydrate localStorage first for instant paint, then sync with Postgres if signed in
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
    void refreshFromServer();
  }, [refreshFromServer]);

  // Keep localStorage synced as guest fallback
  useEffect(() => {
    if (!hydrated || syncMode === "postgres") return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
    } catch {
      // ignore quota errors
    }
  }, [store, hydrated, syncMode]);

  const value = useMemo<RunnerStoreContextValue>(() => {
    const getRaceState = (slug: string): UserRaceState =>
      store.raceStates[slug] ?? EMPTY_RACE_STATE;

    const persistRaceState = (slug: string, nextState: UserRaceState) => {
      void fetch("/api/me/state", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ raceSlug: slug, ...nextState }),
      }).catch(() => {});
    };

    const updateRaceState = (slug: string, updater: (prev: UserRaceState) => UserRaceState) => {
      setStore((prev) => {
        const current = prev.raceStates[slug] ?? EMPTY_RACE_STATE;
        const nextState = updater(current);
        persistRaceState(slug, nextState);
        return {
          ...prev,
          raceStates: {
            ...prev.raceStates,
            [slug]: nextState,
          },
        };
      });
    };

    // Merge user's custom lists with server/curated lists without duplicates
    const customIds = new Set(store.customLists.map((l) => l.id));
    const mergedLists = [
      ...store.customLists,
      ...serverLists.filter((l) => !customIds.has(l.id)),
    ];

    return {
      syncMode,
      sessionUser,
      raceStates: store.raceStates,
      fourFavorites: store.fourFavorites,
      allLists: mergedLists,
      customLists: store.customLists,
      likedListIds: store.likedListIds,
      likedReviewIds: store.likedReviewIds,
      diaryLogs: store.diaryLogs,
      refreshFromServer,
      getRaceState,

      toggleRan: (slug) =>
        updateRaceState(slug, (curr) => ({
          ...curr,
          hasRun: !curr.hasRun,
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
          hasRun: stars !== null ? true : curr.hasRun,
          isBucketList: stars !== null ? false : curr.isBucketList,
        })),

      toggleFavorite: (slug) => {
        setStore((prev) => {
          const exists = prev.fourFavorites.includes(slug);
          const nextFavs = exists
            ? prev.fourFavorites.filter((s) => s !== slug)
            : prev.fourFavorites.length >= 4
            ? [...prev.fourFavorites.slice(0, 3), slug]
            : [...prev.fourFavorites, slug];

          void fetch("/api/me/state", {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ favorites: nextFavs }),
          }).catch(() => {});

          return { ...prev, fourFavorites: nextFavs };
        });
      },

      toggleLikeList: (listId) => {
        setStore((prev) => {
          const exists = prev.likedListIds.includes(listId);
          void fetch(`/api/lists/${listId}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ action: "like", delta: exists ? -1 : 1 }),
          }).catch(() => {});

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
          curatorName: sessionUser?.name ?? "You",
          curatorHandle: sessionUser ? `@${sessionUser.handle}` : "@runner",
          isRanked: input.isRanked,
          tags: input.tags.length ? input.tags : ["Personal"],
          likesCount: 1,
          createdAt: new Date().toISOString(),
          isCustom: true,
          items: input.raceSlugs.map((raceSlug) => ({ raceSlug })),
        };

        void fetch("/api/lists", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            id: newList.id,
            slug: newList.slug,
            title: newList.title,
            description: newList.description,
            isRanked: newList.isRanked,
            tags: newList.tags,
            raceSlugs: input.raceSlugs,
          }),
        }).catch(() => {});

        setStore((prev) => ({
          ...prev,
          customLists: [newList, ...prev.customLists],
          likedListIds: [...prev.likedListIds, newList.id],
        }));
        return newList;
      },

      toggleRaceInCustomList: (listId, raceSlug, curatorNote) => {
        void fetch(`/api/lists/${listId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "toggle_item", raceSlug, curatorNote }),
        }).catch(() => {});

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
        void fetch(`/api/lists/${listId}`, { method: "DELETE" }).catch(() => {});
        setStore((prev) => ({
          ...prev,
          customLists: prev.customLists.filter((l) => l.id !== listId),
        }));
      },

      addDiaryLog: (entry) => {
        void fetch("/api/me/diary", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(entry),
        }).catch(() => {});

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
        void fetch(`/api/me/diary?id=${encodeURIComponent(id)}`, {
          method: "DELETE",
        }).catch(() => {});

        setStore((prev) => ({
          ...prev,
          diaryLogs: prev.diaryLogs.filter((l) => l.id !== id),
        }));
      },
    };
  }, [store, serverLists, syncMode, sessionUser, refreshFromServer]);

  return <RunnerStoreContext.Provider value={value}>{children}</RunnerStoreContext.Provider>;
}

export function useRunnerStore(): RunnerStoreContextValue {
  const ctx = useContext(RunnerStoreContext);
  if (!ctx) {
    throw new Error("useRunnerStore must be used inside RunnerStoreProvider");
  }
  return ctx;
}
