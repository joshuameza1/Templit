/** Stored encrypted in `provider_credentials` (not a user API key). */
export const WORKSPACE_PREFS_PROVIDER = 'workspace-prefs';

export interface WorkspacePrefs {
  /** When true, Atlas Cloud API nodes log requests instead of calling Atlas. */
  atlasDryRun?: boolean;
  /** Shared Higgsfield Cinema Studio elements for @mentions (workspace-scoped). */
  higgsfieldElements?: HiggsfieldElementRecord[];
}

export interface HiggsfieldElementRecord {
  id: string;
  label: string;
  previewUrl?: string;
  category?: string;
}

export function parseWorkspacePrefs(raw: string | null | undefined): WorkspacePrefs {
  if (!raw?.trim()) return {};
  try {
    const parsed = JSON.parse(raw) as WorkspacePrefs;
    return typeof parsed === 'object' && parsed !== null ? parsed : {};
  } catch {
    return {};
  }
}

export function serializeWorkspacePrefs(prefs: WorkspacePrefs): string {
  return JSON.stringify(prefs);
}
