'use client';

import type { Space, ThreadSummary } from '@acad/contracts';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { CommunityApi } from '@/lib/api/community';
import { ChevronDownIcon } from '../ui/icons';

export function RightRail() {
  const pathname = usePathname();
  const spaceMatch = pathname.match(/^\/s\/([^/]+)/);
  const activeSpaceSlug = spaceMatch?.[1] ? decodeURIComponent(spaceMatch[1]) : null;

  const [contextSpace, setContextSpace] = useState<Space | null>(null);
  const [openRuleIndex, setOpenRuleIndex] = useState<number | null>(0);
  const [topSpaces, setTopSpaces] = useState<Space[]>([]);
  const [recentThreads, setRecentThreads] = useState<ThreadSummary[]>([]);

  useEffect(() => {
    if (!activeSpaceSlug) {
      setContextSpace(null);
      return;
    }
    let active = true;
    CommunityApi.getSpaceBySlug(activeSpaceSlug)
      .then((space) => {
        if (active) setContextSpace(space);
      })
      .catch(() => {
        if (active) setContextSpace(null);
      });
    return () => {
      active = false;
    };
  }, [activeSpaceSlug]);

  useEffect(() => {
    let active = true;
    async function loadRail() {
      try {
        const [spacesRes, threadsRes] = await Promise.all([
          CommunityApi.getSpaces(5, 0),
          CommunityApi.getPopularFeed({ sort: 'new', limit: 5 }),
        ]);
        if (active) {
          setTopSpaces(spacesRes);
          setRecentThreads(threadsRes.items);
        }
      } catch {
        // ignore transient errors on auxiliary rail
      }
    }
    void loadRail();
    return () => {
      active = false;
    };
  }, []);

  return (
    <aside className="app-right-rail" aria-label="Bảng tin phụ">
      {contextSpace && (
        <div className="right-rail-context-card" data-testid="right-rail-space-card">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <strong style={{ fontSize: '14.5px', color: 'var(--text-primary)' }}>
              Giới thiệu s/{contextSpace.slug}
            </strong>
            <span className="btn-pill" style={{ fontSize: '10.5px', padding: '2px 8px' }}>
              {contextSpace.visibilityMode ?? (contextSpace.isPrivate ? 'PRIVATE' : 'PUBLIC')}
            </span>
          </div>
          <p style={{ fontSize: '12.5px', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
            {contextSpace.description || 'Cộng đồng thảo luận kỹ thuật chuyên sâu trên SYNAPSE.'}
          </p>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: '1fr 1fr',
              gap: '8px',
              padding: '8px 0',
              borderTop: '1px solid var(--border-divider)',
              borderBottom: '1px solid var(--border-divider)',
            }}
          >
            <div>
              <div style={{ fontSize: '15px', fontWeight: 800, color: 'var(--text-primary)' }}>
                {contextSpace.membersCount}
              </div>
              <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Thành viên</div>
            </div>
            <div>
              <div style={{ fontSize: '15px', fontWeight: 800, color: 'var(--text-primary)' }}>
                {contextSpace.threadsCount}
              </div>
              <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Bài viết</div>
            </div>
          </div>

          {contextSpace.rules && contextSpace.rules.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              <span
                style={{
                  fontSize: '11px',
                  fontWeight: 700,
                  textTransform: 'uppercase',
                  letterSpacing: '0.05em',
                  color: 'var(--text-muted)',
                }}
              >
                Nội quy s/{contextSpace.slug}
              </span>
              {contextSpace.rules.map((rule, idx) => {
                const expanded = openRuleIndex === idx;
                return (
                  <div
                    key={rule.title}
                    style={{
                      borderBottom: '1px solid var(--border-divider)',
                      paddingBottom: '6px',
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => setOpenRuleIndex(expanded ? null : idx)}
                      style={{
                        width: '100%',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '6px',
                        background: 'none',
                        border: 'none',
                        padding: '4px 0',
                        cursor: 'pointer',
                        color: 'var(--text-primary)',
                        fontSize: '12.5px',
                        fontWeight: 600,
                        textAlign: 'left',
                      }}
                    >
                      <span>
                        {idx + 1}. {rule.title}
                      </span>
                      <ChevronDownIcon
                        size={14}
                        style={{
                          flexShrink: 0,
                          color: 'var(--text-muted)',
                          transform: expanded ? 'rotate(0deg)' : 'rotate(-90deg)',
                          transition: 'transform 0.15s ease',
                        }}
                      />
                    </button>
                    {expanded && rule.description && (
                      <p
                        style={{
                          fontSize: '12px',
                          color: 'var(--text-secondary)',
                          marginTop: '4px',
                          paddingLeft: '14px',
                          lineHeight: 1.45,
                        }}
                      >
                        {rule.description}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
      <section className="right-rail-section">
        <h3
          style={{
            fontSize: '11.5px',
            fontWeight: 700,
            textTransform: 'uppercase',
            letterSpacing: '0.06em',
            color: 'var(--text-muted)',
          }}
        >
          Không gian nổi bật
        </h3>
        {topSpaces.length === 0 ? (
          <p style={{ fontSize: '12px', color: 'var(--text-muted)' }}>Chưa có dữ liệu.</p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
            {topSpaces.map((s) => (
              <Link
                key={s.id}
                href={`/s/${s.slug}`}
                className="sidebar-nav-link"
                style={{
                  justifyContent: 'space-between',
                  padding: '7px 8px',
                }}
              >
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-primary)' }}>
                    s/{s.slug}
                  </div>
                  <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{s.topic}</div>
                </div>
                <span style={{ fontSize: '11.5px', color: 'var(--text-muted)', fontWeight: 500 }}>
                  {s.membersCount} tv
                </span>
              </Link>
            ))}
          </div>
        )}
      </section>

      <section className="right-rail-section">
        <h3
          style={{
            fontSize: '11.5px',
            fontWeight: 700,
            textTransform: 'uppercase',
            letterSpacing: '0.06em',
            color: 'var(--text-muted)',
          }}
        >
          Bài viết mới nhất
        </h3>
        {recentThreads.length === 0 ? (
          <p style={{ fontSize: '12px', color: 'var(--text-muted)' }}>Chưa có bài viết.</p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            {recentThreads.map((t) => (
              <Link
                key={t.id}
                href={`/threads/${t.id}`}
                style={{
                  textDecoration: 'none',
                  padding: '2px 0',
                  display: 'block',
                }}
              >
                <div
                  style={{
                    fontSize: '13.5px',
                    fontWeight: 600,
                    lineHeight: 1.38,
                    color: 'var(--text-primary)',
                  }}
                >
                  {t.title}
                </div>
                <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', marginTop: '3px' }}>
                  s/{t.spaceSlug} · {t.netScore} điểm · {t.commentsCount} bình luận
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>
    </aside>
  );
}
