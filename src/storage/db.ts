import type { ActivityEnvelope } from "../domain/types";
import type { PracticeState } from "../domain/practice";

const DB_NAME = "meridian";
const DB_VERSION = 1;
const STORE_ACTIVITIES = "activities";
const STORE_PRACTICE = "practice";
const STORE_PREFS = "prefs";
const STORE_META = "meta";
export const MAX_SAVED_ACTIVITIES = 20;

export type StoredActivity = {
  digest: string;
  envelope: ActivityEnvelope;
  createdAt: number;
  lastOpenedAt: number;
};

export type StoredPractice = {
  digest: string;
  state: PracticeState;
  stateVersion: number;
  savedAt: number;
};

export type SessionPointer = {
  kind: "practice" | "preview" | "review";
  digest: string;
  updatedAt: number;
};

export type SavePracticeResult =
  | { ok: true; stateVersion: number }
  | { ok: false; code: "conflict" | "storage-error"; message: string };

export type SaveActivityResult =
  | { ok: true; created: boolean }
  | { ok: false; code: "full" | "storage-error"; message: string };

function requestToPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("IndexedDB request failed"));
  });
}

function transactionDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("IndexedDB transaction failed"));
    tx.onabort = () => reject(tx.error ?? new Error("IndexedDB transaction aborted"));
  });
}

let dbPromise: Promise<IDBDatabase> | null = null;

export function openMeridianDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  const opening = new Promise<IDBDatabase>((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB is not available in this browser context."));
      return;
    }
    let request: IDBOpenDBRequest;
    try {
      request = indexedDB.open(DB_NAME, DB_VERSION);
    } catch (error) {
      reject(error instanceof Error ? error : new Error("IndexedDB open failed"));
      return;
    }
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_ACTIVITIES)) {
        db.createObjectStore(STORE_ACTIVITIES, { keyPath: "digest" });
      }
      if (!db.objectStoreNames.contains(STORE_PRACTICE)) {
        db.createObjectStore(STORE_PRACTICE, { keyPath: "digest" });
      }
      if (!db.objectStoreNames.contains(STORE_PREFS)) {
        db.createObjectStore(STORE_PREFS, { keyPath: "key" });
      }
      if (!db.objectStoreNames.contains(STORE_META)) {
        db.createObjectStore(STORE_META, { keyPath: "key" });
      }
    };
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => db.close();
      resolve(db);
    };
    request.onerror = () => reject(request.error ?? new Error("IndexedDB open failed"));
    request.onblocked = () => reject(new Error("IndexedDB upgrade is blocked by another tab."));
  });
  const guarded: Promise<IDBDatabase> = opening.catch((error: unknown) => {
    dbPromise = null;
    throw error;
  });
  dbPromise = guarded;
  return guarded;
}

export async function listActivities(): Promise<StoredActivity[]> {
  const db = await openMeridianDb();
  const tx = db.transaction(STORE_ACTIVITIES, "readonly");
  const rows = await requestToPromise(tx.objectStore(STORE_ACTIVITIES).getAll() as IDBRequest<StoredActivity[]>);
  await transactionDone(tx);
  return rows.sort((a, b) => b.lastOpenedAt - a.lastOpenedAt);
}

export async function getActivity(digest: string): Promise<StoredActivity | null> {
  const db = await openMeridianDb();
  const tx = db.transaction(STORE_ACTIVITIES, "readonly");
  const row = await requestToPromise(tx.objectStore(STORE_ACTIVITIES).get(digest) as IDBRequest<StoredActivity | undefined>);
  await transactionDone(tx);
  return row ?? null;
}

/** Save a pack, refusing to silently evict when the 20-activity cap is reached. */
export async function saveActivity(envelope: ActivityEnvelope, touchExisting = true): Promise<SaveActivityResult> {
  try {
    const db = await openMeridianDb();
    const tx = db.transaction(STORE_ACTIVITIES, "readwrite");
    const store = tx.objectStore(STORE_ACTIVITIES);
    const existing = await requestToPromise(store.get(envelope.digest) as IDBRequest<StoredActivity | undefined>);
    const now = Date.now();
    if (existing) {
      if (touchExisting) {
        store.put({ ...existing, lastOpenedAt: now });
        await transactionDone(tx);
      } else {
        tx.abort();
      }
      return { ok: true, created: false };
    }
    const count = await requestToPromise(store.count());
    if (count >= MAX_SAVED_ACTIVITIES) {
      tx.abort();
      return {
        ok: false,
        code: "full",
        message: `Saved activities is full (${MAX_SAVED_ACTIVITIES} maximum). Delete an older activity or continue in memory.`
      };
    }
    const record: StoredActivity = {
      digest: envelope.digest,
      envelope,
      createdAt: now,
      lastOpenedAt: now
    };
    store.put(record);
    await transactionDone(tx);
    return { ok: true, created: true };
  } catch (error) {
    return {
      ok: false,
      code: "storage-error",
      message: `Local saving is unavailable: ${error instanceof Error ? error.message : "unknown storage error"}`
    };
  }
}

export async function getStoredPractice(digest: string): Promise<StoredPractice | null> {
  const db = await openMeridianDb();
  const tx = db.transaction(STORE_PRACTICE, "readonly");
  const row = await requestToPromise(tx.objectStore(STORE_PRACTICE).get(digest) as IDBRequest<StoredPractice | undefined>);
  await transactionDone(tx);
  return row ?? null;
}

/**
 * Compare-and-swap save. Pass expectedVersion 0 for a new attempt, or the
 * version last read/written by this tab. A stale tab is rejected, never overwritten.
 */
export async function savePractice(
  digest: string,
  state: PracticeState,
  expectedVersion: number
): Promise<SavePracticeResult> {
  try {
    const db = await openMeridianDb();
    const tx = db.transaction(STORE_PRACTICE, "readwrite");
    const store = tx.objectStore(STORE_PRACTICE);
    const existing = await requestToPromise(store.get(digest) as IDBRequest<StoredPractice | undefined>);
    const current = existing?.stateVersion ?? 0;
    if (current !== expectedVersion) {
      tx.abort();
      return {
        ok: false,
        code: "conflict",
        message: "Another tab changed this activity. Reload saved progress or continue separately in memory."
      };
    }
    const nextVersion = current + 1;
    const record: StoredPractice = {
      digest,
      state,
      stateVersion: nextVersion,
      savedAt: Date.now()
    };
    store.put(record);
    await transactionDone(tx);
    return { ok: true, stateVersion: nextVersion };
  } catch (error) {
    return {
      ok: false,
      code: "storage-error",
      message: `Progress could not be saved locally: ${error instanceof Error ? error.message : "unknown storage error"}. Your work remains in memory; export the activity if needed.`
    };
  }
}

export async function deletePractice(digest: string): Promise<void> {
  const db = await openMeridianDb();
  const tx = db.transaction(STORE_PRACTICE, "readwrite");
  tx.objectStore(STORE_PRACTICE).delete(digest);
  await transactionDone(tx);
}

export async function deleteActivityBundle(digest: string): Promise<void> {
  const db = await openMeridianDb();
  const tx = db.transaction([STORE_ACTIVITIES, STORE_PRACTICE, STORE_PREFS], "readwrite");
  tx.objectStore(STORE_ACTIVITIES).delete(digest);
  tx.objectStore(STORE_PRACTICE).delete(digest);
  const prefs = tx.objectStore(STORE_PREFS);
  const pointer = await requestToPromise(prefs.get("lastSession") as IDBRequest<{ key: string; value: SessionPointer } | undefined>);
  if (pointer?.value.digest === digest) prefs.delete("lastSession");
  await transactionDone(tx);
}

export async function setSessionPointer(pointer: SessionPointer): Promise<void> {
  const db = await openMeridianDb();
  const tx = db.transaction(STORE_PREFS, "readwrite");
  tx.objectStore(STORE_PREFS).put({ key: "lastSession", value: pointer });
  await transactionDone(tx);
}

export async function getSessionPointer(): Promise<SessionPointer | null> {
  try {
    const db = await openMeridianDb();
    const tx = db.transaction(STORE_PREFS, "readonly");
    const row = await requestToPromise(
      tx.objectStore(STORE_PREFS).get("lastSession") as IDBRequest<{ key: string; value: SessionPointer } | undefined>
    );
    await transactionDone(tx);
    const value = row?.value;
    if (
      !value ||
      !["practice", "preview", "review"].includes(value.kind) ||
      typeof value.digest !== "string" ||
      !/^[0-9a-f]{64}$/.test(value.digest)
    ) {
      return null;
    }
    return value;
  } catch {
    return null;
  }
}

export async function clearSessionPointer(): Promise<void> {
  try {
    const db = await openMeridianDb();
    const tx = db.transaction(STORE_PREFS, "readwrite");
    tx.objectStore(STORE_PREFS).delete("lastSession");
    await transactionDone(tx);
  } catch {
    // Non-critical metadata.
  }
}

export async function setPreference(key: string, value: unknown): Promise<void> {
  const db = await openMeridianDb();
  const tx = db.transaction(STORE_PREFS, "readwrite");
  tx.objectStore(STORE_PREFS).put({ key, value });
  await transactionDone(tx);
}

export async function getPreference<T>(key: string): Promise<T | null> {
  try {
    const db = await openMeridianDb();
    const tx = db.transaction(STORE_PREFS, "readonly");
    const row = await requestToPromise(tx.objectStore(STORE_PREFS).get(key) as IDBRequest<{ key: string; value: T } | undefined>);
    await transactionDone(tx);
    return row?.value ?? null;
  } catch {
    return null;
  }
}

/** Clear only Meridian's own IndexedDB stores. Never touches other origins or apps. */
export async function clearAllMeridianData(): Promise<void> {
  const db = await openMeridianDb();
  const tx = db.transaction([STORE_ACTIVITIES, STORE_PRACTICE, STORE_PREFS, STORE_META], "readwrite");
  tx.objectStore(STORE_ACTIVITIES).clear();
  tx.objectStore(STORE_PRACTICE).clear();
  tx.objectStore(STORE_PREFS).clear();
  tx.objectStore(STORE_META).clear();
  await transactionDone(tx);
}
