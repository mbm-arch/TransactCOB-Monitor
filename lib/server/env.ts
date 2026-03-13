import { z } from "zod";

const schema = z.object({
  IRF_BASE_URL: z.string().url().optional(),
  TAFJ_BASE_URL: z.string().url().optional(),
  AUTH_MODE: z.enum(["basic", "none"]).default("none"),
  BASIC_USER: z.string().optional(),
  BASIC_PASS: z.string().optional(),
  TAFJ_USER: z.string().optional(),
  TAFJ_PASS: z.string().optional(),
  AGENT_STATUS_OFS_USER: z.string().optional(),
  AGENT_STATUS_OFS_PASS: z.string().optional(),
  AGENT_STATUS_ENQUIRY: z.string().optional(),
  TAFJEE_EXECUTE_DASHBOARD_PATH: z.string().optional(),
  TAFJEE_DBTOOLS_DASHBOARD_PATH: z.string().optional(),
  DBTOOLS_AUTH_MODE: z.enum(["basic", "none"]).optional(),
  DBTOOLS_USER: z.string().optional(),
  DBTOOLS_PASS: z.string().optional(),
  DEMO_MODE: z
    .string()
    .optional()
    .transform((value) => value === "true")
});

export type ServerEnv = z.infer<typeof schema>;

let cachedEnv: ServerEnv | null = null;

export function getEnv(): ServerEnv {
  if (cachedEnv) {
    return cachedEnv;
  }
  const parsed = schema.safeParse(process.env);
  if (!parsed.success) {
    throw new Error(`Invalid environment configuration: ${parsed.error.message}`);
  }
  cachedEnv = parsed.data;
  return cachedEnv;
}

export function shouldUseDemoMode(): boolean {
  const env = getEnv();
  return Boolean(env.DEMO_MODE);
}
