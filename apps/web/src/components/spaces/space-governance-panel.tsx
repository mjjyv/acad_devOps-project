'use client';

import type {
  Space,
  SpaceBan,
  SpaceJoinRequest,
  SpaceMemberItem,
  SpaceStatus,
  SpaceVisibilityMode,
  ThreadType,
} from '@acad/contracts';
import { type ChangeEvent, type FormEvent, useCallback, useEffect, useState } from 'react';
import { extractApiErrorMessage } from '@/lib/api/client';
import { CommunityApi, resolveRenderableMediaUrl } from '@/lib/api/community';
import { useUI } from '@/lib/store/ui-context';
import { CloseIcon } from '../ui/icons';

interface SpaceGovernancePanelProps {
  open: boolean;
  space: Space;
  isCreatorOrAdmin: boolean;
  onClose: () => void;
  onUpdated: (updated: Space) => void;
}

type GovTab = 'settings' | 'members' | 'requests' | 'bans';

export function SpaceGovernancePanel({
  open,
  space,
  isCreatorOrAdmin,
  onClose,
  onUpdated,
}: SpaceGovernancePanelProps) {
  const { showToast } = useUI();
  const [activeTab, setActiveTab] = useState<GovTab>('settings');

  // Settings form state
  const [name, setName] = useState(space.name);
  const [topic, setTopic] = useState(space.topic);
  const [description, setDescription] = useState(space.description ?? '');
  const [iconUrl, setIconUrl] = useState<string | null>(space.iconUrl ?? null);
  const [bannerUrl, setBannerUrl] = useState<string | null>(space.bannerUrl ?? null);
  const [visibilityMode, setVisibilityMode] = useState<SpaceVisibilityMode>(
    space.visibilityMode ?? (space.isPrivate ? 'PRIVATE' : 'PUBLIC'),
  );
  const [status, setStatus] = useState<SpaceStatus>(space.status ?? 'ACTIVE');
  const [requireFlair, setRequireFlair] = useState(Boolean(space.requireFlair));
  const [allowedTypes, setAllowedTypes] = useState<ThreadType[]>(
    space.allowedThreadTypes ?? ['TEXT', 'LINK', 'MEDIA'],
  );
  const [minKarma, setMinKarma] = useState(String(space.minKarmaToPost ?? 0));
  const [minAgeDays, setMinAgeDaysToPost] = useState(String(space.minAccountAgeDaysToPost ?? 0));
  const [bannedKeywordsText, setBannedKeywordsText] = useState(
    (space.bannedKeywords ?? []).join(', '),
  );
  const [joinQuestionsText, setJoinQuestionsText] = useState(
    (space.joinQuestions ?? []).join('\n'),
  );
  const [rules, setRules] = useState(space.rules ?? []);
  const [newRuleTitle, setNewRuleTitle] = useState('');
  const [newRuleDesc, setNewRuleDesc] = useState('');
  const [savingSettings, setSavingSettings] = useState(false);
  const [uploadingAsset, setUploadingAsset] = useState<'icon' | 'banner' | null>(null);

  // Governance data
  const [members, setMembers] = useState<SpaceMemberItem[]>([]);
  const [requests, setRequests] = useState<SpaceJoinRequest[]>([]);
  const [bans, setBans] = useState<SpaceBan[]>([]);
  const [loadingSubTab, setLoadingSubTab] = useState(false);

  // Ban inline action state
  const [banTargetId, setBanTargetId] = useState('');
  const [banType, setBanType] = useState<'BANNED' | 'MUTED'>('MUTED');
  const [banReason, setBanReason] = useState('');
  const [banDays, setBanDays] = useState('');

  useEffect(() => {
    setName(space.name);
    setTopic(space.topic);
    setDescription(space.description ?? '');
    setIconUrl(space.iconUrl ?? null);
    setBannerUrl(space.bannerUrl ?? null);
    setVisibilityMode(space.visibilityMode ?? (space.isPrivate ? 'PRIVATE' : 'PUBLIC'));
    setStatus(space.status ?? 'ACTIVE');
    setRequireFlair(Boolean(space.requireFlair));
    setAllowedTypes(space.allowedThreadTypes ?? ['TEXT', 'LINK', 'MEDIA']);
    setMinKarma(String(space.minKarmaToPost ?? 0));
    setMinAgeDaysToPost(String(space.minAccountAgeDaysToPost ?? 0));
    setBannedKeywordsText((space.bannedKeywords ?? []).join(', '));
    setJoinQuestionsText((space.joinQuestions ?? []).join('\n'));
    setRules(space.rules ?? []);
  }, [space]);

  const loadGovernanceLists = useCallback(async () => {
    try {
      setLoadingSubTab(true);
      const [m, r, b] = await Promise.all([
        CommunityApi.getSpaceMembers(space.slug),
        CommunityApi.getJoinRequests(space.slug),
        CommunityApi.getSpaceBans(space.slug),
      ]);
      setMembers(m);
      setRequests(r);
      setBans(b);
    } catch (err) {
      showToast(extractApiErrorMessage(err, 'Không thể tải dữ liệu điều phối'), 'error');
    } finally {
      setLoadingSubTab(false);
    }
  }, [space.slug, showToast]);

  useEffect(() => {
    if (open && activeTab !== 'settings') {
      void loadGovernanceLists();
    }
  }, [open, activeTab, loadGovernanceLists]);

  if (!open) return null;

  const handleAssetUpload = async (target: 'icon' | 'banner', e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      setUploadingAsset(target);
      const res = await CommunityApi.uploadMediaFile(file);
      if (target === 'icon') {
        setIconUrl(res.publicUrl);
      } else {
        setBannerUrl(res.publicUrl);
      }
      showToast(
        target === 'icon' ? 'Đã tải ảnh đại diện Space' : 'Đã tải ảnh bìa Space',
        'success',
      );
    } catch (err) {
      showToast(extractApiErrorMessage(err, 'Tải ảnh thất bại'), 'error');
    } finally {
      setUploadingAsset(null);
    }
  };

  const toggleAllowedType = (t: ThreadType) => {
    setAllowedTypes((prev) => {
      if (prev.includes(t)) {
        if (prev.length === 1) return prev; // require at least 1
        return prev.filter((item) => item !== t);
      }
      return [...prev, t];
    });
  };

  const handleAddRule = () => {
    if (!newRuleTitle.trim()) return;
    setRules((prev) => [...prev, { title: newRuleTitle.trim(), description: newRuleDesc.trim() }]);
    setNewRuleTitle('');
    setNewRuleDesc('');
  };

  const handleSaveSettings = async (e: FormEvent) => {
    e.preventDefault();
    try {
      setSavingSettings(true);
      const keywords = bannedKeywordsText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const questions = joinQuestionsText
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 5);

      const updated = await CommunityApi.updateSpace(space.slug, {
        name: name.trim(),
        topic: topic.trim(),
        description: description.trim() || null,
        iconUrl,
        bannerUrl,
        requireFlair,
        allowedThreadTypes: allowedTypes,
        minKarmaToPost: Math.max(0, Number.parseInt(minKarma, 10) || 0),
        minAccountAgeDaysToPost: Math.max(0, Number.parseInt(minAgeDays, 10) || 0),
        bannedKeywords: keywords,
        joinQuestions: questions,
        rules,
        ...(isCreatorOrAdmin ? { visibilityMode, status } : {}),
      });
      onUpdated(updated);
      showToast('Đã cập nhật cấu hình không gian', 'success');
    } catch (err) {
      showToast(extractApiErrorMessage(err, 'Không thể lưu cấu hình không gian'), 'error');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleRoleChange = async (userId: string, role: 'MEMBER' | 'MODERATOR') => {
    try {
      await CommunityApi.setSpaceMemberRole(space.slug, userId, role);
      showToast('Đã cập nhật vai trò thành viên', 'success');
      await loadGovernanceLists();
    } catch (err) {
      showToast(extractApiErrorMessage(err, 'Không thể cập nhật vai trò'), 'error');
    }
  };

  const handleTransferOwnership = async (newCreatorId: string, username: string) => {
    try {
      await CommunityApi.transferSpaceOwnership(space.slug, newCreatorId);
      showToast(`Đã chuyển nhượng quyền sở hữu s/${space.slug} cho u/${username}`, 'success');
      await loadGovernanceLists();
      const refreshed = await CommunityApi.getSpaceBySlug(space.slug);
      onUpdated(refreshed);
    } catch (err) {
      showToast(extractApiErrorMessage(err, 'Chuyển nhượng thất bại'), 'error');
    }
  };

  const handleReviewRequest = async (requestId: string, decision: 'APPROVED' | 'REJECTED') => {
    try {
      await CommunityApi.reviewJoinRequest(space.slug, requestId, decision);
      showToast(decision === 'APPROVED' ? 'Đã duyệt thành viên' : 'Đã từ chối đơn', 'success');
      await loadGovernanceLists();
    } catch (err) {
      showToast(extractApiErrorMessage(err, 'Xử lý đơn thất bại'), 'error');
    }
  };

  const handleBanSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!banTargetId) return;
    try {
      const days = banDays.trim() ? Number.parseInt(banDays, 10) : null;
      await CommunityApi.banSpaceMember(space.slug, {
        userId: banTargetId,
        banType,
        reason: banReason.trim(),
        durationDays: days && days > 0 ? days : null,
      });
      showToast(`Đã áp dụng ${banType} cho thành viên`, 'success');
      setBanTargetId('');
      setBanReason('');
      setBanDays('');
      await loadGovernanceLists();
    } catch (err) {
      showToast(extractApiErrorMessage(err, 'Không thể áp dụng lệnh cấm/tắt tiếng'), 'error');
    }
  };

  const handleUnban = async (userId: string) => {
    try {
      await CommunityApi.unbanSpaceMember(space.slug, userId);
      showToast('Đã gỡ lệnh cấm/tắt tiếng', 'info');
      await loadGovernanceLists();
    } catch (err) {
      showToast(extractApiErrorMessage(err, 'Gỡ lệnh thất bại'), 'error');
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Cài đặt và Điều phối Không gian"
      data-testid="space-governance-modal"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 110,
        backgroundColor: 'rgba(14, 17, 28, 0.78)',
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
          maxWidth: '720px',
          maxHeight: '88vh',
          overflowY: 'auto',
          display: 'flex',
          flexDirection: 'column',
          gap: '14px',
          padding: '20px',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div>
            <h2 style={{ fontSize: '18px', fontWeight: 700 }}>
              Quản trị & Điều phối s/{space.slug}
            </h2>
            <p style={{ fontSize: '12px', color: 'var(--text-secondary)', marginTop: '2px' }}>
              Cấu hình nội quy, quyền truy cập, kiểm duyệt thành viên và danh sách từ khóa
            </p>
          </div>
          <button
            type="button"
            aria-label="Đóng"
            onClick={onClose}
            className="btn-ghost"
            style={{ padding: '6px' }}
          >
            <CloseIcon size={16} />
          </button>
        </div>

        {/* Sub-tabs */}
        <div
          style={{
            display: 'flex',
            gap: '6px',
            flexWrap: 'wrap',
            borderBottom: '1px solid var(--border-subtle)',
            paddingBottom: '10px',
          }}
        >
          {(
            [
              { id: 'settings', label: 'Cài đặt & Gatekeeping' },
              { id: 'members', label: 'Thành viên & Mod' },
              { id: 'requests', label: 'Đơn xin gia nhập' },
              { id: 'bans', label: 'Cấm & Tắt tiếng' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              data-testid={`gov-tab-${t.id}`}
              className={activeTab === t.id ? 'btn-primary' : 'btn-ghost'}
              onClick={() => setActiveTab(t.id)}
              style={{ fontSize: '12.5px', padding: '5px 12px' }}
            >
              {t.label}
            </button>
          ))}
        </div>

        {activeTab === 'settings' && (
          <form
            onSubmit={handleSaveSettings}
            style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}
          >
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                gap: '10px',
              }}
            >
              <label
                style={{ display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '12.5px' }}
              >
                <span>Tên hiển thị Space</span>
                <input
                  className="input-field"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                />
              </label>
              <label
                style={{ display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '12.5px' }}
              >
                <span>Chủ đề</span>
                <input
                  className="input-field"
                  value={topic}
                  onChange={(e) => setTopic(e.target.value)}
                  required
                />
              </label>
            </div>

            <label
              style={{ display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '12.5px' }}
            >
              <span>Mô tả không gian</span>
              <textarea
                className="input-field"
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </label>

            {/* Avatar & Banner Upload */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                gap: '10px',
              }}
            >
              <div
                style={{
                  padding: '10px',
                  borderRadius: 'var(--radius-md)',
                  border: '1px solid var(--border-subtle)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '8px',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  {iconUrl ? (
                    <img
                      src={resolveRenderableMediaUrl(iconUrl)}
                      alt="Space icon"
                      style={{
                        width: '36px',
                        height: '36px',
                        borderRadius: '50%',
                        objectFit: 'cover',
                      }}
                    />
                  ) : (
                    <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                      Chưa có Avatar
                    </span>
                  )}
                </div>
                <label
                  className="btn-ghost"
                  style={{ cursor: 'pointer', fontSize: '11.5px', padding: '4px 10px' }}
                >
                  {uploadingAsset === 'icon' ? 'Đang tải...' : 'Đổi Avatar'}
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    style={{ display: 'none' }}
                    onChange={(e) => void handleAssetUpload('icon', e)}
                  />
                </label>
              </div>
              <div
                style={{
                  padding: '10px',
                  borderRadius: 'var(--radius-md)',
                  border: '1px solid var(--border-subtle)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '8px',
                }}
              >
                <div style={{ minWidth: 0 }}>
                  {bannerUrl ? (
                    <img
                      src={resolveRenderableMediaUrl(bannerUrl)}
                      alt="Space banner"
                      style={{
                        width: '90px',
                        height: '36px',
                        borderRadius: '6px',
                        objectFit: 'cover',
                      }}
                    />
                  ) : (
                    <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                      Chưa có Banner
                    </span>
                  )}
                </div>
                <label
                  className="btn-ghost"
                  style={{ cursor: 'pointer', fontSize: '11.5px', padding: '4px 10px' }}
                >
                  {uploadingAsset === 'banner' ? 'Đang tải...' : 'Đổi Banner'}
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    style={{ display: 'none' }}
                    onChange={(e) => void handleAssetUpload('banner', e)}
                  />
                </label>
              </div>
            </div>

            {isCreatorOrAdmin && (
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                  gap: '10px',
                }}
              >
                <label
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '4px',
                    fontSize: '12.5px',
                  }}
                >
                  <span>Quyền truy cập (Visibility)</span>
                  <select
                    data-testid="gov-visibility-select"
                    className="input-field"
                    value={visibilityMode}
                    onChange={(e) => setVisibilityMode(e.target.value as SpaceVisibilityMode)}
                  >
                    <option value="PUBLIC">PUBLIC (Công khai)</option>
                    <option value="RESTRICTED">RESTRICTED (Hạn chế người đăng)</option>
                    <option value="PRIVATE">PRIVATE (Riêng tư)</option>
                  </select>
                </label>
                <label
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '4px',
                    fontSize: '12.5px',
                  }}
                >
                  <span>Trạng thái không gian</span>
                  <select
                    data-testid="gov-status-select"
                    className="input-field"
                    value={status}
                    onChange={(e) => setStatus(e.target.value as SpaceStatus)}
                  >
                    <option value="ACTIVE">ACTIVE (Đang hoạt động)</option>
                    <option value="ARCHIVED">ARCHIVED (Lưu trữ - Chỉ đọc)</option>
                  </select>
                </label>
              </div>
            )}

            {/* Gatekeeping */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
                gap: '10px',
              }}
            >
              <label
                style={{ display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '12.5px' }}
              >
                <span>Karma tối thiểu để đăng bài</span>
                <input
                  data-testid="gov-min-karma-input"
                  type="number"
                  min={0}
                  className="input-field"
                  value={minKarma}
                  onChange={(e) => setMinKarma(e.target.value)}
                />
              </label>
              <label
                style={{ display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '12.5px' }}
              >
                <span>Tuổi tài khoản tối thiểu (ngày)</span>
                <input
                  type="number"
                  min={0}
                  className="input-field"
                  value={minAgeDays}
                  onChange={(e) => setMinAgeDaysToPost(e.target.value)}
                />
              </label>
            </div>

            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                gap: '14px',
                alignItems: 'center',
                fontSize: '12.5px',
              }}
            >
              <label style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <input
                  data-testid="gov-require-flair-checkbox"
                  type="checkbox"
                  checked={requireFlair}
                  onChange={(e) => setRequireFlair(e.target.checked)}
                />
                <span>Bắt buộc gắn Flair khi đăng bài</span>
              </label>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <span>Loại bài cho phép:</span>
                {(['TEXT', 'LINK', 'MEDIA'] as const).map((t) => (
                  <label key={t} style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                    <input
                      type="checkbox"
                      checked={allowedTypes.includes(t)}
                      onChange={() => toggleAllowedType(t)}
                    />
                    <span>{t}</span>
                  </label>
                ))}
              </div>
            </div>

            <label
              style={{ display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '12.5px' }}
            >
              <span>Từ khóa bị chặn khi đăng bài (phân tách bằng dấu phẩy)</span>
              <input
                data-testid="gov-banned-keywords-input"
                className="input-field"
                value={bannedKeywordsText}
                onChange={(e) => setBannedKeywordsText(e.target.value)}
                placeholder="vd: casino, crypto-scam, spam"
              />
            </label>

            <label
              style={{ display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '12.5px' }}
            >
              <span>Câu hỏi xét duyệt gia nhập (mỗi dòng 1 câu, tối đa 5)</span>
              <textarea
                className="input-field"
                rows={2}
                value={joinQuestionsText}
                onChange={(e) => setJoinQuestionsText(e.target.value)}
                placeholder="Kinh nghiệm DevOps/SRE của bạn?"
              />
            </label>

            {/* Rules editor */}
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: '6px',
                borderTop: '1px solid var(--border-subtle)',
                paddingTop: '10px',
              }}
            >
              <span style={{ fontSize: '12.5px', fontWeight: 600 }}>
                Nội quy cộng đồng ({rules.length})
              </span>
              {rules.map((r, idx) => (
                <div
                  key={`${r.title}-${r.description}`}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '8px',
                    padding: '6px 10px',
                    borderRadius: 'var(--radius-sm)',
                    backgroundColor: 'var(--bg-subtle)',
                    fontSize: '12px',
                  }}
                >
                  <span>
                    <strong>
                      {idx + 1}. {r.title}:
                    </strong>{' '}
                    {r.description}
                  </span>
                  <button
                    type="button"
                    className="btn-ghost"
                    style={{ padding: '2px 8px', fontSize: '11px', color: 'var(--color-danger)' }}
                    onClick={() => setRules((prev) => prev.filter((_, i) => i !== idx))}
                  >
                    Xóa
                  </button>
                </div>
              ))}
              <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                <input
                  className="input-field"
                  style={{ flex: 1, minWidth: '150px' }}
                  placeholder="Tiêu đề nội quy..."
                  value={newRuleTitle}
                  onChange={(e) => setNewRuleTitle(e.target.value)}
                />
                <input
                  className="input-field"
                  style={{ flex: 2, minWidth: '200px' }}
                  placeholder="Mô tả chi tiết..."
                  value={newRuleDesc}
                  onChange={(e) => setNewRuleDesc(e.target.value)}
                />
                <button type="button" className="btn-ghost" onClick={handleAddRule}>
                  + Thêm nội quy
                </button>
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
              <button type="button" className="btn-ghost" onClick={onClose}>
                Đóng
              </button>
              <button
                type="submit"
                data-testid="gov-save-settings-btn"
                disabled={savingSettings}
                className="btn-primary"
              >
                {savingSettings ? 'Đang lưu...' : 'Lưu cấu hình Space'}
              </button>
            </div>
          </form>
        )}

        {activeTab === 'members' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {loadingSubTab ? (
              <p style={{ fontSize: '13px', color: 'var(--text-muted)' }}>
                Đang tải danh sách thành viên...
              </p>
            ) : (
              members.map((m) => (
                <div
                  key={m.userId}
                  data-testid={`gov-member-${m.username}`}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '8px 12px',
                    borderRadius: 'var(--radius-md)',
                    border: '1px solid var(--border-subtle)',
                    gap: '10px',
                    flexWrap: 'wrap',
                  }}
                >
                  <div>
                    <strong style={{ fontSize: '13px' }}>u/{m.username}</strong>{' '}
                    <span className="btn-pill" style={{ fontSize: '11px', marginLeft: '6px' }}>
                      {m.role}
                    </span>
                  </div>
                  <div style={{ display: 'flex', gap: '6px' }}>
                    {isCreatorOrAdmin && m.role !== 'CREATOR' && (
                      <>
                        <button
                          type="button"
                          className="btn-ghost"
                          style={{ fontSize: '11.5px', padding: '4px 8px' }}
                          onClick={() =>
                            void handleRoleChange(
                              m.userId,
                              m.role === 'MODERATOR' ? 'MEMBER' : 'MODERATOR',
                            )
                          }
                        >
                          {m.role === 'MODERATOR' ? 'Gỡ Mod' : 'Bổ nhiệm Mod'}
                        </button>
                        <button
                          type="button"
                          className="btn-ghost"
                          style={{ fontSize: '11.5px', padding: '4px 8px' }}
                          onClick={() => void handleTransferOwnership(m.userId, m.username)}
                        >
                          Chuyển quyền sở hữu
                        </button>
                      </>
                    )}
                    {m.role !== 'CREATOR' && (
                      <button
                        type="button"
                        className="btn-ghost"
                        style={{
                          fontSize: '11.5px',
                          padding: '4px 8px',
                          color: 'var(--color-danger)',
                        }}
                        onClick={() => {
                          setBanTargetId(m.userId);
                          setActiveTab('bans');
                        }}
                      >
                        Mute / Ban
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {activeTab === 'requests' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {loadingSubTab ? (
              <p style={{ fontSize: '13px', color: 'var(--text-muted)' }}>
                Đang tải đơn xin gia nhập...
              </p>
            ) : requests.length === 0 ? (
              <p style={{ fontSize: '13px', color: 'var(--text-muted)' }}>
                Không có đơn xin gia nhập nào đang chờ.
              </p>
            ) : (
              requests.map((req) => (
                <div
                  key={req.id}
                  data-testid={`gov-join-request-${req.username}`}
                  style={{
                    padding: '10px 12px',
                    borderRadius: 'var(--radius-md)',
                    border: '1px solid var(--border-subtle)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '8px',
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                    }}
                  >
                    <strong>u/{req.username}</strong>
                    <div style={{ display: 'flex', gap: '6px' }}>
                      <button
                        type="button"
                        data-testid={`approve-join-req-${req.username}`}
                        className="btn-primary"
                        style={{ fontSize: '12px', padding: '4px 10px' }}
                        onClick={() => void handleReviewRequest(req.id, 'APPROVED')}
                      >
                        Duyệt
                      </button>
                      <button
                        type="button"
                        className="btn-ghost"
                        style={{
                          fontSize: '12px',
                          padding: '4px 8px',
                          color: 'var(--color-danger)',
                        }}
                        onClick={() => void handleReviewRequest(req.id, 'REJECTED')}
                      >
                        Từ chối
                      </button>
                    </div>
                  </div>
                  {req.answers.length > 0 && (
                    <div style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>
                      Trả lời: {req.answers.join(' | ')}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        )}

        {activeTab === 'bans' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <form
              onSubmit={handleBanSubmit}
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                gap: '8px',
                padding: '10px',
                borderRadius: 'var(--radius-md)',
                backgroundColor: 'var(--bg-subtle)',
              }}
            >
              <select
                data-testid="gov-ban-user-select"
                className="input-field"
                style={{ flex: 2, minWidth: '160px' }}
                value={banTargetId}
                onChange={(e) => setBanTargetId(e.target.value)}
                required
              >
                <option value="">-- Chọn thành viên --</option>
                {members
                  .filter((m) => m.role !== 'CREATOR')
                  .map((m) => (
                    <option key={m.userId} value={m.userId}>
                      u/{m.username}
                    </option>
                  ))}
              </select>
              <select
                data-testid="gov-ban-type-select"
                className="input-field"
                style={{ flex: 1, minWidth: '120px' }}
                value={banType}
                onChange={(e) => setBanType(e.target.value as 'BANNED' | 'MUTED')}
              >
                <option value="MUTED">MUTED (Cấm đăng/comment)</option>
                <option value="BANNED">BANNED (Đuổi & Cấm vào)</option>
              </select>
              <input
                type="number"
                min={1}
                placeholder="Số ngày (trống=vĩnh viễn)"
                className="input-field"
                style={{ width: '160px' }}
                value={banDays}
                onChange={(e) => setBanDays(e.target.value)}
              />
              <input
                data-testid="gov-ban-reason-input"
                type="text"
                placeholder="Lý do..."
                className="input-field"
                style={{ flex: 2, minWidth: '160px' }}
                value={banReason}
                onChange={(e) => setBanReason(e.target.value)}
              />
              <button type="submit" data-testid="gov-ban-submit-btn" className="btn-primary">
                Áp dụng
              </button>
            </form>

            {bans.length === 0 ? (
              <p style={{ fontSize: '12.5px', color: 'var(--text-muted)' }}>
                Chưa có thành viên nào bị cấm hoặc tắt tiếng.
              </p>
            ) : (
              bans.map((b) => (
                <div
                  key={b.id}
                  data-testid={`gov-ban-row-${b.username}`}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '8px 12px',
                    borderRadius: 'var(--radius-md)',
                    border: '1px solid var(--border-subtle)',
                  }}
                >
                  <div>
                    <strong>u/{b.username}</strong> —{' '}
                    <span style={{ color: 'var(--color-danger)', fontWeight: 700 }}>
                      {b.banType}
                    </span>
                    {b.reason && (
                      <span style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>
                        {' '}
                        · {b.reason}
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    className="btn-ghost"
                    style={{ fontSize: '12px', padding: '4px 8px' }}
                    onClick={() => void handleUnban(b.userId)}
                  >
                    Gỡ lệnh
                  </button>
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </div>
  );
}
