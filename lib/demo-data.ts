import type {
  AgentStatusResponse,
  CobState,
  DatesResponse,
  EbEodErrorDetail,
  EbEodErrorsResponse,
  HealthResponse,
  NauResponse
} from "@/lib/types";

const nowIso = () => new Date().toISOString();

export const demoCobState = (): CobState => ({
  inProgress: false,
  globalPercentage: 0,
  statusPayload: {
    header: {
      status: "success"
    },
    body: [
      { service: "COB", Complete: "0", percentage: "0", progress: "0 0 0", maximum: "0" },
      { service: "COB-1", Complete: "0", percentage: "0", progress: "0 0 0", maximum: "0" },
      { service: "COB-2", Complete: "0", percentage: "0", progress: "0 0 0", maximum: "0" },
      { service: "COB-3", Complete: "0", percentage: "0", progress: "0 0 0", maximum: "0" },
      { service: "COB-4", Complete: "0", percentage: "0", progress: "0 0 0", maximum: "0" },
      { service: "COB-5", Complete: "0", percentage: "0", progress: "0 0 0", maximum: "0" },
      { service: "COB-6", Complete: "0", percentage: "0", progress: "0 0 0", maximum: "0" }
    ]
  },
  stagesPayload: {
    header: {
      data: {
        dateTime: "14:32:04 20 FEB 2026"
      }
    },
    body: [
      { completionPercentage: "0", closeOfBusinessStage: "APPLICATION", currentStatus: "Pending" },
      { completionPercentage: "0", closeOfBusinessStage: "SYSTEM WIDE", currentStatus: "Pending" },
      { completionPercentage: "0", closeOfBusinessStage: "REPORTING", currentStatus: "Pending" },
      { completionPercentage: "0", closeOfBusinessStage: "START OF DAY", currentStatus: "Pending" },
      { completionPercentage: "0", closeOfBusinessStage: "ONLINE", currentStatus: "Pending" }
    ]
  },
  statusMetrics: [
    { service: "COB", Complete: "0", percentage: "0", progress: "0 0 0", maximum: "0", percentageNumber: 0, raw: {} },
    { service: "COB-1", Complete: "0", percentage: "0", progress: "0 0 0", maximum: "0", percentageNumber: 0, raw: {} },
    { service: "COB-2", Complete: "0", percentage: "0", progress: "0 0 0", maximum: "0", percentageNumber: 0, raw: {} },
    { service: "COB-3", Complete: "0", percentage: "0", progress: "0 0 0", maximum: "0", percentageNumber: 0, raw: {} },
    { service: "COB-4", Complete: "0", percentage: "0", progress: "0 0 0", maximum: "0", percentageNumber: 0, raw: {} },
    { service: "COB-5", Complete: "0", percentage: "0", progress: "0 0 0", maximum: "0", percentageNumber: 0, raw: {} },
    { service: "COB-6", Complete: "0", percentage: "0", progress: "0 0 0", maximum: "0", percentageNumber: 0, raw: {} }
  ],
  stageMetrics: [
    {
      completionPercentage: "0",
      closeOfBusinessStage: "APPLICATION",
      currentStatus: "Pending",
      completionPercentageNumber: 0,
      raw: {}
    },
    {
      completionPercentage: "0",
      closeOfBusinessStage: "SYSTEM WIDE",
      currentStatus: "Pending",
      completionPercentageNumber: 0,
      raw: {}
    },
    {
      completionPercentage: "0",
      closeOfBusinessStage: "REPORTING",
      currentStatus: "Pending",
      completionPercentageNumber: 0,
      raw: {}
    },
    {
      completionPercentage: "0",
      closeOfBusinessStage: "START OF DAY",
      currentStatus: "Pending",
      completionPercentageNumber: 0,
      raw: {}
    },
    {
      completionPercentage: "0",
      closeOfBusinessStage: "ONLINE",
      currentStatus: "Pending",
      completionPercentageNumber: 0,
      raw: {}
    }
  ],
  sourceDateTime: "14:32:04 20 FEB 2026",
  updatedAt: nowIso()
});

export const demoDates = (companyId: string): DatesResponse => ({
  companyId,
  lastWorkingDate: "2026-07-31",
  currentWorkingDate: "2026-08-03",
  updatedAt: nowIso(),
  raw: {
    companyId,
    lastWorkingDate: "2026-07-31",
    currentWorkingDate: "20260803"
  }
});

export const demoErrors = (companyId: string, businessClosureDate: string): EbEodErrorsResponse => ({
  companyId,
  businessClosureDate,
  count: 2,
  items: [
    {
      errorDetailId: "ERR-0001",
      rootErrorDetailId: "ERR-0001",
      isPrimaryRow: true,
      applicationId: "EB",
      errorMessage: "Posting mismatch in suspense account",
      businessClosureDate,
      isFixRequired: "YES",
      detailKey: "TXN12345",
      raw: {
        detailKey: "TXN12345",
        stackRef: "AA.ARRANGEMENT.ACTIVITY"
      }
    },
    {
      errorDetailId: "ERR-0002",
      rootErrorDetailId: "ERR-0002",
      isPrimaryRow: true,
      applicationId: "AA",
      errorMessage: "Contract update requires manual authorization",
      businessClosureDate,
      isFixRequired: "YES",
      detailKey: "AA98765",
      raw: {
        detailKey: "AA98765",
        severity: "HIGH"
      }
    }
  ],
  raw: {
    recordsTotal: 2
  }
});

export const demoErrorDetail = (errorDetailId: string): EbEodErrorDetail => ({
  errorDetailId,
  fatalErrorCount: 2,
  raw: {
    body: {
      fatalError: [{ reason: "DEMO-1" }, { reason: "DEMO-2" }]
    }
  }
});

export const demoNau = (): NauResponse => ({
  count: 2,
  totalSize: 2,
  pageSize: 99,
  pageStart: 1,
  pageToken: "DEMO,99",
  status: "success",
  updatedAt: nowIso(),
  items: [
    {
      id: "AAACT24110048CNSB4",
      arrangementId: "NEW",
      inputter: "OFFICER",
      date: "02 JUN 24 02:23",
      arrangementActivity: "AAACT24110048CNSB4",
      activityName: "New Activity for Arrangement",
      status: "IHLD",
      raw: {
        transactionType: "AAA"
      }
    },
    {
      id: "AAACT24110050CNSB5",
      arrangementId: "NEW",
      inputter: "OFFICER",
      date: "02 JUN 24 03:10",
      arrangementActivity: "AAACT24110050CNSB5",
      activityName: "Authorize Arrangement",
      status: "INAU",
      raw: {
        transactionType: "AAA"
      }
    }
  ],
  raw: {
    source: "DEMO"
  }
});

export const demoAgentStatus = (enquiryName = "LOCAL.AGENT.STATUS"): AgentStatusResponse => ({
  count: 3,
  items: [
    {
      id: "ROW-1",
      currentService: "BNK/OFS.MESSAGE.SERV",
      lastMessage: "_BNK/OFS.MESSAGE.SERVICE_OFS.M",
      lastContact: "13:00:06",
      raw: {}
    },
    {
      id: "ROW-2",
      currentService: "BNK/AA.SIMULATION.SE",
      lastMessage: "_BNK/AA.SIMULATION.SERVICE_AA.",
      lastContact: "12:58:50",
      raw: {}
    },
    {
      id: "ROW-3",
      currentService: "BNK/COMPANY.CREATION",
      lastMessage: "_BNK/COMPANY.CREATION.SERVICE_",
      lastContact: "13:00:16",
      raw: {}
    }
  ],
  ofsRequest: `ENQUIRY.SELECT,,INPUTT/****,${enquiryName}`,
  enquiryName,
  updatedAt: nowIso(),
  raw: {
    source: "DEMO"
  }
});

export const demoHealth = (): HealthResponse => ({
  checkedAt: nowIso(),
  authMode: "none",
  endpoints: [
    {
      name: "GET /irf-provider-container/api/v{version}/system/metrics/closeOfBusiness/status",
      ok: true,
      latencyMs: 35,
      status: 200,
      message: "OK (v2.2.0)"
    },
    {
      name: "GET /irf-provider-container/api/v{version}/system/metrics/closeOfBusiness/stages/status",
      ok: true,
      latencyMs: 35,
      status: 200,
      message: "OK (v2.2.0)"
    },
    {
      name: "GET /irf-provider-container/api/v{version}/reference/dates/{companyId} (DATES)",
      ok: true,
      latencyMs: 35,
      status: 200,
      message: "OK (v1.0.0)"
    },
    {
      name: "GET /irf-provider-container/api/v{version}/reference/companies",
      ok: true,
      latencyMs: 35,
      status: 200,
      message: "OK (v2.1.0)"
    },
    {
      name: "GET /irf-provider-container/api/v{version}/system/companies/{companyId}/errorMessages",
      ok: true,
      latencyMs: 35,
      status: 200,
      message: "OK (v2.2.0)"
    },
    {
      name: "PUT /irf-provider-container/api/v{version}/system/companies/{errorDetailId}/errorMessages",
      ok: true,
      latencyMs: 35,
      status: 200,
      message: "OK (v2.2.0)"
    },
    {
      name: "POST /TAFJRestServices/resources/ofs (LOCAL.UNAUTH.RECORDS)",
      ok: true,
      latencyMs: 35,
      status: 200,
      message: "OK"
    },
    {
      name: "GET /irf-provider-container/api/v{version}/system/services/{serviceId}",
      ok: true,
      latencyMs: 35,
      status: 200,
      message: "OK (v2.0.0)"
    },
    {
      name: "PUT /irf-provider-container/api/v{version}/system/tsaservice/{serviceId}/jobs",
      ok: true,
      latencyMs: 35,
      status: 200,
      message: "OK (v1.0.0)"
    }
  ]
});
