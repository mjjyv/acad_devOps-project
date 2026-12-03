'use client';

import type { Space, SpaceFlair, ThreadType } from '@acad/contracts';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { type ChangeEvent, type FormEvent, Suspense, useEffect, useState } from 'react';
import { AppShell } from '@/components/layout/app-shell';
import { CloseIcon, ImageIcon } from '@/components/ui/icons';
import { MarkdownContent } from '@/components/ui/markdown-content';
import { extractApiErrorMessage } from '@/lib/api/client';
import { CommunityApi, resolveRenderableMediaUrl } from '@/lib/api/community';
import { useAuth } from '@/lib/auth/auth-context';
import { useUI } from '@/lib/store/ui-context';

const ALLOWED_IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif']);
const MAX_IMAGE_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB

interface UploadedMediaItem {
  key: string;
  publicUrl: string;
  fileName: string;
}

function SubmitComposerContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialSpaceSlug = (searchParams.get('space') ?? '').trim();

  const { isAuthenticated, isLoading: authLoading, openAuthModal } = useAuth();
  const { showToast } = useUI();

  const [lockedToSpace, setLockedToSpace] = useState(Boolean(initialSpaceSlug));
  const [lockedSpaceInfo, setLockedSpaceInfo] = useState<Space | null>(null);
  const [spaceQuery, setSpaceQuery] = useState('');
  const [spaceDropdownOpen, setSpaceDropdownOpen] = useState(false);
  const [spaces, setSpaces] = useState<Space[]>([]);
  const [selectedSlug, setSelectedSlug] = useState(initialSpaceSlug);
  const [selectedSpaceName, setSelectedSpaceName] = useState('');
  const [flairs, setFlairs] = useState<SpaceFlair[]>([]);
  const [flairId, setFlairId] = useState('');

  const [threadType, setThreadType] = useState<ThreadType>('TEXT');
  const [title, setTitle] = useState('');
  const [contentText, setContentText] = useState('');
  const [linkUrl, setLinkUrl] = useState('');
  const [uploadedMedia, setUploadedMedia] = useState<UploadedMediaItem[]>([]);
  const [uploadingCount, setUploadingCount] = useState(0);

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [editorTab, setEditorTab] = useState<'write' | 'preview'>('write');

  // Lock to context space when ?space=<slug> is present
  useEffect(() => {
    if (!initialSpaceSlug) {
      setLockedToSpace(false);
      setLockedSpaceInfo(null);
      return;
    }
    setLockedToSpace(true);
    setSelectedSlug(initialSpaceSlug);
    let active = true;
    CommunityApi.getSpaceBySlug(initialSpaceSlug)
      .then((space) => {
        if (!active) return;
        setLockedSpaceInfo(space);
        setSelectedSpaceName(space.name);
      })
      .catch(() => {
        // fallback to slug label
      });
    return () => {
      active = false;
    };
  }, [initialSpaceSlug]);

  // Searchable community picker (joined priority + live search) when not locked to a Space
  useEffect(() => {
    if (lockedToSpace) return;
    let active = true;
    const cleanQ = spaceQuery.trim();
    const timer = setTimeout(
      async () => {
        try {
          if (cleanQ) {
            const matched = await CommunityApi.getSpaces(20, 0, { q: cleanQ });
            if (active) setSpaces(matched);
          } else {
            const [joinedList, popularList] = await Promise.all([
              isAuthenticated
                ? CommunityApi.getSpaces(20, 0, { joined: true })
                : Promise.resolve([]),
              CommunityApi.getSpaces(20, 0),
            ]);
            if (!active) return;
            const seen = new Set<string>();
            const merged: Space[] = [];
            for (const s of [...joinedList, ...popularList]) {
              if (!seen.has(s.id)) {
                seen.add(s.id);
                merged.push(s);
              }
            }
            setSpaces(merged);
          }
        } catch {
          if (active) setSpaces([]);
        }
      },
      cleanQ ? 200 : 0,
    );
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [lockedToSpace, spaceQuery, isAuthenticated]);

  useEffect(() => {
    if (!selectedSlug) {
      setFlairs([]);
      setFlairId('');
      return;
    }
    let active = true;
    async function loadFlairs() {
      try {
        const list = await CommunityApi.getFlairs(selectedSlug);
        if (active) {
          setFlairs(list);
          setFlairId('');
        }
      } catch {
        if (active) setFlairs([]);
      }
    }
    void loadFlairs();
    return () => {
      active = false;
    };
  }, [selectedSlug]);

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;

    const files = Array.from(fileList);
    e.target.value = '';

    if (uploadedMedia.length + files.length > 10) {
      setErrorMsg('Mỗi bài viết tối đa 10 hình ảnh.');
      return;
    }

    setErrorMsg(null);
    for (const file of files) {
      if (!ALLOWED_IMAGE_TYPES.has(file.type)) {
        setErrorMsg(
          `Định dạng "${file.type || file.name}" chưa hỗ trợ. Chỉ nhận PNG, JPEG, WEBP, GIF.`,
        );
        continue;
      }
      if (file.size <= 0 || file.size > MAX_IMAGE_SIZE_BYTES) {
        setErrorMsg(`Tệp "${file.name}" vượt quá giới hạn 10MB.`);
        continue;
      }

      try {
        setUploadingCount((c) => c + 1);
        const presign = await CommunityApi.uploadMediaFile(file);
        setUploadedMedia((prev) => [
          ...prev,
          { key: presign.key, publicUrl: presign.publicUrl, fileName: file.name },
        ]);
      } catch (err) {
        setErrorMsg(extractApiErrorMessage(err, `Tải lên tệp "${file.name}" thất bại`));
      } finally {
        setUploadingCount((c) => Math.max(0, c - 1));
      }
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedSlug) {
      setErrorMsg('Vui lòng chọn không gian đăng bài.');
      return;
    }
    if (threadType === 'MEDIA' && uploadedMedia.length === 0) {
      setErrorMsg('Vui lòng tải lên ít nhất 1 hình ảnh cho bài viết MEDIA.');
      return;
    }
    if (threadType === 'LINK' && !linkUrl.trim()) {
      setErrorMsg('Vui lòng nhập đường dẫn URL hợp lệ.');
      return;
    }

    setSubmitting(true);
    setErrorMsg(null);
    try {
      const mediaUrls = uploadedMedia.map((m) => m.publicUrl);
      const effectiveThreadType: ThreadType =
        mediaUrls.length > 0 && threadType === 'TEXT' ? 'MEDIA' : threadType;

      const created = await CommunityApi.createThread(selectedSlug, {
        title: title.trim(),
        threadType: effectiveThreadType,
        ...(flairId ? { flairId } : {}),
        ...(contentText.trim() ? { contentText: contentText.trim() } : {}),
        ...(threadType === 'LINK' && linkUrl.trim() ? { linkUrl: linkUrl.trim() } : {}),
        ...(mediaUrls.length > 0 ? { mediaUrls } : {}),
      });
      showToast('Đăng bài viết thành công', 'success');
      router.push(`/threads/${created.id}`);
    } catch (err) {
      setErrorMsg(extractApiErrorMessage(err, 'Không thể đăng bài viết'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AppShell layoutMode="focused">
      <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
        <section
          style={{
            paddingBottom: '14px',
            borderBottom: '1px solid var(--border-divider)',
            display: 'flex',
            alignItems: 'baseline',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '8px',
          }}
        >
          <div>
            <h1
              style={{
                fontSize: '24px',
                fontWeight: 800,
                letterSpacing: '-0.02em',
                color: 'var(--text-primary)',
              }}
            >
              Tạo bài viết mới
            </h1>
            <p style={{ fontSize: '13.5px', color: 'var(--text-muted)', marginTop: '4px' }}>
              Soạn thảo Markdown, chia sẻ liên kết hoặc đính kèm hình ảnh.
            </p>
          </div>
          {selectedSlug && (
            <Link
              href={`/s/${selectedSlug}`}
              style={{ fontSize: '13px', color: 'var(--text-secondary)', textDecoration: 'none' }}
            >
              ← Quay về s/{selectedSlug}
            </Link>
          )}
        </section>

        {!authLoading && !isAuthenticated ? (
          <section
            style={{
              padding: '44px 20px',
              textAlign: 'center',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: '12px',
            }}
          >
            <p style={{ fontSize: '14px', color: 'var(--text-secondary)' }}>
              Bạn cần đăng nhập để đăng bài viết mới vào không gian thảo luận.
            </p>
            <div style={{ display: 'flex', gap: '10px' }}>
              <button type="button" className="btn-primary" onClick={() => openAuthModal('login')}>
                Đăng nhập ngay
              </button>
              <Link href="/login" className="btn-ghost" style={{ textDecoration: 'none' }}>
                Tới trang đăng nhập
              </Link>
            </div>
          </section>
        ) : (
          <form
            onSubmit={handleSubmit}
            style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}
          >
            {/* Space & Flair selectors */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                gap: '12px',
                alignItems: 'start',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '6px',
                  position: 'relative',
                }}
              >
                <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)' }}>
                  Không gian đăng bài (Space)
                </span>

                {lockedToSpace && selectedSlug ? (
                  <div
                    data-testid="locked-space-badge"
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '10px',
                      padding: '8px 12px',
                      borderRadius: 'var(--radius-md)',
                      border: '1px solid var(--border-divider)',
                      backgroundColor: 'var(--bg-subtle)',
                    }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div
                        style={{
                          fontSize: '13.5px',
                          fontWeight: 700,
                          color: 'var(--text-primary)',
                        }}
                      >
                        s/{selectedSlug}
                      </div>
                      {(lockedSpaceInfo?.name || selectedSpaceName) && (
                        <div
                          style={{
                            fontSize: '11.5px',
                            color: 'var(--text-muted)',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {lockedSpaceInfo?.name || selectedSpaceName}
                        </div>
                      )}
                    </div>
                    <button
                      type="button"
                      data-testid="unlock-space-btn"
                      onClick={() => {
                        setLockedToSpace(false);
                        setSpaceDropdownOpen(true);
                      }}
                      className="btn-ghost"
                      style={{ fontSize: '11.5px', padding: '4px 8px', flexShrink: 0 }}
                    >
                      Đổi cộng đồng
                    </button>
                  </div>
                ) : (
                  <div>
                    <input
                      type="text"
                      data-testid="space-search-input"
                      value={
                        selectedSlug && !spaceDropdownOpen
                          ? `s/${selectedSlug}${selectedSpaceName ? ` — ${selectedSpaceName}` : ''}`
                          : spaceQuery
                      }
                      onFocus={() => {
                        setSpaceDropdownOpen(true);
                        if (selectedSlug) setSpaceQuery('');
                      }}
                      onChange={(e) => {
                        setSpaceQuery(e.target.value);
                        setSpaceDropdownOpen(true);
                      }}
                      placeholder="Tìm kiếm không gian (vd: s/kubernetes)..."
                      className="input-field"
                    />
                    {spaceDropdownOpen && (
                      <div
                        data-testid="space-search-dropdown"
                        style={{
                          marginTop: '4px',
                          maxHeight: '220px',
                          overflowY: 'auto',
                          borderRadius: 'var(--radius-md)',
                          border: '1px solid var(--border-subtle)',
                          backgroundColor: 'var(--bg-surface)',
                          boxShadow: 'var(--shadow-floating)',
                          display: 'flex',
                          flexDirection: 'column',
                        }}
                      >
                        {spaces.length === 0 ? (
                          <div
                            style={{
                              padding: '10px 12px',
                              fontSize: '12px',
                              color: 'var(--text-muted)',
                            }}
                          >
                            Không tìm thấy không gian phù hợp.
                          </div>
                        ) : (
                          spaces.map((s) => (
                            <button
                              key={s.id}
                              type="button"
                              data-testid={`space-option-${s.slug}`}
                              onClick={() => {
                                setSelectedSlug(s.slug);
                                setSelectedSpaceName(s.name);
                                setSpaceQuery('');
                                setSpaceDropdownOpen(false);
                              }}
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                gap: '8px',
                                padding: '8px 12px',
                                border: 'none',
                                borderBottom: '1px solid var(--border-subtle)',
                                backgroundColor:
                                  selectedSlug === s.slug
                                    ? 'var(--bg-surface-hover)'
                                    : 'transparent',
                                cursor: 'pointer',
                                textAlign: 'left',
                              }}
                            >
                              <div style={{ minWidth: 0 }}>
                                <div
                                  style={{
                                    fontSize: '13px',
                                    fontWeight: 600,
                                    color: 'var(--text-primary)',
                                  }}
                                >
                                  s/{s.slug}
                                </div>
                                <div style={{ fontSize: '11.5px', color: 'var(--text-muted)' }}>
                                  {s.name}
                                </div>
                              </div>
                              {s.isJoined && (
                                <span
                                  style={{
                                    fontSize: '10.5px',
                                    fontWeight: 700,
                                    padding: '2px 7px',
                                    borderRadius: 'var(--radius-full)',
                                    backgroundColor: 'var(--bg-pill)',
                                    color: 'var(--color-brand)',
                                  }}
                                >
                                  Đã tham gia
                                </span>
                              )}
                            </button>
                          ))
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>

              <label style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                <span
                  style={{ fontSize: '12.5px', fontWeight: 600, color: 'var(--text-secondary)' }}
                >
                  Nhãn bài viết (Flair - tùy chọn)
                </span>
                <select
                  name="flairId"
                  value={flairId}
                  onChange={(e) => setFlairId(e.target.value)}
                  className="input-field"
                >
                  <option value="">Không gắn Flair</option>
                  {flairs.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            {/* Editorial Underline Post Type Switcher */}
            <div className="editorial-tabs">
              <div className="editorial-tab-list">
                {(['TEXT', 'LINK', 'MEDIA'] as const).map((typeOption) => {
                  const active = threadType === typeOption;
                  return (
                    <button
                      key={typeOption}
                      type="button"
                      onClick={() => setThreadType(typeOption)}
                      className={`editorial-tab-btn${active ? ' editorial-tab-btn--active' : ''}`}
                    >
                      {typeOption === 'TEXT'
                        ? 'Văn bản (TEXT)'
                        : typeOption === 'LINK'
                          ? 'Liên kết (LINK)'
                          : 'Hình ảnh (MEDIA)'}
                    </button>
                  );
                })}
              </div>
            </div>

            <label style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
              <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)' }}>
                Tiêu đề bài viết (tối thiểu 5 ký tự)
              </span>
              <input
                name="title"
                type="text"
                required
                minLength={5}
                maxLength={300}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Nhập tiêu đề súc tích, rõ ngữ cảnh..."
                style={{
                  width: '100%',
                  background: 'transparent',
                  border: 'none',
                  borderBottom: '1px solid var(--border-divider)',
                  padding: '10px 2px',
                  fontSize: '21px',
                  fontWeight: 700,
                  color: 'var(--text-primary)',
                  outline: 'none',
                }}
              />
            </label>

            {threadType === 'LINK' && (
              <label style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                <span
                  style={{ fontSize: '12.5px', fontWeight: 600, color: 'var(--text-secondary)' }}
                >
                  Đường dẫn tham chiếu (URL)
                </span>
                <input
                  name="linkUrl"
                  type="url"
                  required
                  value={linkUrl}
                  onChange={(e) => setLinkUrl(e.target.value)}
                  placeholder="https://example.org/architecture-rfc"
                  className="input-field"
                />
              </label>
            )}

            {threadType === 'MEDIA' && (
              <div
                style={{
                  border: '1px dashed var(--border-subtle)',
                  borderRadius: 'var(--radius-md)',
                  padding: '18px',
                  backgroundColor: 'var(--bg-subtle)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '12px',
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
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <ImageIcon size={18} />
                    <div>
                      <div style={{ fontSize: '13px', fontWeight: 600 }}>
                        Tải ảnh thật lên hệ thống lưu trữ ({uploadedMedia.length}/10)
                      </div>
                      <div style={{ fontSize: '11.5px', color: 'var(--text-muted)' }}>
                        Chấp nhận PNG, JPEG, WEBP, GIF tối đa 10MB/tệp.
                      </div>
                    </div>
                  </div>

                  <label
                    className="btn-ghost"
                    style={{
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '6px',
                    }}
                  >
                    <span>{uploadingCount > 0 ? 'Đang tải ảnh lên...' : 'Chọn tệp hình ảnh'}</span>
                    <input
                      data-testid="media-file-input"
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/gif"
                      multiple
                      disabled={uploadingCount > 0}
                      onChange={handleFileChange}
                      style={{ display: 'none' }}
                    />
                  </label>
                </div>

                {uploadedMedia.length > 0 && (
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))',
                      gap: '10px',
                    }}
                  >
                    {uploadedMedia.map((item) => (
                      <div
                        key={item.key}
                        data-testid="uploaded-media-preview"
                        style={{
                          position: 'relative',
                          borderRadius: 'var(--radius-md)',
                          overflow: 'hidden',
                          border: '1px solid var(--border-subtle)',
                          backgroundColor: 'var(--bg-surface)',
                        }}
                      >
                        <img
                          src={resolveRenderableMediaUrl(item.publicUrl)}
                          alt={item.fileName}
                          style={{
                            width: '100%',
                            height: '120px',
                            objectFit: 'cover',
                            display: 'block',
                          }}
                        />
                        <button
                          type="button"
                          aria-label={`Gỡ ảnh ${item.fileName}`}
                          onClick={() =>
                            setUploadedMedia((prev) => prev.filter((m) => m.key !== item.key))
                          }
                          style={{
                            position: 'absolute',
                            top: '6px',
                            right: '6px',
                            backgroundColor: 'rgba(14, 17, 28, 0.85)',
                            color: '#fff',
                            border: 'none',
                            borderRadius: '50%',
                            width: '24px',
                            height: '24px',
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            cursor: 'pointer',
                          }}
                        >
                          <CloseIcon size={13} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Persistent attached-media summary tray when user uploaded images then switched to TEXT or LINK */}
            {threadType !== 'MEDIA' && uploadedMedia.length > 0 && (
              <div
                data-testid="attached-media-tray"
                style={{
                  border: '1px solid var(--border-focus)',
                  borderRadius: 'var(--radius-md)',
                  padding: '12px',
                  backgroundColor: 'var(--bg-subtle)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '10px',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '8px',
                    flexWrap: 'wrap',
                  }}
                >
                  <span
                    style={{ fontSize: '12.5px', fontWeight: 600, color: 'var(--color-brand)' }}
                  >
                    Đã đính kèm {uploadedMedia.length} hình ảnh — sẽ được đăng cùng bài viết
                  </span>
                  <button
                    type="button"
                    className="btn-ghost"
                    onClick={() => setThreadType('MEDIA')}
                    style={{ fontSize: '11.5px', padding: '4px 8px' }}
                  >
                    Thêm / Sửa ảnh
                  </button>
                </div>
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fill, minmax(110px, 1fr))',
                    gap: '8px',
                  }}
                >
                  {uploadedMedia.map((item) => (
                    <div
                      key={item.key}
                      data-testid="uploaded-media-preview"
                      style={{
                        position: 'relative',
                        borderRadius: 'var(--radius-md)',
                        overflow: 'hidden',
                        border: '1px solid var(--border-subtle)',
                        backgroundColor: 'var(--bg-surface)',
                      }}
                    >
                      <img
                        src={resolveRenderableMediaUrl(item.publicUrl)}
                        alt={item.fileName}
                        style={{
                          width: '100%',
                          height: '92px',
                          objectFit: 'cover',
                          display: 'block',
                        }}
                      />
                      <button
                        type="button"
                        aria-label={`Gỡ ảnh ${item.fileName}`}
                        onClick={() =>
                          setUploadedMedia((prev) => prev.filter((m) => m.key !== item.key))
                        }
                        style={{
                          position: 'absolute',
                          top: '4px',
                          right: '4px',
                          backgroundColor: 'rgba(14, 17, 28, 0.85)',
                          color: '#fff',
                          border: 'none',
                          borderRadius: '50%',
                          width: '22px',
                          height: '22px',
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          cursor: 'pointer',
                        }}
                      >
                        <CloseIcon size={12} />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: '8px',
                }}
              >
                <span
                  style={{ fontSize: '12.5px', fontWeight: 600, color: 'var(--text-secondary)' }}
                >
                  Nội dung chi tiết (Hỗ trợ Markdown GFM)
                  {threadType === 'TEXT' ? '' : ' (tùy chọn)'}
                </span>
                <div style={{ display: 'flex', gap: '4px' }}>
                  <button
                    type="button"
                    data-testid="submit-tab-write"
                    onClick={() => setEditorTab('write')}
                    className="btn-action"
                    style={{
                      fontSize: '12px',
                      padding: '4px 10px',
                      backgroundColor: editorTab === 'write' ? 'var(--bg-pill)' : 'transparent',
                      color: editorTab === 'write' ? 'var(--text-primary)' : 'var(--text-muted)',
                      fontWeight: editorTab === 'write' ? 600 : 500,
                    }}
                  >
                    Soạn thảo
                  </button>
                  <button
                    type="button"
                    data-testid="submit-tab-preview"
                    onClick={() => setEditorTab('preview')}
                    className="btn-action"
                    style={{
                      fontSize: '12px',
                      padding: '4px 10px',
                      backgroundColor: editorTab === 'preview' ? 'var(--bg-pill)' : 'transparent',
                      color: editorTab === 'preview' ? 'var(--text-primary)' : 'var(--text-muted)',
                      fontWeight: editorTab === 'preview' ? 600 : 500,
                    }}
                  >
                    Xem trước
                  </button>
                </div>
              </div>

              {editorTab === 'write' ? (
                <textarea
                  name="contentText"
                  rows={6}
                  maxLength={40000}
                  value={contentText}
                  onChange={(e) => setContentText(e.target.value)}
                  placeholder="Trình bày chi tiết vấn đề, cấu hình hoặc ghi chú kỹ thuật (hỗ trợ **bold**, `code`, danh sách...)..."
                  className="input-field"
                  style={{ resize: 'vertical' }}
                />
              ) : (
                <div
                  data-testid="submit-markdown-preview"
                  style={{
                    minHeight: '148px',
                    padding: '12px 14px',
                    borderRadius: 'var(--radius-md)',
                    border: '1px solid var(--border-subtle)',
                    backgroundColor: 'var(--bg-subtle)',
                  }}
                >
                  {contentText.trim() ? (
                    <MarkdownContent content={contentText} />
                  ) : (
                    <span style={{ fontSize: '13px', color: 'var(--text-muted)' }}>
                      Chưa có nội dung để xem trước.
                    </span>
                  )}
                </div>
              )}
            </div>

            {errorMsg && (
              <div
                role="alert"
                style={{
                  padding: '10px 12px',
                  borderRadius: 'var(--radius-md)',
                  border: '1px solid var(--color-danger)',
                  color: 'var(--color-danger)',
                  fontSize: '13px',
                }}
              >
                {errorMsg}
              </div>
            )}

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
              <Link
                href={selectedSlug ? `/s/${selectedSlug}` : '/'}
                className="btn-ghost"
                style={{ textDecoration: 'none' }}
              >
                Hủy
              </Link>
              <button
                type="submit"
                disabled={submitting || uploadingCount > 0}
                className="btn-primary"
              >
                {submitting ? 'Đang xuất bản...' : 'Đăng bài viết'}
              </button>
            </div>
          </form>
        )}
      </div>
    </AppShell>
  );
}

export default function SubmitPage() {
  return (
    <Suspense
      fallback={
        <AppShell layoutMode="focused">
          <div style={{ padding: '40px 0', color: 'var(--text-muted)', fontSize: '13px' }}>
            Đang khởi tạo trình soạn thảo...
          </div>
        </AppShell>
      }
    >
      <SubmitComposerContent />
    </Suspense>
  );
}
