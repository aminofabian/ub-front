"use client";

import { useEffect, useState } from "react";
import { Banknote, Check, Loader2, Smartphone, Undo2 } from "lucide-react";

import { showConfirmModal } from "@/components/confirm-modal";
import { FormDrawer } from "@/components/form-drawer";
import { TabPaymentActions } from "@/components/credits/tab-payment-actions";
import { SaleReceiptActions } from "@/components/sales/sale-receipt-actions";
import { Button } from "@/components/ui/button";
import {
  fetchCustomerCreditStatement,
  markCreditChargePaid,
  markCreditChargePending,
  type CreditStatementLineRecord,
} from "@/lib/api";
import {
  latestReversibleTabPayment,
  paymentSlipMatchesLatest,
  type LatestReversibleTabPayment,
} from "@/lib/tab-payment-reverse";
import { cn } from "@/lib/utils";

import styles from "./credit-ticket-drawer.module.css";

export type CreditSlipLine = {
  name: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
};

export type CreditSlip =
  | {
      kind: "items";
      heading: string;
      when: string;
      customerName?: string;
      cashierName?: string;
      lines: CreditSlipLine[];
      grandTotal: number;
      tabAmount?: number;
      saleId?: string;
      /** The debt ledger row this slip came from — only a charged credit has this. */
      charge?: CreditStatementLineRecord;
      customerId?: string;
      /** Whole-tab balance when the slip was opened. */
      tabBalance?: number;
    }
  | {
      kind: "payment";
      heading: string;
      when: string;
      customerName?: string;
      customerId?: string;
      paidAt?: string;
      amount: number;
      note?: string;
    };

function qtyLabel(n: number): string {
  if (!Number.isFinite(n)) return "—";
  if (Number.isInteger(n)) return String(n);
  return n.toLocaleString("en-KE", { maximumFractionDigits: 3 });
}

function toNum(n: number | string | null | undefined): number {
  if (n == null) return 0;
  const v = typeof n === "number" ? n : Number(n);
  return Number.isFinite(v) ? v : 0;
}

function ChargeSettlementFooter({
  charge,
  fmtKes,
  canReviewPaymentClaims,
  onChanged,
}: {
  charge: CreditStatementLineRecord;
  fmtKes: (n: number) => string;
  canReviewPaymentClaims: boolean;
  onChanged: (paid: boolean, balanceOwed: number) => void;
}) {
  const chargeId = charge.id ?? "";
  const amount = toNum(charge.debit);
  const settled = charge.settled === true;

  const [formOpen, setFormOpen] = useState(false);
  const [channel, setChannel] = useState<"cash" | "mpesa">("cash");
  const [reference, setReference] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [pendingBusy, setPendingBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setFormOpen(false);
    setChannel("cash");
    setReference("");
    setSubmitting(false);
    setPendingBusy(false);
    setError(null);
  }, [charge.id]);

  if (!canReviewPaymentClaims) {
    return (
      <p className={styles.actionHint}>
        Ask someone who can record tab payments to mark this charge paid or
        pending.
      </p>
    );
  }

  const submitPaid = async () => {
    if (!chargeId || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      const result = await markCreditChargePaid(chargeId, {
        channel,
        reference: reference.trim() || null,
      });
      setFormOpen(false);
      setReference("");
      onChanged(true, toNum(result.balanceOwed));
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Could not mark this charge paid.",
      );
    } finally {
      setSubmitting(false);
    }
  };

  const confirmPending = () => {
    if (!chargeId || pendingBusy) return;
    showConfirmModal({
      id: `charge-pending-${chargeId}`,
      title: "Mark this charge pending?",
      description: `This reverses the ${fmtKes(amount)} payment tied to this charge and puts it back on the tab.`,
      confirmLabel: "Mark pending",
      confirmVariant: "destructive",
      onConfirm: () => {
        setPendingBusy(true);
        setError(null);
        void markCreditChargePending(chargeId)
          .then((result) => onChanged(false, toNum(result.balanceOwed)))
          .catch((e) =>
            setError(
              e instanceof Error
                ? e.message
                : "Could not mark this charge pending.",
            ),
          )
          .finally(() => setPendingBusy(false));
      },
    });
  };

  if (settled) {
    return (
      <div className={styles.chargeActions}>
        <div className={styles.actionCopy}>
          <p className={styles.actionTitle}>This charge is paid</p>
          <p className={styles.actionHint}>
            Marking it pending reverses the {fmtKes(amount)} payment tied to it;
            the tab goes back up.
          </p>
        </div>
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="h-11 rounded-none shadow-none sm:h-10"
          disabled={pendingBusy || !chargeId}
          onClick={confirmPending}
        >
          {pendingBusy ? (
            <Loader2 className="size-3.5 animate-spin" aria-hidden />
          ) : (
            <Undo2 className="size-3.5" aria-hidden />
          )}
          Mark pending
        </Button>
        {error ? (
          <p className={styles.actionError} role="alert">
            {error}
          </p>
        ) : null}
      </div>
    );
  }

  if (formOpen) {
    return (
      <form
        className={styles.chargeForm}
        onSubmit={(e) => {
          e.preventDefault();
          void submitPaid();
        }}
      >
        <div className={styles.actionCopy}>
          <p className={styles.actionTitle}>Mark this charge paid</p>
          <p className={styles.actionHint}>
            Records a {channel === "mpesa" ? "M-Pesa" : "cash"} payment for this
            charge only — {fmtKes(amount)}.
          </p>
        </div>
        <div className={styles.chargeFormGrid}>
          <div
            className={styles.channelGroup}
            role="group"
            aria-label="Payment channel"
          >
            <button
              type="button"
              aria-pressed={channel === "cash"}
              className={styles.channelButton}
              onClick={() => setChannel("cash")}
            >
              <Banknote className="size-3.5" aria-hidden />
              Cash
            </button>
            <button
              type="button"
              aria-pressed={channel === "mpesa"}
              className={styles.channelButton}
              onClick={() => setChannel("mpesa")}
            >
              <Smartphone className="size-3.5" aria-hidden />
              M-Pesa
            </button>
          </div>
          <label className={styles.referenceField}>
            <span className={styles.fieldLabel}>
              Reference{" "}
              <span className={styles.fieldOptional}>(optional)</span>
            </span>
            <input
              className={styles.referenceInput}
              placeholder={
                channel === "mpesa" ? "M-Pesa code" : "Receipt / note"
              }
              value={reference}
              onChange={(e) => setReference(e.target.value)}
              disabled={submitting}
            />
          </label>
        </div>
        {error ? (
          <p className={styles.actionError} role="alert">
            {error}
          </p>
        ) : null}
        <div className={styles.formActions}>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-11 rounded-none shadow-none sm:h-10"
            disabled={submitting}
            onClick={() => {
              setFormOpen(false);
              setError(null);
            }}
          >
            Cancel
          </Button>
          <Button
            type="submit"
            size="sm"
            className="h-11 rounded-none shadow-none sm:h-10"
            disabled={submitting || !chargeId}
          >
            {submitting ? (
              <Loader2 className="size-3.5 animate-spin" aria-hidden />
            ) : null}
            Record {fmtKes(amount)}
          </Button>
        </div>
      </form>
    );
  }

  return (
    <div className={styles.chargeActions}>
      <div className={styles.actionCopy}>
        <p className={styles.actionTitle}>This charge is pending</p>
        <p className={styles.actionHint}>
          When the money lands, mark it paid — cash or M-Pesa.
        </p>
      </div>
      <Button
        type="button"
        size="sm"
        className="h-11 rounded-none shadow-none sm:h-10"
        disabled={!chargeId}
        onClick={() => setFormOpen(true)}
      >
        <Check className="size-3.5" aria-hidden />
        Mark paid
      </Button>
      {error ? (
        <p className={styles.actionError} role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}

export function CreditTicketDrawer({
  slip,
  loading,
  error,
  fmtKes,
  canReviewPaymentClaims = false,
  onOpenChange,
  onPaymentChanged,
  onChargeChanged,
  onFeedback,
}: {
  slip: CreditSlip | null;
  loading: boolean;
  error: string | null;
  fmtKes: (n: number) => string;
  canReviewPaymentClaims?: boolean;
  onOpenChange: (open: boolean) => void;
  onPaymentChanged?: (customerId: string) => void;
  onChargeChanged?: (
    chargeTxnId: string,
    paid: boolean,
    balanceOwed: number,
  ) => void;
  onFeedback?: (kind: "success" | "error", text: string) => void;
}) {
  const open = slip != null || loading;
  const title = slip?.heading ?? (loading ? "Till slip" : "Till slip");
  const when = slip?.when;
  const paymentSlip = slip?.kind === "payment" ? slip : null;
  const isPaymentSlip = paymentSlip != null;
  const customerId = paymentSlip?.customerId?.trim() || "";
  const paymentAmount = paymentSlip?.amount;
  const paymentPaidAt = paymentSlip?.paidAt;

  const [latest, setLatest] = useState<LatestReversibleTabPayment | null>(null);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [lookingUp, setLookingUp] = useState(false);

  useEffect(() => {
    if (!open || !isPaymentSlip || !customerId || !canReviewPaymentClaims) {
      setLatest(null);
      setLookupError(null);
      setLookingUp(false);
      return;
    }
    let cancelled = false;
    setLookingUp(true);
    setLookupError(null);
    void fetchCustomerCreditStatement(customerId)
      .then((statement) => {
        if (cancelled) return;
        setLatest(latestReversibleTabPayment(statement.lines ?? []));
      })
      .catch((e) => {
        if (cancelled) return;
        setLatest(null);
        setLookupError(
          e instanceof Error
            ? e.message
            : "Could not check whether this payment can be reversed.",
        );
      })
      .finally(() => {
        if (!cancelled) setLookingUp(false);
      });
    return () => {
      cancelled = true;
    };
  }, [
    open,
    isPaymentSlip,
    paymentAmount,
    paymentPaidAt,
    customerId,
    canReviewPaymentClaims,
  ]);

  const canUndoThisPayment =
    paymentSlip != null &&
    latest != null &&
    paymentSlipMatchesLatest(
      { amount: paymentSlip.amount, paidAt: paymentSlip.paidAt },
      latest,
    );
  const charge = slip?.kind === "items" ? slip.charge : undefined;

  return (
    <FormDrawer
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      description={when}
      contextLabel={charge ? "Charge" : undefined}
      width="default"
      appearance="sharp"
      headerDensity="compact"
      footer={
        charge ? (
          <ChargeSettlementFooter
            key={charge.id}
            charge={charge}
            fmtKes={fmtKes}
            canReviewPaymentClaims={canReviewPaymentClaims}
            onChanged={(paid, balanceOwed) =>
              onChargeChanged?.(charge.id ?? "", paid, balanceOwed)
            }
          />
        ) : paymentSlip && canReviewPaymentClaims && customerId ? (
          <div className={styles.actions}>
            {lookingUp ? (
              <p className={styles.status}>Checking this payment…</p>
            ) : lookupError ? (
              <p className={styles.error}>{lookupError}</p>
            ) : canUndoThisPayment && latest ? (
              <>
                <p className={styles.actionHint}>
                  Wrong amount? Reverse this payment, or correct it to what they
                  actually paid.
                </p>
                <TabPaymentActions
                  customerId={customerId}
                  paymentAmount={latest.amount}
                  paymentAt={latest.at}
                  layout="slip"
                  onChanged={() => onPaymentChanged?.(customerId)}
                  onFeedback={(kind, text) => onFeedback?.(kind, text)}
                />
              </>
            ) : latest == null ? (
              <p className={styles.actionHint}>
                There is no payment left to reverse on this tab.
              </p>
            ) : (
              <p className={styles.actionHint}>
                Only the latest payment on this tab can be reversed. Open the
                newest collection for{" "}
                {paymentSlip.customerName ?? "this customer"} first.
              </p>
            )}
          </div>
        ) : paymentSlip && !canReviewPaymentClaims ? (
          <p className={styles.actionHint}>
            Ask someone who can mark tabs paid to reverse this payment.
          </p>
        ) : null
      }
    >
      <div className={styles.wrap}>
        {loading ? (
          <p className={styles.status}>Pulling the slip…</p>
        ) : error ? (
          <p className={styles.error}>{error}</p>
        ) : slip?.kind === "payment" ? (
          <div className={styles.slip}>
            <div className={styles.tear} aria-hidden />
            <p className={styles.shop}>{slip.customerName ?? "On tab"}</p>
            <p className={styles.paidFigure}>{fmtKes(slip.amount)}</p>
            <p className={styles.paidLabel}>Collected against the tab</p>
            {slip.note ? <p className={styles.note}>{slip.note}</p> : null}
            <div className={styles.tear} aria-hidden />
          </div>
        ) : slip?.kind === "items" ? (
          <div className={styles.slip}>
            <div className={styles.tear} aria-hidden />
            {slip.charge ? (
              <>
                <section
                  className={styles.chargeCard}
                  aria-label="Charge status"
                >
                  <div className={styles.chargeHead}>
                    <span className={styles.chargeEyebrow}>
                      Charged on tab
                    </span>
                    <span
                      className={cn(
                        styles.chargePill,
                        slip.charge.settled === true
                          ? styles.chargePillPaid
                          : styles.chargePillPending,
                      )}
                    >
                      {slip.charge.settled === true ? "Paid" : "Pending"}
                    </span>
                  </div>
                  <p className={styles.chargeFigure}>
                    {fmtKes(slip.tabAmount ?? slip.grandTotal)}
                  </p>
                  <p className={styles.chargeLine}>
                    {slip.charge.settled === true
                      ? "Paid in full — the payment is tied to this charge."
                      : "Still on the tab — no payment is tied to this charge yet."}
                  </p>
                </section>
                <dl className={styles.facts}>
                  {slip.customerName ? (
                    <div>
                      <dt>Customer</dt>
                      <dd>{slip.customerName}</dd>
                    </div>
                  ) : null}
                  <div>
                    <dt>Charged</dt>
                    <dd>{slip.when}</dd>
                  </div>
                  {slip.cashierName ? (
                    <div>
                      <dt>Cashier</dt>
                      <dd>{slip.cashierName}</dd>
                    </div>
                  ) : null}
                  {slip.heading.startsWith("#") ? (
                    <div>
                      <dt>Receipt</dt>
                      <dd>{slip.heading}</dd>
                    </div>
                  ) : null}
                  {slip.tabBalance != null ? (
                    <div>
                      <dt>Whole tab</dt>
                      <dd>{fmtKes(slip.tabBalance)}</dd>
                    </div>
                  ) : null}
                </dl>
              </>
            ) : (
              <>
                {slip.customerName ? (
                  <p className={styles.shop}>{slip.customerName}</p>
                ) : null}
                <p className={styles.meta}>
                  {[
                    slip.cashierName ? `Till · ${slip.cashierName}` : null,
                    slip.when,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              </>
            )}
            <p className={styles.sectionLabel}>
              {slip.charge ? "What was charged" : "Items"}
            </p>
            <ul className={styles.items}>
              {slip.lines.length === 0 ? (
                <li className={styles.emptyLine}>
                  {slip.charge
                    ? "No sale lines are linked to this charge."
                    : "No line items on this sale."}
                </li>
              ) : (
                slip.lines.map((line, i) => (
                  <li key={`${line.name}-${i}`} className={styles.item}>
                    <span className={styles.itemName}>
                      {line.name}
                      <span className={styles.itemQty}>
                        {qtyLabel(line.quantity)} × {fmtKes(line.unitPrice)}
                      </span>
                    </span>
                    <span className={styles.itemAmt}>
                      {fmtKes(line.lineTotal)}
                    </span>
                  </li>
                ))
              )}
            </ul>
            <dl className={styles.totals}>
              <div>
                <dt>Sale</dt>
                <dd>{fmtKes(slip.grandTotal)}</dd>
              </div>
              {slip.tabAmount != null && slip.tabAmount > 0 ? (
                <div>
                  <dt>On tab</dt>
                  <dd className={styles.tabAmt}>{fmtKes(slip.tabAmount)}</dd>
                </div>
              ) : null}
            </dl>
            {slip.saleId ? (
              <div className={styles.printRow}>
                <SaleReceiptActions
                  saleId={slip.saleId}
                  receiptLabel={slip.heading.replace(/^#/, "")}
                />
              </div>
            ) : null}
            <div className={styles.tear} aria-hidden />
          </div>
        ) : (
          <p className={styles.status}>Nothing on this slip.</p>
        )}
      </div>
    </FormDrawer>
  );
}

export function slipFromPurchase(
  row: {
    saleId?: string;
    receiptNo?: number | null;
    soldAt: string;
    grandTotal: number | string;
    creditAmount: number | string;
    lines: {
      itemName: string;
      quantity: number | string;
      unitPrice: number | string;
      lineTotal: number | string;
    }[];
  },
  fmtWhen: (iso: string) => string,
  customerName?: string,
  cashierName?: string,
  extra?: {
    charge?: CreditStatementLineRecord;
    customerId?: string;
    tabBalance?: number;
  },
): CreditSlip {
  const num = (v: number | string) => {
    const n = typeof v === "number" ? v : Number(v);
    return Number.isFinite(n) ? n : 0;
  };
  return {
    kind: "items",
    heading: row.receiptNo != null ? `#${row.receiptNo}` : "Sale",
    when: fmtWhen(row.soldAt),
    customerName,
    cashierName,
    lines: row.lines.map((line) => ({
      name: line.itemName,
      quantity: num(line.quantity),
      unitPrice: num(line.unitPrice),
      lineTotal: num(line.lineTotal),
    })),
    grandTotal: num(row.grandTotal),
    tabAmount: num(row.creditAmount),
    saleId: row.saleId,
    charge: extra?.charge,
    customerId: extra?.customerId,
    tabBalance: extra?.tabBalance,
  };
}
