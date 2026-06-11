import React from 'react';
import { EmptyState } from '@/components/ui/EmptyState';
import { History } from 'lucide-react';

/** Phase 2 stub */
export function RequestHistory() {
  return (
    <EmptyState
      icon={<History size={40} />}
      title="Request History with Replay"
      description="Coming in Phase 2. Every request the extension issued, with one-click replay and export as console snippet for version control."
    />
  );
}
