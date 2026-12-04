"use client";

import { Loader2 } from "lucide-react";
import { useId, useState } from "react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type DesktopResetOwnerDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  busy: boolean;
  error: string;
  onConfirm: (owner: { email: string; password: string }) => void;
};

/**
 * "Set up this till again" wipes this PC's copy of the shop, so the backend
 * only allows it with the shop owner's email and password.
 */
export function DesktopResetOwnerDialog({
  open,
  onOpenChange,
  busy,
  error,
  onConfirm,
}: DesktopResetOwnerDialogProps) {
  const emailId = useId();
  const passwordId = useId();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (busy) return;
        if (!next) setPassword("");
        onOpenChange(next);
      }}
    >
      <DialogContent className="sm:max-w-md">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (busy || !email.trim() || !password) return;
            onConfirm({ email: email.trim().toLowerCase(), password });
          }}
        >
          <DialogHeader>
            <DialogTitle>Set up this till again?</DialogTitle>
            <DialogDescription>
              This backs up and then clears the shop on this till so you can
              connect a different one. Sales not yet sent online stay only in
              the backup. Nothing is deleted from your online shop. Only the
              shop owner can do this.
            </DialogDescription>
          </DialogHeader>
          <div className="mt-4 space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor={emailId}>Owner email</Label>
              <Input
                id={emailId}
                type="email"
                autoComplete="username"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                disabled={busy}
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor={passwordId}>Owner password</Label>
              <Input
                id={passwordId}
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                disabled={busy}
                required
              />
            </div>
            {error ? (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            ) : null}
          </div>
          <DialogFooter className="mt-5">
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={busy || !email.trim() || !password}>
              {busy ? (
                <>
                  <Loader2 className="size-4 animate-spin" aria-hidden />
                  Backing up and clearing…
                </>
              ) : (
                "Set up again"
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
