'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { type FormEvent, useEffect, useRef, useState } from 'react';
import { useAuth } from '@/lib/auth/auth-context';
import { useChat } from '@/lib/chat/chat-context';
import { useUI } from '@/lib/store/ui-context';
import { SessionsModal } from '../auth/sessions-modal';
import { UserMenuDropdown } from '../auth/user-menu-dropdown';
import {
  ChatBubbleIcon,
  CloseIcon,
  MenuIcon,
  MoonIcon,
  PlusIcon,
  SearchIcon,
  SunIcon,
  SynapseLogo,
} from '../ui/icons';

export function Header() {
  const router = useRouter();
  const pathname = usePathname();
  const searchInputRef = useRef<HTMLInputElement>(null);
  const {
    toggleSidebar,
    theme,
    toggleTheme,
    searchQuery,
    setSearchQuery,
    chatWidgetState,
    setChatWidgetState,
  } = useUI();
  const { isAuthenticated, openAuthModal } = useAuth();
  const { unreadTotal } = useChat();
  const [sessionsModalOpen, setSessionsModalOpen] = useState(false);

  const spaceRouteMatch = pathname.match(/^\/s\/([^/]+)/);
  const currentSpaceSlug = spaceRouteMatch?.[1] ? decodeURIComponent(spaceRouteMatch[1]) : '';
  const prevSpaceSlugRef = useRef(currentSpaceSlug);
  const [scopeClearedSlug, setScopeClearedSlug] = useState<string | null>(null);
  const isSpaceScoped = Boolean(currentSpaceSlug && scopeClearedSlug !== currentSpaceSlug);

  useEffect(() => {
    if (prevSpaceSlugRef.current !== currentSpaceSlug) {
      prevSpaceSlugRef.current = currentSpaceSlug;
      setScopeClearedSlug(null);
    }
  }, [currentSpaceSlug]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isInput =
        target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA' || target?.isContentEditable;
      if (e.key === '/' && !isInput) {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const handleSearch = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = searchQuery.trim();
    if (isSpaceScoped && currentSpaceSlug) {
      router.push(
        trimmed
          ? `/s/${encodeURIComponent(currentSpaceSlug)}?q=${encodeURIComponent(trimmed)}`
          : `/s/${encodeURIComponent(currentSpaceSlug)}`,
      );
      return;
    }
    router.push(trimmed ? `/?tab=for_you&q=${encodeURIComponent(trimmed)}` : '/?tab=for_you');
  };

  const handleChatClick = (e: React.MouseEvent) => {
    if (!isAuthenticated) {
      e.preventDefault();
      openAuthModal('login');
      return;
    }
    // Desktop: toggle docked widget if not already on /chat
    if (
      typeof window !== 'undefined' &&
      window.innerWidth >= 768 &&
      !pathname.startsWith('/chat')
    ) {
      e.preventDefault();
      setChatWidgetState(chatWidgetState === 'docked' ? 'closed' : 'docked');
    }
  };

  const submitHref = currentSpaceSlug
    ? `/submit?space=${encodeURIComponent(currentSpaceSlug)}`
    : '/submit';

  return (
    <>
      <header className="header-sticky">
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <button
            type="button"
            onClick={toggleSidebar}
            aria-label="Mở/đóng thanh điều hướng"
            className="btn-ghost"
            style={{ padding: '6px 8px', border: 'none' }}
          >
            <MenuIcon size={20} />
          </button>

          <Link
            href="/"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              textDecoration: 'none',
            }}
          >
            <SynapseLogo size={28} />
            <span
              className="header-brand-text"
              style={{
                fontSize: '16px',
                fontWeight: 900,
                letterSpacing: '0.06em',
                color: 'var(--text-primary)',
              }}
            >
              SYNAPSE
            </span>
          </Link>
        </div>

        <form onSubmit={handleSearch} className="header-search-form">
          <SearchIcon size={15} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
          {isSpaceScoped && currentSpaceSlug && (
            <span
              data-testid="search-scope-chip"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '4px',
                padding: '2px 8px',
                borderRadius: 'var(--radius-full)',
                backgroundColor: 'var(--bg-pill-hover)',
                color: 'var(--text-primary)',
                fontSize: '12px',
                fontWeight: 600,
                flexShrink: 0,
              }}
            >
              <span>s/{currentSpaceSlug}</span>
              <button
                type="button"
                aria-label="Xóa phạm vi Space"
                onClick={() => setScopeClearedSlug(currentSpaceSlug)}
                style={{
                  background: 'none',
                  border: 'none',
                  color: 'var(--text-secondary)',
                  cursor: 'pointer',
                  display: 'inline-flex',
                  padding: 0,
                }}
              >
                <CloseIcon size={12} />
              </button>
            </span>
          )}
          <input
            ref={searchInputRef}
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={
              isSpaceScoped && currentSpaceSlug
                ? `Tìm trong s/${currentSpaceSlug}...`
                : 'Tìm bài viết hoặc nhấn / ...'
            }
            style={{
              width: '100%',
              background: 'transparent',
              border: 'none',
              outline: 'none',
              color: 'var(--text-primary)',
              fontSize: '13.5px',
              padding: '4px 2px',
            }}
          />
        </form>

        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <button
            type="button"
            onClick={toggleTheme}
            aria-label="Đổi chế độ giao diện sáng/tối"
            className="btn-action"
            style={{ padding: '7px' }}
          >
            {theme === 'dark' ? <SunIcon size={17} /> : <MoonIcon size={17} />}
          </button>

          <Link
            href={submitHref}
            aria-label="Đăng bài"
            className="btn-ghost header-submit-btn"
            style={{
              padding: '6px 12px',
              borderColor: 'var(--border-divider)',
              color: 'var(--text-primary)',
            }}
          >
            <PlusIcon size={15} />
            <span className="header-submit-label">Đăng bài</span>
          </Link>

          <Link
            href="/chat"
            onClick={handleChatClick}
            aria-label="Tin nhắn Realtime"
            className="btn-action"
            data-testid="header-chat-btn"
            style={{ padding: '7px', position: 'relative' }}
          >
            <ChatBubbleIcon size={17} />
            {unreadTotal > 0 && (
              <span
                style={{
                  position: 'absolute',
                  top: '2px',
                  right: '2px',
                  backgroundColor: 'var(--color-brand)',
                  color: 'var(--text-inverse)',
                  borderRadius: 'var(--radius-full)',
                  padding: '1px 5px',
                  fontSize: '10px',
                  fontWeight: 800,
                  lineHeight: 1,
                }}
              >
                {unreadTotal > 99 ? '99+' : unreadTotal}
              </span>
            )}
          </Link>

          {isAuthenticated ? (
            <UserMenuDropdown onOpenSessionsModal={() => setSessionsModalOpen(true)} />
          ) : (
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <button
                type="button"
                onClick={() => openAuthModal('login')}
                className="btn-ghost"
                style={{ padding: '6px 12px' }}
              >
                Đăng nhập
              </button>
              <button
                type="button"
                onClick={() => openAuthModal('register')}
                className="btn-primary"
                style={{ padding: '6px 14px' }}
              >
                Đăng ký
              </button>
            </div>
          )}
        </div>
      </header>

      <SessionsModal open={sessionsModalOpen} onClose={() => setSessionsModalOpen(false)} />
    </>
  );
}
