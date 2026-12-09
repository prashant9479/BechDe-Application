export const FREE_AD_LIMIT = 3;

export const PRO_PLAN = {
  id: 'bechde_pro_monthly',
  name: 'BechDe Pro Monthly',
  priceInr: 59,
  extraAdQuota: 5,
  boostQuota: 2,
  durationDays: 30,
} as const;

export interface PendingSubscriptionInfo {
  id: string;
  paymentRef: string | null;
  createdAt: string;
}

export interface QuotaSummary {
  freeLimit: number;
  adsUsed30d: number;
  extraAdQuota: number;
  totalAdLimit: number;
  adsRemaining: number;
  hasActivePlan: boolean;
  boostQuota: number;
  boostsUsed: number;
  boostsRemaining: number;
  expiresAt: string | null;
  pendingSubscription: PendingSubscriptionInfo | null;
}

export interface ActiveSubscriptionInput {
  extraAdQuota: number;
  boostQuota: number;
  boostsUsed: number;
  expiresAt?: string | null;
}

/**
 * Computes ad posting and top-featured boost quota for free vs BechDe Pro (₹59/mo) users.
 */
export function computeQuotaSummary(
  adsUsed30d: number,
  activeSub: ActiveSubscriptionInput | null,
  pendingSubscription: PendingSubscriptionInfo | null = null
): QuotaSummary {
  const safeUsed = Math.max(0, Math.floor(adsUsed30d));
  const hasActivePlan = activeSub !== null;
  const extraAdQuota = hasActivePlan ? Math.max(0, activeSub.extraAdQuota) : 0;
  const totalAdLimit = FREE_AD_LIMIT + extraAdQuota;
  const boostQuota = hasActivePlan ? Math.max(0, activeSub.boostQuota) : 0;
  const boostsUsed = hasActivePlan ? Math.max(0, activeSub.boostsUsed) : 0;

  return {
    freeLimit: FREE_AD_LIMIT,
    adsUsed30d: safeUsed,
    extraAdQuota,
    totalAdLimit,
    adsRemaining: Math.max(totalAdLimit - safeUsed, 0),
    hasActivePlan,
    boostQuota,
    boostsUsed,
    boostsRemaining: Math.max(boostQuota - boostsUsed, 0),
    expiresAt: activeSub?.expiresAt ?? null,
    pendingSubscription,
  };
}

export function buildUpiPaymentUrl(vpa: string, merchantName: string, note: string): string {
  const cleanVpa = vpa.trim();
  const params = new URLSearchParams({
    pa: cleanVpa,
    pn: merchantName.trim() || 'BechDe',
    am: String(PRO_PLAN.priceInr),
    cu: 'INR',
    tn: note.trim() || PRO_PLAN.name,
  });
  return `upi://pay?${params.toString()}`;
}

export function isValidUtr(utr: string): boolean {
  const trimmed = utr.trim();
  return trimmed.length >= 8 && trimmed.length <= 40 && /^[a-zA-Z0-9_-]+$/.test(trimmed);
}
