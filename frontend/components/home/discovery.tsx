"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import { EmptyBoard } from "@/components/home/empty-board";
import { FeedBoard } from "@/components/home/feed-board";
import { Container } from "@/components/ui/container";
import { MonoLabel } from "@/components/ui/mono-label";
import { CATEGORIES } from "@/lib/categories";
import {
  applyFilters,
  buildFeed,
  EMPTY_FILTERS,
  filterKey,
  filtersToQuery,
  searchEvents,
} from "@/lib/feed";
import { cn } from "@/lib/cn";
import { springSnappy } from "@/lib/motion";
import type {
  City,
  DistanceFilter,
  EventItem,
  Filters,
  PriceFilter,
  WhenFilter,
} from "@/lib/types";

const WHEN: Array<{ id: WhenFilter; label: string }> = [
  { id: "any", label: "Any night" },
  { id: "tonight", label: "Tonight" },
  { id: "weekend", label: "Weekend" },
  { id: "week", label: "7 days" },
];

const PRICE: Array<{ id: PriceFilter; label: string }> = [
  { id: "any", label: "Any price" },
  { id: "free", label: "Free" },
  { id: "under200", label: "Under R200" },
  { id: "under500", label: "Under R500" },
];

const NEAR: Array<{ id: DistanceFilter; label: string }> = [
  { id: "any", label: "Any distance" },
  { id: "5", label: "5 km" },
  { id: "15", label: "15 km" },
  { id: "40", label: "40 km" },
];

export function Discovery({
  city,
  catalogue,
  initialFilters,
  placed,
}: {
  city: City;
  catalogue: EventItem[];
  initialFilters: Filters;
  placed: boolean;
}) {
  const router = useRouter();
  const serverKey = `${city.slug}|${filterKey(initialFilters)}`;
  const [filters, setFilters] = useState(initialFilters);
  const [, startTransition] = useTransition();
  const lastPushed = useRef(serverKey);
  const timer = useRef<number | null>(null);

  useEffect(() => {
    if (serverKey === lastPushed.current) return;
    lastPushed.current = serverKey;
    setFilters(initialFilters);
  }, [serverKey, initialFilters]);

  useEffect(
    () => () => {
      if (timer.current) window.clearTimeout(timer.current);
    },
    [],
  );

  function commit(next: Filters, delay = 0) {
    setFilters(next);
    const key = `${city.slug}|${filterKey(next)}`;
    lastPushed.current = key;
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      const location =
        city.slug === "selected-location"
          ? {
              name: city.name,
              lat: city.lat,
              lng: city.lng,
              country: city.country,
            }
          : undefined;
      const qs = filtersToQuery(next, city.slug, location);
      if (qs === window.location.search.replace(/^\?/, "")) return;
      startTransition(() => {
        router.replace(`/?${qs}`, { scroll: false });
      });
    }, delay);
  }

  const ranked = useMemo(
    () => applyFilters(catalogue, filters, city),
    [catalogue, filters, city],
  );
  const board = ranked;
  const feed = useMemo(() => buildFeed(board), [board]);
  const location = {
    name: city.name,
    lat: city.lat,
    lng: city.lng,
    country: city.country,
  };

  useEffect(() => {
    document.documentElement.dataset.cover = "paper";
  }, []);

  return (
    <div>
      <div className="h-[var(--header-h)]" />
      <div className="relative sticky top-[var(--header-h)] z-30 border-b border-line bg-gradient-to-b from-bg/95 to-bg/80 backdrop-blur-md">
        <Container className="py-3">
          <div className="flex items-center justify-between gap-3">
            <MonoLabel>The board · {city.name}</MonoLabel>
            <MonoLabel tone="ink">{String(ranked.length).padStart(2, "0")} on</MonoLabel>
          </div>
          <div className="mt-3 flex items-start gap-2">
            <CitySearch
              catalogue={catalogue}
              activeLocation={location}
              query={filters.q}
              onQuery={(q) => commit({ ...filters, q }, 220)}
            />
            <FilterMenu
              filters={filters}
              onChange={commit}
              onClear={() => commit({ ...EMPTY_FILTERS, q: filters.q })}
            />
          </div>
        </Container>
      </div>
      <Container className="py-8 md:py-12">
        {!placed ? (
          <DeviceLocation />
        ) : board.length === 0 ? (
            <EmptyBoard searching={filters.q.length > 0} onClear={() => commit({ ...EMPTY_FILTERS })} />
        ) : (
          <FeedBoard
            items={feed}
            citySlug={city.slug}
            signature={filterKey(filters)}
            activeLocation={location}
          />
        )}
      </Container>
    </div>
  );
}

function DeviceLocation() {
  const router = useRouter();
  const [message, setMessage] = useState("Allow location to see events near you, closest first.");
  const [busy, setBusy] = useState(false);

  async function locate() {
    if (!navigator.geolocation) {
      setMessage("This device cannot share its location. Search for a place instead.");
      return;
    }
    setBusy(true);
    setMessage("Finding events near you…");
    navigator.geolocation.getCurrentPosition(
      async (position) => {
        const lat = Number(position.coords.latitude.toFixed(6));
        const lng = Number(position.coords.longitude.toFixed(6));
        try {
          const response = await fetch(`/api/locations?lat=${lat}&lng=${lng}`);
          const body = (await response.json()) as {
            place?: { name: string; label: string; lat: number; lng: number; country?: string };
          };
          const place = body.place ?? { name: "Near you", label: "Near you", lat, lng, country: "South Africa" };
          localStorage.setItem("where2-location", JSON.stringify(place));
          const next = new URLSearchParams({
            location: place.name,
            lat: String(place.lat),
            lng: String(place.lng),
          });
          if (place.country) next.set("country", place.country);
          router.replace(`/?${next.toString()}`);
        } catch {
          setBusy(false);
          setMessage("Location was found, but the place name could not be loaded. Try again.");
        }
      },
      () => {
        setBusy(false);
        setMessage("Location access was not allowed. You can search for a place above, or try again.");
      },
      { enableHighAccuracy: true, timeout: 12_000, maximumAge: 60_000 },
    );
  }

  useEffect(() => {
    function start() {
      void locate();
    }
    if (document.documentElement.dataset.opened === "1") {
      start();
      return;
    }
    const observer = new MutationObserver(() => {
      if (document.documentElement.dataset.opened === "1") {
        observer.disconnect();
        start();
      }
    });
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-opened"] });
    return () => observer.disconnect();
  }, [router]);

  return (
    <div className="max-w-xl">
      <h2 className="font-display text-4xl font-black tracking-[-0.03em]">Events near you</h2>
      <p className="mt-3 text-ink-muted">{message}</p>
      <button
        type="button"
        onClick={() => void locate()}
        disabled={busy}
        className="mt-5 h-12 rounded-full bg-ember px-5 font-semibold text-near-black disabled:opacity-60"
      >
        {busy ? "Finding you…" : "Use my location"}
      </button>
    </div>
  );
}

function activeFilterCount(filters: Filters) {
  return [filters.category !== "All", filters.when !== "any", filters.price !== "any", filters.km !== "any"].filter(Boolean).length;
}

function FilterMenu({
  filters,
  onChange,
  onClear,
}: {
  filters: Filters;
  onChange: (next: Filters, delay?: number) => void;
  onClear: () => void;
}) {
  const [open, setOpen] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const count = activeFilterCount(filters);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    const onPointer = (event: PointerEvent) => {
      if (!panel.current?.contains(event.target as Node)) setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("pointerdown", onPointer);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("pointerdown", onPointer);
    };
  }, [open]);

  return (
    <div ref={panel}>
      <button
        type="button"
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => setOpen((value) => !value)}
        className="inline-flex h-11 min-w-11 items-center gap-2 rounded-full border border-line bg-surface px-4 text-sm font-semibold touch-manipulation"
      >
        Filters
        {count > 0 && (
          <span className="grid h-5 min-w-5 place-items-center rounded-full bg-ember px-1 text-[11px] text-near-black">
            {count}
          </span>
        )}
      </button>
      {open && (
        <div
          role="dialog"
          aria-label="Event filters"
          className="absolute left-4 right-4 top-full z-40 mt-2 max-h-[min(70dvh,32rem)] overflow-y-auto overscroll-contain rounded-3xl border border-line bg-surface p-4 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-card sm:left-auto sm:right-4 sm:w-[22rem] sm:pb-4"
        >
          <fieldset>
            <legend className="font-mono text-[11px] uppercase tracking-[0.08em] text-ink-muted">Category</legend>
            <div className="mt-2 flex flex-wrap gap-2">
              {CATEGORIES.map((category) => {
                const active = filters.category === category;
                return (
                  <button
                    key={category}
                    type="button"
                    aria-pressed={active}
                    onClick={() => onChange({ ...filters, category })}
                    className={cn(
                      "relative min-h-11 rounded-full px-3 font-mono text-[11px] uppercase tracking-[0.08em] touch-manipulation",
                      active ? "text-ember" : "text-ink-muted",
                    )}
                  >
                    {active && (
                      <motion.span
                        layoutId="category-plate"
                        className="absolute inset-0 rounded-full bg-ember-soft"
                        transition={springSnappy}
                      />
                    )}
                    <span className="relative">{category}</span>
                  </button>
                );
              })}
            </div>
          </fieldset>
          <div className="mt-4 grid gap-3">
            <SelectFilter label="When" value={filters.when} options={WHEN} onChange={(when) => onChange({ ...filters, when })} />
            <SelectFilter label="Price" value={filters.price} options={PRICE} onChange={(price) => onChange({ ...filters, price })} />
            <SelectFilter label="Near" value={filters.km} options={NEAR} onChange={(km) => onChange({ ...filters, km })} />
          </div>
          {count > 0 && (
            <button
              type="button"
              onClick={() => {
                onClear();
                setOpen(false);
              }}
              className="mt-4 min-h-11 w-full rounded-full font-mono text-[11px] uppercase tracking-[0.08em] text-sage touch-manipulation"
            >
              Clear filters
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function SelectFilter<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: Array<{ id: T; label: string }>;
  onChange: (value: T) => void;
}) {
  return (
    <label className="block">
      <span className="mb-1 block font-mono text-[11px] uppercase tracking-[0.08em] text-ink-muted">{label}</span>
      <select
        value={value}
        onChange={(event) => onChange(event.target.value as T)}
        className="h-12 w-full rounded-2xl border border-line bg-bg px-3 text-base text-ink outline-none focus:border-ember"
      >
        {options.map((option) => (
          <option key={option.id} value={option.id}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );
}

function CitySearch({
  catalogue,
  activeLocation,
  query,
  onQuery,
}: {
  catalogue: EventItem[];
  activeLocation: { name: string; lat: number; lng: number; country?: string };
  query: string;
  onQuery: (value: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const hits = query.trim() ? searchEvents(catalogue, query) : [];

  return (
    <div className="relative min-w-0 flex-1">
      <label className="sr-only" htmlFor="board-search">
        Search events in this city
      </label>
      <input
        id="board-search"
        value={query}
        autoComplete="off"
        onChange={(event) => {
          onQuery(event.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => window.setTimeout(() => setOpen(false), 140)}
        placeholder="Search the city"
        className="h-12 w-full rounded-2xl border border-line bg-bg px-3 text-base text-ink outline-none placeholder:text-ink-muted focus:border-ember"
      />
      {open && query.trim().length > 0 && (
        <ul
          role="listbox"
          className="absolute left-0 right-0 top-full z-20 mt-2 overflow-hidden rounded-2xl border border-line bg-surface shadow-card"
        >
          {hits.length === 0 ? (
            <li className="px-4 py-4 font-display text-lg italic text-ink-muted">Nothing under that name.</li>
          ) : (
            hits.map((hit) => (
              <li key={hit.id} role="option" aria-selected="false">
                <Link
                  href={`/event/${hit.slug}?location=${encodeURIComponent(activeLocation.name)}&lat=${activeLocation.lat}&lng=${activeLocation.lng}${activeLocation.country ? `&country=${encodeURIComponent(activeLocation.country)}` : ""}`}
                  className="block px-4 py-3 hover:bg-bg"
                >
                  <span className="block font-display text-lg font-bold leading-tight tracking-[-0.03em]">
                    {hit.title}
                  </span>
                  <MonoLabel className="mt-1">
                    {hit.category} · {hit.venue}
                  </MonoLabel>
                </Link>
              </li>
            ))
          )}
        </ul>
      )}
    </div>
  );
}
