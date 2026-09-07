import { z } from "zod";

const schema = z.object({
  MONITOR_BIND_ADDRESS: z.string().optional().default("127.0.0.1"),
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
  TSA_SERVICE_CATALOG_ENQUIRY: z.string().optional().default("LOCAL.TSA.SERVICE"),
  TSA_WORKLOAD_CATALOG_ENQUIRY: z.string().optional().default("LOCAL.TSA.WORKLOAD.PROFILE"),
  SPF_MODE_ENQUIRY: z.string().optional().default("LOCAL.SPF.MODE"),
  UNAUTH_RECORDS_ENQUIRY: z.string().optional().default("LOCAL.UNAUTH.RECORDS"),
  TAFJEE_EXECUTE_DASHBOARD_PATH: z.string().optional(),
  TAFJEE_DBTOOLS_DASHBOARD_PATH: z.string().optional(),
  DBTOOLS_AUTH_MODE: z.enum(["basic", "none"]).optional(),
  DBTOOLS_USER: z.string().optional(),
  DBTOOLS_PASS: z.string().optional(),
  AUDIT_ACTOR_DEFAULT: z.string().optional().default("system"),
  NEXT_PUBLIC_SHOW_TRACE: z.string().optional().default("false"),
  POST_COB_SQLITE_PATH: z.string().optional().default("data/cob-monitor.sqlite"),
  POST_COB_INGEST_DIR: z.string().optional().default(""),
  POST_COB_RAW_DIR: z.string().optional().default("data/post-cob/raw"),
  POST_COB_MAX_UPLOAD_MB: z.coerce.number().positive().optional().default(100),
  POST_COB_DB_PROMPTS_DIR: z.string().optional().default("db_prompts_cob"),
  LLM_PROVIDER: z.enum(["lmstudio"]).optional().default("lmstudio"),
  LLM_BASE_URL: z.string().url().optional(),
  LLM_MODEL: z.string().optional().default("qwen2.5-coder-7b-instruct"),
  LLM_SQL_MODEL: z.string().optional().default("qwen2.5-coder-7b-instruct"),
  LLM_CHAT_MODEL: z.string().optional().default("qwen2.5-coder-7b-instruct"),
  LLM_EMBEDDING_MODEL: z.string().optional().default("text-embedding-bge-small-en-v1.5"),
  LLM_TIMEOUT_MS: z.coerce.number().int().positive().optional().default(120000),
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
