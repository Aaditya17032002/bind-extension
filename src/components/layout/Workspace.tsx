import React from 'react';
import { useRecordStore } from '@/stores/record-store';
import { TabsContainer } from '@/components/ui/Tabs';
import { RecordReader } from '@/components/features/RecordReader';
import { RecordUpdater } from '@/components/features/RecordUpdater';
import { RecordCreator } from '@/components/features/RecordCreator';
import { RecordDeleter } from '@/components/features/RecordDeleter';
import { FormDebugger } from '@/components/features/FormDebugger';
import { SchemaBrowser } from '@/components/stubs/SchemaBrowser';
import { BulkOperations } from '@/components/stubs/BulkOperations';
import { EmptyState } from '@/components/ui/EmptyState';
import { Eye, Pencil, Plus, Trash2, Database, Bug, BookOpen, Upload } from 'lucide-react';
import type { CrudTab } from '@/stores/record-store';

const tabItems = [
  { value: 'read', label: 'Read', icon: <Eye size={13} /> },
  { value: 'update', label: 'Update', icon: <Pencil size={13} /> },
  { value: 'create', label: 'Create', icon: <Plus size={13} /> },
  { value: 'delete', label: 'Delete', icon: <Trash2 size={13} /> },
  { value: 'debug', label: 'Debugger', icon: <Bug size={13} /> },
  { value: 'schema', label: 'Schema', icon: <BookOpen size={13} /> },
  { value: 'bulk', label: 'Bulk', icon: <Upload size={13} /> },
];

export function Workspace() {
  const { activeTab, setActiveTab, selectedTable } = useRecordStore();

  const renderContent = (tab: CrudTab) => {
    if (tab === 'debug') {
      return <FormDebugger />;
    }
    if (tab === 'schema') {
      return <SchemaBrowser />;
    }
    if (tab === 'bulk') {
      return <BulkOperations />;
    }

    if (!selectedTable) {
      return (
        <div style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          height: '100%',
          background: 'var(--bg-base)',
        }}>
          <EmptyState
            icon={<Database size={40} />}
            title="Select a table"
            description="Pick a table from the navigator or load your schema to get started."
          />
        </div>
      );
    }

    switch (tab) {
      case 'read':
        return <RecordReader />;
      case 'update':
        return <RecordUpdater />;
      case 'create':
        return <RecordCreator />;
      case 'delete':
        return <RecordDeleter />;
      default:
        return null;
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', background: 'var(--bg-base)' }}>
      <TabsContainer
        items={tabItems}
        value={activeTab}
        onValueChange={(v) => setActiveTab(v as CrudTab)}
      >
        <div style={{ flex: 1, overflow: 'hidden', position: 'relative' }}>
          {renderContent(activeTab)}
        </div>
      </TabsContainer>
    </div>
  );
}
