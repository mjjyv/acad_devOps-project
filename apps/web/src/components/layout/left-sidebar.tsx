'use client';

import type { Space } from '@acad/contracts';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { CommunityApi, type SpaceTopicStat } from '@/lib/api/community';
import { useAuth } from '@/lib/auth/auth-context';
import { useUI } from '@/lib/store/ui-context';
import { CreateSpaceModal } from '../spaces/create-space-modal';
import {
  ChevronDownIcon,
  ExploreIcon,
  HomeIcon,
  PlusIcon,
  PopularIcon,
  ShieldIcon,
} from '../ui/icons';

const RECENT_SPACES_STORAGE_KEY = 'synapse_recent_spaces';

export function LeftSidebar({ collapsed = false }: { collapsed?: boolean }) {
  const pathname = usePathname();
  const router = useRouter();
  const { sidebarOpen, setSidebarOpen, activeFeedTab, setActiveFeedTab, setFeedSort } = useUI();
  const { isAuthenticated, isLoading: authLoading, requireAuth, user } = useAuth();
  const [joinedSpaces, setJoinedSpaces] = useState<Space[]>([]);
  const [spaces, setSpaces] = useState<Space[]>([]);
  const [topics, setTopics] = useState<SpaceTopicStat[]>([]);
  const [recentSlugs, setRecentSlugs] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [createSpaceOpen, setCreateSpaceOpen] = useState(false);

  // Collapsible Reddit-style sidebar sections
  const [openRecent, setOpenRecent] = useState(true);
  const [openTopics, setOpenTopics] = useState(true);
  const [openCommunities, setOpenCommunities] = useState(true);

  const closeDrawerOnMobile = () => {
    if (typeof window !== 'undefined' && window.innerWidth <= 768) {
      setSidebarOpen(false);
    }
  };

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const raw = window.localStorage.getItem(RECENT_SPACES_STORAGE_KEY);
      const parsed = raw ? (JSON.parse(raw) as unknown) : [];
      let list = Array.isArray(parsed)
        ? parsed.filter((x): x is string => typeof x === 'string')
        : [];
      const match = pathname.match(/^\/s\/([^/]+)/);
      if (match?.[1]) {
        const currentSlug = decodeURIComponent(match[1]);
        list = [currentSlug, ...list.filter((s) => s !== currentSlug)].slice(0, 5);
        window.localStorage.setItem(RECENT_SPACES_STORAGE_KEY, JSON.stringify(list));
      }
      setRecentSlugs(list);
    } catch {
      // ignore localStorage issues
    }
  }, [pathname]);

  useEffect(() => {
    if (authLoading) return;
    let active = true;
    async function loadNavData() {
      try {
        setLoading(true);
        const [liveSpaces, liveTopics, liveJoined] = await Promise.all([
          CommunityApi.getSpaces(30, 0),
          CommunityApi.getTopics(),
          isAuthenticated ? CommunityApi.getSpaces(100, 0, { joined: true }) : Promise.resolve([]),
        ]);
        if (active) {
          setJoinedSpaces(liveJoined);
          setSpaces(liveSpaces);
          setTopics(liveTopics);
        }
      } catch {
        if (active) {
          setJoinedSpaces([]);
          setSpaces([]);
          setTopics([]);
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    void loadNavData();
    return () => {
      active = false;
    };
  }, [authLoading, isAuthenticated]);

  const joinedIdSet = new Set(joinedSpaces.map((s) => s.id));
  const publicSpaces = spaces.filter((s) => !s.isJoined && !joinedIdSet.has(s.id));

  const navLinkClass = (active: boolean) =>
    active ? 'sidebar-nav-link sidebar-nav-link--active' : 'sidebar-nav-link';

  const sidebarClasses = [
    'app-sidebar',
    !sidebarOpen ? 'app-sidebar--hidden' : '',
    collapsed ? 'app-sidebar--collapsed' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <>
      <aside className={sidebarClasses}>
        <nav
          aria-label="Điều hướng chính"
          style={{ display: 'flex', flexDirection: 'column', gap: '3px', width: '100%' }}
        >
          <Link
            href="/?tab=following"
            aria-label="Home"
            title="Home"
            onClick={() => {
              setActiveFeedTab('following');
              closeDrawerOnMobile();
            }}
            className={navLinkClass(pathname === '/' && activeFeedTab === 'following')}
          >
            <HomeIcon size={18} />
            <span className="sidebar-label">Home</span>
          </Link>
          <Link
            href="/?tab=for_you&sort=hot"
            aria-label="Popular"
            title="Popular"
            onClick={() => {
              setActiveFeedTab('for_you');
              setFeedSort('hot');
              closeDrawerOnMobile();
            }}
            className={navLinkClass(pathname === '/' && activeFeedTab === 'for_you')}
          >
            <PopularIcon size={18} />
            <span className="sidebar-label">Popular</span>
          </Link>
          <Link
            href="/explore"
            aria-label="Explore Spaces"
            title="Explore Spaces"
            onClick={closeDrawerOnMobile}
            className={navLinkClass(pathname.startsWith('/explore'))}
          >
            <ExploreIcon size={18} />
            <span className="sidebar-label">Explore Spaces</span>
          </Link>
          {(user?.role === 'ADMIN' || user?.role === 'GLOBAL_MOD') && (
            <Link
              href="/admin"
              aria-label="Admin Console"
              title="Admin Console"
              onClick={closeDrawerOnMobile}
              className={navLinkClass(pathname.startsWith('/admin'))}
            >
              <ShieldIcon size={18} />
              <span className="sidebar-label">Admin Console</span>
            </Link>
          )}
        </nav>

        <div className="sidebar-extra-sections">
          {recentSlugs.length > 0 && (
            <div style={{ borderTop: '1px solid var(--border-divider)', paddingTop: '12px' }}>
              <button
                type="button"
                onClick={() => setOpenRecent((v) => !v)}
                style={{
                  width: '100%',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '0 8px 8px',
                  background: 'none',
                  border: 'none',
                  cursor: 'pointer',
                  fontSize: '11px',
                  fontWeight: 700,
                  textTransform: 'uppercase',
                  letterSpacing: '0.06em',
                  color: 'var(--text-muted)',
                }}
              >
                <span>Gần đây</span>
                <ChevronDownIcon
                  size={14}
                  style={{
                    transform: openRecent ? 'rotate(0deg)' : 'rotate(-90deg)',
                    transition: 'transform 0.15s ease',
                  }}
                />
              </button>
              {openRecent && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                  {recentSlugs.map((rs) => (
                    <Link
                      key={rs}
                      href={`/s/${encodeURIComponent(rs)}`}
                      className={navLinkClass(pathname === `/s/${rs}`)}
                    >
                      <span
                        style={{
                          width: '20px',
                          height: '20px',
                          borderRadius: '50%',
                          backgroundColor: 'var(--bg-badge)',
                          color: 'var(--color-brand)',
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontSize: '10px',
                          fontWeight: 700,
                          flexShrink: 0,
                        }}
                      >
                        s/
                      </span>
                      <span
                        style={{
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        s/{rs}
                      </span>
                    </Link>
                  ))}
                </div>
              )}
            </div>
          )}

          <div style={{ borderTop: '1px solid var(--border-divider)', paddingTop: '12px' }}>
            <button
              type="button"
              onClick={() => setOpenTopics((v) => !v)}
              style={{
                width: '100%',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '0 8px 8px',
                background: 'none',
                border: 'none',
                cursor: 'pointer',
                fontSize: '11px',
                fontWeight: 700,
                textTransform: 'uppercase',
                letterSpacing: '0.06em',
                color: 'var(--text-muted)',
              }}
            >
              <span>Chủ đề</span>
              <ChevronDownIcon
                size={14}
                style={{
                  transform: openTopics ? 'rotate(0deg)' : 'rotate(-90deg)',
                  transition: 'transform 0.15s ease',
                }}
              />
            </button>
            {openTopics && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                {topics.length === 0 && !loading ? (
                  <span
                    style={{ padding: '4px 10px', fontSize: '12px', color: 'var(--text-muted)' }}
                  >
                    Chưa có chủ đề
                  </span>
                ) : (
                  topics.map((t) => (
                    <Link
                      key={t.topic}
                      href={`/explore?topic=${encodeURIComponent(t.topic)}`}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        padding: '7px 10px',
                        borderRadius: 'var(--radius-md)',
                        textDecoration: 'none',
                        color: 'var(--text-secondary)',
                        fontSize: '13px',
                      }}
                    >
                      <span>{t.topic}</span>
                      <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                        {t.spacesCount}
                      </span>
                    </Link>
                  ))
                )}
              </div>
            )}
          </div>

          <div style={{ borderTop: '1px solid var(--border-divider)', paddingTop: '12px' }}>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '0 8px 8px',
                fontSize: '11px',
                fontWeight: 700,
                textTransform: 'uppercase',
                letterSpacing: '0.06em',
                color: 'var(--text-muted)',
              }}
            >
              <button
                type="button"
                onClick={() => setOpenCommunities((v) => !v)}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  background: 'none',
                  border: 'none',
                  padding: 0,
                  cursor: 'pointer',
                  color: 'inherit',
                  font: 'inherit',
                  letterSpacing: 'inherit',
                  textTransform: 'inherit',
                }}
              >
                <span>Không gian ({spaces.length})</span>
                <ChevronDownIcon
                  size={13}
                  style={{
                    transform: openCommunities ? 'rotate(0deg)' : 'rotate(-90deg)',
                    transition: 'transform 0.15s ease',
                  }}
                />
              </button>
              <button
                type="button"
                onClick={() =>
                  requireAuth(() => setCreateSpaceOpen(true), 'Đăng nhập để tạo Space')
                }
                aria-label="Tạo Space mới"
                style={{
                  background: 'transparent',
                  border: 'none',
                  color: 'var(--color-brand)',
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                }}
              >
                <PlusIcon size={15} />
              </button>
            </div>

            {openCommunities && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                {loading ? (
                  <span
                    style={{ padding: '4px 10px', fontSize: '12px', color: 'var(--text-muted)' }}
                  >
                    Đang tải Spaces...
                  </span>
                ) : (
                  [...joinedSpaces, ...publicSpaces].slice(0, 12).map((s) => (
                    <Link
                      key={s.id}
                      href={`/s/${s.slug}`}
                      className={navLinkClass(pathname === `/s/${s.slug}`)}
                    >
                      <span
                        style={{
                          width: '20px',
                          height: '20px',
                          borderRadius: '50%',
                          backgroundColor: 'var(--bg-badge)',
                          color: 'var(--color-brand)',
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontSize: '11px',
                          fontWeight: 700,
                          flexShrink: 0,
                        }}
                      >
                        s/
                      </span>
                      <span
                        style={{
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                          flex: 1,
                        }}
                      >
                        {s.slug}
                      </span>
                      {s.isJoined && (
                        <span
                          style={{
                            fontSize: '10px',
                            padding: '1px 6px',
                            borderRadius: 'var(--radius-full)',
                            backgroundColor: 'var(--bg-pill)',
                            color: 'var(--color-brand)',
                          }}
                        >
                          Joined
                        </span>
                      )}
                    </Link>
                  ))
                )}
              </div>
            )}
          </div>
        </div>
      </aside>

      <CreateSpaceModal
        open={createSpaceOpen}
        onClose={() => setCreateSpaceOpen(false)}
        onCreated={(created) => {
          setSpaces((prev) => [created, ...prev]);
          router.push(`/s/${created.slug}`);
        }}
      />
    </>
  );
}
