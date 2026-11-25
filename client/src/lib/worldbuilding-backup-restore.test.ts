import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createWorldbuildingBackup, parseWorldbuildingBackup, type WorldbuildingBackupInput } from "./worldbuilding-backup";
import { recoverWorldbuildingBackupIfNeeded, restoreWorldbuildingBackup } from "./worldbuilding-backup-restore";
import { WORLDSEED_RESTORE_MARKER_KEY, WORLDSEED_RESTORE_ACTIVE } from "./backup-restore-state";
import { acquireWikiRestoreLock, getWikiImage, getWikiRestoreJournal, getWikiRestoreLock, putWikiImage, releaseWikiRestoreLock, renewWikiRestoreLock, saveWikiRestoreJournal, type WikiRestoreJournal } from "./wiki-image-storage";
import { loadWorldChats, WORLD_CHAT_STORAGE_KEY, type WorldChat } from "./worldbuilding-storage";
import { readWorldWiki, WORLD_WIKI_KEY, type WikiPage, createEmptyCharacterSheet } from "./worldbuilding-wiki";
import { THEME_STORAGE_KEY } from "./theme-storage";

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x01]);

function makeChat(id: string, title: string): WorldChat {
  return {
    id,
    title,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-02T00:00:00.000Z",
    genre: ["판타지"],
    lore: `${title}의 설정`,
    toneContrast: "",
    involvement: "minimal",
    favorite: false,
    autoMindmap: false,
    memory: { confirmed: [], pending: [], unresolved: [] },
    messages: [],
  };
}

function makePage(id: string, worldId: string, title: string, imageId: string | null = null): WikiPage {
  return {
    id,
    worldId,
    type: "character",
    title,
    summary: "",
    body: "",
    tags: [],
    originalImageId: imageId,
    editedImageId: imageId,
    character: createEmptyCharacterSheet(),
    createdAt: "2026-01-02T00:00:00.000Z",
    updatedAt: "2026-01-03T00:00:00.000Z",
  };
}

function makeBackupInput(): WorldbuildingBackupInput {
  const chat = makeChat("backup-chat", "새 세계");
  return {
    chats: [chat],
    wiki: [makePage("backup-page", chat.id, "새 인물", "backup-image")],
    theme: "light",
    images: [{ id: "backup-image", mimeType: "image/png", bytes: PNG }],
  };
}

function makeLocalStorage(initial: Record<string, string> = {}, failWrite?: (key: string, value: string) => boolean) {
  const values = new Map(Object.entries(initial));
  const localStorage = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => {
      if (failWrite?.(key, value)) throw new Error("테스트용 저장 실패");
      values.set(key, String(value));
    },
    removeItem: (key: string) => { values.delete(key); },
  };
  return { values, localStorage };
}

async function deleteTestDatabases() {
  const factory = indexedDB as IDBFactory & { databases?: () => Promise<Array<{ name?: string }>> };
  const databases = await factory.databases?.() ?? [];
  await Promise.all(databases.flatMap(item => item.name ? [new Promise<void>((resolve, reject) => {
    const request = indexedDB.deleteDatabase(item.name!);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
    request.onblocked = () => resolve();
  })] : []));
}

async function listImageIds(): Promise<string[]> {
  const factory = indexedDB as IDBFactory & { databases?: () => Promise<Array<{ name?: string }>> };
  const name = (await factory.databases?.() ?? []).map(item => item.name).find((value): value is string => Boolean(value));
  if (!name) return [];
  const database = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(name);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  if (!database.objectStoreNames.contains("images")) {
    database.close();
    return [];
  }
  return await new Promise<string[]>((resolve, reject) => {
    const transaction = database.transaction("images", "readonly");
    const request = transaction.objectStore("images").getAllKeys();
    request.onsuccess = () => resolve(request.result.map(String));
    request.onerror = () => reject(request.error);
    transaction.oncomplete = () => database.close();
    transaction.onerror = () => { database.close(); reject(transaction.error); };
  });
}

async function makeParsedBackup() {
  return parseWorldbuildingBackup(await createWorldbuildingBackup(makeBackupInput()));
}

function installBrowserRestoreLock() {
  let held = false;
  const locks = {
    request: async (
      name: string,
      options: { ifAvailable?: boolean },
      callback: (lock: { name: string } | null) => Promise<unknown> | unknown,
    ) => {
      if (held && options.ifAvailable) return callback(null);
      if (held) throw new Error("test lock is busy");
      held = true;
      try {
        return await callback({ name });
      } finally {
        held = false;
      }
    },
  };
  vi.stubGlobal("navigator", { locks });
}

beforeEach(async () => {
  vi.unstubAllGlobals();
  await deleteTestDatabases();
  installBrowserRestoreLock();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("worldbuilding ZIP restore journal", () => {
  it("does not acquire the exclusive browser lock on a normal boot with no recovery work", async () => {
    let requests = 0;
    vi.stubGlobal("navigator", {
      locks: {
        request: async (_name: string, _options: { ifAvailable?: boolean }, callback: (lock: { name: string } | null) => Promise<unknown> | unknown) => {
          requests += 1;
          return callback({ name: _name });
        },
      },
    });
    vi.stubGlobal("window", { localStorage: makeLocalStorage().localStorage });

    await recoverWorldbuildingBackupIfNeeded();

    expect(requests).toBe(0);
  });

  it("refuses restore without Web Locks before changing local data", async () => {
    const oldChatRaw = JSON.stringify([makeChat("old-chat", "기존 자료")]);
    const storage = makeLocalStorage({
      [WORLD_CHAT_STORAGE_KEY]: oldChatRaw,
      [WORLD_WIKI_KEY]: "[]",
      [THEME_STORAGE_KEY]: "dark",
    });
    vi.stubGlobal("navigator", {});
    vi.stubGlobal("window", { localStorage: storage.localStorage });

    await expect(restoreWorldbuildingBackup(await makeParsedBackup())).rejects.toThrow("최신 브라우저");
    expect(storage.values.get(WORLD_CHAT_STORAGE_KEY)).toBe(oldChatRaw);
    expect(storage.values.get(THEME_STORAGE_KEY)).toBe("dark");
    expect(storage.values.has(WORLDSEED_RESTORE_MARKER_KEY)).toBe(false);
    expect(await getWikiRestoreLock()).toBeUndefined();
    await expect(recoverWorldbuildingBackupIfNeeded()).resolves.toBeUndefined();
  });

  it("grants one atomic IndexedDB lock and fences the previous owner after lease expiry", async () => {
    const owners = ["tab-alpha", "tab-beta"];
    const acquired = await Promise.all(owners.map(owner => acquireWikiRestoreLock(owner)));
    expect(acquired.filter(Boolean)).toHaveLength(1);
    const winner = owners[acquired[0] ? 0 : 1]!;
    const loser = owners[acquired[0] ? 1 : 0]!;
    expect((await getWikiRestoreLock())?.owner).toBe(winner);

    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("worldseed-wiki-images");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction("restore-lock", "readwrite");
      const store = transaction.objectStore("restore-lock");
      const request = store.get("active");
      request.onsuccess = () => store.put({ ...request.result, leaseUntil: Date.now() - 1 });
      request.onerror = () => reject(request.error);
      transaction.oncomplete = () => resolve();
      transaction.onabort = () => reject(transaction.error);
    });
    database.close();

    expect(await acquireWikiRestoreLock(loser)).toBe(true);
    expect(await renewWikiRestoreLock(winner)).toBe(false);
    expect((await getWikiRestoreLock())?.owner).toBe(loser);
    expect(await releaseWikiRestoreLock(winner)).toBe(false);
    expect(await releaseWikiRestoreLock(loser)).toBe(true);
  });

  it("refuses a second simultaneous restore without changing the first restore's data", async () => {
    const storage = makeLocalStorage({
      [WORLD_CHAT_STORAGE_KEY]: JSON.stringify([makeChat("old-chat", "기존 세계")]),
      [WORLD_WIKI_KEY]: "[]",
      [THEME_STORAGE_KEY]: "dark",
    });
    vi.stubGlobal("window", { localStorage: storage.localStorage });
    const backup = await makeParsedBackup();

    const outcomes = await Promise.allSettled([
      restoreWorldbuildingBackup(backup),
      restoreWorldbuildingBackup(backup),
    ]);

    expect(outcomes.filter(result => result.status === "fulfilled")).toHaveLength(1);
    const rejected = outcomes.find(result => result.status === "rejected");
    expect(rejected?.status === "rejected" ? String(rejected.reason) : "").toContain("다른 탭");
    expect(loadWorldChats().map(chat => chat.title)).toEqual(["새 세계"]);
    expect(readWorldWiki().entries[0]?.title).toBe("새 인물");
    expect(storage.values.has(WORLDSEED_RESTORE_MARKER_KEY)).toBe(false);
    expect(await listImageIds()).toHaveLength(1);
  });

  it("does not recover or overwrite a journal while another tab holds the live lock", async () => {
    const oldChatRaw = JSON.stringify([makeChat("old-chat", "저장된 원래 세계")]);
    const storage = makeLocalStorage({
      [WORLD_CHAT_STORAGE_KEY]: JSON.stringify([makeChat("partial", "복원 중 데이터")]),
      [WORLD_WIKI_KEY]: "[]",
      [THEME_STORAGE_KEY]: "light",
      [WORLDSEED_RESTORE_MARKER_KEY]: WORLDSEED_RESTORE_ACTIVE,
    });
    vi.stubGlobal("window", { localStorage: storage.localStorage });
    await saveWikiRestoreJournal({
      id: "active",
      phase: "prepared",
      oldChatData: oldChatRaw,
      oldWikiData: "[]",
      oldTheme: "dark",
      newImageIds: [],
      oldImageIds: [],
    });
    await acquireWikiRestoreLock("active-tab");

    await expect(recoverWorldbuildingBackupIfNeeded()).rejects.toThrow("다른 탭");
    expect(storage.values.get(WORLD_CHAT_STORAGE_KEY)).toContain("복원 중 데이터");
    expect((await getWikiRestoreJournal())?.oldChatData).toBe(oldChatRaw);
    expect((await getWikiRestoreLock())?.owner).toBe("active-tab");
    await releaseWikiRestoreLock("active-tab");
  });

  it("writes images, chats, wiki and theme, then removes old images and journal", async () => {
    const oldChat = makeChat("old-chat", "기존 세계");
    const oldImageId = await putWikiImage(new Blob([PNG], { type: "image/png" }), "old-image");
    const oldWiki = [makePage("old-page", oldChat.id, "기존 인물", oldImageId)];
    const storage = makeLocalStorage({
      [WORLD_CHAT_STORAGE_KEY]: JSON.stringify([oldChat]),
      [WORLD_WIKI_KEY]: JSON.stringify(oldWiki),
      [THEME_STORAGE_KEY]: "dark",
    });
    vi.stubGlobal("window", { localStorage: storage.localStorage });

    const result = await restoreWorldbuildingBackup(await makeParsedBackup());
    const restoredWiki = readWorldWiki();
    const restoredPage = restoredWiki.entries[0];
    expect(result.cleanupWarning).toBe(false);
    expect(loadWorldChats().map(chat => chat.title)).toEqual(["새 세계"]);
    expect(restoredWiki.writable).toBe(true);
    expect(restoredPage?.title).toBe("새 인물");
    expect(restoredPage?.originalImageId).not.toBe("backup-image");
    expect(restoredPage?.editedImageId).toBe(restoredPage?.originalImageId);
    expect(await getWikiImage(restoredPage!.originalImageId!)).toBeInstanceOf(Blob);
    expect(storage.values.get(THEME_STORAGE_KEY)).toBe("light");
    expect(storage.values.has(WORLDSEED_RESTORE_MARKER_KEY)).toBe(false);
    expect(await getWikiRestoreJournal()).toBeUndefined();
    expect(await listImageIds()).toEqual([restoredPage?.originalImageId]);
  });

  it("restores the prior local data if a write fails after chats were updated", async () => {
    const oldChat = makeChat("old-chat", "변경 전 세계");
    const oldImageId = await putWikiImage(new Blob([PNG], { type: "image/png" }), "old-image");
    const oldWiki = [makePage("old-page", oldChat.id, "변경 전 인물", oldImageId)];
    const oldChatRaw = JSON.stringify([oldChat]);
    const oldWikiRaw = JSON.stringify(oldWiki);
    const storage = makeLocalStorage({
      [WORLD_CHAT_STORAGE_KEY]: oldChatRaw,
      [WORLD_WIKI_KEY]: oldWikiRaw,
      [THEME_STORAGE_KEY]: "dark",
    }, (key, value) => key === WORLD_WIKI_KEY && value.includes("새 인물"));
    vi.stubGlobal("window", { localStorage: storage.localStorage });

    await expect(restoreWorldbuildingBackup(await makeParsedBackup())).rejects.toThrow("기존 자료를 복구했습니다");
    expect(storage.values.get(WORLD_CHAT_STORAGE_KEY)).toBe(oldChatRaw);
    expect(storage.values.get(WORLD_WIKI_KEY)).toBe(oldWikiRaw);
    expect(storage.values.get(THEME_STORAGE_KEY)).toBe("dark");
    expect(storage.values.has(WORLDSEED_RESTORE_MARKER_KEY)).toBe(false);
    expect(await getWikiRestoreJournal()).toBeUndefined();
    expect((await listImageIds()).sort()).toEqual([oldImageId]);
  });

  it("rolls back a prepared restore on the next app startup", async () => {
    const oldChat = makeChat("old-chat", "복구해야 할 세계");
    const oldChatRaw = JSON.stringify([oldChat]);
    const oldWikiRaw = JSON.stringify([makePage("old-page", oldChat.id, "복구해야 할 인물")]);
    const stagedImageId = await putWikiImage(new Blob([PNG], { type: "image/png" }), "staged-image");
    const journal: WikiRestoreJournal = {
      id: "active",
      phase: "prepared",
      oldChatData: oldChatRaw,
      oldWikiData: oldWikiRaw,
      oldTheme: "dark",
      newImageIds: [stagedImageId],
      oldImageIds: [],
    };
    const storage = makeLocalStorage({
      [WORLD_CHAT_STORAGE_KEY]: JSON.stringify([makeChat("partial", "부분 복원")]),
      [WORLD_WIKI_KEY]: "[]",
      [THEME_STORAGE_KEY]: "light",
      [WORLDSEED_RESTORE_MARKER_KEY]: WORLDSEED_RESTORE_ACTIVE,
    });
    vi.stubGlobal("window", { localStorage: storage.localStorage });
    await saveWikiRestoreJournal(journal);

    await recoverWorldbuildingBackupIfNeeded();

    expect(loadWorldChats().map(chat => chat.title)).toEqual(["복구해야 할 세계"]);
    expect(readWorldWiki().entries[0]?.title).toBe("복구해야 할 인물");
    expect(storage.values.get(THEME_STORAGE_KEY)).toBe("dark");
    expect(storage.values.has(WORLDSEED_RESTORE_MARKER_KEY)).toBe(false);
    expect(await listImageIds()).toEqual([]);
    expect(await getWikiRestoreJournal()).toBeUndefined();
  });

  it("finishes old-image cleanup after a committed restore is interrupted", async () => {
    const oldImageId = await putWikiImage(new Blob([PNG], { type: "image/png" }), "committed-old-image");
    const newImageId = await putWikiImage(new Blob([PNG], { type: "image/png" }), "committed-new-image");
    const newChat = makeChat("new-chat", "복원 완료 세계");
    const newWiki = [makePage("new-page", newChat.id, "복원 완료 인물", newImageId)];
    const storage = makeLocalStorage({
      [WORLD_CHAT_STORAGE_KEY]: JSON.stringify([newChat]),
      [WORLD_WIKI_KEY]: JSON.stringify(newWiki),
      [THEME_STORAGE_KEY]: "light",
      [WORLDSEED_RESTORE_MARKER_KEY]: WORLDSEED_RESTORE_ACTIVE,
    });
    vi.stubGlobal("window", { localStorage: storage.localStorage });
    await saveWikiRestoreJournal({
      id: "active",
      phase: "committed",
      oldChatData: null,
      oldWikiData: null,
      oldTheme: null,
      newImageIds: [newImageId],
      oldImageIds: [oldImageId],
    });

    await recoverWorldbuildingBackupIfNeeded();

    expect(loadWorldChats().map(chat => chat.title)).toEqual(["복원 완료 세계"]);
    expect(readWorldWiki().entries[0]?.originalImageId).toBe(newImageId);
    expect(await getWikiImage(newImageId)).toBeInstanceOf(Blob);
    expect(await getWikiImage(oldImageId)).toBeNull();
    expect(storage.values.has(WORLDSEED_RESTORE_MARKER_KEY)).toBe(false);
    expect(await getWikiRestoreJournal()).toBeUndefined();
    expect(await listImageIds()).toEqual([newImageId]);
  });
});
