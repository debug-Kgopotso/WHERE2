"use client";

import Image from "next/image";
import type { CSSProperties } from "react";
import { motion } from "framer-motion";
import { SaveButton } from "@/components/ui/save-button";
import { TransitionLink } from "@/components/ui/transition-link";
import { MonoLabel } from "@/components/ui/mono-label";
import { zoned } from "@/lib/format";
import { formatKm } from "@/lib/geo";
import { springLift } from "@/lib/motion";
import { cn } from "@/lib/cn";
import { optimizeEventImage } from "@/lib/image";
import type { EventItem } from "@/lib/types";

export function EventCard({
  event,
  distanceKm,
  citySlug,
  activeLocation,
}: {
  event: EventItem;
  distanceKm: number;
  citySlug: string;
  size?: "lead" | "compact";
  activeLocation?: { name: string; lat: number; lng: number; country?: string };
}) {
  const when = zoned(event.startAt);
  const poster = { viewTransitionName: `poster-${event.id}` } as CSSProperties;
  const location: { name: string; lat: number; lng: number; country?: string } | null = activeLocation ?? (
    event.locationName
      ? { name: event.locationName, lat: event.lat, lng: event.lng }
      : null
  );
  const locationQuery = location
    ? `location=${encodeURIComponent(location.name)}&lat=${location.lat}&lng=${location.lng}${location.country ? `&country=${encodeURIComponent(location.country)}` : ""}`
    : `city=${encodeURIComponent(citySlug)}`;
  const href = `/event/${event.slug}?${locationQuery}`;

  return (
    <TransitionLink href={href} className="group block h-full">
      <motion.article
        whileHover={{ y: -4 }}
        transition={springLift}
        className="relative flex h-full flex-col overflow-hidden rounded-card border border-line bg-surface shadow-card transition-shadow duration-300 hover:shadow-[0_18px_40px_rgba(14,14,12,0.12)]"
      >
        <div className="relative aspect-square bg-bg" style={poster}>
          <Image
            src={event.images[0]}
            alt=""
            fill
            unoptimized={!optimizeEventImage(event.images[0])}
            sizes="(min-width: 1280px) 25vw, (min-width: 768px) 33vw, 50vw"
            className="object-cover transition-transform duration-700 ease-out group-hover:scale-[1.04]"
          />
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/50 via-black/5 to-transparent" />
          <div className="absolute left-3 top-3 rounded-full bg-near-black/75 px-2.5 py-1 font-mono text-[11px] uppercase tracking-[0.08em] text-bone">
            {when.day} {when.monthShort}
          </div>
          <div className="absolute right-2 top-2">
            <SaveButton id={event.id} />
          </div>
        </div>
        <div className="flex flex-1 flex-col px-4 py-3">
          <div className="flex flex-wrap items-center gap-2">
            <MonoLabel>{event.category}</MonoLabel>
            {event.priceValue === 0 && <MonoLabel tone="sage">Free</MonoLabel>}
          </div>
          <h3 className="mt-2 line-clamp-2 font-display text-xl font-bold leading-[1.1] tracking-[-0.03em]">
            {event.title}
          </h3>
          <p className="mt-2 text-sm text-ink-muted">{event.venue}</p>
          <MonoLabel className="mt-auto block pt-3">
            {event.priceLabel}
            {"  ·  "}
            {formatKm(distanceKm)}
          </MonoLabel>
        </div>
      </motion.article>
    </TransitionLink>
  );
}
