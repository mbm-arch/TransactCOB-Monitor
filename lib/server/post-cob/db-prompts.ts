import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

import { getEnv } from "@/lib/server/env";
import { resolveWorkspacePath } from "@/lib/server/post-cob/db";

export type DbPromptLanguage = "es" | "en";

export type DbPromptDocument = {
  id: string;
  language: DbPromptLanguage;
  title: string;
  content: string;
  wordCount: number;
};

export type DbPromptSource = {
  id: string;
  language: DbPromptLanguage;
  title: string;
};

export type DbPromptStatus = {
  configured: boolean;
  documentCount: number;
  spanishCount: number;
  englishCount: number;
};

export type DbPromptContext = {
  language: DbPromptLanguage;
  sources: DbPromptSource[];
  contextText: string;
};

const MAX_PROMPT_CHARS = 8_000;
const DEFAULT_SOURCE_LIMIT = 3;

let cachedRoot = "";
let cachedDocuments: DbPromptDocument[] | null = null;

function normalizeForSearch(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

function tokenize(value: string): string[] {
  return normalizeForSearch(value)
    .match(/[a-z0-9.]{3,}/g)
    ?.filter((token) => !["para", "como", "cuando", "what", "with", "from", "this", "that"].includes(token)) ?? [];
}

function extractTitle(content: string, fallback: string): string {
  const title = content.match(/^#\s+(.+)$/m)?.[1]?.trim();
  return title && title.length > 0 ? title : fallback;
}

function wordCount(content: string): number {
  return content.split(/\s+/).filter(Boolean).length;
}

function readLanguageDocuments(root: string, language: DbPromptLanguage): DbPromptDocument[] {
  const dir = path.join(root, language);
  if (!existsSync(dir) || !statSync(dir).isDirectory()) {
    return [];
  }
  return readdirSync(dir)
    .filter((name) => name.endsWith(`_${language}.md`))
    .sort()
    .map((name) => {
      const content = readFileSync(path.join(dir, name), "utf-8").trim();
      return {
        id: name.replace(/\.md$/, ""),
        language,
        title: extractTitle(content, name),
        content,
        wordCount: wordCount(content)
      };
    });
}

export function getDbPromptRoot(): string {
  return resolveWorkspacePath(getEnv().POST_COB_DB_PROMPTS_DIR);
}

export function loadDbPromptDocuments(): DbPromptDocument[] {
  const root = getDbPromptRoot();
  if (cachedDocuments && cachedRoot === root) {
    return cachedDocuments;
  }
  cachedRoot = root;
  cachedDocuments = existsSync(root)
    ? [...readLanguageDocuments(root, "es"), ...readLanguageDocuments(root, "en")]
    : [];
  return cachedDocuments;
}

export function getDbPromptStatus(): DbPromptStatus {
  const documents = loadDbPromptDocuments();
  return {
    configured: documents.length > 0,
    documentCount: documents.length,
    spanishCount: documents.filter((document) => document.language === "es").length,
    englishCount: documents.filter((document) => document.language === "en").length
  };
}

export function detectQuestionLanguage(question: string): DbPromptLanguage {
  const normalized = normalizeForSearch(question);
  if (
    /[¿áéíóúñ]/i.test(question) ||
    /\b(que|como|cual|cuales|dime|explica|etapas|errores|validar|despues|antes)\b/.test(normalized)
  ) {
    return "es";
  }
  return "en";
}

function expandQueryTokens(question: string): string[] {
  const normalized = normalizeForSearch(question);
  const tokens = new Set(tokenize(question));
  const aliases: Array<[RegExp, string[]]> = [
    [/\b(etapa|etapas|stage|stages)\b/, ["lifecycle", "application", "system", "wide", "reporting", "start", "online"]],
    [/\b(error|errores|fail|failure|falla|fallo)\b/, ["eb.eod.error", "diagnostics", "blocking", "non-blocking"]],
    [/\b(tsa|service|servicio|agent|agents)\b/, ["tsa.status", "tsa.service", "agents"]],
    [/\b(job|jobs|job.list|rerun|restart)\b/, ["job.list", "batch", "rerun", "restart"]],
    [/\b(tiempo|performance|slow|lento|duracion|duration)\b/, ["elapsed", "time", "job", "times", "report", "times"]],
    [/\b(pre|antes|previo)\b/, ["pre-cob", "validations"]],
    [/\b(post|despues|finalizo|termino)\b/, ["post-cob", "validations"]],
    [/\b(incidente|incident|triage|escalar|escalation)\b/, ["incident", "triage", "runbook"]]
  ];
  for (const [pattern, additions] of aliases) {
    if (pattern.test(normalized)) {
      additions.forEach((token) => tokens.add(token));
    }
  }
  return [...tokens];
}

function scoreDocument(document: DbPromptDocument, queryTokens: string[]): number {
  const title = normalizeForSearch(document.title);
  const content = normalizeForSearch(document.content);
  return queryTokens.reduce((score, token) => {
    if (title.includes(token)) {
      return score + 8;
    }
    if (content.includes(token)) {
      return score + 1;
    }
    return score;
  }, 0);
}

export function getRelevantDbPromptContext(
  question: string,
  limit = DEFAULT_SOURCE_LIMIT,
  maxPromptChars = MAX_PROMPT_CHARS
): DbPromptContext {
  const language = detectQuestionLanguage(question);
  const documents = loadDbPromptDocuments();
  const candidates = documents.filter((document) => document.language === language);
  const fallback = candidates.length > 0 ? candidates : documents;
  const queryTokens = expandQueryTokens(question);

  const ranked = fallback
    .map((document) => ({
      document,
      score: scoreDocument(document, queryTokens)
    }))
    .sort((left, right) => right.score - left.score || left.document.id.localeCompare(right.document.id));

  const selected = ranked
    .filter((item) => item.score > 0)
    .slice(0, limit)
    .map((item) => item.document);

  const usable = selected.length > 0 ? selected : fallback.slice(0, Math.min(limit, fallback.length));
  let remaining = maxPromptChars;
  const parts: string[] = [];
  const sources: DbPromptSource[] = [];

  for (const document of usable) {
    if (remaining <= 0) {
      break;
    }
    const clipped = document.content.slice(0, remaining);
    parts.push(`## ${document.title}\n${clipped}`);
    sources.push({
      id: document.id,
      language: document.language,
      title: document.title
    });
    remaining -= clipped.length;
  }

  return {
    language,
    sources,
    contextText: parts.join("\n\n---\n\n")
  };
}
