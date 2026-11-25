import { createId, WORLD_CHAT_STORAGE_KEY, parseWorldChatsData } from "./worldbuilding-storage";
import { parseWorldWikiData, WORLD_WIKI_KEY, type WikiPage } from "./worldbuilding-wiki";
import { THEME_STORAGE_KEY } from "./theme-storage";
import { WORLDSEED_RESTORE_ACTIVE, WORLDSEED_RESTORE_MARKER_KEY } from "./backup-restore-state";
import {
  acquireWikiRestoreLock,
  deleteWikiImage,
  finalizeWikiRestore,
  getWikiRestoreJournal,
  getWikiRestoreLock,
  putWikiImage,
  releaseWikiRestoreLock,
  renewWikiRestoreLock,
  saveWikiRestoreJournal,
  RESTORE_LOCK_LEASE_MS,
  type WikiRestoreJournal,
} from "./wiki-image-storage";
import type { ParsedWorldbuildingBackup } from "./worldbuilding-backup";

export type RestoreWorldbuildingBackupResult = { cleanupWarning: boolean };

function toErrorMessage(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  return "알 수 없는 오류";
}

function getStorageValue(key: string): string | null {
  return window.localStorage.getItem(key);
}

function restoreStorageValue(key: string, value: string | null): void {
  if (value === null) window.localStorage.removeItem(key);
  else window.localStorage.setItem(key, value);
}

function imageIdsFromRawWiki(raw: string | null): string[] {
  if (!raw) return [];
  try {
    const entries = parseWorldWikiData(JSON.parse(raw));
    if (!entries) return [];
    return [...new Set(entries.flatMap(page => [page.originalImageId, page.editedImageId].filter((id): id is string => Boolean(id))))];
  } catch {
    return [];
  }
}

function readRestoreMarker(): string | null {
  try {
    return window.localStorage.getItem(WORLDSEED_RESTORE_MARKER_KEY);
  } catch {
    return null;
  }
}

const BROWSER_RESTORE_LOCK_NAME = "worldseed-zip-restore";

function browserRestoreLocksAvailable(): boolean {
  return typeof navigator !== "undefined" && typeof navigator.locks?.request === "function";
}

function withBrowserRestoreLock<T>(operation: () => Promise<T>): Promise<T> {
  if (!browserRestoreLocksAvailable()) {
    return Promise.reject(new Error("이 브라우저는 여러 탭 복원을 안전하게 잠글 수 없어 ZIP 복원을 시작하지 않았습니다. 최신 브라우저에서 다시 시도해 주세요."));
  }
  return navigator.locks.request(BROWSER_RESTORE_LOCK_NAME, { mode: "exclusive", ifAvailable: true }, async lock => {
    if (!lock) throw new Error("다른 탭에서 ZIP 복원 또는 복구를 진행 중입니다. 완료 후 다시 시도해 주세요.");
    return await operation();
  }) as unknown as Promise<T>;
}

function createLockHeartbeat(owner: string) {
  let lost = false;
  let inFlight = false;
  const interval = globalThis.setInterval(() => {
    if (lost || inFlight) return;
    inFlight = true;
    void renewWikiRestoreLock(owner)
      .then(renewed => { if (!renewed) lost = true; })
      .catch(() => { lost = true; })
      .finally(() => { inFlight = false; });
  }, Math.max(1000, Math.floor(RESTORE_LOCK_LEASE_MS / 4)));

  return {
    stop: () => globalThis.clearInterval(interval),
    isLost: () => lost,
    ensure: async () => {
      if (lost) throw new Error("다른 탭에 복원 잠금이 넘어가 작업을 안전하게 중단했습니다.");
      let renewed = false;
      try {
        renewed = await renewWikiRestoreLock(owner);
      } catch {
        lost = true;
        throw new Error("복원 잠금 소유권을 확인할 수 없어 작업을 안전하게 중단했습니다.");
      }
      if (!renewed) {
        lost = true;
        throw new Error("다른 탭에 복원 잠금이 넘어가 작업을 안전하게 중단했습니다.");
      }
    },
  };
}

async function deleteImagesBestEffort(ids: string[], ensureLock: () => Promise<void>): Promise<boolean> {
  let allDeleted = true;
  for (const id of [...new Set(ids)]) {
    await ensureLock();
    try {
      await deleteWikiImage(id);
    } catch {
      allDeleted = false;
    }
  }
  return allDeleted;
}

async function clearRestoreState(owner: string, ensureLock: () => Promise<void>): Promise<void> {
  await ensureLock();
  // Delete the journal and release the lock atomically before exposing normal writes again.
  const finalized = await finalizeWikiRestore(owner);
  if (!finalized) throw new Error("현재 탭이 복원 잠금을 소유하지 않아 완료 처리를 중단했습니다.");
  try {
    window.localStorage.removeItem(WORLDSEED_RESTORE_MARKER_KEY);
  } catch {
    throw new Error("복원 잠금 표시를 정리하지 못했습니다. 앱을 새로고침해 주세요.");
  }
}

async function applyJournalRecovery(journal: WikiRestoreJournal, owner: string, ensureLock: () => Promise<void>): Promise<void> {
  if (journal.phase === "prepared") {
    await ensureLock();
    restoreStorageValue(WORLD_CHAT_STORAGE_KEY, journal.oldChatData);
    restoreStorageValue(WORLD_WIKI_KEY, journal.oldWikiData);
    restoreStorageValue(THEME_STORAGE_KEY, journal.oldTheme);
    await deleteImagesBestEffort(journal.newImageIds, ensureLock);
  } else {
    await deleteImagesBestEffort(journal.oldImageIds, ensureLock);
  }
  await clearRestoreState(owner, ensureLock);
}

/** Runs before React mounts; a live browser lock owned by another tab is never taken over. */
export async function recoverWorldbuildingBackupIfNeeded(): Promise<void> {
  if (typeof window === "undefined") return;
  const markerBeforeLock = readRestoreMarker();
  if (markerBeforeLock === null) {
    try {
      const [lock, journal] = await Promise.all([getWikiRestoreLock(), getWikiRestoreJournal()]);
      if (!journal && (!lock || lock.leaseUntil <= Date.now())) return;
    } catch {
      return;
    }
  }
  if (!browserRestoreLocksAvailable()) {
    const marker = readRestoreMarker();
    if (marker === null) {
      try {
        const [lock, journal] = await Promise.all([getWikiRestoreLock(), getWikiRestoreJournal()]);
        if (!journal && (!lock || lock.leaseUntil <= Date.now())) return;
      } catch {
        return;
      }
    }
    throw new Error("이 브라우저는 안전한 복구 잠금을 지원하지 않습니다. 최신 브라우저에서 자료를 열어 주세요.");
  }
  return withBrowserRestoreLock(() => recoverWorldbuildingBackupInsideLock());
}

async function recoverWorldbuildingBackupInsideLock(existingOwner?: string): Promise<void> {
  if (typeof window === "undefined") return;
  let marker = readRestoreMarker();
  if (marker !== null && marker !== WORLDSEED_RESTORE_ACTIVE) throw new Error("백업 복원 상태를 확인할 수 없습니다.");

  let existingLock: Awaited<ReturnType<typeof getWikiRestoreLock>>;
  let initialJournal: WikiRestoreJournal | undefined;
  try {
    existingLock = await getWikiRestoreLock();
    if (marker === null) initialJournal = await getWikiRestoreJournal();
  } catch (error) {
    if (marker === null && !existingOwner) return;
    throw new Error(`백업 복구 기록을 읽지 못했습니다: ${toErrorMessage(error)}`);
  }

  if (!existingOwner && existingLock && existingLock.leaseUntil > Date.now()) {
    throw new Error("다른 탭에서 ZIP 복원 또는 마무리 정리를 진행 중입니다. 잠시 기다린 뒤 이 탭을 새로고침해 주세요.");
  }
  if (marker === null && !existingLock && !initialJournal && !existingOwner) return;

  const owner = existingOwner ?? createId();
  let ownsLock = Boolean(existingOwner);
  if (existingOwner) {
    if (!existingLock || existingLock.owner !== existingOwner || !await renewWikiRestoreLock(existingOwner)) {
      throw new Error("복원 잠금 소유권이 바뀌어 다른 탭의 자료에는 손대지 않았습니다.");
    }
  } else {
    try {
      ownsLock = await acquireWikiRestoreLock(owner);
    } catch (error) {
      if (marker === null) return;
      throw new Error(`백업 복구 잠금을 얻지 못했습니다: ${toErrorMessage(error)}`);
    }
    if (!ownsLock) throw new Error("다른 탭에서 복원 작업을 맡아 진행 중입니다. 완료 후 이 탭을 새로고침해 주세요.");
  }

  const heartbeat = createLockHeartbeat(owner);
  try {
    await heartbeat.ensure();
    marker = readRestoreMarker();
    const journal = await getWikiRestoreJournal();
    if (marker === null && !journal) {
      await releaseWikiRestoreLock(owner);
      ownsLock = false;
      return;
    }
    if (marker !== null && marker !== WORLDSEED_RESTORE_ACTIVE) throw new Error("백업 복원 상태 표시가 올바르지 않습니다.");
    if (!journal) {
      // A crash may happen after acquiring the lock/marker but before the journal is written.
      await clearRestoreState(owner, heartbeat.ensure);
      ownsLock = false;
      return;
    }
    await applyJournalRecovery(journal, owner, heartbeat.ensure);
    ownsLock = false;
  } catch (error) {
    throw new Error(`백업 복구를 끝내지 못했습니다. 자료를 보호하기 위해 복원 상태를 유지합니다. 다시 새로고침해 주세요. (${toErrorMessage(error)})`);
  } finally {
    heartbeat.stop();
    if (ownsLock) {
      try {
        await releaseWikiRestoreLock(owner);
      } catch {
        // The lease expires if the browser cannot release it; a later load can recover.
      }
    }
  }
}

export function restoreWorldbuildingBackup(
  backup: ParsedWorldbuildingBackup,
): Promise<RestoreWorldbuildingBackupResult> {
  if (typeof window === "undefined") throw new Error("브라우저에서만 ZIP 복원을 사용할 수 있습니다.");
  return withBrowserRestoreLock(() => restoreWorldbuildingBackupInsideLock(backup));
}

async function restoreWorldbuildingBackupInsideLock(
  backup: ParsedWorldbuildingBackup,
): Promise<RestoreWorldbuildingBackupResult> {
  if (typeof window === "undefined") throw new Error("브라우저에서만 ZIP 복원을 사용할 수 있습니다.");
  if (readRestoreMarker() === WORLDSEED_RESTORE_ACTIVE) throw new Error("다른 탭에서 백업 복원을 진행 중입니다.");

  const owner = createId();
  let ownsLock = false;
  let heartbeat: ReturnType<typeof createLockHeartbeat> | undefined;
  let oldImageIds: string[] = [];

  try {
    // The IndexedDB readwrite transaction is the cross-tab atomic lock; localStorage is the app write guard.
    ownsLock = await acquireWikiRestoreLock(owner);
    if (!ownsLock) throw new Error("다른 탭에서 ZIP 복원을 진행 중입니다.");
    heartbeat = createLockHeartbeat(owner);
    await heartbeat.ensure();
    window.localStorage.setItem(WORLDSEED_RESTORE_MARKER_KEY, WORLDSEED_RESTORE_ACTIVE);

    const oldChatData = getStorageValue(WORLD_CHAT_STORAGE_KEY);
    const oldWikiData = getStorageValue(WORLD_WIKI_KEY);
    const oldTheme = getStorageValue(THEME_STORAGE_KEY);
    oldImageIds = imageIdsFromRawWiki(oldWikiData);
    const imageIdMap = new Map(backup.images.map(image => [image.id, createId()]));
    const newImageIds = [...imageIdMap.values()];
    const journal: WikiRestoreJournal = {
      id: "active",
      phase: "prepared",
      oldChatData,
      oldWikiData,
      oldTheme,
      newImageIds,
      oldImageIds,
    };

    await saveWikiRestoreJournal(journal);
    for (const image of backup.images) {
      await heartbeat.ensure();
      const newId = imageIdMap.get(image.id);
      if (!newId) throw new Error("ZIP 안의 이미지 연결을 복원할 수 없습니다.");
      const bytes = image.bytes;
      const arrayBuffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
      await putWikiImage(new Blob([arrayBuffer], { type: image.mimeType }), newId);
    }

    const restoredWiki: WikiPage[] = backup.wiki.map(page => {
      const originalImageId = page.originalImageId ? imageIdMap.get(page.originalImageId) ?? null : null;
      const editedImageId = page.editedImageId ? imageIdMap.get(page.editedImageId) ?? null : null;
      if ((page.originalImageId && !originalImageId) || (page.editedImageId && !editedImageId)) {
        throw new Error("위키 문서의 이미지 연결이 유효하지 않아 복원을 중단했습니다.");
      }
      return { ...page, originalImageId, editedImageId };
    });

    await heartbeat.ensure();
    window.localStorage.setItem(WORLD_CHAT_STORAGE_KEY, JSON.stringify(backup.chats));
    window.localStorage.setItem(WORLD_WIKI_KEY, JSON.stringify(restoredWiki));
    window.localStorage.setItem(THEME_STORAGE_KEY, backup.theme);

    const savedChats = parseWorldChatsData(JSON.parse(getStorageValue(WORLD_CHAT_STORAGE_KEY) ?? "null"));
    const savedWiki = parseWorldWikiData(JSON.parse(getStorageValue(WORLD_WIKI_KEY) ?? "null"));
    if (!savedChats || savedChats.length !== backup.chats.length || !savedWiki || savedWiki.length !== restoredWiki.length
      || getStorageValue(THEME_STORAGE_KEY) !== backup.theme) {
      throw new Error("복원한 로컬 자료를 다시 검증하지 못했습니다.");
    }

    await heartbeat.ensure();
    await saveWikiRestoreJournal({ ...journal, phase: "committed" });
  } catch (error) {
    if (!ownsLock) throw error;
    if (heartbeat?.isLost()) {
      throw new Error(`복원 잠금 소유권이 다른 탭으로 넘어가 자동 복구를 실행하지 않았습니다. 해당 탭이 끝난 뒤 새로고침해 주세요. (${toErrorMessage(error)})`);
    }
    try {
      await recoverWorldbuildingBackupInsideLock(owner);
      ownsLock = false;
    } catch (recoveryError) {
      throw new Error(`복원 중 오류가 발생해 자동 복구를 완료하지 못했습니다. 앱을 새로고침해 복구를 이어가 주세요. (${toErrorMessage(recoveryError)})`);
    }
    throw new Error(`ZIP 복원이 완료되지 않아 기존 자료를 복구했습니다. ${toErrorMessage(error)}`);
  }

  let cleanupWarning = false;
  try {
    cleanupWarning = !(await deleteImagesBestEffort(oldImageIds, heartbeat!.ensure));
    await clearRestoreState(owner, heartbeat!.ensure);
    ownsLock = false;
  } catch {
    // A committed journal survives and safely completes cleanup after a later page load.
    cleanupWarning = true;
  } finally {
    heartbeat?.stop();
    if (ownsLock) {
      // Do not clear another tab's marker or journal; the owner token fences this release.
      try {
        await releaseWikiRestoreLock(owner);
      } catch {
        // The persisted lease permits recovery after a crash or temporary IndexedDB error.
      }
    }
  }
  return { cleanupWarning };
}
