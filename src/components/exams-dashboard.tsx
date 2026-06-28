"use client";

import { clsx } from "clsx";
import { useEffect, useMemo, useRef, useState } from "react";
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
import { parseImportedReports } from "@/lib/report-import";
import type { ExamItem, ExamReport } from "@/lib/types";

type GroupedExam = {
  examType: string;
  reports: ExamReport[];
};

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
  const [importText, setImportText] = useState("");
  const [importError, setImportError] = useState("");
  const [importSuccess, setImportSuccess] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const stored = window.localStorage.getItem("blood-exams-reports");
    if (stored) {
      try {
        const parsed = parseImportedReports(JSON.parse(stored));
        setReports(parsed);
        setImportSuccess("Dados restaurados do navegador.");
        return;
      } catch {
        window.localStorage.removeItem("blood-exams-reports");
      }
    }

    void importFromDefaultFile();
  }, []);

  function persistReports(nextReports: ExamReport[]) {
    setReports(nextReports);
    window.localStorage.setItem("blood-exams-reports", JSON.stringify(nextReports));
  }

  function setImportFeedback(message: string, isError = false) {
    if (isError) {
      setImportError(message);
      setImportSuccess("");
      return;
    }

    setImportSuccess(message);
    setImportError("");
  }

  function importFromText(rawJson: string) {
    try {
      const parsed = parseImportedReports(JSON.parse(rawJson));
      persistReports(parsed);
      setImportFeedback(`Importacao concluida: ${parsed.length} relatorios carregados.`);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Falha ao importar JSON.";
      setImportFeedback(message, true);
    }
  }

  async function importFromDefaultFile() {
    try {
      const response = await fetch("/exams.json", { cache: "no-store" });
      if (!response.ok) {
        throw new Error("Arquivo /exams.json nao encontrado. Coloque seu arquivo na pasta public.");
      }

      const json = await response.text();
      setImportText(json);
      importFromText(json);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Falha ao carregar /exams.json.";
      setImportFeedback(message, true);
    }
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

        return {
          date: report.collectedAt,
          dateLabel: formatDate(report.collectedAt),
          value: item.valueNumeric,
          status: item.status,
          unit: item.unit ?? "",
          min,
          max,
        };
      })
      .filter((entry): entry is NonNullable<typeof entry> => Boolean(entry));
  }, [selectedExamGroup, selectedItemKey]);

  const trendSummary = useMemo(() => {
    if (timeline.length < 2) {
      return null;
    }

    const current = timeline[timeline.length - 1];
    const previous = timeline[timeline.length - 2];
    const delta = current.value - previous.value;

    return {
      delta,
      direction: delta > 0 ? "subiu" : delta < 0 ? "caiu" : "estavel",
      unit: current.unit,
    };
  }, [timeline]);

  const refBand = useMemo(() => {
    const first = timeline[0];
    if (!first) {
      return null;
    }

    if (typeof first.min !== "number" || typeof first.max !== "number") {
      return null;
    }

    return { min: first.min, max: first.max };
  }, [timeline]);

  if (!selectedExamGroup) {
    return <div className="rounded-2xl border border-slate-200 bg-white p-8">Sem exames para mostrar.</div>;
  }

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-white/40 bg-white/85 p-5 shadow-xl shadow-slate-300/20 backdrop-blur-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-slate-500">Entrada de dados</p>
            <h2 className="mt-1 text-lg font-semibold text-slate-900">Importe seu JSON de exames</h2>
            <p className="text-sm text-slate-500">Aceita array de relatorios ou objeto com campo reports.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="rounded-full border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:border-teal-300 hover:text-teal-700"
            >
              Abrir arquivo JSON
            </button>
            <button
              type="button"
              onClick={importFromDefaultFile}
              className="rounded-full border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:border-teal-300 hover:text-teal-700"
            >
              Carregar /exams.json
            </button>
            <button
              type="button"
              onClick={importFromDefaultFile}
              className="rounded-full border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:border-slate-400"
            >
              Recarregar /exams.json
            </button>
          </div>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept="application/json"
          className="hidden"
          onChange={async (event) => {
            const file = event.target.files?.[0];
            if (!file) {
              return;
            }

            const content = await file.text();
            setImportText(content);
            importFromText(content);
            event.currentTarget.value = "";
          }}
        />

        <textarea
          value={importText}
          onChange={(event) => setImportText(event.target.value)}
          placeholder="Cole aqui seu JSON..."
          className="mt-4 h-44 w-full rounded-xl border border-slate-200 bg-slate-50 p-3 font-mono text-xs text-slate-700 outline-none ring-teal-400 transition focus:ring-2"
        />
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs text-slate-500">
            Exemplo pronto: <a href="/example-exams.json" className="font-semibold text-teal-700 underline">/example-exams.json</a>
          </div>
          <button
            type="button"
            onClick={() => importFromText(importText)}
            className="rounded-full bg-teal-600 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-700"
          >
            Validar e importar
          </button>
        </div>

        {importError ? <p className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{importError}</p> : null}
        {importSuccess ? <p className="mt-3 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-700">{importSuccess}</p> : null}
      </section>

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
            </div>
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
          </div>

          <div className="mt-5 h-72 rounded-xl border border-slate-200 bg-slate-50 p-3">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={timeline} margin={{ top: 10, right: 20, left: 4, bottom: 6 }}>
                <CartesianGrid stroke="#d6dee4" strokeDasharray="4 4" />
                {refBand ? (
                  <ReferenceArea y1={refBand.min} y2={refBand.max} fill="#9ee7dc" fillOpacity={0.35} />
                ) : null}
                <XAxis dataKey="dateLabel" tick={{ fill: "#64748b", fontSize: 12 }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fill: "#64748b", fontSize: 12 }} axisLine={false} tickLine={false} />
                <Tooltip
                  formatter={(value) =>
                    typeof value === "number" ? formatNumeric(value) : value ?? ""
                  }
                  labelFormatter={(label) => `Data: ${String(label ?? "")}`}
                  contentStyle={{ borderRadius: 12, borderColor: "#d2dae2" }}
                />
                <Line
                  type="monotone"
                  dataKey="value"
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
                Referencia: {formatNumeric(refBand.min)} - {formatNumeric(refBand.max)}
              </span>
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
                  <td className="border-l border-slate-200 px-4 py-3 text-slate-700">{formatReference(item)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
