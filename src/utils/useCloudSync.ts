import { useCallback, useEffect, useRef, useState } from 'react';
import type { PersistedState } from './storage';
import {
  freshMeta,
  findDirtyDocs,
  hashString,
  mergeDocs,
  reconcile,
  type ServerDoc,
  type SyncMeta
} from './sync';

export type SyncStatus = 'signed-out' | 'syncing' | 'synced' | 'offline' | 'error';

interface StoredSession {
  token: string | null;
  meta: SyncMeta;
}

const SESSION_KEY = 'shopclock_sync_v1';
const PUSH_DELAY_MS = 1200;
const POLL_MS = 30_000;

function loadSession(): StoredSession {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return { token: null, meta: freshMeta() };
    const parsed = JSON.parse(raw) as Partial<StoredSession>;
    return {
      token: typeof parsed.token === 'string' ? parsed.token : null,
      meta: {
        versions: parsed.meta?.versions ?? {},
        hashes: parsed.meta?.hashes ?? {}
      }
    };
  } catch {
    return { token: null, meta: freshMeta() };
  }
}

function saveSession(session: StoredSession): void {
  try {
    localStorage.setItem(SESSION_KEY, JSON.stringify(session));
  } catch {
    // storage full or unavailable: sync still works for this visit
  }
}

class AuthError extends Error {}
class ServerError extends Error {}

export interface CloudSync {
  status: SyncStatus;
  signedIn: boolean;
  lastSyncAt: Date | null;
  signIn: (password: string) => Promise<void>;
  signOut: () => void;
  syncNow: () => void;
}

export function useCloudSync(
  state: PersistedState,
  setState: (updater: (prev: PersistedState) => PersistedState) => void,
  notify: (message: string) => void
): CloudSync {
  const initial = useRef(loadSession());
  const [token, setToken] = useState<string | null>(initial.current.token);
  const [status, setStatus] = useState<SyncStatus>(token ? 'syncing' : 'signed-out');
  const [lastSyncAt, setLastSyncAt] = useState<Date | null>(null);

  const metaRef = useRef<SyncMeta>(initial.current.meta);
  const tokenRef = useRef<string | null>(token);
  const stateRef = useRef(state);
  stateRef.current = state;
  const busyRef = useRef(false);
  const againRef = useRef(false);
  const notifyRef = useRef(notify);
  notifyRef.current = notify;

  const persist = () => saveSession({ token: tokenRef.current, meta: metaRef.current });

  const request = async (path: string, init: RequestInit = {}): Promise<Response> => {
    const res = await fetch(path, {
      ...init,
      cache: 'no-store',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${tokenRef.current ?? ''}`,
        ...(init.headers ?? {})
      }
    });
    if (res.status === 401) throw new AuthError('Not signed in');
    if (res.status >= 500) throw new ServerError(`Server error ${res.status}`);
    return res;
  };

  const applyServerDocs = (serverDocs: ServerDoc[]): PersistedState => {
    const local = stateRef.current;
    const result = reconcile(local, serverDocs, metaRef.current);
    metaRef.current = result.meta;
    let current = local;
    if (result.changedLocal) {
      const merged = mergeDocs(result.docs);
      current = merged;
      // Only replace state if the user hasn't edited it meanwhile; otherwise the next pass handles it.
      setState((prev) => (prev === local ? merged : prev));
      stateRef.current = merged;
    }
    if (result.conflictKeys.length > 0) {
      notifyRef.current('Newer data from your other device was loaded — please re-check your last change');
    }
    persist();
    return current;
  };

  const runSync = useCallback(async () => {
    if (!tokenRef.current) return;
    if (busyRef.current) {
      againRef.current = true;
      return;
    }
    busyRef.current = true;
    setStatus('syncing');
    try {
      for (let attempt = 0; attempt < 3; attempt++) {
        // 1. Pull (timestamp keeps old cached service workers from answering)
        const pullRes = await request(`/api/state?t=${Date.now()}`);
        const pulled = (await pullRes.json()) as { docs: ServerDoc[] };
        const current = applyServerDocs(pulled.docs);

        // 2. Push anything changed on this device
        const dirty = findDirtyDocs(current, metaRef.current);
        const keys = Object.keys(dirty);
        if (keys.length === 0) break;

        const pushRes = await request('/api/state', {
          method: 'PUT',
          body: JSON.stringify({
            docs: keys.map((key) => ({
              key,
              baseVersion: metaRef.current.versions[key] ?? 0,
              data: JSON.parse(dirty[key])
            }))
          })
        });
        if (pushRes.status === 409) continue; // someone else saved first: pull again
        if (!pushRes.ok) {
          const body = (await pushRes.json().catch(() => ({}))) as { error?: string };
          throw new ServerError(body.error || `Save failed (${pushRes.status})`);
        }
        const saved = (await pushRes.json()) as { versions: Record<string, number> };
        for (const key of keys) {
          metaRef.current.versions[key] = saved.versions[key];
          metaRef.current.hashes[key] = hashString(dirty[key]);
        }
        persist();
        break;
      }
      setStatus('synced');
      setLastSyncAt(new Date());
    } catch (err) {
      if (err instanceof AuthError) {
        tokenRef.current = null;
        setToken(null);
        metaRef.current = freshMeta();
        persist();
        setStatus('signed-out');
        notifyRef.current('Session expired — please sign in again');
      } else if (err instanceof ServerError) {
        setStatus('error');
      } else {
        setStatus('offline');
      }
    } finally {
      busyRef.current = false;
      if (againRef.current) {
        againRef.current = false;
        window.setTimeout(() => void runSync(), 50);
      }
    }
  }, []);

  // Push shortly after every local change
  useEffect(() => {
    if (!token) return;
    const id = window.setTimeout(() => void runSync(), PUSH_DELAY_MS);
    return () => window.clearTimeout(id);
  }, [state, token, runSync]);

  // Pull when the app comes back to the foreground, and every 30s while visible
  useEffect(() => {
    if (!token) return;
    const onVisible = () => {
      if (document.visibilityState === 'visible') void runSync();
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onVisible);
    window.addEventListener('online', onVisible);
    const id = window.setInterval(onVisible, POLL_MS);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onVisible);
      window.removeEventListener('online', onVisible);
      window.clearInterval(id);
    };
  }, [token, runSync]);

  const signIn = useCallback(
    async (password: string) => {
      const res = await fetch('/api/login', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ password })
      });
      const body = (await res.json().catch(() => ({}))) as { token?: string; error?: string };
      if (!res.ok || !body.token) {
        throw new Error(body.error || `Sign-in failed (${res.status})`);
      }
      tokenRef.current = body.token;
      metaRef.current = freshMeta();
      persist();
      setToken(body.token);
      void runSync();
    },
    [runSync]
  );

  const signOut = useCallback(() => {
    tokenRef.current = null;
    metaRef.current = freshMeta();
    persist();
    setToken(null);
    setStatus('signed-out');
    setLastSyncAt(null);
  }, []);

  return {
    status,
    signedIn: Boolean(token),
    lastSyncAt,
    signIn,
    signOut,
    syncNow: () => void runSync()
  };
}
