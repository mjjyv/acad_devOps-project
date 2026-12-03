import { randomUUID } from 'node:crypto';
import { CursorManager } from '../voting/cursor-manager.js';
import { GravityDecayEngine } from '../voting/gravity-decay.js';
import { WilsonScoreEngine } from '../voting/wilson-score.js';
import {
  type CommentEntity,
  type CreateFlairRepoData,
  DuplicateFlairError,
  DuplicateSlugError,
  type FeedFilter,
  type ICommunityRepository,
  type SpaceBanEntity,
  type SpaceBanTypeDb,
  type SpaceEntity,
  type SpaceFlairEntity,
  type SpaceJoinRequestEntity,
  type SpaceJoinRequestStatusDb,
  type SpaceMemberItemEntity,
  type SpaceMembershipEntity,
  type SpaceMembershipRoleDb,
  type SpaceStatusDb,
  type SpaceTopicStats,
  type SpaceVisibilityModeDb,
  type ThreadCountersEntity,
  type ThreadEntity,
  type UserGateInfoEntity,
} from './community-repository.js';

/** High-speed isolated In-Memory Repository mirroring PostgreSQL 16 semantics for Unit Tests. */
export class InMemoryCommunityRepository implements ICommunityRepository {
  public readonly handlesCountersViaDbTriggers = false;

  private readonly spaces = new Map<string, SpaceEntity>();
  private readonly memberships = new Map<string, SpaceMembershipEntity>();
  private readonly flairs = new Map<string, SpaceFlairEntity>();
  private readonly threads = new Map<string, ThreadEntity>();
  private readonly comments = new Map<string, CommentEntity>();
  private readonly counters = new Map<string, ThreadCountersEntity>();
  private readonly threadVotes = new Map<string, number>();
  private readonly commentVotes = new Map<string, number>();
  private readonly savedThreads = new Set<string>();
  private readonly bans = new Map<string, SpaceBanEntity>();
  private readonly joinRequests = new Map<string, SpaceJoinRequestEntity>();
  private readonly userInfo = new Map<
    string,
    {
      username: string;
      avatarUrl: string | null;
      status: string;
      karmaScore?: number;
      createdAt?: string;
      role?: string;
    }
  >();

  public registerUserProfile(
    userId: string,
    username: string,
    status = 'ACTIVE',
    avatarUrl: string | null = null,
    extras?: { karmaScore?: number; createdAt?: string; role?: string },
  ): void {
    this.userInfo.set(userId, { username, avatarUrl, status, ...extras });
  }

  public async createSpace(data: {
    name: string;
    slug: string;
    topic?: string;
    description?: string | null;
    iconUrl?: string | null;
    bannerUrl?: string | null;
    rules?: Array<{ title: string; description: string }>;
    creatorId: string;
    isPrivate?: boolean;
    visibilityMode?: SpaceVisibilityModeDb;
  }): Promise<SpaceEntity> {
    const slugLower = data.slug.toLowerCase();
    for (const s of this.spaces.values()) {
      if (s.slug.toLowerCase() === slugLower) {
        throw new DuplicateSlugError(`Slug không gian "${data.slug}" đã được sử dụng`);
      }
    }

    const visibilityMode: SpaceVisibilityModeDb =
      data.visibilityMode ?? (data.isPrivate ? 'PRIVATE' : 'PUBLIC');
    const now = new Date().toISOString();
    const space: SpaceEntity = {
      id: randomUUID(),
      name: data.name,
      slug: slugLower,
      topic: data.topic || 'DevOps & SRE',
      description: data.description ?? null,
      iconUrl: data.iconUrl ?? null,
      bannerUrl: data.bannerUrl ?? null,
      rules: data.rules ?? [],
      isPrivate: visibilityMode === 'PRIVATE',
      visibilityMode,
      status: 'ACTIVE',
      requireFlair: false,
      allowedThreadTypes: ['TEXT', 'LINK', 'MEDIA'],
      minKarmaToPost: 0,
      minAccountAgeDaysToPost: 0,
      bannedKeywords: [],
      joinQuestions: [],
      creatorId: data.creatorId,
      memberCount: 1,
      threadCount: 0,
      createdAt: now,
      updatedAt: now,
    };
    this.spaces.set(space.id, space);
    this.memberships.set(`${space.id}:${data.creatorId}`, {
      spaceId: space.id,
      userId: data.creatorId,
      role: 'CREATOR',
      joinedAt: now,
    });
    return { ...space };
  }

  public async findSpaceBySlug(slug: string): Promise<SpaceEntity | null> {
    const target = slug.toLowerCase();
    for (const s of this.spaces.values()) {
      if (s.slug.toLowerCase() === target) return { ...s };
    }
    return null;
  }

  public async findSpaceById(id: string): Promise<SpaceEntity | null> {
    const s = this.spaces.get(id);
    return s ? { ...s } : null;
  }

  public async listSpaces(options?: {
    limit?: number;
    offset?: number;
    topic?: string;
    q?: string;
    joinedUserId?: string;
  }): Promise<SpaceEntity[]> {
    const limit = options?.limit ?? 20;
    const offset = options?.offset ?? 0;
    let items = Array.from(this.spaces.values());

    if (options?.joinedUserId) {
      const uid = options.joinedUserId;
      items = items.filter((s) => this.memberships.has(`${s.id}:${uid}`));
    }
    if (options?.topic?.trim()) {
      const targetTopic = options.topic.trim();
      items = items.filter((s) => s.topic === targetTopic);
    }
    if (options?.q?.trim()) {
      const q = options.q.trim().toLowerCase();
      items = items.filter(
        (s) =>
          s.name.toLowerCase().includes(q) ||
          s.slug.toLowerCase().includes(q) ||
          (s.description ?? '').toLowerCase().includes(q),
      );
    }

    return items
      .sort((a, b) => b.memberCount - a.memberCount)
      .slice(offset, offset + limit)
      .map((s) => ({ ...s }));
  }

  public async listSpaceTopics(): Promise<SpaceTopicStats[]> {
    const stats = new Map<string, SpaceTopicStats>();
    for (const s of this.spaces.values()) {
      if (s.isPrivate) continue;
      const existing = stats.get(s.topic) ?? {
        topic: s.topic,
        spacesCount: 0,
        totalMembers: 0,
      };
      existing.spacesCount += 1;
      existing.totalMembers += s.memberCount;
      stats.set(s.topic, existing);
    }
    return Array.from(stats.values()).sort((a, b) => b.totalMembers - a.totalMembers);
  }

  public async joinSpace(
    spaceId: string,
    userId: string,
    role: SpaceMembershipRoleDb = 'MEMBER',
  ): Promise<void> {
    const key = `${spaceId}:${userId}`;
    if (!this.memberships.has(key)) {
      this.memberships.set(key, {
        spaceId,
        userId,
        role,
        joinedAt: new Date().toISOString(),
      });
      const space = this.spaces.get(spaceId);
      if (space) space.memberCount += 1;
    }
  }

  public async leaveSpace(spaceId: string, userId: string): Promise<void> {
    const key = `${spaceId}:${userId}`;
    if (this.memberships.delete(key)) {
      const space = this.spaces.get(spaceId);
      if (space && space.memberCount > 0) space.memberCount -= 1;
    }
  }

  public async getMembership(
    spaceId: string,
    userId: string,
  ): Promise<SpaceMembershipEntity | null> {
    return this.memberships.get(`${spaceId}:${userId}`) ?? null;
  }

  public async updateSpace(
    spaceId: string,
    data: {
      name?: string | undefined;
      topic?: string | undefined;
      description?: string | null | undefined;
      iconUrl?: string | null | undefined;
      bannerUrl?: string | null | undefined;
      rules?: Array<{ title: string; description: string }> | undefined;
      isPrivate?: boolean | undefined;
      visibilityMode?: SpaceVisibilityModeDb | undefined;
      status?: SpaceStatusDb | undefined;
      requireFlair?: boolean | undefined;
      allowedThreadTypes?: Array<'TEXT' | 'LINK' | 'MEDIA'> | undefined;
      minKarmaToPost?: number | undefined;
      minAccountAgeDaysToPost?: number | undefined;
      bannedKeywords?: string[] | undefined;
      joinQuestions?: string[] | undefined;
    },
  ): Promise<SpaceEntity | null> {
    const s = this.spaces.get(spaceId);
    if (!s) return null;
    if (data.name !== undefined) s.name = data.name;
    if (data.topic !== undefined) s.topic = data.topic;
    if (data.description !== undefined) s.description = data.description;
    if (data.iconUrl !== undefined) s.iconUrl = data.iconUrl;
    if (data.bannerUrl !== undefined) s.bannerUrl = data.bannerUrl;
    if (data.rules !== undefined) s.rules = data.rules;
    if (data.visibilityMode !== undefined) {
      s.visibilityMode = data.visibilityMode;
      s.isPrivate = data.visibilityMode === 'PRIVATE';
    } else if (data.isPrivate !== undefined) {
      s.isPrivate = data.isPrivate;
      s.visibilityMode = data.isPrivate ? 'PRIVATE' : 'PUBLIC';
    }
    if (data.status !== undefined) s.status = data.status;
    if (data.requireFlair !== undefined) s.requireFlair = data.requireFlair;
    if (data.allowedThreadTypes !== undefined) s.allowedThreadTypes = data.allowedThreadTypes;
    if (data.minKarmaToPost !== undefined) s.minKarmaToPost = data.minKarmaToPost;
    if (data.minAccountAgeDaysToPost !== undefined) {
      s.minAccountAgeDaysToPost = data.minAccountAgeDaysToPost;
    }
    if (data.bannedKeywords !== undefined) s.bannedKeywords = data.bannedKeywords;
    if (data.joinQuestions !== undefined) s.joinQuestions = data.joinQuestions;
    s.updatedAt = new Date().toISOString();
    return { ...s };
  }

  public async countUserCreatedSpaces(userId: string): Promise<number> {
    let cnt = 0;
    for (const s of this.spaces.values()) {
      if (s.creatorId === userId) cnt += 1;
    }
    return cnt;
  }

  public async getUserGateInfo(userId: string): Promise<UserGateInfoEntity | null> {
    const info = this.userInfo.get(userId);
    if (!info) {
      return {
        id: userId,
        username: `user_${userId.slice(0, 6)}`,
        avatarUrl: null,
        role: 'USER',
        karmaScore: 0,
        createdAt: new Date(Date.now() - 365 * 86400_000).toISOString(),
      };
    }
    return {
      id: userId,
      username: info.username,
      avatarUrl: info.avatarUrl,
      role: info.role ?? 'USER',
      karmaScore: info.karmaScore ?? 0,
      createdAt: info.createdAt ?? new Date(Date.now() - 365 * 86400_000).toISOString(),
    };
  }

  public async listSpaceMembers(
    spaceId: string,
    limit = 50,
    offset = 0,
  ): Promise<SpaceMemberItemEntity[]> {
    const items: SpaceMemberItemEntity[] = [];
    for (const m of this.memberships.values()) {
      if (m.spaceId === spaceId) {
        const u = this.userInfo.get(m.userId);
        items.push({
          userId: m.userId,
          username: u?.username ?? `user_${m.userId.slice(0, 6)}`,
          avatarUrl: u?.avatarUrl ?? null,
          role: m.role,
          joinedAt: m.joinedAt,
        });
      }
    }
    return items.slice(offset, offset + limit);
  }

  public async updateMembershipRole(
    spaceId: string,
    userId: string,
    role: 'MEMBER' | 'MODERATOR',
  ): Promise<SpaceMembershipEntity | null> {
    const key = `${spaceId}:${userId}`;
    const existing = this.memberships.get(key);
    if (!existing) return null;
    existing.role = role;
    return { ...existing };
  }

  public async transferOwnership(
    spaceId: string,
    oldCreatorId: string,
    newCreatorId: string,
  ): Promise<void> {
    const space = this.spaces.get(spaceId);
    if (!space) return;
    const oldMem = this.memberships.get(`${spaceId}:${oldCreatorId}`);
    if (oldMem) oldMem.role = 'MODERATOR';
    const newMem = this.memberships.get(`${spaceId}:${newCreatorId}`);
    if (newMem) {
      newMem.role = 'CREATOR';
    } else {
      await this.joinSpace(spaceId, newCreatorId, 'CREATOR');
    }
    space.creatorId = newCreatorId;
  }

  public async upsertSpaceBan(data: {
    spaceId: string;
    userId: string;
    banType: SpaceBanTypeDb;
    reason: string;
    expiresAt: string | null;
    bannedBy: string;
  }): Promise<SpaceBanEntity> {
    const u = this.userInfo.get(data.userId);
    const ban: SpaceBanEntity = {
      id: randomUUID(),
      spaceId: data.spaceId,
      userId: data.userId,
      username: u?.username ?? `user_${data.userId.slice(0, 6)}`,
      banType: data.banType,
      reason: data.reason,
      expiresAt: data.expiresAt,
      bannedBy: data.bannedBy,
      createdAt: new Date().toISOString(),
    };
    this.bans.set(`${data.spaceId}:${data.userId}`, ban);
    if (data.banType === 'BANNED') {
      await this.leaveSpace(data.spaceId, data.userId);
    }
    return { ...ban };
  }

  public async removeSpaceBan(spaceId: string, userId: string): Promise<boolean> {
    return this.bans.delete(`${spaceId}:${userId}`);
  }

  public async getActiveSpaceBan(spaceId: string, userId: string): Promise<SpaceBanEntity | null> {
    const ban = this.bans.get(`${spaceId}:${userId}`);
    if (!ban) return null;
    if (ban.expiresAt && new Date(ban.expiresAt).getTime() <= Date.now()) {
      return null;
    }
    return { ...ban };
  }

  public async listSpaceBans(spaceId: string): Promise<SpaceBanEntity[]> {
    const now = Date.now();
    return Array.from(this.bans.values()).filter(
      (b) => b.spaceId === spaceId && (!b.expiresAt || new Date(b.expiresAt).getTime() > now),
    );
  }

  public async createJoinRequest(data: {
    spaceId: string;
    userId: string;
    answers: string[];
  }): Promise<SpaceJoinRequestEntity> {
    const existing = await this.getPendingJoinRequest(data.spaceId, data.userId);
    const now = new Date().toISOString();
    if (existing) {
      const updated = { ...existing, answers: data.answers, updatedAt: now };
      this.joinRequests.set(updated.id, updated);
      return { ...updated };
    }
    const u = this.userInfo.get(data.userId);
    const item: SpaceJoinRequestEntity = {
      id: randomUUID(),
      spaceId: data.spaceId,
      userId: data.userId,
      username: u?.username ?? `user_${data.userId.slice(0, 6)}`,
      avatarUrl: u?.avatarUrl ?? null,
      answers: data.answers,
      status: 'PENDING',
      reviewedBy: null,
      createdAt: now,
      updatedAt: now,
    };
    this.joinRequests.set(item.id, item);
    return { ...item };
  }

  public async getPendingJoinRequest(
    spaceId: string,
    userId: string,
  ): Promise<SpaceJoinRequestEntity | null> {
    for (const r of this.joinRequests.values()) {
      if (r.spaceId === spaceId && r.userId === userId && r.status === 'PENDING') {
        return { ...r };
      }
    }
    return null;
  }

  public async findJoinRequestById(requestId: string): Promise<SpaceJoinRequestEntity | null> {
    const r = this.joinRequests.get(requestId);
    return r ? { ...r } : null;
  }

  public async listJoinRequests(
    spaceId: string,
    status: SpaceJoinRequestStatusDb = 'PENDING',
  ): Promise<SpaceJoinRequestEntity[]> {
    return Array.from(this.joinRequests.values()).filter(
      (r) => r.spaceId === spaceId && r.status === status,
    );
  }

  public async reviewJoinRequest(
    requestId: string,
    status: 'APPROVED' | 'REJECTED',
    reviewedBy: string,
  ): Promise<SpaceJoinRequestEntity | null> {
    const req = this.joinRequests.get(requestId);
    if (!req) return null;
    if (req.status !== 'PENDING') return null;
    req.status = status;
    req.reviewedBy = reviewedBy;
    req.updatedAt = new Date().toISOString();
    if (status === 'APPROVED') {
      await this.joinSpace(req.spaceId, req.userId, 'MEMBER');
    }
    return { ...req };
  }

  public async createFlair(spaceId: string, data: CreateFlairRepoData): Promise<SpaceFlairEntity> {
    const slugLower = data.slug.toLowerCase();
    for (const f of this.flairs.values()) {
      if (f.spaceId === spaceId && f.slug.toLowerCase() === slugLower) {
        throw new DuplicateFlairError(`Flair "${data.slug}" đã tồn tại trong không gian này`);
      }
    }
    const flair: SpaceFlairEntity = {
      id: randomUUID(),
      spaceId,
      name: data.name,
      slug: slugLower,
      colorHex: data.colorHex,
      backgroundHex: data.backgroundHex,
      createdAt: new Date().toISOString(),
    };
    this.flairs.set(flair.id, flair);
    return { ...flair };
  }

  public async listFlairs(spaceId: string): Promise<SpaceFlairEntity[]> {
    return Array.from(this.flairs.values())
      .filter((f) => f.spaceId === spaceId)
      .map((f) => ({ ...f }));
  }

  public async createThread(data: {
    spaceId: string;
    authorId: string;
    flairId?: string | null;
    title: string;
    slug: string;
    content?: string | null;
    linkUrl?: string | null;
    mediaUrls?: string[] | undefined;
    threadType: 'TEXT' | 'LINK' | 'MEDIA';
  }): Promise<ThreadEntity> {
    const now = new Date().toISOString();
    const space = this.spaces.get(data.spaceId);
    const author = this.userInfo.get(data.authorId);
    const flair = data.flairId ? this.flairs.get(data.flairId) : null;

    const thread: ThreadEntity = {
      id: randomUUID(),
      spaceId: data.spaceId,
      spaceSlug: space?.slug,
      spaceName: space?.name,
      spaceIsPrivate: space?.isPrivate ?? false,
      authorId: data.authorId,
      authorUsername: author?.username ?? 'user',
      authorAvatarUrl: author?.avatarUrl ?? null,
      authorStatus: author?.status ?? 'ACTIVE',
      flairId: data.flairId ?? null,
      flairName: flair?.name ?? null,
      flairSlug: flair?.slug ?? null,
      flairColorHex: flair?.colorHex ?? null,
      flairBackgroundHex: flair?.backgroundHex ?? null,
      title: data.title,
      slug: data.slug,
      content: data.content ?? null,
      linkUrl: data.linkUrl ?? null,
      mediaUrls: data.mediaUrls ?? [],
      threadType: data.threadType,
      upvotesCount: 0,
      downvotesCount: 0,
      commentCount: 0,
      isPinned: false,
      isLocked: false,
      createdAt: now,
      updatedAt: now,
    };

    this.threads.set(thread.id, thread);
    if (space) space.threadCount += 1;

    this.counters.set(thread.id, {
      threadId: thread.id,
      upvotes: 0,
      downvotes: 0,
      netScore: 0,
      hotScore: 0,
      wilsonScore: 0,
      commentCount: 0,
      updatedAt: new Date(now),
    });

    return { ...thread };
  }

  private enrichThread(t: ThreadEntity): ThreadEntity {
    const space = this.spaces.get(t.spaceId);
    const author = this.userInfo.get(t.authorId);
    const c = this.counters.get(t.id);
    return {
      ...t,
      spaceSlug: space?.slug ?? t.spaceSlug,
      spaceName: space?.name ?? t.spaceName,
      spaceIsPrivate: space?.isPrivate ?? t.spaceIsPrivate ?? false,
      authorUsername: author?.username ?? t.authorUsername,
      authorAvatarUrl: author?.avatarUrl ?? t.authorAvatarUrl,
      authorStatus: author?.status ?? t.authorStatus ?? 'ACTIVE',
      upvotesCount: c ? c.upvotes : t.upvotesCount,
      downvotesCount: c ? c.downvotes : t.downvotesCount,
    };
  }

  private isVisibleToViewer(t: ThreadEntity, viewerId?: string): boolean {
    const authorStatus = this.userInfo.get(t.authorId)?.status ?? t.authorStatus ?? 'ACTIVE';
    if (authorStatus === 'SHADOWBANNED' && t.authorId !== viewerId) {
      return false;
    }
    return true;
  }

  public async findThreadById(id: string): Promise<ThreadEntity | null> {
    const t = this.threads.get(id);
    return t ? this.enrichThread(t) : null;
  }

  public async findThreadBySlug(slug: string): Promise<ThreadEntity | null> {
    for (const t of this.threads.values()) {
      if (t.slug === slug) return this.enrichThread(t);
    }
    return null;
  }

  public async setThreadPinned(threadId: string, isPinned: boolean): Promise<boolean> {
    const t = this.threads.get(threadId);
    if (!t) return false;
    t.isPinned = isPinned;
    t.updatedAt = new Date().toISOString();
    return true;
  }

  public async setThreadLocked(threadId: string, isLocked: boolean): Promise<boolean> {
    const t = this.threads.get(threadId);
    if (!t) return false;
    t.isLocked = isLocked;
    t.updatedAt = new Date().toISOString();
    return true;
  }

  public async deleteThread(threadId: string): Promise<boolean> {
    const t = this.threads.get(threadId);
    if (!t) return false;
    this.threads.delete(threadId);
    const s = this.spaces.get(t.spaceId);
    if (s && s.threadCount > 0) s.threadCount -= 1;
    return true;
  }

  public async listThreadsBySpace(
    spaceId: string,
    options?: {
      limit?: number | undefined;
      offset?: number | undefined;
      flairId?: string | undefined;
      viewerId?: string | undefined;
    },
  ): Promise<ThreadEntity[]> {
    const limit = options?.limit ?? 20;
    const offset = options?.offset ?? 0;
    let items = Array.from(this.threads.values()).filter(
      (t) =>
        t.spaceId === spaceId &&
        this.isVisibleToViewer(t, options?.viewerId) &&
        (!options?.flairId || t.flairId === options.flairId),
    );
    items = items.sort((a, b) => {
      if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
      return b.createdAt.localeCompare(a.createdAt);
    });
    return items.slice(offset, offset + limit).map((t) => this.enrichThread(t));
  }

  public async searchThreadsInSpace(
    spaceId: string,
    query: string,
    limit = 20,
    viewerId?: string,
  ): Promise<ThreadEntity[]> {
    const q = query.trim().toLowerCase();
    return Array.from(this.threads.values())
      .filter(
        (t) =>
          t.spaceId === spaceId &&
          this.isVisibleToViewer(t, viewerId) &&
          (t.title.toLowerCase().includes(q) || (t.content ?? '').toLowerCase().includes(q)),
      )
      .slice(0, limit)
      .map((t) => this.enrichThread(t));
  }

  public async createComment(data: {
    threadId: string;
    authorId: string;
    parentId?: string | null;
    path: string;
    depth: number;
    content: string;
    replyToUserId?: string | null;
  }): Promise<CommentEntity> {
    const now = new Date().toISOString();
    const author = this.userInfo.get(data.authorId);
    const replyUser = data.replyToUserId ? this.userInfo.get(data.replyToUserId) : undefined;
    const comment: CommentEntity = {
      id: randomUUID(),
      threadId: data.threadId,
      authorId: data.authorId,
      authorUsername: author?.username ?? 'user',
      authorAvatarUrl: author?.avatarUrl ?? null,
      authorKarmaScore: 0,
      parentId: data.parentId ?? null,
      path: data.path,
      depth: data.depth,
      content: data.content,
      replyToUserId: data.replyToUserId ?? null,
      replyToUsername: replyUser?.username ?? null,
      upvotesCount: 0,
      downvotesCount: 0,
      isDeleted: false,
      createdAt: now,
      updatedAt: now,
      directRepliesCount: 0,
      totalDescendantsCount: 0,
    };

    this.comments.set(comment.id, comment);
    const thread = this.threads.get(data.threadId);
    if (thread) thread.commentCount += 1;
    const tc = this.counters.get(data.threadId);
    if (tc) tc.commentCount += 1;

    return { ...comment };
  }

  public async findCommentById(id: string): Promise<CommentEntity | null> {
    const c = this.comments.get(id);
    if (!c) return null;
    const author = this.userInfo.get(c.authorId);
    const replyUser = c.replyToUserId ? this.userInfo.get(c.replyToUserId) : undefined;
    return {
      ...c,
      authorUsername: author?.username ?? c.authorUsername,
      replyToUsername: replyUser?.username ?? c.replyToUsername,
    };
  }

  public async listCommentsByThread(threadId: string): Promise<CommentEntity[]> {
    const all = Array.from(this.comments.values()).filter((c) => c.threadId === threadId);
    all.sort((a, b) => a.path.localeCompare(b.path) || a.createdAt.localeCompare(b.createdAt));

    return all.map((c) => {
      const author = this.userInfo.get(c.authorId);
      const replyUser = c.replyToUserId ? this.userInfo.get(c.replyToUserId) : undefined;
      const directRepliesCount = all.filter((other) => other.parentId === c.id).length;
      const totalDescendantsCount = all.filter(
        (other) =>
          other.id !== c.id &&
          ((other.path.startsWith(`${c.path}.`) && other.depth > c.depth) ||
            other.parentId === c.id),
      ).length;
      return {
        ...c,
        authorUsername: author?.username ?? c.authorUsername,
        authorAvatarUrl: author?.avatarUrl ?? c.authorAvatarUrl,
        replyToUsername: replyUser?.username ?? c.replyToUsername,
        directRepliesCount,
        totalDescendantsCount,
      };
    });
  }

  public async countChildrenByParent(threadId: string, parentId?: string | null): Promise<number> {
    return Array.from(this.comments.values()).filter(
      (c) => c.threadId === threadId && (parentId ? c.parentId === parentId : c.parentId === null),
    ).length;
  }

  public async softDeleteComment(commentId: string, _authorId: string): Promise<void> {
    const c = this.comments.get(commentId);
    if (!c || c.isDeleted) return;
    c.isDeleted = true;
    c.content = '[Bình luận đã bị xóa bởi tác giả]';
    c.updatedAt = new Date().toISOString();

    const thread = this.threads.get(c.threadId);
    if (thread && thread.commentCount > 0) thread.commentCount -= 1;
    const tc = this.counters.get(c.threadId);
    if (tc && tc.commentCount > 0) tc.commentCount -= 1;
  }

  public async upsertThreadCounters(counters: ThreadCountersEntity[]): Promise<void> {
    for (const c of counters) {
      this.counters.set(c.threadId, { ...c });
      const thread = this.threads.get(c.threadId);
      if (thread) {
        thread.upvotesCount = c.upvotes;
        thread.downvotesCount = c.downvotes;
      }
    }
  }

  public async getThreadCounters(threadId: string): Promise<ThreadCountersEntity | null> {
    return this.counters.get(threadId) ?? null;
  }

  public async recordVote(
    targetId: string,
    targetType: 'THREAD' | 'COMMENT',
    userId: string,
    direction: number,
  ): Promise<void> {
    const store = targetType === 'THREAD' ? this.threadVotes : this.commentVotes;
    const key = `${targetId}:${userId}`;
    const prev = store.get(key) ?? 0;

    if (direction === 0) {
      store.delete(key);
    } else {
      store.set(key, direction);
    }

    if (targetType === 'COMMENT') {
      const comment = this.comments.get(targetId);
      if (comment && prev !== direction) {
        if (prev === 1) comment.upvotesCount = Math.max(0, comment.upvotesCount - 1);
        if (prev === -1) comment.downvotesCount = Math.max(0, comment.downvotesCount - 1);
        if (direction === 1) comment.upvotesCount += 1;
        if (direction === -1) comment.downvotesCount += 1;
      }
    }
  }

  public async getUserVote(
    targetId: string,
    targetType: 'THREAD' | 'COMMENT',
    userId: string,
  ): Promise<number> {
    const store = targetType === 'THREAD' ? this.threadVotes : this.commentVotes;
    return store.get(`${targetId}:${userId}`) ?? 0;
  }

  public async getUserCommentVotes(
    threadId: string,
    userId: string,
  ): Promise<Record<string, number>> {
    const result: Record<string, number> = {};
    for (const c of this.comments.values()) {
      if (c.threadId !== threadId) continue;
      const v = this.commentVotes.get(`${c.id}:${userId}`);
      if (v) result[c.id] = v;
    }
    return result;
  }

  public async toggleSaveThread(userId: string, threadId: string): Promise<boolean> {
    const key = `${userId}:${threadId}`;
    if (this.savedThreads.has(key)) {
      this.savedThreads.delete(key);
      return false;
    }
    this.savedThreads.add(key);
    return true;
  }

  public async isThreadSaved(userId: string, threadId: string): Promise<boolean> {
    return this.savedThreads.has(`${userId}:${threadId}`);
  }

  public async listSavedThreads(userId: string, limit = 20, offset = 0): Promise<ThreadEntity[]> {
    const items: ThreadEntity[] = [];
    for (const key of this.savedThreads) {
      const [uid, tid] = key.split(':');
      if (uid === userId && tid) {
        const t = this.threads.get(tid);
        if (t && this.isVisibleToViewer(t, userId)) items.push(this.enrichThread(t));
      }
    }
    return items.slice(offset, offset + limit);
  }

  public async updateUserKarma(_userId: string, _delta: number): Promise<void> {
    // Tracked cleanly via DB triggers in production Postgres
  }

  public async refreshHotScores(): Promise<void> {
    for (const tc of this.counters.values()) {
      const t = this.threads.get(tc.threadId);
      if (t) {
        tc.hotScore = GravityDecayEngine.computeHotScore(tc.netScore, t.createdAt);
      }
    }
  }

  private computeFeedScore(thread: ThreadEntity, sort: string): number {
    const c = this.counters.get(thread.id);
    const up = c ? c.upvotes : thread.upvotesCount;
    const down = c ? c.downvotes : thread.downvotesCount;
    const net = c ? c.netScore : up - down;

    if (sort === 'top') return net;
    if (sort === 'best') return WilsonScoreEngine.computeWilsonScore(up, down);
    if (sort === 'new') return new Date(thread.createdAt).getTime();
    return GravityDecayEngine.computeHotScore(net, thread.createdAt);
  }

  private paginateFeed(
    threads: ThreadEntity[],
    options?: FeedFilter,
  ): { items: ThreadEntity[]; nextCursor: string | null } {
    const sort = options?.sort ?? 'hot';
    const limit = Math.min(Math.max(options?.limit ?? 20, 1), 50);

    let filtered = [...threads];
    if (sort === 'top' && options?.time && options.time !== 'all') {
      const msMap: Record<string, number> = {
        day: 86400000,
        week: 7 * 86400000,
        month: 30 * 86400000,
        year: 365 * 86400000,
      };
      const cutoff = Date.now() - (msMap[options.time] ?? 86400000);
      filtered = filtered.filter((t) => new Date(t.createdAt).getTime() >= cutoff);
    }

    const scored = filtered.map((t) => ({
      thread: this.enrichThread(t),
      score: this.computeFeedScore(t, sort),
      createdAtMs: new Date(t.createdAt).getTime(),
    }));

    scored.sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      if (b.createdAtMs !== a.createdAtMs) return b.createdAtMs - a.createdAtMs;
      return b.thread.id.localeCompare(a.thread.id);
    });

    const decoded = options?.cursor ? CursorManager.decode(options.cursor) : null;
    const afterCursor = decoded
      ? scored.filter(
          (entry) =>
            entry.score < decoded.score ||
            (entry.score === decoded.score && entry.createdAtMs < decoded.createdAtMs) ||
            (entry.score === decoded.score &&
              entry.createdAtMs === decoded.createdAtMs &&
              entry.thread.id < decoded.id),
        )
      : scored;

    const hasMore = afterCursor.length > limit;
    const page = hasMore ? afterCursor.slice(0, limit) : afterCursor;
    const last = page[page.length - 1];
    const nextCursor =
      hasMore && last ? CursorManager.encode(last.score, last.createdAtMs, last.thread.id) : null;

    return {
      items: page.map((p) => p.thread),
      nextCursor,
    };
  }

  public async listHomeFeedThreads(
    userId: string,
    options?: FeedFilter,
  ): Promise<{ items: ThreadEntity[]; nextCursor: string | null }> {
    const joinedSpaceIds = new Set<string>();
    for (const m of this.memberships.values()) {
      if (m.userId === userId) joinedSpaceIds.add(m.spaceId);
    }
    const items = Array.from(this.threads.values()).filter(
      (t) => joinedSpaceIds.has(t.spaceId) && this.isVisibleToViewer(t, userId),
    );
    return this.paginateFeed(items, options);
  }

  public async listPopularFeedThreads(
    options?: FeedFilter,
    viewerId?: string,
  ): Promise<{ items: ThreadEntity[]; nextCursor: string | null }> {
    const items = Array.from(this.threads.values()).filter((t) => {
      const space = this.spaces.get(t.spaceId);
      return !space?.isPrivate && this.isVisibleToViewer(t, viewerId);
    });
    return this.paginateFeed(items, options);
  }

  public async listSpaceFeedThreads(
    spaceId: string,
    options?: FeedFilter,
    viewerId?: string,
  ): Promise<{ items: ThreadEntity[]; nextCursor: string | null }> {
    const items = Array.from(this.threads.values()).filter(
      (t) =>
        t.spaceId === spaceId &&
        this.isVisibleToViewer(t, viewerId) &&
        (!options?.flairId || t.flairId === options.flairId),
    );
    return this.paginateFeed(items, options);
  }

  public async checkHealth(): Promise<boolean> {
    return true;
  }
}
