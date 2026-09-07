export type UnknownRecord = Record<string, unknown>;

export type CobStatusResponse = UnknownRecord;
export type CobStagesResponse = UnknownRecord;

export type CobServiceMetric = {
  service: string;
  Complete: string;
  percentage: string;
  progress: string;
  maximum: string;
  percentageNumber: number;
  raw: UnknownRecord;
};

export type CobStageMetric = {
  completionPercentage: string;
  closeOfBusinessStage: string;
  currentStatus: string;
  completionPercentageNumber: number;
  raw: UnknownRecord;
};

export type CobState = {
  inProgress: boolean;
  globalPercentage: number;
  statusPayload: CobStatusResponse | null;
  stagesPayload: CobStagesResponse | null;
  statusMetrics: CobServiceMetric[];
  stageMetrics: CobStageMetric[];
  sourceDateTime?: string;
  updatedAt: string;
};

export type DatesResponse = {
  companyId: string;
  lastWorkingDate: string | null;
  currentWorkingDate: string | null;
  updatedAt: string;
  raw: UnknownRecord;
};

export type EbEodErrorItem = {
  errorDetailId: string;
  rootErrorDetailId: string;
  isPrimaryRow: boolean;
  applicationId?: string;
  errorMessage?: string;
  businessClosureDate?: string;
  dateResolved?: string;
  isFixRequired?: string | boolean;
  detailKey?: string;
  raw: UnknownRecord;
};

export type EbEodErrorsResponse = {
  companyId: string;
  businessClosureDate: string;
  count: number;
  items: EbEodErrorItem[];
  raw: UnknownRecord;
};

export type EbEodErrorDetail = {
  errorDetailId: string;
  fatalErrorCount: number;
  raw: UnknownRecord;
};

export type NauItem = {
  id: string;
  arrangementId?: string;
  inputter?: string;
  date?: string;
  arrangementActivity?: string;
  activityName?: string;
  status?: string;
  raw: UnknownRecord;
};

export type NauResponse = {
  count: number;
  totalSize?: number;
  pageSize?: number;
  pageStart?: number;
  pageToken?: string;
  status?: string;
  updatedAt?: string;
  items: NauItem[];
  raw: UnknownRecord;
};

export type AgentStatusItem = {
  id: string;
  currentService?: string;
  lastMessage?: string;
  lastContact?: string;
  raw: UnknownRecord;
};

export type AgentStatusResponse = {
  count: number;
  items: AgentStatusItem[];
  ofsRequest: string;
  enquiryName: string;
  updatedAt: string;
  raw: UnknownRecord;
};

export type TafjeeExecuteResponse = {
  command: string;
  dashboardPath: string;
  postPath: string;
  requestPayload: Record<string, string>;
  message: string | null;
  logFileName: string | null;
  logEntries: string[];
  partialResponse: string;
  updatedAt: string;
};

export type TsaOperation = "START" | "STOP" | "AUTO";

export type TsaLiveStatus = {
  serviceId: string;
  serviceControl?: string;
  jobLastStartedAt?: string;
  jobLastStoppedAt?: string;
  workloadProfileId?: string;
  workloadProfileIds: string[];
  hasOperationalData: boolean;
};

export type TsaStatusProxyResponse = {
  serviceId: string;
  serviceControl?: string;
  jobLastStartedAt?: string;
  jobLastStoppedAt?: string;
  workloadProfileId?: string;
  workloadProfileIds: string[];
  existsInTransact: boolean;
  message?: string;
  source: "status" | "detail";
  statusPayload: UnknownRecord | null;
  detailPayload: UnknownRecord | null;
  updatedAt: string;
};

export type AuditDomain = "COB" | "ERRORS" | "NAU" | "TSA" | "HEALTH";

export type AuditEntry = {
  id: string;
  domain: AuditDomain;
  action: string;
  actor: string;
  comment: string;
  target: string;
  status: number;
  request: UnknownRecord;
  response: UnknownRecord;
  createdAt: string;
};

export type HealthEndpoint = {
  name: string;
  ok: boolean;
  latencyMs: number;
  status: number;
  message: string;
  optional?: boolean;
};

export type HealthResponse = {
  checkedAt: string;
  authMode: string;
  endpoints: HealthEndpoint[];
};
