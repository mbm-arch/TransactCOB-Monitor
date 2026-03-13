"use client";

import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Download,
  Loader2,
  Pause,
  Play,
  RefreshCcw,
  X
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { Progress } from "@/components/ui/progress";
import { Select } from "@/components/ui/select";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { apiFetch } from "@/lib/client/fetcher";
import { COMPANY_ID_LENGTH, DEFAULT_COMPANY_CATALOG, DEFAULT_SERVICE_CATALOG } from "@/lib/catalog-defaults";
import { normalizeDate, normalizeDateCompact, safeDateForDisplay } from "@/lib/date-utils";
import translations from "@/lib/i18n/ui-translations.json";
import type {
  AgentStatusResponse,
  AuditDomain,
  CobState,
  DatesResponse,
  EbEodErrorsResponse,
  HealthResponse,
  NauResponse,
  TsaOperation,
  TsaStatusProxyResponse,
  UnknownRecord
} from "@/lib/types";
import { stringifyUnknown } from "@/lib/utils";

const DEFAULT_DATES_COMPANY: string = DEFAULT_COMPANY_CATALOG[0];
const DEFAULT_PRIMARY_SERVICE: string = DEFAULT_SERVICE_CATALOG[0];
const NAU_PAGE_SIZE = 7;
const AGENT_STATUS_PAGE_SIZE = 10;
const AGENT_STATUS_MAX_CURRENT_SERVICE = 45;
const AGENT_STATUS_MAX_LAST_MESSAGE = 180;
const AGENT_STATUS_MAX_LAST_CONTACT = 8;
const TAFJEE_FIXED_COMMAND = "START.TSM";
const SHOW_TECH_TRACE = process.env.NEXT_PUBLIC_SHOW_TRACE === "true";
const ENDPOINT_MAP_BASE = [
  {
    section: "COB Status",
    internal: "GET /api/cob/status",
    upstream: [
      "GET /irf-provider-container/api/v2.2.0/system/metrics/closeOfBusiness/status",
      "GET /irf-provider-container/api/v2.2.0/system/metrics/closeOfBusiness/stages/status"
    ]
  },
  {
    section: "DATES",
    internal: "GET /api/dates/{companyId}",
    upstream: ["GET /irf-provider-container/api/v1.0.0/reference/dates/{companyId}"]
  },
  {
    section: "EB.EOD.ERROR",
    internal: "GET /api/errors, POST /api/errors/resolve",
    upstream: [
      "GET /irf-provider-container/api/v2.2.0/system/companies/{companyId}/errorMessages?businessClosureDate={date}",
      "GET /irf-provider-container/api/v2.2.0/system/companies/{errorDetailId}/errorMessages",
      "PUT /irf-provider-container/api/v2.2.0/system/companies/{errorDetailId}/errorMessages"
    ]
  },
  {
    section: "NAU",
    internal: "GET /api/nau, POST /api/nau/process",
    upstream: [
      "GET /irf-provider-container/api/v1.0.0/holdings/accounts/unapprovedAAActivites",
      "POST /TAFJRestServices/resources/ofs"
    ]
  },
  {
    section: "TSA",
    internal: "GET /api/tsa/status, POST /api/tsa/operate",
    upstream: [
      "PUT /irf-provider-container/api/v1.0.0/system/tsaservice/{serviceId}/jobs",
      "GET /irf-provider-container/api/v2.0.0/system/services/{serviceId}"
    ]
  },
  {
    section: "TAFJEE Execute",
    internal: "POST /api/tafjee/execute",
    upstream: ["POST /TAFJEE/xhtml/execute/dashboard.xhtml (JSF partial/ajax)"]
  },
  {
    section: "DBTools",
    internal: "POST /api/dbtools/execute (preset)",
    upstream: [
      "POST /TAFJEE/xhtml/dbtools/dashboard.xhtml (JSF partial/ajax)",
      "JQL preset: CLEAR-FILE F.TSA.STATUS | F.EB.EOD.ERROR | F.BATCH.STATUS | F.TSA.RUNNING.STATUS | F.EB.ELASTIC.CLEANUP"
    ]
  }
] as const;

type ConfirmAction =
  | "resolve-errors"
  | "process-nau"
  | "operate-tsa"
  | "execute-tafjee"
  | "dbtools-command"
  | null;
type DbtoolsPresetId = "tsaStatus" | "error" | "batch" | "tsaRunning" | "elastic";
type UiLanguage = "es" | "en";
type TraceStep = {
  label?: string;
  method?: string;
  url?: string;
  path?: string;
  requestBody?: unknown;
  responseBody?: unknown;
};

type TranslationDictionary = typeof translations;
type TranslationKey = keyof TranslationDictionary["es"];
type CatalogsResponse = {
  companies: string[];
  services: string[];
  updatedAt: string;
};

const DBTOOLS_PRESET_OPTIONS: Array<{
  preset: DbtoolsPresetId;
  command: string;
  buttonKey: TranslationKey;
  actionKey: TranslationKey;
}> = [
  {
    preset: "tsaStatus",
    command: "CLEAR-FILE F.TSA.STATUS",
    buttonKey: "dbtoolsClearTsaStatusButton",
    actionKey: "dbtoolsClearTsaStatusAction"
  },
  {
    preset: "error",
    command: "CLEAR-FILE F.EB.EOD.ERROR",
    buttonKey: "dbtoolsClearErrorButton",
    actionKey: "dbtoolsClearErrorAction"
  },
  {
    preset: "batch",
    command: "CLEAR-FILE F.BATCH.STATUS",
    buttonKey: "dbtoolsClearBatchButton",
    actionKey: "dbtoolsClearBatchAction"
  },
  {
    preset: "tsaRunning",
    command: "CLEAR-FILE F.TSA.RUNNING.STATUS",
    buttonKey: "dbtoolsClearTsaRunningButton",
    actionKey: "dbtoolsClearTsaRunningAction"
  },
  {
    preset: "elastic",
    command: "CLEAR-FILE F.EB.ELASTIC.CLEANUP",
    buttonKey: "dbtoolsClearElasticButton",
    actionKey: "dbtoolsClearElasticAction"
  }
];
const SKY_ACTION_BUTTON_CLASS =
  "w-full !bg-[#c5ceda] !text-slate-800 hover:!bg-[#b8c3d1] !border-[#b2bdcd]";

const HEALTH_CHECK_LABEL_MAP: Record<string, TranslationKey> = {
  "GET /irf-provider-container/api/v{version}/system/metrics/closeOfBusiness/status": "healthCobStatusCheck",
  "GET /irf-provider-container/api/v{version}/system/metrics/closeOfBusiness/stages/status": "healthCobStagesCheck",
  "GET /irf-provider-container/api/v{version}/reference/dates/{companyId} (DATES)": "healthDatesCheck",
  "GET /irf-provider-container/api/v{version}/system/companies/{companyId}/errorMessages":
    "healthEodErrorCheck",
  "PUT /irf-provider-container/api/v{version}/system/companies/{errorDetailId}/errorMessages":
    "healthEodErrorUpdateCheck",
  "GET /irf-provider-container/api/v{version}/holdings/accounts/unapprovedAAActivites": "healthInauActivitiesCheck",
  "GET /irf-provider-container/api/v{version}/system/services/{serviceId}": "healthServicesMonitorCheck",
  "PUT /irf-provider-container/api/v{version}/system/tsaservice/{serviceId}/jobs": "healthUpdateServiceCheck"
};

function toUnknownRecord(value: unknown): UnknownRecord {
  return value && typeof value === "object" ? (value as UnknownRecord) : {};
}

function extractErrorMessage(error: unknown): string {
  if (error && typeof error === "object" && "details" in error) {
    const details = (error as { details?: unknown }).details;
    if (details && typeof details === "object") {
      const detailsRecord = details as Record<string, unknown>;
      const nestedError = detailsRecord.error;
      if (nestedError && typeof nestedError === "object") {
        const businessMessage = (nestedError as Record<string, unknown>).message;
        if (typeof businessMessage === "string" && businessMessage.trim().length > 0) {
          return businessMessage;
        }
      }

      const message = detailsRecord.message;
      if (typeof message === "string" && message.trim().length > 0) {
        return message;
      }
    }
  }

  if (error instanceof Error) {
    return error.message;
  }
  return "Operacion fallida";
}

function extractErrorDetails(error: unknown): unknown | null {
  if (error && typeof error === "object" && "details" in error) {
    return (error as { details?: unknown }).details ?? null;
  }
  return null;
}

function formatDateTime(value: string | undefined): string {
  if (!value) {
    return "N/A";
  }
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return value;
  }
  return parsed.toLocaleString();
}

function downloadJson(filename: string, payload: unknown): void {
  const content = JSON.stringify(payload, null, 2);
  const blob = new Blob([content], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

function extractTrace(payload: unknown): TraceStep[] {
  if (!payload || typeof payload !== "object") {
    return [];
  }
  const candidate = (payload as { _trace?: unknown })._trace;
  if (!Array.isArray(candidate)) {
    return [];
  }
  return candidate.filter((item) => item && typeof item === "object") as TraceStep[];
}

function parseNumeric(value: string | undefined): number {
  if (!value) {
    return 0;
  }
  const parsed = Number(value.trim());
  return Number.isFinite(parsed) ? parsed : 0;
}

function normalizeCompanyInput(value: string): string {
  return value.toUpperCase().replace(/\s+/g, "").slice(0, COMPANY_ID_LENGTH);
}

function normalizeCompanyCatalog(entries: string[]): string[] {
  const dedupe = new Set<string>();
  const normalized: string[] = [];
  for (const value of entries) {
    const company = normalizeCompanyInput(value);
    if (company.length !== COMPANY_ID_LENGTH || dedupe.has(company)) {
      continue;
    }
    dedupe.add(company);
    normalized.push(company);
  }
  return normalized;
}

function normalizeServiceCatalog(entries: string[]): string[] {
  const dedupe = new Set<string>();
  const normalized: string[] = [];
  for (const value of entries) {
    const serviceId = value.trim();
    if (serviceId.length === 0 || dedupe.has(serviceId)) {
      continue;
    }
    dedupe.add(serviceId);
    normalized.push(serviceId);
  }
  return normalized;
}

function isSelectableErrorDetailId(errorDetailId: string, normalizedCompanyId: string): boolean {
  if (normalizedCompanyId.length !== COMPANY_ID_LENGTH) {
    return false;
  }
  return errorDetailId.trim().toUpperCase().startsWith(normalizedCompanyId);
}

function toNauStatusBucket(status: string | undefined): "INAU" | "IHLD" | "OTROS" {
  const normalized = (status ?? "").trim().toUpperCase();
  if (normalized === "INAU") {
    return "INAU";
  }
  if (normalized === "IHLD") {
    return "IHLD";
  }
  return "OTROS";
}

function hasResolvedDate(value: string | undefined): boolean {
  return typeof value === "string" && value.trim().length > 0;
}

function truncateForCell(value: string | undefined, maxLength: number): string {
  if (!value) {
    return "N/A";
  }
  if (value.length <= maxLength) {
    return value;
  }
  return `${value.slice(0, maxLength)}...`;
}

type CobConsoleProps = {
  initialAgentStatusEnquiry: string;
};

export function CobConsole({ initialAgentStatusEnquiry }: CobConsoleProps) {
  const queryClient = useQueryClient();

  const [language, setLanguage] = useState<UiLanguage>("es");
  const [companyId, setCompanyId] = useState(DEFAULT_DATES_COMPANY);
  const [companyCatalogDraft, setCompanyCatalogDraft] = useState(
    JSON.stringify(DEFAULT_COMPANY_CATALOG, null, 2)
  );
  const [companyCatalog, setCompanyCatalog] = useState<string[]>([...DEFAULT_COMPANY_CATALOG]);
  const [businessClosureDate, setBusinessClosureDate] = useState("");
  const [dateResolved, setDateResolved] = useState("");
  const [pollingSeconds, setPollingSeconds] = useState(15);
  const [paused, setPaused] = useState(false);
  const [monitoringStateReady, setMonitoringStateReady] = useState(false);
  const [safeMode, setSafeMode] = useState(true);
  const [actor, setActor] = useState("operator");
  const [banner, setBanner] = useState<{ tone: "ok" | "warn" | "error"; message: string } | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [confirmAction, setConfirmAction] = useState<ConfirmAction>(null);
  const [confirmComment, setConfirmComment] = useState("");
  const [auditFilter, setAuditFilter] = useState<AuditDomain | "ALL">("ALL");

  const [selectedErrors, setSelectedErrors] = useState<string[]>([]);
  const [selectedNauIds, setSelectedNauIds] = useState<string[]>([]);
  const [nauStatusFilter, setNauStatusFilter] = useState<"ALL" | "INAU" | "IHLD" | "OTROS">("ALL");
  const [nauPage, setNauPage] = useState(1);
  const [agentStatusPage, setAgentStatusPage] = useState(1);

  const [tsaMode, setTsaMode] = useState<"manual" | "catalog">("manual");
  const [manualServiceId, setManualServiceId] = useState("BNK/OFS.MESSAGE.SERVICE");
  const [catalogServiceId, setCatalogServiceId] = useState(DEFAULT_PRIMARY_SERVICE);
  const [catalogDraft, setCatalogDraft] = useState(JSON.stringify(DEFAULT_SERVICE_CATALOG, null, 2));
  const [catalogServices, setCatalogServices] = useState<string[]>([...DEFAULT_SERVICE_CATALOG]);
  const [savingServiceCatalog, setSavingServiceCatalog] = useState(false);
  const [savingCompanyCatalog, setSavingCompanyCatalog] = useState(false);
  const [tsaOperation, setTsaOperation] = useState<TsaOperation>("START");
  const [selectedDbtoolsPreset, setSelectedDbtoolsPreset] = useState<DbtoolsPresetId>("tsaStatus");
  const [lastErrorsResolveResult, setLastErrorsResolveResult] = useState<UnknownRecord | null>(null);
  const [lastNauProcessResult, setLastNauProcessResult] = useState<UnknownRecord | null>(null);
  const [lastTsaOperateResult, setLastTsaOperateResult] = useState<UnknownRecord | null>(null);
  const [lastTafjeeExecuteResult, setLastTafjeeExecuteResult] = useState<UnknownRecord | null>(null);
  const [lastDbtoolsResult, setLastDbtoolsResult] = useState<UnknownRecord | null>(null);
  const normalizedCompanyId = normalizeCompanyInput(companyId);
  const isCompanyIdReady = normalizedCompanyId.length === COMPANY_ID_LENGTH;

  function t(key: TranslationKey): string {
    return translations[language][key] ?? translations.es[key];
  }

  function resolveHealthCheckLabel(endpointName: string): string {
    const translationKey = HEALTH_CHECK_LABEL_MAP[endpointName];
    return translationKey ? t(translationKey) : endpointName;
  }

  useEffect(() => {
    const stored = localStorage.getItem("ui-language");
    if (stored === "es" || stored === "en") {
      setLanguage(stored);
    }
  }, []);

  useEffect(() => {
    const stored = localStorage.getItem("monitoring-paused");
    if (stored === "true" || stored === "false") {
      setPaused(stored === "true");
    }
    setMonitoringStateReady(true);
  }, []);

  useEffect(() => {
    localStorage.setItem("ui-language", language);
  }, [language]);

  useEffect(() => {
    if (!monitoringStateReady) {
      return;
    }
    localStorage.setItem("monitoring-paused", paused ? "true" : "false");
  }, [paused, monitoringStateReady]);

  const monitoringEnabled = monitoringStateReady && !paused;

  const catalogsQuery = useQuery({
    queryKey: ["catalogs"],
    queryFn: () => apiFetch<CatalogsResponse>("/api/catalogs"),
    refetchOnWindowFocus: false
  });

  useEffect(() => {
    if (!catalogsQuery.data) {
      return;
    }

    const companies = normalizeCompanyCatalog(catalogsQuery.data.companies ?? []);
    if (companies.length > 0) {
      setCompanyCatalog(companies);
      setCompanyCatalogDraft(JSON.stringify(companies, null, 2));
      setCompanyId((current) => (companies.includes(current) ? current : companies[0]));
    }

    const services = normalizeServiceCatalog(catalogsQuery.data.services ?? []);
    if (services.length > 0) {
      setCatalogServices(services);
      setCatalogDraft(JSON.stringify(services, null, 2));
      setCatalogServiceId((current) => (services.includes(current) ? current : services[0]));
    }
  }, [catalogsQuery.data]);

  const cobQuery = useQuery({
    queryKey: ["cob-status"],
    queryFn: () => apiFetch<CobState>("/api/cob/status"),
    enabled: monitoringEnabled,
    refetchInterval: monitoringEnabled ? pollingSeconds * 1000 : false
  });

  const datesQuery = useQuery({
    queryKey: ["dates", normalizedCompanyId],
    queryFn: () => apiFetch<DatesResponse>(`/api/dates/${encodeURIComponent(normalizedCompanyId)}`),
    enabled: monitoringEnabled && isCompanyIdReady,
    refetchInterval: monitoringEnabled && !cobQuery.data?.inProgress ? 60000 : false
  });

  const errorsQuery = useQuery({
    queryKey: ["errors", normalizedCompanyId, businessClosureDate],
    queryFn: () =>
      apiFetch<EbEodErrorsResponse>(
        `/api/errors?companyId=${encodeURIComponent(normalizedCompanyId)}&businessClosureDate=${encodeURIComponent(
          businessClosureDate
        )}`
      ),
    enabled: false
  });

  const nauQuery = useQuery({
    queryKey: ["nau"],
    queryFn: () => apiFetch<NauResponse>("/api/nau"),
    enabled: false
  });

  const agentStatusQuery = useQuery({
    queryKey: ["agent-status"],
    queryFn: () => apiFetch<AgentStatusResponse>("/api/agent-status"),
    enabled: false
  });

  const activeServiceId = tsaMode === "manual" ? manualServiceId : catalogServiceId;
  const activeDbtoolsPreset =
    DBTOOLS_PRESET_OPTIONS.find((option) => option.preset === selectedDbtoolsPreset) ??
    DBTOOLS_PRESET_OPTIONS[0];
  const tsaStatusQuery = useQuery({
    queryKey: ["tsa-status", activeServiceId],
    queryFn: () =>
      apiFetch<TsaStatusProxyResponse>(`/api/tsa/status?serviceId=${encodeURIComponent(activeServiceId)}`),
    enabled: false
  });

  const auditQuery = useQuery({
    queryKey: ["audit", auditFilter],
    queryFn: () =>
      apiFetch<{ count: number; entries: Array<UnknownRecord> }>(
        `/api/audit?domain=${auditFilter}&limit=120&format=timeline`
      ),
    enabled: monitoringEnabled,
    refetchInterval: monitoringEnabled ? 30000 : false
  });

  const healthQuery = useQuery({
    queryKey: ["health"],
    queryFn: () => apiFetch<HealthResponse>("/api/health"),
    enabled: monitoringEnabled,
    refetchInterval: monitoringEnabled ? 60000 : false
  });

  const errorResolutionByRootId = useMemo(() => {
    const summary: Record<
      string,
      {
        total: number;
        resolved: number;
        hasPending: boolean;
        allResolved: boolean;
      }
    > = {};

    for (const item of errorsQuery.data?.items ?? []) {
      const key = item.rootErrorDetailId;
      const bucket = summary[key] ?? {
        total: 0,
        resolved: 0,
        hasPending: false,
        allResolved: false
      };
      bucket.total += 1;
      if (hasResolvedDate(item.dateResolved)) {
        bucket.resolved += 1;
      }
      summary[key] = bucket;
    }

    for (const key of Object.keys(summary)) {
      const bucket = summary[key];
      bucket.allResolved = bucket.total > 0 && bucket.resolved === bucket.total;
      bucket.hasPending = bucket.resolved < bucket.total;
    }

    return summary;
  }, [errorsQuery.data?.items]);

  useEffect(() => {
    if (!datesQuery.data) {
      return;
    }
    setBusinessClosureDate(datesQuery.data.lastWorkingDate ?? "");
    setDateResolved(datesQuery.data.currentWorkingDate ?? "");
  }, [datesQuery.data]);

  useEffect(() => {
    setNauPage(1);
  }, [nauStatusFilter, nauQuery.dataUpdatedAt]);

  useEffect(() => {
    const validKeys = new Set(
      (nauQuery.data?.items ?? []).map((item) => item.arrangementActivity || item.id)
    );
    setSelectedNauIds((prev) => {
      const next = prev.filter((itemId) => validKeys.has(itemId));
      return next.length === prev.length ? prev : next;
    });
  }, [nauQuery.data?.items]);

  useEffect(() => {
    const validErrorIds = new Set(
      (errorsQuery.data?.items ?? [])
        .filter(
          (item) =>
            item.isPrimaryRow &&
            isSelectableErrorDetailId(item.rootErrorDetailId, normalizedCompanyId) &&
            (errorResolutionByRootId[item.rootErrorDetailId]?.hasPending ?? true)
        )
        .map((item) => item.rootErrorDetailId)
    );
    setSelectedErrors((prev) => {
      const next = prev.filter((errorId) => validErrorIds.has(errorId));
      return next.length === prev.length ? prev : next;
    });
  }, [errorsQuery.data?.items, normalizedCompanyId, errorResolutionByRootId]);

  const resolveErrorsMutation = useMutation({
    mutationFn: async () => {
      const effectiveComment = confirmComment.trim().length > 0 ? confirmComment.trim() : "SAFE_MODE_OFF";
      const errorDetailCounts = Object.fromEntries(
        selectedErrors.map((errorDetailId) => {
          const multiValueCount =
            errorsQuery.data?.items.filter((item) => item.rootErrorDetailId === errorDetailId).length ?? 1;
          return [errorDetailId, Math.max(1, multiValueCount)];
        })
      );
      return apiFetch<UnknownRecord>("/api/errors/resolve", {
        method: "POST",
        body: JSON.stringify({
          errorDetailIds: selectedErrors,
          errorDetailCounts,
          dateResolved,
          actor,
          comment: effectiveComment
        })
      });
    },
    onSuccess: async (response) => {
      setLastErrorsResolveResult(response);
      setBanner({
        tone: "ok",
        message: t("errorsUpdatedSuccess")
      });
      setSelectedErrors([]);
      await Promise.all([
        errorsQuery.refetch(),
        queryClient.invalidateQueries({ queryKey: ["audit"] }),
        queryClient.invalidateQueries({ queryKey: ["cob-status"] })
      ]);
    },
    onError: (error) => {
      setBanner({
        tone: "error",
        message: extractErrorMessage(error)
      });
    }
  });

  const processNauMutation = useMutation({
    mutationFn: async () => {
      const effectiveComment = confirmComment.trim().length > 0 ? confirmComment.trim() : "SAFE_MODE_OFF";
      return apiFetch<UnknownRecord>("/api/nau/process", {
        method: "POST",
        body: JSON.stringify({
          activityIds: selectedNauIds,
          actor,
          comment: effectiveComment
        })
      });
    },
    onSuccess: async (response) => {
      setLastNauProcessResult(response);
      setBanner({
        tone: "ok",
        message: t("ofsExecutedSuccess")
      });
      setSelectedNauIds([]);
      await Promise.all([
        nauQuery.refetch(),
        queryClient.invalidateQueries({ queryKey: ["audit"] }),
        queryClient.invalidateQueries({ queryKey: ["cob-status"] })
      ]);
    },
    onError: (error) => {
      setBanner({
        tone: "error",
        message: extractErrorMessage(error)
      });
    }
  });

  const operateTsaMutation = useMutation({
    mutationFn: async () => {
      const effectiveComment = confirmComment.trim().length > 0 ? confirmComment.trim() : "SAFE_MODE_OFF";
      return apiFetch<UnknownRecord>("/api/tsa/operate", {
        method: "POST",
        body: JSON.stringify({
          serviceId: activeServiceId,
          operation: tsaOperation,
          actor,
          comment: effectiveComment
        })
      });
    },
    onSuccess: async (response) => {
      setLastTsaOperateResult(response);
      setBanner({
        tone: "ok",
        message: t("tsaOperationSent")
          .replace("{operation}", tsaOperation)
          .replace("{serviceId}", activeServiceId)
      });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["audit"] }),
        queryClient.invalidateQueries({ queryKey: ["cob-status"] })
      ]);
    },
    onError: (error) => {
      setBanner({
        tone: "error",
        message: extractErrorMessage(error)
      });
    }
  });

  const executeTafjeeMutation = useMutation({
    mutationFn: async () => {
      const effectiveComment = confirmComment.trim().length > 0 ? confirmComment.trim() : "SAFE_MODE_OFF";
      return apiFetch<UnknownRecord>("/api/tafjee/execute", {
        method: "POST",
        body: JSON.stringify({
          actor,
          comment: effectiveComment
        })
      });
    },
    onSuccess: async (response) => {
      setLastTafjeeExecuteResult(response);
      const responseRecord = toUnknownRecord(response);
      const message =
        typeof responseRecord.message === "string" && responseRecord.message.trim().length > 0
          ? responseRecord.message
          : t("tafjeeCommandSent");
      setBanner({
        tone: "ok",
        message
      });
      await queryClient.invalidateQueries({ queryKey: ["audit"] });
    },
    onError: (error) => {
      setBanner({
        tone: "error",
        message: extractErrorMessage(error)
      });
    }
  });

  const dbtoolsMutation = useMutation({
    mutationFn: async () => {
      const effectiveComment = confirmComment.trim().length > 0 ? confirmComment.trim() : "SAFE_MODE_OFF";
      return apiFetch<UnknownRecord>("/api/dbtools/execute", {
        method: "POST",
        body: JSON.stringify({
          actor,
          comment: effectiveComment,
          preset: selectedDbtoolsPreset
        })
      });
    },
    onSuccess: async (response) => {
      setLastDbtoolsResult(response);
      const responseRecord = toUnknownRecord(response);
      const responseCommand =
        typeof responseRecord.command === "string" && responseRecord.command.trim().length > 0
          ? responseRecord.command
          : activeDbtoolsPreset.command;
      const message =
        typeof responseRecord.message === "string" && responseRecord.message.trim().length > 0
          ? responseRecord.message
          : t("dbtoolsCommandSent").replace("{command}", responseCommand);
      setBanner({
        tone: "ok",
        message
      });
      await queryClient.invalidateQueries({ queryKey: ["audit"] });
    },
    onError: (error) => {
      setBanner({
        tone: "error",
        message: extractErrorMessage(error)
      });
    }
  });

  const statusMetrics = cobQuery.data?.statusMetrics ?? [];
  const stageMetrics = cobQuery.data?.stageMetrics ?? [];
  const runningCobServices = statusMetrics.filter((item) => parseNumeric(item.percentage) > 0).length;
  const completedStages = stageMetrics.filter((item) => parseNumeric(item.completionPercentage) >= 100).length;
  const datesDisplay = isCompanyIdReady ? datesQuery.data : null;
  const totalErrorRows = errorsQuery.data?.items.length ?? 0;
  const resolvedErrorRows =
    errorsQuery.data?.items.filter((item) => hasResolvedDate(item.dateResolved)).length ?? 0;
  const allErrorRowsResolved = totalErrorRows > 0 && resolvedErrorRows === totalErrorRows;
  const errorsUpdatedAt = errorsQuery.dataUpdatedAt
    ? new Date(errorsQuery.dataUpdatedAt).toISOString()
    : undefined;

  const nauItems = nauQuery.data?.items ?? [];
  const nauTotalSize = nauQuery.data?.totalSize ?? nauItems.length;
  const nauUpdatedAt =
    nauQuery.data?.updatedAt ??
    (nauQuery.dataUpdatedAt ? new Date(nauQuery.dataUpdatedAt).toISOString() : undefined);
  const agentStatusItems = agentStatusQuery.data?.items ?? [];
  const agentStatusEnquiry = agentStatusQuery.data?.enquiryName ?? initialAgentStatusEnquiry;
  const endpointMap = useMemo(
    () => [
      ...ENDPOINT_MAP_BASE.slice(0, 4),
      {
        section: agentStatusEnquiry,
        internal: "GET /api/agent-status",
        upstream: [
          "POST /TAFJRestServices/resources/ofs",
          `ofsRequest: ENQUIRY.SELECT,,<OFS_USER>/<OFS_PASS>,${agentStatusEnquiry}`
        ]
      },
      ...ENDPOINT_MAP_BASE.slice(4)
    ],
    [agentStatusEnquiry]
  );
  const agentStatusUpdatedAt =
    agentStatusQuery.data?.updatedAt ??
    (agentStatusQuery.dataUpdatedAt ? new Date(agentStatusQuery.dataUpdatedAt).toISOString() : undefined);
  const showDebugColumn = SHOW_TECH_TRACE;
  const filteredNauItems = useMemo(() => {
    if (nauStatusFilter === "ALL") {
      return nauItems;
    }
    return nauItems.filter((item) => toNauStatusBucket(item.status) === nauStatusFilter);
  }, [nauItems, nauStatusFilter]);
  const nauTotalPages = Math.max(1, Math.ceil(filteredNauItems.length / NAU_PAGE_SIZE));
  const nauSafePage = Math.min(nauPage, nauTotalPages);
  const pagedNauItems = useMemo(() => {
    const startIndex = (nauSafePage - 1) * NAU_PAGE_SIZE;
    return filteredNauItems.slice(startIndex, startIndex + NAU_PAGE_SIZE);
  }, [filteredNauItems, nauSafePage]);
  const agentStatusTotalPages = Math.max(1, Math.ceil(agentStatusItems.length / AGENT_STATUS_PAGE_SIZE));
  const agentStatusSafePage = Math.min(agentStatusPage, agentStatusTotalPages);
  const pagedAgentStatusItems = useMemo(() => {
    const startIndex = (agentStatusSafePage - 1) * AGENT_STATUS_PAGE_SIZE;
    return agentStatusItems.slice(startIndex, startIndex + AGENT_STATUS_PAGE_SIZE);
  }, [agentStatusItems, agentStatusSafePage]);

  useEffect(() => {
    if (nauSafePage !== nauPage) {
      setNauPage(nauSafePage);
    }
  }, [nauPage, nauSafePage]);

  useEffect(() => {
    setAgentStatusPage(1);
  }, [agentStatusQuery.dataUpdatedAt]);

  useEffect(() => {
    if (agentStatusSafePage !== agentStatusPage) {
      setAgentStatusPage(agentStatusSafePage);
    }
  }, [agentStatusPage, agentStatusSafePage]);

  useEffect(() => {
    if (!banner) {
      return;
    }
    const timer = window.setTimeout(() => {
      setBanner(null);
    }, 20000);
    return () => window.clearTimeout(timer);
  }, [banner]);

  const cobTrace = useMemo(() => extractTrace(cobQuery.data), [cobQuery.data]);
  const datesTrace = useMemo(() => extractTrace(datesQuery.data), [datesQuery.data]);
  const errorsTrace = useMemo(() => extractTrace(errorsQuery.data), [errorsQuery.data]);
  const resolveErrorsTrace = useMemo(
    () => extractTrace(lastErrorsResolveResult),
    [lastErrorsResolveResult]
  );
  const nauTrace = useMemo(() => extractTrace(nauQuery.data), [nauQuery.data]);
  const nauProcessTrace = useMemo(() => extractTrace(lastNauProcessResult), [lastNauProcessResult]);
  const agentStatusTrace = useMemo(() => extractTrace(agentStatusQuery.data), [agentStatusQuery.data]);
  const tsaStatusTrace = useMemo(() => extractTrace(tsaStatusQuery.data), [tsaStatusQuery.data]);
  const tsaOperateTrace = useMemo(() => extractTrace(lastTsaOperateResult), [lastTsaOperateResult]);
  const tafjeeExecuteTrace = useMemo(
    () => extractTrace(lastTafjeeExecuteResult),
    [lastTafjeeExecuteResult]
  );
  const dbtoolsTrace = useMemo(() => extractTrace(lastDbtoolsResult), [lastDbtoolsResult]);
  const healthTrace = useMemo(() => extractTrace(healthQuery.data), [healthQuery.data]);
  const tsaStatusData = tsaStatusQuery.data;
  const tafjeeExecuteData = toUnknownRecord(lastTafjeeExecuteResult);
  const tafjeeExecuteUpdatedAt =
    typeof tafjeeExecuteData.updatedAt === "string" ? tafjeeExecuteData.updatedAt : undefined;
  const tafjeeExecuteMessage =
    typeof tafjeeExecuteData.message === "string" ? tafjeeExecuteData.message : undefined;
  const dbtoolsData = toUnknownRecord(lastDbtoolsResult);
  const dbtoolsUpdatedAt = typeof dbtoolsData.updatedAt === "string" ? dbtoolsData.updatedAt : undefined;
  const dbtoolsMessage = typeof dbtoolsData.message === "string" ? dbtoolsData.message : undefined;

  const mutationBusy =
    resolveErrorsMutation.isPending ||
    processNauMutation.isPending ||
    operateTsaMutation.isPending ||
    executeTafjeeMutation.isPending ||
    dbtoolsMutation.isPending;

  const confirmDisabled = mutationBusy || (safeMode && confirmComment.trim().length < 3);

  function openConfirm(action: ConfirmAction): void {
    setConfirmAction(action);
    setConfirmComment("");
    setConfirmOpen(true);
  }

  async function runConfirmAction(): Promise<void> {
    if (confirmDisabled || !confirmAction) {
      return;
    }
    if (confirmAction === "resolve-errors") {
      await resolveErrorsMutation.mutateAsync();
    }
    if (confirmAction === "process-nau") {
      await processNauMutation.mutateAsync();
    }
    if (confirmAction === "operate-tsa") {
      await operateTsaMutation.mutateAsync();
    }
    if (confirmAction === "execute-tafjee") {
      await executeTafjeeMutation.mutateAsync();
    }
    if (confirmAction === "dbtools-command") {
      await dbtoolsMutation.mutateAsync();
    }
    setConfirmOpen(false);
  }

  function toggleErrorSelection(errorId: string): void {
    setSelectedErrors((prev) =>
      prev.includes(errorId) ? prev.filter((entry) => entry !== errorId) : [...prev, errorId]
    );
  }

  function toggleNauSelection(nauItemId: string): void {
    setSelectedNauIds((prev) =>
      prev.includes(nauItemId) ? prev.filter((entry) => entry !== nauItemId) : [...prev, nauItemId]
    );
  }

  async function saveCatalog(): Promise<void> {
    try {
      const parsed = JSON.parse(catalogDraft);
      if (!Array.isArray(parsed) || !parsed.every((entry) => typeof entry === "string")) {
        setBanner({
          tone: "warn",
          message: t("invalidCatalogJson")
        });
        return;
      }
      const cleaned = normalizeServiceCatalog(parsed);
      if (cleaned.length === 0) {
        setBanner({
          tone: "warn",
          message: t("emptyCatalog")
        });
        return;
      }
      setSavingServiceCatalog(true);
      const response = await apiFetch<CatalogsResponse>("/api/catalogs", {
        method: "PUT",
        body: JSON.stringify({ services: cleaned })
      });
      const services = normalizeServiceCatalog(response.services ?? []);
      const companies = normalizeCompanyCatalog(response.companies ?? []);
      if (services.length > 0) {
        setCatalogServices(services);
        setCatalogDraft(JSON.stringify(services, null, 2));
        setCatalogServiceId((current) => (services.includes(current) ? current : services[0]));
      }
      if (companies.length > 0) {
        setCompanyCatalog(companies);
        setCompanyCatalogDraft(JSON.stringify(companies, null, 2));
        setCompanyId((current) => (companies.includes(current) ? current : companies[0]));
      }
      queryClient.setQueryData(["catalogs"], response);
      setBanner({
        tone: "ok",
        message: t("catalogTsaSaved")
      });
    } catch (error) {
      setBanner({
        tone: "error",
        message: extractErrorMessage(error)
      });
    } finally {
      setSavingServiceCatalog(false);
    }
  }

  async function saveCompanyCatalog(): Promise<void> {
    try {
      const parsed = JSON.parse(companyCatalogDraft);
      if (!Array.isArray(parsed) || !parsed.every((entry) => typeof entry === "string")) {
        setBanner({
          tone: "warn",
          message: t("invalidCompanyCatalogJson")
        });
        return;
      }
      const cleaned = normalizeCompanyCatalog(parsed);
      if (cleaned.length === 0) {
        setBanner({
          tone: "warn",
          message: t("emptyCompanyCatalog").replace("{length}", String(COMPANY_ID_LENGTH))
        });
        return;
      }
      setSavingCompanyCatalog(true);
      const response = await apiFetch<CatalogsResponse>("/api/catalogs", {
        method: "PUT",
        body: JSON.stringify({ companies: cleaned })
      });
      const companies = normalizeCompanyCatalog(response.companies ?? []);
      const services = normalizeServiceCatalog(response.services ?? []);
      if (companies.length > 0) {
        setCompanyCatalog(companies);
        setCompanyCatalogDraft(JSON.stringify(companies, null, 2));
        setCompanyId((current) => (companies.includes(current) ? current : companies[0]));
      }
      if (services.length > 0) {
        setCatalogServices(services);
        setCatalogDraft(JSON.stringify(services, null, 2));
        setCatalogServiceId((current) => (services.includes(current) ? current : services[0]));
      }
      queryClient.setQueryData(["catalogs"], response);
      setBanner({
        tone: "ok",
        message: t("catalogCompanySaved")
      });
    } catch (error) {
      setBanner({
        tone: "error",
        message: extractErrorMessage(error)
      });
    } finally {
      setSavingCompanyCatalog(false);
    }
  }

  async function exportAudit(): Promise<void> {
    try {
      const data = await apiFetch<UnknownRecord>(
        `/api/audit?domain=${auditFilter}&limit=500&format=json`
      );
      const stamp = new Date().toISOString().replace(/[:.]/g, "-");
      downloadJson(`audit-${auditFilter.toLowerCase()}-${stamp}.json`, data);
      setBanner({
        tone: "ok",
        message: t("auditExported")
      });
    } catch (error) {
      setBanner({
        tone: "error",
        message: extractErrorMessage(error)
      });
    }
  }

  const bannerClass =
    banner?.tone === "ok"
      ? "bg-success/10 text-success border-success/40"
      : banner?.tone === "warn"
        ? "bg-warning/10 text-warning border-warning/40"
        : "bg-danger/10 text-danger border-danger/40";

  function renderTrace(title: string, traces: TraceStep[], payload?: unknown) {
    if (!SHOW_TECH_TRACE) {
      return null;
    }
    return (
      <details className="rounded-md border border-border bg-white px-3 py-2">
        <summary className="cursor-pointer text-sm font-medium">{title}</summary>
        <div className="mt-2 space-y-2">
          {traces.length > 0 ? (
            traces.map((trace, index) => (
              <div key={`${trace.label ?? "trace"}-${index}`} className="rounded border border-border p-2 text-xs">
                <div className="font-semibold">
                  {trace.method} {trace.url ?? trace.path}
                </div>
                {trace.label ? <div className="text-muted-foreground">{trace.label}</div> : null}
                {trace.requestBody !== undefined ? (
                  <pre className="mt-1 max-h-48 overflow-auto text-muted-foreground">
                    {stringifyUnknown(trace.requestBody)}
                  </pre>
                ) : null}
                {trace.responseBody !== undefined ? (
                  <pre className="mt-1 max-h-48 overflow-auto text-muted-foreground">
                    {stringifyUnknown(trace.responseBody)}
                  </pre>
                ) : null}
              </div>
            ))
          ) : (
            <div className="text-xs text-muted-foreground">{t("traceUnavailable")}</div>
          )}
          {payload !== undefined ? (
            <div>
              <div className="text-xs font-semibold">{t("rawProxyResponse")}</div>
              <pre className="mt-1 max-h-56 overflow-auto text-xs text-muted-foreground">
                {stringifyUnknown(payload)}
              </pre>
            </div>
          ) : null}
        </div>
      </details>
    );
  }

  return (
    <main className="mx-auto max-w-[1700px] px-4 pb-10 pt-5 sm:px-6 lg:px-8">
      <header className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">{t("appTitle")}</h1>
          <p className="text-sm text-muted-foreground">{t("appSubtitle")}</p>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <div className="flex items-center gap-2 rounded-full border border-border bg-white px-2 py-1">
            <div className="flex flex-col gap-1">
              <span className="h-2 w-2 rounded-full bg-danger/60" />
              <span className="h-2 w-2 rounded-full bg-warning/60" />
              <span className="h-2 w-2 rounded-full bg-success/60" />
            </div>
            <span className="text-xs font-medium">{t("languageLabel")}</span>
            <button
              type="button"
              className={`rounded-full px-2 py-1 text-[11px] font-semibold ${
                language === "es" ? "bg-primary text-primary-foreground" : "bg-muted text-foreground"
              }`}
              onClick={() => setLanguage("es")}
            >
              {t("languageSpanish")}
            </button>
            <button
              type="button"
              className={`rounded-full px-2 py-1 text-[11px] font-semibold ${
                language === "en" ? "bg-primary text-primary-foreground" : "bg-muted text-foreground"
              }`}
              onClick={() => setLanguage("en")}
            >
              {t("languageEnglish")}
            </button>
          </div>
          <label className="flex flex-col gap-1 text-xs font-medium">
            {t("pollingMs")}
            <Select value={String(pollingSeconds)} onChange={(e) => setPollingSeconds(Number(e.target.value))}>
              <option value="15">15</option>
              <option value="30">30</option>
              <option value="45">45</option>
              <option value="60">60</option>
            </Select>
          </label>
          <label className="flex flex-col gap-1 text-xs font-medium">
            {t("actorLabel")}
            <Input value={actor} onChange={(e) => setActor(e.target.value)} className="w-36" />
          </label>
          <Button variant="secondary" onClick={() => setPaused((prev) => !prev)} title={t("pauseMonitoring")}>
            {paused ? <Play size={14} className="mr-1" /> : <Pause size={14} className="mr-1" />}
            {paused ? t("resumeMonitoring") : t("pauseMonitoring")}
          </Button>
          <Button variant={safeMode ? "default" : "outline"} onClick={() => setSafeMode((prev) => !prev)}>
            {t("safeModeLabel")}: {safeMode ? t("onLabel") : t("offLabel")}
          </Button>
        </div>
      </header>

      {banner ? (
        <div className="fixed bottom-4 right-4 z-50 max-w-sm">
          <div className={`rounded-md border px-3 py-2 text-sm shadow-lg ${bannerClass}`}>
            <div className="flex items-start justify-between gap-3">
              <div>{banner.message}</div>
              <button
                type="button"
                className="rounded p-1 text-current/80 hover:bg-black/5 hover:text-current"
                onClick={() => setBanner(null)}
                aria-label={t("closeNotification")}
              >
                <X size={14} />
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {SHOW_TECH_TRACE ? (
        <Card className="mb-4">
          <CardHeader>
            <CardTitle>{t("endpointsMapTitle")}</CardTitle>
          </CardHeader>
          <CardContent>
            <Table>
              <THead>
                <TR>
                  <TH>{t("sectionLabel")}</TH>
                  <TH>{t("internalEndpointLabel")}</TH>
                  <TH>{t("upstreamEndpointLabel")}</TH>
                </TR>
              </THead>
              <TBody>
                {endpointMap.map((entry) => (
                  <TR key={entry.section}>
                    <TD className="font-medium">{entry.section}</TD>
                    <TD>
                      <code>{entry.internal}</code>
                    </TD>
                    <TD>
                      {entry.upstream.map((item) => (
                        <div key={item}>
                          <code>{item}</code>
                        </div>
                      ))}
                    </TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          </CardContent>
        </Card>
      ) : null}

      <section className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <div className="flex flex-col gap-4">
          <Card className="order-2">
            <CardHeader>
              <CardTitle>{t("cobStatusTitle")}</CardTitle>
              <div className="flex items-center gap-2">
                <Badge variant="default">
                  {statusMetrics.length} {t("servicesCount")}
                </Badge>
                {cobQuery.isFetching ? <Loader2 size={16} className="animate-spin text-muted-foreground" /> : null}
                <Button variant="secondary" onClick={() => cobQuery.refetch()} disabled={cobQuery.isFetching}>
                  <RefreshCcw size={14} className="mr-1" />
                  {t("refresh")}
                </Button>
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex items-center justify-between">
                <Badge variant={cobQuery.data?.inProgress ? "warning" : "success"}>
                  {cobQuery.data?.inProgress ? t("statusInProgress") : t("statusIdle")}
                </Badge>
                <div className="text-sm text-muted-foreground">
                  {t("updatedAt")}: {formatDateTime(cobQuery.data?.updatedAt)}
                </div>
              </div>
              <div className="grid grid-cols-1 gap-3 text-sm md:grid-cols-3">
                <div className="rounded-md border border-border bg-white px-3 py-2">
                  <div className="text-xs uppercase text-muted-foreground">{t("globalPercent")}</div>
                  <div className="mt-1 text-xl font-semibold">{Math.round(cobQuery.data?.globalPercentage ?? 0)}%</div>
                </div>
                <div className="rounded-md border border-border bg-white px-3 py-2">
                  <div className="text-xs uppercase text-muted-foreground">{t("activeServices")}</div>
                  <div className="mt-1 text-xl font-semibold">
                    {runningCobServices}/{statusMetrics.length}
                  </div>
                </div>
                <div className="rounded-md border border-border bg-white px-3 py-2">
                  <div className="text-xs uppercase text-muted-foreground">{t("sourceDateTime")}</div>
                  <div className="mt-1 text-sm font-semibold">{cobQuery.data?.sourceDateTime ?? "N/A"}</div>
                </div>
              </div>
              <Progress value={cobQuery.data?.globalPercentage ?? 0} />
              <div className="space-y-2">
                {statusMetrics.length === 0 ? (
                  <div className="rounded-md border border-border bg-white px-3 py-2 text-sm text-muted-foreground">
                    {t("noCobData")}
                  </div>
                ) : (
                  statusMetrics.map((row) => (
                    <div key={row.service} className="rounded-lg border border-border bg-white p-3">
                      <div className="flex items-center justify-between gap-2">
                        <div className="text-sm font-semibold">{row.service}</div>
                        <Badge variant={parseNumeric(row.percentage) > 0 ? "warning" : "default"}>
                          {row.percentage}%
                        </Badge>
                      </div>
                      <div className="mt-2">
                        <Progress value={parseNumeric(row.percentage)} />
                      </div>
                      <div className="mt-2 grid grid-cols-2 gap-2 text-xs md:grid-cols-4">
                        <div className="rounded border border-border px-2 py-1">
                          <div className="text-[10px] text-muted-foreground">{t("complete")}</div>
                          <div className="font-semibold">{row.Complete}</div>
                        </div>
                        <div className="rounded border border-border px-2 py-1">
                          <div className="text-[10px] text-muted-foreground">{t("percentage")}</div>
                          <div className="font-semibold">{row.percentage}</div>
                        </div>
                        <div className="rounded border border-border px-2 py-1">
                          <div className="text-[10px] text-muted-foreground">{t("progress")}</div>
                          <div className="font-semibold">{row.progress}</div>
                        </div>
                        <div className="rounded border border-border px-2 py-1">
                          <div className="text-[10px] text-muted-foreground">{t("maximum")}</div>
                          <div className="font-semibold">{row.maximum}</div>
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>
              {renderTrace(t("traceCobTitle"), cobTrace, cobQuery.data)}
            </CardContent>
          </Card>

          <Card className="order-3">
            <CardHeader>
              <CardTitle>{t("cobStagesTitle")}</CardTitle>
              <div className="flex items-center gap-2">
                <Badge variant="default">
                  {stageMetrics.length} {t("stagesCount")}
                </Badge>
                <div className="text-sm text-muted-foreground">
                  {t("updatedAt")}: {formatDateTime(cobQuery.data?.updatedAt)}
                </div>
                <Button variant="secondary" onClick={() => cobQuery.refetch()} disabled={cobQuery.isFetching}>
                  <RefreshCcw size={14} className="mr-1" />
                  {t("refresh")}
                </Button>
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="rounded-md border border-border bg-white px-3 py-2 text-sm">
                {t("stageCompleted")}:{" "}
                <span className="font-semibold">
                  {completedStages}/{stageMetrics.length}
                </span>
              </div>
              <div className="space-y-2">
                {stageMetrics.length === 0 ? (
                  <div className="rounded-md border border-border bg-white px-3 py-2 text-sm text-muted-foreground">
                    {t("noStagesData")}
                  </div>
                ) : (
                  stageMetrics.map((stage) => (
                    <div key={stage.closeOfBusinessStage} className="rounded-lg border border-border bg-white p-3">
                      <div className="flex items-center justify-between gap-2">
                        <div className="text-sm font-semibold">{stage.closeOfBusinessStage}</div>
                        <Badge
                          variant={
                            stage.currentStatus.toLowerCase() === "completed"
                              ? "success"
                              : stage.currentStatus.toLowerCase() === "pending"
                                ? "default"
                                : "warning"
                          }
                        >
                          {stage.currentStatus}
                        </Badge>
                      </div>
                      <div className="mt-2 flex items-center gap-3">
                        <Progress value={parseNumeric(stage.completionPercentage)} className="flex-1" />
                        <div className="w-12 text-right text-sm font-semibold">{stage.completionPercentage}%</div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </CardContent>
          </Card>

          <Card className="order-1">
            <CardHeader>
              <CardTitle>{t("datesTitle")}</CardTitle>
              <div className="flex items-center gap-2">
                <div className="text-sm text-muted-foreground">
                  {t("updatedAt")}: {formatDateTime(datesDisplay?.updatedAt)}
                </div>
                <Button
                  variant="secondary"
                  onClick={() => datesQuery.refetch()}
                  disabled={!isCompanyIdReady || datesQuery.isFetching}
                >
                  <RefreshCcw size={14} className="mr-1" />
                  {t("refresh")}
                </Button>
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              {datesQuery.isError ? (
                <div className="rounded-md border border-danger/40 bg-danger/10 px-3 py-2 text-sm text-danger">
                  {extractErrorMessage(datesQuery.error)}
                  {SHOW_TECH_TRACE && extractErrorDetails(datesQuery.error) ? (
                    <details className="mt-2">
                      <summary className="cursor-pointer text-xs">{t("techDetail")}</summary>
                      <pre className="mt-1 max-h-40 overflow-auto text-xs text-danger/90">
                        {stringifyUnknown(extractErrorDetails(datesQuery.error))}
                      </pre>
                    </details>
                  ) : null}
                </div>
              ) : null}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <label className="text-xs font-medium">
                  {t("companyCatalogLabel")}
                  <Select value={companyId} onChange={(e) => setCompanyId(e.target.value)}>
                    {companyCatalog.map((company) => (
                      <option key={company} value={company}>
                        {company}
                      </option>
                    ))}
                  </Select>
                </label>
                <div className="rounded-md border border-border bg-white px-3 py-2">
                  <div className="text-xs uppercase text-muted-foreground">{t("todayLabel")}</div>
                  <div className="mt-1 text-base font-semibold">
                    {safeDateForDisplay(datesDisplay?.currentWorkingDate)}
                  </div>
                </div>
                <div className="rounded-md border border-border bg-white px-3 py-2">
                  <div className="text-xs uppercase text-muted-foreground">{t("lastWorkingDateLabel")}</div>
                  <div className="mt-1 text-base font-semibold">
                    {safeDateForDisplay(datesDisplay?.lastWorkingDate)}
                  </div>
                </div>
              </div>
              {!isCompanyIdReady ? (
                <div className="text-xs text-warning">
                  {t("companyLengthWarning").replace("{length}", String(COMPANY_ID_LENGTH))}
                </div>
              ) : null}
              <details className="rounded-md border border-border bg-white px-3 py-2">
                <summary className="cursor-pointer text-sm font-medium">{t("adminCompanyCatalogTitle")}</summary>
                <div className="mt-2 space-y-2">
                  <Textarea value={companyCatalogDraft} onChange={(e) => setCompanyCatalogDraft(e.target.value)} />
                  <Button variant="secondary" onClick={saveCompanyCatalog} disabled={savingCompanyCatalog}>
                    {savingCompanyCatalog ? t("saving") : t("saveCompanyCatalog")}
                  </Button>
                </div>
              </details>
              {renderTrace(t("traceDatesTitle"), datesTrace, datesQuery.data)}
            </CardContent>
          </Card>
        </div>

        <div className="space-y-4">
          <Card>
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <CardTitle>{t("errorsTitle")}</CardTitle>
                <div className="flex items-center gap-2">
                  <div className="text-xs text-muted-foreground">
                    {t("updatedAt")}: {formatDateTime(errorsUpdatedAt)}
                  </div>
                  <Badge variant={selectedErrors.length > 0 ? "warning" : "default"}>
                    {t("selectedCount").replace("{count}", String(selectedErrors.length))}
                  </Badge>
                </div>
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                <label className="text-xs font-medium">
                  {t("companyCatalogLabel")}
                  <Select value={companyId} onChange={(e) => setCompanyId(e.target.value)}>
                    {companyCatalog.map((company) => (
                      <option key={company} value={company}>
                        {company}
                      </option>
                    ))}
                  </Select>
                </label>
                <label className="text-xs font-medium">
                  {t("businessClosureDateLabel")}
                  <Input
                    value={businessClosureDate}
                    onChange={(e) => setBusinessClosureDate(e.target.value)}
                    placeholder="YYYY-MM-DD / YYYYMMDD"
                  />
                </label>
                <label className="text-xs font-medium">
                  {t("dateResolvedLabel")}
                  <Input
                    value={dateResolved}
                    onChange={(e) => setDateResolved(e.target.value)}
                    placeholder="YYYY-MM-DD / YYYYMMDD"
                  />
                </label>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button onClick={() => errorsQuery.refetch()} disabled={errorsQuery.isFetching || !isCompanyIdReady}>
                  {errorsQuery.isFetching ? <Loader2 size={14} className="mr-1 animate-spin" /> : null}
                  {t("queryErrors")}
                </Button>
                <Button
                  variant="danger"
                  onClick={() => openConfirm("resolve-errors")}
                  disabled={selectedErrors.length === 0 || !normalizeDate(dateResolved)}
                >
                  {t("markDateResolved")}
                </Button>
              </div>
              {allErrorRowsResolved ? (
                <div className="rounded-md border border-success/40 bg-success/10 px-3 py-2 text-sm text-success">
                  {t("allResolvedMessage")}
                </div>
              ) : null}
              <Table>
                <THead>
                  <TR>
                    <TH></TH>
                    <TH>{t("errorDetailIdColumn")}</TH>
                    <TH>{t("applicationIdColumn")}</TH>
                    <TH>{t("errorMessageColumn")}</TH>
                    <TH>{t("businessClosureDateColumn")}</TH>
                    <TH>{t("dateResolvedColumn")}</TH>
                    <TH>{t("isFixRequiredColumn")}</TH>
                    <TH>{t("detailKeyColumn")}</TH>
                    {showDebugColumn ? <TH>{t("debugLabel")}</TH> : null}
                  </TR>
                </THead>
                <TBody>
                  {errorsQuery.data?.items.length ? (
                    errorsQuery.data.items.map((item, index) => {
                      const groupState = errorResolutionByRootId[item.rootErrorDetailId];
                      const groupHasPending = groupState?.hasPending ?? true;
                      const groupAllResolved = groupState?.allResolved ?? false;
                      const canSelect =
                        item.isPrimaryRow &&
                        groupHasPending &&
                        isSelectableErrorDetailId(item.rootErrorDetailId, normalizedCompanyId);
                      const rowKey = `${item.rootErrorDetailId}-${item.detailKey ?? "no-detail-key"}-${index}`;
                      const rowIsResolved = hasResolvedDate(item.dateResolved);
                      return (
                        <TR key={rowKey} className={rowIsResolved ? "bg-success/10" : undefined}>
                          <TD>
                            {item.isPrimaryRow ? (
                              <input
                                type="checkbox"
                                checked={selectedErrors.includes(item.rootErrorDetailId)}
                                onChange={() => toggleErrorSelection(item.rootErrorDetailId)}
                                disabled={!canSelect}
                                title={
                                  canSelect
                                    ? t("selectable")
                                    : !isSelectableErrorDetailId(item.rootErrorDetailId, normalizedCompanyId)
                                      ? t("notSelectableByCompany")
                                      : !groupHasPending
                                        ? t("notSelectableResolved")
                                        : t("notSelectable")
                                }
                              />
                            ) : null}
                          </TD>
                          <TD className={`font-medium ${groupAllResolved ? "text-success" : ""}`}>
                            {item.errorDetailId || ""}
                          </TD>
                          <TD>{item.applicationId ?? "N/A"}</TD>
                          <TD className="max-w-[340px]">{item.errorMessage ?? "N/A"}</TD>
                          <TD>{safeDateForDisplay(item.businessClosureDate)}</TD>
                          <TD>{item.dateResolved ? formatDateTime(item.dateResolved) : "N/A"}</TD>
                          <TD>{String(item.isFixRequired ?? "N/A")}</TD>
                          <TD>{item.detailKey ?? "N/A"}</TD>
                          {showDebugColumn ? (
                            <TD>
                              <details>
                                <summary className="cursor-pointer text-xs text-muted-foreground">
                                  {t("unknownFields")}
                                </summary>
                                <pre className="max-w-64 overflow-auto text-xs">
                                  {stringifyUnknown(item.raw)}
                                </pre>
                              </details>
                            </TD>
                          ) : null}
                        </TR>
                      );
                    })
                  ) : (
                    <TR>
                      <TD colSpan={showDebugColumn ? 9 : 8} className="text-muted-foreground">
                        {errorsQuery.isFetched ? t("noErrorsCurrentQuery") : t("runQuery")}
                      </TD>
                    </TR>
                  )}
                </TBody>
              </Table>
              {renderTrace(t("traceErrorsQueryTitle"), errorsTrace, errorsQuery.data)}
              {renderTrace(
                t("traceErrorsResolveTitle"),
                resolveErrorsTrace,
                lastErrorsResolveResult
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <CardTitle>{t("nauTitle")}</CardTitle>
                <div className="flex items-center gap-2">
                  <div className="text-xs text-muted-foreground">
                    {t("updatedAt")}: {formatDateTime(nauUpdatedAt)}
                  </div>
                  <Badge variant="default">
                    {t("totalSizeLabel")}: {nauTotalSize}
                  </Badge>
                </div>
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex flex-wrap items-end gap-2 text-sm">
                <Button onClick={() => nauQuery.refetch()}>
                  <RefreshCcw size={14} className="mr-1" />
                  {t("queryNau")}
                </Button>
                <Button
                  variant="danger"
                  onClick={() => openConfirm("process-nau")}
                  disabled={selectedNauIds.length === 0}
                >
                  {t("processSelectedOfs")}
                </Button>
                <label className="text-xs font-medium">
                  {t("statusFilter")}
                  <Select
                    value={nauStatusFilter}
                    onChange={(e) => setNauStatusFilter(e.target.value as "ALL" | "INAU" | "IHLD" | "OTROS")}
                  >
                    <option value="ALL">{t("allOption")}</option>
                    <option value="INAU">{t("statusInau")}</option>
                    <option value="IHLD">{t("statusIhld")}</option>
                    <option value="OTROS">{t("othersOption")}</option>
                  </Select>
                </label>
              </div>
              <Table>
                <THead>
                  <TR>
                    <TH></TH>
                    <TH>{t("arrangementIdColumn")}</TH>
                    <TH>{t("inputterColumn")}</TH>
                    <TH>{t("dateColumn")}</TH>
                    <TH>{t("arrangementActivityColumn")}</TH>
                    <TH>{t("activityNameColumn")}</TH>
                    <TH>{t("statusColumnLabel")}</TH>
                    {showDebugColumn ? <TH>{t("debugLabel")}</TH> : null}
                  </TR>
                </THead>
                <TBody>
                  {pagedNauItems.length > 0 ? (
                    pagedNauItems.map((item) => {
                      const key = item.arrangementActivity || item.id;
                      return (
                        <TR key={item.id}>
                          <TD>
                            <input
                              type="checkbox"
                              checked={selectedNauIds.includes(key)}
                              onChange={() => toggleNauSelection(key)}
                            />
                          </TD>
                          <TD>{item.arrangementId ?? "N/A"}</TD>
                          <TD>{item.inputter ?? "N/A"}</TD>
                          <TD>{item.date ?? "N/A"}</TD>
                          <TD>{item.arrangementActivity ?? "N/A"}</TD>
                          <TD>{item.activityName ?? "N/A"}</TD>
                          <TD>{item.status ?? "N/A"}</TD>
                          {showDebugColumn ? (
                            <TD>
                              <details>
                                <summary className="cursor-pointer text-xs text-muted-foreground">
                                  {t("unknownFields")}
                                </summary>
                                <pre className="max-w-64 overflow-auto text-xs">
                                  {stringifyUnknown(item.raw)}
                                </pre>
                              </details>
                            </TD>
                          ) : null}
                        </TR>
                      );
                    })
                  ) : (
                    <TR>
                      <TD colSpan={showDebugColumn ? 8 : 7} className="text-muted-foreground">
                        {nauQuery.isFetched
                          ? t("noNauForFilter")
                          : t("runQuery")}
                      </TD>
                    </TR>
                  )}
                </TBody>
              </Table>
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                <div>
                  {t("pageLabel")} {nauSafePage} {t("ofLabel")} {nauTotalPages} | {t("showingLabel")}{" "}
                  {pagedNauItems.length} {t("ofLabel")} {filteredNauItems.length} ({t("totalSizeLabel")}: {nauTotalSize} |{" "}
                  {t("loadedLabel")}: {nauItems.length})
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    variant="secondary"
                    onClick={() => setNauPage((prev) => Math.max(prev - 1, 1))}
                    disabled={nauSafePage <= 1}
                  >
                    {t("previous")}
                  </Button>
                  <Button
                    variant="secondary"
                    onClick={() => setNauPage((prev) => Math.min(prev + 1, nauTotalPages))}
                    disabled={nauSafePage >= nauTotalPages}
                  >
                    {t("next")}
                  </Button>
                </div>
              </div>
              {renderTrace(t("traceNauQueryTitle"), nauTrace, nauQuery.data)}
              {renderTrace(t("traceNauOfsTitle"), nauProcessTrace, lastNauProcessResult)}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <CardTitle>
                  {t("agentStatusTitle")}: {agentStatusEnquiry}
                </CardTitle>
                <div className="text-xs text-muted-foreground">
                  {t("updatedAt")}: {formatDateTime(agentStatusUpdatedAt)}
                </div>
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex items-center gap-2">
                <Button onClick={() => agentStatusQuery.refetch()} disabled={agentStatusQuery.isFetching}>
                  {agentStatusQuery.isFetching ? <Loader2 size={14} className="mr-1 animate-spin" /> : null}
                  <RefreshCcw size={14} className="mr-1" />
                  {t("queryAgentStatus")}
                </Button>
              </div>
              {agentStatusQuery.isError ? (
                <div className="rounded-md border border-danger/40 bg-danger/10 px-3 py-2 text-sm text-danger">
                  {extractErrorMessage(agentStatusQuery.error)}
                  {SHOW_TECH_TRACE && extractErrorDetails(agentStatusQuery.error) ? (
                    <details className="mt-2">
                      <summary className="cursor-pointer text-xs">{t("techDetail")}</summary>
                      <pre className="mt-1 max-h-40 overflow-auto text-xs text-danger/90">
                        {stringifyUnknown(extractErrorDetails(agentStatusQuery.error))}
                      </pre>
                    </details>
                  ) : null}
                </div>
              ) : null}
              <Table className="min-w-[980px]">
                <THead>
                  <TR>
                    <TH>{t("currentServiceColumn")}</TH>
                    <TH>{t("lastMessageColumn")}</TH>
                    <TH>{t("lastContactColumn")}</TH>
                  </TR>
                </THead>
                <TBody>
                  {pagedAgentStatusItems.length > 0 ? (
                    pagedAgentStatusItems.map((item) => (
                      <TR key={item.id}>
                        <TD title={item.currentService ?? ""}>
                          {truncateForCell(item.currentService, AGENT_STATUS_MAX_CURRENT_SERVICE)}
                        </TD>
                        <TD title={item.lastMessage ?? ""}>
                          {truncateForCell(item.lastMessage, AGENT_STATUS_MAX_LAST_MESSAGE)}
                        </TD>
                        <TD title={item.lastContact ?? ""}>
                          {truncateForCell(item.lastContact, AGENT_STATUS_MAX_LAST_CONTACT)}
                        </TD>
                      </TR>
                    ))
                  ) : (
                    <TR>
                      <TD colSpan={3} className="text-muted-foreground">
                        {agentStatusQuery.isFetched ? t("noAgentStatusRows") : t("runQuery")}
                      </TD>
                    </TR>
                  )}
                </TBody>
              </Table>
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                <div>
                  {t("pageLabel")} {agentStatusSafePage} {t("ofLabel")} {agentStatusTotalPages} | {t("showingLabel")}{" "}
                  {pagedAgentStatusItems.length} {t("ofLabel")} {agentStatusItems.length}
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    variant="secondary"
                    onClick={() => setAgentStatusPage((prev) => Math.max(prev - 1, 1))}
                    disabled={agentStatusSafePage <= 1}
                  >
                    {t("previous")}
                  </Button>
                  <Button
                    variant="secondary"
                    onClick={() =>
                      setAgentStatusPage((prev) => Math.min(prev + 1, agentStatusTotalPages))
                    }
                    disabled={agentStatusSafePage >= agentStatusTotalPages}
                  >
                    {t("next")}
                  </Button>
                </div>
              </div>
              {renderTrace(
                `${t("traceAgentStatusTitle")}: ${agentStatusEnquiry}`,
                agentStatusTrace,
                agentStatusQuery.data
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <CardTitle>{t("tsaTitle")}</CardTitle>
                <div className="flex items-center gap-2">
                  <div className="text-xs text-muted-foreground">
                    {t("updatedAt")}: {formatDateTime(tsaStatusData?.updatedAt)}
                  </div>
                  <Badge variant="default">{activeServiceId || t("noServiceId")}</Badge>
                </div>
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
                <label className="text-xs font-medium">
                  {t("modeLabel")}
                  <Select value={tsaMode} onChange={(e) => setTsaMode(e.target.value as "manual" | "catalog")}>
                    <option value="manual">{t("manualLabel")}</option>
                    <option value="catalog">{t("catalogLabel")}</option>
                  </Select>
                </label>
                {tsaMode === "manual" ? (
                  <label className="text-xs font-medium md:col-span-3">
                    {t("serviceIdLabel")}
                    <Input value={manualServiceId} onChange={(e) => setManualServiceId(e.target.value)} />
                  </label>
                ) : (
                  <label className="text-xs font-medium md:col-span-3">
                    {t("serviceIdCatalogLabel")}
                    <Select value={catalogServiceId} onChange={(e) => setCatalogServiceId(e.target.value)}>
                      {catalogServices.map((service) => (
                        <option key={service} value={service}>
                          {service}
                        </option>
                      ))}
                    </Select>
                  </label>
                )}
              </div>

              <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
                <label className="text-xs font-medium">
                  {t("operationLabel")}
                  <Select value={tsaOperation} onChange={(e) => setTsaOperation(e.target.value as TsaOperation)}>
                    <option value="START">{t("startLabel")}</option>
                    <option value="STOP">{t("stopLabel")}</option>
                    <option value="AUTO">{t("autoLabel")}</option>
                  </Select>
                </label>
                <div className="flex items-end gap-2 md:col-span-3">
                  <Button
                    className="flex-1"
                    onClick={() => openConfirm("operate-tsa")}
                    disabled={activeServiceId.trim().length === 0}
                  >
                    {t("execute")}
                  </Button>
                  <Button
                    variant="secondary"
                    className="flex-1"
                    onClick={() => tsaStatusQuery.refetch()}
                    disabled={activeServiceId.trim().length === 0 || tsaStatusQuery.isFetching}
                  >
                    {t("statusButton")}
                  </Button>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                <Button className={SKY_ACTION_BUTTON_CLASS} onClick={() => openConfirm("execute-tafjee")}>
                  {t("executeServletButton")}
                </Button>
                <Button
                  className={SKY_ACTION_BUTTON_CLASS}
                  onClick={() => {
                    setSelectedDbtoolsPreset("error");
                    openConfirm("dbtools-command");
                  }}
                >
                  {t("dbtoolsClearErrorButton")}
                </Button>
                <Button
                  className={SKY_ACTION_BUTTON_CLASS}
                  onClick={() => {
                    setSelectedDbtoolsPreset("tsaStatus");
                    openConfirm("dbtools-command");
                  }}
                >
                  {t("dbtoolsClearTsaStatusButton")}
                </Button>
                <Button
                  className={SKY_ACTION_BUTTON_CLASS}
                  onClick={() => {
                    setSelectedDbtoolsPreset("batch");
                    openConfirm("dbtools-command");
                  }}
                >
                  {t("dbtoolsClearBatchButton")}
                </Button>
                <Button
                  className={SKY_ACTION_BUTTON_CLASS}
                  onClick={() => {
                    setSelectedDbtoolsPreset("tsaRunning");
                    openConfirm("dbtools-command");
                  }}
                >
                  {t("dbtoolsClearTsaRunningButton")}
                </Button>
                <Button
                  className={SKY_ACTION_BUTTON_CLASS}
                  onClick={() => {
                    setSelectedDbtoolsPreset("elastic");
                    openConfirm("dbtools-command");
                  }}
                >
                  {t("dbtoolsClearElasticButton")}
                </Button>
              </div>

              <div className="rounded-md border border-border bg-white p-3 text-sm">
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <div className="font-medium">{t("executeServletResultTitle")}</div>
                  <div className="text-xs text-muted-foreground">
                    {t("updatedAt")}: {formatDateTime(tafjeeExecuteUpdatedAt)}
                  </div>
                </div>
                {tafjeeExecuteMessage ? (
                  <div className="rounded-md border border-border bg-muted/30 px-2 py-1 text-xs">
                    {tafjeeExecuteMessage}
                  </div>
                ) : (
                  <div className="text-xs text-muted-foreground">{t("traceUnavailable")}</div>
                )}
              </div>

              <div className="rounded-md border border-border bg-white p-3 text-sm">
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <div className="font-medium">{t("dbtoolsResultTitle")}</div>
                  <div className="text-xs text-muted-foreground">
                    {t("updatedAt")}: {formatDateTime(dbtoolsUpdatedAt)}
                  </div>
                </div>
                {dbtoolsMessage ? (
                  <div className="rounded-md border border-border bg-muted/30 px-2 py-1 text-xs">
                    {dbtoolsMessage}
                  </div>
                ) : (
                  <div className="text-xs text-muted-foreground">{t("traceUnavailable")}</div>
                )}
              </div>

              <details className="rounded-md border border-border bg-white px-3 py-2">
                <summary className="cursor-pointer text-sm font-medium">{t("adminCatalogTitle")}</summary>
                <div className="mt-2 space-y-2">
                  <Textarea value={catalogDraft} onChange={(e) => setCatalogDraft(e.target.value)} />
                  <Button variant="secondary" onClick={saveCatalog} disabled={savingServiceCatalog}>
                    {savingServiceCatalog ? t("saving") : t("saveCatalog")}
                  </Button>
                </div>
              </details>

              <div className="rounded-md border border-border bg-white p-3">
                <div className="mb-2 flex items-center gap-2 text-sm font-medium">
                  <Activity size={16} />
                  {t("liveStatusTitle")}
                </div>
                {tsaStatusData?.existsInTransact === false ? (
                  <div className="mb-3 rounded-md border border-danger/40 bg-danger/10 px-3 py-2 text-sm text-danger">
                    {tsaStatusData.message ?? t("recordMissingInTransact")}
                  </div>
                ) : null}
                <Table>
                  <THead>
                    <TR>
                      <TH>{t("serviceIdColumn")}</TH>
                      <TH>{t("serviceControlColumn")}</TH>
                      <TH>{t("workloadProfileIdColumn")}</TH>
                    </TR>
                  </THead>
                  <TBody>
                    <TR>
                      <TD>{tsaStatusData?.serviceId ?? activeServiceId ?? "N/A"}</TD>
                      <TD>{tsaStatusData?.serviceControl ?? "N/A"}</TD>
                      <TD>{tsaStatusData?.workloadProfileId ?? "N/A"}</TD>
                    </TR>
                  </TBody>
                </Table>
                {SHOW_TECH_TRACE ? (
                  <pre className="mt-3 max-h-56 overflow-auto text-xs text-muted-foreground">
                    {stringifyUnknown(toUnknownRecord(tsaStatusQuery.data))}
                  </pre>
                ) : null}
              </div>
              {renderTrace(t("traceTsaStatusTitle"), tsaStatusTrace, tsaStatusQuery.data)}
              {renderTrace(t("traceTsaExecuteTitle"), tsaOperateTrace, lastTsaOperateResult)}
              {renderTrace(t("traceTafjeeExecuteTitle"), tafjeeExecuteTrace, lastTafjeeExecuteResult)}
              {renderTrace(t("traceDbtoolsCommandTitle"), dbtoolsTrace, lastDbtoolsResult)}
            </CardContent>
          </Card>
        </div>
      </section>

      <section className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>{t("auditTitle")}</CardTitle>
            <div className="flex items-center gap-2">
              <Select value={auditFilter} onChange={(e) => setAuditFilter(e.target.value as AuditDomain | "ALL")}>
                <option value="ALL">{t("auditFilterAll")}</option>
                <option value="COB">{t("auditFilterCob")}</option>
                <option value="ERRORS">{t("auditFilterErrors")}</option>
                <option value="NAU">{t("auditFilterNau")}</option>
                <option value="TSA">{t("auditFilterTsa")}</option>
                <option value="HEALTH">{t("auditFilterHealth")}</option>
              </Select>
              <Button variant="secondary" onClick={exportAudit}>
                <Download size={14} className="mr-1" />
                {t("exportJson")}
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            <div className="max-h-80 space-y-2 overflow-auto pr-1">
              {auditQuery.data?.entries.length ? (
                auditQuery.data.entries.map((entry) => {
                  const item = entry as {
                    id?: string;
                    domain?: string;
                    action?: string;
                    target?: string;
                    actor?: string;
                    comment?: string;
                    status?: number;
                    createdAt?: string;
                    request?: UnknownRecord;
                    response?: UnknownRecord;
                  };
                  const isError = (item.status ?? 200) >= 400;
                  const requestEndpoint =
                    item.request &&
                    typeof item.request === "object" &&
                    "endpoint" in item.request &&
                    item.request.endpoint &&
                    typeof item.request.endpoint === "object"
                      ? (item.request.endpoint as { method?: string; path?: string; url?: string })
                      : null;
                  return (
                    <div key={item.id} className="rounded-md border border-border bg-white px-3 py-2 text-sm">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          {isError ? (
                            <AlertTriangle size={14} className="text-danger" />
                          ) : (
                            <CheckCircle2 size={14} className="text-success" />
                          )}
                          <span className="font-medium">{item.action}</span>
                          <Badge variant="default">{item.domain}</Badge>
                        </div>
                        <div className="text-xs text-muted-foreground">{formatDateTime(item.createdAt)}</div>
                      </div>
                      <div className="mt-1 text-xs text-muted-foreground">
                        {t("targetLabel")}: {item.target} | {t("actorLabel")}: {item.actor} | {t("statusLabel")}:{" "}
                        {item.status}
                      </div>
                      <div className="mt-1 text-xs">{item.comment}</div>
                      <details className="mt-2 rounded-md border border-border bg-muted/20 px-2 py-1">
                        <summary className="cursor-pointer text-xs text-muted-foreground">
                          {t("viewRequestResponse")}
                        </summary>
                        <div className="mt-2 space-y-2 text-xs">
                          {requestEndpoint ? (
                            <div className="rounded border border-border bg-white px-2 py-1">
                              {t("endpointLabel")}: {requestEndpoint.method ?? "N/A"} {requestEndpoint.path ?? "N/A"}
                              {requestEndpoint.url ? ` (${requestEndpoint.url})` : ""}
                            </div>
                          ) : null}
                          <div>
                            <div className="font-medium">{t("requestLabel")}</div>
                            <pre className="max-h-32 overflow-auto rounded border border-border bg-white p-2">
                              {stringifyUnknown(item.request ?? {})}
                            </pre>
                          </div>
                          <div>
                            <div className="font-medium">{t("responseLabel")}</div>
                            <pre className="max-h-32 overflow-auto rounded border border-border bg-white p-2">
                              {stringifyUnknown(item.response ?? {})}
                            </pre>
                          </div>
                        </div>
                      </details>
                    </div>
                  );
                })
              ) : (
                <div className="text-sm text-muted-foreground">{t("noAuditEvents")}</div>
              )}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>{t("healthTitle")}</CardTitle>
            <Button variant="secondary" onClick={() => healthQuery.refetch()}>
              <RefreshCcw size={14} className="mr-1" />
              {t("pingEndpoints")}
            </Button>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="text-sm text-muted-foreground">
              {t("authModeLabel")}: <span className="font-medium">{healthQuery.data?.authMode ?? "N/A"}</span> |{" "}
              {t("checkedAtLabel")}:{" "}
              {formatDateTime(healthQuery.data?.checkedAt)}
            </div>
            <Table>
              <THead>
                <TR>
                  <TH>{t("healthCheckColumn")}</TH>
                  {SHOW_TECH_TRACE ? <TH>{t("endpointColumn")}</TH> : null}
                  <TH>{t("statusColumn")}</TH>
                  <TH>{t("latencyColumn")}</TH>
                  <TH>{t("messageColumn")}</TH>
                </TR>
              </THead>
              <TBody>
                {healthQuery.data?.endpoints?.length ? (
                  healthQuery.data.endpoints.map((endpoint) => (
                    <TR key={endpoint.name}>
                      <TD>{resolveHealthCheckLabel(endpoint.name)}</TD>
                      {SHOW_TECH_TRACE ? (
                        <TD className="max-w-[620px]">
                          <code>{endpoint.name}</code>
                        </TD>
                      ) : null}
                      <TD>
                        <Badge variant={endpoint.ok ? "success" : "danger"}>
                          {endpoint.ok ? t("okLabel") : t("failLabel")} ({endpoint.status})
                        </Badge>
                      </TD>
                      <TD>{endpoint.latencyMs} ms</TD>
                      <TD>{endpoint.message}</TD>
                    </TR>
                  ))
                ) : (
                  <TR>
                    <TD colSpan={SHOW_TECH_TRACE ? 5 : 4} className="text-muted-foreground">
                      {t("noHealthResults")}
                    </TD>
                  </TR>
                )}
              </TBody>
            </Table>
            {renderTrace(t("traceHealthTitle"), healthTrace, healthQuery.data)}
          </CardContent>
        </Card>
      </section>

      <Modal
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        onConfirm={runConfirmAction}
        title={t("confirmActionTitle")}
        description={t("confirmActionDesc")}
        confirmLabel={mutationBusy ? t("processing") : t("confirm")}
        confirmDisabled={confirmDisabled}
        danger
      >
        <div className="space-y-2 text-sm">
          <div className="rounded-md border border-warning/40 bg-warning/10 px-3 py-2 text-warning">
            {t("safeModeLabel")} {safeMode ? t("onLabel") : t("offLabel")}.
            {safeMode ? ` ${t("safeModeReasonRequired")}` : ` ${t("safeModeReasonOptional")}`}
          </div>
          <div className="rounded-md border border-border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
            {confirmAction === "resolve-errors" ? (
              <>
                {t("actionLabel")}: {t("resolveErrorsAction")} | {t("selectedLabel")}: {selectedErrors.length} |{" "}
                dateResolved:{" "}
                {normalizeDateCompact(dateResolved) ?? t("invalidLabel")}
              </>
            ) : null}
            {confirmAction === "process-nau" ? (
              <>
                {t("actionLabel")}: {t("processNauAction")} | {t("selectedAaactLabel")}: {selectedNauIds.length}
              </>
            ) : null}
            {confirmAction === "operate-tsa" ? (
              <>
                {t("actionLabel")}: TSA {tsaOperation} | {t("serviceIdLabel")}: {activeServiceId}
              </>
            ) : null}
            {confirmAction === "execute-tafjee" ? (
              <>
                {t("actionLabel")}: {t("executeServletAction")} | {TAFJEE_FIXED_COMMAND}
              </>
            ) : null}
            {confirmAction === "dbtools-command" ? (
              <>
                {t("actionLabel")}: {t(activeDbtoolsPreset.actionKey)} | {activeDbtoolsPreset.command}
              </>
            ) : null}
          </div>
          <label className="text-xs font-medium">
            {t("reasonCommentLabel")}
            <Textarea
              value={confirmComment}
              onChange={(e) => setConfirmComment(e.target.value)}
              placeholder={t("reasonPlaceholder")}
            />
          </label>
        </div>
      </Modal>
    </main>
  );
}
