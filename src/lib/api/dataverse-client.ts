// ═══════════════════════════════════════════════════════════════
// Dataverse Web API Client
// Used by the service worker for cross-origin metadata + CRUD
// ═══════════════════════════════════════════════════════════════

import type {
  ApiResult,
  RequestMetadata,
  ResponseMetadata,
  TableSummary,
  TableDetail,
  AttributeMetadata,
  RelationshipMetadata,
  LookupMetadata,
  OptionMetadata,
  RecordData,
} from './types';
import {
  DATAVERSE_API_PATH,
  TABLE_LIST_SELECT,
  ATTRIBUTE_SELECT,
  RELATIONSHIP_SELECT,
  ODATA_HEADERS,
} from '../utils/constants';

/**
 * Dataverse Web API client. All methods return ApiResult with full
 * request/response metadata for the inspector panel.
 */
export class DataverseClient {
  constructor(private readonly environmentUrl: string) {}

  private get baseUrl(): string {
    return `${this.environmentUrl.replace(/\/$/, '')}${DATAVERSE_API_PATH}`;
  }

  // ── Metadata ──

  async fetchTableList(): Promise<ApiResult<TableSummary[]>> {
    const url = `${this.baseUrl}/EntityDefinitions?$select=${TABLE_LIST_SELECT}`;
    const result = await this.request<{ value: RawEntityDef[] }>('GET', url);

    if (result.success && result.data) {
      return {
        ...result,
        data: result.data.value.map(mapTableSummary),
      };
    }
    return result as unknown as ApiResult<TableSummary[]>;
  }

  async fetchTableMetadata(tableName: string): Promise<ApiResult<TableDetail>> {
    // Fetch entity definition with attributes
    const attrUrl = `${this.baseUrl}/EntityDefinitions(LogicalName='${tableName}')?$expand=Attributes($select=${ATTRIBUTE_SELECT})&$select=${TABLE_LIST_SELECT}`;
    const attrResult = await this.request<RawEntityDefWithAttrs>('GET', attrUrl);

    if (!attrResult.success || !attrResult.data) {
      return attrResult as unknown as ApiResult<TableDetail>;
    }

    // Fetch relationships
    const relUrl = `${this.baseUrl}/EntityDefinitions(LogicalName='${tableName}')?$expand=ManyToOneRelationships($select=${RELATIONSHIP_SELECT})`;
    const relResult = await this.request<RawEntityDefWithRels>('GET', relUrl);

    // Fetch lookup metadata
    const lookupUrl = `${this.baseUrl}/EntityDefinitions(LogicalName='${tableName}')/Attributes/Microsoft.Dynamics.CRM.LookupAttributeMetadata?$select=LogicalName,SchemaName,Targets`;
    const lookupResult = await this.request<{ value: RawLookupAttr[] }>('GET', lookupUrl);

    const summary = mapTableSummary(attrResult.data);
    const attributes = (attrResult.data.Attributes || []).map(mapAttribute);
    const relationships = relResult.success && relResult.data
      ? (relResult.data.ManyToOneRelationships || []).map(mapRelationship)
      : [];
    const lookups = lookupResult.success && lookupResult.data
      ? lookupResult.data.value.map(mapLookup)
      : [];

    return {
      success: true,
      data: { ...summary, attributes, relationships, lookups },
      request: attrResult.request,
      response: attrResult.response,
    };
  }

  async fetchPicklistOptions(tableName: string, attributeName: string): Promise<ApiResult<OptionMetadata[]>> {
    const url = `${this.baseUrl}/EntityDefinitions(LogicalName='${tableName}')/Attributes(LogicalName='${attributeName}')/Microsoft.Dynamics.CRM.PicklistAttributeMetadata?$expand=OptionSet($select=Options)`;
    const result = await this.request<RawPicklistMeta>('GET', url);

    if (result.success && result.data?.OptionSet?.Options) {
      return {
        ...result,
        data: result.data.OptionSet.Options.map(o => ({
          value: o.Value,
          label: o.Label?.UserLocalizedLabel?.Label ?? String(o.Value),
          color: o.Color,
        })),
      };
    }
    return result as unknown as ApiResult<OptionMetadata[]>;
  }

  // ── CRUD ──

  async fetchRecord(
    collectionName: string,
    recordId: string,
    columns?: string[]
  ): Promise<ApiResult<RecordData>> {
    let url = `${this.baseUrl}/${collectionName}(${recordId})`;
    if (columns?.length) {
      url += `?$select=${columns.join(',')}`;
    }
    return this.request<RecordData>('GET', url);
  }

  async createRecord(
    collectionName: string,
    data: RecordData
  ): Promise<ApiResult<RecordData>> {
    const url = `${this.baseUrl}/${collectionName}`;
    return this.request<RecordData>('POST', url, data);
  }

  async updateRecord(
    collectionName: string,
    recordId: string,
    data: RecordData
  ): Promise<ApiResult<void>> {
    const url = `${this.baseUrl}/${collectionName}(${recordId})`;
    return this.request<void>('PATCH', url, data);
  }

  async deleteRecord(
    collectionName: string,
    recordId: string
  ): Promise<ApiResult<void>> {
    const url = `${this.baseUrl}/${collectionName}(${recordId})`;
    return this.request<void>('DELETE', url);
  }

  async listRecords(
    collectionName: string,
    top: number = 50
  ): Promise<ApiResult<RecordData[]>> {
    const url = `${this.baseUrl}/${collectionName}?$top=${Math.max(1, Math.min(top, 50))}`;
    const result = await this.request<{ value: RecordData[] }>('GET', url);
    if (result.success && result.data) {
      return { ...result, data: result.data.value ?? [] };
    }
    return result as unknown as ApiResult<RecordData[]>;
  }

  async searchRecords(
    collectionName: string,
    searchField: string,
    searchTerm: string,
    selectFields?: string[],
    top: number = 10
  ): Promise<ApiResult<RecordData[]>> {
    const escapedTerm = searchTerm.replace(/'/g, "''");
    const select = selectFields?.length ? `&$select=${selectFields.join(',')}` : '';

    // Exact match first (faster and avoids partial-name ambiguity)
    let url = `${this.baseUrl}/${collectionName}?$filter=${searchField} eq '${escapedTerm}'&$top=${top}${select}`;
    let result = await this.request<{ value: RecordData[] }>('GET', url);
    if (result.success && result.data?.value?.length) {
      return { ...result, data: result.data.value };
    }

    url = `${this.baseUrl}/${collectionName}?$filter=contains(${searchField},'${escapedTerm}')&$top=${top}${select}`;
    result = await this.request<{ value: RecordData[] }>('GET', url);
    if (result.success && result.data) {
      return { ...result, data: result.data.value };
    }
    return result as unknown as ApiResult<RecordData[]>;
  }

  async fetchSolutions(): Promise<ApiResult<{ solutionid: string; uniquename: string; friendlyname: string }[]>> {
    const url = `${this.baseUrl}/solutions?$select=uniquename,friendlyname,solutionid&$filter=isvisible eq true&$orderby=friendlyname`;
    const result = await this.request<{ value: { solutionid: string; uniquename: string; friendlyname: string }[] }>('GET', url);
    if (result.success && result.data) {
      return {
        ...result,
        data: result.data.value,
      };
    }
    return result as unknown as ApiResult<{ solutionid: string; uniquename: string; friendlyname: string }[]>;
  }

  async fetchSolutionComponentObjectIds(solutionId: string): Promise<ApiResult<string[]>> {
    const url = `${this.baseUrl}/solutioncomponents?$filter=_solutionid_value eq ${solutionId} and componenttype eq 1&$select=objectid`;
    const result = await this.request<{ value: { objectid: string }[] }>('GET', url);
    if (result.success && result.data) {
      return {
        ...result,
        data: result.data.value.map(c => c.objectid),
      };
    }
    return result as unknown as ApiResult<string[]>;
  }

  // ── Core Request ──

  private async request<T>(
    method: string,
    url: string,
    body?: unknown
  ): Promise<ApiResult<T>> {
    const requestMeta: RequestMetadata = {
      method,
      url,
      headers: { ...ODATA_HEADERS },
      body: body ? JSON.stringify(body, null, 2) : undefined,
      timestamp: Date.now(),
    };

    try {
      const fetchOptions: RequestInit = {
        method,
        headers: { ...ODATA_HEADERS },
        credentials: 'include',
      };

      if (body && (method === 'POST' || method === 'PATCH' || method === 'PUT')) {
        fetchOptions.body = JSON.stringify(body);
      }

      const startTime = performance.now();
      const response = await fetch(url, fetchOptions);
      const timing = Math.round(performance.now() - startTime);

      const responseHeaders: Record<string, string> = {};
      response.headers.forEach((v, k) => { responseHeaders[k] = v; });

      let responseBody = '';
      let data: T | undefined;

      if (response.status !== 204) {
        responseBody = await response.text();
        try {
          data = JSON.parse(responseBody);
        } catch {
          // Non-JSON response
        }
      }

      const responseMeta: ResponseMetadata = {
        status: response.status,
        statusText: response.statusText,
        headers: responseHeaders,
        body: responseBody,
        timing,
      };

      if (!response.ok) {
        let errorBody: unknown;
        try { errorBody = JSON.parse(responseBody); } catch { errorBody = responseBody; }

        const errObj = (errorBody as any)?.error;
        return {
          success: false,
          error: {
            code: String(errObj?.code ?? response.status),
            message: String(errObj?.message ?? response.statusText),
            innererror: errObj?.innererror,
            raw: errorBody,
          },
          request: requestMeta,
          response: responseMeta,
        };
      }

      // For POST with 201, extract the new record ID from the OData-EntityId header
      if (method === 'POST' && response.status === 201) {
        const entityId = response.headers.get('OData-EntityId');
        if (entityId && !data) {
          const match = entityId.match(/\(([0-9a-f-]{36})\)/i);
          if (match) {
            data = { id: match[1] } as unknown as T;
          }
        }
      }

      return {
        success: true,
        data,
        request: requestMeta,
        response: responseMeta,
      };
    } catch (err) {
      return {
        success: false,
        error: {
          code: 'NETWORK_ERROR',
          message: err instanceof Error ? err.message : 'Network request failed',
          raw: err,
        },
        request: requestMeta,
      };
    }
  }
}

// ── Raw response type mappers ──

interface RawEntityDef {
  LogicalName: string;
  SchemaName: string;
  LogicalCollectionName: string;
  DisplayName: { UserLocalizedLabel?: { Label: string } };
  PrimaryIdAttribute: string;
  PrimaryNameAttribute: string;
  IsCustomEntity: boolean;
  IsActivity: boolean;
  IsIntersect: boolean;
  MetadataId: string;
}

interface RawEntityDefWithAttrs extends RawEntityDef {
  Attributes: RawAttribute[];
}

interface RawEntityDefWithRels extends RawEntityDef {
  ManyToOneRelationships: RawRelationship[];
}

interface RawAttribute {
  LogicalName: string;
  SchemaName: string;
  AttributeType: string;
  DisplayName: { UserLocalizedLabel?: { Label: string } };
  RequiredLevel: { Value: string };
  IsValidForCreate: boolean;
  IsValidForUpdate: boolean;
  IsValidForRead: boolean;
  MaxLength?: number;
  MinValue?: number;
  MaxValue?: number;
  Precision?: number;
  Format?: string;
  FormatName?: { Value: string };
  Description?: { UserLocalizedLabel?: { Label: string } };
}

interface RawRelationship {
  SchemaName: string;
  ReferencingAttribute: string;
  ReferencedEntity: string;
  ReferencedEntityNavigationPropertyName: string;
  ReferencingEntityNavigationPropertyName: string;
}

interface RawLookupAttr {
  LogicalName: string;
  SchemaName: string;
  Targets: string[];
}

interface RawPicklistMeta {
  OptionSet: {
    Options: Array<{
      Value: number;
      Label: { UserLocalizedLabel?: { Label: string } };
      Color?: string;
    }>;
  };
}

function mapTableSummary(raw: RawEntityDef): TableSummary {
  return {
    logicalName: raw.LogicalName,
    schemaName: raw.SchemaName,
    logicalCollectionName: raw.LogicalCollectionName,
    displayName: raw.DisplayName?.UserLocalizedLabel?.Label ?? raw.SchemaName,
    primaryIdAttribute: raw.PrimaryIdAttribute,
    primaryNameAttribute: raw.PrimaryNameAttribute,
    isCustomEntity: raw.IsCustomEntity,
    isActivity: raw.IsActivity,
    isIntersect: raw.IsIntersect,
    metadataId: raw.MetadataId,
  };
}

function mapAttribute(raw: RawAttribute): AttributeMetadata {
  return {
    logicalName: raw.LogicalName,
    schemaName: raw.SchemaName,
    attributeType: raw.AttributeType as AttributeMetadata['attributeType'],
    displayName: raw.DisplayName?.UserLocalizedLabel?.Label ?? raw.SchemaName,
    requiredLevel: raw.RequiredLevel?.Value as AttributeMetadata['requiredLevel'] ?? 'None',
    isValidForCreate: raw.IsValidForCreate,
    isValidForUpdate: raw.IsValidForUpdate,
    isValidForRead: raw.IsValidForRead,
    maxLength: raw.MaxLength,
    minValue: raw.MinValue,
    maxValue: raw.MaxValue,
    precision: raw.Precision,
    format: raw.Format,
    formatName: raw.FormatName?.Value,
    description: raw.Description?.UserLocalizedLabel?.Label,
  };
}

function mapRelationship(raw: RawRelationship): RelationshipMetadata {
  return {
    schemaName: raw.SchemaName,
    referencingAttribute: raw.ReferencingAttribute,
    referencedEntity: raw.ReferencedEntity,
    referencedEntityNavigationPropertyName: raw.ReferencedEntityNavigationPropertyName,
    referencingEntityNavigationPropertyName: raw.ReferencingEntityNavigationPropertyName,
  };
}

function mapLookup(raw: RawLookupAttr): LookupMetadata {
  return {
    logicalName: raw.LogicalName,
    schemaName: raw.SchemaName,
    targets: raw.Targets,
  };
}
