"use client";

import Image from "next/image";
import { useEffect, useState, type CSSProperties } from "react";
import { cn } from "@/lib/cn";
import { optimizeEventImage } from "@/lib/image";

export function Gallery({ id, images, alt, className }: { id: string; images: string[]; alt: string; className?: string }) {
  const [index, setIndex] = useState(0);
  const [open, setOpen] = useState(false);
  const frame = { viewTransitionName: `poster-${id}` } as CSSProperties;
  const current = images[index] ?? images[0];

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
      if (event.key === "ArrowRight") setIndex((value) => (value + 1) % images.length);
      if (event.key === "ArrowLeft") setIndex((value) => (value - 1 + images.length) % images.length);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [images.length, open]);

  if (!current) return null;

  return (
    <div className={cn("grid grid-cols-2 gap-3", images.length === 1 && "max-w-[280px] grid-cols-1", className)}>
      {images.map((src, imageIndex) => (
        <button
          key={`${src}-${imageIndex}`}
          type="button"
          aria-label={`Photo ${imageIndex + 1} of ${alt}`}
          aria-pressed={imageIndex === index}
          style={imageIndex === 0 ? frame : undefined}
          onClick={() => {
            setIndex(imageIndex);
            setOpen(true);
          }}
          className={cn(
            "relative aspect-square overflow-hidden rounded-card border bg-bg",
            imageIndex === index ? "border-ember" : "border-line",
          )}
        >
          <Image
            src={src}
            alt=""
            fill
            priority={imageIndex === 0}
            unoptimized={!optimizeEventImage(src)}
            sizes="280px"
            className="object-cover"
          />
        </button>
      ))}
      {open && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-near-black/90 p-4" role="dialog" aria-modal="true" aria-label={`${alt} photos`}>
          <button type="button" className="absolute inset-0" aria-label="Close photos" onClick={() => setOpen(false)} />
          <div className="relative z-10 w-full max-w-4xl">
            <div className="relative h-[70vh] overflow-hidden rounded-card bg-near-black">
              <Image src={current} alt={alt} fill unoptimized={!optimizeEventImage(current)} sizes="90vw" className="object-contain" />
            </div>
            {images.length > 1 && (
              <div className="mt-3 flex justify-center gap-3">
                <button type="button" className="rounded-full border border-bone/30 px-4 py-2 text-sm text-bone" onClick={() => setIndex((value) => (value - 1 + images.length) % images.length)}>
                  Previous
                </button>
                <button type="button" className="rounded-full border border-bone/30 px-4 py-2 text-sm text-bone" onClick={() => setIndex((value) => (value + 1) % images.length)}>
                  Next
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
