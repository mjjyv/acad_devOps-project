'use client';

import type { ThreadSummary, VoteDirection } from '@acad/contracts';
import Link from 'next/link';
import { useState } from 'react';
import { CommunityApi, resolveRenderableMediaUrl } from '@/lib/api/community';
import { useAuth } from '@/lib/auth/auth-context';
import { useUI } from '@/lib/store/ui-context';
import { ArrowDownIcon, ArrowUpIcon, BookmarkIcon, CommentIcon, ShareIcon } from '../ui/icons';
import { MarkdownContent } from '../ui/markdown-content';

export interface SpaceThreadModControls {
  canModerate: boolean;
  onPinToggle: (thread: ThreadSummary) => Promise<void>;
  onLockToggle: (thread: ThreadSummary) => Promise<void>;
  onDelete: (thread: ThreadSummary) => Promise<void>;
}

function formatLinkDomain(rawUrl: string): string {
  try {
    return new URL(rawUrl).hostname.replace(/^www\./, '');
  } catch {
    return rawUrl;
  }
}

export function PostCard({
  thread,
  modControls,
}: {
  thread: ThreadSummary;
  modControls?: SpaceThreadModControls | undefined;
}) {
  const { requireAuth } = useAuth();
  const { showToast } = useUI();
  const [netScore, setNetScore] = useState(thread.netScore);
  const [userVote, setUserVote] = useState(thread.userVote);
  const [isSaved, setIsSaved] = useState(thread.isSaved);
  const [busyVote, setBusyVote] = useState(false);

  const handleVote = (direction: VoteDirection) => {
    requireAuth(async () => {
      if (busyVote) return;
      try {
        setBusyVote(true);
        const res = await CommunityApi.voteThread(thread.id, direction);
        setNetScore(res.netScore);
        setUserVote(res.userVote);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Không thể gửi biểu quyết', 'error');
      } finally {
        setBusyVote(false);
      }
    }, 'Đăng nhập để tham gia biểu quyết bài viết');
  };

  const handleToggleSave = () => {
    requireAuth(async () => {
      try {
        const res = await CommunityApi.toggleSaveThread(thread.id);
        setIsSaved(res.isSaved);
        showToast(res.isSaved ? 'Đã lưu bài viết' : 'Đã bỏ lưu bài viết', 'success');
      } catch {
        showToast('Không thể cập nhật lưu bài viết', 'error');
      }
    }, 'Đăng nhập để lưu bài viết');
  };

  const handleShare = async () => {
    if (typeof window === 'undefined') return;
    const url = `${window.location.origin}/threads/${thread.id}`;
    try {
      await navigator.clipboard.writeText(url);
      showToast('Đã sao chép liên kết bài viết', 'success');
    } catch {
      showToast('Không thể sao chép liên kết', 'info');
    }
  };

  const mediaList = thread.mediaUrls ?? [];
  const hasSingleThumb = mediaList.length === 1;
  const hasMultiMedia = mediaList.length > 1;

  return (
    <article
      className="feed-stream-item"
      style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}
    >
      {/* 1. Editorial Metadata Eyebrow */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '7px',
          fontSize: '12.5px',
          color: 'var(--text-muted)',
        }}
      >
        <Link
          href={`/s/${thread.spaceSlug}`}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '6px',
            fontWeight: 600,
            color: 'var(--text-primary)',
            textDecoration: 'none',
          }}
        >
          <span
            aria-hidden="true"
            style={{
              width: '20px',
              height: '20px',
              borderRadius: '50%',
              backgroundColor: 'var(--bg-badge)',
              color: 'var(--color-brand-secondary)',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: '10px',
              fontWeight: 700,
            }}
          >
            s/
          </span>
          <span>s/{thread.spaceSlug}</span>
        </Link>
        <span>·</span>
        <Link
          href={`/u/${thread.authorUsername}`}
          style={{ color: 'var(--text-secondary)', textDecoration: 'none' }}
        >
          u/{thread.authorUsername}
        </Link>
        <span>·</span>
        <span>{new Date(thread.createdAt).toLocaleDateString()}</span>
        {thread.flair && (
          <span
            style={{
              padding: '1px 8px',
              borderRadius: 'var(--radius-full)',
              fontSize: '11px',
              fontWeight: 600,
              color: thread.flair.colorHex,
              backgroundColor: thread.flair.backgroundHex,
            }}
          >
            {thread.flair.name}
          </span>
        )}
        {thread.isPinned && (
          <span
            style={{
              padding: '1px 8px',
              borderRadius: 'var(--radius-full)',
              fontSize: '11px',
              fontWeight: 600,
              backgroundColor: 'var(--color-brand-tint)',
              color: 'var(--color-brand-secondary)',
            }}
          >
            Ghim
          </span>
        )}
      </div>

      {/* 2. Medium-style Asymmetric Editorial Row */}
      <div className="feed-post-row">
        <div
          style={{
            flex: 1,
            minWidth: 0,
            display: 'flex',
            flexDirection: 'column',
            gap: '6px',
          }}
        >
          <Link
            href={`/threads/${thread.id}`}
            style={{ textDecoration: 'none', color: 'var(--text-primary)' }}
          >
            <h2
              style={{
                fontSize: '18.5px',
                fontWeight: 700,
                lineHeight: 1.32,
                letterSpacing: '-0.015em',
              }}
            >
              {thread.title}
            </h2>
          </Link>

          {thread.contentSnippet && <MarkdownContent content={thread.contentSnippet} compact />}

          {thread.linkUrl && (
            <a
              href={thread.linkUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="feed-link-quote-card"
              style={{ marginTop: '4px' }}
            >
              <span
                style={{
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                  color: 'var(--text-primary)',
                  fontWeight: 500,
                }}
              >
                {thread.linkUrl}
              </span>
              <span
                style={{
                  flexShrink: 0,
                  fontSize: '11.5px',
                  color: 'var(--text-muted)',
                  fontWeight: 600,
                }}
              >
                {formatLinkDomain(thread.linkUrl)} ↗
              </span>
            </a>
          )}
        </div>

        {hasSingleThumb && mediaList[0] && (
          <Link href={`/threads/${thread.id}`} aria-label={thread.title} style={{ flexShrink: 0 }}>
            <img
              src={resolveRenderableMediaUrl(mediaList[0])}
              alt={thread.title}
              className="feed-post-thumb"
            />
          </Link>
        )}
      </div>

      {hasMultiMedia && (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
            gap: '8px',
            marginTop: '2px',
          }}
        >
          {mediaList.map((url) => (
            <Link key={url} href={`/threads/${thread.id}`}>
              <img
                src={resolveRenderableMediaUrl(url)}
                alt={thread.title}
                style={{
                  width: '100%',
                  height: '180px',
                  objectFit: 'cover',
                  borderRadius: '10px',
                  border: '1px solid var(--border-divider)',
                  display: 'block',
                }}
              />
            </Link>
          ))}
        </div>
      )}

      {/* 3. Monochrome Micro-Action Row */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '6px',
          paddingTop: '2px',
        }}
      >
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '1px' }}>
          <button
            type="button"
            disabled={busyVote}
            onClick={() => handleVote(1)}
            aria-label="Upvote bài viết"
            className="btn-action"
            style={{
              padding: '5px 6px',
              color: userVote === 1 ? 'var(--color-upvote)' : 'var(--text-muted)',
            }}
          >
            <ArrowUpIcon size={16} />
          </button>
          <span
            data-testid={`thread-score-${thread.id}`}
            style={{
              fontSize: '13px',
              fontWeight: 600,
              minWidth: '18px',
              textAlign: 'center',
              color:
                userVote === 1
                  ? 'var(--color-upvote)'
                  : userVote === -1
                    ? 'var(--color-downvote)'
                    : 'var(--text-secondary)',
            }}
          >
            {netScore}
          </span>
          <button
            type="button"
            disabled={busyVote}
            onClick={() => handleVote(-1)}
            aria-label="Downvote bài viết"
            className="btn-action"
            style={{
              padding: '5px 6px',
              color: userVote === -1 ? 'var(--color-downvote)' : 'var(--text-muted)',
            }}
          >
            <ArrowDownIcon size={16} />
          </button>
        </div>

        <Link href={`/threads/${thread.id}`} className="btn-action">
          <CommentIcon size={15} />
          <span>{thread.commentsCount} bình luận</span>
        </Link>

        <button
          type="button"
          onClick={handleToggleSave}
          className="btn-action"
          style={{
            color: isSaved ? 'var(--color-brand-secondary)' : 'var(--text-muted)',
          }}
        >
          <BookmarkIcon size={15} />
          <span>{isSaved ? 'Đã lưu' : 'Lưu'}</span>
        </button>

        <button type="button" onClick={() => void handleShare()} className="btn-action">
          <ShareIcon size={15} />
          <span>Chia sẻ</span>
        </button>

        {modControls?.canModerate && (
          <div
            style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', marginLeft: 'auto' }}
          >
            <button
              type="button"
              data-testid={`space-mod-pin-${thread.id}`}
              className="btn-action"
              style={{ fontSize: '12px' }}
              onClick={() => void modControls.onPinToggle(thread)}
            >
              {thread.isPinned ? 'Bỏ ghim' : 'Ghim'}
            </button>
            <button
              type="button"
              data-testid={`space-mod-lock-${thread.id}`}
              className="btn-action"
              style={{ fontSize: '12px' }}
              onClick={() => void modControls.onLockToggle(thread)}
            >
              {thread.isLocked ? 'Mở khóa' : 'Khóa'}
            </button>
            <button
              type="button"
              data-testid={`space-mod-delete-${thread.id}`}
              className="btn-action"
              style={{ fontSize: '12px', color: 'var(--color-danger)' }}
              onClick={() => void modControls.onDelete(thread)}
            >
              Xóa
            </button>
          </div>
        )}
      </div>
    </article>
  );
}
