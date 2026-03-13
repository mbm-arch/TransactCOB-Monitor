import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

import { COMPANY_ID_LENGTH, DEFAULT_COMPANY_CATALOG, DEFAULT_SERVICE_CATALOG } from "@/lib/catalog-defaults";

const dataDir = path.join(process.cwd(), "data");
const companyCatalogFilePath = path.join(dataDir, "company-catalog.json");
const serviceCatalogFilePath = path.join(dataDir, "service-catalog.json");

type CatalogFile = {
  items: string[];
  updatedAt: string;
};

export type CatalogsPayload = {
  companies: string[];
  services: string[];
  updatedAt: string;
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
  const normalized = normalize(items);
  const payload: CatalogFile = {
    items: normalized,
    updatedAt: new Date().toISOString()
  };
  await writeFile(filePath, JSON.stringify(payload, null, 2), "utf8");
  return payload;
}

export async function readCatalogs(): Promise<CatalogsPayload> {
  const [companies, services] = await Promise.all([
    readCatalogFile(companyCatalogFilePath, DEFAULT_COMPANY_CATALOG, normalizeCompanyCatalog),
    readCatalogFile(serviceCatalogFilePath, DEFAULT_SERVICE_CATALOG, normalizeServiceCatalog)
  ]);

  return {
    companies: companies.items,
    services: services.items,
    updatedAt: new Date().toISOString()
  };
}

export async function writeCatalogs(params: {
  companies?: string[];
  services?: string[];
}): Promise<CatalogsPayload> {
  const current = await readCatalogs();

  const nextCompanies = params.companies ? normalizeCompanyCatalog(params.companies) : current.companies;
  const nextServices = params.services ? normalizeServiceCatalog(params.services) : current.services;

  const [companies, services] = await Promise.all([
    writeCatalogFile(companyCatalogFilePath, nextCompanies, normalizeCompanyCatalog),
    writeCatalogFile(serviceCatalogFilePath, nextServices, normalizeServiceCatalog)
  ]);

  return {
    companies: companies.items,
    services: services.items,
    updatedAt: new Date().toISOString()
  };
}

