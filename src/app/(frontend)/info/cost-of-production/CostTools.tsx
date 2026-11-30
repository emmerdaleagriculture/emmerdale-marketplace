'use client';

import { useCallback, useEffect, useState } from 'react';
import { costContextAction, type CostContext } from './actions';
import { CropBudget, type CarriedOp } from './CropBudget';
import { OperationCost } from './OperationCost';

/**
 * The two calculators, so a job costed with your own kit can be carried into
 * the crop budget, and the signed-in member's own records (saved budgets,
 * diary, coverage runs, Books) fetched once for both. The page stays static:
 * the records arrive after it has drawn.
 */
export function CostTools() {
  const [carried, setCarried] = useState<CarriedOp | null>(null);
  const [ctx, setCtx] = useState<CostContext | null>(null);
  const refresh = useCallback(() => {
    costContextAction()
      .then(setCtx)
      // A failed refresh keeps what was there (a member is not shown "sign in" over a blip).
      .catch(() => setCtx((p) => p ?? { signedIn: false }));
  }, []);
  useEffect(refresh, [refresh]);
  return (
    <>
      <OperationCost
        runs={ctx && ctx.signedIn && ctx.member ? ctx.runs : []}
        signedIn={Boolean(ctx?.signedIn)}
        onUse={(opId, variablePerHa, fixedPerHa) => {
          setCarried((p) => ({ opId, variablePerHa, fixedPerHa, n: (p?.n ?? 0) + 1 }));
          document.getElementById('crop')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }}
      />
      <CropBudget carried={carried} ctx={ctx} refresh={refresh} />
    </>
  );
}
