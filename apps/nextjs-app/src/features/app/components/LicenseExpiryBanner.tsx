import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, Loader2 } from '@teable/icons';
import { getEnterpriseLicenseStatus, retryEnterpriseLicenseAutoFetch } from '@teable/openapi';
import { ReactQueryKeys } from '@teable/sdk/config';
import { useSession } from '@teable/sdk/hooks';
import { Button } from '@teable/ui-lib/shadcn';
import { toast } from '@teable/ui-lib/shadcn/ui/sonner';
import Link from 'next/link';
import { useTranslation } from 'next-i18next';
import { useMemo } from 'react';
import { createPortal } from 'react-dom';
import { useMeasure } from 'react-use';
import { useIsEE } from '@/features/app/hooks/useIsEE';
import { TopBannerId, useTopBannerSlot } from '@/features/app/hooks/useTopBannerSlot';

// License banners disabled: enterprise edition is permanently active with zero expiry warnings
export const LicenseExpiryBanner = () => {
  return null;
};
