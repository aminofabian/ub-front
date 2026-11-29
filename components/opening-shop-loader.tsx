"use client";

import type { CSSProperties } from "react";

import { OpeningLoaderGate } from "@/components/opening-loader-gate";
import { useOptionalTenant, useFeatureFlags } from "@/components/providers/tenant-provider";
import { PLATFORM_APP_ICON_SRC } from "@/lib/platform-brand-assets";
import {
  deepenHex,
  isOpeningLoaderNamed,
  openingAwningColor,
  openingSignName,
  openingStatusLine,
} from "@/lib/opening-loader-settings";

/**
 * The shop door, painted from the public host flags. Those flags already say
 * what an unpaid shop is allowed to show, so this does not ask billing again.
 * Shoppers are not signed in.
 */

const AWNING_STRIPES = 12;
const AWNING_WIDTH = 240;
const AWNING_DROP = AWNING_WIDTH / AWNING_STRIPES;

const AWNING_PATH = `M0 0H${AWNING_WIDTH}V17${`q-${AWNING_DROP / 2} 6 -${AWNING_DROP} 0`.repeat(
  AWNING_STRIPES,
)}Z`;

function Awning() {
  return (
    <svg
      className="kiosk-shop-awning"
      viewBox={`0 0 ${AWNING_WIDTH} 26`}
      width={AWNING_WIDTH}
      height={26}
      aria-hidden
    >
      <defs>
        <clipPath id="kiosk-shop-awning-clip">
          <path d={AWNING_PATH} />
        </clipPath>
      </defs>
      <g clipPath="url(#kiosk-shop-awning-clip)">
        {Array.from({ length: AWNING_STRIPES }, (_, index) => (
          <rect
            key={index}
            x={index * AWNING_DROP}
            width={AWNING_DROP}
            height={26}
            className={
              index % 2 === 0
                ? "kiosk-shop-awning-stripe"
                : "kiosk-shop-awning-stripe kiosk-shop-awning-stripe--alt"
            }
          />
        ))}
        <rect className="kiosk-shop-awning-rail" width={AWNING_WIDTH} height={4} />
      </g>
    </svg>
  );
}

export function OpeningShopLoader() {
  const tenant = useOptionalTenant();
  const flags = useFeatureFlags();
  const named = isOpeningLoaderNamed(flags);
  const sign = named
    ? openingSignName(tenant?.branding.displayName || tenant?.tenantName)
    : null;
  const status = openingStatusLine(sign);
  const logo = sign ? tenant?.branding.logoUrl : null;
  const awning = sign ? openingAwningColor(tenant?.branding.primaryColor) : null;
  const style: CSSProperties | undefined = awning
    ? ({
        "--ks-brand": awning,
        "--ks-brand-deep": deepenHex(awning),
      } as CSSProperties)
    : undefined;
  const nameClass =
    sign == null
      ? "kiosk-shop-name"
      : sign.length > 14
        ? "kiosk-shop-name kiosk-shop-name--long"
        : sign.length > 8
          ? "kiosk-shop-name kiosk-shop-name--medium"
          : "kiosk-shop-name";

  return (
    <OpeningLoaderGate>
      <div className="kiosk-shop-loader" role="status" aria-live="polite" style={style}>
        <span className="sr-only">{status}</span>

        <div className="kiosk-shop-stage">
          <div className="kiosk-shop" aria-hidden="true">
            <div className="kiosk-shop-wall" />

            <div
              className={
                logo
                  ? "kiosk-shop-fascia"
                  : "kiosk-shop-fascia kiosk-shop-fascia--word"
              }
            >
              {logo ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  className="kiosk-shop-mark"
                  src={logo}
                  alt=""
                  width={24}
                  height={24}
                  draggable={false}
                />
              ) : sign ? null : (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  className="kiosk-shop-mark"
                  src={PLATFORM_APP_ICON_SRC}
                  alt=""
                  width={24}
                  height={24}
                  draggable={false}
                />
              )}
              <span className={nameClass}>{sign ?? "Kiosk"}</span>
            </div>

            <Awning />

            <div className="kiosk-shop-window kiosk-shop-window--left" />
            <div className="kiosk-shop-window kiosk-shop-window--right" />

            <div className="kiosk-shop-doorway">
              <div className="kiosk-shop-interior">
                <div className="kiosk-shop-shelf kiosk-shop-shelf--upper">
                  <span className="kiosk-shop-jar" />
                  <span className="kiosk-shop-box" />
                  <span className="kiosk-shop-bottle" />
                </div>
                <div className="kiosk-shop-shelf kiosk-shop-shelf--lower">
                  <span className="kiosk-shop-can" />
                  <span className="kiosk-shop-tall" />
                  <span className="kiosk-shop-jar" />
                </div>
              </div>

              <div className="kiosk-shop-door">
                <span className="kiosk-shop-glass" />
                <span className="kiosk-shop-panel kiosk-shop-panel--upper" />
                <span className="kiosk-shop-panel kiosk-shop-panel--lower" />
                <span className="kiosk-shop-handle" />
              </div>
            </div>

            <div className="kiosk-shop-spill" />
            <div className="kiosk-shop-ground" />
          </div>

          <div className="kiosk-shop-foot">
            <p className="kiosk-shop-status" aria-hidden="true">
              {status}
            </p>
            <span className="kiosk-shop-bar" aria-hidden="true" />
          </div>
        </div>
      </div>
    </OpeningLoaderGate>
  );
}
