import React from 'react';

export const SampleDataNotice: React.FC = () => (
  <div role="alert" className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm font-semibold text-amber-900">
    Sample data: the AI service didn't return a result, so these figures are generic examples and not analysis of your range or the market. This run wasn't counted against your allowance.
  </div>
);
