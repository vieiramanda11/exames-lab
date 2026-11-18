import { parseImportedReports } from "@/lib/report-import";
import type { ExamItem, ExamReport } from "@/lib/types";

export type DashboardReport = ExamReport & {
  ownerId?: string;
  ownerName?: string;
  ownerEmail?: string;
};

export type GroupedExam = {
  examType: string;
  reports: DashboardReport[];
};

export type SharedOwnerGroup = {
  ownerId: string;
  ownerName?: string;
  ownerEmail?: string;
  reports: DashboardReport[];
};

type SharedReportApi = {
  id: string;
  examType: string;
  collectedAt: string;
  reportedAt?: string;
  labName: string;
  items: unknown[];
  owner?: {
    id?: string;
    name?: string;
    email?: string;
  };
};

export type TimelineEntry = {
  date: string;
  dateLabel: string;
  value: number;
  normalizedValue: number | null;
  status: ExamItem["status"];
  unit: string;
  labName: string;
  min?: number;
  max?: number;
};

export function formatDate(isoDate: string): string {
  return new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric" }).format(
    new Date(`${isoDate}T00:00:00`),
  );
}

export function formatNumeric(value: number): string {
  return new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 4 }).format(value);
}

export function formatReference(item: ExamItem): string {
  const suffix = item.unit ? ` ${item.unit}` : "";
  const reference = item.reference;

  if (reference.type === "range") {
    const hasMin = typeof reference.min === "number";
    const hasMax = typeof reference.max === "number";

    if (hasMin && hasMax) {
      return `${formatNumeric(reference.min as number)} - ${formatNumeric(reference.max as number)}${suffix}`;
    }

    if (hasMin) {
      const op = reference.minInclusive === false ? ">" : ">=";
      return `${op} ${formatNumeric(reference.min as number)}${suffix}`;
    }

    if (hasMax) {
      const op = reference.maxInclusive === false ? "<" : "<=";
      return `${op} ${formatNumeric(reference.max as number)}${suffix}`;
    }

    return "N/A";
  }

  return reference.expectedValues.join(" | ");
}

export function statusLabel(status: ExamItem["status"]): string {
  switch (status) {
    case "low":
      return "Baixo";
    case "high":
      return "Alto";
    case "normal":
      return "Normal";
    case "positive":
      return "Positivo";
    case "negative":
      return "Negativo";
    case "abnormal":
      return "Fora";
    default:
      return "N/A";
  }
}

export function statusClass(status: ExamItem["status"]): string {
  if (status === "normal" || status === "negative") {
    return "bg-emerald-100 text-emerald-800";
  }

  if (status === "low" || status === "high" || status === "positive" || status === "abnormal") {
    return "bg-rose-100 text-rose-800";
  }

  return "bg-slate-100 text-slate-700";
}

export function parseSharedApiReports(input: unknown): DashboardReport[] {
  if (!Array.isArray(input)) {
    throw new Error("Resposta invalida para exames compartilhados.");
  }

  const sharedApiReports = input as SharedReportApi[];
  const baseForParser = sharedApiReports.map((report) => ({
    id: report.id,
    examType: report.examType,
    collectedAt: report.collectedAt,
    reportedAt: report.reportedAt,
    labName: report.labName,
    items: report.items,
  }));

  const parsed = parseImportedReports(baseForParser);
  const ownerById = new Map(
    sharedApiReports.map((report) => [
      report.id,
      {
        ownerId: report.owner?.id,
        ownerName: report.owner?.name,
        ownerEmail: report.owner?.email,
      },
    ]),
  );

  return parsed.map((report) => ({
    ...report,
    ownerId: ownerById.get(report.id)?.ownerId,
    ownerName: ownerById.get(report.id)?.ownerName,
    ownerEmail: ownerById.get(report.id)?.ownerEmail,
  }));
}

export function groupReportsByExamType(reports: DashboardReport[]): GroupedExam[] {
  const map = new Map<string, DashboardReport[]>();

  for (const report of reports) {
    const key = canonicalExamType(report.examType);
    const current = map.get(key) ?? [];
    current.push(report);
    map.set(key, current);
  }

  return [...map.entries()].map(([examType, groupedReports]) => {
    const reportsByCollection = new Map<string, DashboardReport>();

    for (const report of groupedReports) {
      const collectionKey = `${report.collectedAt}\u0000${report.labName}`;
      const current = reportsByCollection.get(collectionKey);

      if (!current) {
        reportsByCollection.set(collectionKey, report);
        continue;
      }

      const itemsByKey = new Map(current.items.map((item) => [canonicalItemKey(item.itemKey), item]));
      for (const item of report.items) {
        itemsByKey.set(canonicalItemKey(item.itemKey), item);
      }

      reportsByCollection.set(collectionKey, {
        ...current,
        id: `${current.id}:${report.id}`,
        reportedAt: report.reportedAt ?? current.reportedAt,
        items: [...itemsByKey.values()],
      });
    }

    return {
      examType,
      reports: [...reportsByCollection.values()].sort((a, b) => a.collectedAt.localeCompare(b.collectedAt)),
    };
  });
}

const EXAM_TYPE_ALIASES: Record<string, string> = {
  vitamina_b12: "vitaminas",
  vitamina_d: "vitaminas",
};

export function canonicalExamType(examType: string): string {
  return EXAM_TYPE_ALIASES[examType] ?? examType;
}

const ITEM_KEY_ALIASES: Record<string, string> = {
  alt: "tgp",
  ast: "tgo",
  basofilos: "basofilos_abs",
  basofilos_absoluto: "basofilos_abs",
  basofilos_percentual: "basofilos_pct",
  bastoes: "bastoes_abs",
  blastos: "blastos_abs",
  colesterol_nao_hdl: "nao_hdl_c",
  contagem_plaquetas: "plaquetas",
  eosinofilos: "eosinofilos_abs",
  eosinofilos_absoluto: "eosinofilos_abs",
  eosinofilos_percentual: "eosinofilos_pct",
  glicemia_jejum: "glicose",
  hdl: "colesterol_hdl",
  ldl: "colesterol_ldl",
  linfocito_atipico: "linfocitos_atipicos_abs",
  linfocito_atipico_abs: "linfocitos_atipicos_abs",
  linfocito_atipico_pct: "linfocitos_atipicos_pct",
  linfocitos: "linfocitos_abs",
  linfocitos_absoluto: "linfocitos_abs",
  linfocitos_percentual: "linfocitos_pct",
  metamielocitos: "metamielocitos_abs",
  mielocitos: "mielocitos_abs",
  monocitos: "monocitos_abs",
  monocitos_absoluto: "monocitos_abs",
  monocitos_percentual: "monocitos_pct",
  mpv: "vpm",
  neutrofilos_absoluto: "neutrofilos_abs",
  neutrofilos_percentual: "neutrofilos_pct",
  plaquetas: "plaquetas",
  promielocitos: "promielocitos_abs",
  rdw_cv: "rdw",
  segmentados: "neutrofilos_abs",
  segmentados_abs: "neutrofilos_abs",
  segmentados_pct: "neutrofilos_pct",
  trigliceridios: "triglicerides",
  vldl: "colesterol_vldl",
};

export function canonicalItemKey(itemKey: string): string {
  return ITEM_KEY_ALIASES[itemKey] ?? itemKey;
}

export function findReportItem(report: DashboardReport, itemKey: string): ExamItem | undefined {
  const canonicalKey = canonicalItemKey(itemKey);
  return report.items.find((item) => canonicalItemKey(item.itemKey) === canonicalKey);
}

/**
 * Builds a complete panel catalog from every collection. The newest label,
 * unit and reference win, while older-only measurements remain available.
 * Known extractor aliases are merged so equivalent measurements do not split
 * into separate rows and incomplete timelines.
 */
export function collectReportItems(reports: DashboardReport[]): ExamItem[] {
  const itemsByKey = new Map<string, ExamItem>();

  for (const report of reports.toReversed()) {
    for (const item of report.items) {
      const itemKey = canonicalItemKey(item.itemKey);
      if (!itemsByKey.has(itemKey)) {
        itemsByKey.set(itemKey, { ...item, itemKey });
      }
    }
  }

  return [...itemsByKey.values()];
}

export function groupSharedReportsByOwner(reports: DashboardReport[]): SharedOwnerGroup[] {
  const map = new Map<string, SharedOwnerGroup>();

  for (const report of reports) {
    const ownerId = report.ownerId ?? "unknown";
    const current =
      map.get(ownerId) ??
      {
        ownerId,
        ownerName: report.ownerName,
        ownerEmail: report.ownerEmail,
        reports: [],
      };

    current.reports.push(report);

    if (!current.ownerName && report.ownerName) {
      current.ownerName = report.ownerName;
    }

    if (!current.ownerEmail && report.ownerEmail) {
      current.ownerEmail = report.ownerEmail;
    }

    map.set(ownerId, current);
  }

  return [...map.values()]
    .map((group) => ({
      ...group,
      reports: group.reports.sort((a, b) => a.collectedAt.localeCompare(b.collectedAt)),
    }))
    .sort((a, b) => {
      const aLabel = a.ownerName ?? a.ownerEmail ?? a.ownerId;
      const bLabel = b.ownerName ?? b.ownerEmail ?? b.ownerId;
      return aLabel.localeCompare(bLabel, "pt-BR", { sensitivity: "base" });
    });
}

export function summarizeSharedOwners(reports: DashboardReport[]): string {
  const owners = new Set<string>();
  for (const report of reports) {
    if (report.ownerName) {
      owners.add(report.ownerName);
    } else if (report.ownerEmail) {
      owners.add(report.ownerEmail);
    }
  }

  if (owners.size === 0) return "";
  return `${owners.size} pessoa(s): ${Array.from(owners).slice(0, 3).join(", ")}${owners.size > 3 ? "..." : ""}`;
}

export function buildTimeline(selectedExamGroup: GroupedExam | undefined, selectedItemKey: string): TimelineEntry[] {
  if (!selectedExamGroup) {
    return [];
  }

  return selectedExamGroup.reports
    .map((report) => {
      const item = findReportItem(report, selectedItemKey);
      if (!item || item.valueType !== "numeric") {
        return null;
      }

      const min = item.reference.type === "range" ? item.reference.min : undefined;
      const max = item.reference.type === "range" ? item.reference.max : undefined;
      const hasComparableRange = typeof min === "number" && typeof max === "number" && max > min;

      return {
        date: report.collectedAt,
        dateLabel: formatDate(report.collectedAt),
        value: item.valueNumeric,
        normalizedValue: hasComparableRange ? (item.valueNumeric - min) / (max - min) : null,
        status: item.status,
        unit: item.unit ?? "",
        labName: report.labName,
        min,
        max,
      };
    })
    .filter((entry): entry is NonNullable<typeof entry> => Boolean(entry));
}

export function buildTrendSummary(
  chartData: Array<TimelineEntry & { chartValue: number }>,
  trendMode: "absolute" | "normalized",
) {
  if (chartData.length < 2) {
    return null;
  }

  const current = chartData[chartData.length - 1];
  const previous = chartData[chartData.length - 2];
  const delta = current.chartValue - previous.chartValue;

  return {
    delta,
    direction: delta > 0 ? "subiu" : delta < 0 ? "caiu" : "estavel",
    unit: trendMode === "absolute" ? current.unit : "% da faixa",
  };
}

export function buildAbsoluteRefBand(timeline: TimelineEntry[]) {
  const ranges = timeline.filter(
    (entry): entry is TimelineEntry & { min: number; max: number } =>
      typeof entry.min === "number" && typeof entry.max === "number",
  );

  if (!ranges.length) {
    return null;
  }

  const first = ranges[0];
  const sameRange = ranges.every((entry) => entry.min === first.min && entry.max === first.max);
  if (!sameRange) {
    return null;
  }

  return { min: first.min, max: first.max };
}

export function detectReferenceDivergence(timeline: TimelineEntry[]): boolean {
  const signatures = new Set<string>();

  for (const entry of timeline) {
    if (typeof entry.min === "number" && typeof entry.max === "number") {
      signatures.add(`${entry.min}:${entry.max}`);
    }
  }

  return signatures.size > 1;
}

export function summarizeReferenceForItem(reports: DashboardReport[], itemKey: string): string {
  const references = reports
    .map((report) => findReportItem(report, itemKey))
    .filter((entry): entry is ExamItem => Boolean(entry))
    .map((entry) => formatReference(entry));

  const uniqueReferences = [...new Set(references)];
  if (uniqueReferences.length <= 1) {
    return uniqueReferences[0] ?? "N/A";
  }

  return "Varia por laboratorio/data";
}
