'use client';

import { useAuth } from '@/lib/auth/auth-context';
import { CloseIcon, DeviceIcon } from '../ui/icons';
import { SessionsList } from './sessions-list';

export function SessionsModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { logout } = useAuth();

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Phiên đăng nhập đang hoạt động"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 100,
        backgroundColor: 'rgba(14, 17, 28, 0.72)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '16px',
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="surface-card"
        style={{
          width: '100%',
          maxWidth: '560px',
          maxHeight: '82vh',
          overflowY: 'auto',
          display: 'flex',
          flexDirection: 'column',
          gap: '14px',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <h3
            style={{
              fontSize: '16px',
              fontWeight: 700,
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
            }}
          >
            <DeviceIcon size={18} />
            <span>Thiết bị & Phiên làm việc</span>
          </h3>
          <button type="button" onClick={onClose} className="btn-ghost" style={{ padding: '6px' }}>
            <CloseIcon size={16} />
          </button>
        </div>

        <SessionsList
          enabled={open}
          onAllLoggedOut={async () => {
            onClose();
            await logout();
          }}
        />
      </div>
    </div>
  );
}
