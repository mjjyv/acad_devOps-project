'use client';

import type { FlatCommentItem, VoteDirection } from '@acad/contracts';
import Link from 'next/link';
import { type FormEvent, useState } from 'react';
import { extractApiErrorMessage } from '@/lib/api/client';
import { CommunityApi } from '@/lib/api/community';
import { useAuth } from '@/lib/auth/auth-context';
import { useUI } from '@/lib/store/ui-context';
import { ArrowDownIcon, ArrowUpIcon, FlagIcon } from '../ui/icons';
import { MarkdownContent } from '../ui/markdown-content';

interface CommentNodeProps {
  comment: FlatCommentItem;
  isThreadLocked: boolean;
  isCollapsed: boolean;
  onToggleCollapse: (path: string) => void;
  onReplySubmitted: () => Promise<void>;
  onDeleted: () => Promise<void>;
  onOpenReport: (commentId: string) => void;
}

function getCommentText(comment: FlatCommentItem): string {
  const raw = comment.contentAst?.text;
  return typeof raw === 'string' ? raw : '';
}

export function CommentNode({
  comment,
  isThreadLocked,
  isCollapsed,
  onToggleCollapse,
  onReplySubmitted,
  onDeleted,
  onOpenReport,
}: CommentNodeProps) {
  const { user, requireAuth } = useAuth();
  const { showToast } = useUI();

  const [netScore, setNetScore] = useState(comment.netScore);
  const [userVote, setUserVote] = useState(comment.userVote);
  const [busyVote, setBusyVote] = useState(false);

  const [replyOpen, setReplyOpen] = useState(false);
  const [replyText, setReplyText] = useState('');
  const [submittingReply, setSubmittingReply] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const isOwnComment = Boolean(user && user.id === comment.author.id);
  const indentPx = Math.max(0, Math.min(comment.depth, 8) - 1) * 18;
  const isRoot = comment.depth === 1;
  const textContent = getCommentText(comment);

  const handleVote = (direction: VoteDirection) => {
    requireAuth(async () => {
      if (busyVote) return;
      try {
        setBusyVote(true);
        const res = await CommunityApi.voteComment(comment.id, direction);
        setNetScore(res.netScore);
        setUserVote(res.userVote);
      } catch (err) {
        showToast(extractApiErrorMessage(err, 'Không thể biểu quyết bình luận'), 'error');
      } finally {
        setBusyVote(false);
      }
    }, 'Đăng nhập để biểu quyết bình luận');
  };

  const handleReplySubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!replyText.trim()) return;
    try {
      setSubmittingReply(true);
      await CommunityApi.createComment(comment.threadId, replyText.trim(), comment.id);
      setReplyText('');
      setReplyOpen(false);
      await onReplySubmitted();
      showToast('Đã đăng phản hồi', 'success');
    } catch (err) {
      showToast(extractApiErrorMessage(err, 'Không thể gửi phản hồi'), 'error');
    } finally {
      setSubmittingReply(false);
    }
  };

  const handleDelete = async () => {
    try {
      setDeleting(true);
      await CommunityApi.deleteComment(comment.id);
      await onDeleted();
      showToast('Đã xóa mềm bình luận', 'success');
    } catch (err) {
      showToast(extractApiErrorMessage(err, 'Không thể xóa bình luận'), 'error');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div
      data-testid={`comment-node-${comment.id}`}
      data-depth={comment.depth}
      className={
        isRoot ? 'comment-root-node comment-thread-row' : 'comment-thread-row comment-thread-line'
      }
      style={{
        marginLeft: `${indentPx}px`,
        paddingBottom: '6px',
      }}
    >
      {/* Header row */}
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
        <button
          type="button"
          onClick={() => onToggleCollapse(comment.path)}
          aria-label={isCollapsed ? 'Mở rộng nhánh bình luận' : 'Thu gọn nhánh bình luận'}
          className="btn-action"
          style={{
            padding: '1px 5px',
            fontSize: '11.5px',
            fontFamily: 'var(--font-mono)',
            color: 'var(--text-muted)',
          }}
        >
          {isCollapsed ? '[+ mở nhánh]' : '[−]'}
        </button>

        {comment.isDeleted ? (
          <span style={{ color: 'var(--text-muted)', fontStyle: 'italic' }}>[đã xóa]</span>
        ) : (
          <Link
            href={`/u/${comment.author.username}`}
            style={{ fontWeight: 600, color: 'var(--text-primary)', textDecoration: 'none' }}
          >
            u/{comment.author.username}
          </Link>
        )}

        <span>·</span>
        <span style={{ fontSize: '11.5px', color: 'var(--text-muted)' }}>Tầng {comment.depth}</span>

        {(comment.depth >= 8 || comment.isCappedAtMaxDepth) && (
          <span
            style={{
              padding: '1px 7px',
              borderRadius: 'var(--radius-full)',
              backgroundColor: 'var(--color-brand-tint)',
              color: 'var(--color-brand-secondary)',
              fontSize: '11px',
              fontWeight: 600,
            }}
          >
            Flat Reply (Bậc 8)
            {comment.parentAuthorUsername ? ` → @${comment.parentAuthorUsername}` : ''}
          </span>
        )}

        <span>·</span>
        <span style={{ fontSize: '11.5px', color: 'var(--text-muted)' }}>
          {new Date(comment.createdAt).toLocaleString()}
        </span>
      </div>

      {/* Body */}
      {!isCollapsed && (
        <>
          {comment.isDeleted ? (
            <p style={{ fontSize: '13.5px', color: 'var(--text-muted)', fontStyle: 'italic' }}>
              [Bình luận đã bị tác giả xóa]
            </p>
          ) : (
            <MarkdownContent content={textContent} />
          )}

          {/* Monochrome Action bar */}
          {!comment.isDeleted && (
            <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '4px' }}>
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: '1px' }}>
                <button
                  type="button"
                  disabled={busyVote}
                  onClick={() => handleVote(1)}
                  aria-label="Upvote bình luận"
                  className="btn-action"
                  style={{
                    padding: '3px 5px',
                    color: userVote === 1 ? 'var(--color-upvote)' : 'var(--text-muted)',
                  }}
                >
                  <ArrowUpIcon size={14} />
                </button>
                <span
                  data-testid={`comment-score-${comment.id}`}
                  style={{
                    fontSize: '12px',
                    fontWeight: 600,
                    minWidth: '16px',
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
                  aria-label="Downvote bình luận"
                  className="btn-action"
                  style={{
                    padding: '3px 5px',
                    color: userVote === -1 ? 'var(--color-downvote)' : 'var(--text-muted)',
                  }}
                >
                  <ArrowDownIcon size={14} />
                </button>
              </div>

              {!isThreadLocked && (
                <button
                  type="button"
                  onClick={() =>
                    requireAuth(
                      () => setReplyOpen((prev) => !prev),
                      'Đăng nhập để trả lời bình luận',
                    )
                  }
                  className="btn-action"
                  style={{ fontSize: '12px' }}
                >
                  {replyOpen ? 'Đóng trả lời' : 'Trả lời'}
                </button>
              )}

              {isOwnComment && (
                <button
                  type="button"
                  disabled={deleting}
                  onClick={() => void handleDelete()}
                  className="btn-action"
                  style={{ fontSize: '12px', color: 'var(--color-danger)' }}
                >
                  {deleting ? 'Đang xóa...' : 'Xóa'}
                </button>
              )}

              <button
                type="button"
                onClick={() =>
                  requireAuth(() => onOpenReport(comment.id), 'Đăng nhập để báo cáo bình luận')
                }
                className="btn-action"
                style={{ fontSize: '12px' }}
              >
                <FlagIcon size={12} />
                <span>Báo cáo</span>
              </button>
            </div>
          )}

          {/* Inline Reply Form */}
          {replyOpen && (
            <form
              onSubmit={handleReplySubmit}
              style={{
                marginTop: '6px',
                display: 'flex',
                flexDirection: 'column',
                gap: '8px',
                maxWidth: '580px',
              }}
            >
              <textarea
                required
                rows={2}
                value={replyText}
                onChange={(e) => setReplyText(e.target.value)}
                placeholder={`Phản hồi u/${comment.author.username}...`}
                className="input-field"
              />
              <div style={{ display: 'flex', gap: '8px' }}>
                <button
                  type="submit"
                  disabled={submittingReply}
                  className="btn-primary"
                  style={{ padding: '5px 12px', fontSize: '12px' }}
                >
                  {submittingReply ? 'Đang gửi...' : 'Gửi phản hồi'}
                </button>
                <button
                  type="button"
                  onClick={() => setReplyOpen(false)}
                  className="btn-ghost"
                  style={{ padding: '5px 12px', fontSize: '12px' }}
                >
                  Hủy
                </button>
              </div>
            </form>
          )}
        </>
      )}
    </div>
  );
}
