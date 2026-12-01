"use client";

import Image from "next/image";
import { useState, type CSSProperties } from "react";
import { cn } from "@/lib/cn";
import { optimizeEventImage } from "@/lib/image";

export function Gallery({ id, images, alt, className }: { id: string; images: string[]; alt: string; className?: string }) {
  const [index, setIndex] = useState(0);
  const frame = { viewTransitionName: `poster-${id}` } as CSSProperties;

  return (
    <div>
      <div className={cn("relative h-[200px] w-full overflow-hidden rounded-card bg-near-black sm:h-[220px]", className)} style={frame}>
        <Image src={images[index]} alt={alt} fill priority unoptimized={!optimizeEventImage(images[index])} sizes="(min-width: 1024px) 420px, 100vw" className="object-contain" />
        <div className="grain pointer-events-none absolute inset-0" />
      </div>
      {images.length > 1 && (
        <div className="mt-3 flex gap-2 overflow-x-auto">
          {images.map((src, imageIndex) => (
            <button
              key={src}
              type="button"
              aria-label={`Poster ${imageIndex + 1}`}
              aria-pressed={imageIndex === index}
              onClick={() => setIndex(imageIndex)}
              className={cn(
                "relative h-14 w-12 shrink-0 overflow-hidden rounded-lg border",
                imageIndex === index ? "border-ember" : "border-line",
              )}
            >
              <Image src={src} alt="" fill unoptimized={!optimizeEventImage(src)} sizes="64px" className="object-cover" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
