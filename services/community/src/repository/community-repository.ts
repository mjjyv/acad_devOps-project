/**
 * Repository interfaces, Entities and Domain Errors for @acad/community-service.
 */

export class DuplicateSlugError extends Error {
  constructor(message = 'Đường dẫn (slug) này đã tồn tại trong hệ thống') {
    super(message);
    this.name = 'DuplicateSlugError';
  }
}

export class DuplicateFlairError extends Error {
  constructor(message = 'Nhãn (Flair) này đã tồn tại trong không gian') {
    super(message);
    this.name = 'DuplicateFlairError';
  }
}

export class CommunityDatabaseError extends Error {
  constructor(
    message: string,
    public override readonly cause?: unknown,
  ) {
    super(message);
    this.name = 'CommunityDatabaseError';
  }
}

export type SpaceMembershipRoleDb = 'MEMBER' | 'MODERATOR' | 'CREATOR';
export type SpaceVisibilityModeDb = 'PUBLIC' | 'RESTRICTED' | 'PRIVATE';
export type SpaceStatusDb = 'ACTIVE' | 'ARCHIVED';
export type SpaceBanTypeDb = 'BANNED' | 'MUTED';
export type SpaceJoinRequestStatusDb = 'PENDING' | 'APPROVED' | 'REJECTED';

export interface SpaceEntity {
  id: string;
  name: string;
  slug: string;
  topic: string;
  description: string | null;
  iconUrl: string | null;
  bannerUrl: string | null;
  rules: Array<{ title: string; description: string }>;
  isPrivate: boolean;
  visibilityMode?: SpaceVisibilityModeDb | undefined;
  status?: SpaceStatusDb | undefined;
  requireFlair?: boolean | undefined;
  allowedThreadTypes?: Array<'TEXT' | 'LINK' | 'MEDIA'> | undefined;
  minKarmaToPost?: number | undefined;
  minAccountAgeDaysToPost?: number | undefined;
  bannedKeywords?: string[] | undefined;
  joinQuestions?: string[] | undefined;
  creatorId: string;
  memberCount: number;
  threadCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface UserGateInfoEntity {
  id: string;
  username: string;
  avatarUrl: string | null;
  role: string;
  karmaScore: number;
  createdAt: string;
}

export interface SpaceMemberItemEntity {
  userId: string;
  username: string;
  avatarUrl: string | null;
  role: SpaceMembershipRoleDb;
  joinedAt: string;
}

export interface SpaceBanEntity {
  id: string;
  spaceId: string;
  userId: string;
  username: string;
  banType: SpaceBanTypeDb;
  reason: string;
  expiresAt: string | null;
  bannedBy: string;
  createdAt: string;
}

export interface SpaceJoinRequestEntity {
  id: string;
  spaceId: string;
  userId: string;
  username: string;
  avatarUrl: string | null;
  answers: string[];
  status: SpaceJoinRequestStatusDb;
  reviewedBy: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SpaceTopicStats {
  topic: string;
  spacesCount: number;
  totalMembers: number;
}

export interface SpaceMembershipEntity {
  spaceId: string;
  userId: string;
  role: SpaceMembershipRoleDb;
  joinedAt: string;
}

export interface SpaceFlairEntity {
  id: string;
  spaceId: string;
  name: string;
  slug: string;
  colorHex: string;
  backgroundHex: string;
  createdAt: string;
}

export interface ThreadEntity {
  id: string;
  spaceId: string;
  spaceSlug?: string | undefined;
  spaceName?: string | undefined;
  spaceIsPrivate?: boolean | undefined;
  authorId: string;
  authorUsername?: string | undefined;
  authorAvatarUrl?: string | null | undefined;
  authorStatus?: string | undefined;
  flairId: string | null;
  flairName?: string | null | undefined;
  flairSlug?: string | null | undefined;
  flairColorHex?: string | null | undefined;
  flairBackgroundHex?: string | null | undefined;
  title: string;
  slug: string;
  content: string | null;
  contentSnippet?: string | null | undefined;
  linkUrl: string | null;
  mediaUrls?: string[] | undefined;
  threadType: 'TEXT' | 'LINK' | 'MEDIA';
  upvotesCount: number;
  downvotesCount: number;
  commentCount: number;
  isPinned: boolean;
  isLocked: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CommentEntity {
  id: string;
  threadId: string;
  authorId: string;
  authorUsername?: string | undefined;
  authorAvatarUrl?: string | null | undefined;
  authorKarmaScore?: number | undefined;
  parentId: string | null;
  path: string;
  depth: number;
  content: string;
  replyToUserId: string | null;
  replyToUsername?: string | null | undefined;
  upvotesCount: number;
  downvotesCount: number;
  isDeleted: boolean;
  createdAt: string;
  updatedAt: string;
  directRepliesCount?: number | undefined;
  totalDescendantsCount?: number | undefined;
}

export interface ThreadCountersEntity {
  threadId: string;
  upvotes: number;
  downvotes: number;
  netScore: number;
  hotScore: number;
  wilsonScore: number;
  commentCount: number;
  updatedAt: Date;
}

export interface FeedFilter {
  sort?: 'hot' | 'new' | 'top' | 'best' | undefined;
  time?: 'day' | 'week' | 'month' | 'year' | 'all' | undefined;
  limit?: number | undefined;
  cursor?: string | undefined;
  flairId?: string | undefined;
  q?: string | undefined;
}

export interface CreateFlairRepoData {
  name: string;
  slug: string;
  colorHex: string;
  backgroundHex: string;
}

export interface ICommunityRepository {
  readonly handlesCountersViaDbTriggers?: boolean | undefined;

  // Spaces & Governance
  createSpace(data: {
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
  }): Promise<SpaceEntity>;
  updateSpace(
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
  ): Promise<SpaceEntity | null>;
  countUserCreatedSpaces(userId: string): Promise<number>;
  getUserGateInfo(userId: string): Promise<UserGateInfoEntity | null>;
  findSpaceBySlug(slug: string): Promise<SpaceEntity | null>;
  findSpaceById(id: string): Promise<SpaceEntity | null>;
  listSpaces(options?: {
    limit?: number;
    offset?: number;
    topic?: string;
    q?: string;
    joinedUserId?: string;
  }): Promise<SpaceEntity[]>;
  listSpaceTopics(): Promise<SpaceTopicStats[]>;
  joinSpace(spaceId: string, userId: string, role?: SpaceMembershipRoleDb): Promise<void>;
  leaveSpace(spaceId: string, userId: string): Promise<void>;
  getMembership(spaceId: string, userId: string): Promise<SpaceMembershipEntity | null>;
  listSpaceMembers(
    spaceId: string,
    limit?: number,
    offset?: number,
  ): Promise<SpaceMemberItemEntity[]>;
  updateMembershipRole(
    spaceId: string,
    userId: string,
    role: 'MEMBER' | 'MODERATOR',
  ): Promise<SpaceMembershipEntity | null>;
  transferOwnership(spaceId: string, oldCreatorId: string, newCreatorId: string): Promise<void>;

  // Space Bans & Join Requests
  upsertSpaceBan(data: {
    spaceId: string;
    userId: string;
    banType: SpaceBanTypeDb;
    reason: string;
    expiresAt: string | null;
    bannedBy: string;
  }): Promise<SpaceBanEntity>;
  removeSpaceBan(spaceId: string, userId: string): Promise<boolean>;
  getActiveSpaceBan(spaceId: string, userId: string): Promise<SpaceBanEntity | null>;
  listSpaceBans(spaceId: string): Promise<SpaceBanEntity[]>;
  createJoinRequest(data: {
    spaceId: string;
    userId: string;
    answers: string[];
  }): Promise<SpaceJoinRequestEntity>;
  getPendingJoinRequest(spaceId: string, userId: string): Promise<SpaceJoinRequestEntity | null>;
  findJoinRequestById(requestId: string): Promise<SpaceJoinRequestEntity | null>;
  listJoinRequests(
    spaceId: string,
    status?: SpaceJoinRequestStatusDb,
  ): Promise<SpaceJoinRequestEntity[]>;
  reviewJoinRequest(
    requestId: string,
    status: 'APPROVED' | 'REJECTED',
    reviewedBy: string,
  ): Promise<SpaceJoinRequestEntity | null>;

  // Flairs
  createFlair(spaceId: string, data: CreateFlairRepoData): Promise<SpaceFlairEntity>;
  listFlairs(spaceId: string): Promise<SpaceFlairEntity[]>;

  // Threads
  createThread(data: {
    spaceId: string;
    authorId: string;
    flairId?: string | null;
    title: string;
    slug: string;
    content?: string | null;
    linkUrl?: string | null;
    mediaUrls?: string[] | undefined;
    threadType: 'TEXT' | 'LINK' | 'MEDIA';
  }): Promise<ThreadEntity>;
  findThreadById(id: string): Promise<ThreadEntity | null>;
  findThreadBySlug(slug: string): Promise<ThreadEntity | null>;
  setThreadPinned(threadId: string, isPinned: boolean): Promise<boolean>;
  setThreadLocked(threadId: string, isLocked: boolean): Promise<boolean>;
  deleteThread(threadId: string): Promise<boolean>;
  listThreadsBySpace(
    spaceId: string,
    options?: {
      limit?: number | undefined;
      offset?: number | undefined;
      flairId?: string | undefined;
      viewerId?: string | undefined;
    },
  ): Promise<ThreadEntity[]>;
  searchThreadsInSpace(
    spaceId: string,
    query: string,
    limit?: number,
    viewerId?: string,
  ): Promise<ThreadEntity[]>;

  // Comments (ltree)
  createComment(data: {
    threadId: string;
    authorId: string;
    parentId?: string | null;
    path: string;
    depth: number;
    content: string;
    replyToUserId?: string | null;
  }): Promise<CommentEntity>;
  findCommentById(id: string): Promise<CommentEntity | null>;
  listCommentsByThread(threadId: string): Promise<CommentEntity[]>;
  countChildrenByParent(threadId: string, parentId?: string | null): Promise<number>;
  softDeleteComment(commentId: string, authorId: string): Promise<void>;

  // Voting & Feeds (Phase B3)
  upsertThreadCounters(counters: ThreadCountersEntity[]): Promise<void>;
  getThreadCounters(threadId: string): Promise<ThreadCountersEntity | null>;
  recordVote(
    targetId: string,
    targetType: 'THREAD' | 'COMMENT',
    userId: string,
    direction: number,
  ): Promise<void>;
  getUserVote(targetId: string, targetType: 'THREAD' | 'COMMENT', userId: string): Promise<number>;
  getUserCommentVotes(threadId: string, userId: string): Promise<Record<string, number>>;
  toggleSaveThread(userId: string, threadId: string): Promise<boolean>;
  isThreadSaved(userId: string, threadId: string): Promise<boolean>;
  listSavedThreads(userId: string, limit?: number, offset?: number): Promise<ThreadEntity[]>;
  updateUserKarma(userId: string, delta: number): Promise<void>;
  refreshHotScores?(): Promise<void>;
  listHomeFeedThreads(
    userId: string,
    options?: FeedFilter,
  ): Promise<{ items: ThreadEntity[]; nextCursor: string | null }>;
  listPopularFeedThreads(
    options?: FeedFilter,
    viewerId?: string,
  ): Promise<{ items: ThreadEntity[]; nextCursor: string | null }>;
  listSpaceFeedThreads(
    spaceId: string,
    options?: FeedFilter,
    viewerId?: string,
  ): Promise<{ items: ThreadEntity[]; nextCursor: string | null }>;
  checkHealth(): Promise<boolean>;
  close?(): Promise<void>;
}
