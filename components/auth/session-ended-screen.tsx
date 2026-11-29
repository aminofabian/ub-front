"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { ArrowRight } from "lucide-react";
import Link from "next/link";

import motion from "@/components/auth/sign-in-motion.module.css";
import { APP_ROUTES } from "@/lib/config";
import { signOutClientAndRedirectToLogin } from "@/lib/auth";

const AUTO_REDIRECT_MS = 4_000;

/**
 * Full-screen sign-in prompt when the session cannot be restored.
 * No error toast, no "expired" copy — just the next action.
 */
export function SessionEndedScreen() {
  const [countdown, setCountdown] = useState(
    Math.ceil(AUTO_REDIRECT_MS / 1000),
  );
  const redirected = useRef(false);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (redirected.current) {
        return;
      }
      redirected.current = true;
      signOutClientAndRedirectToLogin("session ended", {
        notice: "session-ended",
      });
    }, AUTO_REDIRECT_MS);
    const interval = window.setInterval(() => {
      setCountdown((n) => Math.max(0, n - 1));
    }, 1_000);
    return () => {
      window.clearTimeout(timer);
      window.clearInterval(interval);
    };
  }, []);

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#f4f1ea] px-5 py-10 text-[#121a16]">
      <div className={`${motion.rise} w-full max-w-[26rem]`}>
        <h1 className="font-serif text-[clamp(2rem,6vw,2.6rem)] font-medium leading-[1.05] tracking-[-0.02em]">
          Please sign in to continue
        </h1>
        <p className="mt-3 max-w-[34ch] text-[15px] leading-relaxed text-[#556159]">
          You&apos;ll pick up where you left off. Nothing you saved is lost.
        </p>
        <Link
          href={`${APP_ROUTES.staffLogin}?notice=session-ended`}
          className={`${motion.endedCta} mt-7 flex h-14 w-full items-center justify-center gap-2 rounded-[2px] bg-[#1d4b3b] text-base font-semibold text-[#fcfaf5] shadow-[0_10px_24px_-14px_rgba(18,26,22,0.55)] outline-none transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] focus-visible:ring-2 focus-visible:ring-[#1d4b3b] focus-visible:ring-offset-2 focus-visible:ring-offset-[#f4f1ea] active:scale-[0.98]`}
          style={{ "--sim-countdown": `${AUTO_REDIRECT_MS}ms` } as CSSProperties}
        >
          <span className={motion.endedFill} aria-hidden />
          <span>Sign in</span>
          <span className="inline-flex">
            <ArrowRight className={`${motion.ctaArrow} size-[18px]`} aria-hidden />
          </span>
        </Link>
        <p
          className="mt-3 font-mono text-xs tabular-nums text-[#626d66]"
          aria-live="polite"
        >
          {countdown > 0
            ? `Opening sign-in in ${countdown}s…`
            : "Opening sign-in…"}
        </p>
      </div>
    </div>
  );
}
