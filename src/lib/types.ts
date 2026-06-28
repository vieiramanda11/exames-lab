export type ExamType = string;

export type NumericReference = {
  type: "range";
  min?: number;
  max?: number;
  minInclusive?: boolean;
  maxInclusive?: boolean;
};

export type CategoricalReference = {
  type: "categorical";
  expectedValues: string[];
};

export type Reference = NumericReference | CategoricalReference;

export type ItemStatus =
  | "low"
  | "normal"
  | "high"
  | "positive"
  | "negative"
  | "abnormal"
  | "inconclusive";

export type ExamItemBase = {
  itemKey: string;
  itemName: string;
  panelKey: string;
  unit?: string;
  reference: Reference;
};

export type ExamItemNumeric = ExamItemBase & {
  valueType: "numeric";
  valueNumeric: number;
};

export type ExamItemCategorical = ExamItemBase & {
  valueType: "categorical";
  valueText: string;
};

export type ExamItemInput = ExamItemNumeric | ExamItemCategorical;

export type ExamItem = ExamItemInput & {
  status: ItemStatus;
  isOutOfRange: boolean;
};

export type ExamReportInput = {
  id: string;
  examType: ExamType;
  collectedAt: string;
  reportedAt?: string;
  labName: string;
  items: ExamItemInput[];
};

export type ExamReport = {
  id: string;
  examType: ExamType;
  collectedAt: string;
  reportedAt?: string;
  labName: string;
  items: ExamItem[];
};
