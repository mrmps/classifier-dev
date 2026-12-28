import { billingSnapshot } from "./billing";
import { BILLING_PLANS, type BillingPlanId } from "../lib/billing";
import type { AppSnapshot, AgentStatus } from "./contracts";
import { AppError, type AppEnv } from "./db";
export async function getSnapshot(
  accountId: string,
  env: AppEnv,
  keysReady?: Promise<void>,
): Promise<AppSnapshot> {
  const accountQuery = env.APP_DB.prepare(
    "SELECT a.id,a.name,a.email,a.balance,a.billing_plan,a.bonus_active,a.intent,a.reset_at,w.kind FROM app_accounts a LEFT JOIN app_workspaces w ON w.account_id=a.id WHERE a.id=?",
  )
    .bind(accountId)
    .first<{
      id: string;
      name: string;
      email: string;
      balance: number;
      billing_plan: BillingPlanId;
      bonus_active: number;
      intent: "agent" | "api";
      reset_at: string;
      kind: string | null;
    }>();
  const agentsQuery = async () => {
    await keysReady;
    return env.APP_DB.prepare(
      "SELECT id,name,client,status,used,last_used,prefix,created_at,encrypted_secret IS NOT NULL AS recoverable FROM app_agents WHERE account_id=? ORDER BY created_at DESC",
      )
        .bind(accountId)
        .all<{
          id: string;
          name: string;
          client: string;
          status: AgentStatus;
          used: number;
          last_used: string | null;
          prefix: string;
          created_at: string;
          recoverable: boolean;
        }>();
  };
  const [account, { results: agents }, billing] = await Promise.all([
    accountQuery,
    agentsQuery(),
    billingSnapshot(accountId, env),
  ]);
  if (!account) throw new AppError(404, "Account not found.");
  return {
    billing,
    usageAggregates: [],
    dailyUsage: [],
    usageTotals: { items: 0, credits: 0, requests: 0 },
    account: { id: account.id, name: account.name, email: account.email },
    credits: {
      balance: account.balance,
      included:
        account.billing_plan === "free" && account.kind === "organization"
          ? 0
          : (BILLING_PLANS[account.billing_plan]?.includedCredits ?? 0),
      bonus: account.bonus_active,
      resetAt: account.reset_at,
    },
    agents: agents.map((a) => ({
      id: a.id,
      name: a.name,
      client: a.client,
      status: a.status,
      used: a.used,
      lastUsed: a.last_used,
    })),
    keys: agents.map((a) => ({
      id: a.id,
      name: a.name,
      prefix: a.prefix,
      recoverable: a.recoverable,
      createdAt: a.created_at,
      status: a.status,
    })),
    usage: [],
    onboarding: {
      intent: account.intent,
      client: agents.find((a) => a.client !== "API")?.client ?? null,
      completed: agents.some((a) => a.last_used !== null),
    },
  };
}
