# Handoff Report: Frontend Billing Level Override & Quota Unlock

**Agent**: explorer_m2_2 (Milestone 2 Explorer: Quota Unlock & Billing Hook)  
**Task**: Milestone 2 Subtask 2 (Investigate frontend billing level override, callers, backend quota guards, and formulate precise modification)  
**Date**: 2026-10-18  
**Handoff Type**: Hard (Investigation complete)  

---

## 1. Observation

1. **`useBillingLevel.ts` Implementation**:
   - Location: `apps/nextjs-app/src/features/app/hooks/useBillingLevel.ts:1-28`.
   - Current implementation:
     ```typescript
     export const useBillingLevel = ({ spaceId, baseId }: { spaceId?: string; baseId?: string }) => {
       const isCloud = useIsCloud();
       const isEE = useIsEE();
       const baseUsage = useBaseUsage({ disabled: !baseId });
       const { data: instanceUsage } = useQuery({ ... enabled: isEE && Boolean(spaceId) });
       const { data: subscriptionSummary } = useQuery({ ... enabled: isCloud && Boolean(spaceId) });
       return subscriptionSummary?.level ?? baseUsage?.level ?? instanceUsage?.level;
     };
     ```
   - In self-hosted mode with default settings, `isCloud` is false and `isEE` is false. All three queries are disabled or return undefined. The hook returns `undefined`.

2. **`BillingProductLevel` Definition**:
   - Location: `packages/openapi/src/billing/subscription/get-subscription-summary.ts:12-17`.
   - Quoting directly:
     ```typescript
     export enum BillingProductLevel {
       Free = 'free',
       Pro = 'pro',
       Business = 'business',
       Enterprise = 'enterprise',
     }
     ```
   - Exported in `@teable/openapi`. The value of `BillingProductLevel.Enterprise` is the string `'enterprise'`.

3. **`UpgradeWrapper.tsx` Weight Computation**:
   - Location: `apps/nextjs-app/src/features/app/components/billing/UpgradeWrapper.tsx:40-56`.
   - Quoting directly:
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
   - Call site at line 84: `const currentLevel = useBillingLevel(baseId ? { baseId } : { spaceId });`.
   - `levelMap` expects keys of type `BillingProductLevel` (`'free' | 'pro' | 'business' | 'enterprise'`). An object key results in `levelMap[key] === undefined`.

4. **Callers of `useBillingLevel`**:
   - `UpgradeWrapper.tsx:84`: `const currentLevel = useBillingLevel(baseId ? { baseId } : { spaceId });`.
   - `useSeatConfirm.ts:67`: `const level = useBillingLevel({ spaceId, baseId });`.
   - `UpgradeWrapper.spec.tsx:37-40`:
     ```typescript
     vi.mock('../../hooks/useBillingLevel', async () => {
       const { BillingProductLevel } = await import('@teable/openapi');
       return { useBillingLevel: () => BillingProductLevel.Free };
     });
     ```

5. **Backend Quota & Billing Guards**:
   - Grep for `BillingProductLevel`, `getSubscriptionSummary`, `GET_SUBSCRIPTION_SUMMARY`, `GET_INSTANCE_USAGE`, `GET_BASE_USAGE` in `apps/nestjs-backend` returned 0 matches.
   - `apps/nestjs-backend` contains no Stripe SDK, no billing middleware, and no subscription router.
   - In `packages/v2/core/src/domain/shared/TableDataSafetyLimits.ts:58-93`, `DEFAULT_TABLE_DATA_SAFETY_LIMITS.tableSchema.maxRowsPerTable` is `undefined`, and line 281 states `if (max == null || attempted <= max) return ok(undefined);`.
   - In `packages/v2/adapter-repository-postgres/src/di/register.ts:62-63`, `PostgresTableRowLimitPlugin` is only registered if `tableMaxRowLimit > 0` is passed in config, which is not set in `nestjs-backend`.

6. **Vitest Verification**:
   - Executed: `pnpm --filter @teable/app exec vitest run src/features/app/components/billing/UpgradeWrapper.spec.tsx`.
   - Result: 2 passed (2 tests), 0 failures.

---

## 2. Logic Chain

1. **Step 1 (Caller Expectation)**: From Observation 3 and 4, `UpgradeWrapper.tsx` and `useSeatConfirm.ts` invoke `useBillingLevel(...)` expecting a value compatible with `BillingProductLevel` (`'free' | 'pro' | 'business' | 'enterprise'`).
2. **Step 2 (Spec §3.3 Conflict)**: The preliminary code sample in `docs/enterprise-hybrid-spec.md` §3.3 proposed returning an object `{ level: 'enterprise', isEnterprise: true, ... }`. If an object is passed into `getBillingLevelWeight()`, `levelMap[currentLevel]` indexes by object, resulting in `undefined`. As a consequence, `isLevelSufficient` fails (`undefined >= getBillingLevelWeight(targetLevel)` evaluates to false), causing `UpgradeWrapper` to treat the user as unentitled and displaying upgrade badges and click handlers.
3. **Step 3 (Enterprise Resolution)**: When `useBillingLevel()` returns `BillingProductLevel.Enterprise` (the string `'enterprise'`), `getBillingLevelWeight(BillingProductLevel.Enterprise)` evaluates to `4`. For every target level (`Free` = 1, `Pro` = 2, `Business` = 3, `Enterprise` = 4), `4 >= targetWeight` evaluates to `true`.
4. **Step 4 (Upgrade Prompt Suppression)**: With `isLevelSufficientMemo` resolving to `true`, `needsUpgrade` in `UpgradeWrapper.tsx:131-136` evaluates to `false`. Therefore `badge` resolves to `null`, and line 273 directly returns `children` without click capture interception.
5. **Step 5 (Backend Reality)**: From Observation 5, backend self-hosted operations do not gate requests by subscription tier, row quota, or billing status. Thus, overriding `useBillingLevel` on the frontend completely unlocks the user experience without requiring backend billing bypasses.

---

## 3. Caveats

1. **Interaction with `isCommunity`**: `UpgradeWrapper.tsx` line 269 contains:
   ```typescript
   if (isCommunity) {
     return null;
   }
   ```
   `useIsCommunity()` returns true when `edition` is not `'EE'` and not `'CLOUD'`. If non-function children are passed to `UpgradeWrapper` while `isCommunity` is true, the element renders as `null`. In `apps/nextjs-app`, this affects non-function children and feature checks in `BaseNodeTree.tsx` (lines 165–167: `canCreateWorkflow`, `canCreateRoutine`, `canCreateApp`). Setting `NEXT_BUILD_ENV_EDITION=EE` in the environment guarantees `isCommunity` is false.
2. **`useBaseUsage` Dependent Features**: Certain sub-features (e.g. `buttonFieldEnable` in `ButtonOptions.tsx:182` and `chatAIEnable` in `FieldMenu.tsx:153`) check `usage?.limit?.<feature>`. Since `/base/:baseId/usage` does not exist on self-hosted backend, `usage` is undefined. The primary mission focuses on `useBillingLevel`, but if button fields or chat features require UI enablement, `useBaseUsage` or backend mock usage could be addressed in later milestones if needed.

---

## 4. Conclusion

`apps/nextjs-app/src/features/app/hooks/useBillingLevel.ts` must be modified to export:

```typescript
import { BillingProductLevel } from '@teable/openapi';

export const useBillingLevel = (
  _props?: { spaceId?: string; baseId?: string }
): BillingProductLevel => {
  return BillingProductLevel.Enterprise;
};
```

This:
1. Returns `BillingProductLevel.Enterprise` (string `'enterprise'`), giving weight 4 in `UpgradeWrapper.tsx`.
2. Permanently unlocks all enterprise-gated UI routes (including Authority Matrix at `/base/[baseId]/authority-matrix` which targets `Business`).
3. Removes upgrade badges and suppresses payment/upgrade modals.
4. Maintains signature compatibility with existing callers (`{ spaceId, baseId }` and parameterless).
5. Eliminates 3 unused React Query network requests against non-existent endpoints.

---

## 5. Verification Method

1. **Unit Testing**:
   Run the frontend unit test suite for UpgradeWrapper:
   ```bash
   pnpm --filter @teable/app exec vitest run src/features/app/components/billing/UpgradeWrapper.spec.tsx
   ```
2. **Type Checking**:
   Run type checking on `@teable/app`:
   ```bash
   pnpm --filter @teable/app typecheck
   ```
3. **Weight Inspection**:
   In `UpgradeWrapper.tsx`, verify:
   `getBillingLevelWeight(BillingProductLevel.Enterprise) === 4`
   `isLevelSufficient(BillingProductLevel.Enterprise, BillingProductLevel.Business) === true`
   `isLevelSufficient(BillingProductLevel.Enterprise, BillingProductLevel.Enterprise) === true`
4. **Invalidation Conditions**:
   - If `useBillingLevel` returns an object instead of a string, `UpgradeWrapper.spec.tsx` and UI weight checks will fail.
   - If `_props` is not optional, parameterless callers will fail typecheck.
