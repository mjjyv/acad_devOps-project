'use client';

import type { SessionInfo } from '@acad/contracts';
import { useCallback, useEffect, useState } from 'react';
import { getApiClient, logoutAllDevices } from '@/lib/api/client';
import { useUI } from '@/lib/store/ui-context';
import { DeviceIcon } from '../ui/icons';

interface SessionsListProps {
  enabled?: boolean;
  onAllLoggedOut?: () => void | Promise<void>;
  onCountChange?: (count: number) => void;
  showRevokeAllButton?: boolean;
}

export function SessionsList({
  enabled = true,
  onAllLoggedOut,
  onCountChange,
  showRevokeAllButton = true,
}: SessionsListProps) {
  const { showToast } = useUI();
  const [sessions, setSessions] = useState<SessionInfo[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [revokingAll, setRevokingAll] = useState(false);

  const loadSessions = useCallback(async () => {
    try {
      setLoading(true);
      setErrorMsg(null);
      const res = await getApiClient().getSessions();
      const list = Array.isArray(res.sessions) ? res.sessions : [];
      setSessions(list);
      onCountChange?.(list.length);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Không thể tải danh sách phiên đăng nhập');
    } finally {
      setLoading(false);
    }
  }, [onCountChange]);

  useEffect(() => {
    if (!enabled) {
      setLoading(false);
      return;
    }
    void loadSessions();
  }, [enabled, loadSessions]);

  const handleRevoke = async (sessionId: string) => {
    try {
      setRevokingId(sessionId);
      await getApiClient().revokeSession(sessionId);
      setSessions((prev) => {
        const next = prev.filter((item) => item.id !== sessionId);
        onCountChange?.(next.length);
        return next;
      });
      showToast('Đã thu hồi phiên thiết bị', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Thu hồi phiên thất bại', 'error');
    } finally {
      setRevokingId(null);
    }
  };

  const handleRevokeAll = async () => {
    try {
      setRevokingAll(true);
      await logoutAllDevices();
      setSessions([]);
      onCountChange?.(0);
      showToast('Đã đăng xuất toàn bộ thiết bị', 'success');
      await onAllLoggedOut?.();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Đăng xuất toàn bộ thất bại', 'error');
    } finally {
      setRevokingAll(false);
    }
  };

  if (loading) {
    return (
      <div className="surface-card" style={{ color: 'var(--text-muted)', fontSize: '13px' }}>
        Đang tải danh sách phiên hoạt động...
      </div>
    );
  }

  if (errorMsg) {
    return (
      <div
        className="surface-card"
        role="alert"
        style={{
          borderColor: 'var(--color-danger)',
          color: 'var(--color-danger)',
          fontSize: '13px',
        }}
      >
        {errorMsg}
      </div>
    );
  }

  if (sessions.length === 0) {
    return (
      <div className="surface-card" style={{ color: 'var(--text-secondary)', fontSize: '13.5px' }}>
        Không có phiên hoạt động nào được ghi nhận.
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
      {sessions.map((session) => (
        <article
          key={session.id}
          data-testid="session-item"
          className="surface-card"
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '12px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: '12px', minWidth: 0 }}>
            <div
              style={{
                width: '36px',
                height: '36px',
                borderRadius: 'var(--radius-md)',
                backgroundColor: 'var(--bg-badge)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: 'var(--color-brand-secondary)',
                flexShrink: 0,
              }}
            >
              <DeviceIcon size={18} />
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', minWidth: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <strong style={{ fontSize: '13.5px', color: 'var(--text-primary)' }}>
                  {session.userAgent || 'Trình duyệt / Thiết bị không xác định'}
                </strong>
                {session.isCurrentSession && (
                  <span
                    style={{
                      padding: '2px 8px',
                      borderRadius: 'var(--radius-full)',
                      backgroundColor: 'var(--bg-pill)',
                      color: 'var(--color-success)',
                      fontSize: '11px',
                      fontWeight: 700,
                    }}
                  >
                    Phiên hiện tại
                  </span>
                )}
              </div>
              <div style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>
                IP: {session.ipAddress || 'unknown'} • Dấu vân tay:{' '}
                <code>{session.deviceFingerprint || 'n/a'}</code>
              </div>
              <div style={{ fontSize: '11.5px', color: 'var(--text-muted)' }}>
                Tạo lúc: {new Date(session.createdAt).toLocaleString()} • Hết hạn:{' '}
                {new Date(session.expiresAt).toLocaleString()}
              </div>
            </div>
          </div>

          <button
            type="button"
            className="btn-ghost"
            disabled={revokingId === session.id}
            onClick={() => void handleRevoke(session.id)}
            style={{ fontSize: '12.5px', padding: '6px 12px' }}
          >
            {revokingId === session.id ? 'Đang thu hồi...' : 'Thu hồi'}
          </button>
        </article>
      ))}

      {showRevokeAllButton && (
        <div style={{ display: 'flex', justifyContent: 'flex-end', paddingTop: '6px' }}>
          <button
            type="button"
            disabled={revokingAll}
            onClick={() => void handleRevokeAll()}
            className="btn-ghost"
            style={{ color: 'var(--color-danger)', borderColor: 'var(--color-danger)' }}
          >
            {revokingAll ? 'Đang xử lý...' : 'Đăng xuất tất cả thiết bị'}
          </button>
        </div>
      )}
    </div>
  );
}
