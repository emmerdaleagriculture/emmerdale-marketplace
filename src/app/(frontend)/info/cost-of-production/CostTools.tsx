'use client';

import { useState } from 'react';
import { CropBudget, type CarriedOp } from './CropBudget';
import { OperationCost } from './OperationCost';

/** The two calculators, so a job costed with your own kit can be carried into the crop budget. */
export function CostTools() {
  const [carried, setCarried] = useState<CarriedOp | null>(null);
  return (
    <>
      <OperationCost
        onUse={(opId, variablePerHa, fixedPerHa) => {
          setCarried((p) => ({ opId, variablePerHa, fixedPerHa, n: (p?.n ?? 0) + 1 }));
          document.getElementById('crop')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }}
      />
      <CropBudget carried={carried} />
    </>
  );
}
