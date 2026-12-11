"use client";

import { useEffect, useState } from "react";
import { PinMark, Wordmark } from "@/components/brand/wordmark";

export function OpeningCurtain() {
  const [open, setOpen] = useState(false);
  const [gone, setGone] = useState(false);

  useEffect(() => {
    const seen = window.sessionStorage.getItem("where2-opened") === "1";
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (seen || reduce) {
      document.documentElement.dataset.opened = "1";
      setGone(true);
      return;
    }

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const openTimer = window.setTimeout(() => setOpen(true), 2980);
    const doneTimer = window.setTimeout(() => {
      window.sessionStorage.setItem("where2-opened", "1");
      document.documentElement.dataset.opened = "1";
      document.body.style.overflow = previousOverflow;
      setGone(true);
    }, 4100);

    return () => {
      window.clearTimeout(openTimer);
      window.clearTimeout(doneTimer);
      document.body.style.overflow = previousOverflow;
    };
  }, []);

  if (gone) return null;

  return (
    <div className={open ? "opening-curtain is-open" : "opening-curtain"} aria-hidden="true">
      <div className="opening-panel opening-panel-left" />
      <div className="opening-panel opening-panel-right" />
      <div className="opening-mark">
        <PinMark className="h-16 w-12" />
        <Wordmark className="text-[clamp(44px,9vw,72px)]" />
        <p className="opening-line">Where to?</p>
      </div>
    </div>
  );
}
