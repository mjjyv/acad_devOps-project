'use client';

import type { SortMode, Space, SpaceFlair, ThreadSummary } from '@acad/contracts';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { type FormEvent, useCallback, useEffect, useState } from 'react';
import { PostCard } from '@/components/feed/post-card';
import { AppShell } from '@/components/layout/app-shell';
import { SpaceGovernancePanel } from '@/components/spaces/space-governance-panel';
import { PlusIcon, SearchIcon, ShieldIcon } from '@/components/ui/icons';
import { extractApiErrorMessage } from '@/lib/api/client';
import { CommunityApi, resolveRenderableMediaUrl } from '@/lib/api/community';
import { useAuth } from '@/lib/auth/auth-context';
import { useUI } from '@/lib/store/ui-context';

const SORT_OPTIONS: { value: SortMode; label: string }[] = [
  { value: 'hot', label: 'Nổi bật' },
  { value: 'new', label: 'Mới nhất' },
  { value: 'top', label: 'Đánh giá cao' },
  { value: 'best', label: 'Đề xuất tốt' },
];

export default function SpaceDetailPage() {
  const params = useParams<{ slug: string }>();
  const slug = decodeURIComponent(params.slug ?? '');
  const { isAuthenticated, requireAuth, user } = useAuth();
  const { showToast } = useUI();

  const [space, setSpace] = useState<Space | null>(null);
  const [flairs, setFlairs] = useState<SpaceFlair[]>([]);
  const [threads, setThreads] = useState<ThreadSummary[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);

  const [sort, setSort] = useState<SortMode>('hot');
  const [selectedFlairId, setSelectedFlairId] = useState<string>('');
  const [searchInput, setSearchInput] = useState('');
  const [activeSearchQuery, setActiveSearchQuery] = useState('');

  const [loadingSpace, setLoadingSpace] = useState(true);
  const [loadingThreads, setLoadingThreads] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [busyJoin, setBusyJoin] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Create Flair inline state & Governance / Join-Request state
  const [flairFormOpen, setFlairFormOpen] = useState(false);
  const [flairName, setFlairName] = useState('');
  const [flairSlug, setFlairSlug] = useState('');
  const [creatingFlair, setCreatingFlair] = useState(false);
  const [governanceOpen, setGovernanceOpen] = useState(false);
  const [joinRequestOpen, setJoinRequestOpen] = useState(false);
  const [joinAnswers, setJoinAnswers] = useState<string[]>([]);
  const [submittingJoinRequest, setSubmittingJoinRequest] = useState(false);

  const loadSpaceMeta = useCallback(async () => {
    if (!slug) return;
    void isAuthenticated;
    try {
      setLoadingSpace(true);
      setErrorMsg(null);
      const spaceRes = await CommunityApi.getSpaceBySlug(slug);
      setSpace(spaceRes);
      if (spaceRes.visibilityMode !== 'PRIVATE' || spaceRes.isJoined) {
        const flairList = await CommunityApi.getFlairs(slug);
        setFlairs(flairList);
      } else {
        setFlairs([]);
      }
    } catch (err) {
      setErrorMsg(extractApiErrorMessage(err, `Không tìm thấy không gian s/${slug}`));
      setSpace(null);
    } finally {
      setLoadingSpace(false);
    }
  }, [slug, isAuthenticated]);

  const loadThreads = useCallback(
    async (cursor?: string) => {
      if (!slug) return;
      try {
        if (cursor) {
          setLoadingMore(true);
        } else {
          setLoadingThreads(true);
        }

        if (activeSearchQuery) {
          const found = await CommunityApi.searchSpaceThreads(slug, activeSearchQuery, 30);
          setThreads(found);
          setNextCursor(null);
          return;
        }

        const feed = await CommunityApi.getSpaceThreads(slug, {
          sort,
          limit: 15,
          ...(selectedFlairId ? { flairId: selectedFlairId } : {}),
          ...(cursor ? { cursor } : {}),
        });
        const items = Array.isArray(feed.items) ? feed.items : [];
        setThreads((prev) => (cursor ? [...prev, ...items] : items));
        setNextCursor(feed.pagination?.nextCursor ?? null);
      } catch (err) {
        if (!cursor) {
          showToast(extractApiErrorMessage(err, 'Không thể tải bài viết của Space'), 'error');
          setThreads([]);
        }
      } finally {
        setLoadingThreads(false);
        setLoadingMore(false);
      }
    },
    [slug, sort, selectedFlairId, activeSearchQuery, showToast],
  );

  useEffect(() => {
    void loadSpaceMeta();
  }, [loadSpaceMeta]);

  useEffect(() => {
    if (space) {
      void loadThreads();
    }
  }, [space, loadThreads]);

  const handleToggleJoin = () => {
    if (!space) return;
    requireAuth(async () => {
      if (busyJoin) return;
      try {
        setBusyJoin(true);
        if (space.isJoined) {
          await CommunityApi.leaveSpace(space.slug);
          setSpace((prev) =>
            prev
              ? { ...prev, isJoined: false, membersCount: Math.max(0, prev.membersCount - 1) }
              : prev,
          );
          showToast(`Đã rời khỏi s/${space.slug}`, 'info');
        } else {
          await CommunityApi.joinSpace(space.slug);
          setSpace((prev) =>
            prev ? { ...prev, isJoined: true, membersCount: prev.membersCount + 1 } : prev,
          );
          showToast(`Đã tham gia s/${space.slug}`, 'success');
        }
      } catch (err) {
        showToast(extractApiErrorMessage(err, 'Cập nhật thành viên thất bại'), 'error');
      } finally {
        setBusyJoin(false);
      }
    }, `Đăng nhập để tham gia s/${space.slug}`);
  };

  const handleSearchSubmit = (e: FormEvent) => {
    e.preventDefault();
    setActiveSearchQuery(searchInput.trim());
  };

  const handleCreateFlair = async (e: FormEvent) => {
    e.preventDefault();
    if (!space) return;
    try {
      setCreatingFlair(true);
      const created = await CommunityApi.createFlair(space.slug, {
        name: flairName.trim(),
        slug: (flairSlug.trim() || flairName.trim()).toLowerCase().replace(/[^a-z0-9-]+/g, '-'),
        colorHex: '#E1D9BC',
        backgroundHex: '#23283C',
      });
      setFlairs((prev) => [...prev, created]);
      setFlairName('');
      setFlairSlug('');
      setFlairFormOpen(false);
      showToast(`Đã tạo Flair "${created.name}"`, 'success');
    } catch (err) {
      showToast(extractApiErrorMessage(err, 'Không thể tạo Flair mới'), 'error');
    } finally {
      setCreatingFlair(false);
    }
  };

  const canManageFlairs =
    space?.myRole === 'CREATOR' ||
    space?.myRole === 'MODERATOR' ||
    space?.myRole === 'ADMIN' ||
    user?.role === 'ADMIN';

  const isCreatorOrGlobalAdmin = space?.myRole === 'CREATOR' || user?.role === 'ADMIN';
  const visibility = space?.visibilityMode ?? (space?.isPrivate ? 'PRIVATE' : 'PUBLIC');
  const needsApprovalToJoin =
    (visibility === 'RESTRICTED' || visibility === 'PRIVATE') && !space?.isJoined;

  const handleJoinButtonClick = () => {
    if (!space) return;
    if (needsApprovalToJoin) {
      requireAuth(() => {
        setJoinAnswers((space.joinQuestions ?? []).map(() => ''));
        setJoinRequestOpen(true);
      }, `Đăng nhập để gửi đơn xin gia nhập s/${space.slug}`);
      return;
    }
    handleToggleJoin();
  };

  const handleSubmitJoinRequest = async (e: FormEvent) => {
    e.preventDefault();
    if (!space) return;
    try {
      setSubmittingJoinRequest(true);
      await CommunityApi.requestJoinSpace(space.slug, joinAnswers);
      setSpace((prev) => (prev ? { ...prev, myJoinRequestStatus: 'PENDING' } : prev));
      setJoinRequestOpen(false);
      showToast(`Đã gửi đơn xin gia nhập s/${space.slug}`, 'success');
    } catch (err) {
      showToast(extractApiErrorMessage(err, 'Không thể gửi đơn xin gia nhập'), 'error');
    } finally {
      setSubmittingJoinRequest(false);
    }
  };

  const handleSpacePinToggle = async (t: ThreadSummary) => {
    if (!space) return;
    try {
      await CommunityApi.pinSpaceThread(space.slug, t.id, !t.isPinned);
      showToast(!t.isPinned ? 'Đã ghim bài viết' : 'Đã bỏ ghim bài viết', 'success');
      await loadThreads();
    } catch (err) {
      showToast(extractApiErrorMessage(err, 'Thao tác ghim thất bại'), 'error');
    }
  };

  const handleSpaceLockToggle = async (t: ThreadSummary) => {
    if (!space) return;
    try {
      await CommunityApi.lockSpaceThread(space.slug, t.id, !t.isLocked);
      showToast(!t.isLocked ? 'Đã khóa bình luận' : 'Đã mở khóa bài viết', 'success');
      await loadThreads();
    } catch (err) {
      showToast(extractApiErrorMessage(err, 'Thao tác khóa thất bại'), 'error');
    }
  };

  const handleSpaceDeleteThread = async (t: ThreadSummary) => {
    if (!space) return;
    try {
      await CommunityApi.deleteSpaceThread(space.slug, t.id);
      setThreads((prev) => prev.filter((item) => item.id !== t.id));
      showToast('Đã xóa bài viết khỏi không gian', 'info');
    } catch (err) {
      showToast(extractApiErrorMessage(err, 'Không thể xóa bài viết'), 'error');
    }
  };

  return (
    <AppShell layoutMode="feed">
      <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
        {loadingSpace && (
          <div style={{ padding: '40px 0', color: 'var(--text-muted)', fontSize: '13.5px' }}>
            Đang tải không gian s/{slug}...
          </div>
        )}

        {!loadingSpace && errorMsg && (
          <section
            role="alert"
            style={{
              padding: '44px 20px',
              textAlign: 'center',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: '10px',
            }}
          >
            <h1 style={{ fontSize: '18px', fontWeight: 700 }}>Không tìm thấy s/{slug}</h1>
            <p style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>{errorMsg}</p>
            <Link href="/explore" className="btn-primary" style={{ textDecoration: 'none' }}>
              Quay lại Explore
            </Link>
          </section>
        )}

        {!loadingSpace && space && (
          <>
            {/* Minimalist Borderless Space Header */}
            <section
              data-testid="space-header-card"
              style={{
                display: 'flex',
                flexDirection: 'column',
                borderBottom: '1px solid var(--border-divider)',
                paddingBottom: '18px',
              }}
            >
              {space.bannerUrl && (
                <div
                  style={{
                    height: '120px',
                    width: '100%',
                    overflow: 'hidden',
                    borderRadius: 'var(--radius-md)',
                    marginBottom: '14px',
                  }}
                >
                  <img
                    src={resolveRenderableMediaUrl(space.bannerUrl)}
                    alt={`${space.name} banner`}
                    style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                  />
                </div>
              )}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                <div
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    alignItems: 'flex-start',
                    justifyContent: 'space-between',
                    gap: '12px',
                  }}
                >
                  <div style={{ display: 'flex', gap: '12px', alignItems: 'flex-start' }}>
                    {space.iconUrl ? (
                      <img
                        src={resolveRenderableMediaUrl(space.iconUrl)}
                        alt={space.name}
                        style={{
                          width: '48px',
                          height: '48px',
                          borderRadius: '50%',
                          objectFit: 'cover',
                          border: '2px solid var(--border-focus)',
                          flexShrink: 0,
                        }}
                      />
                    ) : (
                      <span
                        style={{
                          width: '48px',
                          height: '48px',
                          borderRadius: '50%',
                          backgroundColor: 'var(--bg-badge)',
                          color: 'var(--color-brand)',
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontSize: '18px',
                          fontWeight: 800,
                          flexShrink: 0,
                        }}
                      >
                        s/
                      </span>
                    )}
                    <div>
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '8px',
                          flexWrap: 'wrap',
                        }}
                      >
                        <h1
                          style={{
                            fontSize: '22px',
                            fontWeight: 800,
                            color: 'var(--text-primary)',
                          }}
                        >
                          {space.name}
                        </h1>
                        <span
                          style={{ fontSize: '14px', fontWeight: 700, color: 'var(--color-brand)' }}
                        >
                          s/{space.slug}
                        </span>
                        <span
                          style={{
                            fontSize: '11px',
                            padding: '2px 8px',
                            borderRadius: 'var(--radius-full)',
                            backgroundColor: 'var(--bg-pill)',
                            color: 'var(--text-secondary)',
                          }}
                        >
                          {space.topic}
                        </span>
                        {visibility !== 'PUBLIC' && (
                          <span
                            className="btn-pill"
                            style={{
                              fontSize: '11px',
                              fontWeight: 700,
                              color: 'var(--color-warning)',
                            }}
                          >
                            {visibility}
                          </span>
                        )}
                        {space.status === 'ARCHIVED' && (
                          <span
                            className="btn-pill"
                            style={{
                              fontSize: '11px',
                              fontWeight: 700,
                              color: 'var(--color-danger)',
                            }}
                          >
                            ARCHIVED
                          </span>
                        )}
                      </div>
                      <p
                        style={{
                          fontSize: '13.5px',
                          color: 'var(--text-secondary)',
                          marginTop: '6px',
                          lineHeight: 1.5,
                        }}
                      >
                        {space.description ||
                          'Cộng đồng chia sẻ kiến thức và thảo luận chuyên sâu.'}
                      </p>
                      <div
                        style={{ fontSize: '12.5px', color: 'var(--text-muted)', marginTop: '8px' }}
                      >
                        <strong>{space.membersCount}</strong> thành viên ·{' '}
                        <strong>{space.threadsCount}</strong> bài viết
                        {space.requireFlair && ' · Bắt buộc Flair'}
                        {(space.minKarmaToPost ?? 0) > 0 &&
                          ` · Tối thiểu ${space.minKarmaToPost} Karma`}
                      </div>
                    </div>
                  </div>

                  <div
                    style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}
                  >
                    {space.status !== 'ARCHIVED' && (
                      <Link
                        href={`/submit?space=${space.slug}`}
                        className="btn-primary"
                        style={{
                          textDecoration: 'none',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '6px',
                        }}
                      >
                        <PlusIcon size={15} />
                        <span>Đăng bài</span>
                      </Link>
                    )}
                    <button
                      type="button"
                      data-testid="space-join-btn"
                      disabled={busyJoin || space.myJoinRequestStatus === 'PENDING'}
                      onClick={handleJoinButtonClick}
                      className="btn-ghost"
                    >
                      {space.isJoined
                        ? 'Đã tham gia'
                        : space.myJoinRequestStatus === 'PENDING'
                          ? 'Đang chờ duyệt'
                          : needsApprovalToJoin
                            ? 'Xin gia nhập'
                            : 'Tham gia Space'}
                    </button>
                    {canManageFlairs && (
                      <button
                        type="button"
                        data-testid="space-governance-btn"
                        onClick={() => setGovernanceOpen(true)}
                        className="btn-ghost"
                        style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                      >
                        <ShieldIcon size={14} />
                        <span>Điều phối</span>
                      </button>
                    )}
                  </div>
                </div>

                {space.rules && space.rules.length > 0 && (
                  <div
                    style={{
                      borderTop: '1px solid var(--border-divider)',
                      paddingTop: '12px',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '6px',
                    }}
                  >
                    <strong style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>
                      Nội quy không gian
                    </strong>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                      {space.rules.map((rule) => (
                        <div
                          key={rule.title}
                          style={{
                            padding: '6px 10px',
                            borderRadius: 'var(--radius-md)',
                            backgroundColor: 'var(--bg-subtle)',
                            fontSize: '12px',
                          }}
                        >
                          <strong style={{ color: 'var(--color-brand)' }}>{rule.title}:</strong>{' '}
                          <span style={{ color: 'var(--text-secondary)' }}>{rule.description}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </section>

            {/* Join Request Modal for RESTRICTED / PRIVATE spaces */}
            {joinRequestOpen && (
              <form
                onSubmit={handleSubmitJoinRequest}
                data-testid="join-request-form"
                className="surface-card"
                style={{
                  padding: '16px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '10px',
                  borderColor: 'var(--border-focus)',
                }}
              >
                <strong style={{ fontSize: '14px' }}>
                  Gửi đơn xin gia nhập s/{space.slug} ({visibility})
                </strong>
                {(space.joinQuestions ?? []).length > 0 ? (
                  (space.joinQuestions ?? []).map((q, idx) => (
                    <label
                      key={q}
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '4px',
                        fontSize: '12.5px',
                      }}
                    >
                      <span>{q}</span>
                      <input
                        className="input-field"
                        required
                        value={joinAnswers[idx] ?? ''}
                        onChange={(e) =>
                          setJoinAnswers((prev) => {
                            const next = [...prev];
                            next[idx] = e.target.value;
                            return next;
                          })
                        }
                      />
                    </label>
                  ))
                ) : (
                  <input
                    className="input-field"
                    placeholder="Giới thiệu ngắn lý do bạn muốn tham gia..."
                    value={joinAnswers[0] ?? ''}
                    onChange={(e) => setJoinAnswers([e.target.value])}
                  />
                )}
                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
                  <button
                    type="button"
                    className="btn-ghost"
                    onClick={() => setJoinRequestOpen(false)}
                  >
                    Hủy
                  </button>
                  <button type="submit" disabled={submittingJoinRequest} className="btn-primary">
                    {submittingJoinRequest ? 'Đang gửi...' : 'Gửi đơn xin gia nhập'}
                  </button>
                </div>
              </form>
            )}

            {/* Filters, Flair Bar & Search */}
            <section
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: '10px',
                paddingBottom: '12px',
                borderBottom: '1px solid var(--border-divider)',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '10px',
                }}
              >
                <div
                  style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', alignItems: 'center' }}
                >
                  <button
                    type="button"
                    onClick={() => setSelectedFlairId('')}
                    className="btn-action"
                    style={{
                      padding: '4px 10px',
                      backgroundColor: !selectedFlairId
                        ? 'var(--color-brand-tint)'
                        : 'var(--bg-pill)',
                      color: !selectedFlairId
                        ? 'var(--color-brand-secondary)'
                        : 'var(--text-secondary)',
                      fontWeight: !selectedFlairId ? 600 : 500,
                    }}
                  >
                    Tất cả Flair
                  </button>
                  {flairs.map((flair) => {
                    const active = selectedFlairId === flair.id;
                    return (
                      <button
                        key={flair.id}
                        type="button"
                        onClick={() => setSelectedFlairId(active ? '' : flair.id)}
                        style={{
                          padding: '4px 10px',
                          borderRadius: 'var(--radius-full)',
                          border: active
                            ? '1px solid var(--border-focus)'
                            : '1px solid transparent',
                          backgroundColor: flair.backgroundHex,
                          color: flair.colorHex,
                          fontSize: '12px',
                          fontWeight: 600,
                          cursor: 'pointer',
                        }}
                      >
                        {flair.name}
                      </button>
                    );
                  })}
                  {canManageFlairs && (
                    <button
                      type="button"
                      className="btn-action"
                      onClick={() => setFlairFormOpen((prev) => !prev)}
                      style={{ padding: '4px 10px', fontSize: '12px' }}
                    >
                      + Thêm Flair
                    </button>
                  )}
                </div>

                <div
                  style={{ display: 'flex', alignItems: 'center', gap: '2px', flexWrap: 'wrap' }}
                >
                  {SORT_OPTIONS.map((opt) => {
                    const active = sort === opt.value && !activeSearchQuery;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => {
                          setActiveSearchQuery('');
                          setSort(opt.value);
                        }}
                        className="btn-action"
                        style={{
                          padding: '4px 10px',
                          fontSize: '12px',
                          backgroundColor: active ? 'var(--bg-pill)' : 'transparent',
                          color: active ? 'var(--text-primary)' : 'var(--text-muted)',
                          fontWeight: active ? 600 : 500,
                        }}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {flairFormOpen && canManageFlairs && (
                <form
                  onSubmit={handleCreateFlair}
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    gap: '8px',
                    paddingTop: '8px',
                    borderTop: '1px solid var(--border-divider)',
                  }}
                >
                  <input
                    required
                    placeholder="Tên Flair (vd: Production Bug)"
                    value={flairName}
                    onChange={(e) => setFlairName(e.target.value)}
                    className="input-field"
                    style={{ flex: 1, minWidth: '180px' }}
                  />
                  <input
                    placeholder="Slug (tùy chọn)"
                    value={flairSlug}
                    onChange={(e) => setFlairSlug(e.target.value)}
                    className="input-field"
                    style={{ width: '160px' }}
                  />
                  <button type="submit" disabled={creatingFlair} className="btn-primary">
                    {creatingFlair ? 'Đang tạo...' : 'Lưu Flair'}
                  </button>
                </form>
              )}

              <form
                onSubmit={handleSearchSubmit}
                style={{ position: 'relative', display: 'flex', alignItems: 'center', gap: '8px' }}
              >
                <div
                  style={{ position: 'relative', flex: 1, display: 'flex', alignItems: 'center' }}
                >
                  <SearchIcon
                    size={15}
                    style={{
                      position: 'absolute',
                      left: '14px',
                      color: 'var(--text-muted)',
                      pointerEvents: 'none',
                    }}
                  />
                  <input
                    type="search"
                    value={searchInput}
                    onChange={(e) => setSearchInput(e.target.value)}
                    placeholder={`Tìm bài viết trong s/${space.slug}...`}
                    className="reddit-pill-input"
                    style={{
                      paddingLeft: '36px',
                      paddingTop: '8px',
                      paddingBottom: '8px',
                      borderRadius: 'var(--radius-full)',
                    }}
                  />
                </div>
                <button type="submit" className="btn-ghost" style={{ padding: '6px 14px' }}>
                  Tìm
                </button>
                {activeSearchQuery && (
                  <button
                    type="button"
                    className="btn-action"
                    onClick={() => {
                      setSearchInput('');
                      setActiveSearchQuery('');
                    }}
                  >
                    Xóa lọc
                  </button>
                )}
              </form>
            </section>

            {/* Space Threads Hairline Stream */}
            {loadingThreads ? (
              <div style={{ padding: '32px 0', color: 'var(--text-muted)', fontSize: '13px' }}>
                Đang tải bài viết trong s/{space.slug}...
              </div>
            ) : threads.length === 0 ? (
              <div
                style={{
                  padding: '44px 20px',
                  textAlign: 'center',
                  color: 'var(--text-secondary)',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: '12px',
                }}
              >
                <span>Chưa có bài viết nào khớp tiêu chí.</span>
                <Link
                  href={`/submit?space=${space.slug}`}
                  className="btn-primary"
                  style={{ textDecoration: 'none' }}
                >
                  Đăng bài viết đầu tiên
                </Link>
              </div>
            ) : (
              <div className="feed-stream">
                {threads.map((thread) => (
                  <PostCard
                    key={thread.id}
                    thread={thread}
                    modControls={
                      canManageFlairs
                        ? {
                            canModerate: true,
                            onPinToggle: handleSpacePinToggle,
                            onLockToggle: handleSpaceLockToggle,
                            onDelete: handleSpaceDeleteThread,
                          }
                        : undefined
                    }
                  />
                ))}
              </div>
            )}

            <SpaceGovernancePanel
              open={governanceOpen}
              space={space}
              isCreatorOrAdmin={isCreatorOrGlobalAdmin}
              onClose={() => setGovernanceOpen(false)}
              onUpdated={(updated) => setSpace(updated)}
            />

            {!loadingThreads && nextCursor && (
              <div style={{ display: 'flex', justifyContent: 'center' }}>
                <button
                  type="button"
                  className="btn-ghost"
                  disabled={loadingMore}
                  onClick={() => void loadThreads(nextCursor)}
                >
                  {loadingMore ? 'Đang tải thêm...' : 'Tải thêm bài viết'}
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </AppShell>
  );
}
