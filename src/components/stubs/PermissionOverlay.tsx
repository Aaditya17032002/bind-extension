import React from 'react';
import { EmptyState } from '@/components/ui/EmptyState';
import { Shield } from 'lucide-react';

/** Phase 3 stub */
export function PermissionOverlay() {
  return (
    <EmptyState
      icon={<Shield size={40} />}
      title="Permission Overlay"
      description="Coming in Phase 3. Probe which tables are reachable via /_api/ on the current portal (200 = readable, 403 = blocked, 404 = not enabled). Overlay on the schema browser."
    />
  );
}
