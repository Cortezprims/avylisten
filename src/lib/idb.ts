// AVYLISTEN — Stockage local IndexedDB des documents (100 % côté client)

import type { StoredDoc } from "./store";

const DB_NAME = "avylisten-db";
const DB_VERSION = 2;
const STORE = "docs";
/** échantillons de voix de référence (clonage AvyClone) — jamais synchronisés */
const REF_STORE = "voicerefs";

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB indisponible dans cet environnement."));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) {
        db.createObjectStore(STORE, { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains(REF_STORE)) {
        db.createObjectStore(REF_STORE, { keyPath: "id" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("Échec d'ouverture d'IndexedDB"));
  });
}

async function withStore<T>(
  mode: IDBTransactionMode,
  fn: (store: IDBObjectStore) => IDBRequest<T> | void,
  storeName: string = STORE
): Promise<T | undefined> {
  const db = await openDb();
  return new Promise<T | undefined>((resolve, reject) => {
    const tx = db.transaction(storeName, mode);
    const store = tx.objectStore(storeName);
    let result: T | undefined;
    const request = fn(store);
    if (request) {
      request.onsuccess = () => {
        result = request.result;
      };
    }
    tx.oncomplete = () => {
      db.close();
      resolve(result);
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error ?? new Error("Erreur IndexedDB"));
    };
    tx.onabort = () => {
      db.close();
      reject(tx.error ?? new Error("Transaction annulée"));
    };
  });
}

export async function idbPutDoc(doc: StoredDoc): Promise<void> {
  await withStore("readwrite", (store) => store.put(doc));
}

export async function idbGetDoc(id: string): Promise<StoredDoc | undefined> {
  const doc = await withStore<StoredDoc | undefined>("readonly", (store) =>
    store.get(id) as IDBRequest<StoredDoc | undefined>
  );
  return doc;
}

export async function idbGetAllDocs(): Promise<StoredDoc[]> {
  const docs = await withStore<StoredDoc[]>("readonly", (store) =>
    store.getAll() as IDBRequest<StoredDoc[]>
  );
  return docs ?? [];
}

export async function idbDeleteDoc(id: string): Promise<void> {
  await withStore("readwrite", (store) => store.delete(id));
}

export async function idbClearDocs(): Promise<void> {
  await withStore("readwrite", (store) => store.clear());
}

export async function idbApproxSize(): Promise<number> {
  const docs = await idbGetAllDocs();
  return docs.reduce((sum, d) => sum + JSON.stringify(d).length, 0);
}

/* ---------- échantillons de voix de référence (clonage) ---------- */

export interface VoiceRefRecord {
  /** identifiant du profil Voicestudio */
  id: string;
  /** enregistrement nettoyé, WAV mono 16 bits */
  blob: Blob;
  /** transcription lue par la personne (améliore nettement le clonage) */
  refText: string;
  savedAt: number;
}

export async function idbPutVoiceRef(rec: VoiceRefRecord): Promise<void> {
  await withStore("readwrite", (store) => store.put(rec), REF_STORE);
}

export async function idbGetVoiceRef(id: string): Promise<VoiceRefRecord | undefined> {
  return withStore<VoiceRefRecord | undefined>(
    "readonly",
    (store) => store.get(id) as IDBRequest<VoiceRefRecord | undefined>,
    REF_STORE
  );
}

export async function idbDeleteVoiceRef(id: string): Promise<void> {
  await withStore("readwrite", (store) => store.delete(id), REF_STORE);
}
