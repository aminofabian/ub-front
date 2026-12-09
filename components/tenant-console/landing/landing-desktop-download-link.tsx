"use client";

import { Download, Smartphone } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";

import { MicrosoftStoreMark } from "@/components/brand/microsoft-store-mark";
import {
  desktopAppInstallerUrl,
  desktopAppOsLabel,
  desktopAppPlatformsForOs,
  detectDesktopAppOs,
  fetchDesktopAppManifest,
  formatInstallerSize,
  KIOSK_POS_STORE_URL,
} from "@/lib/desktop-app-download";
import { detectMobileDeviceOs } from "@/lib/mobile-app-download";
import { ghostCtaClass } from "./landing-styles";

type DirectDownload = {
  href: string;
  label: string;
  caption: string;
  /** Opens the Microsoft Store listing instead of saving an installer. */
  external?: boolean;
};

/**
 * "Download" button for the landing hero.
 *
 * Phones/tablets get "Get the mobile app" → /download#mobile. Windows opens
 * the Microsoft Store listing for Kiosk POS. On other desktops, when exactly
 * one published installer matches the visitor's OS the button downloads it
 * directly; otherwise it goes to /download. The manifest is fetched
 * client-side, so the non-Windows button is a safe link until that resolves.
 */
export function LandingDesktopDownloadLink() {
  const [onPhone, setOnPhone] = useState(false);
  const [direct, setDirect] = useState<DirectDownload | null>(null);

  useEffect(() => {
    if (detectMobileDeviceOs() !== "other") {
      setOnPhone(true);
      return;
    }
    const os = detectDesktopAppOs();
    if (os === "windows") {
      setDirect({
        href: KIOSK_POS_STORE_URL,
        label: "Get it from Microsoft Store",
        caption: "Windows 10 and 11",
        external: true,
      });
      return;
    }
    let cancelled = false;
    fetchDesktopAppManifest().then((manifest) => {
      if (cancelled || !manifest) return;
      const matches = desktopAppPlatformsForOs(manifest, os);
      if (matches.length === 1) {
        setDirect({
          href: desktopAppInstallerUrl(matches[0]),
          label: `Download for ${desktopAppOsLabel(matches[0].os)}`,
          caption: `v${manifest.version} · ${formatInstallerSize(
            matches[0].sizeBytes,
          )} · works offline`,
        });
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const buttonClass = `${ghostCtaClass} px-6 py-3.5`;

  if (onPhone) {
    return (
      <Link href="/download#mobile" className={buttonClass}>
        <Smartphone className="h-4 w-4 text-[var(--kiosk-gold)]" strokeWidth={2} aria-hidden />
        Get the mobile app
      </Link>
    );
  }

  const downloadIcon = (
    <Download className="h-4 w-4 text-[var(--kiosk-gold)]" strokeWidth={2} aria-hidden />
  );
  const storeIcon = <MicrosoftStoreMark className="h-4 w-4" />;

  if (direct) {
    return (
      <div className="flex flex-col items-start gap-1.5 sm:flex-row sm:items-center sm:gap-3">
        <a
          href={direct.href}
          {...(direct.external
            ? { target: "_blank", rel: "noopener noreferrer" }
            : { download: true })}
          className={buttonClass}
        >
          {direct.external ? storeIcon : downloadIcon}
          <span className="font-medium">{direct.label}</span>
        </a>
        <span className="font-mono text-[11px] text-[var(--kiosk-text-faint)]">
          {direct.caption}
        </span>
      </div>
    );
  }

  return (
    <Link href="/download" className={buttonClass}>
      {downloadIcon}
      <span className="font-medium">Download the desktop app</span>
    </Link>
  );
}
