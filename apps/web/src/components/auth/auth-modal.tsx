'use client';

import { HttpError } from '@acad/auth-client';
import { type FormEvent, useEffect, useState } from 'react';
import { useAuth } from '@/lib/auth/auth-context';
import { CloseIcon, SynapseLogo } from '../ui/icons';
import { PasswordInput } from './password-input';

function formatApiError(err: unknown): string {
  if (err instanceof HttpError) {
    const invalidParams = err.rfc7807?.invalidParams;
    if (Array.isArray(invalidParams) && invalidParams.length > 0) {
      const first = invalidParams[0] as { message?: string };
      if (first?.message) return first.message;
    }
    return err.message;
  }
  return err instanceof Error ? err.message : 'Có lỗi xảy ra, vui lòng thử lại';
}

export function AuthModal() {
  const { isAuthModalOpen, authModalMode, authModalTitle, closeAuthModal, login, register } =
    useAuth();
  const [mode, setMode] = useState<'login' | 'register'>(authModalMode);
  const [identifier, setIdentifier] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!isAuthModalOpen) return;
    setMode(authModalMode);
    setErrorMsg(null);
  }, [authModalMode, isAuthModalOpen]);

  if (!isAuthModalOpen) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setErrorMsg(null);
    try {
      if (mode === 'login') {
        await login({ identifier, password });
      } else {
        await register({ username, email, password });
      }
      setPassword('');
    } catch (err) {
      setErrorMsg(formatApiError(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={mode === 'login' ? 'Đăng nhập' : 'Đăng ký'}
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
        if (e.target === e.currentTarget) closeAuthModal();
      }}
    >
      <div
        className="surface-card"
        style={{
          width: '100%',
          maxWidth: '430px',
          borderRadius: 'var(--radius-xl)',
          padding: '28px 24px',
          boxShadow: 'var(--shadow-floating)',
          display: 'flex',
          flexDirection: 'column',
          gap: '18px',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'flex-start',
            justifyContent: 'space-between',
            gap: '12px',
          }}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <SynapseLogo size={26} />
              <h2 style={{ fontSize: '20px', fontWeight: 800, color: 'var(--text-primary)' }}>
                {authModalTitle || (mode === 'login' ? 'Đăng nhập' : 'Đăng ký SYNAPSE')}
              </h2>
            </div>
            <p style={{ fontSize: '12.5px', color: 'var(--text-secondary)', lineHeight: 1.45 }}>
              {mode === 'login'
                ? 'Xác thực Scrypt & Phiên bảo mật 2 tầng trên SYNAPSE'
                : 'Tham gia thảo luận kiến trúc & DevOps thực thụ'}
            </p>
          </div>
          <button
            type="button"
            onClick={closeAuthModal}
            aria-label="Đóng hộp thoại"
            className="btn-ghost"
            style={{ padding: '6px' }}
          >
            <CloseIcon size={16} />
          </button>
        </div>

        <div className="editorial-tabs">
          <div className="editorial-tab-list" style={{ width: '100%' }}>
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setErrorMsg(null);
              }}
              className={`editorial-tab-btn${mode === 'login' ? ' editorial-tab-btn--active' : ''}`}
              style={{ flex: 1, justifyContent: 'center' }}
            >
              Đăng nhập
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setErrorMsg(null);
              }}
              className={`editorial-tab-btn${mode === 'register' ? ' editorial-tab-btn--active' : ''}`}
              style={{ flex: 1, justifyContent: 'center' }}
            >
              Đăng ký
            </button>
          </div>
        </div>

        {errorMsg && (
          <div
            role="alert"
            style={{
              padding: '10px 12px',
              borderRadius: 'var(--radius-md)',
              border: '1px solid var(--color-danger)',
              backgroundColor: 'rgba(248, 113, 113, 0.12)',
              color: 'var(--color-danger)',
              fontSize: '13px',
            }}
          >
            {errorMsg}
          </div>
        )}

        <form
          onSubmit={handleSubmit}
          style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}
        >
          {mode === 'login' ? (
            <label
              style={{ display: 'flex', flexDirection: 'column', gap: '5px', fontSize: '13px' }}
            >
              <span style={{ fontWeight: 600, color: 'var(--text-secondary)' }}>
                Username hoặc Email <span style={{ color: 'var(--color-danger)' }}>*</span>
              </span>
              <input
                className="reddit-pill-input"
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder="admin_pro"
                required
              />
            </label>
          ) : (
            <>
              <label
                style={{ display: 'flex', flexDirection: 'column', gap: '5px', fontSize: '13px' }}
              >
                <span style={{ fontWeight: 600, color: 'var(--text-secondary)' }}>
                  Username <span style={{ color: 'var(--color-danger)' }}>*</span>
                </span>
                <input
                  className="reddit-pill-input"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="devops_engineer"
                  required
                />
              </label>
              <label
                style={{ display: 'flex', flexDirection: 'column', gap: '5px', fontSize: '13px' }}
              >
                <span style={{ fontWeight: 600, color: 'var(--text-secondary)' }}>
                  Email <span style={{ color: 'var(--color-danger)' }}>*</span>
                </span>
                <input
                  type="email"
                  className="reddit-pill-input"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@acad.vn"
                  required
                />
              </label>
            </>
          )}

          <label
            htmlFor="modal-password-input"
            style={{ display: 'flex', flexDirection: 'column', gap: '5px', fontSize: '13px' }}
          >
            <span style={{ fontWeight: 600, color: 'var(--text-secondary)' }}>
              Mật khẩu <span style={{ color: 'var(--color-danger)' }}>*</span>
            </span>
            <PasswordInput
              id="modal-password-input"
              value={password}
              onChange={setPassword}
              placeholder="Tối thiểu 8 ký tự (Hoa, thường, số)"
            />
          </label>

          <button
            type="submit"
            disabled={submitting}
            className="btn-primary"
            style={{ marginTop: '6px', padding: '12px 18px', fontSize: '14px' }}
          >
            {submitting
              ? 'Đang xử lý...'
              : mode === 'login'
                ? 'Đăng nhập ngay'
                : 'Hoàn tất đăng ký'}
          </button>
        </form>
      </div>
    </div>
  );
}
