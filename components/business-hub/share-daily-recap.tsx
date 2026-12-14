"use client";

import { useState } from "react";

import { Share2 } from "lucide-react";

import {
  buildRecapShareText,
  shopRecapDateLabel,
  shopRecapFileDay,
  whatsAppShareUrl,
  type DailyRecapModel,
} from "@/lib/business-hub/daily-recap";
import { canvasToPngBlob, drawDailyRecap } from "@/lib/business-hub/draw-daily-recap";

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.rel = "noopener";
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

/**
 * Builds the recap image in the click, then hands it to the system share sheet
 * (WhatsApp is one of the targets on a phone). If the sheet cannot take a file,
 * the image downloads and WhatsApp opens with the same words.
 */
export function ShareDailyRecap({ model }: { model: DailyRecapModel }) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onShare() {
    setError(null);
    setBusy(true);
    try {
      const text = buildRecapShareText({
        shopName: model.shopName,
        dateLabel: model.dateLabel,
        amountLine: model.amountLine,
        story: model.story,
      });
      const blob = canvasToPngBlob(drawDailyRecap(model));
      const file = new File([blob], `recap-${model.fileDay}.png`, {
        type: "image/png",
      });
      const payload = { files: [file], text, title: "Today's recap" };
      if (typeof navigator !== "undefined" && navigator.canShare?.(payload)) {
        await navigator.share(payload);
        return;
      }
      downloadBlob(blob, file.name);
      window.open(whatsAppShareUrl(text), "_blank", "noopener,noreferrer");
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      setError("Couldn't share the recap. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-3">
      <button
        type="button"
        onClick={() => {
          void onShare();
        }}
        disabled={busy}
        className="inline-flex min-h-9 items-center gap-1.5 rounded-[2px] text-[13px] font-semibold text-[#C6F6DC] transition-opacity focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C6F6DC] disabled:opacity-60"
      >
        <Share2 className="size-3.5" aria-hidden />
        {busy ? "Preparing recap…" : "Share recap"}
      </button>
      {error ? (
        <p className="mt-1 text-[12px] text-[#E4B8A6]" role="alert">
          {error}
        </p>
      ) : (
        <p className="mt-0.5 max-w-[22rem] text-[12px] leading-snug text-[rgba(244,242,236,0.7)]">
          The card goes to WhatsApp from the share sheet.
        </p>
      )}
    </div>
  );
}

export function recapModelFromHero(input: {
  shopName: string;
  amountLine: string;
  story: string;
  paceLine: string | null;
  bestLabel: string | null;
  bestAmount: string | null;
  windowLine: string;
  averageLine: string;
  bars: DailyRecapModel["bars"];
  now?: Date;
}): DailyRecapModel {
  const now = input.now ?? new Date();
  return {
    shopName: input.shopName,
    dateLabel: shopRecapDateLabel(now),
    fileDay: shopRecapFileDay(now),
    amountLine: input.amountLine,
    story: input.story,
    paceLine: input.paceLine,
    bestLine:
      input.bestLabel && input.bestAmount
        ? `Strongest day: ${input.bestLabel}, ${input.bestAmount}`
        : null,
    windowLine: input.windowLine,
    averageLine: input.averageLine,
    bars: input.bars,
  };
}
