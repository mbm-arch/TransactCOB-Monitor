"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  CheckCircle2,
  Circle,
  Play,
  Plus,
  Trash2,
  Workflow,
  X,
  XCircle
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { apiFetch } from "@/lib/client/fetcher";
import translations from "@/lib/i18n/ui-translations.json";
import { cn } from "@/lib/utils";
import type {
  DatesResponse,
  EbEodErrorDetail,
  EbEodErrorsResponse,
  NauResponse,
  TsaStatusProxyResponse
} from "@/lib/types";

type NodeType =
  | "get-spf-mode"
  | "get-company"
  | "get-dates"
  | "get-aaa-to-delete"
  | "delete-all-unauth-aaa"
  | "get-eb-errors"
  | "get-eb-error-detail"
  | "put-eb-errors-resolve"
  | "get-service-catalog"
  | "get-service"
  | "put-tsa-service-jobs"
  | "get-work-profile"
  | "put-work-profile-agents";

type NodeId = string;
type FlowKind = "errors" | "nau" | "services";
type NodeLane = "left" | "center" | "right";
type NodeAnchor = "top" | "right" | "bottom" | "left";
type NodeMethod = "GET" | "PUT" | "POST" | "DELETE";
type ServiceOperation = "START" | "STOP" | "AUTO";
type UiLanguage = "es" | "en";
type TranslationDictionary = typeof translations;
type TranslationKey = keyof TranslationDictionary["es"];
type FlowStatus = "idle" | "running" | "success" | "error" | "stopped";
type DisplayStatus = FlowStatus | "ready" | "missing";
type FlowOutputValue = string | number | boolean | null | string[] | Record<string, number>;
type FlowOutput = Record<string, FlowOutputValue>;

type CatalogOption = {
  id: string;
  label: string;
  mnemonic?: string;
};

type CatalogsResponse = {
  companies: string[];
  companyOptions: CatalogOption[];
  companyError?: string;
  services: string[];
  serviceError?: string;
  workProfiles: string[];
  workProfileError?: string;
  deploymentMode?: "STANDALONE" | "CLOUD";
  tsaDynamic?: string;
  startTsmEnabled?: boolean;
  spfModeError?: string;
};

type WorkProfileProxyResponse = {
  workProfileId: string;
  profile: unknown;
  updatedAt: string;
  _trace?: unknown;
};

type WorkProfileUpdateProxyResponse = {
  workProfileId: string;
  agentsRequired: string;
  deploymentMode: "STANDALONE" | "CLOUD";
  endpointId: string;
  updateRequestBody: unknown;
  updateResponse: unknown;
  updatedAt: string;
  _trace?: unknown;
};

type NodeDefinition = {
  label: string;
  shortLabel: string;
  method: NodeMethod;
  apiLabel: string;
  requiredInputs: string[];
  outputs: string[];
};

type FlowBuildResult = {
  flow: AutomationFlow;
  addedPrerequisiteTypes: NodeType[];
};

type FlowNode = {
  id: NodeId;
  type: NodeType;
  lane: NodeLane;
  x: number;
  y: number;
  status: FlowStatus;
  manualInputs: Record<string, string>;
  output?: FlowOutput;
  resultText?: string;
  error?: string;
  durationMs?: number;
  companyOptions?: CatalogOption[];
  serviceOptions?: string[];
  workProfileOptions?: string[];
  errorOptions?: ErrorOption[];
  resultPayload?: unknown;
};

type FlowEdge = {
  id: string;
  from: NodeId;
  to: NodeId;
  label: string;
};

type AutomationFlow = {
  id: string;
  kind: FlowKind;
  title: string;
  nodes: FlowNode[];
  edges: FlowEdge[];
  selectedNodeId?: NodeId;
  createdAt: string;
};

type AutomationWorkspace = {
  storageVersion: number;
  activeFlowId: string;
  flows: AutomationFlow[];
};


type NodeExecutionResult = {
  output: FlowOutput;
  resultText: string;
  companyOptions?: CatalogOption[];
  serviceOptions?: string[];
  workProfileOptions?: string[];
  errorOptions?: ErrorOption[];
  resultPayload?: unknown;
};

type ErrorOption = {
  id: string;
  label: string;
};

const STORAGE_KEY = "cob-monitor-automation-flows-v7";
const WORKSPACE_STORAGE_VERSION = 7;
const MAX_SAVED_FLOWS = 10;
const NODE_WIDTH = 220;
const NODE_HEIGHT = 220;
const BOARD_WIDTH = 1120;
const MIN_BOARD_HEIGHT = 620;
const BOARD_VIEWPORT_HEIGHT = 820;
const MAX_NODE_CATALOG_OPTIONS = 80;
const LAYOUT_TOP = 56;
const NODE_VERTICAL_GAP = 96;
const METHOD_ORDER: NodeMethod[] = ["GET", "PUT", "POST", "DELETE"];
const LANE_X: Record<NodeLane, number> = {
  left: 80,
  center: Math.round((BOARD_WIDTH - NODE_WIDTH) / 2),
  right: BOARD_WIDTH - NODE_WIDTH - 80
};

const FLOW_KINDS: Record<
  FlowKind,
  {
    label: string;
    defaultTitle: string;
    nodeTypes: NodeType[];
  }
> = {
  errors: {
    label: "Flujo errores",
    defaultTitle: "Flujo nuevo",
    nodeTypes: ["get-spf-mode", "get-company", "get-dates", "get-eb-errors", "get-eb-error-detail", "put-eb-errors-resolve"]
  },
  nau: {
    label: "Flujo NAU",
    defaultTitle: "Flujo nuevo",
    nodeTypes: ["get-spf-mode", "get-aaa-to-delete", "delete-all-unauth-aaa"]
  },
  services: {
    label: "Flujo servicios",
    defaultTitle: "Flujo nuevo",
    nodeTypes: [
      "get-spf-mode",
      "get-service",
      "put-tsa-service-jobs",
      "get-work-profile",
      "put-work-profile-agents"
    ]
  }
};

const PALETTE_NODE_TYPES: NodeType[] = [
  "get-spf-mode",
  "get-company",
  "get-dates",
  "get-eb-errors",
  "get-eb-error-detail",
  "put-eb-errors-resolve",
  "get-aaa-to-delete",
  "delete-all-unauth-aaa",
  "get-service",
  "put-tsa-service-jobs",
  "get-work-profile",
  "put-work-profile-agents"
];

const EXECUTION_NODE_ORDER: NodeType[] = [
  "get-spf-mode",
  "get-company",
  "get-dates",
  "get-eb-errors",
  "get-eb-error-detail",
  "get-aaa-to-delete",
  "get-service",
  "get-work-profile",
  "put-eb-errors-resolve",
  "delete-all-unauth-aaa",
  "put-tsa-service-jobs",
  "put-work-profile-agents",
  "get-service-catalog"
];
const INPUT_LABELS: Record<string, string> = {
  deploymentMode: "DEPLOYMENT TYPE",
  companyId: "COMPANY",
  businessClosureDate: "BUSINESS CLOSURE DATE",
  errorDetailId: "ERROR DETAIL ID",
  errorDetailIds: "ERROR DETAIL IDS",
  errorDetailCounts: "ERROR DETAIL COUNTS",
  dateResolved: "DATE RESOLVED",
  aaaIds: "UNAUTH AA",
  serviceId: "SERVICE",
  serviceOperation: "SERVICE ACTION",
  workProfileId: "WORK PROFILE",
  workloadProfileId: "WORKLOAD PROFILE",
  agentsRequired: "AGENTS REQUIRED",
  tsaDynamic: "DYNAMIC MODE",
  startTsmEnabled: "START TSM",
  companyLabel: "COMPANY LABEL",
  companiesCount: "COMPANIES",
  currentWorkingDate: "CURRENT DATE",
  lastWorkingDate: "LAST DATE",
  errorRecordCount: "ERRORS",
  errorMultivalueCount: "ERROR ROWS",
  fatalErrorCount: "FATAL ERRORS",
  resolvedCount: "RESOLVED",
  deletedCount: "DELETED",
  failedCount: "FAILED",
  nauCount: "UNAUTH AA",
  servicesCount: "SERVICES",
  serviceControl: "SERVICE STATE",
  existsInTransact: "EXISTS",
  workProfilesCount: "WORK PROFILES"
};

const AUTO_PREREQUISITE_CHAINS: Record<NodeType, NodeType[]> = {
  "get-spf-mode": [],
  "get-company": ["get-spf-mode"],
  "get-dates": ["get-spf-mode", "get-company"],
  "get-eb-errors": ["get-spf-mode", "get-company", "get-dates"],
  "get-eb-error-detail": ["get-spf-mode", "get-company", "get-dates", "get-eb-errors"],
  "put-eb-errors-resolve": ["get-spf-mode", "get-company", "get-dates", "get-eb-errors"],
  "get-aaa-to-delete": ["get-spf-mode"],
  "delete-all-unauth-aaa": ["get-spf-mode", "get-aaa-to-delete"],
  "get-service-catalog": ["get-spf-mode"],
  "get-service": ["get-spf-mode"],
  "put-tsa-service-jobs": ["get-spf-mode", "get-service"],
  "get-work-profile": ["get-spf-mode", "get-service"],
  "put-work-profile-agents": ["get-spf-mode", "get-service", "get-work-profile"]
};

const LOGICAL_PREREQUISITES: Partial<Record<NodeType, NodeType[]>> = {
  "get-company": ["get-spf-mode"],
  "get-dates": ["get-company"],
  "get-eb-errors": ["get-dates"],
  "get-eb-error-detail": ["get-eb-errors"],
  "put-eb-errors-resolve": ["get-eb-errors"],
  "get-aaa-to-delete": ["get-spf-mode"],
  "delete-all-unauth-aaa": ["get-aaa-to-delete"],
  "get-service-catalog": ["get-spf-mode"],
  "get-service": ["get-spf-mode"],
  "put-tsa-service-jobs": ["get-service"],
  "get-work-profile": ["get-service"],
  "put-work-profile-agents": ["get-work-profile"]
};

const MANUAL_ONLY_INPUTS: Partial<Record<NodeType, string[]>> = {
  "put-tsa-service-jobs": ["serviceOperation"],
  "put-work-profile-agents": ["agentsRequired"]
};

const UPSTREAM_ONLY_INPUTS: Partial<Record<NodeType, string[]>> = {
  "get-work-profile": ["workProfileId"],
  "put-work-profile-agents": ["workProfileId", "deploymentMode"]
};

const PREFERRED_INPUT_PROVIDERS: Partial<Record<NodeType, Partial<Record<string, NodeType[]>>>> = {
  "get-company": { deploymentMode: ["get-spf-mode"] },
  "get-dates": { companyId: ["get-company"] },
  "get-eb-errors": { companyId: ["get-dates"], businessClosureDate: ["get-dates"] },
  "get-eb-error-detail": { errorDetailId: ["get-eb-errors"] },
  "put-eb-errors-resolve": {
    errorDetailIds: ["get-eb-errors"],
    errorDetailCounts: ["get-eb-errors"],
    dateResolved: ["get-eb-errors", "get-dates"]
  },
  "get-aaa-to-delete": { deploymentMode: ["get-spf-mode"] },
  "delete-all-unauth-aaa": { aaaIds: ["get-aaa-to-delete"] },
  "get-service-catalog": { deploymentMode: ["get-spf-mode"] },
  "get-service": { deploymentMode: ["get-spf-mode"] },
  "put-tsa-service-jobs": { serviceId: ["get-service"] },
  "get-work-profile": { workProfileId: ["get-service"] },
  "put-work-profile-agents": {
    workProfileId: ["get-work-profile"],
    deploymentMode: ["get-spf-mode"]
  }
};

const NODE_DEFINITIONS: Record<NodeType, NodeDefinition> = {
  "get-spf-mode": {
    label: "Get deployment type",
    shortLabel: "DEPLOYMENT",
    method: "GET",
    apiLabel: "Deployment type",
    requiredInputs: [],
    outputs: ["deploymentMode", "tsaDynamic", "startTsmEnabled"]
  },
  "get-company": {
    label: "Get company",
    shortLabel: "COMPANY",
    method: "GET",
    apiLabel: "Catalogo companias",
    requiredInputs: ["deploymentMode"],
    outputs: ["companyId", "companyLabel", "companiesCount"]
  },
  "get-dates": {
    label: "Get dates",
    shortLabel: "DATES",
    method: "GET",
    apiLabel: "Fechas operativas",
    requiredInputs: ["companyId"],
    outputs: ["companyId", "currentWorkingDate", "lastWorkingDate", "businessClosureDate", "dateResolved"]
  },
  "get-eb-errors": {
    label: "Get EB.EOD.ERROR",
    shortLabel: "EB.EOD.ERROR",
    method: "GET",
    apiLabel: "Errores EOD",
    requiredInputs: ["companyId", "businessClosureDate"],
    outputs: [
      "companyId",
      "businessClosureDate",
      "dateResolved",
      "errorRecordCount",
      "errorDetailId",
      "errorDetailIds",
      "errorDetailCounts",
      "errorMultivalueCount"
    ]
  },
  "get-eb-error-detail": {
    label: "Get describe EB.EOD.ERROR",
    shortLabel: "DETALLE ERROR",
    method: "GET",
    apiLabel: "Detalle EOD",
    requiredInputs: ["errorDetailId"],
    outputs: ["errorDetailId", "errorDetailIds", "errorDetailCounts", "dateResolved", "fatalErrorCount"]
  },
  "put-eb-errors-resolve": {
    label: "EB.EOD.ERROR resolve",
    shortLabel: "EOD RESOLVE",
    method: "PUT",
    apiLabel: "system/companies/{errorDetailId}/errorMessages",
    requiredInputs: ["errorDetailIds", "errorDetailCounts", "dateResolved"],
    outputs: ["resolvedCount", "failedCount"]
  },
  "get-aaa-to-delete": {
    label: "Get unauthorized AA",
    shortLabel: "UNAUTH AA",
    method: "GET",
    apiLabel: "Pending AA activities",
    requiredInputs: ["deploymentMode"],
    outputs: ["nauCount", "aaaIds"]
  },
  "delete-all-unauth-aaa": {
    label: "Borrar all unauth AAA",
    shortLabel: "BORRAR UNAUTH",
    method: "DELETE",
    apiLabel: "AA.ARRANGEMENT.ACTIVITY",
    requiredInputs: ["aaaIds"],
    outputs: ["deletedCount", "failedCount"]
  },
  "get-service-catalog": {
    label: "Get service catalog",
    shortLabel: "SERVICES",
    method: "GET",
    apiLabel: "Service catalog",
    requiredInputs: ["deploymentMode"],
    outputs: ["serviceId", "servicesCount"]
  },
  "get-service": {
    label: "Get service status",
    shortLabel: "SERVICE",
    method: "GET",
    apiLabel: "Service status",
    requiredInputs: ["deploymentMode"],
    outputs: ["serviceId", "servicesCount", "serviceControl", "workProfileId", "workloadProfileId", "existsInTransact"]
  },
  "put-tsa-service-jobs": {
    label: "Update service jobs",
    shortLabel: "TSA JOBS",
    method: "PUT",
    apiLabel: "Service jobs",
    requiredInputs: ["serviceId", "serviceOperation"],
    outputs: ["serviceId", "serviceOperation", "serviceControl"]
  },
  "get-work-profile": {
    label: "Get workload profile",
    shortLabel: "WORK PROFILE",
    method: "GET",
    apiLabel: "Profile detail",
    requiredInputs: ["workProfileId"],
    outputs: ["workProfileId", "workloadProfileId", "agentsRequired"]
  },
  "put-work-profile-agents": {
    label: "Update agents",
    shortLabel: "AGENTS",
    method: "PUT",
    apiLabel: "Agent capacity",
    requiredInputs: ["workProfileId", "agentsRequired", "deploymentMode"],
    outputs: ["workProfileId", "agentsRequired", "deploymentMode"]
  }
};

function isNodeType(value: unknown): value is NodeType {
  return typeof value === "string" && value in NODE_DEFINITIONS;
}

function isFlowKind(value: unknown): value is FlowKind {
  return typeof value === "string" && value in FLOW_KINDS;
}

function createId(prefix: string): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function getLaneFromX(x: number): NodeLane {
  const lanes: NodeLane[] = ["left", "center", "right"];
  return lanes.reduce((bestLane, lane) => {
    return Math.abs(LANE_X[lane] - x) < Math.abs(LANE_X[bestLane] - x) ? lane : bestLane;
  }, "center");
}

function isNodeLane(value: unknown): value is NodeLane {
  return value === "left" || value === "center" || value === "right";
}

function getNodeHeight(_node: FlowNode): number {
  return NODE_HEIGHT;
}

function getSerpentineLane(index: number): NodeLane {
  const lanes: NodeLane[] = ["left", "center", "right"];
  const row = Math.floor(index / lanes.length);
  const column = index % lanes.length;
  return lanes[row % 2 === 0 ? column : lanes.length - 1 - column];
}

function getSerpentineY(index: number): number {
  return LAYOUT_TOP + Math.floor(index / 3) * (NODE_HEIGHT + NODE_VERTICAL_GAP);
}

function orderNodesForLayout(nodes: FlowNode[], edges: FlowEdge[] = []): FlowNode[] {
  if (edges.length === 0) {
    return [...nodes].sort((left, right) => left.y - right.y || left.x - right.x);
  }

  const nodeById = new Map(nodes.map((node) => [node.id, node]));
  const inbound = new Map<NodeId, number>();
  const children = new Map<NodeId, NodeId[]>();
  for (const node of nodes) {
    inbound.set(node.id, 0);
    children.set(node.id, []);
  }

  for (const edge of edges) {
    if (!nodeById.has(edge.from) || !nodeById.has(edge.to)) {
      continue;
    }
    inbound.set(edge.to, (inbound.get(edge.to) ?? 0) + 1);
    children.get(edge.from)?.push(edge.to);
  }

  const ordered: FlowNode[] = [];
  const queued = [...nodes]
    .filter((node) => (inbound.get(node.id) ?? 0) === 0)
    .sort((left, right) => left.y - right.y || left.x - right.x);

  while (queued.length > 0) {
    const current = queued.shift();
    if (!current) {
      break;
    }
    ordered.push(current);

    for (const childId of children.get(current.id) ?? []) {
      const nextInbound = (inbound.get(childId) ?? 0) - 1;
      inbound.set(childId, nextInbound);
      if (nextInbound === 0) {
        const child = nodeById.get(childId);
        if (child) {
          queued.push(child);
          queued.sort((left, right) => left.y - right.y || left.x - right.x);
        }
      }
    }
  }

  if (ordered.length !== nodes.length) {
    const orderedIds = new Set(ordered.map((node) => node.id));
    ordered.push(
      ...nodes.filter((node) => !orderedIds.has(node.id)).sort((left, right) => left.y - right.y || left.x - right.x)
    );
  }

  return ordered;
}

function normalizeNodeLayout(nodes: FlowNode[], edges: FlowEdge[] = []): FlowNode[] {
  return orderNodesForLayout(nodes, edges).map((node, index) => {
    const lane = getSerpentineLane(index);
    return {
      ...node,
      lane,
      x: LANE_X[lane],
      y: getSerpentineY(index)
    };
  });
}

function getNodeSlotIndex(node: FlowNode): number {
  const row = Math.max(0, Math.round((node.y - LAYOUT_TOP) / (NODE_HEIGHT + NODE_VERTICAL_GAP)));
  const lane = getLaneFromX(node.x);
  const lanes = row % 2 === 0 ? (["left", "center", "right"] as const) : (["right", "center", "left"] as const);
  return row * 3 + Math.max(0, lanes.indexOf(lane));
}

function getNextNodeSlotIndex(nodes: FlowNode[]): number {
  const occupied = new Set(nodes.map(getNodeSlotIndex));
  let index = 0;
  while (occupied.has(index)) {
    index += 1;
  }
  return index;
}

function getNodeTypeExecutionRank(type: NodeType): number {
  const index = EXECUTION_NODE_ORDER.indexOf(type);
  return index >= 0 ? index : EXECUTION_NODE_ORDER.length;
}

function compareNodesForExecution(left: FlowNode, right: FlowNode): number {
  return getNodeTypeExecutionRank(left.type) - getNodeTypeExecutionRank(right.type) || getNodeSlotIndex(left) - getNodeSlotIndex(right);
}

function sourceAnchorForEdge(source: FlowNode, target: FlowNode): NodeAnchor {
  if (Math.abs(source.y - target.y) < NODE_HEIGHT / 2) {
    return target.x > source.x ? "right" : "left";
  }
  return target.y > source.y ? "bottom" : "top";
}

function targetAnchorForEdge(source: FlowNode, target: FlowNode): NodeAnchor {
  if (Math.abs(source.y - target.y) < NODE_HEIGHT / 2) {
    return target.x > source.x ? "left" : "right";
  }
  return target.y > source.y ? "top" : "bottom";
}

function anchorPoint(node: FlowNode, anchor: NodeAnchor): { x: number; y: number } {
  switch (anchor) {
    case "top":
      return { x: node.x + NODE_WIDTH / 2, y: node.y };
    case "right":
      return { x: node.x + NODE_WIDTH, y: node.y + NODE_HEIGHT / 2 };
    case "bottom":
      return { x: node.x + NODE_WIDTH / 2, y: node.y + NODE_HEIGHT };
    case "left":
      return { x: node.x, y: node.y + NODE_HEIGHT / 2 };
  }
}

function controlPoint(point: { x: number; y: number }, anchor: NodeAnchor, distance: number): { x: number; y: number } {
  switch (anchor) {
    case "top":
      return { x: point.x, y: point.y - distance };
    case "right":
      return { x: point.x + distance, y: point.y };
    case "bottom":
      return { x: point.x, y: point.y + distance };
    case "left":
      return { x: point.x - distance, y: point.y };
  }
}

function defaultOutputAnchor(node: FlowNode): NodeAnchor {
  const row = Math.max(0, Math.round((node.y - LAYOUT_TOP) / (NODE_HEIGHT + NODE_VERTICAL_GAP)));
  const lane = getLaneFromX(node.x);
  if (row % 2 === 0) {
    return lane === "right" ? "bottom" : "right";
  }
  return lane === "left" ? "bottom" : "left";
}

function getOutputAnchorForNode(flow: AutomationFlow, node: FlowNode): NodeAnchor {
  const outgoing = flow.edges.find((edge) => edge.from === node.id);
  const target = outgoing ? findNode(flow, outgoing.to) : undefined;
  return target ? sourceAnchorForEdge(node, target) : defaultOutputAnchor(node);
}

function getInputAnchorForNode(flow: AutomationFlow, node: FlowNode): NodeAnchor {
  const incoming = flow.edges.find((edge) => edge.to === node.id);
  const source = incoming ? findNode(flow, incoming.from) : undefined;
  return source ? targetAnchorForEdge(source, node) : "top";
}

function anchorClassName(anchor: NodeAnchor): string {
  switch (anchor) {
    case "top":
      return "-top-3 left-1/2 -translate-x-1/2";
    case "right":
      return "-right-3 top-1/2 -translate-y-1/2";
    case "bottom":
      return "-bottom-3 left-1/2 -translate-x-1/2";
    case "left":
      return "-left-3 top-1/2 -translate-y-1/2";
  }
}


function displayInputLabel(input: string): string {
  return input === "secuencia" ? "SEQUENCE" : INPUT_LABELS[input] ?? input;
}

function compactEdgeLabel(label: string): string {
  const displayLabel = splitEdgeLabel(label).map(displayInputLabel).join(", ") || label;
  return displayLabel.length > 20 ? `${displayLabel.slice(0, 17)}...` : displayLabel;
}

function getVisibleCatalogOptions(
  options: string[] | undefined,
  selectedValue: string,
  filterValue: string
): { options: string[]; total: number; filteredTotal: number; limited: boolean } {
  const allOptions = options ?? [];
  const filter = filterValue.trim().toUpperCase();
  const selected = selectedValue.trim();
  const matchedOptions = filter
    ? allOptions.filter((option) => option.toUpperCase().includes(filter))
    : allOptions;
  const visible: string[] = [];

  if (selected && allOptions.includes(selected)) {
    visible.push(selected);
  }

  for (const option of matchedOptions) {
    if (!visible.includes(option)) {
      visible.push(option);
    }
    if (visible.length >= MAX_NODE_CATALOG_OPTIONS) {
      break;
    }
  }

  return {
    options: visible,
    total: allOptions.length,
    filteredTotal: matchedOptions.length,
    limited: matchedOptions.length > visible.length
  };
}

function isValidSavedEdge(edge: FlowEdge, nodes: FlowNode[]): boolean {
  const source = nodes.find((node) => node.id === edge.from);
  const target = nodes.find((node) => node.id === edge.to);
  if (!source || !target || source.id === target.id) {
    return false;
  }

  const labels = splitEdgeLabel(edge.label);
  const sourceOutputs = new Set(getDefinition(source).outputs);
  const targetInputs = getDefinition(target).requiredInputs;
  if (labels.includes("secuencia")) {
    return targetInputs.length === 0;
  }
  return labels.length > 0 && labels.every((label) => sourceOutputs.has(label) && targetInputs.includes(label));
}

function createEmptyFlow(index: number, kind: FlowKind = "errors"): AutomationFlow {
  const id = createId("flow");
  return {
    id,
    kind,
    title: index <= 1 ? "Flujo nuevo" : `Flujo nuevo ${index}`,
    nodes: [],
    edges: [],
    createdAt: new Date().toISOString()
  };
}

function createDefaultWorkspace(): AutomationWorkspace {
  const flow = createEmptyFlow(1);
  return {
    storageVersion: WORKSPACE_STORAGE_VERSION,
    activeFlowId: flow.id,
    flows: [flow]
  };
}

function readNodeStringValue(node: FlowNode, keys: string[]): string | undefined {
  for (const key of keys) {
    const manualValue = node.manualInputs[key];
    if (typeof manualValue === "string" && manualValue.trim()) {
      return manualValue.trim();
    }
    const outputValue = node.output?.[key];
    if (typeof outputValue === "string" && outputValue.trim()) {
      return outputValue.trim();
    }
  }
  return undefined;
}

function migrateServiceCatalogNode(nodes: FlowNode[], edges: FlowEdge[]): { nodes: FlowNode[]; edges: FlowEdge[] } {
  const catalogNodes = nodes.filter((node) => node.type === "get-service-catalog");
  if (catalogNodes.length === 0) {
    return { nodes, edges };
  }

  const latestCatalogNode = [...catalogNodes].sort((left, right) => right.y - left.y || right.x - left.x)[0];
  const selectedServiceId = latestCatalogNode
    ? readNodeStringValue(latestCatalogNode, ["selectedServiceId", "serviceId"])
    : undefined;
  const serviceOptions = latestCatalogNode?.serviceOptions;
  const catalogNodeIds = new Set(catalogNodes.map((node) => node.id));

  return {
    nodes: nodes
      .filter((node) => !catalogNodeIds.has(node.id))
      .map((node) =>
        node.type === "get-service"
          ? {
              ...node,
              serviceOptions: node.serviceOptions ?? serviceOptions,
              manualInputs: {
                ...node.manualInputs,
                selectedServiceId: node.manualInputs.selectedServiceId || selectedServiceId || ""
              },
              output: selectedServiceId
                ? {
                    ...(node.output ?? {}),
                    serviceId: selectedServiceId
                  }
                : node.output
            }
          : node
      ),
    edges: edges.filter((edge) => !catalogNodeIds.has(edge.from) && !catalogNodeIds.has(edge.to))
  };
}

function normalizeLoadedWorkspace(value: unknown): AutomationWorkspace | null {
  if (!value || typeof value !== "object") {
    return null;
  }

  const candidate = value as Partial<AutomationWorkspace>;
  if (candidate.storageVersion !== WORKSPACE_STORAGE_VERSION) {
    return null;
  }

  if (!Array.isArray(candidate.flows) || candidate.flows.length === 0) {
    return null;
  }

  const flows = candidate.flows
    .filter((flow): flow is AutomationFlow => Boolean(flow && typeof flow === "object" && typeof flow.id === "string"))
    .map((flow, index) => {
      const rawNodes = Array.isArray(flow.nodes)
        ? flow.nodes.map((node) => ({
              ...node,
              type: isNodeType(node.type) ? node.type : "get-company",
              lane: isNodeLane(node.lane) ? node.lane : getLaneFromX(node.x),
              status: node.status === "running" ? "idle" : node.status ?? "idle",
              manualInputs: node.manualInputs ?? {}
            }))
        : [];
      const rawEdges = Array.isArray(flow.edges)
        ? flow.edges.filter((edge) => isValidSavedEdge(edge, rawNodes))
        : [];
      const migrated = migrateServiceCatalogNode(rawNodes, rawEdges);
      let migratedFlow: AutomationFlow = {
        id: flow.id,
        kind: isFlowKind(flow.kind) ? flow.kind : "errors",
        title: typeof flow.title === "string" && flow.title.trim() ? flow.title : `Flujo ${index + 1}`,
        nodes: migrated.nodes,
        edges: migrated.edges,
        selectedNodeId: flow.selectedNodeId,
        createdAt: typeof flow.createdAt === "string" ? flow.createdAt : new Date().toISOString()
      };
      for (const node of getOrderedNodes(migratedFlow)) {
        migratedFlow = autoConnectNode(migratedFlow, node.id);
      }
      const nodes = normalizeNodeLayout(migratedFlow.nodes, migratedFlow.edges);
      return {
        id: migratedFlow.id,
        kind: migratedFlow.kind,
        title: migratedFlow.title,
        nodes,
        edges: migratedFlow.edges,
        selectedNodeId: flow.selectedNodeId,
        createdAt: typeof flow.createdAt === "string" ? flow.createdAt : new Date().toISOString()
      };
    });

  if (flows.length === 0) {
    return null;
  }

  const activeFlowId =
    typeof candidate.activeFlowId === "string" && flows.some((flow) => flow.id === candidate.activeFlowId)
      ? candidate.activeFlowId
      : flows[0].id;

  return {
    storageVersion: WORKSPACE_STORAGE_VERSION,
    activeFlowId,
    flows
  };
}

function loadWorkspaceFromStorage(): AutomationWorkspace | null {
  if (typeof window === "undefined") {
    return null;
  }

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    return raw ? normalizeLoadedWorkspace(JSON.parse(raw)) : null;
  } catch {
    return null;
  }
}

function getDefinition(node: FlowNode | NodeType): NodeDefinition {
  const type = typeof node === "string" ? node : node.type;
  return NODE_DEFINITIONS[type];
}

function getBoardHeight(nodes: FlowNode[]): number {
  const deepestNode = nodes.reduce((maxY, node) => Math.max(maxY, node.y + getNodeHeight(node) + 64), MIN_BOARD_HEIGHT);
  return Math.max(MIN_BOARD_HEIGHT, deepestNode);
}

function splitEdgeLabel(label: string): string[] {
  return label
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

function isManualOnlyInput(node: FlowNode, input: string): boolean {
  return MANUAL_ONLY_INPUTS[node.type]?.includes(input) ?? false;
}

function isUpstreamOnlyInput(node: FlowNode, input: string): boolean {
  return UPSTREAM_ONLY_INPUTS[node.type]?.includes(input) ?? false;
}

function getConnectableInputs(node: FlowNode): string[] {
  return getDefinition(node).requiredInputs.filter((input) => !isManualOnlyInput(node, input));
}

function findNode(flow: AutomationFlow, nodeId: NodeId): FlowNode | undefined {
  return flow.nodes.find((node) => node.id === nodeId);
}

function getOrderedNodes(flow: AutomationFlow): FlowNode[] {
  return [...flow.nodes].sort((left, right) => getNodeSlotIndex(left) - getNodeSlotIndex(right));
}

function isFirstNode(flow: AutomationFlow, nodeId: NodeId): boolean {
  return getOrderedNodes(flow)[0]?.id === nodeId;
}

function requiresIncomingConnection(node: FlowNode, flow: AutomationFlow): boolean {
  return !isFirstNode(flow, node.id) || getDefinition(node).requiredInputs.length > 0;
}

function hasIncomingConnection(node: FlowNode, flow: AutomationFlow): boolean {
  return flow.edges.some((edge) => edge.to === node.id);
}

function missingInputMessage(inputs: string[]): string {
  const labels = inputs.map((input) => INPUT_LABELS[input] ?? input);
  return `Se necesita ${labels.join(", ")}. Conecta un endpoint anterior que entregue ese valor.`;
}

function getNewEdgeLabel(flow: AutomationFlow, from: NodeId, to: NodeId): string {
  const source = findNode(flow, from);
  const target = findNode(flow, to);
  if (!source || !target || source.id === target.id) {
    return "";
  }

  const targetInputs = getConnectableInputs(target);
  const alreadyProvided = new Set(
    flow.edges.filter((edge) => edge.to === target.id).flatMap((edge) => splitEdgeLabel(edge.label))
  );

  const label = getDefinition(source).outputs
    .filter((output) => targetInputs.includes(output))
    .filter((output) => !alreadyProvided.has(output))
    .join(", ");
  if (!label && targetInputs.length === 0 && !hasIncomingConnection(target, flow)) {
    return "secuencia";
  }
  return label;
}

function wouldCreateCycle(flow: AutomationFlow, from: NodeId, to: NodeId): boolean {
  const queue = [to];
  const visited = new Set<NodeId>();

  while (queue.length > 0) {
    const current = queue.shift();
    if (!current || visited.has(current)) {
      continue;
    }
    if (current === from) {
      return true;
    }
    visited.add(current);
    for (const edge of flow.edges) {
      if (edge.from === current) {
        queue.push(edge.to);
      }
    }
  }

  return false;
}

function canConnect(flow: AutomationFlow, from: NodeId, to: NodeId): boolean {
  if (from === to || flow.edges.some((edge) => edge.from === from && edge.to === to)) {
    return false;
  }
  const source = findNode(flow, from);
  const target = findNode(flow, to);
  if (!source || !target || wouldCreateCycle(flow, from, to)) {
    return false;
  }
  return getNewEdgeLabel(flow, from, to).length > 0;
}

function getAncestorNodeIds(flow: AutomationFlow, nodeId: NodeId): Set<NodeId> {
  const ancestors = new Set<NodeId>();
  const queue = flow.edges.filter((edge) => edge.to === nodeId).map((edge) => edge.from);

  while (queue.length > 0) {
    const current = queue.shift();
    if (!current || ancestors.has(current)) {
      continue;
    }
    ancestors.add(current);
    for (const edge of flow.edges) {
      if (edge.to === current) {
        queue.push(edge.from);
      }
    }
  }

  return ancestors;
}

function getUpstreamNodes(flow: AutomationFlow, nodeId: NodeId): FlowNode[] {
  const ancestors = getAncestorNodeIds(flow, nodeId);
  return getOrderedNodes(flow).filter((node) => ancestors.has(node.id));
}

function getProvidedInputs(node: FlowNode, flow: AutomationFlow): Set<string> {
  const provided = new Set<string>();
  const targetInputs = getConnectableInputs(node);

  for (const upstreamNode of getUpstreamNodes(flow, node.id)) {
    for (const output of getDefinition(upstreamNode).outputs) {
      if (targetInputs.includes(output)) {
        provided.add(output);
      }
    }
  }

  for (const edge of flow.edges) {
    if (edge.to !== node.id) {
      continue;
    }
    for (const label of splitEdgeLabel(edge.label)) {
      if (targetInputs.includes(label)) {
        provided.add(label);
      }
    }
  }

  for (const input of getDefinition(node).requiredInputs) {
    if (isUpstreamOnlyInput(node, input)) {
      continue;
    }
    const value = node.manualInputs[input];
    if (typeof value === "string" && value.trim().length > 0) {
      provided.add(input);
    }
  }

  return provided;
}

function getMissingLogicalPrerequisites(node: FlowNode, flow: AutomationFlow): NodeType[] {
  const requiredTypes = LOGICAL_PREREQUISITES[node.type] ?? [];
  if (requiredTypes.length === 0) {
    return [];
  }
  const upstreamTypes = new Set(getUpstreamNodes(flow, node.id).map((upstreamNode) => upstreamNode.type));
  return requiredTypes.filter((type) => !upstreamTypes.has(type));
}

function logicalPrerequisiteMessage(node: FlowNode, flow: AutomationFlow): string | null {
  const missing = getMissingLogicalPrerequisites(node, flow);
  if (missing.length === 0) {
    return null;
  }
  const labels = missing.map((type) => getDefinition(type).shortLabel).join(", ");
  return `${getDefinition(node).shortLabel} requiere evidencia previa de ${labels}. Agrega o enlaza esos pasos antes de ejecutar.`;
}

function appendEdge(flow: AutomationFlow, from: NodeId, to: NodeId): AutomationFlow {
  if (!canConnect(flow, from, to)) {
    return flow;
  }
  const label = getNewEdgeLabel(flow, from, to);
  return {
    ...flow,
    edges: [
      ...flow.edges,
      {
        id: createId("edge"),
        from,
        to,
        label
      }
    ]
  };
}

function findBestInputProvider(flow: AutomationFlow, target: FlowNode, input: string): FlowNode | undefined {
  const candidates = getOrderedNodes(flow)
    .filter((node) => node.id !== target.id)
    .filter((node) => getDefinition(node).outputs.includes(input))
    .filter((node) => !wouldCreateCycle(flow, node.id, target.id));

  const preferredTypes = PREFERRED_INPUT_PROVIDERS[target.type]?.[input] ?? [];
  for (const preferredType of preferredTypes) {
    const preferred = [...candidates].reverse().find((node) => node.type === preferredType);
    if (preferred) {
      return preferred;
    }
  }

  return [...candidates].reverse()[0];
}

function rebuildAutomaticEdges(flow: AutomationFlow): AutomationFlow {
  let nextFlow: AutomationFlow = {
    ...flow,
    edges: []
  };

  for (const target of getOrderedNodes(flow).sort(compareNodesForExecution)) {
    for (const input of getConnectableInputs(target)) {
      const currentTarget = findNode(nextFlow, target.id);
      if (!currentTarget || getProvidedInputs(currentTarget, nextFlow).has(input)) {
        continue;
      }
      const provider = findBestInputProvider(nextFlow, currentTarget, input);
      if (provider) {
        nextFlow = appendEdge(nextFlow, provider.id, currentTarget.id);
      }
    }
  }

  return nextFlow;
}

function autoConnectNode(flow: AutomationFlow, _nodeId: NodeId): AutomationFlow {
  return rebuildAutomaticEdges(flow);
}

function buildFlowWithSmartNode(flow: AutomationFlow, type: NodeType): FlowBuildResult {
  const addedPrerequisiteTypes: NodeType[] = [];
  const ensuredNodeIds: NodeId[] = [];
  let nodes = [...flow.nodes];

  function ensureNode(prerequisiteType: NodeType): FlowNode {
    const existing = [...nodes].reverse().find((node) => node.type === prerequisiteType);
    if (existing) {
      ensuredNodeIds.push(existing.id);
      return existing;
    }
    const node = createNode(prerequisiteType, getNextNodeSlotIndex(nodes));
    nodes = [...nodes, node];
    ensuredNodeIds.push(node.id);
    addedPrerequisiteTypes.push(prerequisiteType);
    return node;
  }

  for (const prerequisiteType of AUTO_PREREQUISITE_CHAINS[type] ?? []) {
    ensureNode(prerequisiteType);
  }

  const node = createNode(type, getNextNodeSlotIndex(nodes));
  nodes = [...nodes, node];

  let nextFlow: AutomationFlow = {
    ...flow,
    title: flow.title || "Flujo nuevo",
    selectedNodeId: node.id,
    nodes
  };

  nextFlow = rebuildAutomaticEdges(nextFlow);

  return {
    flow: nextFlow,
    addedPrerequisiteTypes
  };
}

function getMissingInputs(node: FlowNode, flow: AutomationFlow): string[] {
  const provided = getProvidedInputs(node, flow);
  return getDefinition(node).requiredInputs.filter((input) => !provided.has(input));
}

function getDisplayStatus(node: FlowNode, flow: AutomationFlow): DisplayStatus {
  if (node.status !== "idle") {
    return node.status;
  }
  if (!isFirstNode(flow, node.id) && !hasIncomingConnection(node, flow)) {
    return "missing";
  }
  return getMissingInputs(node, flow).length > 0 ? "missing" : "ready";
}

function isGetNode(node: FlowNode): boolean {
  return getDefinition(node).method === "GET";
}

function isMutationNode(node: FlowNode): boolean {
  return getDefinition(node).method !== "GET";
}

function shouldAutoRunGetNode(node: FlowNode, flow: AutomationFlow): boolean {
  if (!isGetNode(node) || node.status !== "idle" || logicalPrerequisiteMessage(node, flow)) {
    return false;
  }
  if (!isFirstNode(flow, node.id) && !hasIncomingConnection(node, flow)) {
    return false;
  }
  const inputs = resolveRuntimeInputs(node, flow, new Map());
  return getMissingRuntimeInputs(node, inputs).length === 0;
}

function statusLabel(status: DisplayStatus, t: (key: TranslationKey) => string): string {
  switch (status) {
    case "ready":
      return t("automationStatusReady");
    case "missing":
      return t("automationStatusMissing");
    case "running":
      return t("automationStatusRunning");
    case "success":
      return t("automationStatusSuccess");
    case "error":
      return t("automationStatusError");
    case "stopped":
      return t("automationStatusStopped");
    default:
      return t("automationStatusIdle");
  }
}

function badgeVariant(status: DisplayStatus): "default" | "success" | "warning" | "danger" {
  if (status === "success" || status === "ready") {
    return "success";
  }
  if (status === "error" || status === "missing") {
    return "danger";
  }
  if (status === "running" || status === "stopped") {
    return "warning";
  }
  return "default";
}

function nodeClassName(status: DisplayStatus): string {
  switch (status) {
    case "ready":
      return "border-primary/40 bg-primary/5";
    case "running":
      return "border-primary/80 bg-primary/10 shadow-md shadow-primary/10";
    case "success":
      return "border-success/70 bg-success/10";
    case "error":
    case "missing":
      return "border-danger/70 bg-danger/10";
    case "stopped":
      return "border-warning/70 bg-warning/10";
    default:
      return "border-border bg-white";
  }
}

function statusIcon(status: DisplayStatus) {
  if (status === "success" || status === "ready") {
    return <CheckCircle2 size={14} />;
  }
  if (status === "running") {
    return <Workflow size={14} className="animate-spin" />;
  }
  if (status === "error" || status === "missing") {
    return <XCircle size={14} />;
  }
  return <Circle size={14} />;
}

function formatDuration(durationMs?: number): string {
  return typeof durationMs === "number" ? `${durationMs} ms` : "";
}

function joinUniqueValues(values: Array<string | null | undefined>): string {
  return Array.from(
    new Set(
      values
        .map((value) => value?.trim())
        .filter((value): value is string => Boolean(value))
    )
  ).join(" ");
}

function createNode(type: NodeType, index: number): FlowNode {
  const lane = getSerpentineLane(index);
  const x = LANE_X[lane];
  const y = getSerpentineY(index);
  const manualInputs: Record<string, string> = {};

  if (type === "get-company") {
    manualInputs.selectedCompanyId = "";
  }
  if (type === "get-service-catalog" || type === "get-service") {
    manualInputs.selectedServiceId = "";
  }
  if (type === "put-tsa-service-jobs") {
    manualInputs.serviceOperation = "";
  }
  if (type === "put-work-profile-agents") {
    manualInputs.agentsRequired = "";
  }

  return {
    id: createId(type),
    type,
    lane,
    x,
    y,
    status: "idle",
    manualInputs
  };
}

function buildExecutionOrder(flow: AutomationFlow): FlowNode[] {
  const inbound = new Map<NodeId, number>();
  const children = new Map<NodeId, NodeId[]>();
  const nodeById = new Map(flow.nodes.map((node) => [node.id, node]));

  for (const node of flow.nodes) {
    inbound.set(node.id, 0);
    children.set(node.id, []);
  }

  for (const edge of flow.edges) {
    if (!nodeById.has(edge.from) || !nodeById.has(edge.to)) {
      continue;
    }
    inbound.set(edge.to, (inbound.get(edge.to) ?? 0) + 1);
    children.get(edge.from)?.push(edge.to);
  }

  const ordered: FlowNode[] = [];
  const queue = flow.nodes.filter((node) => (inbound.get(node.id) ?? 0) === 0).sort(compareNodesForExecution);

  while (queue.length > 0) {
    const current = queue.shift();
    if (!current) {
      break;
    }
    ordered.push(current);

    for (const childId of children.get(current.id) ?? []) {
      const nextInbound = (inbound.get(childId) ?? 0) - 1;
      inbound.set(childId, nextInbound);
      if (nextInbound === 0) {
        const child = nodeById.get(childId);
        if (child) {
          queue.push(child);
          queue.sort(compareNodesForExecution);
        }
      }
    }
  }

  return ordered.length === flow.nodes.length ? ordered : flow.nodes;
}

function resolveRuntimeInputs(node: FlowNode, flow: AutomationFlow, outputsByNode: Map<NodeId, FlowOutput>): FlowOutput {
  const inputs: FlowOutput = {};
  const visited = new Set<NodeId>();

  function mergeOutput(output: FlowOutput | undefined, labels: string[] = []) {
    if (!output) {
      return;
    }
    for (const [key, value] of Object.entries(output)) {
      if (!isManualOnlyInput(node, key) && inputs[key] === undefined) {
        inputs[key] = value;
      }
    }
    for (const label of labels) {
      if (!isManualOnlyInput(node, label) && output[label] !== undefined) {
        inputs[label] = output[label];
      }
    }
  }

  function visitUpstream(currentNodeId: NodeId) {
    for (const edge of flow.edges.filter((candidate) => candidate.to === currentNodeId)) {
      if (visited.has(edge.from)) {
        continue;
      }
      visited.add(edge.from);
      visitUpstream(edge.from);
      mergeOutput(outputsByNode.get(edge.from) ?? findNode(flow, edge.from)?.output, splitEdgeLabel(edge.label));
    }
  }

  visitUpstream(node.id);

  for (const key of getDefinition(node).requiredInputs) {
    if (isUpstreamOnlyInput(node, key)) {
      continue;
    }
    const value = node.manualInputs[key];
    if (typeof value === "string" && value.trim().length > 0) {
      inputs[key] = value.trim();
    }
  }

  return inputs;
}

function isEmptyOutputValue(value: FlowOutputValue | undefined): boolean {
  if (value === null || value === undefined) {
    return true;
  }
  if (Array.isArray(value)) {
    return value.length === 0;
  }
  if (typeof value === "object") {
    return Object.keys(value).length === 0;
  }
  return String(value).trim().length === 0;
}

function getMissingRuntimeInputs(node: FlowNode, inputs: FlowOutput): string[] {
  return getDefinition(node).requiredInputs.filter((input) => {
    if (isManualOnlyInput(node, input)) {
      return !node.manualInputs[input]?.trim();
    }
    return isEmptyOutputValue(inputs[input]);
  });
}

function collectDownstreamNodeIds(flow: AutomationFlow, nodeId: NodeId): Set<NodeId> {
  const downstream = new Set<NodeId>();
  const queue = [nodeId];

  while (queue.length > 0) {
    const current = queue.shift();
    if (!current) {
      break;
    }

    for (const edge of flow.edges) {
      if (edge.from !== current || downstream.has(edge.to)) {
        continue;
      }
      downstream.add(edge.to);
      queue.push(edge.to);
    }
  }

  downstream.delete(nodeId);
  return downstream;
}

function readAbortMessage(error: unknown): string {
  if (error instanceof DOMException && error.name === "AbortError") {
    return "Ejecucion detenida por el usuario.";
  }
  if (error instanceof Error) {
    return error.message;
  }
  return "Error inesperado durante la ejecucion.";
}

function getErrorDetailOptions(payload: EbEodErrorsResponse): ErrorOption[] {
  const uniqueIds = new Set<string>();
  const options: ErrorOption[] = [];
  for (const item of payload.items) {
    const id = item.errorDetailId?.trim();
    if (!id || uniqueIds.has(id)) {
      continue;
    }
    uniqueIds.add(id);
    options.push({
      id,
      label: id
    });
  }
  return options;
}

function countErrorRecords(payload: EbEodErrorsResponse): number {
  const realIds = getErrorDetailOptions(payload);
  if (realIds.length > 0) {
    return realIds.length;
  }

  const grouped = new Set<string>();
  for (const item of payload.items) {
    if (item.rootErrorDetailId) {
      grouped.add(item.rootErrorDetailId);
    }
  }
  return grouped.size || payload.count;
}

function normalizeFieldName(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, "");
}

function findStringField(value: unknown, keys: string[]): string | null {
  const targets = new Set(keys.map(normalizeFieldName));
  const queue: unknown[] = [value];
  const seen = new Set<object>();

  while (queue.length > 0) {
    const current = queue.shift();
    if (!current || typeof current !== "object") {
      continue;
    }
    if (seen.has(current)) {
      continue;
    }
    seen.add(current);

    if (Array.isArray(current)) {
      queue.push(...current);
      continue;
    }

    for (const [key, entryValue] of Object.entries(current as Record<string, unknown>)) {
      if (targets.has(normalizeFieldName(key))) {
        const text = String(entryValue ?? "").trim();
        if (text) {
          return text;
        }
      }
      if (entryValue && typeof entryValue === "object") {
        queue.push(entryValue);
      }
    }
  }

  return null;
}

function normalizeServiceOperation(value: FlowOutputValue | undefined): ServiceOperation {
  const operation = String(value ?? "").trim().toUpperCase();
  if (operation === "START" || operation === "STOP" || operation === "AUTO") {
    return operation;
  }
  throw new Error("La operacion de servicio debe ser START, STOP o AUTO.");
}

function normalizeAgentsRequiredForFlow(value: FlowOutputValue | undefined): string {
  const agentsRequired = String(value ?? "").trim();
  if (!/^[1-9]\d*$/.test(agentsRequired)) {
    throw new Error("TSA.WORKLOAD agentsRequired debe ser un numero entero positivo.");
  }
  return agentsRequired;
}

function readWorkProfileId(inputs: FlowOutput): string {
  const workProfileId = String(inputs.workProfileId ?? inputs.workloadProfileId ?? "").trim();
  if (!workProfileId) {
    throw new Error(missingInputMessage(["workProfileId"]));
  }
  return workProfileId;
}


function readAgentsRequiredFromProfile(profile: unknown): string | null {
  return findStringField(profile, ["agentsRequired", "agents.required", "AGENTS.REQUIRED", "agentRequired"]);
}

function assertTsaServiceExists(inputs: FlowOutput): void {
  const exists = inputs.existsInTransact;
  if (!(exists === true || String(exists).toLowerCase() === "true")) {
    throw new Error("Primero ejecuta Get service status y confirma que el servicio existe en Transact.");
  }
}

async function executeNode(node: FlowNode, inputs: FlowOutput, signal: AbortSignal): Promise<NodeExecutionResult> {
  if (node.type === "get-spf-mode") {
    const payload = await apiFetch<CatalogsResponse>("/api/catalogs", { signal });
    if (payload.spfModeError) {
      throw new Error(`No se pudo validar el tipo de despliegue: ${payload.spfModeError}`);
    }
    const deploymentMode = payload.deploymentMode ?? "STANDALONE";
    const tsaDynamic = payload.tsaDynamic ?? "";
    const startTsmEnabled = Boolean(payload.startTsmEnabled);
    return {
      resultPayload: payload,
      output: {
        deploymentMode,
        tsaDynamic,
        startTsmEnabled
      },
      resultText: `Deployment type: ${deploymentMode}${tsaDynamic ? ` (dynamic=${tsaDynamic})` : ""}.`
    };
  }

  if (node.type === "get-company") {
    const payload = await apiFetch<CatalogsResponse>("/api/catalogs", { signal });
    if (payload.companyError) {
      throw new Error(payload.companyError);
    }

    const options: CatalogOption[] = payload.companyOptions.length
      ? payload.companyOptions
      : payload.companies.map((companyId) => ({ id: companyId, label: companyId }));
    const requestedCompanyId = node.manualInputs.selectedCompanyId?.trim().toUpperCase();
    const selected =
      options.find((option) => option.id.toUpperCase() === requestedCompanyId) ??
      options.find((option) => option.mnemonic?.toUpperCase() === "BNK") ??
      options[0];

    if (!selected) {
      throw new Error("No se logro cargar compania.");
    }

    return {
      companyOptions: options,
      output: {
        companyId: selected.id,
        companyLabel: selected.label,
        companiesCount: options.length
      },
      resultText: `${selected.label} seleccionado (${options.length} companias).`
    };
  }

  if (node.type === "get-dates") {
    const companyId = String(inputs.companyId);
    const payload = await apiFetch<DatesResponse>(`/api/dates/${encodeURIComponent(companyId)}`, { signal });
    const businessClosureDate = joinUniqueValues([payload.lastWorkingDate, payload.currentWorkingDate]);
    return {
      output: {
        companyId,
        currentWorkingDate: payload.currentWorkingDate,
        lastWorkingDate: payload.lastWorkingDate,
        businessClosureDate,
        dateResolved: payload.currentWorkingDate
      },
      resultText: `Fechas para EB.EOD.ERROR: ${businessClosureDate || "N/A"}.`
    };
  }

  if (node.type === "get-eb-errors") {
    const companyId = String(inputs.companyId);
    const businessClosureDate = String(inputs.businessClosureDate);
    const params = new URLSearchParams({ companyId, businessClosureDate });
    const payload = await apiFetch<EbEodErrorsResponse>(`/api/errors?${params.toString()}`, { signal });
    const errorOptions = getErrorDetailOptions(payload);
    const errorRecordCount = countErrorRecords(payload);
    const errorDetailIds = errorOptions.map((option) => option.id);
    const errorDetailCounts = Object.fromEntries(
      errorDetailIds.map((errorDetailId) => [
        errorDetailId,
        Math.max(1, payload.items.filter((item) => item.rootErrorDetailId === errorDetailId).length)
      ])
    );
    const selectedErrorDetailId = errorOptions.length === 1 ? errorOptions[0].id : null;
    const suffix =
      errorOptions.length > 1
        ? " Selecciona un ID en el nodo de detalle."
        : errorOptions.length === 0 && errorRecordCount > 0
          ? " El payload no incluye un errorDetailId consultable."
          : "";
    return {
      errorOptions,
      resultPayload: payload,
      output: {
        errorRecordCount,
        errorDetailId: selectedErrorDetailId,
        errorDetailIds,
        errorDetailCounts,
        dateResolved: inputs.dateResolved ?? null,
        companyId,
        businessClosureDate,
        errorMultivalueCount: payload.count
      },
      resultText: `${errorRecordCount} registro${errorRecordCount === 1 ? "" : "s"} EB.EOD.ERROR para ${companyId} / ${businessClosureDate}.${suffix}`
    };
  }

  if (node.type === "get-eb-error-detail") {
    const errorDetailId = String(inputs.errorDetailId);
    const payload = await apiFetch<EbEodErrorDetail>(`/api/errors/${encodeURIComponent(errorDetailId)}`, { signal });
    const fatalErrorCount = Math.max(payload.fatalErrorCount, 1);
    return {
      resultPayload: payload,
      output: {
        errorDetailId,
        errorDetailIds: [errorDetailId],
        errorDetailCounts: {
          [errorDetailId]: fatalErrorCount
        },
        dateResolved: inputs.dateResolved ?? null,
        fatalErrorCount: payload.fatalErrorCount
      },
      resultText: `Detalle ${errorDetailId}: ${payload.fatalErrorCount} error${payload.fatalErrorCount === 1 ? "" : "es"} fatal${payload.fatalErrorCount === 1 ? "" : "es"}.`
    };
  }

  if (node.type === "put-eb-errors-resolve") {
    const rawErrorDetailIds = inputs.errorDetailIds;
    const errorDetailIds = Array.isArray(rawErrorDetailIds)
      ? rawErrorDetailIds.map(String).filter(Boolean)
      : String(rawErrorDetailIds ?? "")
          .split(",")
          .map((entry) => entry.trim())
          .filter(Boolean);
    if (errorDetailIds.length === 0) {
      throw new Error(missingInputMessage(["errorDetailIds"]));
    }
    const errorDetailCounts =
      inputs.errorDetailCounts && typeof inputs.errorDetailCounts === "object" && !Array.isArray(inputs.errorDetailCounts)
        ? inputs.errorDetailCounts
        : undefined;
    const payload = await apiFetch<{ total: number; success: number; failed: number }>("/api/errors/resolve", {
      method: "POST",
      signal,
      body: JSON.stringify({
        errorDetailIds,
        errorDetailCounts,
        dateResolved: String(inputs.dateResolved),
        actor: "automation",
        comment: "Flujo / Automatizacion"
      })
    });
    return {
      output: {
        resolvedCount: payload.success,
        failedCount: payload.failed
      },
      resultPayload: payload,
      resultText: `EB.EOD.ERROR resolve ejecutado para ${payload.success} ID(s); fallidos ${payload.failed}.`
    };
  }

  if (node.type === "get-aaa-to-delete") {
    const payload = await apiFetch<NauResponse>("/api/nau", { signal });
    const aaaIds = payload.items.map((item) => item.arrangementActivity || item.id).filter(Boolean);
    return {
      output: {
        nauCount: payload.count,
        aaaIds
      },
      resultPayload: payload,
      resultText: `${payload.count} UNAUTH AAA encontrados.`
    };
  }

  if (node.type === "delete-all-unauth-aaa") {
    const rawAaaIds = inputs.aaaIds;
    const activityIds = Array.isArray(rawAaaIds)
      ? rawAaaIds.map(String).filter(Boolean)
      : String(rawAaaIds ?? "")
          .split(",")
          .map((entry) => entry.trim())
          .filter(Boolean);
    if (activityIds.length === 0) {
      throw new Error(missingInputMessage(["aaaIds"]));
    }
    const payload = await apiFetch<{ total: number; success: number; failed: number }>("/api/nau/process", {
      method: "POST",
      signal,
      body: JSON.stringify({
        activityIds,
        actor: "automation",
        comment: "Flujo / Automatizacion"
      })
    });
    return {
      output: {
        deletedCount: payload.success,
        failedCount: payload.failed
      },
      resultPayload: payload,
      resultText:
        payload.failed > 0
          ? `Borrar UNAUTH AAA termino con fallos: ${payload.success} procesados; fallidos ${payload.failed}.`
          : `Borrar UNAUTH AAA OK: ${payload.success} procesados; fallidos 0.`
    };
  }

  if (node.type === "get-service-catalog") {
    const payload = await apiFetch<CatalogsResponse>("/api/catalogs", { signal });
    if (payload.serviceError) {
      throw new Error(payload.serviceError);
    }
    const selectedServiceId =
      payload.services.find((service) => service === node.manualInputs.selectedServiceId) ?? payload.services[0];
    if (!selectedServiceId) {
      throw new Error("No se logro cargar el catalogo de servicios.");
    }
    return {
      serviceOptions: payload.services,
      resultPayload: payload,
      output: {
        serviceId: selectedServiceId,
        servicesCount: payload.services.length
      },
      resultText: `${selectedServiceId} seleccionado (${payload.services.length} servicio${payload.services.length === 1 ? "" : "s"}).`
    };
  }

  if (node.type === "get-service") {
    const catalogPayload = await apiFetch<CatalogsResponse>("/api/catalogs", { signal });
    if (catalogPayload.serviceError) {
      throw new Error(catalogPayload.serviceError);
    }
    const requestedServiceId = String(node.manualInputs.selectedServiceId ?? inputs.serviceId ?? "").trim();
    const serviceId = catalogPayload.services.find((service) => service === requestedServiceId) ?? catalogPayload.services[0];
    if (!serviceId) {
      throw new Error("No se logro cargar el catalogo de servicios.");
    }
    const params = new URLSearchParams({ serviceId });
    const payload = await apiFetch<TsaStatusProxyResponse>(`/api/tsa/status?${params.toString()}`, { signal });
    const workProfileId = payload.workloadProfileId ?? payload.workloadProfileIds?.[0] ?? null;
    return {
      serviceOptions: catalogPayload.services,
      resultPayload: payload,
      output: {
        serviceId: payload.serviceId,
        servicesCount: catalogPayload.services.length,
        serviceControl: payload.serviceControl ?? null,
        workProfileId,
        workloadProfileId: workProfileId,
        existsInTransact: payload.existsInTransact
      },
      resultText: payload.existsInTransact
        ? `Servicio ${payload.serviceId}: ${payload.serviceControl ?? "sin estado"}${workProfileId ? `; perfil ${workProfileId}` : "; sin perfil"}.`
        : payload.message ?? `Servicio ${payload.serviceId} no encontrado.`
    };
  }

  if (node.type === "put-tsa-service-jobs") {
    assertTsaServiceExists(inputs);
    const serviceId = String(inputs.serviceId);
    const operation = normalizeServiceOperation(inputs.serviceOperation);
    const payload = await apiFetch<{
      serviceId: string;
      operation: ServiceOperation;
      operationResponse: unknown;
      operationRequestBody: unknown;
      status?: TsaStatusProxyResponse;
    }>("/api/tsa/operate", {
      method: "POST",
      signal,
      body: JSON.stringify({
        serviceId,
        operation,
        actor: "automation",
        comment: "Flujo / Automatizacion service jobs"
      })
    });
    return {
      resultPayload: payload,
      output: {
        serviceId: payload.serviceId,
        serviceOperation: payload.operation,
        serviceControl: payload.status?.serviceControl ?? null,
        workProfileId: payload.status?.workloadProfileId ?? null,
        workloadProfileId: payload.status?.workloadProfileId ?? null
      },
      resultText: `Service jobs ${payload.operation} ejecutado para ${payload.serviceId}.`
    };
  }

  if (node.type === "get-work-profile") {
    const workProfileId = readWorkProfileId(inputs);
    const params = new URLSearchParams({ workProfileId });
    const payload = await apiFetch<WorkProfileProxyResponse>(`/api/tsa/work-profile?${params.toString()}`, { signal });
    const agentsRequired = readAgentsRequiredFromProfile(payload.profile);
    return {
      resultPayload: payload,
      output: {
        workProfileId: payload.workProfileId,
        workloadProfileId: payload.workProfileId,
        agentsRequired
      },
      resultText: agentsRequired
        ? `Work profile ${payload.workProfileId}: agentsRequired ${agentsRequired}.`
        : `Work profile ${payload.workProfileId} cargado; sin agentsRequired visible en la respuesta.`
    };
  }

  if (node.type === "put-work-profile-agents") {
    const workProfileId = readWorkProfileId(inputs);
    const agentsRequired = normalizeAgentsRequiredForFlow(node.manualInputs.agentsRequired);
    const payload = await apiFetch<WorkProfileUpdateProxyResponse>("/api/tsa/work-profile", {
      method: "PUT",
      signal,
      body: JSON.stringify({
        workProfileId,
        agentsRequired,
        actor: "automation",
        comment: "Flujo / Automatizacion agentes TSA.WORKLOAD"
      })
    });
    return {
      resultPayload: payload,
      output: {
        workProfileId: payload.workProfileId,
        workloadProfileId: payload.workProfileId,
        agentsRequired: payload.agentsRequired,
        deploymentMode: payload.deploymentMode
      },
      resultText: `Agentes actualizados a ${payload.agentsRequired} en modo ${payload.deploymentMode}.`
    };
  }

  throw new Error("Tipo de nodo no soportado.");
}

type CobAutomationPanelProps = {
  language: UiLanguage;
};

export function CobAutomationPanel({ language }: CobAutomationPanelProps) {
  const [workspace, setWorkspace] = useState<AutomationWorkspace>(() => createDefaultWorkspace());
  const [hydrated, setHydrated] = useState(false);
  const [logs, setLogs] = useState<string[]>([]);
  const [saveMessage, setSaveMessage] = useState("Guardado local");
  const [isRunning, setIsRunning] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const stopRequestedRef = useRef(false);

  function t(key: TranslationKey): string {
    return translations[language][key] ?? translations.es[key];
  }
  function defaultFlowTitle(index: number): string {
    const baseTitle = t("automationFlowPlaceholder");
    return index <= 1 ? baseTitle : `${baseTitle} ${index}`;
  }

  function displayFlowTitle(flow: AutomationFlow, index: number): string {
    const title = flow.title.trim();
    const generatedTitle = title.match(/^(?:Flujo nuevo|New flow)(?:\s+(\d+))?$/i);
    if (!generatedTitle) {
      return title || defaultFlowTitle(index + 1);
    }
    return defaultFlowTitle(Number(generatedTitle[1] ?? index + 1));
  }

  useEffect(() => {
    const loadedWorkspace = loadWorkspaceFromStorage();
    if (loadedWorkspace) {
      setWorkspace(loadedWorkspace);
    }
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!hydrated || typeof window === "undefined") {
      return;
    }
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(workspace));
    } catch {
      // Local storage is a convenience for draft flows.
    }
  }, [hydrated, workspace]);

  const activeFlow = useMemo(
    () => workspace.flows.find((flow) => flow.id === workspace.activeFlowId) ?? workspace.flows[0],
    [workspace]
  );
  const boardHeight = useMemo(() => getBoardHeight(activeFlow.nodes), [activeFlow.nodes]);
  const paletteGroups = METHOD_ORDER.map((method) => ({
    method,
    nodeTypes: PALETTE_NODE_TYPES.filter((type) => getDefinition(type).method === method)
  }));
  const selectedNode =
    activeFlow.nodes.find((node) => node.id === activeFlow.selectedNodeId) ?? activeFlow.nodes[0] ?? null;
  const resultNode =
    selectedNode && (selectedNode.resultPayload || selectedNode.output || selectedNode.resultText || selectedNode.error)
      ? selectedNode
      : [...activeFlow.nodes]
          .reverse()
          .find((node) => node.resultPayload || node.output || node.resultText || node.error) ?? null;
  const executionOrderByNodeId = useMemo(
    () => new Map(buildExecutionOrder(activeFlow).map((node, index) => [node.id, index + 1])),
    [activeFlow]
  );
  const selectedNodeServiceValue = selectedNode
    ? String(selectedNode.output?.serviceId ?? selectedNode.manualInputs.selectedServiceId ?? "")
    : "";
  const selectedNodeServiceOptions = getVisibleCatalogOptions(
    selectedNode?.serviceOptions,
    selectedNodeServiceValue,
    selectedNode?.manualInputs.serviceSearch ?? ""
  );
  const selectedNodeResolvedInputs: FlowOutput = selectedNode ? resolveRuntimeInputs(selectedNode, activeFlow, new Map()) : {};
  const selectedNodeReceivedWorkProfileId = selectedNode
    ? String(
        selectedNode.output?.workProfileId ??
          selectedNodeResolvedInputs.workProfileId ??
          selectedNodeResolvedInputs.workloadProfileId ??
          ""
      )
    : "";
  const saveMessageLabel =
    saveMessage === "No se pudo guardar"
      ? t("automationSaveFailed")
      : saveMessage === "Guardado"
        ? t("automationSaved")
        : t("automationSavedLocal");

  function updateActiveFlow(updater: (flow: AutomationFlow) => AutomationFlow) {
    setWorkspace((current) => ({
      ...current,
      flows: current.flows.map((flow) => {
        if (flow.id !== current.activeFlowId) {
          return flow;
        }
        return updater(flow);
      })
    }));
  }

  function updateNode(nodeId: NodeId, changes: Partial<FlowNode>) {
    updateActiveFlow((flow) => ({
      ...flow,
      nodes: flow.nodes.map((node) => (node.id === nodeId ? { ...node, ...changes } : node))
    }));
  }

  useEffect(() => {
    if (!hydrated || isRunning) {
      return;
    }
    const nextGetNode = buildExecutionOrder(activeFlow).find((node) => shouldAutoRunGetNode(node, activeFlow));
    if (!nextGetNode) {
      return;
    }
    const timer = window.setTimeout(() => {
      void runSingleNode(nextGetNode.id, true);
    }, 0);
    return () => window.clearTimeout(timer);
    // runSingleNode is intentionally omitted so this effect reacts only to graph/input state changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeFlow, hydrated, isRunning]);

  function addLog(message: string) {
    const timestamp = new Date().toLocaleTimeString();
    setLogs((current) => [`${timestamp} - ${message}`, ...current].slice(0, 14));
  }

  function saveWorkspace() {
    if (typeof window === "undefined") {
      return;
    }
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(workspace));
      setSaveMessage("Guardado");
      addLog("Flujo guardado.");
    } catch {
      setSaveMessage("No se pudo guardar");
      addLog("No se pudo guardar el flujo.");
    }
  }

  function updateFlowKind(kind: FlowKind) {
    updateActiveFlow((flow) => ({
      ...flow,
      kind,
      title: flow.nodes.length === 0 ? defaultFlowTitle(workspace.flows.length) : flow.title
    }));
  }

  function renameActiveFlow(title: string) {
    setWorkspace((current) => ({
      ...current,
      flows: current.flows.map((flow) =>
        flow.id === current.activeFlowId
          ? {
              ...flow,
              title: title.trim().length > 0 ? title : defaultFlowTitle(1)
            }
          : flow
      )
    }));
  }

  function addNode(type: NodeType) {
    let addedPrerequisites: NodeType[] = [];
    updateActiveFlow((flow) => {
      if (!PALETTE_NODE_TYPES.includes(type)) {
        return flow;
      }
      const result = buildFlowWithSmartNode(flow, type);
      addedPrerequisites = result.addedPrerequisiteTypes;
      return result.flow;
    });

    if (addedPrerequisites.length > 0) {
      const labels = addedPrerequisites.map((prerequisiteType) => getDefinition(prerequisiteType).shortLabel).join(", ");
      addLog(`Se agregaron prerequisitos y enlaces automaticos: ${labels}.`);
    } else {
      addLog(`${getDefinition(type).shortLabel} enlazado automaticamente si habia dependencias disponibles.`);
    }
  }

  function deleteNode(nodeId: NodeId) {
    updateActiveFlow((flow) => {
      const nextNodes = flow.nodes.filter((node) => node.id !== nodeId);
      return rebuildAutomaticEdges({
        ...flow,
        selectedNodeId: nextNodes[0]?.id,
        nodes: nextNodes,
        edges: flow.edges.filter((edge) => edge.from !== nodeId && edge.to !== nodeId)
      });
    });
  }

  function createFlow() {
    if (workspace.flows.length >= MAX_SAVED_FLOWS) {
      addLog(`Maximo ${MAX_SAVED_FLOWS} flujos guardados.`);
      return;
    }
    setWorkspace((current) => {
      const currentKind = current.flows.find((flow) => flow.id === current.activeFlowId)?.kind ?? "errors";
      const flow = {
        ...createEmptyFlow(current.flows.length + 1, currentKind),
        title: defaultFlowTitle(current.flows.length + 1)
      };
      return {
        ...current,
        activeFlowId: flow.id,
        flows: [...current.flows, flow]
      };
    });
    setLogs([]);
  }

  function deleteFlow(flowId: string) {
    const flow = workspace.flows.find((item) => item.id === flowId);
    if (typeof window !== "undefined" && !window.confirm(`Eliminar ${flow ? displayFlowTitle(flow, workspace.flows.indexOf(flow)) : "este flujo"}?`)) {
      return;
    }
    setWorkspace((current) => {
      const remaining = current.flows.filter((flow) => flow.id !== flowId);
      const flows = remaining.length > 0 ? remaining : [createEmptyFlow(1)];
      const activeFlowId = current.activeFlowId === flowId ? flows[0].id : current.activeFlowId;
      return { ...current, activeFlowId, flows };
    });
  }

  function selectFlow(flowId: string) {
    setWorkspace((current) => ({ ...current, activeFlowId: flowId }));
    setLogs([]);
  }

  function resetExecutionState() {
    abortRef.current?.abort();
    stopRequestedRef.current = false;
    setIsRunning(false);
    updateActiveFlow((flow) => ({
      ...flow,
      nodes: flow.nodes.map((node) => ({
        ...node,
        status: "idle",
        output: undefined,
        resultText: undefined,
        resultPayload: undefined,
        error: undefined,
        durationMs: undefined
      }))
    }));
    setLogs([]);
  }

  function updateManualInput(nodeId: NodeId, key: string, value: string) {
    updateActiveFlow((flow) => ({
      ...flow,
      nodes: flow.nodes.map((node) =>
        node.id === nodeId
          ? {
              ...node,
              manualInputs: {
                ...node.manualInputs,
                [key]: value
              },
              status: node.status === "error" || node.status === "stopped" ? "idle" : node.status
            }
          : node
      )
    }));
  }

  function selectCompany(nodeId: NodeId, companyId: string) {
    updateActiveFlow((flow) => ({
      ...flow,
      nodes: flow.nodes.map((node) => {
        const downstream = collectDownstreamNodeIds(flow, nodeId);
        if (downstream.has(node.id)) {
          return {
            ...node,
            status: "idle",
              output: undefined,
              resultText: undefined,
              resultPayload: undefined,
              error: undefined,
              durationMs: undefined
          };
        }
        if (node.id !== nodeId) {
          return node;
        }
        const selected = node.companyOptions?.find((option) => option.id === companyId);
        if (!selected) {
          return node;
        }
        return {
          ...node,
          manualInputs: {
            ...node.manualInputs,
            selectedCompanyId: selected.id
          },
          output: {
            companyId: selected.id,
            companyLabel: selected.label,
            companiesCount: node.companyOptions?.length ?? 0
          },
          resultText: `${selected.label} seleccionado (${node.companyOptions?.length ?? 0} companias).`,
          status: "success"
        };
      })
    }));
  }

  function selectService(nodeId: NodeId, serviceId: string) {
    updateActiveFlow((flow) => ({
      ...flow,
      nodes: flow.nodes.map((node) => {
        const downstream = collectDownstreamNodeIds(flow, nodeId);
        if (downstream.has(node.id)) {
          return {
            ...node,
            status: "idle",
            output: undefined,
            resultText: undefined,
            resultPayload: undefined,
            error: undefined,
            durationMs: undefined
          };
        }
        if (node.id !== nodeId || !node.serviceOptions?.includes(serviceId)) {
          return node;
        }
        const output = {
          ...(node.output ?? {}),
          serviceId,
          servicesCount: node.serviceOptions.length
        };
        return {
          ...node,
          manualInputs: {
            ...node.manualInputs,
            selectedServiceId: serviceId
          },
          output,
          resultText:
            node.type === "get-service"
              ? `${serviceId} seleccionado. Ejecuta Get service status para consultar el estado.`
              : `${serviceId} seleccionado (${node.serviceOptions.length} servicios).`,
          resultPayload: node.type === "get-service" ? undefined : node.resultPayload,
          error: undefined,
          durationMs: undefined,
          status: node.type === "get-service" ? "idle" : "success"
        };
      })
    }));
  }

  function selectErrorDetail(nodeId: NodeId, errorDetailId: string) {
    updateActiveFlow((flow) => ({
      ...flow,
      nodes: flow.nodes.map((node) =>
        node.id === nodeId
          ? {
              ...node,
              manualInputs: {
                ...node.manualInputs,
                errorDetailId
              },
              status: node.status === "success" || node.status === "error" || node.status === "stopped" ? "idle" : node.status,
              output: undefined,
              resultText: undefined,
              resultPayload: undefined,
              error: undefined,
              durationMs: undefined
            }
          : node
      )
    }));
  }


  function edgePath(edge: FlowEdge) {
    const source = findNode(activeFlow, edge.from);
    const target = findNode(activeFlow, edge.to);
    if (!source || !target) {
      return null;
    }
    const sourceAnchor = sourceAnchorForEdge(source, target);
    const targetAnchor = targetAnchorForEdge(source, target);
    const start = anchorPoint(source, sourceAnchor);
    const end = anchorPoint(target, targetAnchor);
    const distance = Math.max(64, Math.min(160, (Math.abs(end.x - start.x) + Math.abs(end.y - start.y)) / 2));
    const startControl = controlPoint(start, sourceAnchor, distance);
    const endControl = controlPoint(end, targetAnchor, distance);
    const label = compactEdgeLabel(edge.label);
    const sameRow = Math.abs(start.y - end.y) < 24;
    const labelX = (start.x + end.x) / 2;
    const labelY = sameRow ? start.y - 24 : (start.y + end.y) / 2 - 12;
    return {
      d: `M ${start.x} ${start.y} C ${startControl.x} ${startControl.y}, ${endControl.x} ${endControl.y}, ${end.x} ${end.y}`,
      labelX,
      labelY,
      labelWidth: Math.max(70, Math.min(150, label.length * 7 + 16)),
      label,
    };
  }


  function applyNodeResult(nodeId: NodeId, result: NodeExecutionResult, durationMs: number) {
    updateActiveFlow((flow) => ({
      ...flow,
      nodes: flow.nodes.map((node) =>
        node.id === nodeId
          ? {
              ...node,
              status: "success",
              output: result.output,
              resultText: result.resultText,
              companyOptions: result.companyOptions ?? node.companyOptions,
              serviceOptions: result.serviceOptions ?? node.serviceOptions,

              errorOptions: result.errorOptions ?? node.errorOptions,
              resultPayload: result.resultPayload,
              manualInputs:
                node.type === "get-company" && typeof result.output.companyId === "string"
                  ? {
                      ...node.manualInputs,
                      selectedCompanyId: result.output.companyId
                    }
                  : (node.type === "get-service-catalog" || node.type === "get-service") && typeof result.output.serviceId === "string"
                    ? {
                        ...node.manualInputs,
                        selectedServiceId: result.output.serviceId
                      }

                  : node.manualInputs,
              durationMs,
              error: undefined
            }
          : result.errorOptions &&
              flow.edges.some((edge) => edge.from === nodeId && edge.to === node.id) &&
              node.type === "get-eb-error-detail"
            ? {
                ...node,
                errorOptions: result.errorOptions,
                manualInputs: {
                  ...node.manualInputs,
                  errorDetailId:
                    result.errorOptions.length === 1
                      ? result.errorOptions[0].id
                      : node.manualInputs.errorDetailId && result.errorOptions.some((option) => option.id === node.manualInputs.errorDetailId)
                        ? node.manualInputs.errorDetailId
                        : ""
                },
                status: node.status === "success" || node.status === "error" || node.status === "stopped" ? "idle" : node.status,
                output: undefined,
                resultText: undefined,
                resultPayload: undefined,
                error: undefined,
                durationMs: undefined
              }
          : node
      )
    }));
  }

  async function runSingleNode(nodeId: NodeId, automatic = false) {
    if (isRunning) {
      return;
    }

    const flow = activeFlow;
    const node = findNode(flow, nodeId);
    if (!node) {
      return;
    }
    if (!isGetNode(node)) {
      addLog("Los PUT/DELETE se ejecutan solamente con Play.");
      return;
    }

    const controller = new AbortController();
    abortRef.current = controller;
    setIsRunning(true);
    updateNode(node.id, {
      status: "running",
      error: undefined,
      resultText: undefined,
      resultPayload: undefined,
      durationMs: undefined
    });
    const startedAt = performance.now();

    try {
      const logicalMessage = logicalPrerequisiteMessage(node, flow);
      if (logicalMessage) {
        throw new Error(logicalMessage);
      }
      if (!isFirstNode(flow, node.id) && !hasIncomingConnection(node, flow)) {
        throw new Error("Este endpoint debe estar conectado a un paso anterior.");
      }
      const inputs = resolveRuntimeInputs(node, flow, new Map());
      const missing = getMissingRuntimeInputs(node, inputs);
      if (missing.length > 0) {
        throw new Error(missingInputMessage(missing));
      }
      const result = await executeNode(node, inputs, controller.signal);
      applyNodeResult(node.id, result, Math.round(performance.now() - startedAt));
      addLog(`${getDefinition(node).label} OK${automatic ? " (auto)" : ""}.`);
    } catch (error) {
      updateNode(node.id, {
        status: controller.signal.aborted ? "stopped" : "error",
        error: readAbortMessage(error),
        durationMs: Math.round(performance.now() - startedAt)
      });
    } finally {
      abortRef.current = null;
      setIsRunning(false);
    }
  }

  async function playFlow() {
    if (isRunning) {
      return;
    }

    const flow = activeFlow;
    if (flow.nodes.length === 0) {
      addLog("Agrega funciones al flujo antes de ejecutar.");
      return;
    }

    const orderedNodes = buildExecutionOrder(flow);
    const mutationLabels = orderedNodes.filter(isMutationNode).map((node) => getDefinition(node).shortLabel);
    const confirmMessage = mutationLabels.length
      ? `Play ejecutara acciones de cambio en Transact: ${mutationLabels.join(", ")}. Deseas continuar?`
      : "Play ejecutara el flujo de consulta. Deseas continuar?";
    if (typeof window !== "undefined" && !window.confirm(confirmMessage)) {
      addLog("Ejecucion cancelada por el usuario.");
      return;
    }

    const controller = new AbortController();
    abortRef.current = controller;
    stopRequestedRef.current = false;
    setIsRunning(true);
    updateActiveFlow((currentFlow) => ({
      ...currentFlow,
      nodes: currentFlow.nodes.map((node) => ({
        ...node,
        status: "idle",
        output: node.type === "get-company" ? node.output : undefined,
        resultText: node.type === "get-company" ? node.resultText : undefined,
        resultPayload: node.type === "get-company" ? node.resultPayload : undefined,
        error: undefined,
        durationMs: undefined
      }))
    }));
    addLog("Flujo iniciado.");

    const outputsByNode = new Map<NodeId, FlowOutput>();
    for (const node of orderedNodes) {
      if (stopRequestedRef.current) {
        updateNode(node.id, { status: "stopped" });
        break;
      }

      const refreshedNode = findNode(flow, node.id) ?? node;
      const logicalMessage = logicalPrerequisiteMessage(refreshedNode, flow);
      if (logicalMessage) {
        updateNode(refreshedNode.id, {
          status: "error",
          error: logicalMessage
        });
        addLog(`${getDefinition(refreshedNode).label}: ${logicalMessage}`);
        break;
      }
      if (!isFirstNode(flow, refreshedNode.id) && !hasIncomingConnection(refreshedNode, flow)) {
        const message = "Este endpoint debe estar conectado a un paso anterior.";
        updateNode(refreshedNode.id, {
          status: "error",
          error: message
        });
        addLog(`${getDefinition(refreshedNode).label}: ${message}`);
        break;
      }
      const inputs = resolveRuntimeInputs(refreshedNode, flow, outputsByNode);
      const missing = getMissingRuntimeInputs(refreshedNode, inputs);
      if (missing.length > 0) {
        const message = missingInputMessage(missing);
        updateNode(refreshedNode.id, {
          status: "error",
          error: message
        });
        addLog(`${getDefinition(refreshedNode).label}: ${message}`);
        if (flow.edges.some((edge) => edge.from === refreshedNode.id)) {
          break;
        }
        continue;
      }

      updateNode(refreshedNode.id, {
        status: "running",
        error: undefined,
        resultText: undefined,
        resultPayload: undefined,
        durationMs: undefined
      });
      const startedAt = performance.now();

      try {
        const result = await executeNode(refreshedNode, inputs, controller.signal);
        const durationMs = Math.round(performance.now() - startedAt);
        outputsByNode.set(refreshedNode.id, result.output);
        applyNodeResult(refreshedNode.id, result, durationMs);
        addLog(`${getDefinition(refreshedNode).label} OK (${durationMs} ms).`);
      } catch (error) {
        updateNode(refreshedNode.id, {
          status: controller.signal.aborted ? "stopped" : "error",
          error: readAbortMessage(error),
          durationMs: Math.round(performance.now() - startedAt)
        });
        addLog(`${getDefinition(refreshedNode).label}: ${readAbortMessage(error)}`);
        break;
      }
    }

    abortRef.current = null;
    setIsRunning(false);
  }

  function stopFlow() {
    stopRequestedRef.current = true;
    abortRef.current?.abort();
    setIsRunning(false);
    updateActiveFlow((flow) => ({
      ...flow,
      nodes: flow.nodes.map((node) => (node.status === "running" ? { ...node, status: "stopped" } : node))
    }));
    addLog("Flujo detenido.");
  }

  return (
    <main className="mx-auto flex max-w-[1600px] flex-col gap-4 px-4 py-5 md:px-8">
      <Card>
        <CardHeader className="flex-wrap">
          <div className="flex items-center gap-2">
            <Workflow size={18} />
            <CardTitle>{t("automationTitle")}</CardTitle>
            <Badge variant={saveMessage === "No se pudo guardar" ? "danger" : "success"}>{saveMessageLabel}</Badge>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="gap-2"
              onClick={createFlow}
              disabled={workspace.flows.length >= MAX_SAVED_FLOWS}
            >
              <Plus size={15} />
              {t("automationNewFlow")}
            </Button>
            <Button type="button" size="sm" variant="outline" className="gap-2" onClick={saveWorkspace}>
              <CheckCircle2 size={15} />
              {t("automationSave")}
            </Button>
            <Button type="button" size="sm" className="gap-2" onClick={playFlow} disabled={isRunning}>
              <Play size={15} />
              Play
            </Button>
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          <div className="flex flex-wrap items-end gap-2 rounded-lg border border-border bg-white p-3">
            <label className="min-w-64 flex-1 text-xs font-semibold text-muted-foreground">
              {t("automationSavedFlows")}
              <Select value={activeFlow.id} onChange={(event) => selectFlow(event.target.value)}>
                {workspace.flows.map((flow, index) => (
                  <option key={flow.id} value={flow.id}>
                    {index + 1}. {displayFlowTitle(flow, index)}
                  </option>
                ))}
              </Select>
            </label>
            <Button type="button" size="sm" variant="danger" className="gap-2" onClick={() => deleteFlow(activeFlow.id)}>
              <Trash2 size={14} />
              {t("automationDeleteFlow")}
            </Button>
          </div>

          <div className="flex flex-wrap gap-2 border-b border-border pb-3" role="tablist" aria-label="Automation flows">
            {workspace.flows.map((flow) => (
              <div
                key={flow.id}
                className={cn(
                  "flex items-center overflow-hidden rounded-md border",
                  flow.id === activeFlow.id ? "border-primary bg-primary text-primary-foreground" : "border-border bg-white"
                )}
              >
                <button type="button" className="px-3 py-2 text-sm font-semibold" onClick={() => selectFlow(flow.id)}>
                  {displayFlowTitle(flow, workspace.flows.indexOf(flow))}
                </button>
                <button
                  type="button"
                  className={cn(
                    "border-l px-2 py-2",
                    flow.id === activeFlow.id ? "border-white/30" : "border-border text-muted-foreground"
                  )}
                  onClick={() => deleteFlow(flow.id)}
                  aria-label={`Eliminar ${displayFlowTitle(flow, workspace.flows.indexOf(flow))}`}
                >
                  <X size={14} />
                </button>
              </div>
            ))}
          </div>

          <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_320px]">
            <section className="space-y-3">
              <div className="flex flex-wrap items-start gap-3">
                <Input
                  value={displayFlowTitle(activeFlow, workspace.flows.indexOf(activeFlow))}
                  className="w-full sm:w-64"
                  onChange={(event) => renameActiveFlow(event.target.value)}
                  placeholder={t("automationFlowPlaceholder")}
                />
                {paletteGroups.map((group) => (
                  <div key={group.method} className="flex flex-wrap items-center gap-2 rounded-md border border-border bg-white px-2 py-1">
                    <span className="text-xs font-bold text-muted-foreground">{group.method}</span>
                    {group.nodeTypes.length > 0 ? (
                      group.nodeTypes.map((type) => (
                        <Button
                          key={type}
                          type="button"
                          size="sm"
                          variant={group.method === "DELETE" ? "danger" : "outline"}
                          onClick={() => addNode(type)}
                        >
                          {getDefinition(type).shortLabel}
                        </Button>
                      ))
                    ) : (
                      <span className="text-xs text-muted-foreground">{t("automationNoFunctions")}</span>
                    )}
                  </div>
                ))}
              </div>

              <div className="overflow-auto rounded-lg border border-border bg-muted/30" style={{ height: BOARD_VIEWPORT_HEIGHT }}>
                <div

                  className="relative bg-[linear-gradient(to_right,rgba(15,23,42,0.06)_1px,transparent_1px),linear-gradient(to_bottom,rgba(15,23,42,0.06)_1px,transparent_1px)] bg-[size:28px_28px]"
                  style={{ width: BOARD_WIDTH, height: boardHeight }}

                >
                  <svg className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden="true">
                    <defs>
                      <marker
                        id="automation-arrow"
                        markerWidth="9"
                        markerHeight="9"
                        refX="8"
                        refY="4.5"
                        orient="auto"
                        markerUnits="strokeWidth"
                      >
                        <path d="M 0 0 L 9 4.5 L 0 9 z" className="fill-primary" />
                      </marker>
                    </defs>
                    {activeFlow.edges.map((edge) => {
                      const path = edgePath(edge);
                      if (!path) {
                        return null;
                      }
                      return (
                        <g key={edge.id}>
                          <path
                            d={path.d}
                            className="fill-none stroke-primary/75"
                            markerEnd="url(#automation-arrow)"
                            strokeWidth={2.5}
                          />
                          <rect
                            x={path.labelX - path.labelWidth / 2}
                            y={path.labelY - 14}
                            width={path.labelWidth}
                            height={18}
                            rx={5}
                            className="fill-white stroke-border"
                          />
                          <text
                            x={path.labelX}
                            y={path.labelY}
                            textAnchor="middle"
                            className="fill-foreground text-[10px] font-semibold"
                          >
                            {path.label}
                          </text>
                        </g>
                      );
                    })}

                  </svg>

                  {activeFlow.nodes.length === 0 ? (
                    <div className="absolute left-8 top-8 rounded-lg border border-dashed border-border bg-white/85 px-4 py-3 text-sm text-muted-foreground">
                      {t("automationEmptyBoard")}
                    </div>
                  ) : null}

                  {activeFlow.nodes.map((node) => {
                    const definition = getDefinition(node);
                    const displayStatus = getDisplayStatus(node, activeFlow);
                    const missingInputs = getMissingInputs(node, activeFlow);
                    const incomingEdges = activeFlow.edges.filter((edge) => edge.to === node.id);
                    const hasInputs = definition.requiredInputs.length > 0;
                    const hasInputAnchor = requiresIncomingConnection(node, activeFlow);
                    const inputAnchor = getInputAnchorForNode(activeFlow, node);
                    const outputAnchor = getOutputAnchorForNode(activeFlow, node);
                    const stepNumber = executionOrderByNodeId.get(node.id);
                    const selectedServiceValue = String(node.output?.serviceId ?? node.manualInputs.selectedServiceId ?? "");
                    const serviceSearchValue = node.manualInputs.serviceSearch ?? "";
                    const visibleServiceOptions = getVisibleCatalogOptions(
                      node.serviceOptions,
                      selectedServiceValue,
                      serviceSearchValue
                    );
                    const previewInputs = resolveRuntimeInputs(node, activeFlow, new Map());
                    const receivedWorkProfileId = String(
                      node.output?.workProfileId ?? previewInputs.workProfileId ?? previewInputs.workloadProfileId ?? ""
                    );

                    return (
                      <div
                        key={node.id}
                        className={cn(
                          "absolute flex flex-col rounded-lg border bg-white shadow-sm transition",
                          nodeClassName(displayStatus),
                          displayStatus === "running" ? "animate-pulse" : "",
                          activeFlow.selectedNodeId === node.id ? "ring-2 ring-primary/40" : ""
                        )}
                        style={{ left: node.x, top: node.y, width: NODE_WIDTH, height: NODE_HEIGHT }}
                        onClick={() =>
                          updateActiveFlow((flow) => ({
                            ...flow,
                            selectedNodeId: node.id
                          }))
                        }
                      >
                        {hasInputAnchor ? (
                          <span
                            className={cn(
                              "pointer-events-none absolute z-10 h-6 w-6 rounded-full border-2 bg-white",
                              anchorClassName(inputAnchor),
                              displayStatus === "missing" || displayStatus === "error"
                                ? "border-danger"
                                : "border-success"
                            )}
                            aria-label={`${t("automationInputPrefix")} ${definition.label}`}
                          />
                        ) : null}

                        <span
                          className={cn("pointer-events-none absolute z-10 h-6 w-6 rounded-full border-2 border-primary bg-white text-primary shadow-sm", anchorClassName(outputAnchor))}
                          aria-label={`Salida ${definition.label}`}
                        >
                          <span className="block h-full w-full rounded-full bg-primary/20" />
                        </span>

                        <button
                          type="button"
                          className="absolute right-2 top-2 z-20 rounded-md border border-border bg-white p-1 text-muted-foreground shadow-sm hover:bg-muted"
                          onClick={(event) => {
                            event.stopPropagation();
                            deleteNode(node.id);
                          }}
                          aria-label={`Eliminar ${definition.label}`}
                          title={`Eliminar ${definition.label}`}
                        >
                          <Trash2 size={14} />
                        </button>

                        <div
                          className="flex items-start justify-between gap-2 border-b border-border/70 px-2 py-2 pr-9"
                        >
                          <div className="min-w-0">
                            <div className="truncate text-sm font-semibold" title={definition.label}>{definition.label}</div>
                            <div className="truncate text-xs text-muted-foreground" title={`${definition.method} - ${definition.apiLabel}`}>
                              {definition.method} - {definition.apiLabel}
                            </div>
                          </div>
                          <div className="flex items-center gap-1">
                            {stepNumber ? <Badge variant="default">#{stepNumber}</Badge> : null}
                            <Badge variant={badgeVariant(displayStatus)} className="gap-1">
                              {statusIcon(displayStatus)}
                              {statusLabel(displayStatus, t)}
                            </Badge>
                          </div>
                        </div>

                        <div className="min-h-0 flex-1 space-y-2 overflow-auto px-2 py-2 text-xs">
                          {hasInputs ? (
                            <div>
                              <div className="font-semibold text-muted-foreground">{t("automationDependsOn")}</div>
                              <div className="mt-1 flex flex-wrap gap-1">
                                {definition.requiredInputs.map((input) => (
                                  <span
                                    key={input}
                                    className={cn(
                                      "rounded-full border px-2 py-0.5",
                                      missingInputs.includes(input)
                                        ? "border-danger/40 bg-danger/10 text-danger"
                                        : "border-success/40 bg-success/10 text-success"
                                    )}
                                  >
                                    {displayInputLabel(input)}
                                  </span>
                                ))}
                              </div>
                            </div>
                          ) : !isFirstNode(activeFlow, node.id) ? (
                            <div className="text-muted-foreground">{t("automationMustConnect")}</div>
                          ) : (
                            <div className="text-muted-foreground">{t("automationNoDependency")}</div>
                          )}

                          {incomingEdges.length > 0 ? (
                            <div className="text-muted-foreground">
                              {t("automationInputPrefix")}: {" "}
                              {incomingEdges
                                .map((edge) => `${getDefinition(findNode(activeFlow, edge.from) ?? "get-company").shortLabel} (${compactEdgeLabel(edge.label)})`)
                                .join(", ")}
                            </div>
                          ) : null}

                          {node.type === "get-company" ? (
                            node.companyOptions?.length ? (
                              <Select
                                value={String(node.output?.companyId ?? node.manualInputs.selectedCompanyId ?? "")}
                                onChange={(event) => selectCompany(node.id, event.target.value)}
                              >
                                {node.companyOptions.map((option) => (
                                  <option key={option.id} value={option.id}>
                                    {option.label}
                                  </option>
                                ))}
                              </Select>
                            ) : (
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={() => runSingleNode(node.id)}
                                disabled={isRunning}
                              >
                                {t("automationLoadCompanies")}
                              </Button>
                            )
                          ) : null}

                          {node.type === "get-service" || node.type === "get-service-catalog" ? (
                            node.serviceOptions?.length ? (
                              <div className="space-y-1">
                                <label className="block text-[11px] font-semibold text-muted-foreground">
                                  {t("automationServiceLabel")}
                                  <Input
                                    className="mt-1 h-8 text-xs"
                                    value={serviceSearchValue}
                                    onChange={(event) => updateManualInput(node.id, "serviceSearch", event.target.value)}
                                    placeholder={t("automationFilterService")}
                                  />
                                </label>
                                <Select
                                  className="h-8 truncate text-xs"
                                  value={selectedServiceValue}
                                  onChange={(event) => selectService(node.id, event.target.value)}
                                >
                                  {visibleServiceOptions.options.map((service) => (
                                    <option key={service} value={service}>
                                      {service}
                                    </option>
                                  ))}
                                </Select>
                                {visibleServiceOptions.limited ? (
                                  <div className="text-[10px] text-muted-foreground">
                                    {t("automationShowingLimited").replace("{shown}", String(visibleServiceOptions.options.length)).replace("{total}", String(visibleServiceOptions.filteredTotal))}
                                  </div>
                                ) : null}
                              </div>
                            ) : (
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={() => runSingleNode(node.id)}
                                disabled={isRunning}
                              >
                                {node.type === "get-service" ? t("automationQueryService") : t("automationLoadServices")}
                              </Button>
                            )
                          ) : null}

                          {node.type === "put-tsa-service-jobs" ? (
                            <label className="block text-[11px] font-semibold text-muted-foreground">
                              {t("automationOperation")}
                              <Select
                                value={node.manualInputs.serviceOperation ?? ""}
                                onChange={(event) => updateManualInput(node.id, "serviceOperation", event.target.value)}
                              >
                                <option value="">{t("automationSelect")}</option>
                                <option value="START">START</option>
                                <option value="STOP">STOP</option>
                          <option value="AUTO">AUTO</option>
                              </Select>
                            </label>
                          ) : null}

                          {node.type === "get-work-profile" ? (
                            <div className="rounded-md border border-border bg-white px-2 py-1 text-muted-foreground [overflow-wrap:anywhere]">
                              {t("automationReceivedProfile")}: {receivedWorkProfileId || t("automationFromService")}
                            </div>
                          ) : null}

                          {node.type === "put-work-profile-agents" ? (
                            <div className="rounded-md border border-border bg-white px-2 py-1 text-muted-foreground [overflow-wrap:anywhere]">
                              {t("automationUpdateProfile")}: {receivedWorkProfileId || t("automationRunWorkProfileFirst")}
                            </div>
                          ) : null}

                          {node.type === "put-work-profile-agents" ? (
                            <label className="block text-[11px] font-semibold text-muted-foreground">
                              Agents required
                              <Input
                                type="number"
                                min={1}
                                step={1}
                                inputMode="numeric"
                                value={node.manualInputs.agentsRequired ?? ""}
                                onChange={(event) => updateManualInput(node.id, "agentsRequired", event.target.value)}
                                placeholder="1"
                              />
                            </label>
                          ) : null}

                          {node.type === "get-eb-error-detail" && node.errorOptions?.length ? (
                            <Select
                              value={node.manualInputs.errorDetailId ?? ""}
                              onChange={(event) => selectErrorDetail(node.id, event.target.value)}
                            >
                              <option value="">{t("automationSelectError")}</option>
                              {node.errorOptions.map((option) => (
                                <option key={option.id} value={option.id}>
                                  {option.label}
                                </option>
                              ))}
                            </Select>
                          ) : null}

                          {node.resultText ? (
                            <div className="max-h-20 overflow-auto break-words whitespace-pre-wrap rounded-md border border-success/30 bg-success/10 px-2 py-1 text-success [overflow-wrap:anywhere]">
                              {node.resultText}
                              {node.durationMs ? (
                                <span className="ml-1 text-muted-foreground">{formatDuration(node.durationMs)}</span>
                              ) : null}
                            </div>
                          ) : null}

                          {node.error ? (
                            <div className="max-h-20 overflow-auto break-words whitespace-pre-wrap rounded-md border border-danger/30 bg-danger/10 px-2 py-1 text-danger [overflow-wrap:anywhere]">
                              {node.error}
                            </div>
                          ) : null}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {activeFlow.edges.length > 0 ? (
                <div className="flex flex-wrap gap-2">
                  {activeFlow.edges.map((edge) => {
                    const source = findNode(activeFlow, edge.from);
                    const target = findNode(activeFlow, edge.to);
                    if (!source || !target) {
                      return null;
                    }
                    return (
                      <span
                        key={edge.id}
                        className="inline-flex max-w-full min-w-0 flex-wrap items-center gap-2 rounded-full border border-border bg-white px-3 py-1 text-xs font-medium [overflow-wrap:anywhere]"
                      >
                        {getDefinition(source).shortLabel} {"->"} {getDefinition(target).shortLabel}
                        <span className="min-w-0 text-muted-foreground [overflow-wrap:anywhere]">({compactEdgeLabel(edge.label)})</span>
                      </span>
                    );
                  })}
                </div>
              ) : null}
            </section>

            <aside className="min-w-0 space-y-4">
              <div className="min-w-0 overflow-hidden rounded-lg border border-border bg-white p-4 [overflow-wrap:anywhere]">
                <div className="mb-3 text-sm font-semibold">{t("automationSelection")}</div>
                {selectedNode ? (
                  <div className="min-w-0 space-y-3 text-sm [overflow-wrap:anywhere]">
                    <div>
                      <div className="text-xs font-semibold uppercase text-muted-foreground">{t("automationFunction")}</div>
                      <div className="break-words [overflow-wrap:anywhere]">{getDefinition(selectedNode).label}</div>
                    </div>
                    <div>
                      <div className="text-xs font-semibold uppercase text-muted-foreground">{t("automationReceives")}</div>
                      <div className="break-words [overflow-wrap:anywhere]">
                        {getDefinition(selectedNode).requiredInputs.length
                          ? getDefinition(selectedNode).requiredInputs.map(displayInputLabel).join(", ")
                          : t("automationNoInputRequired")}
                      </div>
                    </div>
                    <div>
                      <div className="text-xs font-semibold uppercase text-muted-foreground">{t("automationDelivers")}</div>
                      <div className="break-words [overflow-wrap:anywhere]">{getDefinition(selectedNode).outputs.map(displayInputLabel).join(", ")}</div>
                    </div>
                    {selectedNode.type === "get-company" && selectedNode.companyOptions?.length ? (
                      <div>
                        <div className="text-xs font-semibold uppercase text-muted-foreground">{t("automationCompany")}</div>
                        <Select
                          value={String(selectedNode.output?.companyId ?? selectedNode.manualInputs.selectedCompanyId ?? "")}
                          onChange={(event) => selectCompany(selectedNode.id, event.target.value)}
                        >
                          {selectedNode.companyOptions.map((option) => (
                            <option key={option.id} value={option.id}>
                              {option.label}
                            </option>
                          ))}
                        </Select>
                      </div>
                    ) : null}
                    {(selectedNode.type === "get-service" || selectedNode.type === "get-service-catalog") &&
                    selectedNode.serviceOptions?.length ? (
                      <div className="min-w-0 space-y-2 [overflow-wrap:anywhere]">
                        <div className="text-xs font-semibold uppercase text-muted-foreground">{t("automationServiceLabel")}</div>
                        <Input
                          className="h-8 text-xs"
                          value={selectedNode.manualInputs.serviceSearch ?? ""}
                          onChange={(event) => updateManualInput(selectedNode.id, "serviceSearch", event.target.value)}
                          placeholder={t("automationFilterService")}
                        />
                        <Select
                          className="truncate"
                          value={selectedNodeServiceValue}
                          onChange={(event) => selectService(selectedNode.id, event.target.value)}
                        >
                          {selectedNodeServiceOptions.options.map((service) => (
                            <option key={service} value={service}>
                              {service}
                            </option>
                          ))}
                        </Select>
                        {selectedNodeServiceOptions.limited ? (
                          <div className="text-xs text-muted-foreground">
                            {t("automationShowingLimited").replace("{shown}", String(selectedNodeServiceOptions.options.length)).replace("{total}", String(selectedNodeServiceOptions.filteredTotal))}
                          </div>
                        ) : null}
                      </div>
                    ) : null}
                    {selectedNode.type === "put-tsa-service-jobs" ? (
                      <div>
                        <div className="text-xs font-semibold uppercase text-muted-foreground">{t("automationOperation")}</div>
                        <Select
                          value={selectedNode.manualInputs.serviceOperation ?? ""}
                          onChange={(event) => updateManualInput(selectedNode.id, "serviceOperation", event.target.value)}
                        >
                          <option value="">{t("automationSelect")}</option>
                          <option value="START">START</option>
                          <option value="STOP">STOP</option>
                          <option value="AUTO">AUTO</option>
                        </Select>
                      </div>
                    ) : null}
                    {selectedNode.type === "get-work-profile" ? (
                      <div>
                        <div className="text-xs font-semibold uppercase text-muted-foreground">Work profile</div>
                        <div className="rounded-md border border-border bg-muted/40 px-3 py-2 text-sm text-muted-foreground [overflow-wrap:anywhere]">
                          {selectedNodeReceivedWorkProfileId || t("automationFromService")}
                        </div>
                      </div>
                    ) : null}
                    {selectedNode.type === "put-work-profile-agents" ? (
                      <div>
                        <div className="text-xs font-semibold uppercase text-muted-foreground">Work profile</div>
                        <div className="rounded-md border border-border bg-muted/40 px-3 py-2 text-sm text-muted-foreground [overflow-wrap:anywhere]">
                          {selectedNodeReceivedWorkProfileId || t("automationRunWorkProfileFirst")}
                        </div>
                      </div>
                    ) : null}
                    {selectedNode.type === "put-work-profile-agents" ? (
                      <div>
                        <div className="text-xs font-semibold uppercase text-muted-foreground">Agents required</div>
                        <Input
                          type="number"
                          min={1}
                          step={1}
                          inputMode="numeric"
                          value={selectedNode.manualInputs.agentsRequired ?? ""}
                          onChange={(event) => updateManualInput(selectedNode.id, "agentsRequired", event.target.value)}
                          placeholder="1"
                        />
                      </div>
                    ) : null}
                    {selectedNode.type === "get-eb-error-detail" && selectedNode.errorOptions?.length ? (
                      <div>
                        <div className="text-xs font-semibold uppercase text-muted-foreground">{t("automationError")}</div>
                        <Select
                          value={selectedNode.manualInputs.errorDetailId ?? ""}
                          onChange={(event) => selectErrorDetail(selectedNode.id, event.target.value)}
                        >
                          <option value="">{t("automationSelectError")}</option>
                          {selectedNode.errorOptions.map((option) => (
                            <option key={option.id} value={option.id}>
                              {option.label}
                            </option>
                          ))}
                        </Select>
                      </div>
                    ) : null}
                    {isGetNode(selectedNode) ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => runSingleNode(selectedNode.id)}
                        disabled={isRunning}
                      >
                        {t("automationRunGet")}
                      </Button>
                    ) : (
                      <div className="rounded-md border border-warning/30 bg-warning/10 px-3 py-2 text-xs text-warning [overflow-wrap:anywhere]">
                        {t("automationMutationsOnlyPlay")}
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="text-sm text-muted-foreground">{t("automationNoNodeSelected")}</div>
                )}
              </div>

              <div className="min-w-0 overflow-hidden rounded-lg border border-border bg-white p-4 [overflow-wrap:anywhere]">
                <div className="mb-3 text-sm font-semibold">{t("automationLog")}</div>
                {logs.length > 0 ? (
                  <div className="max-h-72 space-y-2 overflow-auto pr-1">
                    {logs.map((log) => (
                      <div key={log} className="rounded-md border border-border bg-muted/40 px-3 py-2 text-xs [overflow-wrap:anywhere]">
                        {log}
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="text-sm text-muted-foreground">{t("automationNoExecutions")}</div>
                )}
              </div>

              <div className="min-w-0 overflow-hidden rounded-lg border border-border bg-white p-4 [overflow-wrap:anywhere]">
                <div className="mb-3 text-sm font-semibold">{t("automationResult")}</div>
                {resultNode ? (
                  <div className="min-w-0 space-y-2 [overflow-wrap:anywhere]">
                    <div className="text-xs font-semibold uppercase text-muted-foreground">
                      {getDefinition(resultNode).label}
                    </div>
                    {resultNode.resultText ? <div className="text-sm whitespace-pre-wrap break-words [overflow-wrap:anywhere]">{resultNode.resultText}</div> : null}
                    {resultNode.error ? (
                      <div className="rounded-md border border-danger/30 bg-danger/10 px-3 py-2 text-sm text-danger [overflow-wrap:anywhere]">
                        {resultNode.error}
                      </div>
                    ) : null}
                    {!resultNode.resultText && !resultNode.error ? (
                      <div className="text-sm text-muted-foreground">{t("automationCompleted")}</div>
                    ) : null}
                  </div>
                ) : (
                  <div className="text-sm text-muted-foreground">{t("automationNoResult")}</div>
                )}
              </div>
            </aside>
          </div>
        </CardContent>
      </Card>
    </main>
  );
}

