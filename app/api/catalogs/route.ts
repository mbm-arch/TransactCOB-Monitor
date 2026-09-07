import { z } from "zod";

import { readCatalogs, writeCatalogs } from "@/lib/server/catalog-store";
import { fail, fromCaught, ok } from "@/lib/server/http-response";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const updateSchema = z
  .object({
    companies: z.array(z.string().min(1)).optional(),
    services: z.array(z.string().min(1)).optional(),
    workProfiles: z.array(z.string().min(1)).optional()
  })
  .refine((value) => value.companies !== undefined || value.services !== undefined || value.workProfiles !== undefined, {
    message: "At least one catalog array must be provided."
  });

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
      return fail({ error: "Company catalog is managed by IRF /reference/companies." }, 400);
    }

    if (parsed.data.services) {
      return fail({ error: "Service catalog is managed by Transact." }, 400);
    }

    if (parsed.data.workProfiles) {
      return fail({ error: "Workload profile catalog is managed by Transact." }, 400);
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
