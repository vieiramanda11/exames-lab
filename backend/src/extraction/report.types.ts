// Server-side mirror of frontend/src/lib/types.ts (input shapes only — status /
// isOutOfRange are computed on the frontend by health.ts and not stored here).

export type NumericReference = {
  type: 'range';
  min?: number;
  max?: number;
  minInclusive?: boolean;
  maxInclusive?: boolean;
};

export type CategoricalReference = {
  type: 'categorical';
  expectedValues: string[];
};

export type Reference = NumericReference | CategoricalReference;

export type ExamItemBase = {
  itemKey: string;
  itemName: string;
  panelKey: string;
  unit?: string;
  reference: Reference;
};

export type ExamItemNumeric = ExamItemBase & {
  valueType: 'numeric';
  valueNumeric: number;
};

export type ExamItemCategorical = ExamItemBase & {
  valueType: 'categorical';
  valueText: string;
};

export type ExamItemInput = ExamItemNumeric | ExamItemCategorical;

export type ExamReportInput = {
  id: string;
  examType: string;
  collectedAt: string;
  reportedAt?: string;
  labName: string;
  items: ExamItemInput[];
};
