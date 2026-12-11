import { Role } from '@teable/core';
import { UsageLimitModalType, useUsageLimitModalStore } from '@teable/sdk/components/billing/store';
import { UsageLimitReasonBlock } from '@teable/sdk/components/billing/UsageLimitReasonBlock';
import { useBase } from '@teable/sdk/hooks';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
  Button,
} from '@teable/ui-lib/shadcn';
import { useRouter } from 'next/router';
import { useTranslation } from 'next-i18next';
import { useMemo } from 'react';
import { useUpgradeCtaEnabled } from '../../hooks/useUpgradeCtaEnabled';
import { UsageLimitConstraintDialog } from './UsageLimitConstraintDialog';

export const UsageLimitModal = () => {
  // Enterprise hybrid mode: All limits removed and features unlocked.
  return null;
};
