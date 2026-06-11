import React from 'react';
import { EmptyState } from '@/components/ui/EmptyState';
import { Command } from 'lucide-react';

/** Phase 3 stub */
export function CommandPalette() {
  return (
    <EmptyState
      icon={<Command size={40} />}
      title="Command Palette"
      description="Coming in Phase 3. Cmd/Ctrl+K for keyboard-driven everything: open record, switch table, run last, copy as script."
    />
  );
}
