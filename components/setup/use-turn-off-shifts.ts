"use client";

import { useCallback, useRef, useState } from "react";
import { toast } from "sonner";

import { useDashboard } from "@/components/dashboard-provider";
import { useFeatureFlags } from "@/components/providers/tenant-provider";
import { updateBusiness } from "@/lib/api";
import { SHIFT_SETTINGS_FLAGS, isShiftsDisabled } from "@/lib/shift-settings";

/**
 * The one place the till UI turns shifts off or back on. Both the open/close-shift count and
 * Till settings go through it, so they cannot disagree.
 *
 * `setShiftsOff(true)` flips the flag locally first, then saves it:
 *  - Flipping first means every screen that reads the flag (the sale that was waiting on a
 *    shift, the shift shortcuts) has already re-rendered by the time the save resolves. Before,
 *    the waiting sale resumed with the old value, was blocked again, and had to be retried.
 *  - A second call while one is saving returns the same promise: one tap, one request.
 *  - The session reload can hand back a `businesses/me` read that started before the save;
 *    the flag is re-applied after it so a stale read cannot undo the switch.
 *  - A failed save puts the old value back and rejects with the API's message.
 *
 * `canChange` is false for people who cannot edit business settings.
 */
export function useShiftsSwitch(): {
  canChange: boolean;
  shiftsOff: boolean;
  saving: boolean;
  setShiftsOff: (off: boolean) => Promise<void>;
} {
  const { canManageBusinessSettings, refreshSession, patchLocalBusiness } =
    useDashboard();
  const shiftsOff = isShiftsDisabled(useFeatureFlags());
  const [saving, setSaving] = useState(false);
  const inflight = useRef<Promise<void> | null>(null);

  const setShiftsOff = useCallback(
    (off: boolean): Promise<void> => {
      if (inflight.current) {
        return inflight.current;
      }
      const apply = (value: boolean) =>
        patchLocalBusiness((current) => ({
          ...current,
          featureFlags: {
            ...(current.featureFlags ?? {}),
            [SHIFT_SETTINGS_FLAGS.disabled]: value,
          },
        }));
      const run = (async () => {
        setSaving(true);
        // Only "off" is applied ahead of the save. Turning shifts on makes the server close
        // the hidden shifts first; a till that checked for its shift before that would find
        // the hidden one still open and skip the opening count.
        if (off) apply(true);
        try {
          await updateBusiness({ featureFlags: { shiftsDisabled: off } });
        } catch (e) {
          if (off) apply(false);
          throw e;
        }
        // Saved. A failed or stale reload must not make the switch look unsaved.
        await refreshSession().catch(() => undefined);
        apply(off);
      })().finally(() => {
        inflight.current = null;
        setSaving(false);
      });
      inflight.current = run;
      return run;
    },
    [patchLocalBusiness, refreshSession],
  );

  return {
    canChange: canManageBusinessSettings,
    shiftsOff,
    saving,
    setShiftsOff,
  };
}

/**
 * The "sell without shifts" shortcut offered next to the open-shift count.
 *
 * Only people who can change business settings get it (`turnOff` is null for everyone else).
 * Rejects with the API's message when saving fails, so the dialog that called it can show
 * the reason in place.
 */
export function useTurnOffShifts(): { turnOff: (() => Promise<void>) | null } {
  const { canChange, setShiftsOff } = useShiftsSwitch();

  const turnOff = useCallback(async () => {
    await setShiftsOff(true);
    toast.success("Shifts are off. Tills now sell without opening one.");
  }, [setShiftsOff]);

  return { turnOff: canChange ? turnOff : null };
}
