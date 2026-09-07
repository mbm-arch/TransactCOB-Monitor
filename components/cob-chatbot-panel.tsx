"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bot, MessageSquarePlus, Send, Trash2 } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select } from "@/components/ui/select";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { apiFetch } from "@/lib/client/fetcher";
import translations from "@/lib/i18n/ui-translations.json";
import { cn } from "@/lib/utils";

type ChatStatus = {
  configured: boolean;
  status: string;
  provider: string;
  sqlModel: string;
  effectiveSqlModel?: string;
  chatModel: string;
  availableChatModels?: string[];
  dbPrompts?: {
    configured: boolean;
    documentCount: number;
    spanishCount: number;
    englishCount: number;
  };
  timeoutMs: number;
};

type AskResponse = {
  mode: "sql" | "knowledge" | "analysis" | "hybrid";
  conversationId: string;
  sql: string;
  notes: string;
  columns: string[];
  rows: Array<Record<string, unknown>>;
  rowCount: number;
  display: "text" | "table";
  text: string;
  sources?: Array<{
    id: string;
    language: "es" | "en";
    title: string;
  }>;
};

type ChatMessage = {
  id?: string;
  role: "user" | "assistant";
  content: string;
  createdAt?: string;
  result?: Pick<AskResponse, "mode" | "columns" | "rows" | "rowCount">;
};

type ChatConversation = {
  id: string;
  title: string;
  filters: Record<string, unknown>;
  lastMessageAt: string | null;
  messageCount?: number;
};

type ConversationsResponse = {
  conversations: ChatConversation[];
};

type ConversationDetailResponse = {
  conversation: ChatConversation;
  messages: ChatMessage[];
};

type SummaryResponse = {
  catalogs: {
    businessDates: string[];
    companyIds: string[];
    batches: string[];
    jobNames: string[];
    reportNames: string[];
    hasJobData: boolean;
    hasReportData: boolean;
  };
};

function asCell(value: unknown): string {
  if (value === null || value === undefined) {
    return "";
  }
  if (typeof value === "object") {
    return JSON.stringify(value);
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

function stringFromFilter(filters: Record<string, unknown>, key: string): string {
  const value = filters[key];
  return typeof value === "string" ? value : "";
}

function datesFromFilter(filters: Record<string, unknown>): string[] {
  const value = filters.compareDates;
  if (Array.isArray(value)) {
    return value.filter((item): item is string => typeof item === "string" && item.trim().length > 0);
  }
  return [];
}

type UiLanguage = "es" | "en";
type TranslationDictionary = typeof translations;
type TranslationKey = keyof TranslationDictionary["es"];

type CobChatbotPanelProps = {
  embedded?: boolean;
  language?: UiLanguage;
};

export function CobChatbotPanel({ embedded = false, language = "es" }: CobChatbotPanelProps) {
  const queryClient = useQueryClient();
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const [question, setQuestion] = useState("");
  const [conversationId, setConversationId] = useState("");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [compareDates, setCompareDates] = useState<string[]>([]);
  const [filters, setFilters] = useState({
    businessDate: "",
    companyId: "",
    serviceName: "",
    jobName: "",
    reportName: "",
    sourceType: ""
  });

  function t(key: TranslationKey): string {
    return translations[language][key] ?? translations.es[key];
  }

  const statusQuery = useQuery({
    queryKey: ["chatbot-status"],
    queryFn: () => apiFetch<ChatStatus>("/api/chatbot/status")
  });
  const queryString = useMemo(() => buildQuery(filters), [filters]);
  const summaryQuery = useQuery({
    queryKey: ["chatbot-post-cob-summary", queryString],
    queryFn: () => apiFetch<SummaryResponse>(`/api/post-cob/summary${queryString}`)
  });
  const allSummaryQuery = useQuery({
    queryKey: ["chatbot-post-cob-summary-all-dates"],
    queryFn: () => apiFetch<SummaryResponse>("/api/post-cob/summary")
  });
  const conversationsQuery = useQuery({
    queryKey: ["chatbot-conversations"],
    queryFn: () => apiFetch<ConversationsResponse>("/api/chatbot/conversations")
  });

  const activeFilters = useMemo(() => {
    const next: Record<string, unknown> = Object.fromEntries(
      Object.entries(filters).filter(([, value]) => value.trim().length > 0)
    );
    if (compareDates.length > 0) {
      next.compareDates = compareDates;
    }
    return next;
  }, [compareDates, filters]);

  const askMutation = useMutation({
    mutationFn: () =>
      apiFetch<AskResponse>("/api/chatbot/ask", {
        method: "POST",
        body: JSON.stringify({
          question,
          conversationId: conversationId || undefined,
          history: messages.map((message) => ({
            role: message.role,
            content: message.content
          })),
          filters: activeFilters
        })
      }),
    onSuccess: (response) => {
      setConversationId(response.conversationId);
      setMessages((current) => [
        ...current,
        {
          role: "user",
          content: question
        },
        {
          role: "assistant",
          content: response.text,
          result: response
        }
      ]);
      setQuestion("");
      void queryClient.invalidateQueries({ queryKey: ["chatbot-conversations"] });
    }
  });

  const loadConversationMutation = useMutation({
    mutationFn: (id: string) => apiFetch<ConversationDetailResponse>(`/api/chatbot/conversations/${id}`),
    onSuccess: (response) => {
      const loadedFilters = response.conversation.filters;
      setConversationId(response.conversation.id);
      setFilters({
        businessDate: stringFromFilter(loadedFilters, "businessDate"),
        companyId: stringFromFilter(loadedFilters, "companyId"),
        serviceName: stringFromFilter(loadedFilters, "serviceName"),
        jobName: stringFromFilter(loadedFilters, "jobName"),
        reportName: stringFromFilter(loadedFilters, "reportName"),
        sourceType: stringFromFilter(loadedFilters, "sourceType")
      });
      setCompareDates(datesFromFilter(loadedFilters));
      setMessages(response.messages);
      setQuestion("");
      askMutation.reset();
    }
  });
  const deleteConversationMutation = useMutation({
    mutationFn: (id: string) =>
      apiFetch<{ deleted: boolean }>(`/api/chatbot/conversations/${id}`, {
        method: "DELETE"
      }),
    onSuccess: () => {
      startNewConversation();
      void queryClient.invalidateQueries({ queryKey: ["chatbot-conversations"] });
    }
  });

  const result = askMutation.data;
  const configured = statusQuery.data?.configured ?? false;
  const catalogs = summaryQuery.data?.catalogs ?? {
    businessDates: [],
    companyIds: [],
    batches: [],
    jobNames: [],
    reportNames: [],
    hasJobData: false,
    hasReportData: false
  };
  const comparisonBusinessDates = allSummaryQuery.data?.catalogs.businessDates ?? catalogs.businessDates;
  const hasCatalogData =
    catalogs.businessDates.length > 0 ||
    catalogs.companyIds.length > 0 ||
    catalogs.batches.length > 0 ||
    catalogs.jobNames.length > 0 ||
    catalogs.reportNames.length > 0;
  const batchFilterDisabled =
    !hasCatalogData || !catalogs.hasJobData || Boolean(filters.reportName) || filters.sourceType === "report-csv";
  const jobFilterDisabled = batchFilterDisabled;
  const reportFilterDisabled =
    !hasCatalogData ||
    !catalogs.hasReportData ||
    Boolean(filters.serviceName) ||
    Boolean(filters.jobName) ||
    filters.sourceType === "job-time-csv";

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ block: "end" });
  }, [messages, result]);

  function resetActiveConversation(): void {
    setConversationId("");
    setMessages([]);
    askMutation.reset();
  }

  function startNewConversation(): void {
    resetActiveConversation();
    setQuestion("");
  }

  function updateFilter(key: keyof typeof filters, value: string): void {
    resetActiveConversation();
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
        } else if (current.sourceType === "job-time-csv" && !next.serviceName) {
          next.sourceType = "";
        }
      }
      if (key === "reportName") {
        next.serviceName = "";
        next.jobName = "";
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
          next.serviceName = "";
          next.jobName = "";
        }
      }
      return next;
    });
  }

  function toggleCompareDate(date: string): void {
    resetActiveConversation();
    setCompareDates((current) =>
      current.includes(date) ? current.filter((item) => item !== date) : [...current, date]
    );
  }

  function loadConversation(id: string): void {
    if (!id) {
      startNewConversation();
      return;
    }
    loadConversationMutation.mutate(id);
  }

  function deleteCurrentConversation(): void {
    if (!conversationId || !window.confirm(t("chatDeleteConversationConfirm"))) {
      return;
    }
    deleteConversationMutation.mutate(conversationId);
  }

  function renderCatalogSelect(
    label: string,
    key: keyof typeof filters,
    options: string[],
    disabled = !hasCatalogData
  ) {
    return (
      <label className="text-xs font-medium">
        <span className="sr-only">{label}</span>
        <Select value={filters[key]} disabled={disabled} onChange={(event) => updateFilter(key, event.target.value)}>
          <option value="">{hasCatalogData ? label : t("commonNoData")}</option>
          {options.map((option) => (
            <option key={option} value={option}>
              {filterOptionLabel(option)}
            </option>
          ))}
        </Select>
      </label>
    );
  }

  function cleanVisibleText(value: string): string {
    return value.replace(/\s*\(BATCH\.STAGE inicia con "([A-Z])"\)/gi, " ($1)");
  }

  const renderResultTable = (tableResult: Pick<AskResponse, "mode" | "columns" | "rows"> | undefined) =>
    tableResult?.mode === "sql" ? (
      <div className="max-h-[620px] min-w-0 overflow-auto">
        <Table className="min-w-[1080px]">
          <THead>
            <TR>
              {tableResult.columns.map((column) => (
                <TH key={column} className="whitespace-nowrap">
                  {column}
                </TH>
              ))}
            </TR>
          </THead>
          <TBody>
            {tableResult.rows.map((row, index) => (
              <TR key={index}>
                {tableResult.columns.map((column) => (
                  <TD key={column} className="whitespace-nowrap">
                    {asCell(row[column])}
                  </TD>
                ))}
              </TR>
            ))}
          </TBody>
        </Table>
      </div>
    ) : null;

  const content = (
    <section
      className={cn(
        "grid grid-cols-1 gap-4",
        embedded ? "xl:grid-cols-[360px_minmax(0,1fr)]" : "xl:grid-cols-[380px_minmax(0,1fr)]"
      )}
    >
        <Card className="min-w-0">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Bot size={18} />
              {t("chatHelpTitle")}
            </CardTitle>
            <Badge variant={configured ? "success" : "warning"}>
              {statusQuery.data?.status ?? t("chatValidating")}
            </Badge>
          </CardHeader>
          <CardContent className="min-w-0 space-y-3">
            <div className="grid grid-cols-[minmax(0,1fr)_auto_auto] gap-2">
                <Select value={conversationId} onChange={(event) => loadConversation(event.target.value)}>
                  <option value="">{t("chatNewConversation")}</option>
                  {(conversationsQuery.data?.conversations ?? []).map((conversation) => (
                    <option key={conversation.id} value={conversation.id}>
                      {conversation.title}
                    </option>
                  ))}
                </Select>
                <Button type="button" variant="outline" onClick={startNewConversation} title={t("chatNewConversationTitle")}>
                  <MessageSquarePlus size={15} />
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={deleteCurrentConversation}
                  disabled={!conversationId || deleteConversationMutation.isPending}
                  title={t("chatDeleteConversationTitle")}
                >
                  <Trash2 size={15} />
                </Button>
            </div>

            <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
              {renderCatalogSelect("businessDate", "businessDate", catalogs.businessDates)}
              {renderCatalogSelect("companyId", "companyId", catalogs.companyIds)}
              {renderCatalogSelect("batch", "serviceName", catalogs.batches, batchFilterDisabled)}
              {renderCatalogSelect("jobName", "jobName", catalogs.jobNames, jobFilterDisabled)}
              {renderCatalogSelect("reportName", "reportName", catalogs.reportNames, reportFilterDisabled)}
              {renderCatalogSelect("sourceType", "sourceType", ["job-time-csv", "report-csv"])}
            </div>

            <div className="rounded-md border border-border bg-white px-3 py-2">
              <div className="mb-2 text-xs font-medium text-muted-foreground">{t("chatCompareDates")}</div>
              {comparisonBusinessDates.length > 0 ? (
                <div className="flex max-h-24 flex-wrap gap-2 overflow-auto">
                  {comparisonBusinessDates.map((date) => (
                    <label
                      key={date}
                      className="inline-flex h-8 items-center gap-2 rounded-md border border-border px-2 text-xs"
                    >
                      <input
                        type="checkbox"
                        checked={compareDates.includes(date)}
                        onChange={() => toggleCompareDate(date)}
                      />
                      {date}
                    </label>
                  ))}
                </div>
              ) : (
                <div className="text-xs text-muted-foreground">{t("chatNoDatesLoaded")}</div>
              )}
            </div>

            <Textarea value={question} onChange={(event) => setQuestion(event.target.value)} />
            <Button
              className="w-full"
              onClick={() => askMutation.mutate()}
              disabled={!question.trim() || askMutation.isPending}
            >
              <Send size={14} className="mr-1" />
              {askMutation.isPending ? t("chatConsulting") : t("chatAsk")}
            </Button>

            {!configured ? (
              <div className="rounded-md border border-warning/30 bg-warning/10 px-3 py-2 text-sm text-warning">
                {t("chatLlmNotConfigured")}
              </div>
            ) : null}
            {askMutation.error ? (
              <div className="rounded-md border border-danger/30 bg-danger/10 px-3 py-2 text-sm text-danger">
                {askMutation.error instanceof Error ? askMutation.error.message : t("chatAskFailed")}
              </div>
            ) : null}
          </CardContent>
        </Card>

        <Card className="min-w-0">
          <CardHeader>
            <CardTitle>{t("chatAnswerTitle")}</CardTitle>
            {result ? (
              <Badge variant="default">
                {result.mode === "sql"
                  ? t("chatRowsBadge").replace("{count}", String(result.rowCount))
                  : result.mode === "analysis"
                    ? t("chatAnalysisBadge")
                    : result.mode === "hybrid"
                      ? t("chatCobDataBadge")
                      : t("chatCobGuideBadge")}
              </Badge>
            ) : null}
          </CardHeader>
          <CardContent className="min-w-0 space-y-3">
            {messages.length > 0 ? (
              <div className="max-h-[620px] space-y-3 overflow-auto pr-1">
                {messages.map((message, index) => {
                  const isLatestMessage = index === messages.length - 1;
                  return (
                    <div
                      key={message.id ?? `${message.role}-${index}`}
                      className={cn(
                        "whitespace-pre-wrap rounded-md border px-3 py-2 text-sm",
                        message.role === "user"
                          ? "ml-auto max-w-[88%] border-primary/20 bg-primary/10"
                          : "mr-auto max-w-[96%] border-border bg-white"
                      )}
                    >
                      <div className="mb-1 text-xs font-semibold uppercase text-muted-foreground">
                        {message.role === "user" ? t("chatUserLabel") : t("chatAssistantLabel")}
                      </div>
                      {cleanVisibleText(message.content)}
                      {message.role === "assistant" && message.result ? (
                        isLatestMessage ? (
                          <div className="mt-3">{renderResultTable(message.result)}</div>
                        ) : (
                          <details className="mt-3 rounded-md border border-border bg-muted/30 px-3 py-2">
                            <summary className="cursor-pointer text-xs font-medium">{t("chatViewResponseData")}</summary>
                            <div className="mt-2">{renderResultTable(message.result)}</div>
                          </details>
                        )
                      ) : null}
                    </div>
                  );
                })}
                <div ref={messagesEndRef} />
              </div>
            ) : result ? (
              <>
                <div className="whitespace-pre-wrap rounded-md border border-border bg-white px-3 py-2 text-sm">{cleanVisibleText(result.text)}</div>
                {result.mode === "sql" ? (
                  <>
                    {renderResultTable(result)}
                  </>
                ) : null}
              </>
            ) : (
              <div className="text-sm text-muted-foreground">{t("chatNoQueryExecuted")}</div>
            )}
          </CardContent>
        </Card>
      </section>
  );

  if (embedded) {
    return content;
  }

  return (
    <main className="mx-auto max-w-[1600px] space-y-4 px-4 py-4 md:px-8">
      {content}
    </main>
  );
}
