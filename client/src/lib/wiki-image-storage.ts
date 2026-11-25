const DATABASE_NAME = "worldseed-wiki-images";
const DATABASE_VERSION = 3;
const STORE_NAME = "images";
const RESTORE_JOURNAL_STORE = "restore-journal";
const RESTORE_LOCK_STORE = "restore-lock";
export const RESTORE_LOCK_LEASE_MS = 30_000;

export type WikiRestoreLock = { id: "active"; owner: string; leaseUntil: number };

export type WikiRestoreJournal = {
  id: "active";
  phase: "prepared" | "committed";
  oldChatData: string | null;
  oldWikiData: string | null;
  oldTheme: string | null;
  newImageIds: string[];
  oldImageIds: string[];
};

type StoredWikiImage = {
  id: string;
  blob: Blob;
};

function toErrorMessage(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  return "알 수 없는 오류";
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("이미지 저장소를 열 수 없습니다. 이 브라우저에서는 IndexedDB를 사용할 수 없습니다."));
      return;
    }

    let request: IDBOpenDBRequest;
    try {
      request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
    } catch (error) {
      reject(new Error(`이미지 저장소를 열 수 없습니다: ${toErrorMessage(error)}`));
      return;
    }

    let settled = false;
    const rejectOnce = (error: Error) => {
      if (settled) return;
      settled = true;
      reject(error);
    };

    request.onupgradeneeded = () => {
      try {
        const database = request.result;
        if (!database.objectStoreNames.contains(STORE_NAME)) {
          database.createObjectStore(STORE_NAME, { keyPath: "id" });
        }
        if (!database.objectStoreNames.contains(RESTORE_JOURNAL_STORE)) {
          database.createObjectStore(RESTORE_JOURNAL_STORE, { keyPath: "id" });
        }
        if (!database.objectStoreNames.contains(RESTORE_LOCK_STORE)) {
          database.createObjectStore(RESTORE_LOCK_STORE, { keyPath: "id" });
        }
      } catch (error) {
        rejectOnce(new Error(`이미지 저장소를 준비하지 못했습니다: ${toErrorMessage(error)}`));
        try {
          request.transaction?.abort();
        } catch {
          // The open request will report the upgrade failure.
        }
      }
    };

    request.onblocked = () => {
      rejectOnce(new Error("이미지 저장소를 열 수 없습니다. 다른 탭에서 저장소를 사용 중입니다."));
    };

    request.onerror = () => {
      rejectOnce(new Error(`이미지 저장소를 열 수 없습니다: ${toErrorMessage(request.error)}`));
    };

    request.onsuccess = () => {
      const database = request.result;
      if (settled) {
        database.close();
        return;
      }
      settled = true;
      resolve(database);
    };
  });
}

function runTransaction<T>(
  mode: IDBTransactionMode,
  operation: (store: IDBObjectStore) => IDBRequest<T>,
  storeName = STORE_NAME,
): Promise<T> {
  return openDatabase().then(
    database =>
      new Promise<T>((resolve, reject) => {
        let requestResult: T | undefined;
        let requestCompleted = false;
        let settled = false;
        let transaction: IDBTransaction;

        const rejectOnce = (error: Error) => {
          if (settled) return;
          settled = true;
          reject(error);
        };

        try {
          transaction = database.transaction(storeName, mode);
          const request = operation(transaction.objectStore(storeName));
          request.onsuccess = () => {
            requestResult = request.result;
            requestCompleted = true;
          };
          request.onerror = () => {
            rejectOnce(new Error(`이미지 저장소 요청에 실패했습니다: ${toErrorMessage(request.error)}`));
          };
          transaction.oncomplete = () => {
            database.close();
            if (settled) return;
            settled = true;
            if (requestCompleted) resolve(requestResult as T);
            else reject(new Error("이미지 저장소 작업이 완료되지 않았습니다."));
          };
          transaction.onabort = () => {
            database.close();
            rejectOnce(new Error(`이미지 저장소 작업이 중단되었습니다: ${toErrorMessage(transaction.error)}`));
          };
          transaction.onerror = () => {
            rejectOnce(new Error(`이미지 저장소 작업에 실패했습니다: ${toErrorMessage(transaction.error)}`));
          };
        } catch (error) {
          database.close();
          rejectOnce(new Error(`이미지 저장소 작업을 시작하지 못했습니다: ${toErrorMessage(error)}`));
        }
      }),
  );
}

function createId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
}

export async function putWikiImage(blob: Blob, id = createId()): Promise<string> {
  await runTransaction("readwrite", store => store.put({ id, blob } satisfies StoredWikiImage));
  return id;
}

export async function getWikiImage(id: string): Promise<Blob | null> {
  const record = await runTransaction<StoredWikiImage | undefined>("readonly", store => store.get(id));
  return record?.blob ?? null;
}

export async function deleteWikiImage(id: string): Promise<void> {
  await runTransaction<undefined>("readwrite", store => store.delete(id));
}

export async function saveWikiRestoreJournal(journal: WikiRestoreJournal): Promise<void> {
  await runTransaction<IDBValidKey>("readwrite", store => store.put(journal), RESTORE_JOURNAL_STORE);
}

export async function getWikiRestoreJournal(): Promise<WikiRestoreJournal | undefined> {
  const value = await runTransaction<WikiRestoreJournal | undefined>(
    "readonly",
    store => store.get("active"),
    RESTORE_JOURNAL_STORE,
  );
  if (!value) return undefined;
  if (
    value.id !== "active" ||
    (value.phase !== "prepared" && value.phase !== "committed") ||
    !(value.oldChatData === null || typeof value.oldChatData === "string") ||
    !(value.oldWikiData === null || typeof value.oldWikiData === "string") ||
    !(value.oldTheme === null || typeof value.oldTheme === "string") ||
    !Array.isArray(value.newImageIds) || !value.newImageIds.every(id => typeof id === "string") ||
    !Array.isArray(value.oldImageIds) || !value.oldImageIds.every(id => typeof id === "string")
  ) {
    throw new Error("복원 저널 데이터가 손상되었습니다.");
  }
  return value;
}

export async function deleteWikiRestoreJournal(): Promise<void> {
  await runTransaction<undefined>("readwrite", store => store.delete("active"), RESTORE_JOURNAL_STORE);
}

async function updateWikiRestoreLock(action: "acquire" | "renew" | "release", owner: string): Promise<boolean> {
  const database = await openDatabase();
  return new Promise<boolean>((resolve, reject) => {
    let transaction: IDBTransaction;
    let result = false;
    let settled = false;
    const rejectOnce = (error: Error) => {
      if (settled) return;
      settled = true;
      reject(error);
    };
    try {
      transaction = database.transaction(RESTORE_LOCK_STORE, "readwrite");
      const store = transaction.objectStore(RESTORE_LOCK_STORE);
      const request = store.get("active");
      request.onsuccess = () => {
        const current = request.result as WikiRestoreLock | undefined;
        if (action === "acquire") {
          if (!current || !Number.isFinite(current.leaseUntil) || current.leaseUntil <= Date.now()) {
            store.put({ id: "active", owner, leaseUntil: Date.now() + RESTORE_LOCK_LEASE_MS } satisfies WikiRestoreLock);
            result = true;
          }
        } else if (action === "renew") {
          if (current?.id === "active" && current.owner === owner && current.leaseUntil > Date.now()) {
            store.put({ ...current, leaseUntil: Date.now() + RESTORE_LOCK_LEASE_MS });
            result = true;
          }
        } else if (!current || (current.id === "active" && current.owner === owner)) {
          if (current) store.delete("active");
          result = true;
        }
      };
      request.onerror = () => rejectOnce(new Error(`복원 잠금 기록을 확인하지 못했습니다: ${toErrorMessage(request.error)}`));
      transaction.oncomplete = () => {
        database.close();
        if (settled) return;
        settled = true;
        resolve(result);
      };
      transaction.onabort = () => {
        database.close();
        rejectOnce(new Error(`복원 잠금 작업이 중단되었습니다: ${toErrorMessage(transaction.error)}`));
      };
      transaction.onerror = () => {
        rejectOnce(new Error(`복원 잠금 작업에 실패했습니다: ${toErrorMessage(transaction.error)}`));
      };
    } catch (error) {
      database.close();
      rejectOnce(new Error(`복원 잠금 작업을 시작하지 못했습니다: ${toErrorMessage(error)}`));
    }
  });
}

export function acquireWikiRestoreLock(owner: string): Promise<boolean> {
  return updateWikiRestoreLock("acquire", owner);
}

export function renewWikiRestoreLock(owner: string): Promise<boolean> {
  return updateWikiRestoreLock("renew", owner);
}

export function releaseWikiRestoreLock(owner: string): Promise<boolean> {
  return updateWikiRestoreLock("release", owner);
}

export async function getWikiRestoreLock(): Promise<WikiRestoreLock | undefined> {
  const value = await runTransaction<WikiRestoreLock | undefined>("readonly", store => store.get("active"), RESTORE_LOCK_STORE);
  if (!value) return undefined;
  if (value.id !== "active" || typeof value.owner !== "string" || !value.owner || !Number.isFinite(value.leaseUntil)) {
    throw new Error("복원 잠금 기록이 손상되었습니다.");
  }
  return value;
}

export async function finalizeWikiRestore(owner: string): Promise<boolean> {
  const database = await openDatabase();
  return new Promise<boolean>((resolve, reject) => {
    let transaction: IDBTransaction;
    let finalized = false;
    let settled = false;
    const rejectOnce = (error: Error) => {
      if (settled) return;
      settled = true;
      reject(error);
    };
    try {
      transaction = database.transaction([RESTORE_JOURNAL_STORE, RESTORE_LOCK_STORE], "readwrite");
      const journalStore = transaction.objectStore(RESTORE_JOURNAL_STORE);
      const lockStore = transaction.objectStore(RESTORE_LOCK_STORE);
      const request = lockStore.get("active");
      request.onsuccess = () => {
        const current = request.result as WikiRestoreLock | undefined;
        if (current?.id === "active" && current.owner === owner && current.leaseUntil > Date.now()) {
          journalStore.delete("active");
          lockStore.delete("active");
          finalized = true;
        }
      };
      request.onerror = () => rejectOnce(new Error(`복원 완료 기록을 확인하지 못했습니다: ${toErrorMessage(request.error)}`));
      transaction.oncomplete = () => {
        database.close();
        if (settled) return;
        settled = true;
        resolve(finalized);
      };
      transaction.onabort = () => {
        database.close();
        rejectOnce(new Error(`복원 완료 기록을 저장하지 못했습니다: ${toErrorMessage(transaction.error)}`));
      };
      transaction.onerror = () => rejectOnce(new Error(`복원 완료 기록에 실패했습니다: ${toErrorMessage(transaction.error)}`));
    } catch (error) {
      database.close();
      rejectOnce(new Error(`복원 완료 처리를 시작하지 못했습니다: ${toErrorMessage(error)}`));
    }
  });
}
