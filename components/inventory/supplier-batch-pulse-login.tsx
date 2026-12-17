"use client";

import Link from "next/link";
import { useState, type CSSProperties, type FormEvent } from "react";
import { ArrowUpRight, Eye, EyeOff } from "lucide-react";

import { KioskLogoMark } from "@/components/brand/kiosk-logo-mark";
import { APP_ROUTES } from "@/lib/config";
import type {
  SupplierPulseRow,
  SupplierPulseTone,
} from "@/lib/supplier-batch-pulse";
import { cn } from "@/lib/utils";

import styles from "./supplier-batch-pulse.module.css";

const TONE_CLASS: Record<SupplierPulseTone, string> = {
  behind: styles.toneBehind,
  working: styles.toneWorking,
  turning: styles.toneTurning,
  almost: styles.toneAlmost,
  resolved: styles.toneResolved,
};

function emailLooksValid(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

export type SupplierPulseLoginProps = {
  previewRow: SupplierPulseRow | null;
  onSubmit: (email: string) => void;
};

/**
 * The entry to the /dev/batch-pulse preview.
 *
 * This is a design preview, not a real credential check. The form teaches the
 * shape of the real sign-in (email, secret, one forest action) and the one
 * requirement is that both fields are filled; the parent then runs the slow-load
 * theatre. No credentials leave the tab.
 */
export function SupplierPulseLogin({
  previewRow,
  onSubmit,
}: SupplierPulseLoginProps) {
  const [email, setEmail] = useState("owner@palmart.co.ke");
  const [password, setPassword] = useState("preview");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const cleanEmail = email.trim();
    if (!cleanEmail) {
      setError("Enter the email you use for this shop.");
      return;
    }
    if (!emailLooksValid(cleanEmail)) {
      setError("That email needs an @ and a domain, like you@shop.co.ke.");
      return;
    }
    if (!password) {
      setError("Enter any password to open the preview.");
      return;
    }
    setError("");
    onSubmit(cleanEmail);
  };

  return (
    <div className={cn(styles.theme, styles.loginPage)}>
      <header className={styles.loginTop}>
        <div className={styles.brandLockup}>
          <KioskLogoMark
            size={26}
            variant="auth"
            plain
            className={styles.brandMark}
          />
          <span className={styles.brandWord}>Kiosk</span>
          <span className={styles.brandSub}>Inventory · Palmart, Westlands</span>
        </div>
        <span className={styles.previewBadge}>Design preview</span>
      </header>

      <main className={styles.loginGrid}>
        <section className={styles.loginStory} aria-labelledby="pulse-story-title">
          <h1 id="pulse-story-title" className={styles.storyTitle}>
            Every delivery
            <span className={styles.storyItalic}>tells you something.</span>
          </h1>
          <p className={styles.storyCopy}>
            Ten batches back, every supplier, one quiet board. See who is moving
            stock — and who is leaving it on the shelf.
          </p>

          {previewRow ? (
            <div className={styles.storyStrip}>
              <div className={styles.storyStripHead}>
                <span>One supplier · last ten deliveries</span>
                <span className={styles.storyStripName}>
                  {previewRow.supplierName}
                </span>
              </div>
              <div className={styles.storyStripRow} aria-hidden="true">
                {previewRow.cells.map((cell, index) =>
                  cell ? (
                    <span
                      key={cell.batch.id}
                      className={cn(
                        styles.storyCell,
                        TONE_CLASS[cell.tone],
                      )}
                      style={
                        {
                          "--tile-index": index,
                        } as CSSProperties
                      }
                      title={`${cell.percent}% sold · ${cell.statusLabel}`}
                    >
                      {cell.percent}
                    </span>
                  ) : (
                    <span
                      key={`empty-${index}`}
                      className={cn(styles.storyCell, styles.storyCellEmpty)}
                    >
                      —
                    </span>
                  ),
                )}
              </div>
              <div className={styles.storyStripFoot}>
                <span>
                  <span className={styles.storyStripStrong}>
                    Oldest → newest.
                  </span>{" "}
                  The rightmost tile is the latest batch.
                </span>
                <span>{previewRow.averagePercent ?? 0}% sold on average</span>
              </div>
            </div>
          ) : null}
        </section>

        <section
          className={styles.loginPanel}
          aria-labelledby="pulse-login-title"
        >
          <h2 id="pulse-login-title" className={styles.loginPanelTitle}>
            Open your batch book.
          </h2>
          <p className={styles.loginPanelCopy}>
            The last ten deliveries for every supplier, sorted by how much has
            sold. Sign in to take a look around the preview.
          </p>

          <form noValidate onSubmit={handleSubmit} className={styles.loginForm}>
            <div className={styles.field}>
              <div className={styles.fieldTop}>
                <label className={styles.fieldLabel} htmlFor="pulse-preview-email">
                  Email
                </label>
                <span className={styles.fieldHint}>any email</span>
              </div>
              <input
                id="pulse-preview-email"
                className={styles.loginInput}
                type="email"
                name="email"
                autoComplete="username"
                autoCapitalize="none"
                spellCheck={false}
                value={email}
                onChange={(event) => {
                  setEmail(event.target.value);
                  if (error) setError("");
                }}
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? "pulse-login-error" : undefined}
                placeholder="you@shop.co.ke"
              />
            </div>

            <div className={styles.field}>
              <div className={styles.fieldTop}>
                <label
                  className={styles.fieldLabel}
                  htmlFor="pulse-preview-password"
                >
                  Password
                </label>
                <span className={styles.fieldHint}>any password</span>
              </div>
              <div className={styles.passwordWrap}>
                <input
                  id="pulse-preview-password"
                  className={styles.loginInput}
                  type={showPassword ? "text" : "password"}
                  name="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(event) => {
                    setPassword(event.target.value);
                    if (error) setError("");
                  }}
                  aria-invalid={error ? true : undefined}
                  aria-describedby={error ? "pulse-login-error" : undefined}
                  placeholder="Enter any password"
                />
                <button
                  type="button"
                  className={styles.passwordToggle}
                  onClick={() => setShowPassword((visible) => !visible)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  aria-pressed={showPassword}
                >
                  {showPassword ? (
                    <EyeOff size={16} aria-hidden="true" />
                  ) : (
                    <Eye size={16} aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>

            {error ? (
              <p
                id="pulse-login-error"
                className={styles.errorAlert}
                role="alert"
              >
                {error}
              </p>
            ) : null}

            <button type="submit" className={styles.submitButton}>
              <span>Open batch pulse</span>
              <ArrowUpRight
                className={styles.submitArrow}
                aria-hidden="true"
              />
            </button>
          </form>

          <p className={styles.loginNote}>
            <span className={styles.noteMark} aria-hidden="true">
              i
            </span>
            <span>
              <strong>Design preview only.</strong> Any email and password will
              open the board. Nothing is sent, saved, or checked against a real
              account.
            </span>
          </p>

          <div className={styles.loginFoot}>
            <span>Kiosk Inventory · Supplier pulse</span>
            <Link href={APP_ROUTES.staffLogin}>The real staff sign-in</Link>
          </div>
        </section>
      </main>
    </div>
  );
}
