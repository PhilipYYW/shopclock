import { useState } from 'react';
import { Cloud, CloudOff, Lock, LogOut, RefreshCw, X } from 'lucide-react';
import type { CloudSync } from '../utils/useCloudSync';

interface SyncSheetProps {
  sync: CloudSync;
  onClose: () => void;
  onNotify: (msg: string) => void;
}

const STATUS_TEXT: Record<CloudSync['status'], string> = {
  'signed-out': 'Not signed in — data is only on this device',
  syncing: 'Syncing…',
  synced: 'Synced with the cloud',
  offline: 'Offline — changes will sync when back online',
  error: 'Server problem — changes are kept on this device'
};

export function SyncSheet({ sync, onClose, onNotify }: SyncSheetProps) {
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSignIn = async () => {
    if (!password) return;
    setBusy(true);
    setError(null);
    try {
      await sync.signIn(password);
      setPassword('');
      onNotify('Signed in — syncing');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign-in failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet-panel" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-handle" />
        <div className="sheet-header">
          <div>
            <strong style={{ fontSize: '16px' }}>Cloud Sync</strong>
            <div style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>
              Same data on your computer and phone
            </div>
          </div>
          <button type="button" className="icon-btn" aria-label="Close" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        <div className="sheet-body">
          <div className={`sync-status-box ${sync.status}`}>
            {sync.status === 'synced' || sync.status === 'syncing' ? (
              <Cloud size={18} />
            ) : (
              <CloudOff size={18} />
            )}
            <div>
              <strong>{STATUS_TEXT[sync.status]}</strong>
              {sync.lastSyncAt && (
                <div style={{ fontSize: '12px', opacity: 0.8 }}>
                  Last sync {sync.lastSyncAt.toLocaleTimeString()}
                </div>
              )}
            </div>
          </div>

          {!sync.signedIn ? (
            <>
              <div style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>
                Sign in with the manager password to keep crew, attendance, leave and company
                events in sync. If the cloud already has data, it replaces this device's data;
                if the cloud is empty, this device's data is uploaded.
              </div>
              <div>
                <span className="field-label">Manager Password</span>
                <input
                  type="password"
                  className="input-field"
                  value={password}
                  autoComplete="current-password"
                  onChange={(e) => setPassword(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') void handleSignIn();
                  }}
                  placeholder="Password"
                />
              </div>
              {error && <div className="sched-hint danger">{error}</div>}
            </>
          ) : (
            <div style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>
              Changes upload automatically about a second after you make them, and this device
              checks for updates from your other device every 30 seconds and whenever the app is
              reopened.
            </div>
          )}
        </div>

        <div className="sheet-footer">
          {!sync.signedIn ? (
            <button
              type="button"
              className="btn-primary"
              style={{ flex: 1 }}
              disabled={busy || !password}
              onClick={() => void handleSignIn()}
            >
              <Lock size={16} /> {busy ? 'Signing in…' : 'Sign In'}
            </button>
          ) : (
            <>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => {
                  sync.signOut();
                  onNotify('Signed out on this device');
                  onClose();
                }}
              >
                <LogOut size={16} /> Sign out
              </button>
              <button
                type="button"
                className="btn-primary"
                style={{ flex: 1 }}
                onClick={() => sync.syncNow()}
              >
                <RefreshCw size={16} /> Sync now
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
