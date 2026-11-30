"use client";

import { useEffect } from "react";

import { startStuckAnimationWatchdog } from "@/lib/stuck-animation-watchdog";

/** See {@link startStuckAnimationWatchdog}. Mounted once in the root layout. */
export function StuckAnimationWatchdog() {
  useEffect(() => startStuckAnimationWatchdog(), []);
  return null;
}
