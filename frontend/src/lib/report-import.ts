import { evaluateItem } from "@/lib/health";
import type {
  CategoricalReference,
  ExamItemInput,
  ExamReport,
  ExamReportInput,
  NumericReference,
  Reference,
} from "@/lib/types";

type JsonObject = Record<string, unknown>;

function isObject(value: unknown): value is JsonObject {
  return typeof value === "object" && value !== null;
}

function readString(obj: JsonObject, key: string, context: string): string {
  const value = obj[key];
  if (typeof value !== "string" || !value.trim()) {
    throw new Error(`${context}: campo '${key}' deve ser texto.`);
  }
  return value;
}

function readOptionalString(obj: JsonObject, key: string): string | undefined {
  const value = obj[key];
  if (typeof value === "undefined") {
    return undefined;
  }
  if (typeof value !== "string") {
    throw new Error(`Campo '${key}' deve ser texto quando informado.`);
  }
  return value;
}

function readNumber(obj: JsonObject, key: string, context: string): number {
  const value = obj[key];
  if (typeof value !== "number" || Number.isNaN(value)) {
    throw new Error(`${context}: campo '${key}' deve ser numero.`);
  }
  return value;
}

function parseReference(value: unknown, context: string): Reference {
  if (!isObject(value)) {
    throw new Error(`${context}: referencia invalida.`);
  }

  const type = value.type;
  if (type === "range") {
    const reference: NumericReference = { type: "range" };
    if (typeof value.min !== "undefined") {
      if (typeof value.min !== "number") {
        throw new Error(`${context}: referencia.min deve ser numero.`);
      }
      reference.min = value.min;
    }
    if (typeof value.max !== "undefined") {
      if (typeof value.max !== "number") {
        throw new Error(`${context}: referencia.max deve ser numero.`);
      }
      reference.max = value.max;
    }
    if (typeof value.minInclusive === "boolean") {
      reference.minInclusive = value.minInclusive;
    }
    if (typeof value.maxInclusive === "boolean") {
      reference.maxInclusive = value.maxInclusive;
    }
    return reference;
  }

  if (type === "categorical") {
    if (!Array.isArray(value.expectedValues) || value.expectedValues.some((entry) => typeof entry !== "string")) {
      throw new Error(`${context}: referencia.expectedValues deve ser um array de textos.`);
    }
    const reference: CategoricalReference = {
      type: "categorical",
      expectedValues: value.expectedValues,
    };
    return reference;
  }

  throw new Error(`${context}: referencia.type deve ser 'range' ou 'categorical'.`);
}

function parseItem(value: unknown, reportIndex: number, itemIndex: number): ExamItemInput {
  const context = `Relatorio ${reportIndex + 1}, item ${itemIndex + 1}`;

  if (!isObject(value)) {
    throw new Error(`${context}: item invalido.`);
  }

  const itemKey = readString(value, "itemKey", context);
  const itemName = readString(value, "itemName", context);
  const panelKey = readString(value, "panelKey", context);
  const unit = readOptionalString(value, "unit");
  const reference = parseReference(value.reference, context);
  const valueType = readString(value, "valueType", context);

  if (valueType === "numeric") {
    return {
      itemKey,
      itemName,
      panelKey,
      unit,
      reference,
      valueType: "numeric",
      valueNumeric: readNumber(value, "valueNumeric", context),
    };
  }

  if (valueType === "categorical") {
    return {
      itemKey,
      itemName,
      panelKey,
      unit,
      reference,
      valueType: "categorical",
      valueText: readString(value, "valueText", context),
    };
  }

  throw new Error(`${context}: valueType deve ser 'numeric' ou 'categorical'.`);
}

function parseReport(value: unknown, reportIndex: number): ExamReportInput {
  const context = `Relatorio ${reportIndex + 1}`;
  if (!isObject(value)) {
    throw new Error(`${context}: relatorio invalido.`);
  }

  if (!Array.isArray(value.items)) {
    throw new Error(`${context}: campo 'items' deve ser uma lista.`);
  }

  return {
    id: readString(value, "id", context),
    examType: readString(value, "examType", context),
    collectedAt: readString(value, "collectedAt", context),
    reportedAt: readOptionalString(value, "reportedAt"),
    labName: readString(value, "labName", context),
    items: value.items.map((item, itemIndex) => parseItem(item, reportIndex, itemIndex)),
  };
}

export function hydrateReports(reports: ExamReportInput[]): ExamReport[] {
  return reports
    .map((report) => ({
      ...report,
      items: report.items.map((item) => {
        const normalizedItem = normalizeMillions(item);
        const evaluation = evaluateItem(normalizedItem);
        return {
          ...normalizedItem,
          status: evaluation.status,
          isOutOfRange: evaluation.isOutOfRange,
        };
      }),
    }))
    .sort((a, b) => a.collectedAt.localeCompare(b.collectedAt));
}

function normalizeMillions(item: ExamItemInput): ExamItemInput {
  if (item.valueType !== "numeric" || !/10\^?6|milh(?:a|õ|o)/i.test(item.unit ?? "")) {
    return item;
  }

  const reference =
    item.reference.type === "range"
      ? {
          ...item.reference,
          min: typeof item.reference.min === "number" ? item.reference.min * 1e6 : undefined,
          max: typeof item.reference.max === "number" ? item.reference.max * 1e6 : undefined,
        }
      : item.reference;

  return {
    ...item,
    unit: "/µL",
    valueNumeric: item.valueNumeric * 1e6,
    reference,
  };
}

export function parseImportedReports(input: unknown): ExamReport[] {
  const reports = Array.isArray(input)
    ? input
    : isObject(input) && Array.isArray(input.reports)
      ? input.reports
      : null;

  if (!reports) {
    throw new Error("JSON invalido: use um array de relatorios ou um objeto com campo 'reports'.");
  }

  const parsedReports = reports.map((report, reportIndex) => parseReport(report, reportIndex));
  if (parsedReports.length === 0) {
    throw new Error("Nenhum relatorio encontrado no JSON.");
  }

  return hydrateReports(parsedReports);
}
