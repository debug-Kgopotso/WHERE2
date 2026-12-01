"use client";

import { motion, useReducedMotion } from "framer-motion";
import { EventCard } from "@/components/home/event-card";
import { MonoLabel } from "@/components/ui/mono-label";
import { fadeUp } from "@/lib/motion";
import type { EventRow } from "@/lib/feed";
import { zoned } from "@/lib/format";
import type { FeedItem } from "@/lib/types";

const stagger = {
  hidden: {},
  show: { transition: { staggerChildren: 0.04 } },
};

export function FeedBoard({
  items,
  citySlug,
  signature,
  activeLocation,
}: {
  items: FeedItem[];
  citySlug: string;
  signature: string;
  activeLocation?: { name: string; lat: number; lng: number; country?: string };
}) {
  const reduce = useReducedMotion();
  const days = groupByDay(items);

  return (
    <motion.div
      key={signature}
      initial={reduce ? false : "hidden"}
      animate="show"
      variants={stagger}
      className="flex flex-col gap-8 md:gap-10"
    >
      {days.map((day) => (
        <section key={day.key}>
          <div className="flex items-center gap-3">
            <MonoLabel>{day.label}</MonoLabel>
            <span className="h-px flex-1 bg-gradient-to-r from-line to-transparent" />
          </div>
          <div className="mt-3">
            <EventGrid
              row={{ kind: "events", flip: false, items: day.items }}
              citySlug={citySlug}
              activeLocation={activeLocation}
            />
          </div>
        </section>
      ))}
    </motion.div>
  );
}

function groupByDay(items: FeedItem[]) {
  const days: Array<{ key: string; label: string; items: EventRow["items"] }> = [];
  for (const item of items) {
    if (item.type !== "event") continue;
    const when = zoned(item.event.startAt);
    const label = `${when.weekday} · ${when.day} ${when.monthShort}`;
    const current = days[days.length - 1];
    if (!current || current.key !== when.key) {
      days.push({ key: when.key, label, items: [{ event: item.event, distanceKm: item.distanceKm }] });
    } else {
      current.items.push({ event: item.event, distanceKm: item.distanceKm });
    }
  }
  return days;
}

function EventGrid({
  row,
  citySlug,
  activeLocation,
}: {
  row: EventRow;
  citySlug: string;
  activeLocation?: { name: string; lat: number; lng: number; country?: string };
}) {
  if (row.items.length === 0) return null;

  return (
    <motion.div variants={stagger} className="grid grid-cols-2 gap-3 md:grid-cols-3 md:gap-5 xl:grid-cols-4">
      {row.items.map((item) => (
        <motion.div key={item.event.id} variants={fadeUp}>
          <EventCard event={item.event} distanceKm={item.distanceKm} citySlug={citySlug} size="compact" activeLocation={activeLocation} />
        </motion.div>
      ))}
    </motion.div>
  );
}

