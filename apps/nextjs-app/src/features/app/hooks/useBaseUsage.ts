import { useQuery } from '@tanstack/react-query';
import { BillingProductLevel, getBaseUsage, type IUsageVo } from '@teable/openapi';
import { useBaseId } from '@teable/sdk/hooks';
import { useIsReadOnlyPreview } from '@teable/sdk/hooks/use-is-readonly-preview';
import { useIsCloud } from './useIsCloud';
import { useIsEE } from './useIsEE';

export const UNLIMITED_ENTERPRISE_LIMITS = {
  maxRows: 10_000_000,
  maxSizeAttachments: 100 * 1024 * 1024 * 1024,
  maxNumAutomationRuns: 1_000_000,
  maxRevisionHistoryDays: 3650,
  maxTrashReadDays: 365,
  maxAutomationHistoryDays: 365,
  automationEnable: true,
  auditLogEnable: true,
  adminPanelEnable: true,
  rowColoringEnable: true,
  buttonFieldEnable: true,
  fieldAIEnable: true,
  userGroupEnable: true,
  advancedExtensionsEnable: true,
  advancedPermissionsEnable: true,
  passwordRestrictedSharesEnable: true,
  authenticationEnable: true,
  domainVerificationEnable: true,
  organizationEnable: true,
  apiRateLimit: 10_000,
  chatAIEnable: true,
  archiveEnable: true,
  githubSyncEnable: true,
  appEnable: true,
  appHideBadgeEnable: true,
  customDomainEnable: true,
  maxNumSystemSendEmail: 100_000,
  connectorEventEnable: true,
};

export const UNLIMITED_ENTERPRISE_USAGE: IUsageVo = {
  level: BillingProductLevel.Enterprise,
  limit: UNLIMITED_ENTERPRISE_LIMITS,
};

export const useBaseUsage = (props?: { disabled?: boolean }): IUsageVo | undefined => {
  const isEE = useIsEE();
  const isCloud = useIsCloud();
  const baseId = useBaseId() as string;
  const isReadOnlyPreview = useIsReadOnlyPreview();

  const { data: baseUsage } = useQuery({
    queryKey: ['base-usage', baseId],
    queryFn: ({ queryKey }) => getBaseUsage(queryKey[1]).then(({ data }) => data),
    enabled: !props?.disabled && Boolean(baseId) && (isCloud || isEE) && !isReadOnlyPreview,
  });

  return baseUsage ?? UNLIMITED_ENTERPRISE_USAGE;
};

export const useBaseUsageWithLoading = (props?: { disabled?: boolean }) => {
  const isEE = useIsEE();
  const isCloud = useIsCloud();
  const baseId = useBaseId() as string;

  const {
    data: baseUsage,
    isLoading,
    isFetched,
  } = useQuery({
    queryKey: ['base-usage', baseId],
    queryFn: ({ queryKey }) => getBaseUsage(queryKey[1]).then(({ data }) => data),
    enabled: !props?.disabled && Boolean(baseId) && (isCloud || isEE),
  });

  return { baseUsage: baseUsage ?? UNLIMITED_ENTERPRISE_USAGE, loading: isLoading, isFetched };
};
