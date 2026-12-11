import type { AttendanceRecord, DayConfig, Employee } from '../types/attendance';
import type { PersistedState } from './storage';

/**
 * Cloud sync helpers (pure functions, no network).
 *
 * The app state is split into documents so each one stays small:
 *   "core"             -> { employees, dayOverrides }
 *   "records:YYYY-MM"  -> { [recordId]: AttendanceRecord } for one month
 */

export interface ServerDoc {
  key: string;
  version: number;
  data: unknown;
}

export interface SyncMeta {
  /** server version of each doc as last seen by this device */
  versions: Record<string, number>;
  /** hash of each doc's content as last synced by this device */
  hashes: Record<string, string>;
}

export function freshMeta(): SyncMeta {
  return { versions: {}, hashes: {} };
}

const EMPTY_DOC = '{}';

export function hashString(text: string): string {
  // FNV-1a 32-bit + length: fast change detection, not security
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return `${(h >>> 0).toString(16)}-${text.length}`;
}

function sortedObject<T>(obj: Record<string, T>): Record<string, T> {
  const out: Record<string, T> = {};
  for (const key of Object.keys(obj).sort()) out[key] = obj[key];
  return out;
}

/** Serializes one doc deterministically, so the same content always gives the same string. */
export function serializeDoc(key: string, data: unknown): string {
  if (!data || typeof data !== 'object') return EMPTY_DOC;
  if (key === 'core') {
    const core = data as { employees?: Employee[]; dayOverrides?: Record<string, DayConfig> };
    return JSON.stringify({
      employees: Array.isArray(core.employees) ? core.employees : [],
      dayOverrides: sortedObject(core.dayOverrides ?? {})
    });
  }
  return JSON.stringify(sortedObject(data as Record<string, AttendanceRecord>));
}

/** Splits the app state into serialized docs. */
export function splitState(state: PersistedState): Record<string, string> {
  const months: Record<string, Record<string, AttendanceRecord>> = {};
  for (const [id, rec] of Object.entries(state.records)) {
    const month = typeof rec.date === 'string' ? rec.date.slice(0, 7) : '';
    if (!/^\d{4}-\d{2}$/.test(month)) continue;
    const key = `records:${month}`;
    (months[key] ??= {})[id] = rec;
  }
  const docs: Record<string, string> = {
    core: serializeDoc('core', { employees: state.employees, dayOverrides: state.dayOverrides })
  };
  for (const [key, recs] of Object.entries(months)) docs[key] = serializeDoc(key, recs);
  return docs;
}

/** Rebuilds app state from serialized docs. */
export function mergeDocs(docs: Record<string, string>): PersistedState {
  const core = JSON.parse(docs.core ?? '{}') as {
    employees?: Employee[];
    dayOverrides?: Record<string, DayConfig>;
  };
  const records: Record<string, AttendanceRecord> = {};
  for (const [key, text] of Object.entries(docs)) {
    if (!key.startsWith('records:')) continue;
    Object.assign(records, JSON.parse(text) as Record<string, AttendanceRecord>);
  }
  return {
    employees: Array.isArray(core.employees) ? core.employees : [],
    dayOverrides: core.dayOverrides ?? {},
    records
  };
}

export function isNeverSynced(meta: SyncMeta): boolean {
  return Object.keys(meta.versions).length === 0 && Object.keys(meta.hashes).length === 0;
}

export interface ReconcileResult {
  docs: Record<string, string>;
  meta: SyncMeta;
  /** keys that still hold local changes and must be uploaded */
  pushKeys: string[];
  /** keys where both this device and another device changed the same doc (server copy kept) */
  conflictKeys: string[];
  /** true when the resulting docs differ from the local ones */
  changedLocal: boolean;
}

/**
 * Combines local state with the server's docs.
 * - Docs changed only on this device are kept and queued for upload.
 * - Docs changed only on the server are taken from the server.
 * - Docs changed on both: the server copy wins and the key is reported as a conflict.
 * - A device that has never synced adopts the server data (or uploads everything if the server is empty).
 */
export function reconcile(
  local: PersistedState,
  serverDocs: ServerDoc[],
  meta: SyncMeta
): ReconcileResult {
  const localDocs = splitState(local);
  const server = new Map(serverDocs.map((d) => [d.key, d]));
  const neverSynced = isNeverSynced(meta);
  const serverEmpty = serverDocs.length === 0;

  const keys = new Set<string>([
    ...Object.keys(localDocs),
    ...server.keys(),
    ...Object.keys(meta.hashes)
  ]);

  const docs: Record<string, string> = {};
  const nextMeta: SyncMeta = { versions: {}, hashes: {} };
  const pushKeys: string[] = [];
  const conflictKeys: string[] = [];

  for (const key of keys) {
    const localStr = localDocs[key] ?? EMPTY_DOC;
    const serverDoc = server.get(key);
    const serverStr = serverDoc ? serializeDoc(key, serverDoc.data) : null;
    const serverVersion = serverDoc?.version ?? 0;

    let dirty: boolean;
    if (neverSynced) {
      dirty = serverEmpty && localDocs[key] !== undefined;
    } else {
      dirty = hashString(localStr) !== (meta.hashes[key] ?? hashString(EMPTY_DOC));
    }
    const remoteChanged = serverVersion !== (meta.versions[key] ?? 0);

    if (serverDoc) nextMeta.versions[key] = serverVersion;

    if (dirty && !remoteChanged) {
      docs[key] = localStr;
      pushKeys.push(key);
      if (meta.hashes[key] !== undefined) nextMeta.hashes[key] = meta.hashes[key];
    } else if (serverStr !== null) {
      if (dirty && remoteChanged) conflictKeys.push(key);
      docs[key] = serverStr;
      nextMeta.hashes[key] = hashString(serverStr);
    }
    // else: not dirty and not on the server -> nothing to keep
  }

  if (!docs.core) docs.core = localDocs.core;

  const changedLocal =
    Object.keys(docs).some((k) => docs[k] !== (localDocs[k] ?? EMPTY_DOC)) ||
    Object.keys(localDocs).some((k) => docs[k] === undefined);

  return { docs, meta: nextMeta, pushKeys, conflictKeys, changedLocal };
}

/** Docs whose content differs from what this device last synced. */
export function findDirtyDocs(state: PersistedState, meta: SyncMeta): Record<string, string> {
  const localDocs = splitState(state);
  const out: Record<string, string> = {};
  const keys = new Set([...Object.keys(localDocs), ...Object.keys(meta.hashes)]);
  for (const key of keys) {
    const text = localDocs[key] ?? EMPTY_DOC;
    if (hashString(text) !== (meta.hashes[key] ?? hashString(EMPTY_DOC))) out[key] = text;
  }
  return out;
}
