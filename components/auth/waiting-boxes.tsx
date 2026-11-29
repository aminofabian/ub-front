"use client";

import { useId, useLayoutEffect, useRef, type ReactNode } from "react";

import { cn } from "@/lib/utils";

import styles from "./waiting-boxes.module.css";

type Slot = {
  x: number;
  y: number;
  r: number;
};

/** Bottom row, then the middle, then the top. One crate at a time. */
const SLOTS: Slot[] = [
  { x: 360, y: 270, r: -1.5 },
  { x: 448, y: 270, r: 1.2 },
  { x: 536, y: 270, r: -0.8 },
  { x: 404, y: 201, r: 1 },
  { x: 492, y: 201, r: -1.2 },
  { x: 448, y: 132, r: 0.8 },
];

const SC = 0.7;
const BY = 270;
const MX = 165;
const EX = 12;
const T0 = 0.22;
const GAP = 0.62;
const D = 1;
const PACKED_AT = T0 + (SLOTS.length - 1) * GAP + D;

/** Terracotta while the line is working. Forest once the pallet is full. */
const WORKING = "#a55237";
const DONE = "#1d4b3b";
/** Stamp sits under the head, then travels down to the lid. */
const STAMP_Y = 168;
const STAMP_DROP = 52;
const ROD_Y = 160;
const ROD_H = 10;

type WaitingBoxesProps = {
  size?: "stage" | "compact" | "mini";
  /** Pin the finished pallet. Used once the wait needs a person to act. */
  hold?: boolean;
  className?: string;
  children?: ReactNode;
};

type Pose = {
  x: number;
  y: number;
  rot: number;
  /** 1 open, 0 shut. */
  lid: number;
  mark: number;
  sx: number;
  sy: number;
  a: number;
  air: number;
  landed: boolean;
  /** 0..1, how far the stamp is through this crate. */
  press: number;
};

function clamp(value: number, min = 0, max = 1) {
  return Math.min(max, Math.max(min, value));
}

function easeOut(t: number) {
  return 1 - (1 - t) ** 3;
}

function easeInOut(t: number) {
  return t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
}

function restPose(index: number): Pose {
  const slot = SLOTS[index];
  return {
    x: slot.x,
    y: slot.y,
    rot: slot.r,
    lid: 0,
    mark: 1,
    sx: 1,
    sy: 1,
    a: 1,
    air: 0,
    landed: true,
    press: 0,
  };
}

/**
 * Ride in on the belt, lid shuts, stamp marks the lid, hop onto the pallet.
 * Nothing leaves, and nothing is rebuilt.
 */
function poseOf(index: number, t: number): Pose {
  const slot = SLOTS[index];
  const u = (t - (T0 + index * GAP)) / D;
  if (u >= 1) {
    const since = t - (T0 + index * GAP + D);
    const sy = 1 - 0.1 * Math.exp(-since * 8) * Math.sin(since * 22);
    return {
      ...restPose(index),
      sy,
      sx: sy < 1 ? 1 + (1 - sy) * 0.55 : 1,
    };
  }
  if (u <= 0) {
    return {
      x: EX,
      y: BY,
      rot: 0,
      lid: 1,
      mark: 0,
      sx: 1,
      sy: 1,
      a: 0,
      air: 0,
      landed: false,
      press: 0,
    };
  }

  let x = MX;
  let y = BY;
  let rot = 0;
  let lid = 0;
  let mark = 0;
  let sy = 1;
  let a = 1;
  let air = 0;
  let press = 0;

  if (u < 0.32) {
    const v = u / 0.32;
    x = EX + (MX - EX) * easeOut(v);
    lid = 1;
    a = clamp((x - EX) / 42);
  } else if (u < 0.46) {
    const v = (u - 0.32) / 0.14;
    lid = 1 - easeInOut(v);
    if (v > 0.82) sy = 1 - 0.03 * Math.sin((Math.PI * (v - 0.82)) / 0.18);
  } else if (u < 0.64) {
    const v = (u - 0.46) / 0.18;
    press = Math.sin(Math.PI * v);
    sy = 1 - 0.055 * press;
    mark = v > 0.42 ? easeOut(clamp((v - 0.42) / 0.28)) : 0;
  } else {
    const v = (u - 0.64) / 0.36;
    const along = easeInOut(v);
    const arc = 128 * v * (1 - v);
    x = MX + (slot.x - MX) * along;
    y = BY + (slot.y - BY) * along - arc;
    rot = slot.r * along - 5 * Math.sin(Math.PI * v) * (1 - along);
    air = arc / 90;
    mark = 1;
  }

  return {
    x,
    y,
    rot,
    lid,
    mark,
    sy,
    sx: sy < 1 ? 1 + (1 - sy) * 0.55 : 1,
    a,
    air,
    landed: false,
    press,
  };
}

function spring(v: number, x: number, target: number, k: number, c: number, dt: number) {
  return v + (-k * (x - target) - c * v) * dt;
}

/**
 * A crate is packed once: onto the belt, under the stamp, then onto the pallet.
 * The line under the words fills with each crate and stays full.
 */
export function WaitingBoxes({
  size = "stage",
  hold = false,
  className,
  children,
}: WaitingBoxesProps) {
  const rawId = useId().replace(/:/g, "");
  const svgRef = useRef<SVGSVGElement>(null);
  const pileRef = useRef<SVGEllipseElement>(null);
  const stampRef = useRef<SVGGElement>(null);
  const rodRef = useRef<SVGGElement>(null);
  const lightRef = useRef<SVGCircleElement>(null);
  const fillRef = useRef<HTMLSpanElement>(null);
  const holdRef = useRef(hold);
  holdRef.current = hold;

  useLayoutEffect(() => {
    const stage = svgRef.current;
    if (!stage) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const still = reduce || size === "mini";
    const nodes = Array.from(stage.querySelectorAll<SVGGElement>("[data-crate]"));
    const state = nodes.map((g, index) => {
      const sh = g.querySelector<SVGGElement>("[data-sh]");
      const art = g.querySelector<SVGGElement>("[data-art]");
      const lid = g.querySelector<SVGGElement>("[data-lid]");
      const mark = g.querySelector<SVGGElement>("[data-mark]");
      if (!sh || !art || !lid || !mark) {
        throw new Error("Crate markup is missing a part");
      }
      return {
        g,
        sh,
        art,
        lid,
        mark,
        index,
        dx: 0,
        dy: 0,
        vx: 0,
        vy: 0,
        r: 0,
        vr: 0,
        lift: 0,
        vlift: 0,
        dragging: false,
        tx: 0,
        ty: 0,
        px: 0,
        py: 0,
        dvx: 0,
        dvy: 0,
      };
    });

    const point = stage.createSVGPoint();
    const toSvg = (event: PointerEvent) => {
      point.x = event.clientX;
      point.y = event.clientY;
      const matrix = stage.getScreenCTM();
      if (!matrix) return { x: event.clientX, y: event.clientY };
      const mapped = point.matrixTransform(matrix.inverse());
      return { x: mapped.x, y: mapped.y };
    };

    let active: (typeof state)[number] | null = null;
    const onDown = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      const g = target.closest("[data-crate]");
      if (!(g instanceof SVGGElement)) return;
      const crate = state[Number(g.dataset.crate)];
      if (!crate || g.dataset.ready !== "true") return;
      const p = toSvg(event);
      active = crate;
      crate.dragging = true;
      crate.px = p.x - crate.dx;
      crate.py = p.y - crate.dy;
      crate.tx = crate.dx;
      crate.ty = crate.dy;
      crate.dvx = 0;
      crate.dvy = 0;
      g.parentNode?.appendChild(g);
      g.dataset.dragging = "true";
      stage.setPointerCapture?.(event.pointerId);
      event.preventDefault();
    };
    const onMove = (event: PointerEvent) => {
      if (!active) return;
      const p = toSvg(event);
      active.tx = clamp(p.x - active.px, -240, 200);
      active.ty = clamp(p.y - active.py, -200, 50);
    };
    const release = () => {
      if (!active) return;
      const crate = active;
      active = null;
      crate.dragging = false;
      delete crate.g.dataset.dragging;
      crate.vx = clamp(crate.dvx, -600, 600);
      crate.vy = clamp(crate.dvy, -700, 600);
    };

    stage.addEventListener("pointermove", onMove);
    stage.addEventListener("pointerup", release);
    stage.addEventListener("pointercancel", release);

    let packedShown = -1;
    let last = performance.now();
    let started = last;
    let frame = 0;
    let looping = false;

    const ensure = () => {
      if (looping) return;
      looping = true;
      last = performance.now();
      frame = window.requestAnimationFrame(tick);
    };

    const tick = (now: number) => {
      const dt = Math.min(0.032, (now - last) / 1000);
      last = now;
      const elapsed = (now - started) / 1000;
      const pinned = still || holdRef.current;
      const t = pinned ? PACKED_AT + 1 : elapsed;

      let packed = 0;
      let press = 0;
      for (const crate of state) {
        const pose = pinned ? restPose(crate.index) : poseOf(crate.index, t);
        if (pose.landed) packed += 1;
        if (pose.press > press) press = pose.press;

        if (crate.dragging && dt > 0) {
          const px = crate.dx;
          const py = crate.dy;
          const follow = Math.min(1, dt * 28);
          crate.dx += (crate.tx - crate.dx) * follow;
          crate.dy += (crate.ty - crate.dy) * follow;
          crate.dvx += ((crate.dx - px) / dt - crate.dvx) * 0.35;
          crate.dvy += ((crate.dy - py) / dt - crate.dvy) * 0.35;
          crate.vlift = spring(crate.vlift, crate.lift, 1, 260, 22, dt);
          crate.lift += crate.vlift * dt;
          crate.vr = spring(crate.vr, crate.r, clamp(crate.dvx * 0.025, -14, 14), 220, 18, dt);
          crate.r += crate.vr * dt;
        } else if (!crate.dragging) {
          crate.vx = spring(crate.vx, crate.dx, 0, 150, 17, dt);
          crate.dx += crate.vx * dt;
          crate.vy = spring(crate.vy, crate.dy, 0, 150, 17, dt);
          crate.dy += crate.vy * dt;
          crate.vlift = spring(crate.vlift, crate.lift, 0, 260, 24, dt);
          crate.lift += crate.vlift * dt;
          crate.vr = spring(crate.vr, crate.r, 0, 190, 15, dt);
          crate.r += crate.vr * dt;
        }

        const lifted = Math.max(0, crate.lift);
        const elev = Math.min(1.4, lifted + pose.air + Math.max(0, -crate.dy) / 90);
        const scale = SC * (1 + lifted * 0.06);
        const ready = pose.landed && pose.a > 0.9;
        if (ready) crate.g.dataset.ready = "true";
        else delete crate.g.dataset.ready;

        crate.g.style.opacity = pose.a.toFixed(3);
        crate.g.setAttribute(
          "transform",
          `translate(${(pose.x + crate.dx).toFixed(2)},${(pose.y + crate.dy).toFixed(2)})`,
        );
        crate.art.setAttribute(
          "transform",
          `rotate(${(pose.rot + crate.r).toFixed(2)}) scale(${(scale * pose.sx).toFixed(4)},${(scale * pose.sy).toFixed(4)})`,
        );
        crate.lid.setAttribute(
          "transform",
          `rotate(${(-52 * pose.lid).toFixed(2)} -58 -24)`,
        );
        crate.mark.setAttribute("opacity", pose.mark.toFixed(3));
        crate.sh.setAttribute(
          "transform",
          `scale(${SC}) rotate(${pose.rot.toFixed(2)}) translate(${(elev * 5).toFixed(1)},${(8 + elev * 16).toFixed(1)}) scale(${(1 + elev * 0.06).toFixed(3)})`,
        );
        crate.sh.setAttribute("opacity", (0.05 + Math.min(0.14, elev * 0.12)).toFixed(3));
      }

      const drop = STAMP_DROP * press;
      stampRef.current?.setAttribute("transform", `translate(0,${(STAMP_Y + drop).toFixed(2)})`);
      rodRef.current?.setAttribute(
        "transform",
        `translate(163,${ROD_Y}) scale(1,${((ROD_H + drop) / ROD_H).toFixed(3)})`,
      );
      if (lightRef.current) {
        lightRef.current.style.fill = packed === SLOTS.length ? DONE : WORKING;
      }
      pileRef.current?.setAttribute("opacity", (0.16 * clamp(packed / 3)).toFixed(3));

      if (size !== "mini" && fillRef.current && packed !== packedShown) {
        packedShown = packed;
        fillRef.current.style.transform = `scaleX(${packed / SLOTS.length})`;
      }

      const restless = state.some(
        (crate) =>
          crate.dragging ||
          Math.abs(crate.vx) > 8 ||
          Math.abs(crate.vy) > 8 ||
          Math.abs(crate.dx) > 0.6 ||
          Math.abs(crate.dy) > 0.6 ||
          Math.abs(crate.r) > 0.4 ||
          crate.lift > 0.02,
      );
      const packing = !pinned && elapsed < PACKED_AT + 0.45;
      if (restless || packing) {
        looping = true;
        frame = window.requestAnimationFrame(tick);
      } else {
        looping = false;
      }
    };

    const wake = (event: PointerEvent) => {
      ensure();
      onDown(event);
    };
    stage.addEventListener("pointerdown", wake);
    tick(performance.now());
    return () => {
      window.cancelAnimationFrame(frame);
      stage.removeEventListener("pointerdown", wake);
      stage.removeEventListener("pointermove", onMove);
      stage.removeEventListener("pointerup", release);
      stage.removeEventListener("pointercancel", release);
    };
  }, [size]);

  const p = rawId;
  const viewBox = size === "mini" ? "312 88 276 248" : "0 72 640 276";

  return (
    <div className={cn(styles.loader, className)} data-size={size}>
      <svg
        ref={svgRef}
        className={styles.stage}
        viewBox={viewBox}
        role="presentation"
        aria-hidden="true"
      >
        <defs>
          <filter id={`${p}-floor`} x="-20%" y="-160%" width="140%" height="420%">
            <feGaussianBlur stdDeviation="7" />
          </filter>
        </defs>

        <ellipse
          ref={pileRef}
          cx="448"
          cy="332"
          rx="128"
          ry="8"
          fill="#121a16"
          opacity="0.1"
          filter={`url(#${p}-floor)`}
        />

        <g pointerEvents="none">
          <rect x="4" y="308" width="292" height="10" rx="2" fill="#121a16" />
          <rect x="10" y="310" width="8" height="6" rx="1" fill="#fcfaf5" opacity="0.22" />
          <rect x="282" y="310" width="8" height="6" rx="1" fill="#fcfaf5" opacity="0.22" />
        </g>

        <g pointerEvents="none">
          <rect x="338" y="314" width="16" height="10" rx="1" fill="#121a16" opacity="0.28" />
          <rect x="440" y="314" width="16" height="10" rx="1" fill="#121a16" opacity="0.28" />
          <rect x="542" y="314" width="16" height="10" rx="1" fill="#121a16" opacity="0.28" />
          <rect x="320" y="304" width="256" height="8" rx="2" fill="#efebe2" />
          <rect x="320" y="304" width="256" height="1" fill="#121a16" opacity="0.12" />
        </g>

        {SLOTS.map((slot, index) => (
          <g key={index} data-crate={index} transform={`translate(${slot.x} ${slot.y})`}>
            <g data-sh="" opacity="0.05" transform={`scale(${SC})`}>
              <ellipse cx="0" cy="42" rx="46" ry="8" fill="#121a16" />
            </g>
            <g data-art="" transform={`rotate(${slot.r}) scale(${SC})`}>
              <rect x="-44" y="-40" width="88" height="10" rx="2" fill="#121a16" opacity="0.14" />
              <rect x="-54" y="-30" width="108" height="78" rx="4" fill="#efebe2" />
              <line x1="0" y1="-30" x2="0" y2="48" stroke="#121a16" strokeOpacity=".12" />
              <g data-lid="">
                <rect x="-60" y="-50" width="120" height="30" rx="3" fill="#fcfaf5" />
                <rect x="-60" y="-23" width="120" height="2" fill="#121a16" opacity=".1" />
                <g data-mark="" opacity="1">
                  <rect x="-5" y="-40" width="10" height="10" rx="2" fill="#1d4b3b" />
                </g>
              </g>
            </g>
          </g>
        ))}

        <g pointerEvents="none">
          <rect x="112" y="164" width="6" height="140" rx="1" fill="#121a16" opacity="0.28" />
          <rect x="212" y="164" width="6" height="140" rx="1" fill="#121a16" opacity="0.28" />
          <rect x="106" y="300" width="18" height="4" rx="1" fill="#121a16" opacity="0.4" />
          <rect x="206" y="300" width="18" height="4" rx="1" fill="#121a16" opacity="0.4" />
          <g ref={rodRef} transform="translate(163, 160)">
            <rect x="-1.5" y="0" width="3" height="10" rx="1" fill="#121a16" opacity="0.45" />
          </g>
          <g ref={stampRef} data-press="" transform="translate(0, 168)">
            <rect x="149" y="0" width="32" height="12" rx="2" fill="#1d4b3b" />
            <rect x="153" y="12" width="24" height="2.5" rx="1" fill="#163b2e" />
          </g>
          <rect
            x="98"
            y="134"
            width="134"
            height="28"
            rx="2"
            fill="#fcfaf5"
            stroke="#121a16"
            strokeOpacity="0.1"
          />
          <rect x="108" y="156" width="114" height="2" fill="#1d4b3b" />
          <circle ref={lightRef} cx="116" cy="147" r="3.4" fill={DONE} />
        </g>
      </svg>

      {children}

      <div className={styles.track} aria-hidden="true">
        <span ref={fillRef} className={styles.fill} />
      </div>
    </div>
  );
}
