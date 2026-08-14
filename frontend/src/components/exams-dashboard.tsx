"use client";

import { clsx } from "clsx";
import { useEffect, useMemo, useState } from "react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceArea,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { apiFetch } from "@/lib/api";
import { parseImportedReports } from "@/lib/report-import";
import type { ExamItem, ExamReport } from "@/lib/types";

type GroupedExam = {
  examType: string;
  reports: ExamReport[];
};

type Strategy = "ai" | "heuristic";

const STRATEGY_LABEL: Record<Strategy, string> = {
  ai: "IA",
  heuristic: "Regras",
};

type UploadState = {
  name: string;
  strategy: Strategy;
  status: "uploading" | "done" | "error";
  message?: string;
};

type TrendMode = "absolute" | "normalized";

function formatDate(isoDate: string): string {
  return new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric" }).format(
    new Date(`${isoDate}T00:00:00`),
  );
}

function formatNumeric(value: number): string {
  return new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2 }).format(value);
}

function formatReference(item: ExamItem): string {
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

function statusLabel(status: ExamItem["status"]): string {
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

function statusClass(status: ExamItem["status"]): string {
  if (status === "normal" || status === "negative") {
    return "bg-emerald-100 text-emerald-800";
  }

  if (status === "low" || status === "high" || status === "positive" || status === "abnormal") {
    return "bg-rose-100 text-rose-800";
  }

  return "bg-slate-100 text-slate-700";
}

export function ExamsDashboard() {
  const [reports, setReports] = useState<ExamReport[]>([]);
  const [importError, setImportError] = useState("");
  const [importSuccess, setImportSuccess] = useState("");
  const [uploads, setUploads] = useState<UploadState[]>([]);
  const [isUploading, setIsUploading] = useState(false);
  const [strategy, setStrategy] = useState<Strategy>("ai");
  const [trendMode, setTrendMode] = useState<TrendMode>("absolute");

  useEffect(() => {
    void loadReports();
  }, []);

  function setImportFeedback(message: string, isError = false) {
    if (isError) {
      setImportError(message);
      setImportSuccess("");
      return;
    }

    setImportSuccess(message);
    setImportError("");
  }

  async function loadReports() {
    try {
      const json = await apiFetch<unknown>("/reports", { cache: "no-store" });
      const parsed = parseImportedReports(json);
      setReports(parsed);
      setImportFeedback(`${parsed.length} relatorios carregados.`);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Nao foi possivel carregar os exames do servidor.";
      setImportFeedback(message, true);
    }
  }

  async function uploadFile(file: File, uploadStrategy: Strategy): Promise<void> {
    const form = new FormData();
    form.append("file", file);
    form.append("strategy", uploadStrategy);
    await apiFetch("/uploads", { method: "POST", body: form });
  }

  async function handleFiles(fileList: FileList | null) {
    const files = fileList ? Array.from(fileList) : [];
    if (files.length === 0) return;

    const activeStrategy = strategy;
    setIsUploading(true);
    setUploads(
      files.map((file) => ({
        name: file.name,
        strategy: activeStrategy,
        status: "uploading" as const,
      })),
    );

    await Promise.all(
      files.map(async (file, index) => {
        try {
          await uploadFile(file, activeStrategy);
          setUploads((current) =>
            current.map((upload, i) => (i === index ? { ...upload, status: "done" } : upload)),
          );
        } catch (error) {
          const message = error instanceof Error ? error.message : "Falha ao extrair o PDF.";
          setUploads((current) =>
            current.map((upload, i) =>
              i === index ? { ...upload, status: "error", message } : upload,
            ),
          );
        }
      }),
    );

    setIsUploading(false);
    await loadReports();
  }

  const groupedExams = useMemo<GroupedExam[]>(() => {
    const map = new Map<string, ExamReport[]>();

    for (const report of reports) {
      const key = report.examType;
      const current = map.get(key) ?? [];
      current.push(report);
      map.set(key, current);
    }

    return [...map.entries()].map(([examType, reports]) => ({
      examType,
      reports: reports.sort((a, b) => a.collectedAt.localeCompare(b.collectedAt)),
    }));
  }, [reports]);

  const [selectedExamType, setSelectedExamType] = useState(groupedExams[0]?.examType ?? "hemograma");

  const selectedExamGroup = useMemo(
    () => groupedExams.find((group) => group.examType === selectedExamType) ?? groupedExams[0],
    [groupedExams, selectedExamType],
  );

  const availableItems = useMemo(() => {
    const firstReport = selectedExamGroup?.reports[0];
    return firstReport?.items ?? [];
  }, [selectedExamGroup]);

  const [selectedItemKey, setSelectedItemKey] = useState(availableItems[0]?.itemKey ?? "hgb");

  useEffect(() => {
    if (!groupedExams.length) {
      return;
    }

    if (!groupedExams.some((group) => group.examType === selectedExamType)) {
      setSelectedExamType(groupedExams[0].examType);
    }
  }, [groupedExams, selectedExamType]);

  useEffect(() => {
    if (!availableItems.length) {
      return;
    }

    if (!availableItems.some((item) => item.itemKey === selectedItemKey)) {
      setSelectedItemKey(availableItems[0].itemKey);
    }
  }, [availableItems, selectedItemKey]);

  const selectedItemName = useMemo(() => {
    return availableItems.find((item) => item.itemKey === selectedItemKey)?.itemName ?? "";
  }, [availableItems, selectedItemKey]);

  const timeline = useMemo(() => {
    if (!selectedExamGroup) {
      return [];
    }

    return selectedExamGroup.reports
      .map((report) => {
        const item = report.items.find((entry) => entry.itemKey === selectedItemKey);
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
  }, [selectedExamGroup, selectedItemKey]);

  const chartData = useMemo(() => {
    return timeline
      .map((entry) => ({
        ...entry,
        chartValue: trendMode === "absolute" ? entry.value : entry.normalizedValue,
      }))
      .filter((entry): entry is (typeof timeline)[number] & { chartValue: number } => typeof entry.chartValue === "number");
  }, [timeline, trendMode]);

  const trendSummary = useMemo(() => {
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
  }, [chartData, trendMode]);

  const absoluteRefBand = useMemo(() => {
    const ranges = timeline.filter(
      (entry): entry is (typeof timeline)[number] & { min: number; max: number } =>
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
  }, [timeline]);

  const refBand = useMemo(() => {
    if (trendMode === "normalized") {
      return { min: 0, max: 1 };
    }

    return absoluteRefBand;
  }, [absoluteRefBand, trendMode]);

  const hasReferenceDivergence = useMemo(() => {
    const signatures = new Set<string>();

    for (const entry of timeline) {
      if (typeof entry.min === "number" && typeof entry.max === "number") {
        signatures.add(`${entry.min}:${entry.max}`);
      }
    }

    return signatures.size > 1;
  }, [timeline]);

  // When an item's reference ranges differ across labs/dates, comparing absolute
  // values is misleading — default to the normalized "position in range" view.
  useEffect(() => {
    setTrendMode(hasReferenceDivergence ? "normalized" : "absolute");
  }, [hasReferenceDivergence, selectedItemKey]);

  const uploadSection = (
    <section className="rounded-2xl border border-white/40 bg-white/85 p-5 shadow-xl shadow-slate-300/20 backdrop-blur-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-slate-500">Entrada de dados</p>
            <h2 className="mt-1 text-lg font-semibold text-slate-900">Enviar PDF de exame</h2>
            <p className="text-sm text-slate-500">
              Selecione um ou mais PDFs de laboratorio. Os dados sao extraidos automaticamente e adicionados ao painel.
            </p>
            <div className="mt-3 inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white p-1 text-sm">
              <span className="px-2 text-xs font-medium text-slate-500">Metodo</span>
              {(["ai", "heuristic"] as const).map((option) => (
                <button
                  key={option}
                  type="button"
                  disabled={isUploading}
                  onClick={() => setStrategy(option)}
                  className={clsx(
                    "rounded-full px-3 py-1 font-medium transition",
                    strategy === option
                      ? "bg-teal-600 text-white"
                      : "text-slate-600 hover:text-teal-700",
                  )}
                >
                  {option === "ai" ? "IA" : "Sem IA (regras)"}
                </button>
              ))}
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <label
              className={clsx(
                "cursor-pointer rounded-full border px-4 py-2 text-sm font-medium transition",
                isUploading
                  ? "border-slate-200 bg-slate-100 text-slate-400"
                  : "border-teal-500 bg-teal-600 text-white hover:bg-teal-700",
              )}
            >
              {isUploading ? "Processando..." : "Enviar PDF(s)"}
              <input
                type="file"
                accept="application/pdf"
                multiple
                disabled={isUploading}
                className="hidden"
                onChange={(event) => {
                  void handleFiles(event.target.files);
                  event.target.value = "";
                }}
              />
            </label>
            <button
              type="button"
              onClick={loadReports}
              className="rounded-full border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:border-slate-400"
            >
              Recarregar
            </button>
          </div>
        </div>

        {uploads.length > 0 ? (
          <ul className="mt-3 space-y-1 text-sm">
            {uploads.map((upload) => (
              <li key={`${upload.name}-${upload.strategy}`} className="flex items-center gap-2">
                <span
                  className={clsx(
                    "inline-block h-2 w-2 rounded-full",
                    upload.status === "uploading" && "animate-pulse bg-amber-400",
                    upload.status === "done" && "bg-emerald-500",
                    upload.status === "error" && "bg-rose-500",
                  )}
                />
                <span className="rounded bg-slate-100 px-1.5 py-0.5 text-xs font-medium text-slate-600">
                  {STRATEGY_LABEL[upload.strategy]}
                </span>
                <span className="text-slate-700">{upload.name}</span>
                {upload.status === "uploading" ? <span className="text-slate-400">extraindo...</span> : null}
                {upload.status === "error" ? <span className="text-rose-600">{upload.message}</span> : null}
              </li>
            ))}
          </ul>
        ) : null}

        {importError ? <p className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{importError}</p> : null}
        {importSuccess ? <p className="mt-3 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-700">{importSuccess}</p> : null}
      </section>
  );

  if (!selectedExamGroup) {
    return (
      <div className="space-y-6">
        {uploadSection}
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-slate-600">
          Nenhum exame ainda. Envie um PDF de laboratorio para comecar.
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {uploadSection}

      <div className="rounded-2xl border border-white/40 bg-white/85 p-5 shadow-xl shadow-slate-300/20 backdrop-blur-sm">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-slate-500">Exames escaneados</p>
        <div className="mt-3 flex flex-wrap gap-2">
          {groupedExams.map((group) => (
            <button
              key={group.examType}
              type="button"
              onClick={() => {
                setSelectedExamType(group.examType);
                const fallbackItem = group.reports[0]?.items[0]?.itemKey;
                if (fallbackItem) {
                  setSelectedItemKey(fallbackItem);
                }
              }}
              className={clsx(
                "rounded-full border px-4 py-2 text-sm font-medium transition",
                selectedExamType === group.examType
                  ? "border-teal-500 bg-teal-600 text-white"
                  : "border-slate-200 bg-white text-slate-700 hover:border-teal-200 hover:text-teal-700",
              )}
            >
              {group.examType} ({group.reports.length})
            </button>
          ))}
        </div>
      </div>

      <div className="grid gap-6 xl:grid-cols-[2.2fr_1fr]">
        <section className="rounded-2xl border border-white/40 bg-white/85 p-5 shadow-xl shadow-slate-300/20 backdrop-blur-sm">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold text-slate-900">Historico de {selectedExamGroup.examType}</h2>
              <p className="text-sm text-slate-500">Escolha um item do painel para acompanhar tendencia.</p>
              {hasReferenceDivergence ? (
                <p className="mt-1 text-xs font-medium text-amber-700">
                  Referencias variam entre laboratorios/datas. Use "Posicao na referencia" para comparar melhor.
                </p>
              ) : null}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <label className="flex items-center gap-2 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-sm">
                <span className="text-slate-500">Item</span>
                <select
                  value={selectedItemKey}
                  onChange={(event) => setSelectedItemKey(event.target.value)}
                  className="bg-transparent font-semibold text-slate-800 outline-none"
                >
                  {availableItems.map((item) => (
                    <option key={item.itemKey} value={item.itemKey}>
                      {item.itemName}
                    </option>
                  ))}
                </select>
              </label>
              <div className="inline-flex rounded-full border border-slate-200 bg-white p-1 text-xs">
                <button
                  type="button"
                  onClick={() => setTrendMode("absolute")}
                  className={clsx(
                    "rounded-full px-3 py-1 font-semibold transition",
                    trendMode === "absolute" ? "bg-slate-900 text-white" : "text-slate-600 hover:text-slate-900",
                  )}
                >
                  Valor absoluto
                </button>
                <button
                  type="button"
                  onClick={() => setTrendMode("normalized")}
                  className={clsx(
                    "rounded-full px-3 py-1 font-semibold transition",
                    trendMode === "normalized" ? "bg-slate-900 text-white" : "text-slate-600 hover:text-slate-900",
                  )}
                >
                  Posicao na referencia
                </button>
              </div>
            </div>
          </div>

          <div className="mt-5 h-72 rounded-xl border border-slate-200 bg-slate-50 p-3">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chartData} margin={{ top: 10, right: 20, left: 4, bottom: 6 }}>
                <CartesianGrid stroke="#d6dee4" strokeDasharray="4 4" />
                {refBand ? (
                  <ReferenceArea y1={refBand.min} y2={refBand.max} fill="#9ee7dc" fillOpacity={0.35} />
                ) : null}
                <XAxis dataKey="dateLabel" tick={{ fill: "#64748b", fontSize: 12 }} axisLine={false} tickLine={false} />
                <YAxis
                  domain={trendMode === "normalized" ? [-0.2, 1.2] : ["auto", "auto"]}
                  tickFormatter={(value) =>
                    trendMode === "normalized" ? `${formatNumeric(Number(value) * 100)}%` : formatNumeric(Number(value))
                  }
                  tick={{ fill: "#64748b", fontSize: 12 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  formatter={(value) => {
                    if (typeof value !== "number") {
                      return value ?? "";
                    }

                    if (trendMode === "normalized") {
                      return `${formatNumeric(value * 100)}% da faixa`;
                    }

                    return formatNumeric(value);
                  }}
                  labelFormatter={(label) => `Data: ${String(label ?? "")}`}
                  contentStyle={{ borderRadius: 12, borderColor: "#d2dae2" }}
                />
                <Line
                  type="monotone"
                  dataKey="chartValue"
                  name={selectedItemName}
                  stroke="#0f766e"
                  strokeWidth={3}
                  dot={{ r: 4, fill: "#0f766e" }}
                  activeDot={{ r: 6 }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>

          <div className="mt-4 flex flex-wrap gap-3 text-sm">
            {trendSummary ? (
              <span className="rounded-full bg-slate-100 px-3 py-1 text-slate-700">
                Ultimo vs anterior: {trendSummary.direction} {formatNumeric(Math.abs(trendSummary.delta))} {trendSummary.unit}
              </span>
            ) : null}
            {refBand ? (
              <span className="rounded-full bg-teal-50 px-3 py-1 text-teal-700">
                {trendMode === "normalized"
                  ? "Faixa normalizada: 0% - 100%"
                  : `Referencia: ${formatNumeric(refBand.min)} - ${formatNumeric(refBand.max)}`}
              </span>
            ) : null}
            {trendMode === "absolute" && hasReferenceDivergence ? (
              <span className="rounded-full bg-amber-50 px-3 py-1 text-amber-700">Faixas diferentes por laboratorio/data</span>
            ) : null}
          </div>
        </section>

        <section className="rounded-2xl border border-white/40 bg-white/85 p-5 shadow-xl shadow-slate-300/20 backdrop-blur-sm">
          <h3 className="text-lg font-semibold text-slate-900">Coletas</h3>
          <p className="text-sm text-slate-500">Todas as datas escaneadas para {selectedExamGroup.examType}.</p>
          <ul className="mt-4 space-y-2">
            {selectedExamGroup.reports.map((report) => (
              <li key={report.id} className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm">
                <p className="font-semibold text-slate-800">{formatDate(report.collectedAt)}</p>
                <p className="text-slate-500">{report.labName}</p>
              </li>
            ))}
          </ul>
        </section>
      </div>

      <section className="overflow-hidden rounded-2xl border border-white/40 bg-white/90 shadow-xl shadow-slate-300/20 backdrop-blur-sm">
        <header className="border-b border-slate-200 px-5 py-4">
          <h3 className="text-lg font-semibold text-slate-900">Tabela comparativa ({selectedExamGroup.examType})</h3>
          <p className="text-sm text-slate-500">Linhas por item com referencia e colunas por data de coleta.</p>
        </header>
        <div className="overflow-x-auto">
          <table className="min-w-full border-collapse text-sm">
            <thead className="bg-slate-50">
              <tr>
                <th className="sticky left-0 border-b border-r border-slate-200 bg-slate-50 px-4 py-3 text-left font-semibold text-slate-700">
                  Item
                </th>
                {selectedExamGroup.reports.map((report) => (
                  <th key={report.id} className="border-b border-slate-200 px-4 py-3 text-left font-semibold text-slate-700">
                    {formatDate(report.collectedAt)}
                  </th>
                ))}
                <th className="border-b border-l border-slate-200 px-4 py-3 text-left font-semibold text-slate-700">
                  Referencia
                </th>
              </tr>
            </thead>
            <tbody>
              {availableItems.map((item) => (
                <tr key={item.itemKey} className="odd:bg-white even:bg-slate-50/50">
                  <td className="sticky left-0 border-r border-slate-200 bg-inherit px-4 py-3 align-top">
                    <p className="font-semibold text-slate-900">{item.itemName}</p>
                    <p className="text-xs text-slate-500">{item.unit ?? "sem unidade"}</p>
                  </td>
                  {selectedExamGroup.reports.map((report) => {
                    const reportItem = report.items.find((entry) => entry.itemKey === item.itemKey);
                    if (!reportItem) {
                      return (
                        <td key={`${report.id}-${item.itemKey}`} className="px-4 py-3 text-slate-400">
                          -
                        </td>
                      );
                    }

                    const value =
                      reportItem.valueType === "numeric"
                        ? formatNumeric(reportItem.valueNumeric)
                        : reportItem.valueText;

                    return (
                      <td key={`${report.id}-${item.itemKey}`} className="px-4 py-3">
                        <p className="font-medium text-slate-900">{value}</p>
                        <span className={clsx("inline-flex rounded-full px-2 py-0.5 text-xs font-semibold", statusClass(reportItem.status))}>
                          {statusLabel(reportItem.status)}
                        </span>
                      </td>
                    );
                  })}
                  <td className="border-l border-slate-200 px-4 py-3 text-slate-700">
                    {(() => {
                      const references = selectedExamGroup.reports
                        .map((report) => report.items.find((entry) => entry.itemKey === item.itemKey))
                        .filter((entry): entry is ExamItem => Boolean(entry))
                        .map((entry) => formatReference(entry));

                      const uniqueReferences = [...new Set(references)];
                      if (uniqueReferences.length <= 1) {
                        return uniqueReferences[0] ?? "N/A";
                      }

                      return "Varia por laboratorio/data";
                    })()}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
