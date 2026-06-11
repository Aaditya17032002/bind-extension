// ═══════════════════════════════════════════════════════════════
// API Type Definitions
// ═══════════════════════════════════════════════════════════════

/** Surface type detected by the content script */
export type SurfaceType = 'power-pages' | 'model-driven' | 'unknown';

/** Result wrapper for all API calls — always includes request/response metadata */
export interface ApiResult<T = unknown> {
  success: boolean;
  data?: T;
  error?: ApiError;
  request: RequestMetadata;
  response?: ResponseMetadata;
}

export interface RequestMetadata {
  method: string;
  url: string;
  headers: Record<string, string>;
  body?: string;
  timestamp: number;
}

export interface ResponseMetadata {
  status: number;
  statusText: string;
  headers: Record<string, string>;
  body: string;
  timing: number; // ms
}

export interface ApiError {
  code: string;
  message: string;
  innererror?: {
    code?: string;
    message?: string;
    type?: string;
    stacktrace?: string;
  };
  raw: unknown;
}

// ── Table Metadata ──

export interface TableSummary {
  logicalName: string;
  schemaName: string;
  logicalCollectionName: string;
  displayName: string;
  primaryIdAttribute: string;
  primaryNameAttribute: string;
  isCustomEntity: boolean;
  isActivity: boolean;
  isIntersect: boolean;
  metadataId: string;
}

export interface TableDetail extends TableSummary {
  attributes: AttributeMetadata[];
  relationships: RelationshipMetadata[];
  lookups: LookupMetadata[];
}

export interface AttributeMetadata {
  logicalName: string;
  schemaName: string;
  attributeType: AttributeType;
  displayName: string;
  requiredLevel: RequiredLevel;
  isValidForCreate: boolean;
  isValidForUpdate: boolean;
  isValidForRead: boolean;
  maxLength?: number;
  minValue?: number;
  maxValue?: number;
  precision?: number;
  format?: string;
  formatName?: string;
  description?: string;
  options?: OptionMetadata[]; // For picklist/status/state fields
}

export type AttributeType =
  | 'String'
  | 'Memo'
  | 'Integer'
  | 'BigInt'
  | 'Double'
  | 'Decimal'
  | 'Money'
  | 'Boolean'
  | 'DateTime'
  | 'Lookup'
  | 'Customer'
  | 'Owner'
  | 'Picklist'
  | 'State'
  | 'Status'
  | 'Uniqueidentifier'
  | 'ManagedProperty'
  | 'EntityName'
  | 'Virtual'
  | 'CalendarRules'
  | 'PartyList'
  | 'Image'
  | 'File'
  | 'MultiSelectPicklist';

export type RequiredLevel = 'None' | 'SystemRequired' | 'ApplicationRequired' | 'Recommended';

export interface RelationshipMetadata {
  schemaName: string;
  referencingAttribute: string;
  referencedEntity: string;
  referencedEntityNavigationPropertyName: string;
  referencingEntityNavigationPropertyName: string;
}

export interface LookupMetadata {
  logicalName: string;
  schemaName: string;
  targets: string[];
}

export interface OptionMetadata {
  value: number;
  label: string;
  color?: string;
}

// ── Record Data ──

export type RecordData = Record<string, unknown>;

export interface FieldValue {
  attribute: AttributeMetadata;
  value: unknown;
  formattedValue?: string;
  lookupEntityName?: string;
  lookupId?: string;
  navigationProperty?: string;
}

// ── Cache ──

export interface CacheEntry<T> {
  data: T;
  timestamp: number;
  key: string;
}

export interface MetadataCacheKey {
  environmentUrl: string;
  userId: string;
}

// ── Surface Info ──

export interface SurfaceInfo {
  surface: SurfaceType;
  environmentUrl: string | null;
  environmentName: string | null;
  userId: string | null;
  portalUrl: string | null;
}

export interface CsrfTokenInfo {
  token: string;
  extractedAt: number;
  isLikelyExpired: boolean;
}
