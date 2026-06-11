// ═══════════════════════════════════════════════════════════════
// Dataverse Error Codes — Plain-English Mapping
// ═══════════════════════════════════════════════════════════════

export interface ErrorInfo {
  name: string;
  message: string;
  causes: string[];
  fix: string;
}

/**
 * Map of known Dataverse hex error codes to human-readable explanations.
 * Always show the raw error alongside — never hide it.
 */
export const ERROR_CODES: Record<string, ErrorInfo> = {
  // ── Authentication & Authorization ──
  '0x80040220': {
    name: 'PrivilegeNotGranted',
    message: 'You don\'t have the required privilege for this operation.',
    causes: [
      'Your security role is missing the Create/Read/Write/Delete privilege for this table',
      'The privilege exists but not at the required depth (User/Business Unit/Org)',
    ],
    fix: 'Ask your admin to grant the required privilege in your security role.',
  },
  '0x80048306': {
    name: 'UserNotAssignedRoles',
    message: 'You have no security roles assigned.',
    causes: ['Your user account has no security roles in this environment'],
    fix: 'Contact your administrator to assign at least one security role.',
  },
  '0x80040235': {
    name: 'SecLibAccessDenied',
    message: 'Access denied — insufficient privileges.',
    causes: [
      'Your security role doesn\'t grant access to this record',
      'Record-level security (e.g., team sharing) is blocking access',
    ],
    fix: 'Check your security role privileges and record sharing settings.',
  },

  // ── Record Operations ──
  '0x80040217': {
    name: 'ObjectDoesNotExist',
    message: 'The record or resource was not found.',
    causes: [
      'The GUID is invalid or the record was deleted',
      'The lookup target record does not exist',
      'The entity/table logical name is incorrect',
    ],
    fix: 'Verify the record GUID exists in the target table.',
  },
  '0x80040237': {
    name: 'DuplicateRecord',
    message: 'A duplicate record was detected.',
    causes: [
      'Duplicate detection rules found a matching record',
      'A record with the same alternate key values already exists',
    ],
    fix: 'Check duplicate detection rules or modify the conflicting field values.',
  },
  '0x80060891': {
    name: 'DuplicateAlternateKeyValue',
    message: 'A record with this alternate key already exists.',
    causes: ['Another record has the same value(s) for the alternate key columns'],
    fix: 'Change the alternate key field value(s) or update the existing record instead.',
  },
  '0x80040265': {
    name: 'CascadeDeleteNotAllowed',
    message: 'Cannot delete this record because of cascading relationship restrictions.',
    causes: ['Child records exist that prevent deletion due to relationship behavior'],
    fix: 'Delete or reassign the related child records first, then retry.',
  },

  // ── Data Validation ──
  '0x80044149': {
    name: 'PicklistValueOutOfRange',
    message: 'The choice/option-set value is not valid.',
    causes: [
      'The integer value doesn\'t match any defined option',
      'The option set was recently modified and the value is stale',
    ],
    fix: 'Check the valid option values in the field\'s option set metadata.',
  },
  '0x80040203': {
    name: 'RequiredFieldMissing',
    message: 'A required field is missing from the request.',
    causes: [
      'A Business Required or System Required field was not included in the payload',
      'A plugin or workflow expects a field that wasn\'t provided',
    ],
    fix: 'Check the table metadata for required fields (RequiredLevel = ApplicationRequired or SystemRequired).',
  },
  '0x8004023a': {
    name: 'MaxLengthExceeded',
    message: 'A field value exceeds the maximum allowed length.',
    causes: ['The string value is longer than the field\'s MaxLength setting'],
    fix: 'Truncate the value to fit within the field\'s maximum length.',
  },
  '0x80040200': {
    name: 'InvalidArgument',
    message: 'An invalid argument was passed to the operation.',
    causes: [
      'A field value has the wrong data type (e.g., string where number expected)',
      'The request URL or payload is malformed',
    ],
    fix: 'Check the data types of all fields in your payload match the metadata.',
  },

  // ── Lookup & Relationship Errors ──
  '0x80040205': {
    name: 'LookupNotFound',
    message: 'The lookup reference could not be resolved.',
    causes: [
      'The @odata.bind URL points to a record that doesn\'t exist',
      'The navigation property name is incorrect',
      'The target table\'s plural name (collection name) is wrong',
    ],
    fix: 'Use the ReferencedEntityNavigationPropertyName from relationship metadata, not the schema name or logical name. Verify the target GUID exists.',
  },
  '0x80048d19': {
    name: 'TablePermissionDenied',
    message: 'Table permissions block this operation (Power Pages).',
    causes: [
      'No table permission exists for this entity and operation type',
      'The user\'s web role doesn\'t include the required table permission',
      'The table permission scope (Global/Contact/Account/Self) doesn\'t cover this record',
    ],
    fix: 'In Portal Management, add a Table Permission for this entity with the required privilege and assign it to the user\'s web role.',
  },
  '0x80060888': {
    name: 'InvalidRelationship',
    message: 'The relationship specified is invalid.',
    causes: [
      'The navigation property name doesn\'t exist on this entity',
      'You\'re using the schema name instead of the navigation property name',
    ],
    fix: 'Query ManyToOneRelationships metadata to find the correct ReferencedEntityNavigationPropertyName.',
  },

  // ── Concurrency & State ──
  '0x80060882': {
    name: 'ConcurrencyVersionMismatch',
    message: 'The record was modified by another user since you loaded it.',
    causes: ['Optimistic concurrency check failed — the record\'s row version changed'],
    fix: 'Reload the record and apply your changes again.',
  },
  '0x8004f039': {
    name: 'RecordInactive',
    message: 'Cannot update an inactive record.',
    causes: ['The record\'s state is Inactive/Deactivated'],
    fix: 'Reactivate the record before updating, or update the statecode first.',
  },

  // ── API / OData Errors ──
  '0x80060898': {
    name: 'ODataEntityNotFound',
    message: 'The entity (table) was not found in the API.',
    causes: [
      'The entity logical name or collection name is misspelled',
      'The entity is not enabled for the Web API',
    ],
    fix: 'Check the LogicalCollectionName in metadata — OData uses the plural/collection name, not the logical name.',
  },
  '0x80048d1b': {
    name: 'WebApiNotEnabled',
    message: 'The Web API is not enabled for this table (Power Pages).',
    causes: [
      'The site setting Webapi/<table>/enabled is not set to true',
      'The site setting Webapi/<table>/fields is too restrictive',
    ],
    fix: 'Add site settings: Webapi/<LogicalName>/enabled = true and Webapi/<LogicalName>/fields = * (or specific fields).',
  },
  '0x80040216': {
    name: 'EntityNotAvailable',
    message: 'This entity is not available for the current operation.',
    causes: [
      'The table doesn\'t support this type of operation',
      'Virtual entities may have limited CRUD support',
    ],
    fix: 'Check if the table supports the requested operation type.',
  },

  // ── Rate Limiting & Service ──
  '0x8005F103': {
    name: 'ThrottlingBurstLimit',
    message: 'Too many requests — API rate limit exceeded.',
    causes: ['You\'ve exceeded the Dataverse API burst rate limit'],
    fix: 'Wait for the Retry-After period and retry. Batch your requests using $batch.',
  },
  '0x8005F104': {
    name: 'ThrottlingTimeLimit',
    message: 'API rate limit exceeded over the time window.',
    causes: ['You\'ve exceeded the sustained request rate limit'],
    fix: 'Reduce request frequency. Implement exponential backoff with Retry-After.',
  },
  '0x8005F105': {
    name: 'ThrottlingConcurrencyLimit',
    message: 'Too many concurrent requests.',
    causes: ['You have too many parallel API requests running'],
    fix: 'Reduce parallel request count. Use $batch for grouped operations.',
  },

  // ── Plugin / Business Logic ──
  '0x80040261': {
    name: 'PluginError',
    message: 'A plugin threw an error during this operation.',
    causes: [
      'A synchronous plugin on this entity failed',
      'A pre-validation or pre-operation plugin rejected the request',
    ],
    fix: 'Check the error\'s inner message for plugin-specific details. The plugin trace log may have more info.',
  },
  '0x80040262': {
    name: 'WorkflowError',
    message: 'A workflow/flow failed during this operation.',
    causes: ['A synchronous workflow triggered by this operation encountered an error'],
    fix: 'Check workflow run history for the specific failure.',
  },

  // ── Miscellaneous ──
  '0x80040224': {
    name: 'CrmSecurityError',
    message: 'A security error occurred.',
    causes: [
      'Field-level security is blocking access to one or more fields',
      'The user doesn\'t have the field-level read/update privilege',
    ],
    fix: 'Check Field Security Profiles for the affected fields.',
  },
  '0x8004431a': {
    name: 'InvalidFormType',
    message: 'The form type is invalid for this operation.',
    causes: ['Attempting an operation that doesn\'t match the form context'],
    fix: 'Verify you\'re using the correct form type for your operation.',
  },
  '0x80048408': {
    name: 'TeamNotFound',
    message: 'The specified team was not found.',
    causes: ['The team GUID is invalid or the team was deleted'],
    fix: 'Verify the team exists in Settings > Security > Teams.',
  },
  '0x80040e02': {
    name: 'InvalidDataFormat',
    message: 'The data format is invalid.',
    causes: [
      'Date/time value in wrong format (use ISO 8601)',
      'GUID in wrong format (use 32 hex chars with hyphens)',
      'Number value contains non-numeric characters',
    ],
    fix: 'Check data format requirements: dates as ISO 8601, GUIDs as xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx.',
  },
};
