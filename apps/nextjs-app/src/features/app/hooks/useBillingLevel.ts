import { BillingProductLevel } from '@teable/openapi';

export const useBillingLevel = (
  _params?: { spaceId?: string; baseId?: string }
): BillingProductLevel => {
  return BillingProductLevel.Enterprise;
};
