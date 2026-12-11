import type { BillingProductLevel } from '@teable/openapi';
import { useRouter } from 'next/router';
import { useMount } from 'react-use';
import { useUpgradeCtaEnabled } from '../../hooks/useUpgradeCtaEnabled';
import { useSpaceSubscriptionStore } from './useSpaceSubscriptionStore';

export const useSpaceSubscriptionMonitor = () => {
  // Enterprise hybrid mode: All features unlocked; subscription modals and paywall triggers disabled.
};
