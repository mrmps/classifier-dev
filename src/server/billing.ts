import { FREE_ALLOWANCE_CREDITS, type BillingPlanId } from "../lib/billing";
import type { BillingSnapshot } from "./contracts";
import { AppError, type AppEnv } from "./db";

export async function billingSnapshot(
  accountId: string,
  env: AppEnv,
): Promise<BillingSnapshot> {
  const timestamp = new Date().toISOString();
  const [row, { results }] = await Promise.all([
    env.APP_DB.prepare(
      `SELECT a.balance,a.paid_balance,a.billing_plan,a.scheduled_plan,a.cancel_at_period_end,
         a.auto_top_up_enabled,a.auto_top_up_amount_cents,a.auto_top_up_threshold_cents,
         a.auto_top_up_cap_cents,c.payment_method,
         COALESCE((SELECT SUM(amount_cents) FROM app_auto_topup_attempts
           WHERE account_id=a.id AND month=? AND status IN ('pending','charged')),0) AS month_used,
         attempt.status AS attempt_status,attempt.reason AS attempt_reason,attempt.created_at AS attempt_at,
         comp.ends_at AS complimentary_until
       FROM app_accounts a
       LEFT JOIN app_autumn_customers c ON c.account_id=a.id
       LEFT JOIN LATERAL (
         SELECT status,reason,created_at FROM app_auto_topup_attempts
         WHERE account_id=a.id ORDER BY created_at DESC LIMIT 1
       ) attempt ON TRUE
       LEFT JOIN app_complimentary_pro comp ON a.billing_plan='pro'
         AND comp.account_id=a.id AND comp.starts_at<=? AND comp.ends_at>?
       WHERE a.id=?`,
    ).bind(timestamp.slice(0, 7), timestamp, timestamp, accountId).first<{
      balance: number;
      paid_balance: number;
      billing_plan: BillingPlanId;
      scheduled_plan: BillingPlanId | null;
      cancel_at_period_end: number;
      auto_top_up_enabled: number;
      auto_top_up_amount_cents: number;
      auto_top_up_threshold_cents: number;
      auto_top_up_cap_cents: number;
      payment_method: BillingSnapshot["paymentMethod"];
      month_used: number;
      attempt_status: string | null;
      attempt_reason: string | null;
      attempt_at: string | null;
      complimentary_until: string | null;
    }>(),
    env.APP_DB.prepare(
      "SELECT id,kind,amount_cents,credits,created_at FROM app_transactions WHERE account_id=? ORDER BY created_at DESC LIMIT 100",
    ).bind(accountId).all<{
      id: string;
      kind: BillingSnapshot["transactions"][number]["kind"];
      amount_cents: number;
      credits: number;
      created_at: string;
    }>(),
  ]);
  if (!row) throw new AppError(404, "Account not found.");

  return {
    availableCredits: row.balance,
    paidCredits: row.paid_balance,
    includedCredits: row.balance - row.paid_balance,
    plan: row.billing_plan,
    scheduledPlan: row.scheduled_plan,
    cancelAtPeriodEnd: !!row.cancel_at_period_end,
    complimentaryUntil: row.complimentary_until,
    mode:
      env.APP_ACCOUNTS_ENABLED === "true" &&
      env.AUTUMN_SECRET_KEY &&
      env.AUTUMN_PRO_PLAN_ID
        ? "autumn"
        : "unconfigured",
    payAsYouGo:
      env.APP_ACCOUNTS_ENABLED === "true" &&
      !!env.AUTUMN_SECRET_KEY &&
      !!env.AUTUMN_TOPUP_PLAN_ID,
    paymentMethod: row.payment_method,
    autoTopUp: {
      enabled: !!row.auto_top_up_enabled,
      amountCents: row.auto_top_up_amount_cents,
      thresholdCents: row.auto_top_up_threshold_cents,
      capCents: row.auto_top_up_cap_cents,
      monthUsedCents: row.month_used,
      lastFailure: row.attempt_status === "failed" && row.attempt_at
        ? { reason: row.attempt_reason ?? "unknown", at: row.attempt_at }
        : null,
    },
    transactions: results.map((transaction) => ({
      id: transaction.id,
      kind: transaction.kind,
      amountCents: transaction.amount_cents,
      credits: transaction.credits,
      createdAt: transaction.created_at,
      status: "confirmed",
    })),
  };
}

export { FREE_ALLOWANCE_CREDITS };
