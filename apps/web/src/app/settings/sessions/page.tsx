'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { SessionsList } from '@/components/auth/sessions-list';
import { AppShell } from '@/components/layout/app-shell';
import { ShieldIcon } from '@/components/ui/icons';
import { logoutAllDevices } from '@/lib/api/client';
import { useAuth } from '@/lib/auth/auth-context';
import { useUI } from '@/lib/store/ui-context';

export default function SessionsSettingsPage() {
  const router = useRouter();
  const { isAuthenticated, isLoading: authLoading, openAuthModal, refreshProfile } = useAuth();
  const { showToast } = useUI();
  const [sessionCount, setSessionCount] = useState(0);
  const [revokingAll, setRevokingAll] = useState(false);

  const handleLogoutAll = async () => {
    try {
      setRevokingAll(true);
      await logoutAllDevices();
      await refreshProfile();
      showToast('Đã đăng xuất toàn bộ thiết bị', 'success');
      router.push('/login');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Đăng xuất toàn bộ thất bại', 'error');
    } finally {
      setRevokingAll(false);
    }
  };

  return (
    <AppShell layoutMode="focused">
      <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
        <section
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '12px',
            paddingBottom: '16px',
            borderBottom: '1px solid var(--border-divider)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <ShieldIcon size={22} style={{ color: 'var(--color-brand-secondary)' }} />
            <div>
              <h1 style={{ fontSize: '20px', fontWeight: 800, color: 'var(--text-primary)' }}>
                Phiên đăng nhập & Thiết bị
              </h1>
              <p style={{ fontSize: '13px', color: 'var(--text-muted)' }}>
                Quản lý Refresh Token đang hoạt động trên từng thiết bị của bạn.
              </p>
            </div>
          </div>

          {isAuthenticated && sessionCount > 0 && (
            <button
              type="button"
              onClick={() => void handleLogoutAll()}
              disabled={revokingAll}
              className="btn-ghost"
              style={{ borderColor: 'var(--color-danger)', color: 'var(--color-danger)' }}
            >
              {revokingAll ? 'Đang xử lý...' : 'Đăng xuất tất cả thiết bị'}
            </button>
          )}
        </section>

        {!authLoading && !isAuthenticated && (
          <section
            className="surface-card"
            style={{
              padding: '28px 20px',
              textAlign: 'center',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: '12px',
            }}
          >
            <p style={{ fontSize: '14px', color: 'var(--text-secondary)' }}>
              Bạn cần đăng nhập để xem và thu hồi các phiên thiết bị của mình.
            </p>
            <div style={{ display: 'flex', gap: '10px' }}>
              <button type="button" className="btn-primary" onClick={() => openAuthModal('login')}>
                Đăng nhập ngay
              </button>
              <Link href="/login" className="btn-ghost" style={{ textDecoration: 'none' }}>
                Mở trang đăng nhập
              </Link>
            </div>
          </section>
        )}

        {isAuthenticated && (
          <SessionsList
            enabled={isAuthenticated}
            onCountChange={setSessionCount}
            showRevokeAllButton={false}
          />
        )}
      </div>
    </AppShell>
  );
}
