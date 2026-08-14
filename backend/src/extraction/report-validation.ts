import { BadRequestException } from '@nestjs/common';
import type {
  CategoricalReference,
  ExamItemInput,
  ExamReportInput,
  NumericReference,
  Reference,
} from './report.types';

// Server-side port of frontend/src/lib/report-import.ts (validation only — no
// hydration/health). Guarantees Claude's output matches the ExamReport shape
// before anything is persisted.

type JsonObject = Record<string, unknown>;

function isObject(value: unknown): value is JsonObject {
  return typeof value === 'object' && value !== null;
}

function readString(obj: JsonObject, key: string, context: string): string {
  const value = obj[key];
  if (typeof value !== 'string' || !value.trim()) {
    throw new BadRequestException(`${context}: campo '${key}' deve ser texto.`);
  }
  return value;
}

function readOptionalString(obj: JsonObject, key: string): string | undefined {
  const value = obj[key];
  if (typeof value === 'undefined') return undefined;
  if (typeof value !== 'string') {
    throw new BadRequestException(
      `Campo '${key}' deve ser texto quando informado.`,
    );
  }
  return value;
}

function readNumber(obj: JsonObject, key: string, context: string): number {
  const value = obj[key];
  if (typeof value !== 'number' || Number.isNaN(value)) {
    throw new BadRequestException(`${context}: campo '${key}' deve ser numero.`);
  }
  return value;
}

function parseReference(value: unknown, context: string): Reference {
  if (!isObject(value)) {
    throw new BadRequestException(`${context}: referencia invalida.`);
  }

  const type = value.type;
  if (type === 'range') {
    const reference: NumericReference = { type: 'range' };
    if (typeof value.min !== 'undefined') {
      if (typeof value.min !== 'number') {
        throw new BadRequestException(`${context}: referencia.min deve ser numero.`);
      }
      reference.min = value.min;
    }
    if (typeof value.max !== 'undefined') {
      if (typeof value.max !== 'number') {
        throw new BadRequestException(`${context}: referencia.max deve ser numero.`);
      }
      reference.max = value.max;
    }
    if (typeof value.minInclusive === 'boolean') {
      reference.minInclusive = value.minInclusive;
    }
    if (typeof value.maxInclusive === 'boolean') {
      reference.maxInclusive = value.maxInclusive;
    }
    return reference;
  }

  if (type === 'categorical') {
    if (
      !Array.isArray(value.expectedValues) ||
      value.expectedValues.some((entry) => typeof entry !== 'string')
    ) {
      throw new BadRequestException(
        `${context}: referencia.expectedValues deve ser um array de textos.`,
      );
    }
    const reference: CategoricalReference = {
      type: 'categorical',
      expectedValues: value.expectedValues as string[],
    };
    return reference;
  }

  throw new BadRequestException(
    `${context}: referencia.type deve ser 'range' ou 'categorical'.`,
  );
}

function parseItem(
  value: unknown,
  reportIndex: number,
  itemIndex: number,
): ExamItemInput {
  const context = `Relatorio ${reportIndex + 1}, item ${itemIndex + 1}`;
  if (!isObject(value)) {
    throw new BadRequestException(`${context}: item invalido.`);
  }

  const itemKey = readString(value, 'itemKey', context);
  const itemName = readString(value, 'itemName', context);
  const panelKey = readString(value, 'panelKey', context);
  const unit = readOptionalString(value, 'unit');
  const reference = parseReference(value.reference, context);
  const valueType = readString(value, 'valueType', context);

  if (valueType === 'numeric') {
    return {
      itemKey,
      itemName,
      panelKey,
      unit,
      reference,
      valueType: 'numeric',
      valueNumeric: readNumber(value, 'valueNumeric', context),
    };
  }

  if (valueType === 'categorical') {
    return {
      itemKey,
      itemName,
      panelKey,
      unit,
      reference,
      valueType: 'categorical',
      valueText: readString(value, 'valueText', context),
    };
  }

  throw new BadRequestException(
    `${context}: valueType deve ser 'numeric' ou 'categorical'.`,
  );
}

function parseReport(value: unknown, reportIndex: number): ExamReportInput {
  const context = `Relatorio ${reportIndex + 1}`;
  if (!isObject(value)) {
    throw new BadRequestException(`${context}: relatorio invalido.`);
  }
  if (!Array.isArray(value.items)) {
    throw new BadRequestException(`${context}: campo 'items' deve ser uma lista.`);
  }

  return {
    id: readString(value, 'id', context),
    examType: readString(value, 'examType', context),
    collectedAt: readString(value, 'collectedAt', context),
    reportedAt: readOptionalString(value, 'reportedAt'),
    labName: readString(value, 'labName', context),
    items: value.items.map((item, itemIndex) =>
      parseItem(item, reportIndex, itemIndex),
    ),
  };
}

/** Validate the `{ reports: [...] }` object returned by extraction. */
export function parseExtractedReports(input: unknown): ExamReportInput[] {
  const reports =
    isObject(input) && Array.isArray(input.reports)
      ? input.reports
      : Array.isArray(input)
        ? input
        : null;

  if (!reports) {
    throw new BadRequestException(
      "Extracao invalida: esperado um objeto com campo 'reports'.",
    );
  }

  const parsed = reports.map((report, index) => parseReport(report, index));
  if (parsed.length === 0) {
    throw new BadRequestException('Nenhum exame encontrado no PDF.');
  }
  return parsed;
}
