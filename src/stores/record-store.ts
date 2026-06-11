// ═══════════════════════════════════════════════════════════════
// Record Store — Current record being viewed/edited
// ═══════════════════════════════════════════════════════════════

import { create } from 'zustand';
import type { RecordData, ApiResult, AttributeMetadata } from '@/lib/api/types';

export type CrudTab = 'read' | 'update' | 'create' | 'delete' | 'debug' | 'schema' | 'bulk';

interface RecordState {
  activeTab: CrudTab;
  selectedTable: string | null;
  selectedCollectionName: string | null;
  recordId: string;

  // Record data
  currentRecord: RecordData | null;
  originalRecord: RecordData | null; // For diff
  editedFields: Record<string, unknown>;
  lookupBindings: Record<string, { navProp: string; collectionName: string; targetId: string; targetName: string }>;

  // Operation state
  isLoading: boolean;
  isSending: boolean;
  lastResult: ApiResult | null;

  // Preview
  previewPayload: Record<string, unknown> | null;

  // Actions
  setActiveTab: (tab: CrudTab) => void;
  setSelectedTable: (table: string, collectionName: string) => void;
  setRecordId: (id: string) => void;
  setCurrentRecord: (record: RecordData) => void;
  setEditedField: (field: string, value: unknown) => void;
  setLookupBinding: (field: string, binding: { navProp: string; collectionName: string; targetId: string; targetName: string }) => void;
  removeLookupBinding: (field: string) => void;
  setLoading: (loading: boolean) => void;
  setSending: (sending: boolean) => void;
  setLastResult: (result: ApiResult) => void;
  setPreviewPayload: (payload: Record<string, unknown> | null) => void;
  getChangedFields: () => Record<string, unknown>;
  clearRecord: () => void;
  resetForCreate: () => void;
}

export const useRecordStore = create<RecordState>((set, get) => ({
  activeTab: 'read',
  selectedTable: null,
  selectedCollectionName: null,
  recordId: '',
  currentRecord: null,
  originalRecord: null,
  editedFields: {},
  lookupBindings: {},
  isLoading: false,
  isSending: false,
  lastResult: null,
  previewPayload: null,

  setActiveTab: (tab) => set({ activeTab: tab }),
  setSelectedTable: (table, collectionName) => set({
    selectedTable: table,
    selectedCollectionName: collectionName,
    currentRecord: null,
    originalRecord: null,
    editedFields: {},
    lookupBindings: {},
    lastResult: null,
    previewPayload: null,
  }),
  setRecordId: (id) => set({ recordId: id }),
  setCurrentRecord: (record) => set({
    currentRecord: record,
    originalRecord: { ...record },
    editedFields: {},
    lookupBindings: {},
    previewPayload: null,
  }),
  setEditedField: (field, value) => set((state) => ({
    editedFields: { ...state.editedFields, [field]: value },
  })),
  setLookupBinding: (field, binding) => set((state) => ({
    lookupBindings: { ...state.lookupBindings, [field]: binding },
  })),
  removeLookupBinding: (field) => set((state) => {
    const { [field]: _, ...rest } = state.lookupBindings;
    return { lookupBindings: rest };
  }),
  setLoading: (loading) => set({ isLoading: loading }),
  setSending: (sending) => set({ isSending: sending }),
  setLastResult: (result) => set({ lastResult: result }),
  setPreviewPayload: (payload) => set({ previewPayload: payload }),

  getChangedFields: () => {
    const { originalRecord, editedFields } = get();
    if (!originalRecord) return editedFields;

    const changes: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(editedFields)) {
      if (originalRecord[key] !== value) {
        changes[key] = value;
      }
    }
    return changes;
  },

  clearRecord: () => set({
    currentRecord: null,
    originalRecord: null,
    editedFields: {},
    lookupBindings: {},
    lastResult: null,
    previewPayload: null,
    recordId: '',
  }),

  resetForCreate: () => set({
    currentRecord: null,
    originalRecord: null,
    editedFields: {},
    lookupBindings: {},
    lastResult: null,
    previewPayload: null,
    recordId: '',
    activeTab: 'create',
  }),
}));
