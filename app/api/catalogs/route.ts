import { z } from "zod";

import { COMPANY_ID_LENGTH } from "@/lib/catalog-defaults";
import { readCatalogs, writeCatalogs } from "@/lib/server/catalog-store";
import { fail, fromCaught, ok } from "@/lib/server/http-response";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const updateSchema = z
  .object({
    companies: z.array(z.string().min(1)).optional(),
    services: z.array(z.string().min(1)).optional()
  })
  .refine((value) => value.companies !== undefined || value.services !== undefined, {
    message: "At least one catalog array must be provided."
  });

function normalizeCompanyId(value: string): string {
  return value.toUpperCase().replace(/\s+/g, "").slice(0, COMPANY_ID_LENGTH);
}

function normalizeServiceId(value: string): string {
  return value.trim();
}

function validateCompanies(companies: string[]): string | null {
  const normalized = companies.map(normalizeCompanyId).filter((entry) => entry.length > 0);
  if (normalized.length === 0) {
    return `companies must include at least one value with ${COMPANY_ID_LENGTH} chars.`;
  }
  if (normalized.some((entry) => entry.length !== COMPANY_ID_LENGTH)) {
    return `Every companyId must have exactly ${COMPANY_ID_LENGTH} chars.`;
  }
  return null;
}

function validateServices(services: string[]): string | null {
  const normalized = services.map(normalizeServiceId).filter((entry) => entry.length > 0);
  if (normalized.length === 0) {
    return "services must include at least one non-empty value.";
  }
  return null;
}

export async function GET() {
  try {
    const catalogs = await readCatalogs();
    return ok(catalogs);
  } catch (error) {
    return fromCaught(error);
  }
}

export async function PUT(request: Request) {
  try {
    const parsed = updateSchema.safeParse(await request.json());
    if (!parsed.success) {
      return fail({ error: parsed.error.message }, 400);
    }

    if (parsed.data.companies) {
      const message = validateCompanies(parsed.data.companies);
      if (message) {
        return fail({ error: message }, 400);
      }
    }

    if (parsed.data.services) {
      const message = validateServices(parsed.data.services);
      if (message) {
        return fail({ error: message }, 400);
      }
    }

    const catalogs = await writeCatalogs({
      companies: parsed.data.companies,
      services: parsed.data.services
    });

    return ok(catalogs);
  } catch (error) {
    return fromCaught(error);
  }
}

