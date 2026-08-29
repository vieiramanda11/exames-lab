"use client";

import {
  buildAbsoluteRefBand,
  buildTimeline,
  buildTrendSummary,
  detectReferenceDivergence,
  formatDate,
  formatNumeric,
  groupSharedReportsByOwner,
  groupReportsByExamType,
  parseSharedApiReports,
  statusClass,
  statusLabel,
  summarizeReferenceForItem,
  summarizeSharedOwners,
  type DashboardReport,
  type GroupedExam,
  type SharedOwnerGroup,
  type TimelineEntry,
} from "@/lib/exams-dashboard.helpers";
import { clsx } from "clsx";
import { useEffect, useMemo, useRef, useState } from "react";

import { apiFetch } from "@/lib/api";
import { parseImportedReports } from "@/lib/report-import";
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
type ReportScope = "mine" | "shared" | "json";

export function ExamsDashboard({ staticJsonUrl }: { staticJsonUrl?: string } = {}) {
  const isStaticJsonMode = Boolean(staticJsonUrl);
  const [reports, setReports] = useState<DashboardReport[]>([]);
  const [importError, setImportError] = useState("");
  const [importSuccess, setImportSuccess] = useState("");
  const [uploads, setUploads] = useState<UploadState[]>([]);
  const [isUploading, setIsUploading] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isDeletingAllReports, setIsDeletingAllReports] = useState(false);
  const [strategy, setStrategy] = useState<Strategy>("heuristic");
  const [trendMode, setTrendMode] = useState<TrendMode>("absolute");
  const [scope, setScope] = useState<ReportScope>(isStaticJsonMode ? "json" : "mine");
  const [selectedOwnerId, setSelectedOwnerId] = useState<string>("");
  const [isDragActive, setIsDragActive] = useState(false);
  const [jsonReports, setJsonReports] = useState<DashboardReport[]>([]);
  const [isStaticJsonLoading, setIsStaticJsonLoading] = useState(isStaticJsonMode);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (staticJsonUrl) {
      void importJsonFromUrl(staticJsonUrl, "Dados dos exames").finally(() => setIsStaticJsonLoading(false));
      return;
    }

    if (scope === "json") {
      return;
    }

    void loadReports(scope);
  }, [scope, staticJsonUrl]);

  function setImportFeedback(message: string, isError = false) {
    if (isError) {
      setImportError(message);
      setImportSuccess("");
      return;
    }

    setImportSuccess(message);
    setImportError("");
  }

  async function loadReports(targetScope: Exclude<ReportScope, "json">) {
    setIsRefreshing(true);
    try {
      const endpoint = targetScope === "mine" ? "/reports" : "/reports/shared";
      const json = await apiFetch<unknown>(endpoint, { cache: "no-store" });
      const parsed = targetScope === "mine" ? parseImportedReports(json) : parseSharedApiReports(json);
      setReports(parsed);
      const prefix = targetScope === "mine" ? "Meus" : "Compartilhados";
      setImportFeedback(`${prefix}: ${parsed.length} relatorios carregados.`);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Nao foi possivel carregar os exames do servidor.";
      setImportFeedback(message, true);
    } finally {
      setIsRefreshing(false);
    }
  }

  function refreshRemoteReports() {
    if (scope !== "json") {
      void loadReports(scope);
    }
  }

  function applyJsonReports(parsed: DashboardReport[], sourceLabel: string) {
    setJsonReports(parsed);
    setScope("json");
    setImportFeedback(`${sourceLabel}: ${parsed.length} relatorios carregados.`);
  }

  async function importJsonFile(file: File) {
    try {
      const input = JSON.parse(await file.text()) as unknown;
      applyJsonReports(parseImportedReports(input), file.name);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Nao foi possivel ler o arquivo JSON.";
      setImportFeedback(message, true);
    }
  }

  async function importJsonFromUrl(url: string, sourceLabel: string) {
    try {
      const response = await fetch(url, { cache: "no-store" });
      if (!response.ok) {
        throw new Error(`Arquivo ${url} nao encontrado.`);
      }

      applyJsonReports(parseImportedReports((await response.json()) as unknown), sourceLabel);
    } catch (error) {
      const message = error instanceof Error ? error.message : `Nao foi possivel carregar ${url}.`;
      setImportFeedback(message, true);
    }
  }

  async function uploadFile(file: File, uploadStrategy: Strategy): Promise<void> {
    const form = new FormData();
    form.append("file", file);
    form.append("strategy", uploadStrategy);
    await apiFetch("/uploads", { method: "POST", body: form });
  }

  async function handleFiles(files: File[]) {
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
    await loadReports("mine");
  }

  async function handleInputFiles(fileList: FileList | null) {
    const files = fileList ? Array.from(fileList) : [];
    await handleFiles(files);
  }

  async function handleDeleteReport() {
    if (scope !== "mine") {
      return;
    }

    const reportIds = reports.map((report) => report.id);
    if (!reportIds.length) {
      return;
    }

    const shouldDelete = window.confirm(
      `Tem certeza que deseja deletar TODOS os exames da sua conta? (${reportIds.length})`,
    );
    if (!shouldDelete) {
      return;
    }

    setIsDeletingAllReports(true);

    try {
      const results = await Promise.allSettled(
        reportIds.map((reportId) =>
          apiFetch(`/reports/${encodeURIComponent(reportId)}`, { method: "DELETE" }),
        ),
      );

      const deletedCount = results.filter((result) => result.status === "fulfilled").length;
      const failedCount = results.length - deletedCount;

      if (failedCount > 0) {
        setImportFeedback(
          `Foram deletados ${deletedCount} exame(s), mas ${failedCount} falharam. Tente novamente.`,
          true,
        );
      } else {
        setImportFeedback(`Todos os ${deletedCount} exame(s) foram deletados com sucesso.`);
      }

      await loadReports("mine");
    } catch (error) {
      const message = error instanceof Error ? error.message : "Nao foi possivel deletar o exame.";
      setImportFeedback(message, true);
    } finally {
      setIsDeletingAllReports(false);
    }
  }

  function isPdfFile(file: File) {
    return file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");
  }

  async function handleDroppedFiles(fileList: FileList | null) {
    const files = fileList ? Array.from(fileList) : [];
    const pdfFiles = files.filter(isPdfFile);

    if (!pdfFiles.length) {
      setImportFeedback("Arraste apenas arquivos PDF.", true);
      return;
    }

    if (pdfFiles.length < files.length) {
      setImportFeedback("Alguns arquivos foram ignorados porque nao eram PDF.", true);
    }

    await handleFiles(pdfFiles);
  }

  function onDragOver(event: React.DragEvent<HTMLElement>) {
    event.preventDefault();
    if (!isUploading) {
      setIsDragActive(true);
    }
  }

  function onDragLeave(event: React.DragEvent<HTMLElement>) {
    event.preventDefault();
    setIsDragActive(false);
  }

  function onDrop(event: React.DragEvent<HTMLElement>) {
    event.preventDefault();
    setIsDragActive(false);
    if (isUploading) return;
    void handleDroppedFiles(event.dataTransfer.files);
  }

  const sharedOwnerGroups = useMemo<SharedOwnerGroup[]>(() => {
    if (scope !== "shared") {
      return [];
    }

    return groupSharedReportsByOwner(reports);
  }, [reports, scope]);

  const activeSharedGroup = useMemo(() => {
    if (scope !== "shared") {
      return undefined;
    }

    return sharedOwnerGroups.find((group) => group.ownerId === selectedOwnerId);
  }, [scope, selectedOwnerId, sharedOwnerGroups]);

  const activeReports = useMemo(() => {
    if (scope === "json") {
      return jsonReports;
    }

    if (scope === "shared") {
      return activeSharedGroup?.reports ?? [];
    }

    return reports;
  }, [activeSharedGroup, jsonReports, reports, scope]);

  const groupedExams = useMemo<GroupedExam[]>(() => groupReportsByExamType(activeReports), [activeReports]);

  const [selectedExamType, setSelectedExamType] = useState(groupedExams[0]?.examType ?? "");

  const selectedExamGroup = useMemo(
    () => groupedExams.find((group) => group.examType === selectedExamType) ?? groupedExams[0],
    [groupedExams, selectedExamType],
  );

  const ownerSummary = useMemo(() => {
    if (scope !== "shared") return "";

    return summarizeSharedOwners(reports);
  }, [reports, scope]);

  const selectedOwnerLabel = useMemo(() => {
    if (!activeSharedGroup) {
      return "";
    }

    return activeSharedGroup.ownerName ?? activeSharedGroup.ownerEmail ?? "Pessoa sem identificacao";
  }, [activeSharedGroup]);

  const selectedOwnerMeta = useMemo(() => {
    if (!activeSharedGroup) {
      return "";
    }

    if (activeSharedGroup.ownerName && activeSharedGroup.ownerEmail) {
      return activeSharedGroup.ownerEmail;
    }

    return "";
  }, [activeSharedGroup]);

  const hasSharedReports = scope === "shared" && reports.length > 0;
  const shouldChooseSharedOwner = scope === "shared" && hasSharedReports && !activeSharedGroup;

  const availableItems = useMemo(() => {
    const firstReport = selectedExamGroup?.reports[0];
    return firstReport?.items ?? [];
  }, [selectedExamGroup]);

  const [selectedItemKey, setSelectedItemKey] = useState(availableItems[0]?.itemKey ?? "");

  useEffect(() => {
    if (scope !== "shared") {
      setSelectedOwnerId("");
      return;
    }

    if (!sharedOwnerGroups.some((group) => group.ownerId === selectedOwnerId)) {
      setSelectedOwnerId("");
    }
  }, [scope, selectedOwnerId, sharedOwnerGroups]);

  useEffect(() => {
    if (scope !== "shared") {
      return;
    }

    setSelectedExamType("");
    setSelectedItemKey("");
  }, [selectedOwnerId, scope]);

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

  const timeline = useMemo<TimelineEntry[]>(
    () => buildTimeline(selectedExamGroup, selectedItemKey),
    [selectedExamGroup, selectedItemKey],
  );

  const chartData = useMemo(() => {
    return timeline
      .map((entry) => ({
        ...entry,
        chartValue: trendMode === "absolute" ? entry.value : entry.normalizedValue,
      }))
      .filter((entry): entry is (typeof timeline)[number] & { chartValue: number } => typeof entry.chartValue === "number");
  }, [timeline, trendMode]);

  const trendSummary = useMemo(() => buildTrendSummary(chartData, trendMode), [chartData, trendMode]);

  const absoluteRefBand = useMemo(() => buildAbsoluteRefBand(timeline), [timeline]);

  const refBand = useMemo(() => {
    if (trendMode === "normalized") {
      return { min: 0, max: 1 };
    }

    return absoluteRefBand;
  }, [absoluteRefBand, trendMode]);

  const hasReferenceDivergence = useMemo(() => detectReferenceDivergence(timeline), [timeline]);

  // When an item's reference ranges differ across labs/dates, comparing absolute
  // values is misleading — default to the normalized "position in range" view.
  useEffect(() => {
    setTrendMode(hasReferenceDivergence ? "normalized" : "absolute");
  }, [hasReferenceDivergence, selectedItemKey]);

  const uploadSection = (
    <section
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
      className={clsx(
        "rounded-2xl border bg-white/85 p-5 shadow-xl shadow-slate-300/20 backdrop-blur-sm transition",
        isDragActive
          ? "border-teal-500 ring-2 ring-teal-200"
          : "border-white/40",
      )}
    >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-slate-500">Entrada de dados</p>
            <h2 className="mt-1 text-lg font-semibold text-slate-900">Enviar PDF de exame</h2>
            <p className="text-sm text-slate-500">
              Selecione um ou mais PDFs de laboratorio. Os dados sao extraidos automaticamente e adicionados ao painel.
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Dica: voce pode arrastar e soltar os PDFs nesta area.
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
                ref={fileInputRef}
                type="file"
                accept="application/pdf"
                multiple
                disabled={isUploading}
                className="hidden"
                onChange={(event) => {
                  void handleInputFiles(event.target.files);
                  event.target.value = "";
                }}
              />
            </label>
            <button
              type="button"
              onClick={() => void loadReports("mine")}
              className="rounded-full border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:border-slate-400"
            >
              Recarregar
            </button>
          </div>
        </div>

        <button
          type="button"
          disabled={isUploading}
          onClick={() => fileInputRef.current?.click()}
          className={clsx(
            "mt-4 flex w-full items-center justify-center rounded-2xl border-2 border-dashed px-4 py-8 text-center transition",
            isDragActive
              ? "border-teal-500 bg-teal-50"
              : "border-slate-300 bg-white/70 hover:border-teal-300 hover:bg-teal-50/40",
            isUploading && "cursor-not-allowed opacity-60",
          )}
        >
          <span className="text-sm font-medium text-slate-700">
            {isDragActive
              ? "Solte os PDFs aqui"
              : "Arraste e solte PDFs aqui, ou clique para selecionar"}
          </span>
        </button>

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

  const jsonImportSection = scope === "json" && !isStaticJsonMode ? (
    <section className="rounded-2xl border border-white/40 bg-white/85 p-5 shadow-xl shadow-slate-300/20 backdrop-blur-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-slate-500">Entrada de dados</p>
          <h2 className="mt-1 text-lg font-semibold text-slate-900">Montar graficos a partir de JSON</h2>
          <p className="text-sm text-slate-500">
            O arquivo e validado e usado somente neste navegador. Ele nao e enviado nem salvo na sua conta.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <label className="cursor-pointer rounded-full border border-teal-500 bg-teal-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-teal-700">
            Selecionar JSON
            <input
              type="file"
              accept="application/json,.json"
              className="hidden"
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) void importJsonFile(file);
                event.target.value = "";
              }}
            />
          </label>
          <button
            type="button"
            onClick={() => void importJsonFromUrl("/exams.json", "exams.json existente")}
            className="rounded-full border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:border-slate-400"
          >
            Carregar exams.json existente
          </button>
        </div>
      </div>
      <div className="mt-4 rounded-xl border border-dashed border-slate-300 bg-slate-50/70 px-4 py-4 text-sm text-slate-600">
        Precisa de um modelo?{" "}
        <a href="/example-exams.json" download className="font-semibold text-teal-700 underline">
          Baixar example-exams.json
        </a>
        . O formato aceita um array de relatorios ou um objeto com o campo <code className="font-semibold">reports</code>.
      </div>
      {jsonReports.length ? (
        <p className="mt-3 text-xs font-medium text-slate-500">
          Visualizando {jsonReports.length} relatorio(s) importado(s) neste navegador.
        </p>
      ) : null}
      {importError ? <p className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{importError}</p> : null}
      {importSuccess ? <p className="mt-3 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-700">{importSuccess}</p> : null}
    </section>
  ) : null;

  const sharedOwnerSection = scope === "shared" ? (
    <section className="rounded-2xl border border-white/40 bg-white/85 p-5 shadow-xl shadow-slate-300/20 backdrop-blur-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-slate-500">Quem compartilhou</p>
          <h2 className="mt-1 text-lg font-semibold text-slate-900">Escolha uma pessoa para analisar</h2>
          <p className="text-sm text-slate-500">
            Para evitar confusao, cada visualizacao mostra exames de apenas uma pessoa por vez.
          </p>
        </div>
        {activeSharedGroup ? (
          <span className="rounded-full bg-teal-50 px-3 py-1 text-sm font-medium text-teal-800">
            Visualizando: {selectedOwnerLabel}
          </span>
        ) : (
          <span className="rounded-full bg-amber-50 px-3 py-1 text-sm font-medium text-amber-800">
            Selecao pendente
          </span>
        )}
      </div>

      {sharedOwnerGroups.length ? (
        <div className="mt-4 grid gap-2 md:grid-cols-2 xl:grid-cols-3">
          {sharedOwnerGroups.map((ownerGroup) => {
            const ownerLabel = ownerGroup.ownerName ?? ownerGroup.ownerEmail ?? "Pessoa sem identificacao";
            const ownerSecondary = ownerGroup.ownerName ? ownerGroup.ownerEmail : "";
            const examTypeCount = new Set(ownerGroup.reports.map((report) => report.examType)).size;
            const isSelected = selectedOwnerId === ownerGroup.ownerId;

            return (
              <button
                key={ownerGroup.ownerId}
                type="button"
                aria-pressed={isSelected}
                onClick={() => setSelectedOwnerId(ownerGroup.ownerId)}
                className={clsx(
                  "rounded-xl border px-4 py-3 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-400",
                  isSelected
                    ? "border-teal-500 bg-teal-50"
                    : "border-slate-200 bg-white hover:border-teal-300 hover:bg-teal-50/40",
                )}
              >
                <p className="font-semibold text-slate-900">{ownerLabel}</p>
                {ownerSecondary ? <p className="text-xs text-slate-500">{ownerSecondary}</p> : null}
                <p className="mt-2 text-xs font-medium text-slate-600">
                  {ownerGroup.reports.length} relatorio(s) • {examTypeCount} tipo(s)
                </p>
              </button>
            );
          })}
        </div>
      ) : (
        <p className="mt-4 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-600">
          Nenhum compartilhamento ativo encontrado para sua conta.
        </p>
      )}
    </section>
  ) : null;

  if (!selectedExamGroup) {
    if (isStaticJsonMode) {
      return (
        <div className="rounded-2xl border border-slate-200 bg-white/85 p-8 text-slate-600 shadow-xl shadow-slate-300/20">
          {isStaticJsonLoading
            ? "Carregando exames..."
            : importError || "Nenhum exame encontrado no arquivo JSON."}
        </div>
      );
    }

    return (
      <div className="space-y-6">
        <section className="rounded-2xl border border-white/40 bg-white/85 p-5 shadow-xl shadow-slate-300/20 backdrop-blur-sm">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setScope("mine")}
                className={clsx(
                  "rounded-full border px-4 py-2 text-sm font-medium transition",
                  scope === "mine"
                    ? "border-teal-500 bg-teal-600 text-white"
                    : "border-slate-200 bg-white text-slate-700 hover:border-teal-200 hover:text-teal-700",
                )}
              >
                Meus exames
              </button>
              <button
                type="button"
                onClick={() => setScope("shared")}
                className={clsx(
                  "rounded-full border px-4 py-2 text-sm font-medium transition",
                  scope === "shared"
                    ? "border-teal-500 bg-teal-600 text-white"
                    : "border-slate-200 bg-white text-slate-700 hover:border-teal-200 hover:text-teal-700",
                )}
              >
                Compartilhados comigo
              </button>
              <button
                type="button"
                onClick={() => setScope("json")}
                className={clsx(
                  "rounded-full border px-4 py-2 text-sm font-medium transition",
                  scope === "json"
                    ? "border-teal-500 bg-teal-600 text-white"
                    : "border-slate-200 bg-white text-slate-700 hover:border-teal-200 hover:text-teal-700",
                )}
              >
                Importar JSON
              </button>
            </div>
            {scope !== "json" ? (
              <button
                type="button"
                onClick={refreshRemoteReports}
                disabled={isUploading || isRefreshing}
                className={clsx(
                  "inline-flex items-center rounded-full px-4 py-2 text-sm font-semibold shadow-sm transition",
                  isUploading || isRefreshing
                    ? "cursor-not-allowed bg-slate-300 text-slate-100"
                    : "bg-slate-900 text-white hover:bg-slate-800",
                )}
              >
                {isRefreshing ? "Atualizando..." : "Atualizar dados"}
              </button>
            ) : null}
          </div>
          {scope === "shared" && ownerSummary ? (
            <p className="mt-2 text-xs text-slate-500">Origem dos dados: {ownerSummary}</p>
          ) : null}
        </section>
        {sharedOwnerSection}
        {scope === "mine" ? uploadSection : null}
        {jsonImportSection}
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-slate-600">
          {scope === "mine"
            ? "Nenhum exame ainda. Envie um PDF de laboratorio para comecar."
            : scope === "json"
              ? "Nenhum JSON carregado. Selecione um arquivo ou use o exams.json existente para montar os graficos."
              : shouldChooseSharedOwner
              ? "Selecione uma pessoa para visualizar os exames compartilhados."
              : "Nenhum exame compartilhado encontrado para sua conta."}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {!isStaticJsonMode ? (
        <section className="rounded-2xl border border-white/40 bg-white/85 p-5 shadow-xl shadow-slate-300/20 backdrop-blur-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setScope("mine")}
              className={clsx(
                "rounded-full border px-4 py-2 text-sm font-medium transition",
                scope === "mine"
                  ? "border-teal-500 bg-teal-600 text-white"
                  : "border-slate-200 bg-white text-slate-700 hover:border-teal-200 hover:text-teal-700",
              )}
            >
              Meus exames
            </button>
            <button
              type="button"
              onClick={() => setScope("shared")}
              className={clsx(
                "rounded-full border px-4 py-2 text-sm font-medium transition",
                scope === "shared"
                  ? "border-teal-500 bg-teal-600 text-white"
                  : "border-slate-200 bg-white text-slate-700 hover:border-teal-200 hover:text-teal-700",
              )}
            >
              Compartilhados comigo
            </button>
            <button
              type="button"
              onClick={() => setScope("json")}
              className={clsx(
                "rounded-full border px-4 py-2 text-sm font-medium transition",
                scope === "json"
                  ? "border-teal-500 bg-teal-600 text-white"
                  : "border-slate-200 bg-white text-slate-700 hover:border-teal-200 hover:text-teal-700",
              )}
            >
              Importar JSON
            </button>
          </div>
          {scope !== "json" ? (
            <button
              type="button"
              onClick={refreshRemoteReports}
              disabled={isUploading || isRefreshing}
              className={clsx(
                "inline-flex items-center rounded-full px-4 py-2 text-sm font-semibold shadow-sm transition",
                isUploading || isRefreshing
                  ? "cursor-not-allowed bg-slate-300 text-slate-100"
                  : "bg-slate-900 text-white hover:bg-slate-800",
              )}
            >
              {isRefreshing ? "Atualizando..." : "Atualizar dados"}
            </button>
          ) : null}
        </div>
        {scope === "shared" ? (
          <p className="mt-2 text-xs text-slate-500">
            Modo leitura. {ownerSummary ? `Origem dos dados: ${ownerSummary}` : ""}
            {selectedOwnerLabel ? ` Pessoa selecionada: ${selectedOwnerLabel}.` : " Escolha uma pessoa para iniciar."}
          </p>
        ) : null}
        </section>
      ) : null}

      {sharedOwnerSection}

      {scope === "mine" ? uploadSection : null}
      {jsonImportSection}

      <div className="rounded-2xl border border-white/40 bg-white/85 p-5 shadow-xl shadow-slate-300/20 backdrop-blur-sm">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-slate-500">
          {isStaticJsonMode ? "Exames carregados" : "Exames escaneados"}
        </p>
        {scope === "shared" && selectedOwnerLabel ? (
          <p className="mt-1 text-sm text-slate-500">
            Tipos disponiveis para {selectedOwnerLabel}
            {selectedOwnerMeta ? ` (${selectedOwnerMeta})` : ""}.
          </p>
        ) : null}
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
              {scope === "shared" ? (
                <p className="mt-1 text-xs font-medium text-slate-500">Apenas visualizacao para exames compartilhados.</p>
              ) : null}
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
          <p className="text-sm text-slate-500">
            Todas as datas escaneadas para {selectedExamGroup.examType}
            {scope === "shared" && selectedOwnerLabel ? ` de ${selectedOwnerLabel}` : ""}.
          </p>
          <ul className="mt-4 space-y-2">
            {selectedExamGroup.reports.map((report) => (
              <li key={report.id} className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="font-semibold text-slate-800">{formatDate(report.collectedAt)}</p>
                    <p className="text-slate-500">{report.labName}</p>
                    {scope === "shared" && report.ownerName ? (
                      <p className="text-xs text-slate-500">Compartilhado por: {report.ownerName}</p>
                    ) : null}
                  </div>
                  {scope === "mine" ? (
                    <button
                      type="button"
                      disabled={isDeletingAllReports}
                      onClick={() => void handleDeleteReport()}
                      className={clsx(
                        "rounded-full border px-3 py-1 text-xs font-semibold transition",
                        isDeletingAllReports
                          ? "cursor-not-allowed border-rose-100 bg-rose-100 text-rose-500"
                          : "border-rose-200 bg-white text-rose-700 hover:border-rose-400 hover:bg-rose-50",
                      )}
                    >
                      {isDeletingAllReports ? "Deletando tudo..." : "Deletar todos"}
                    </button>
                  ) : null}
                </div>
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
                      return summarizeReferenceForItem(selectedExamGroup.reports, item.itemKey);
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
