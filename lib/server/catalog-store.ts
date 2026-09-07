import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

import { COMPANY_ID_LENGTH, DEFAULT_COMPANY_CATALOG, DEFAULT_SERVICE_CATALOG, DEFAULT_WORKLOAD_PROFILE_CATALOG } from "@/lib/catalog-defaults";
import { getEnv, shouldUseDemoMode } from "@/lib/server/env";
import { externalRequest } from "@/lib/server/http-client";
import { resolveIrfPath } from "@/lib/server/irf-api-resolver";
import { parseOfsFunctionalError } from "@/lib/server/parsers";

const dataDir = path.join(process.cwd(), "data");
const companyCatalogFilePath = path.join(dataDir, "company-catalog.json");
const serviceCatalogFilePath = path.join(dataDir, "service-catalog.json");
const workloadProfileCatalogFilePath = path.join(dataDir, "workload-profile-catalog.json");
const IRF_COMPANIES_PAGE_SIZE = 2500;
const TAFJ_OFS_PATH = "/TAFJRestServices/resources/ofs";

type CatalogFile = {
  items: string[];
  updatedAt: string;
};

export type CompanyCatalogOption = {
  id: string;
  label: string;
  displayName?: string;
  mnemonic?: string;
  companyType?: string;
};

export type CatalogsPayload = {
  companies: string[];
  companyOptions: CompanyCatalogOption[];
  companySource: "irf" | "irf-error" | "cache" | "default";
  companyError?: string;
  services: string[];
  serviceSource: "ofs" | "ofs-error" | "cache" | "default";
  serviceError?: string;
  workProfiles: string[];
  workProfileSource: "ofs" | "ofs-error" | "cache" | "default";
  workProfileError?: string;
  deploymentMode: "STANDALONE" | "CLOUD";
  tsaDynamic?: string;
  startTsmEnabled: boolean;
  spfModeSource: "ofs" | "ofs-error" | "default";
  spfModeError?: string;
  updatedAt: string;
};

type SpfModePayload = {
  deploymentMode: "STANDALONE" | "CLOUD";
  tsaDynamic?: string;
  startTsmEnabled: boolean;
  source: CatalogsPayload["spfModeSource"];
  error?: string;
};

function normalizeCompanyId(value: string): string {
  return value.toUpperCase().replace(/\s+/g, "").slice(0, COMPANY_ID_LENGTH);
}

function normalizeCompanyCatalog(entries: string[]): string[] {
  const dedupe = new Set<string>();
  const normalized: string[] = [];
  for (const value of entries) {
    const company = normalizeCompanyId(value);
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

function normalizeWorkloadProfileCatalog(entries: string[]): string[] {
  const dedupe = new Set<string>();
  const normalized: string[] = [];
  for (const value of entries) {
    const profileId = value.trim();
    if (profileId.length === 0 || dedupe.has(profileId)) {
      continue;
    }
    dedupe.add(profileId);
    normalized.push(profileId);
  }
  return normalized;
}

function asRecord(input: unknown): Record<string, unknown> {
  return input && typeof input === "object" ? (input as Record<string, unknown>) : {};
}

function extractQuotedValues(value: string): string[] {
  const matches = [...value.matchAll(/"([^"]*)"/g)].map((match) => (match[1] ?? "").trim());
  return matches.filter((entry) => entry.length > 0);
}

function buildOfsRequest(enquiryName: string): string {
  const env = getEnv();
  const ofsUser = env.TAFJ_USER;
  const ofsPass = env.TAFJ_PASS;
  if (!ofsUser || !ofsPass) {
    throw new Error("TAFJ_USER / TAFJ_PASS are required for OFS catalog queries.");
  }
  return `ENQUIRY.SELECT,,${ofsUser}/${ofsPass},${enquiryName}`;
}

function readOfsResponse(payload: unknown): string {
  const response = asRecord(payload).ofsResponse;
  return typeof response === "string" ? response : "";
}

function readString(record: Record<string, unknown>, keys: string[]): string | undefined {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === "string" && value.trim().length > 0) {
      return value.trim();
    }
  }
  return undefined;
}

function buildCompanyLabel(option: Omit<CompanyCatalogOption, "label">): string {
  const suffix = [option.displayName, option.mnemonic ? `(${option.mnemonic})` : undefined]
    .filter(Boolean)
    .join(" ");
  return suffix ? `${option.id} - ${suffix}` : option.id;
}

function normalizeCompanyOption(record: Record<string, unknown>): CompanyCatalogOption | null {
  const id = normalizeCompanyId(
    readString(record, ["companyId", "companyID", "company", "companyCode", "company_id", "id"]) ?? ""
  );
  if (id.length !== COMPANY_ID_LENGTH) {
    return null;
  }

  const option = {
    id,
    displayName: readString(record, ["displayName", "companyName", "name", "shortName"]),
    mnemonic: readString(record, ["mnemonic"]),
    companyType: readString(record, ["companyType", "type"])
  };

  return {
    ...option,
    label: buildCompanyLabel(option)
  };
}

function extractCompanyOptions(payload: unknown): CompanyCatalogOption[] {
  const dedupe = new Set<string>();
  const options: CompanyCatalogOption[] = [];

  const visit = (value: unknown): void => {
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
    const option = normalizeCompanyOption(record);
    if (option && !dedupe.has(option.id)) {
      dedupe.add(option.id);
      options.push(option);
    }

    for (const nested of Object.values(record)) {
      if (nested && typeof nested === "object") {
        visit(nested);
      }
    }
  };

  visit(payload);
  return options;
}

function companyOptionsFromIds(ids: string[]): CompanyCatalogOption[] {
  return normalizeCompanyCatalog(ids).map((id) => ({ id, label: id }));
}

function sortCompanyOptions(options: CompanyCatalogOption[]): CompanyCatalogOption[] {
  return [...options].sort((left, right) => {
    const leftIsBnk = left.mnemonic?.toUpperCase() === "BNK" || left.id.toUpperCase() === "BNK";
    const rightIsBnk = right.mnemonic?.toUpperCase() === "BNK" || right.id.toUpperCase() === "BNK";
    if (leftIsBnk !== rightIsBnk) {
      return leftIsBnk ? -1 : 1;
    }
    return left.id.localeCompare(right.id);
  });
}

async function fetchCompaniesFromIrf(): Promise<CompanyCatalogOption[]> {
  if (shouldUseDemoMode()) {
    return [];
  }

  const options: CompanyCatalogOption[] = [];
  const dedupe = new Set<string>();

  for (let pageStart = 0; pageStart <= IRF_COMPANIES_PAGE_SIZE * 10; pageStart += IRF_COMPANIES_PAGE_SIZE) {
    const payload = await externalRequest({
      service: "irf",
      path: await resolveIrfPath("companies", {}, {
        page_size: IRF_COMPANIES_PAGE_SIZE,
        page_start: pageStart
      })
    });
    const pageOptions = extractCompanyOptions(payload);
    for (const option of pageOptions) {
      if (!dedupe.has(option.id)) {
        dedupe.add(option.id);
        options.push(option);
      }
    }
    if (pageOptions.length < IRF_COMPANIES_PAGE_SIZE) {
      break;
    }
  }

  return sortCompanyOptions(options);
}

let cachedTsaServiceCatalog: CatalogFile | null = null;
let pendingTsaServiceCatalog: Promise<CatalogFile> | null = null;
let cachedTsaWorkloadProfileCatalog: CatalogFile | null = null;
let pendingTsaWorkloadProfileCatalog: Promise<CatalogFile> | null = null;
let cachedSpfMode: SpfModePayload | null = null;
let pendingSpfMode: Promise<SpfModePayload> | null = null;

export function parseTsaServiceCatalogPayload(payload: unknown): string[] {
  const ofsError = parseOfsFunctionalError(payload);
  if (ofsError) {
    throw new Error(ofsError.message);
  }

  const ofsResponse = readOfsResponse(payload);
  const quotedServices = extractQuotedValues(ofsResponse);
  return normalizeServiceCatalog(quotedServices);
}

async function fetchTsaServiceCatalogFromOfs(): Promise<CatalogFile> {
  const env = getEnv();
  const enquiryName = env.TSA_SERVICE_CATALOG_ENQUIRY || "LOCAL.TSA.SERVICE";
  const payload = await externalRequest({
    service: "tafj",
    method: "POST",
    path: TAFJ_OFS_PATH,
    body: {
      ofsRequest: buildOfsRequest(enquiryName)
    }
  });

  const services = parseTsaServiceCatalogPayload(payload);
  if (services.length === 0) {
    throw new Error("No se recibieron servicios desde Transact.");
  }

  return writeCatalogFile(serviceCatalogFilePath, services, normalizeServiceCatalog);
}

async function readCachedTsaServiceCatalog(): Promise<CatalogFile> {
  if (shouldUseDemoMode()) {
    return readCatalogFile(serviceCatalogFilePath, DEFAULT_SERVICE_CATALOG, normalizeServiceCatalog);
  }
  if (cachedTsaServiceCatalog) {
    return cachedTsaServiceCatalog;
  }
  if (!pendingTsaServiceCatalog) {
    pendingTsaServiceCatalog = fetchTsaServiceCatalogFromOfs()
      .then((catalog) => {
        cachedTsaServiceCatalog = catalog;
        return catalog;
      })
      .finally(() => {
        pendingTsaServiceCatalog = null;
      });
  }
  return pendingTsaServiceCatalog;
}

export function parseTsaWorkloadProfileCatalogPayload(payload: unknown): string[] {
  const ofsError = parseOfsFunctionalError(payload);
  if (ofsError) {
    throw new Error(ofsError.message);
  }

  const ofsResponse = readOfsResponse(payload);
  const quotedProfiles = extractQuotedValues(ofsResponse);
  return normalizeWorkloadProfileCatalog(quotedProfiles);
}

async function fetchTsaWorkloadProfileCatalogFromOfs(): Promise<CatalogFile> {
  const env = getEnv();
  const enquiryName = env.TSA_WORKLOAD_CATALOG_ENQUIRY || "LOCAL.TSA.WORKLOAD.PROFILE";
  const payload = await externalRequest({
    service: "tafj",
    method: "POST",
    path: TAFJ_OFS_PATH,
    body: {
      ofsRequest: buildOfsRequest(enquiryName)
    }
  });

  const workProfiles = parseTsaWorkloadProfileCatalogPayload(payload);
  if (workProfiles.length === 0) {
    throw new Error("No se recibieron perfiles de carga desde Transact.");
  }

  return writeCatalogFile(workloadProfileCatalogFilePath, workProfiles, normalizeWorkloadProfileCatalog);
}

async function readCachedTsaWorkloadProfileCatalog(): Promise<CatalogFile> {
  if (shouldUseDemoMode()) {
    return readCatalogFile(workloadProfileCatalogFilePath, DEFAULT_WORKLOAD_PROFILE_CATALOG, normalizeWorkloadProfileCatalog);
  }
  if (cachedTsaWorkloadProfileCatalog) {
    return cachedTsaWorkloadProfileCatalog;
  }
  if (!pendingTsaWorkloadProfileCatalog) {
    pendingTsaWorkloadProfileCatalog = fetchTsaWorkloadProfileCatalogFromOfs()
      .then((catalog) => {
        cachedTsaWorkloadProfileCatalog = catalog;
        return catalog;
      })
      .finally(() => {
        pendingTsaWorkloadProfileCatalog = null;
      });
  }
  return pendingTsaWorkloadProfileCatalog;
}

export function readFallbackTsaWorkloadProfileCatalog(): Promise<CatalogFile> {
  return readCatalogFile(workloadProfileCatalogFilePath, DEFAULT_WORKLOAD_PROFILE_CATALOG, normalizeWorkloadProfileCatalog);
}

export function parseSpfModePayload(payload: unknown): SpfModePayload {
  const ofsError = parseOfsFunctionalError(payload);
  if (ofsError) {
    throw new Error(ofsError.message);
  }

  const values = extractQuotedValues(readOfsResponse(payload));
  const deploymentModeValue = (values[0] ?? "").trim().toUpperCase();
  const tsaDynamic = (values[1] ?? "").trim().toUpperCase();
  const isCloud = deploymentModeValue === "CLOUD" || tsaDynamic === "YES";

  return {
    deploymentMode: isCloud ? "CLOUD" : "STANDALONE",
    tsaDynamic,
    startTsmEnabled: !isCloud,
    source: "ofs"
  };
}

async function fetchSpfModeFromOfs(): Promise<SpfModePayload> {
  const env = getEnv();
  const enquiryName = env.SPF_MODE_ENQUIRY || "LOCAL.SPF.MODE";
  const payload = await externalRequest({
    service: "tafj",
    method: "POST",
    path: TAFJ_OFS_PATH,
    body: {
      ofsRequest: buildOfsRequest(enquiryName)
    }
  });
  return parseSpfModePayload(payload);
}

async function readCachedSpfMode(): Promise<SpfModePayload> {
  if (shouldUseDemoMode()) {
    return {
      deploymentMode: "STANDALONE",
      startTsmEnabled: true,
      source: "default"
    };
  }
  if (cachedSpfMode) {
    return cachedSpfMode;
  }
  if (!pendingSpfMode) {
    pendingSpfMode = fetchSpfModeFromOfs()
      .then((mode) => {
        cachedSpfMode = mode;
        return mode;
      })
      .catch((error) => {
        const fallback: SpfModePayload = {
          deploymentMode: "STANDALONE",
          startTsmEnabled: true,
          source: "ofs-error",
          error: error instanceof Error ? error.message : "No se logro consultar el tipo de despliegue."
        };
        cachedSpfMode = fallback;
        return fallback;
      })
      .finally(() => {
        pendingSpfMode = null;
      });
  }
  return pendingSpfMode;
}

async function ensureCatalogFile(
  filePath: string,
  defaultItems: readonly string[],
  normalize: (entries: string[]) => string[]
): Promise<void> {
  await mkdir(dataDir, { recursive: true });
  try {
    const content = await readFile(filePath, "utf8");
    const parsed = JSON.parse(content) as Partial<CatalogFile>;
    const items = Array.isArray(parsed.items) ? normalize(parsed.items.filter((item) => typeof item === "string")) : [];
    if (items.length > 0) {
      return;
    }
  } catch {
    // Create file with defaults below.
  }

  const payload: CatalogFile = {
    items: normalize([...defaultItems]),
    updatedAt: new Date().toISOString()
  };
  await writeFile(filePath, JSON.stringify(payload, null, 2), "utf8");
}

async function readCatalogFile(
  filePath: string,
  defaultItems: readonly string[],
  normalize: (entries: string[]) => string[]
): Promise<CatalogFile> {
  await ensureCatalogFile(filePath, defaultItems, normalize);
  try {
    const content = await readFile(filePath, "utf8");
    const parsed = JSON.parse(content) as Partial<CatalogFile>;
    const items = Array.isArray(parsed.items) ? normalize(parsed.items.filter((item) => typeof item === "string")) : [];
    if (items.length === 0) {
      return {
        items: normalize([...defaultItems]),
        updatedAt: new Date().toISOString()
      };
    }
    return {
      items,
      updatedAt: typeof parsed.updatedAt === "string" ? parsed.updatedAt : new Date().toISOString()
    };
  } catch {
    return {
      items: normalize([...defaultItems]),
      updatedAt: new Date().toISOString()
    };
  }
}

async function writeCatalogFile(
  filePath: string,
  items: string[],
  normalize: (entries: string[]) => string[]
): Promise<CatalogFile> {
  await mkdir(dataDir, { recursive: true });
  const normalized = normalize(items);
  const payload: CatalogFile = {
    items: normalized,
    updatedAt: new Date().toISOString()
  };
  await writeFile(filePath, JSON.stringify(payload, null, 2), "utf8");
  return payload;
}

export async function readCatalogs(): Promise<CatalogsPayload> {
  let companyItems: string[] = [];
  let companyOptions: CompanyCatalogOption[] = [];
  let companySource: CatalogsPayload["companySource"] = "irf";
  let companyError: string | undefined;
  let services: CatalogFile;
  let serviceSource: CatalogsPayload["serviceSource"] = shouldUseDemoMode() ? "default" : "ofs";
  let serviceError: string | undefined;
  let workProfiles: CatalogFile;
  let workProfileSource: CatalogsPayload["workProfileSource"] = shouldUseDemoMode() ? "default" : "ofs";
  let workProfileError: string | undefined;
  const spfMode = await readCachedSpfMode();

  try {
    services = await readCachedTsaServiceCatalog();
  } catch (error) {
    serviceSource = "ofs-error";
    serviceError = error instanceof Error ? error.message : "No se logro cargar servicios desde Transact.";
    services = await readCatalogFile(serviceCatalogFilePath, DEFAULT_SERVICE_CATALOG, normalizeServiceCatalog);
    serviceSource = services.items.length > 0 ? "cache" : serviceSource;
  }

  try {
    workProfiles = await readCachedTsaWorkloadProfileCatalog();
  } catch (error) {
    workProfileSource = "ofs-error";
    workProfileError = error instanceof Error ? error.message : "No se logro cargar perfiles de carga desde Transact.";
    workProfiles = await readFallbackTsaWorkloadProfileCatalog();
    workProfileSource = workProfiles.items.length > 0 ? "cache" : workProfileSource;
  }

  if (shouldUseDemoMode()) {
    const companies = await readCatalogFile(companyCatalogFilePath, DEFAULT_COMPANY_CATALOG, normalizeCompanyCatalog);
    companyItems = companies.items;
    companyOptions = companyOptionsFromIds(companyItems);
    companySource = "default";
  } else {
    try {
      const remoteCompanyOptions = await fetchCompaniesFromIrf();
      if (remoteCompanyOptions.length === 0) {
        throw new Error("No se logro cargar compania desde IRF /reference/companies.");
      }
      companyItems = normalizeCompanyCatalog(remoteCompanyOptions.map((option) => option.id));
      companyOptions = remoteCompanyOptions;
      companySource = "irf";
      await writeCatalogFile(companyCatalogFilePath, companyItems, normalizeCompanyCatalog);
    } catch (error) {
      companySource = "irf-error";
      companyError = error instanceof Error ? error.message : "No se logro cargar compania.";
    }
  }

  return {
    companies: companyItems,
    companyOptions,
    companySource,
    companyError,
    services: services.items,
    serviceSource,
    serviceError,
    workProfiles: workProfiles.items,
    workProfileSource,
    workProfileError,
    deploymentMode: spfMode.deploymentMode,
    tsaDynamic: spfMode.tsaDynamic,
    startTsmEnabled: spfMode.startTsmEnabled,
    spfModeSource: spfMode.source,
    spfModeError: spfMode.error,
    updatedAt: new Date().toISOString()
  };
}

export async function writeCatalogs(params: {
  companies?: string[];
  services?: string[];
  workProfiles?: string[];
}): Promise<CatalogsPayload> {
  if (params.companies) {
    throw new Error("Company catalog is managed by IRF /reference/companies.");
  }

  if (params.workProfiles) {
    throw new Error("Workload profile catalog is managed by Transact.");
  }

  const current = await readCatalogs();

  const nextServices = params.services ? normalizeServiceCatalog(params.services) : current.services;

  const services = await writeCatalogFile(serviceCatalogFilePath, nextServices, normalizeServiceCatalog);

  return {
    companies: current.companies,
    companyOptions: current.companyOptions,
    companySource: current.companySource,
    companyError: current.companyError,
    services: services.items,
    serviceSource: current.serviceSource,
    serviceError: current.serviceError,
    workProfiles: current.workProfiles,
    workProfileSource: current.workProfileSource,
    workProfileError: current.workProfileError,
    deploymentMode: current.deploymentMode,
    tsaDynamic: current.tsaDynamic,
    startTsmEnabled: current.startTsmEnabled,
    spfModeSource: current.spfModeSource,
    spfModeError: current.spfModeError,
    updatedAt: new Date().toISOString()
  };
}
