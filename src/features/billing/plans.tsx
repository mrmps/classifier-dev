import { useState } from "react";
import { PageHeader } from "@/components/page-header";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ArrowRight, ArrowUpRight, Check } from "@/components/ui/icons";
import {
  BILLING_PLANS,
  PAID_PLANS,
  formatCents,
  formatCreditsUsd,
  creditsToDollars,
  type BillingPlanId,
} from "@/lib/billing";
import type { AppSnapshot } from "@/server/contracts";
import { GEMINI_RETAIL, LIQUID_RETAIL, INPUT_PRICE_PER_MILLION, ESCALATION_PRICE_PER_THOUSAND } from "@/lib/classification-pricing";

const date = (value: string) =>
  new Date(value).toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  });
const price = (value: number) =>
  new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(value / 100);

export function Plans({
  snapshot,
  navigate,
}: {
  snapshot: AppSnapshot;
  navigate: (path: string) => void;
}) {
  const { billing } = snapshot;
  const current = BILLING_PLANS[billing.plan];
  const [selection, setSelection] = useState<BillingPlanId | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const selected = selection ? BILLING_PLANS[selection] : null;
  const keeping = selected?.id === current.id;
  const downgrading =
    selected !== null && selected.priceCents < current.priceCents;
  const canManageBilling = snapshot.organizations?.active.role === "owner";
  const enabled = billing.mode !== "unconfigured" && canManageBilling;

  function choose(plan: BillingPlanId) {
    setError("");
    setSelection(plan);
  }

  async function confirm() {
    if (!selected || busy || !enabled) return;
    setBusy(true);
    setError("");
    try {
      const { billingRedirect } = await import("./checkout");
      window.location.assign(
        await billingRedirect(
          selected.id === "free" || current.id !== "free"
            ? { action: "portal" }
            : { action: "checkout", plan: selected.id },
        ),
      );
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Your plan could not be changed. Try again.",
      );
    } finally {
      setBusy(false);
    }
  }

  function actionLabel(plan: BillingPlanId) {
    if (current.id === plan) return "Current plan";
    if (billing.scheduledPlan === plan) return "Downgrade scheduled";
    return `${BILLING_PLANS[plan].priceCents > current.priceCents ? "Upgrade" : "Downgrade"} to ${BILLING_PLANS[plan].name}`;
  }

  return (
    <div className="flex flex-col gap-6">
      <Button
        variant="ghost"
        size="sm"
        className="w-fit"
        onClick={() => navigate("/app/credits")}
      >
        <ArrowRight data-icon="inline-start" className="rotate-180" />
        Back to billing
      </Button>
      <PageHeader
        title="Plans"
        description="Compare monthly usage allowances and team seats."
        action={
          <Badge variant="secondary">
            {billing.mode === "autumn"
              ? "Token-based pricing"
              : "Checkout unavailable"}
          </Badge>
        }
      />
      {billing.mode === "unconfigured" && (
        <p className="text-sm text-muted-foreground">
          Online plan changes are not available yet. Book a call below to
          discuss a plan.
        </p>
      )}
      {!canManageBilling && (
        <Alert>
          <AlertTitle>Your workspace owner manages the plan</AlertTitle>
          <AlertDescription>
            Compare the options below, then ask your owner to make a change.
          </AlertDescription>
        </Alert>
      )}
      {billing.complimentaryUntil && (
        <Alert>
          <AlertTitle>Complimentary Pro</AlertTitle>
          <AlertDescription>
            Your Pro plan is free through {new Date(billing.complimentaryUntil).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" })}. The included usage refreshes monthly; no subscription payment is scheduled.
          </AlertDescription>
        </Alert>
      )}
      {billing.scheduledPlan && (
        <Alert>
          <AlertTitle>
            {BILLING_PLANS[billing.scheduledPlan].name} starts{" "}
            {date(snapshot.credits.resetAt)}
          </AlertTitle>
          <AlertDescription>
            <p>Your {current.name} plan stays active until then.</p>
            {enabled && !billing.complimentaryUntil && (
              <Button
                variant="outline"
                size="sm"
                className="mt-2 w-fit"
                onClick={() => choose(current.id)}
              >
                Cancel scheduled change
              </Button>
            )}
          </AlertDescription>
        </Alert>
      )}

      <Card>
        <CardContent className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-col gap-1">
            <h2 className="text-base font-semibold">Free</h2>
            <p className="text-sm text-muted-foreground">
              $0 per month ·{" "}
              {formatCreditsUsd(BILLING_PLANS.free.includedCredits)} once at
              personal signup · 1 workspace seat · Fast classification. Teams do not receive free
              signup credit.
            </p>
          </div>
          <Button
            variant="outline"
            disabled={
              !enabled ||
              !!billing.complimentaryUntil ||
              billing.scheduledPlan === "free" ||
              current.id === "free"
            }
            onClick={() => choose("free")}
          >
            {actionLabel("free")}
          </Button>
        </CardContent>
      </Card>

      <section
        className="grid items-stretch gap-4 sm:grid-cols-2"
        aria-label="Paid plans"
      >
        {PAID_PLANS.map((plan) => (
          <Card
            key={plan.id}
            className={
              current.id === plan.id
                ? "gap-6 border-foreground/30 shadow-none"
                : "gap-6 shadow-none"
            }
          >
            <CardHeader className="gap-2">
              <div className="flex min-h-6 items-center justify-between gap-2">
                <h2 className="text-lg font-semibold tracking-tight">
                  {plan.name}
                </h2>
                {current.id === plan.id ? (
                  <Badge variant="secondary">Current plan</Badge>
                ) : billing.scheduledPlan === plan.id ? (
                  <Badge variant="secondary">Scheduled</Badge>
                ) : null}
              </div>
              <p className="min-h-10 text-sm leading-5 text-muted-foreground">
                {plan.description}
              </p>
            </CardHeader>
            <CardContent className="flex flex-1 flex-col gap-6">
              <div className="flex flex-col gap-3">
                <p className="flex items-baseline gap-1.5">
                  <span className="text-4xl font-semibold tracking-tight tabular-nums">
                    {price(plan.priceCents)}
                  </span>
                  <span className="text-sm text-muted-foreground">/ month</span>
                </p>
                <p className="text-sm">
                  <strong className="font-semibold tabular-nums">
                    {price(creditsToDollars(plan.includedCredits) * 100)}
                  </strong>{" "}
                  <span className="text-muted-foreground">
                    of usage included each month
                  </span>
                </p>
              </div>
              <ul className="flex flex-col gap-3">
                {[
                  `${plan.rateLimitMultiplier}× classification rate limits`,
                  plan.seatLimit === null
                    ? "Unlimited workspace seats"
                    : `${plan.seatLimit} workspace seats`,
                  "Smart classification",
                  "Agents and API access",
                  "Usage by connection",
                  "Usage charts and sampled activity",
                ].map((feature) => (
                  <li
                    key={feature}
                    className="flex items-start gap-2 text-sm text-muted-foreground"
                  >
                    <Check className="mt-0.5 size-4 shrink-0" />
                    {feature}
                  </li>
                ))}
              </ul>
              <Button
                className="mt-auto w-full"
                variant={current.id === plan.id ? "outline" : "default"}
                disabled={
                  !enabled ||
                  billing.scheduledPlan === plan.id ||
                  current.id === plan.id
                }
                onClick={() => choose(plan.id)}
              >
                {actionLabel(plan.id)}
              </Button>
            </CardContent>
          </Card>
        ))}
      </section>

      <section aria-labelledby="usage-prices" className="flex flex-col gap-4">
        <h2 id="usage-prices" className="text-lg font-semibold">Simple usage prices</h2>
        <div className="overflow-x-auto rounded-xl border border-border">
          <table className="w-full text-left text-sm">
            <thead><tr><th className="p-4">Usage</th><th className="p-4">Price</th></tr></thead>
            <tbody>
              <tr className="border-t border-border"><th scope="row" className="p-4 font-medium">Text input tokens</th><td className="p-4 tabular-nums">${INPUT_PRICE_PER_MILLION.toFixed(3)} / million</td></tr>
              <tr className="border-t border-border"><th scope="row" className="p-4 font-medium">Image, audio and video requests</th><td className="p-4 tabular-nums">Liquid ${LIQUID_RETAIL.toFixed(6)} · Gemini (including PDFs) ${GEMINI_RETAIL.toFixed(6)} / million input tokens</td></tr>
              <tr className="border-t border-border"><th scope="row" className="p-4 font-medium">Smart escalations</th><td className="p-4 tabular-nums">+${ESCALATION_PRICE_PER_THOUSAND.toFixed(2)} / 1,000</td></tr>
            </tbody>
          </table>
        </div>
        <p className="text-sm text-muted-foreground">Smart and media require paid balance or an active paid subscription. You pay extra only for successful reviews of uncertain answers. For example, 1 million input tokens with 50 Smart escalations cost $0.142.</p>
        <p className="text-xs text-muted-foreground">Output tokens are free. Input usage includes text, labels and instructions. Retries, fallback routing and Smart model tokens add no separate charges. Pay-as-you-go top-ups and optional auto recharge live on the billing page.</p>
      </section>

      <Card className="shadow-none">
        <CardContent className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex max-w-xl flex-col gap-2">
            <h2 className="text-lg font-semibold tracking-tight">Enterprise</h2>
            <p className="text-sm leading-relaxed text-muted-foreground">
              Need more capacity or a custom setup? Let’s talk through your
              volume, infrastructure, and support requirements.
            </p>
          </div>
          <Button
            variant="outline"
            className="w-fit shrink-0"
            render={
              <a
                href="https://cal.com/michaelsf/coffee"
                target="_blank"
                rel="noreferrer"
              />
            }
          >
            Book a call
            <ArrowUpRight data-icon="inline-end" />
          </Button>
        </CardContent>
      </Card>
      <p className="text-xs leading-relaxed text-muted-foreground">
        Paid-plan usage refreshes each period; unused allowance does not roll
        over. Free signup credit is granted once and does not replenish.
      </p>

      <Dialog
        open={selected !== null}
        onOpenChange={(open) => {
          if (!open && !busy) setSelection(null);
        }}
      >
        <DialogContent showCloseButton={!busy}>
          <DialogHeader>
            <DialogTitle>
              {keeping
                ? "Cancel scheduled change?"
                : `${downgrading ? "Downgrade" : "Upgrade"} to ${selected?.name}?`}
            </DialogTitle>
            <DialogDescription>
              {keeping
                ? `Your workspace will stay on ${current.name} instead of switching to ${billing.scheduledPlan ? BILLING_PLANS[billing.scheduledPlan].name : "another plan"}.`
                : downgrading
                  ? `Your current plan stays active until ${date(snapshot.credits.resetAt)}.`
                  : "Review the change before activating this plan for your workspace."}
            </DialogDescription>
          </DialogHeader>
          {selected && (
            <>
              <dl className="flex flex-col gap-3 rounded-lg bg-muted p-4 text-sm">
                <div className="flex justify-between gap-4">
                  <dt>Plan</dt>
                  <dd className="font-medium">{selected.name}</dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-muted-foreground">Recurring price</dt>
                  <dd>{formatCents(selected.priceCents)} / month</dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-muted-foreground">Included usage</dt>
                  <dd>
                    {selected.id === "free"
                      ? "No new credit"
                      : `${formatCreditsUsd(selected.includedCredits)} / month`}
                  </dd>
                </div>
              </dl>
              <p className="text-sm text-muted-foreground">
                Continue to secure payment management to review and confirm this
                change. Your balance updates only after payment is confirmed.
              </p>
              <p className="text-xs text-muted-foreground">
                You can review the final amount before confirming.
              </p>
              {billing.scheduledPlan && !keeping && (
                <p className="text-xs text-muted-foreground">
                  This replaces your scheduled change to{" "}
                  {BILLING_PLANS[billing.scheduledPlan].name}.
                </p>
              )}
              {error && (
                <p role="alert" className="text-sm text-destructive">
                  {error}
                </p>
              )}
              <DialogFooter>
                <Button
                  variant="outline"
                  disabled={busy}
                  onClick={() => setSelection(null)}
                >
                  Go back
                </Button>
                <Button
                  disabled={busy || !enabled}
                  onClick={() => void confirm()}
                >
                  {busy ? "Opening…" : "Continue to payment management"}
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
