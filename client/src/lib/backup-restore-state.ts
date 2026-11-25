export const WORLDSEED_RESTORE_MARKER_KEY = "worldseed.backup-restore.active";
export const WORLDSEED_RESTORE_ACTIVE = "active";

export function isWorldseedRestoreInProgress(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(WORLDSEED_RESTORE_MARKER_KEY) === WORLDSEED_RESTORE_ACTIVE;
  } catch {
    return false;
  }
}
