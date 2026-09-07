import { externalRequest } from "@/lib/server/http-client";

export const META_APIS_PATH = "/irf-provider-container/api/v1.0.0/meta/apis";
const IRF_API_PREFIX = "/irf-provider-container/api";

type HttpMethod = "GET" | "PUT";

export type IrfEndpointId =
  | "cobStatus"
  | "cobStages"
  | "dates"
  | "companies"
  | "eodErrorMessages"
  | "eodErrorMessagesUpdate"
  | "tsaService"
  | "tsaOperate"
  | "workProfile"
  | "workProfileUpdate"
  | "workProfileElasticityUpdate";

export type IrfEndpointDefinition = {
  id: IrfEndpointId;
  name: string;
  method: HttpMethod;
  template: string;
  optional?: boolean;
};

export type IrfResolvedEndpoint = {
  definition: IrfEndpointDefinition;
  ok: boolean;
  path: string;
  version: ParsedApiVersion | null;
  message: string;
};

export type IrfApiResolution = {
  checkedAt: string;
  metaPath: string;
  endpoints: IrfResolvedEndpoint[];
};

type MetaApiCandidate = {
  method?: string;
  path: string;
};

type ParsedApiVersion = {
  major: number;
  minor: number;
  patch: number;
  label: string;
};

const KNOWN_HTTP_METHODS = new Set(["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"]);
const CACHE_TTL_MS = 60000;

export const IRF_ENDPOINT_DEFINITIONS: IrfEndpointDefinition[] = [
  {
    id: "cobStatus",
    name: "GET /irf-provider-container/api/v{version}/system/metrics/closeOfBusiness/status",
    method: "GET",
    template: "/irf-provider-container/api/v{version}/system/metrics/closeOfBusiness/status"
  },
  {
    id: "cobStages",
    name: "GET /irf-provider-container/api/v{version}/system/metrics/closeOfBusiness/stages/status",
    method: "GET",
    template: "/irf-provider-container/api/v{version}/system/metrics/closeOfBusiness/stages/status"
  },
  {
    id: "dates",
    name: "GET /irf-provider-container/api/v{version}/reference/dates/{companyId} (DATES)",
    method: "GET",
    template: "/irf-provider-container/api/v{version}/reference/dates/{companyId}"
  },
  {
    id: "companies",
    name: "GET /irf-provider-container/api/v{version}/reference/companies",
    method: "GET",
    template: "/irf-provider-container/api/v{version}/reference/companies"
  },
  {
    id: "eodErrorMessages",
    name: "GET /irf-provider-container/api/v{version}/system/companies/{companyId}/errorMessages",
    method: "GET",
    template: "/irf-provider-container/api/v{version}/system/companies/{companyId}/errorMessages"
  },
  {
    id: "eodErrorMessagesUpdate",
    name: "PUT /irf-provider-container/api/v{version}/system/companies/{errorDetailId}/errorMessages",
    method: "PUT",
    template: "/irf-provider-container/api/v{version}/system/companies/{errorDetailId}/errorMessages"
  },
  {
    id: "tsaService",
    name: "GET /irf-provider-container/api/v{version}/system/services/{serviceId}",
    method: "GET",
    template: "/irf-provider-container/api/v{version}/system/services/{serviceId}"
  },
  {
    id: "tsaOperate",
    name: "PUT /irf-provider-container/api/v{version}/system/tsaservice/{serviceId}/jobs",
    method: "PUT",
    template: "/irf-provider-container/api/v{version}/system/tsaservice/{serviceId}/jobs"
  },
  {
    id: "workProfile",
    name: "GET /irf-provider-container/api/v{version}/system/services/workProfiles/{workProfileId}",
    method: "GET",
    template: "/irf-provider-container/api/v{version}/system/services/workProfiles/{workProfileId}",
    optional: true
  },
  {
    id: "workProfileUpdate",
    name: "PUT /irf-provider-container/api/v{version}/system/services/workProfiles/{workProfileId}",
    method: "PUT",
    template: "/irf-provider-container/api/v{version}/system/services/workProfiles/{workProfileId}",
    optional: true
  },
  {
    id: "workProfileElasticityUpdate",
    name: "PUT /irf-provider-container/api/v{version}/system/services/workProfiles/{workProfileId}/elasticity",
    method: "PUT",
    template: "/irf-provider-container/api/v{version}/system/services/workProfiles/{workProfileId}/elasticity",
    optional: true
  }
];

let cachedResolution: { expiresAt: number; promise: Promise<IrfApiResolution> } | null = null;

function normalizeMethod(value: unknown): string | undefined {
  if (typeof value !== "string") {
    return undefined;
  }
  const normalized = value.trim().toUpperCase();
  return KNOWN_HTTP_METHODS.has(normalized) ? normalized : undefined;
}

function normalizeCandidatePath(value: string): string | null {
  let normalized = value.trim();
  if (!normalized) {
    return null;
  }

  const methodPathMatch = normalized.match(/^(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)\s+(.+)$/i);
  if (methodPathMatch) {
    normalized = methodPathMatch[2].trim();
  }

  if (/^https?:\/\//i.test(normalized)) {
    try {
      const parsed = new URL(normalized);
      normalized = `${parsed.pathname}${parsed.search}`;
    } catch {
      return null;
    }
  }

  try {
    normalized = decodeURIComponent(normalized);
  } catch {
    // Keep the raw value if decoding fails.
  }

  const hasVersionedUri = /\/v(?:\d+\.\d+\.\d+|\{version\})(?=\/|$)/i.test(normalized);
  return hasVersionedUri ? normalized : null;
}

function stripIrfApiPrefix(pathValue: string): string {
  const marker = IRF_API_PREFIX;
  const lower = pathValue.toLowerCase();
  const markerIndex = lower.indexOf(marker);
  if (markerIndex < 0) {
    return pathValue.startsWith("/") ? pathValue : `/${pathValue}`;
  }
  const stripped = pathValue.slice(markerIndex + marker.length);
  return stripped.startsWith("/") ? stripped : `/${stripped}`;
}

function ensureIrfApiPrefix(pathValue: string): string {
  if (pathValue.toLowerCase().includes(IRF_API_PREFIX.toLowerCase())) {
    const markerIndex = pathValue.toLowerCase().indexOf(IRF_API_PREFIX.toLowerCase());
    return pathValue.slice(markerIndex);
  }
  const normalized = pathValue.startsWith("/") ? pathValue : `/${pathValue}`;
  return /^\/v(?:\d+\.\d+\.\d+|\{version\})(?=\/|$)/i.test(normalized)
    ? `${IRF_API_PREFIX}${normalized}`
    : normalized;
}

function parseApiVersion(pathValue: string): ParsedApiVersion | null {
  const normalized = normalizeCandidatePath(pathValue) ?? pathValue;
  const match = normalized.match(/\/v(\d+)\.(\d+)\.(\d+)(?=\/|$)/i);
  if (!match) {
    return null;
  }

  const major = Number(match[1]);
  const minor = Number(match[2]);
  const patch = Number(match[3]);
  if (![major, minor, patch].every((part) => Number.isFinite(part) && part >= 0)) {
    return null;
  }

  return {
    major,
    minor,
    patch,
    label: `v${major}.${minor}.${patch}`
  };
}

function compareApiVersion(left: ParsedApiVersion | null, right: ParsedApiVersion | null): number {
  if (!left && !right) {
    return 0;
  }
  if (!left || !right) {
    return left ? 1 : -1;
  }
  if (left.major !== right.major) {
    return left.major - right.major;
  }
  if (left.minor !== right.minor) {
    return left.minor - right.minor;
  }
  return left.patch - right.patch;
}

function normalizeTail(pathValue: string): string | null {
  const normalizedPath = normalizeCandidatePath(pathValue) ?? pathValue;
  const withoutPrefix = stripIrfApiPrefix(normalizedPath);
  const withoutQuery = withoutPrefix.split("?")[0] ?? withoutPrefix;
  const match = withoutQuery.match(/^\/?v(?:\d+\.\d+\.\d+|\{version\})(\/.*)$/i);
  if (!match) {
    return null;
  }

  return match[1]
    .replace(/\/+$/, "")
    .replace(/%7B[^/]+%7D/gi, "{param}")
    .replace(/\{[^/]+\}/g, "{param}")
    .replace(/:[^/]+/g, "{param}")
    .toLowerCase();
}

function isExactEndpointMatch(definition: IrfEndpointDefinition, candidate: MetaApiCandidate): boolean {
  if (candidate.method && candidate.method !== definition.method) {
    return false;
  }
  const definitionTail = normalizeTail(definition.template);
  const candidateTail = normalizeTail(candidate.path);
  return Boolean(definitionTail && candidateTail && definitionTail === candidateTail);
}

function extractMetaApiCandidates(payload: unknown): MetaApiCandidate[] {
  const candidates: MetaApiCandidate[] = [];
  const seen = new Set<string>();

  const pushCandidate = (method: unknown, pathValue: string): void => {
    const normalizedPath = normalizeCandidatePath(pathValue);
    if (!normalizedPath) {
      return;
    }
    const normalizedMethod = normalizeMethod(method);
    const key = `${normalizedMethod ?? "*"} ${normalizedPath}`;
    if (seen.has(key)) {
      return;
    }
    seen.add(key);
    candidates.push({
      method: normalizedMethod,
      path: normalizedPath
    });
  };

  const visit = (value: unknown): void => {
    if (typeof value === "string") {
      const methodPathMatch = value.match(/^(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)\s+(.+)$/i);
      if (methodPathMatch) {
        pushCandidate(methodPathMatch[1], methodPathMatch[2]);
      } else {
        pushCandidate(undefined, value);
      }
      return;
    }

    if (Array.isArray(value)) {
      for (const item of value) {
        visit(item);
      }
      return;
    }

    if (!value || typeof value !== "object") {
      return;
    }

    const record = value as Record<string, unknown>;
    const method = normalizeMethod(record.method ?? record.httpMethod ?? record.verb ?? record.operation);
    const directPathFields = [
      record.path,
      record.endpoint,
      record.uri,
      record.url,
      record.resourcePath,
      record.apiPath,
      record.resource,
      record.name
    ];

    for (const fieldValue of directPathFields) {
      if (typeof fieldValue === "string") {
        pushCandidate(method, fieldValue);
      }
    }

    for (const nestedValue of Object.values(record)) {
      visit(nestedValue);
    }
  };

  visit(payload);
  return candidates;
}

function pickBestMatch(
  definition: IrfEndpointDefinition,
  candidates: MetaApiCandidate[]
): { candidate: MetaApiCandidate; version: ParsedApiVersion | null } | null {
  const matching = candidates.filter((candidate) => isExactEndpointMatch(definition, candidate));
  if (matching.length === 0) {
    return null;
  }

  let bestCandidate = matching[0];
  let bestVersion = parseApiVersion(bestCandidate.path);

  for (let index = 1; index < matching.length; index += 1) {
    const currentCandidate = matching[index];
    const currentVersion = parseApiVersion(currentCandidate.path);
    if (compareApiVersion(currentVersion, bestVersion) > 0) {
      bestCandidate = currentCandidate;
      bestVersion = currentVersion;
    }
  }

  return {
    candidate: bestCandidate,
    version: bestVersion
  };
}

export function resolveIrfApiResolutionFromMeta(payload: unknown): IrfApiResolution {
  const candidates = extractMetaApiCandidates(payload);
  const endpoints = IRF_ENDPOINT_DEFINITIONS.map((definition) => {
    const matched = pickBestMatch(definition, candidates);
    if (!matched) {
      return {
        definition,
        ok: false,
        path: definition.template,
        version: null,
        message: "NOT FOUND IN /meta/apis"
      };
    }
    return {
      definition,
      ok: true,
      path: ensureIrfApiPrefix(matched.candidate.path),
      version: matched.version,
      message: matched.version ? `OK (${matched.version.label})` : "OK"
    };
  });

  return {
    checkedAt: new Date().toISOString(),
    metaPath: META_APIS_PATH,
    endpoints
  };
}

export async function getIrfApiResolution(options: { forceRefresh?: boolean } = {}): Promise<IrfApiResolution> {
  const now = Date.now();
  if (!options.forceRefresh && cachedResolution && cachedResolution.expiresAt > now) {
    return cachedResolution.promise;
  }

  const promise = externalRequest({
    service: "irf",
    path: META_APIS_PATH
  }).then(resolveIrfApiResolutionFromMeta);

  cachedResolution = {
    expiresAt: now + CACHE_TTL_MS,
    promise
  };

  return promise;
}

export async function resolveIrfPath(
  id: IrfEndpointId,
  params: Record<string, string | number> = {},
  query: Record<string, string | number | undefined> = {}
): Promise<string> {
  const resolution = await getIrfApiResolution();
  const endpoint = resolution.endpoints.find((item) => item.definition.id === id);
  if (!endpoint || !endpoint.ok) {
    throw new Error(`IRF endpoint is not available in /meta/apis: ${id}`);
  }

  let pathValue = ensureIrfApiPrefix(endpoint.path);
  for (const [key, rawValue] of Object.entries(params)) {
    const value = encodeURIComponent(String(rawValue));
    pathValue = pathValue.replace(new RegExp(`\\{${key}\\}`, "g"), value);
    pathValue = pathValue.replace(new RegExp(`:${key}(?=/|$)`, "g"), value);
  }
  for (const rawValue of Object.values(params)) {
    const value = encodeURIComponent(String(rawValue));
    pathValue = pathValue.replace(/\{[^/]+\}/, value);
    pathValue = pathValue.replace(/:[^/?]+(?=\/|$)/, value);
  }

  const searchParams = new URLSearchParams(pathValue.split("?")[1] ?? "");
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined) {
      searchParams.set(key, String(value));
    }
  }

  const basePath = pathValue.split("?")[0] ?? pathValue;
  const queryString = searchParams.toString();
  return queryString ? `${basePath}?${queryString}` : basePath;
}
