"use client";

import { RefreshCw } from "lucide-react";
import { useEffect, useState } from "react";

import { WaitingBoxes } from "@/components/auth/waiting-boxes";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  hardReloadTill,
  isStaleClientFlagged,
  startStaleClientWatch,
  subscribeStaleClient,
} from "@/lib/stale-client";

import styles from "./stale-client-reload.module.css";

export function StaleClientReload() {
  const [open, setOpen] = useState(isStaleClientFlagged);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const stop = startStaleClientWatch();
    const unsub = subscribeStaleClient(() => setOpen(true));
    if (isStaleClientFlagged()) {
      setOpen(true);
    }
    return () => {
      stop();
      unsub();
    };
  }, []);

  if (!open) {
    return null;
  }

  // Dialog, not a custom overlay: an open modal disables body pointer-events
  // and only re-enables them on its own layer. z-index alone cannot win.
  return (
    <Dialog open>
      <DialogContent
        showCloseButton={false}
        overlayClassName="z-[400]"
        className="z-[410] w-[min(40rem,calc(100%-1.5rem))] max-w-[40rem] gap-0 border-[rgba(18,26,22,0.1)] bg-[#fcfaf5] p-6 sm:p-8"
        onPointerDownOutside={(event) => event.preventDefault()}
        onInteractOutside={(event) => event.preventDefault()}
        onEscapeKeyDown={(event) => event.preventDefault()}
      >
        <WaitingBoxes>
          <DialogTitle
            id="stale-client-title"
            className="font-serif mt-4 text-[clamp(1.7rem,4vw,2.05rem)] font-medium leading-none tracking-[-0.02em] text-[#121a16]"
          >
            Updating the app
          </DialogTitle>
          <DialogDescription
            id="stale-client-copy"
            className="mt-2.5 text-[clamp(0.875rem,2.2vw,1.03rem)] leading-snug text-[#556159]"
          >
            A new version is ready. Open tickets stay on this till.
          </DialogDescription>
        </WaitingBoxes>
        <button
          type="button"
          className={styles.btn}
          data-busy={busy ? "true" : "false"}
          disabled={busy}
          aria-busy={busy}
          onClick={() => {
            setBusy(true);
            void hardReloadTill();
          }}
        >
          <span className={styles.sheen} aria-hidden />
          <span className={styles.face}>
            <RefreshCw className={styles.icon} aria-hidden />
            <span className={styles.label}>
              <span className={styles.idle}>Reload till</span>
              <span className={styles.busy} aria-hidden={!busy}>
                Reloading
                <span className={styles.dots} aria-hidden>
                  <span>.</span>
                  <span>.</span>
                  <span>.</span>
                </span>
              </span>
            </span>
          </span>
        </button>
      </DialogContent>
    </Dialog>
  );
}
