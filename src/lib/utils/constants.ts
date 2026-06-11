// ═══════════════════════════════════════════════════════════════
// Constants — Regional domains, API paths, defaults
// ═══════════════════════════════════════════════════════════════

/** All known Dataverse regional domain suffixes */
export const DATAVERSE_DOMAINS = [
  'crm.dynamics.com',     // NAM
  'crm2.dynamics.com',    // SAM
  'crm3.dynamics.com',    // CAN
  'crm4.dynamics.com',    // EUR
  'crm5.dynamics.com',    // APJ
  'crm6.dynamics.com',    // OCE
  'crm7.dynamics.com',    // JPN
  'crm8.dynamics.com',    // IND
  'crm9.dynamics.com',    // GCC
  'crm11.dynamics.com',   // GBR
  'crm12.dynamics.com',   // FRA
  'crm14.dynamics.com',   // ZAF
  'crm15.dynamics.com',   // UAE
  'crm16.dynamics.com',   // GER
  'crm17.dynamics.com',   // CHE
  'crm19.dynamics.com',   // NOR
  'crm20.dynamics.com',   // SGP
  'crm21.dynamics.com',   // KOR
  'dynamics.us',          // GCC High
  'dynamics.cn',          // China
  'microsoftdynamics.de', // Germany (legacy)
] as const;

/** Power Pages domain suffixes */
export const POWER_PAGES_DOMAINS = [
  'powerappsportals.com',
  'microsoftcrmportals.com',
] as const;

/** Dataverse Web API base path */
export const DATAVERSE_API_PATH = '/api/data/v9.2';

/** Power Pages Web API base path */
export const POWER_PAGES_API_PATH = '/_api';

/** Metadata cache TTL in milliseconds (24 hours) */
export const METADATA_CACHE_TTL = 24 * 60 * 60 * 1000;

/** CSRF token likely-expired threshold in minutes */
export const CSRF_EXPIRY_THRESHOLD_MINUTES = 20;

/** Maximum number of request history entries to keep */
export const MAX_HISTORY_ENTRIES = 200;

/** OData headers for Dataverse */
export const ODATA_HEADERS = {
  'Accept': 'application/json',
  'Content-Type': 'application/json; charset=utf-8',
  'OData-Version': '4.0',
  'OData-MaxVersion': '4.0',
  'Prefer': 'odata.include-annotations="*"',
} as const;

/** Power Pages specific headers */
export const PP_HEADERS = {
  'Accept': 'application/json',
  'Content-Type': 'application/json',
  'OData-Version': '4.0',
  'OData-MaxVersion': '4.0',
} as const;

/** Table metadata fields to select */
export const TABLE_LIST_SELECT = [
  'LogicalName',
  'SchemaName',
  'LogicalCollectionName',
  'DisplayName',
  'PrimaryIdAttribute',
  'PrimaryNameAttribute',
  'IsCustomEntity',
  'IsActivity',
  'IsIntersect',
  'MetadataId',
].join(',');

/** Attribute metadata fields to select */
export const ATTRIBUTE_SELECT = [
  'LogicalName',
  'SchemaName',
  'AttributeType',
  'DisplayName',
  'RequiredLevel',
  'IsValidForCreate',
  'IsValidForUpdate',
  'IsValidForRead',
  'MaxLength',
  'MinValue',
  'MaxValue',
  'Precision',
  'Format',
  'FormatName',
  'ImeMode',
  'Description',
].join(',');

/** Relationship fields to select */
export const RELATIONSHIP_SELECT = [
  'SchemaName',
  'ReferencingAttribute',
  'ReferencedEntity',
  'ReferencedEntityNavigationPropertyName',
  'ReferencingEntityNavigationPropertyName',
].join(',');
