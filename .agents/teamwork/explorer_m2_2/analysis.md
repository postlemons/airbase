# Analysis: Frontend Billing Level Override & Quota Unlock

**Explorer**: explorer_m2_2 (Milestone 2 Explorer: Quota Unlock & Billing Hook)  
**Date**: 2026-10-18  
**Repository**: `/home/postlemons/Documents/GitHub/airbase`  

---

## 1. Executive Summary

In self-hosted Teable, all plan-based feature gates and upgrade prompts in the user interface are orchestrated via `useBillingLevel()`, `UpgradeWrapper.tsx`, and `LevelWithUpgrade.tsx`. The backend (`apps/nestjs-backend`) does not contain billing middleware, Stripe integrations, or quota limiters in self-hosted mode.

Crucially, **`useBillingLevel()` must return the string enum value `BillingProductLevel.Enterprise` (`'enterprise'`)**, NOT the object payload presented in the preliminary specification sample (`docs/enterprise-hybrid-spec.md` §3.3). Returning an object breaks the weight lookup `levelMap[level]` in `UpgradeWrapper.tsx`, causing the frontend to treat the billing level as invalid and falling back to weight 0 (Free tier), which triggers upgrade prompts across all gated UI surfaces.

Replacing `useBillingLevel.ts` with a deterministic hook returning `BillingProductLevel.Enterprise` satisfies all downstream callers (`UpgradeWrapper`, `useSeatConfirm`, `LevelWithUpgrade`, `useBillingLevelConfig`, `BasePageRouter`), permanently unlocking enterprise features (such as Authority Matrix), eliminating upgrade badges, and suppressing upsell paywalls.

---

## 2. Examination of `useBillingLevel.ts` & `BillingProductLevel`

### 2.1 Current Implementation
**File**: `apps/nextjs-app/src/features/app/hooks/useBillingLevel.ts` (lines 1–28):
```typescript
import { useQuery } from '@tanstack/react-query';
import { getInstanceUsage, getSubscriptionSummary } from '@teable/openapi';
import { ReactQueryKeys } from '@teable/sdk/config';
import { useBaseUsage } from './useBaseUsage';
import { useIsCloud } from './useIsCloud';
import { useIsEE } from './useIsEE';

export const useBillingLevel = ({ spaceId, baseId }: { spaceId?: string; baseId?: string }) => {
  const isCloud = useIsCloud();
  const isEE = useIsEE();

  const baseUsage = useBaseUsage({ disabled: !baseId });

  const { data: instanceUsage } = useQuery({
    queryKey: ReactQueryKeys.instanceUsage(),
    queryFn: () => getInstanceUsage().then((res) => res.data),
    enabled: isEE && Boolean(spaceId),
  });

  const { data: subscriptionSummary } = useQuery({
    queryKey: ReactQueryKeys.subscriptionSummary(spaceId as string),
    queryFn: () => getSubscriptionSummary(spaceId as string).then((res) => res.data),
    enabled: isCloud && Boolean(spaceId),
  });

  return subscriptionSummary?.level ?? baseUsage?.level ?? instanceUsage?.level;
};
```

### 2.2 `BillingProductLevel` Definition
**File**: `packages/openapi/src/billing/subscription/get-subscription-summary.ts` (lines 12–17):
```typescript
export enum BillingProductLevel {
  Free = 'free',
  Pro = 'pro',
  Business = 'business',
  Enterprise = 'enterprise',
}
```
Exported through:
- `packages/openapi/src/billing/index.ts`
- `packages/openapi/src/index.ts`
- Re-exported across `@teable/openapi`

### 2.3 Current Return Value & Behavior
The hook returns `BillingProductLevel | undefined` (a string enum value).
In standard self-hosted mode:
- `isCloud` is `false` (`edition !== 'CLOUD'`).
- `isEE` is `false` unless `NEXT_BUILD_ENV_EDITION` is explicitly set to `'EE'`.
- `baseUsage` queries `/base/:baseId/usage`, which is disabled when `!isCloud && !isEE` and not implemented in `nestjs-backend`.
- `instanceUsage` queries `/instance/usage`, which is disabled and not implemented in `nestjs-backend`.
- `subscriptionSummary` queries `/space/:spaceId/billing/subscription/summary`, which is disabled and not implemented in `nestjs-backend`.

Result: `useBillingLevel()` returns `undefined`, which defaults components to tier weight 0 (below Free).

---

## 3. Examination of Callers of `useBillingLevel()`

### 3.1 `UpgradeWrapper.tsx` and `getBillingLevelWeight()`
**File**: `apps/nextjs-app/src/features/app/components/billing/UpgradeWrapper.tsx` (lines 40–56, 84, 131–136, 273–285):

```typescript
const getBillingLevelWeight = (level?: BillingProductLevel): number => {
  const levelMap: Record<BillingProductLevel, number> = {
    [BillingProductLevel.Free]: 1,
    [BillingProductLevel.Pro]: 2,
    [BillingProductLevel.Business]: 3,
    [BillingProductLevel.Enterprise]: 4,
  };
  return level ? levelMap[level] : 0;
};

const isLevelSufficient = (
  currentLevel?: BillingProductLevel,
  targetLevel?: BillingProductLevel
): boolean => {
  if (!targetLevel) return true;
  return getBillingLevelWeight(currentLevel) >= getBillingLevelWeight(targetLevel);
};
```

#### Why Returning an Object Breaks `UpgradeWrapper`:
If `useBillingLevel()` returns the spec §3.3 object `{ level: 'enterprise', ... }`:
1. `levelMap[currentLevel as any]` returns `undefined` because objects are not valid keys in `levelMap`.
2. `getBillingLevelWeight(object)` returns `undefined` (or evaluates to `false` in comparison).
3. `isLevelSufficient(object, BillingProductLevel.Pro)` becomes `undefined >= 2` which evaluates to `false`.
4. The component decides the user's level is insufficient for all paid features.
5. Upgrade badges and paywall click interceptors are triggered.

#### When Returning String `'enterprise'` (`BillingProductLevel.Enterprise`):
1. `getBillingLevelWeight(BillingProductLevel.Enterprise)` = 4.
2. For all targets:
   - Target Free (weight 1): `4 >= 1` (true)
   - Target Pro (weight 2): `4 >= 2` (true)
   - Target Business (weight 3): `4 >= 3` (true)
   - Target Enterprise (weight 4): `4 >= 4` (true)
3. `isLevelSufficientMemo` is always `true`.
4. `needsUpgrade` (`!isReadOnlyPreview && currentLevel && !isLevelSufficientMemo && !!targetBillingLevel && !isCommunity`) is always `false`.
5. `badge` is `null`.
6. `UpgradeWrapper` directly renders `children` with no click interception.

### 3.2 `useSeatConfirm.ts`
**File**: `apps/nextjs-app/src/features/app/hooks/useSeatConfirm.ts` (lines 63–72):
```typescript
export const useSeatConfirm = ({ spaceId, baseId }: { spaceId?: string; baseId?: string }) => {
  const isCloud = useIsCloud();
  const isEE = useIsEE();
  const level = useBillingLevel({ spaceId, baseId });
  const isPaidSpace = isCloud && level != null && level !== BillingProductLevel.Free;
```
- In self-hosted mode (`isCloud === false`), `isPaidSpace` is `false`.
- If `isEE` is `false`, the hook resolves directly to `return true;`, imposing no seat limits or confirmation barriers.

### 3.3 `LevelWithUpgrade.tsx`
**File**: `apps/nextjs-app/src/features/app/components/billing/LevelWithUpgrade.tsx` (lines 44, 86–95):
```typescript
const isEnterprise = level === BillingProductLevel.Enterprise;
...
{withUpgrade && upgradeCtaEnabled && !isEnterprise && !isAppSumo && (
  <Button ... onClick={onClick}>
    {t('actions.upgrade')}
  </Button>
)}
```
When `level === BillingProductLevel.Enterprise`, `!isEnterprise` is `false`, which completely hides the "Upgrade" button.

### 3.4 `useBillingLevelConfig.ts`
**File**: `apps/nextjs-app/src/features/app/hooks/useBillingLevelConfig.ts` (lines 32–37):
```typescript
[BillingProductLevel.Enterprise]: {
  name: t('level.enterprise'),
  description: t('billing.levelTips', { level: t('level.enterprise') }),
  tagCls: 'bg-primary text-primary-foreground',
  upgradeTagCls: 'border border-primary',
}
```
When passed `BillingProductLevel.Enterprise`, it returns the Enterprise badge styling and description.

### 3.5 UI Surfaces Gated by Billing Level
The following UI elements are gated via `UpgradeWrapper`:
1. **Authority Matrix**: `apps/nextjs-app/src/features/app/blocks/base/base-side-bar/BasePageRouter.tsx` lines 95–101:
   - Route `/base/[baseId]/authority-matrix` specifies `targetBillingLevel: BillingProductLevel.Business`.
   - With `useBillingLevel` returning Enterprise, the badge is removed and access is unlocked.
2. **AI Field Config**: `apps/nextjs-app/src/features/app/components/field-setting/field-ai-config/FieldAiConfig.tsx` line 196:
   - `<UpgradeWrapper targetBillingLevel={BillingProductLevel.Pro}>`
   - With Enterprise, the field configuration is directly interactive.
3. **Space Setting Sidebar**: `apps/nextjs-app/src/features/app/components/sidebar/SidebarContent.tsx` lines 49–90:
   - Wraps routes with `UpgradeWrapper`.
4. **Admin Branding Settings**: `apps/nextjs-app/src/features/app/blocks/admin/setting/SettingPage.tsx` line 382:
   - Checks `instanceUsage?.level === BillingProductLevel.Enterprise` to show custom branding settings.

---

## 4. Backend Billing & Quota Analysis in Self-Hosted Mode

A search across `apps/nestjs-backend` confirms:
1. **No Stripe or billing dependencies**: There are no billing controllers, webhooks, or guards.
2. **Missing usage endpoints in Community Backend**:
   - `/instance/usage` (not defined)
   - `/base/:baseId/usage` (not defined)
   - `/space/:spaceId/billing/subscription/summary` (not defined)
3. **No table row limits active**:
   - `packages/v2/core/src/domain/shared/TableDataSafetyLimits.ts`: `maxRowsPerTable` defaults to `undefined`. `ensureWithinTableDataSafetyLimit` explicitly returns `ok(undefined)` when `max == null`.
   - `packages/v2/adapter-repository-postgres/src/repositories/PostgresTableRowLimitPlugin.ts`: Only registers if `tableMaxRowLimit > 0` is passed in configuration; neither `apps/nestjs-backend` nor the config files enable this plugin.
4. **Conclusion**: All quota gates, paywalls, and upsell prompts exist strictly on the frontend and are mediated by `useBillingLevel`. Overriding this hook achieves complete quota unlock.

---

## 5. Interaction with `isCommunity` and `edition`

In `apps/nextjs-app/src/features/app/components/billing/UpgradeWrapper.tsx`:
```typescript
// Line 269
if (isCommunity) {
  return null;
}
```
And in `apps/nextjs-app/src/features/app/blocks/base/base-side-bar/BaseNodeTree.tsx`:
```typescript
// Lines 165-167
const canCreateWorkflow = !isCommunity && Boolean(permission?.['automation|create']);
const canCreateRoutine = !isCommunity && Boolean(permission?.['routine|create']);
const canCreateApp = !isCommunity && Boolean(aiChatEnabled && permission?.['app|create']);
```
Where `useIsCommunity()` is:
```typescript
export const useIsCommunity = () => {
  const { edition } = useEnv();
  const isReadOnlyPreview = useIsReadOnlyPreview();
  if (isReadOnlyPreview) return false;
  return edition?.toUpperCase() != 'EE' && edition?.toUpperCase() != 'CLOUD';
};
```

### Recommendation
For the full Enterprise Hybrid experience, `edition` in the environment or server context should be set to `'EE'`:
- In `.env`: `NEXT_BUILD_ENV_EDITION=EE`
- In `apps/nextjs-app/src/lib/withEnv.ts`: ensuring `edition: process.env.NEXT_BUILD_ENV_EDITION ?? 'EE'` is provided to `IServerEnv`.

---

## 6. Proposed Code Change for `useBillingLevel.ts`

### Target File
`apps/nextjs-app/src/features/app/hooks/useBillingLevel.ts`

### Proposed Content
```typescript
import { BillingProductLevel } from '@teable/openapi';

/**
 * Enterprise Hybrid Billing Level Override
 * Permanently returns BillingProductLevel.Enterprise ('enterprise') to unlock
 * all enterprise features, disable paywalls, and remove upgrade badges.
 */
export const useBillingLevel = (
  _props?: { spaceId?: string; baseId?: string }
): BillingProductLevel => {
  return BillingProductLevel.Enterprise;
};
```

### Verification Rationale
1. **Exact string return**: Returns `BillingProductLevel.Enterprise === 'enterprise'`, giving weight 4 in `getBillingLevelWeight()`.
2. **Backward-compatible signature**: `_props?: { spaceId?: string; baseId?: string }` allows existing callers with `{ spaceId, baseId }` as well as callers with no arguments to typecheck cleanly.
3. **Zero network calls**: Eliminates queries for non-existent backend endpoints (`/instance/usage`, `/subscription/summary`, `/usage`).
4. **Zero runtime overhead**: Instantaneous return with no state or react-query listeners.
