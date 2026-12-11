import type { useBaseUsage } from './useBaseUsage';

// Archive is fully unlocked for all users without paywalls or upsell badges
export const useArchiveUpsell = (_usage?: ReturnType<typeof useBaseUsage>) => {
  return {
    archiveUnlocked: true,
    badge: null,
    needsUpgrade: false,
    handleUpgradeClick: () => {},
  };
};
