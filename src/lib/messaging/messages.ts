// ═══════════════════════════════════════════════════════════════
// Typed Message Protocol
// Content Script ↔ Service Worker ↔ DevTools Panel
// ═══════════════════════════════════════════════════════════════

import type { SurfaceInfo, CsrfTokenInfo, TableSummary, TableDetail, RecordData, ApiResult } from '../api/types';

// ── Message Types ──

export type ExtensionMessage =
  // Content Script → Background
  | SurfaceDetectedMessage
  | CsrfTokenMessage
  | InterceptedRequestMessage
  // Panel → Background
  | FetchTableListMessage
  | FetchTableMetadataMessage
  | FetchRecordMessage
  | CreateRecordMessage
  | UpdateRecordMessage
  | DeleteRecordMessage
  | RefreshCacheMessage
  | GetCsrfTokenMessage
  | GetSurfaceInfoMessage
  | SearchRecordsMessage
  | ListRecordsMessage
  | GetInterceptedRequestsMessage
  | ClearInterceptedRequestsMessage
  | FetchSolutionsMessage
  | FetchSolutionComponentsMessage
  // Background → Panel (responses via sendResponse or broadcast)
  | InterceptedRequestAddedMessage
  ;

// ── Content → Background ──

export interface SurfaceDetectedMessage {
  type: 'SURFACE_DETECTED';
  payload: SurfaceInfo;
}

export interface CsrfTokenMessage {
  type: 'CSRF_TOKEN';
  payload: CsrfTokenInfo;
}

// ── Panel → Background ──

export interface FetchTableListMessage {
  type: 'FETCH_TABLE_LIST';
  payload: {
    environmentUrl: string;
    forceRefresh?: boolean;
  };
}

export interface FetchTableMetadataMessage {
  type: 'FETCH_TABLE_METADATA';
  payload: {
    environmentUrl: string;
    tableName: string;
    forceRefresh?: boolean;
  };
}

export interface FetchRecordMessage {
  type: 'FETCH_RECORD';
  payload: {
    environmentUrl: string;
    surface: 'power-pages' | 'model-driven';
    tableName: string;
    collectionName: string;
    recordId: string;
    columns?: string[];
    portalUrl?: string;
    csrfToken?: string;
  };
}

export interface CreateRecordMessage {
  type: 'CREATE_RECORD';
  payload: {
    environmentUrl: string;
    surface: 'power-pages' | 'model-driven';
    tableName: string;
    collectionName: string;
    data: RecordData;
    portalUrl?: string;
    csrfToken?: string;
  };
}

export interface UpdateRecordMessage {
  type: 'UPDATE_RECORD';
  payload: {
    environmentUrl: string;
    surface: 'power-pages' | 'model-driven';
    tableName: string;
    collectionName: string;
    recordId: string;
    data: RecordData;
    portalUrl?: string;
    csrfToken?: string;
  };
}

export interface DeleteRecordMessage {
  type: 'DELETE_RECORD';
  payload: {
    environmentUrl: string;
    surface: 'power-pages' | 'model-driven';
    tableName: string;
    collectionName: string;
    recordId: string;
    portalUrl?: string;
    csrfToken?: string;
  };
}

export interface RefreshCacheMessage {
  type: 'REFRESH_CACHE';
  payload: {
    environmentUrl: string;
  };
}

export interface GetCsrfTokenMessage {
  type: 'GET_CSRF_TOKEN';
  payload: {
    tabId: number;
  };
}

export interface GetSurfaceInfoMessage {
  type: 'GET_SURFACE_INFO';
  payload: {
    tabId: number;
  };
}

export interface SearchRecordsMessage {
  type: 'SEARCH_RECORDS';
  payload: {
    environmentUrl: string;
    collectionName: string;
    searchField: string;
    searchTerm: string;
    selectFields?: string[];
    top?: number;
  };
}

export interface ListRecordsMessage {
  type: 'LIST_RECORDS';
  payload: {
    environmentUrl: string;
    collectionName: string;
    top?: number;
  };
}

// ── Intercepted Page Request Types ──

export interface InterceptedRequest {
  id: string;
  timestamp: number;
  url: string;
  method: string;
  payload: string | null;
  status: number;
  responseBody: string | null;
}

export interface InterceptedRequestMessage {
  type: 'INTERCEPTED_REQUEST';
  payload: Omit<InterceptedRequest, 'id' | 'timestamp'>;
}

export interface GetInterceptedRequestsMessage {
  type: 'GET_INTERCEPTED_REQUESTS';
  payload: {
    tabId: number;
  };
}

export interface ClearInterceptedRequestsMessage {
  type: 'CLEAR_INTERCEPTED_REQUESTS';
  payload: {
    tabId: number;
  };
}

export interface InterceptedRequestAddedMessage {
  type: 'INTERCEPTED_REQUEST_ADDED';
  payload: {
    tabId: number;
    request: InterceptedRequest;
  };
}

// ── Response Types ──

export interface MessageResponse<T = unknown> {
  success: boolean;
  data?: T;
  error?: string;
}

export type TableListResponse = MessageResponse<TableSummary[]>;
export type TableMetadataResponse = MessageResponse<TableDetail>;
export type RecordResponse = MessageResponse<ApiResult>;
export type CrudResponse = MessageResponse<ApiResult>;
export type SurfaceInfoResponse = MessageResponse<SurfaceInfo>;
export type CsrfResponse = MessageResponse<CsrfTokenInfo>;
export type SearchResponse = MessageResponse<RecordData[]>;
export type InterceptedRequestsResponse = MessageResponse<InterceptedRequest[]>;

export interface FetchSolutionsMessage {
  type: 'FETCH_SOLUTIONS';
  payload: {
    environmentUrl: string;
  };
}

export interface FetchSolutionComponentsMessage {
  type: 'FETCH_SOLUTION_COMPONENTS';
  payload: {
    environmentUrl: string;
    solutionId: string;
  };
}

export type SolutionsResponse = MessageResponse<{ solutionid: string; uniquename: string; friendlyname: string }[]>;
export type SolutionComponentsResponse = MessageResponse<string[]>;
