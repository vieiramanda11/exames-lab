import type { ExamItemInput, ItemStatus } from "@/lib/types";

type Evaluation = {
  status: ItemStatus;
  isOutOfRange: boolean;
};

export function evaluateItem(item: ExamItemInput): Evaluation {
  if (item.valueType === "numeric") {
    const ref = item.reference;
    if (ref.type !== "range") {
      return { status: "inconclusive", isOutOfRange: false };
    }

    const hasMin = typeof ref.min === "number";
    const hasMax = typeof ref.max === "number";

    if (!hasMin && !hasMax) {
      return { status: "inconclusive", isOutOfRange: false };
    }

    const isLow = hasMin
      ? ref.minInclusive === false
        ? item.valueNumeric <= (ref.min as number)
        : item.valueNumeric < (ref.min as number)
      : false;

    const isHigh = hasMax
      ? ref.maxInclusive === false
        ? item.valueNumeric >= (ref.max as number)
        : item.valueNumeric > (ref.max as number)
      : false;

    if (isLow) {
      return { status: "low", isOutOfRange: true };
    }

    if (isHigh) {
      return { status: "high", isOutOfRange: true };
    }

    return { status: "normal", isOutOfRange: false };
  }

  const ref = item.reference;
  if (ref.type !== "categorical") {
    return { status: "inconclusive", isOutOfRange: false };
  }

  if (ref.expectedValues.length === 0) {
    return { status: "inconclusive", isOutOfRange: false };
  }

  const normalizedValue = item.valueText.trim().toLowerCase();
  const expected = ref.expectedValues.map((value) => value.trim().toLowerCase());
  const matchesReference = expected.includes(normalizedValue);

  if (matchesReference) {
    return {
      status: normalizedValue.includes("neg") ? "negative" : "normal",
      isOutOfRange: false,
    };
  }

  return {
    status: normalizedValue.includes("pos") ? "positive" : "abnormal",
    isOutOfRange: true,
  };
}
