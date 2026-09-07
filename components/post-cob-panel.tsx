"use client";

import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Database, RefreshCcw, Upload } from "lucide-react";

import { CobChatbotPanel } from "@/components/cob-chatbot-panel";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { ApiError, apiFetch } from "@/lib/client/fetcher";
import translations from "@/lib/i18n/ui-translations.json";

type UiLanguage = "es" | "en";
type TranslationDictionary = typeof translations;
type TranslationKey = keyof TranslationDictionary["es"];

type IngestResult = {
  status: string;
  filesProcessed: number;
  recordsProcessed: number;
  errorsCount: number;
  message: string;
};

type SummaryResponse = {
  sqlite: {
    path: string;
    exists: boolean;
    sqliteVersion: string;
  };
  totals: {
    runs: number;
    jobs: number;
    reports: number;
    distinctReports: number;
    reportElapsedSeconds: number;
    errors: number;
  };
  byBusinessDate: Array<{
    businessDate: string | null;
    runCount: number;
    jobCount: number;
    reportCount: number;
    totalRuntimeMs: number | null;
    errorCount: number;
  }>;
  catalogs: {
    businessDates: string[];
    companyIds: string[];
    batches: string[];
    jobNames: string[];
    reportNames: string[];
    hasJobData: boolean;
    hasReportData: boolean;
  };
  topJobs: Array<Record<string, unknown>>;
  topReports: Array<Record<string, unknown>>;
  lastIngest: null | {
    status: string;
    sourceType: string;
    startedAt: string;
    finishedAt: string | null;
    filesProcessed: number;
    recordsProcessed: number;
    errorsCount: number;
    message: string | null;
  };
};

type RunsResponse = {
  runs: Array<Record<string, unknown>>;
};

type ReportsResponse = {
  reports: Array<Record<string, unknown>>;
};

function formatDateTime(value: unknown): string {
  if (typeof value !== "string" || value.length === 0) {
    return "N/A";
  }
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? value : parsed.toLocaleString();
}

function formatNumber(value: unknown): string {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return "0";
  }
  return value.toLocaleString();
}

function asText(value: unknown): string {
  if (value === null || value === undefined || value === "") {
    return "N/A";
  }
  return String(value);
}

function filterOptionLabel(value: string): string {
  if (value === "job-time-csv") {
    return "JT";
  }
  if (value === "report-csv") {
    return "RT";
  }
  return value;
}

function buildQuery(filters: Record<string, string>): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) {
    if (value.trim()) {
      params.set(key, value.trim());
    }
  }
  const query = params.toString();
  return query ? `?${query}` : "";
}

async function uploadFile(file: File): Promise<IngestResult> {
  const form = new FormData();
  form.set("file", file);
  const response = await fetch("/api/post-cob/upload", {
    method: "POST",
    body: form
  });
  const payload = await response.json();
  if (!response.ok) {
    throw new ApiError(payload.error ?? `HTTP ${response.status}`, response.status, payload.details);
  }
  return payload as IngestResult;
}

type PostCobPanelProps = {
  language: UiLanguage;
};

export function PostCobPanel({ language }: PostCobPanelProps) {
  const queryClient = useQueryClient();
  const [filters, setFilters] = useState({
    businessDate: "",
    companyId: "",
    serviceName: "",
    jobName: "",
    reportName: "",
    sourceType: ""
  });
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const queryString = useMemo(() => buildQuery(filters), [filters]);

  function t(key: TranslationKey): string {
    return translations[language][key] ?? translations.es[key];
  }

  const summaryQuery = useQuery({
    queryKey: ["post-cob-summary", queryString],
    queryFn: () => apiFetch<SummaryResponse>(`/api/post-cob/summary${queryString}`)
  });
  const runsQuery = useQuery({
    queryKey: ["post-cob-runs", queryString],
    queryFn: () => apiFetch<RunsResponse>(`/api/post-cob/runs${queryString}`)
  });
  const reportsQuery = useQuery({
    queryKey: ["post-cob-reports", queryString],
    queryFn: () => apiFetch<ReportsResponse>(`/api/post-cob/reports${queryString}`)
  });

  const ingestMutation = useMutation({
    mutationFn: () =>
      apiFetch<IngestResult>("/api/post-cob/ingest", {
        method: "POST",
        body: JSON.stringify({})
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["post-cob-summary"] });
      queryClient.invalidateQueries({ queryKey: ["post-cob-runs"] });
      queryClient.invalidateQueries({ queryKey: ["post-cob-reports"] });
    }
  });

  const uploadMutation = useMutation({
    mutationFn: () => {
      if (!selectedFile) {
        throw new Error("Selecciona un archivo.");
      }
      return uploadFile(selectedFile);
    },
    onSuccess: () => {
      setSelectedFile(null);
      queryClient.invalidateQueries({ queryKey: ["post-cob-summary"] });
      queryClient.invalidateQueries({ queryKey: ["post-cob-runs"] });
      queryClient.invalidateQueries({ queryKey: ["post-cob-reports"] });
    }
  });

  const summary = summaryQuery.data;
  const catalogs = summary?.catalogs ?? {
    businessDates: [],
    companyIds: [],
    batches: [],
    jobNames: [],
    reportNames: [],
    hasJobData: false,
    hasReportData: false
  };
  const hasCatalogData =
    catalogs.businessDates.length > 0 ||
    catalogs.companyIds.length > 0 ||
    catalogs.batches.length > 0 ||
    catalogs.jobNames.length > 0 ||
    catalogs.reportNames.length > 0;
  const batchFilterDisabled =
    !hasCatalogData || !catalogs.hasJobData || Boolean(filters.reportName) || filters.sourceType === "report-csv";
  const jobFilterDisabled =
    batchFilterDisabled;
  const reportFilterDisabled =
    !hasCatalogData ||
    !catalogs.hasReportData ||
    Boolean(filters.serviceName) ||
    Boolean(filters.jobName) ||
    filters.sourceType === "job-time-csv";
  const ingestResult = ingestMutation.data ?? uploadMutation.data;
  const ingestError = ingestMutation.error ?? uploadMutation.error;

  function updateFilter(key: keyof typeof filters, value: string): void {
    setFilters((current) => {
      const next = {
        ...current,
        [key]: value
      };
      if (key === "businessDate" || key === "companyId") {
        next.serviceName = "";
        next.jobName = "";
        next.reportName = "";
        next.sourceType = "";
      }
      if (key === "serviceName") {
        next.reportName = "";
        if (value) {
          next.sourceType = "job-time-csv";
        } else if (current.sourceType === "job-time-csv" && !next.jobName) {
          next.sourceType = "";
        }
      }
      if (key === "jobName") {
        next.reportName = "";
        if (value) {
          next.sourceType = "job-time-csv";
        } else if (current.sourceType === "job-time-csv") {
          next.sourceType = "";
        }
      }
      if (key === "reportName") {
        next.jobName = "";
        next.serviceName = "";
        if (value) {
          next.sourceType = "report-csv";
        } else if (current.sourceType === "report-csv") {
          next.sourceType = "";
        }
      }
      if (key === "sourceType") {
        if (value === "job-time-csv") {
          next.reportName = "";
        }
        if (value === "report-csv") {
          next.jobName = "";
          next.serviceName = "";
        }
      }
      return next;
    });
  }

  function renderCatalogSelect(
    label: string,
    key: keyof typeof filters,
    options: string[],
    disabled = !hasCatalogData
  ) {
    return (
      <label className="text-xs font-medium">
        {label}
        <Select value={filters[key]} disabled={disabled} onChange={(event) => updateFilter(key, event.target.value)}>
          <option value="">{hasCatalogData ? t("commonAll") : t("commonNoData")}</option>
          {options.map((option) => (
            <option key={option} value={option}>
              {filterOptionLabel(option)}
            </option>
          ))}
        </Select>
      </label>
    );
  }

  return (
    <main className="mx-auto max-w-[1600px] space-y-4 px-4 py-4 md:px-8">
      <section className="grid grid-cols-1 gap-4 xl:grid-cols-[1.2fr_0.8fr]">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Database size={18} />
              {t("tabPostCob")}
            </CardTitle>
            <Button variant="secondary" onClick={() => summaryQuery.refetch()}>
              <RefreshCcw size={14} className="mr-1" />
              {t("postCobRefresh")}
            </Button>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 gap-3 md:grid-cols-5">
              <div className="rounded-md border border-border bg-white px-3 py-2">
                <div className="text-xs text-muted-foreground">SQLite</div>
                <div className="mt-1 flex items-center gap-2 text-sm font-medium">
                  <Badge variant={summary?.sqlite.exists ? "success" : "warning"}>
                    {summary?.sqlite.exists ? "OK" : "N/A"}
                  </Badge>
                  v{summary?.sqlite.sqliteVersion ?? "N/A"}
                </div>
              </div>
              <div className="rounded-md border border-border bg-white px-3 py-2">
                <div className="text-xs text-muted-foreground">Runs</div>
                <div className="text-xl font-semibold">{formatNumber(summary?.totals.runs)}</div>
              </div>
              <div className="rounded-md border border-border bg-white px-3 py-2">
                <div className="text-xs text-muted-foreground">Jobs</div>
                <div className="text-xl font-semibold">{formatNumber(summary?.totals.jobs)}</div>
              </div>
              <div className="rounded-md border border-border bg-white px-3 py-2">
                <div className="text-xs text-muted-foreground">{t("postCobReports")}</div>
                <div className="text-xl font-semibold">{formatNumber(summary?.totals.reports)}</div>
              </div>
              <div className="rounded-md border border-border bg-white px-3 py-2">
                <div className="text-xs text-muted-foreground">{t("postCobDistinctReports")}</div>
                <div className="text-xl font-semibold">{formatNumber(summary?.totals.distinctReports)}</div>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-6">
              {renderCatalogSelect("Business date", "businessDate", catalogs.businessDates)}
              {renderCatalogSelect("Company", "companyId", catalogs.companyIds)}
              {renderCatalogSelect("Batch", "serviceName", catalogs.batches, batchFilterDisabled)}
              {renderCatalogSelect("Job", "jobName", catalogs.jobNames, jobFilterDisabled)}
              {renderCatalogSelect("Report", "reportName", catalogs.reportNames, reportFilterDisabled)}
              {renderCatalogSelect("JT/RT", "sourceType", ["job-time-csv", "report-csv"])}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div>
              <CardTitle>{t("postCobLoadTitle")}</CardTitle>
              <div className="text-xs text-muted-foreground">{t("postCobLoadDescription")}</div>
            </div>
            <Button onClick={() => ingestMutation.mutate()} disabled={ingestMutation.isPending}>
              {ingestMutation.isPending ? t("postCobProcessing") : t("postCobLoadPath")}
            </Button>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="rounded-md border border-border bg-white px-3 py-2 text-sm">
              <div className="text-xs text-muted-foreground">{t("postCobLastIngest")}</div>
              <div className="mt-1">
                {summary?.lastIngest ? (
                  <>
                    <Badge variant={summary.lastIngest.status === "completed" ? "success" : "warning"}>
                      {summary.lastIngest.status}
                    </Badge>
                    <span className="ml-2">{formatDateTime(summary.lastIngest.finishedAt ?? summary.lastIngest.startedAt)}</span>
                    <div className="mt-1 text-xs text-muted-foreground">{summary.lastIngest.message}</div>
                  </>
                ) : (
                  "N/A"
                )}
              </div>
            </div>

            <div className="space-y-2 rounded-md border border-border bg-white p-3">
              <div className="grid grid-cols-1 gap-2 md:grid-cols-[1fr_160px_auto]">
                <Input
                  type="file"
                  accept=".csv,text/csv"
                  onChange={(event) => setSelectedFile(event.target.files?.[0] ?? null)}
                />
                <Select value="jt-rt" disabled>
                  <option value="jt-rt">JT/RT</option>
                </Select>
                <Button
                  variant="secondary"
                  onClick={() => uploadMutation.mutate()}
                  disabled={!selectedFile || uploadMutation.isPending}
                >
                  <Upload size={14} className="mr-1" />
                  {t("postCobUpload")}
                </Button>
              </div>
            </div>

            {ingestResult ? (
              <div className="rounded-md border border-success/30 bg-success/10 px-3 py-2 text-sm text-success">
                {ingestResult.message} {t("postCobRecords")}: {ingestResult.recordsProcessed}
              </div>
            ) : null}
            {ingestError ? (
              <div className="rounded-md border border-danger/30 bg-danger/10 px-3 py-2 text-sm text-danger">
                {ingestError instanceof Error ? ingestError.message : t("postCobIngestFailed")}
              </div>
            ) : null}
          </CardContent>
        </Card>
      </section>

      <section className="grid grid-cols-1 gap-4">
        <Card>
          <CardHeader>
            <CardTitle>{t("postCobSummaryByBusinessDate")}</CardTitle>
          </CardHeader>
          <CardContent>
            <Table>
              <THead>
                <TR>
                  <TH>{t("postCobBusinessDateColumn")}</TH>
                  <TH>{t("postCobRunsColumn")}</TH>
                  <TH>{t("postCobJobsColumn")}</TH>
                  <TH>{t("postCobReportsColumn")}</TH>
                  <TH>{t("postCobRuntimeMsColumn")}</TH>
                  <TH>{t("postCobErrorsColumn")}</TH>
                </TR>
              </THead>
              <TBody>
                {(summary?.byBusinessDate ?? []).map((row) => (
                  <TR key={row.businessDate ?? "unknown"}>
                    <TD>{row.businessDate ?? "N/A"}</TD>
                    <TD>{formatNumber(row.runCount)}</TD>
                    <TD>{formatNumber(row.jobCount)}</TD>
                    <TD>{formatNumber(row.reportCount)}</TD>
                    <TD>{formatNumber(row.totalRuntimeMs ?? 0)}</TD>
                    <TD>{formatNumber(row.errorCount)}</TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          </CardContent>
        </Card>
      </section>

      <section className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-1">
          <CardHeader>
            <CardTitle>{t("postCobAvailableRuns")}</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="max-h-96 overflow-auto">
              <Table>
                <THead>
                  <TR>
                    <TH>{t("postCobRunColumn")}</TH>
                    <TH>{t("postCobDateColumn")}</TH>
                    <TH>{t("postCobStatusColumn")}</TH>
                  </TR>
                </THead>
                <TBody>
                  {(runsQuery.data?.runs ?? []).map((run) => (
                    <TR key={String(run.runId)}>
                      <TD className="max-w-[220px]">{asText(run.runId)}</TD>
                      <TD>{asText(run.businessDate)}</TD>
                      <TD>{asText(run.status)}</TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            </div>
          </CardContent>
        </Card>

        <Card className="xl:col-span-1">
          <CardHeader>
            <CardTitle>{t("postCobTopJobsByDuration")}</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="max-h-96 overflow-auto">
              <Table>
                <THead>
                  <TR>
                    <TH>{t("postCobJobColumn")}</TH>
                    <TH>{t("postCobServiceColumn")}</TH>
                    <TH>{t("postCobRuntimeColumn")}</TH>
                  </TR>
                </THead>
                <TBody>
                  {(summary?.topJobs ?? []).map((job) => (
                    <TR key={String(job.id)}>
                      <TD>{asText(job.jobName)}</TD>
                      <TD>{asText(job.serviceName)}</TD>
                      <TD>{formatNumber(job.runtimeMs ?? job.elapsedSeconds)}</TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            </div>
          </CardContent>
        </Card>

        <Card className="xl:col-span-1">
          <CardHeader>
            <CardTitle>{t("postCobReportsByDuration")}</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="max-h-96 overflow-auto">
              <Table>
                <THead>
                  <TR>
                    <TH>{t("postCobReportColumn")}</TH>
                    <TH>{t("postCobCompanyColumn")}</TH>
                    <TH>{t("postCobSecondsColumn")}</TH>
                  </TR>
                </THead>
                <TBody>
                  {(reportsQuery.data?.reports ?? summary?.topReports ?? []).map((report) => (
                    <TR key={String(report.id)}>
                      <TD>{asText(report.reportName)}</TD>
                      <TD>{asText(report.companyId)}</TD>
                      <TD>{formatNumber(report.elapsedSeconds)}</TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            </div>
          </CardContent>
        </Card>
      </section>

      <section className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>{t("postCobJobsChart")}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {(summary?.topJobs ?? []).slice(0, 8).map((job) => {
              const value = Number(job.runtimeMs ?? 0);
              const max = Math.max(...(summary?.topJobs ?? []).map((item) => Number(item.runtimeMs ?? 0)), 1);
              return (
                <div key={String(job.id)} className="space-y-1">
                  <div className="flex justify-between gap-3 text-xs">
                    <span>{asText(job.jobName)}</span>
                    <span>{formatNumber(value)} ms</span>
                  </div>
                  <div className="h-2 rounded bg-muted">
                    <div className="h-2 rounded bg-primary" style={{ width: `${Math.max(4, (value / max) * 100)}%` }} />
                  </div>
                </div>
              );
            })}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>{t("postCobReportsChart")}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {(summary?.topReports ?? []).slice(0, 8).map((report) => {
              const value = Number(report.elapsedSeconds ?? 0);
              const max = Math.max(...(summary?.topReports ?? []).map((item) => Number(item.elapsedSeconds ?? 0)), 1);
              return (
                <div key={String(report.id)} className="space-y-1">
                  <div className="flex justify-between gap-3 text-xs">
                    <span>{asText(report.reportName)}</span>
                    <span>{formatNumber(value)} s</span>
                  </div>
                  <div className="h-2 rounded bg-muted">
                    <div className="h-2 rounded bg-success" style={{ width: `${Math.max(4, (value / max) * 100)}%` }} />
                  </div>
                </div>
              );
            })}
          </CardContent>
        </Card>
      </section>

      <CobChatbotPanel embedded language={language} />
    </main>
  );
}
