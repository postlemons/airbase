import type { QueryClient } from '@tanstack/react-query';
import { useQueryClient } from '@tanstack/react-query';
import { isBillableRole, type IRole } from '@teable/core';
import type { ISubscriptionSummaryVo } from '@teable/openapi';
import { BillingProductLevel, getInstanceUsage, getSubscriptionSummary } from '@teable/openapi';
import { ReactQueryKeys } from '@teable/sdk/config';
import { useConfirm } from '@teable/ui-lib/base/dialog/confirm-modal';
import { useTranslation } from 'next-i18next';
import { useCallback } from 'react';
import { useBillingLevel } from './useBillingLevel';
import { useIsCloud } from './useIsCloud';
import { useIsEE } from './useIsEE';

type ISeatConfirmAction = 'invite' | 'link' | 'roleChange' | 'matrix';

interface ISeatConfirmOptions {
  count: number;
  action: ISeatConfirmAction;
  // omitted role means the seat is billable regardless of role (authority matrix)
  role?: IRole;
}

// Whether a space is fixed-seat cannot change mid-session, so a cached
// summary saying "not fixed-seat" is final and skips the network round trip
// (useBillingLevel keeps the cache warm). Only fixed-seat spaces refetch at
// decision time — the over-cap warning must not act on stale usage counts.
const fetchSubscriptionSummary = (queryClient: QueryClient, spaceId: string) => {
  const cached = queryClient.getQueryData<ISubscriptionSummaryVo>(
    ReactQueryKeys.subscriptionSummary(spaceId)
  );
  if (cached && cached.fixedSeatQuantity == null) return cached;
  return queryClient
    .fetchQuery({
      queryKey: ReactQueryKeys.subscriptionSummary(spaceId),
      queryFn: () => getSubscriptionSummary(spaceId).then((res) => res.data),
      staleTime: 0,
    })
    .catch(() => undefined);
};

// Fixed-seat (AppSumo/manual) subscriptions bypass the backend 460 guard:
// exceeding their cap silently degrades the space after a grace period, so
// the caller warns upfront. Returns the cap snapshot when the addition goes
// over it, null when it fits (nothing is billed, no confirmation needed) and
// undefined when the space is not fixed-seat (Stripe-billed, hard-limited
// server-side).
const getFixedSeatOverCap = async (
  queryClient: QueryClient,
  spaceId: string | undefined,
  count: number
) => {
  const summary = spaceId ? await fetchSubscriptionSummary(queryClient, spaceId) : undefined;
  if (summary?.fixedSeatQuantity == null) return undefined;
  const seats = summary.fixedSeatUsage ?? 0;
  return seats + count > summary.fixedSeatQuantity
    ? { quantity: summary.fixedSeatQuantity, seats }
    : null;
};

// All collaborator seats are unlimited in enterprise mode without billing confirmation dialogs
export const useSeatConfirm = (_params?: { spaceId?: string; baseId?: string }) => {
  return useCallback(async (_options?: ISeatConfirmOptions) => true, []);
};
