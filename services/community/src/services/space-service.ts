import type {
  BanSpaceMemberInput,
  CreateFlairInput,
  CreateSpaceInput,
  Space,
  SpaceBan,
  SpaceFlair,
  SpaceJoinRequest,
  SpaceMemberItem,
  SpaceMembershipRole,
  UpdateSpaceInput,
} from '@acad/contracts';
import type {
  ICommunityRepository,
  SpaceEntity,
  SpaceMembershipRoleDb,
  SpaceTopicStats,
} from '../repository/community-repository.js';

export class InsufficientSpacePermissionError extends Error {
  constructor(message = 'Bạn không có quyền thực hiện thao tác này trong không gian') {
    super(message);
    this.name = 'InsufficientSpacePermissionError';
  }
}

export class SpaceNotFoundError extends Error {
  constructor(message = 'Không tìm thấy không gian thảo luận yêu cầu') {
    super(message);
    this.name = 'SpaceNotFoundError';
  }
}

export class SpaceJoinRequestNotFoundError extends Error {
  constructor(message = 'Không tìm thấy đơn xin gia nhập không gian') {
    super(message);
    this.name = 'SpaceJoinRequestNotFoundError';
  }
}

function readIntEnv(name: string, fallback = 0): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

export async function assertSpaceModeratorOrCreator(
  repo: ICommunityRepository,
  spaceId: string,
  actorId: string,
  roles: SpaceMembershipRoleDb[] = ['CREATOR', 'MODERATOR'],
  actorGlobalRole?: string,
): Promise<{ space: SpaceEntity; membershipRole: SpaceMembershipRoleDb | null }> {
  const space = await repo.findSpaceById(spaceId);
  if (!space) throw new SpaceNotFoundError();
  if (actorGlobalRole === 'ADMIN') {
    return { space, membershipRole: null };
  }
  const membership = await repo.getMembership(spaceId, actorId);
  if (!membership || !roles.includes(membership.role)) {
    throw new InsufficientSpacePermissionError(
      roles.includes('MODERATOR')
        ? 'Chỉ Người tạo hoặc Điều hành viên của không gian mới có quyền thực hiện thao tác này'
        : 'Chỉ Người tạo không gian mới có quyền thực hiện thao tác này',
    );
  }
  return { space, membershipRole: membership.role };
}

export async function assertSpaceParticipationAllowed(
  repo: ICommunityRepository,
  space: SpaceEntity,
  userId: string,
  postCheck?: {
    threadType: 'TEXT' | 'LINK' | 'MEDIA';
    flairId?: string | null;
    combinedText: string;
  },
): Promise<void> {
  if (space.status === 'ARCHIVED') {
    throw new InsufficientSpacePermissionError(
      'Không gian này đã được lưu trữ (Archived) ở chế độ chỉ đọc',
    );
  }

  const activeBan = await repo.getActiveSpaceBan(space.id, userId);
  if (activeBan) {
    const label = activeBan.banType === 'BANNED' ? 'bị cấm tham gia' : 'bị tắt tiếng';
    throw new InsufficientSpacePermissionError(
      `Bạn đang ${label} trong s/${space.slug}${activeBan.reason ? `: ${activeBan.reason}` : ''}`,
    );
  }

  const visibility = space.visibilityMode ?? (space.isPrivate ? 'PRIVATE' : 'PUBLIC');
  if (visibility !== 'PUBLIC') {
    const membership = await repo.getMembership(space.id, userId);
    if (!membership) {
      throw new InsufficientSpacePermissionError(
        visibility === 'PRIVATE'
          ? 'Bạn phải là thành viên của không gian riêng tư này'
          : 'Không gian này ở chế độ Hạn chế (Restricted): cần được duyệt thành viên trước khi đăng hoặc bình luận',
      );
    }
  }

  if (!postCheck) return;

  const allowedTypes = space.allowedThreadTypes ?? ['TEXT', 'LINK', 'MEDIA'];
  if (!allowedTypes.includes(postCheck.threadType)) {
    throw new InsufficientSpacePermissionError(
      `Không gian s/${space.slug} không cho phép loại bài viết ${postCheck.threadType}`,
    );
  }

  if (space.requireFlair && !postCheck.flairId) {
    throw new InsufficientSpacePermissionError(
      `Không gian s/${space.slug} bắt buộc gắn Nhãn (Flair) khi đăng bài`,
    );
  }

  const bannedWords = space.bannedKeywords ?? [];
  if (bannedWords.length > 0) {
    const lowerText = postCheck.combinedText.toLowerCase();
    const hit = bannedWords.find((kw) => kw.trim() && lowerText.includes(kw.trim().toLowerCase()));
    if (hit) {
      throw new InsufficientSpacePermissionError(
        `Nội dung bài viết vi phạm danh sách từ khóa bị hạn chế của s/${space.slug}`,
      );
    }
  }

  const minKarma = space.minKarmaToPost ?? 0;
  const minAgeDays = space.minAccountAgeDaysToPost ?? 0;
  if (minKarma > 0 || minAgeDays > 0) {
    const info = await repo.getUserGateInfo(userId);
    const membership = await repo.getMembership(space.id, userId);
    const isMod = membership?.role === 'CREATOR' || membership?.role === 'MODERATOR';
    if (info && !isMod && info.role !== 'ADMIN') {
      if (minKarma > 0 && info.karmaScore < minKarma) {
        throw new InsufficientSpacePermissionError(
          `Bạn cần tối thiểu ${minKarma} Karma để đăng bài trong s/${space.slug}`,
        );
      }
      if (minAgeDays > 0) {
        const ageDays = (Date.now() - new Date(info.createdAt).getTime()) / 86400_000;
        if (ageDays < minAgeDays) {
          throw new InsufficientSpacePermissionError(
            `Tài khoản phải hoạt động ít nhất ${minAgeDays} ngày để đăng bài trong s/${space.slug}`,
          );
        }
      }
    }
  }
}

export class SpaceService {
  constructor(private readonly repo: ICommunityRepository) {}

  private toSpaceContract(
    entity: SpaceEntity,
    isJoined = false,
    myRole?: SpaceMembershipRole | null,
    extras?: {
      myBan?: Space['myBan'];
      myJoinRequestStatus?: Space['myJoinRequestStatus'];
    },
  ): Space {
    const visibilityMode = entity.visibilityMode ?? (entity.isPrivate ? 'PRIVATE' : 'PUBLIC');
    return {
      id: entity.id,
      slug: entity.slug,
      name: entity.name,
      topic: entity.topic ?? 'DevOps & SRE',
      description: entity.description,
      iconUrl: entity.iconUrl,
      bannerUrl: entity.bannerUrl,
      rules: entity.rules,
      creatorId: entity.creatorId,
      membersCount: entity.memberCount,
      threadsCount: entity.threadCount,
      isPrivate: visibilityMode === 'PRIVATE',
      visibilityMode,
      status: entity.status ?? 'ACTIVE',
      requireFlair: Boolean(entity.requireFlair),
      allowedThreadTypes: entity.allowedThreadTypes ?? ['TEXT', 'LINK', 'MEDIA'],
      minKarmaToPost: entity.minKarmaToPost ?? 0,
      minAccountAgeDaysToPost: entity.minAccountAgeDaysToPost ?? 0,
      bannedKeywords: entity.bannedKeywords ?? [],
      joinQuestions: entity.joinQuestions ?? [],
      isJoined,
      myRole: myRole ?? null,
      myBan: extras?.myBan ?? null,
      myJoinRequestStatus: extras?.myJoinRequestStatus ?? null,
      createdAt: entity.createdAt,
      updatedAt: entity.updatedAt,
    };
  }

  public async createSpace(input: CreateSpaceInput, creatorId: string): Promise<Space> {
    const minAgeDays = readIntEnv('SPACE_CREATE_MIN_ACCOUNT_AGE_DAYS', 0);
    const minKarma = readIntEnv('SPACE_CREATE_MIN_KARMA', 0);
    const maxSpacesPerUser = readIntEnv('SPACE_CREATE_MAX_PER_USER', 0);

    if (minAgeDays > 0 || minKarma > 0) {
      const info = await this.repo.getUserGateInfo(creatorId);
      if (info && info.role !== 'ADMIN') {
        if (minKarma > 0 && info.karmaScore < minKarma) {
          throw new InsufficientSpacePermissionError(
            `Bạn cần tối thiểu ${minKarma} Karma để khởi tạo không gian mới`,
          );
        }
        if (minAgeDays > 0) {
          const ageDays = (Date.now() - new Date(info.createdAt).getTime()) / 86400_000;
          if (ageDays < minAgeDays) {
            throw new InsufficientSpacePermissionError(
              `Tài khoản phải hoạt động ít nhất ${minAgeDays} ngày để khởi tạo không gian mới`,
            );
          }
        }
      }
    }

    if (maxSpacesPerUser > 0) {
      const createdCount = await this.repo.countUserCreatedSpaces(creatorId);
      if (createdCount >= maxSpacesPerUser) {
        throw new InsufficientSpacePermissionError(
          `Mỗi tài khoản chỉ được tạo tối đa ${maxSpacesPerUser} không gian`,
        );
      }
    }

    const visibilityMode = input.visibilityMode ?? (input.isPrivate ? 'PRIVATE' : 'PUBLIC');
    const space = await this.repo.createSpace({
      name: input.name,
      slug: input.slug,
      topic: input.topic ?? 'DevOps & SRE',
      description: input.description || null,
      rules: input.rules || [],
      creatorId,
      isPrivate: visibilityMode === 'PRIVATE',
      visibilityMode,
    });

    return this.toSpaceContract(space, true, 'CREATOR');
  }

  public async getSpaceBySlug(slug: string, userId?: string): Promise<Space | null> {
    const space = await this.repo.findSpaceBySlug(slug);
    if (!space) return null;

    let isJoined = false;
    let myRole: SpaceMembershipRole | null = null;
    let myBan: Space['myBan'] = null;
    let myJoinRequestStatus: Space['myJoinRequestStatus'] = null;

    if (userId) {
      const [membership, ban, pendingReq] = await Promise.all([
        this.repo.getMembership(space.id, userId),
        this.repo.getActiveSpaceBan(space.id, userId),
        this.repo.getPendingJoinRequest(space.id, userId),
      ]);
      if (membership) {
        isJoined = true;
        myRole = membership.role;
      }
      if (ban) {
        myBan = { banType: ban.banType, reason: ban.reason, expiresAt: ban.expiresAt };
      }
      if (pendingReq) {
        myJoinRequestStatus = 'PENDING';
      }
    }

    return this.toSpaceContract(space, isJoined, myRole, { myBan, myJoinRequestStatus });
  }

  public async getSpaceById(id: string): Promise<Space | null> {
    const space = await this.repo.findSpaceById(id);
    return space ? this.toSpaceContract(space) : null;
  }

  public async listSpaces(
    options?: {
      limit?: number;
      offset?: number;
      topic?: string;
      q?: string;
      joinedOnly?: boolean;
    },
    userId?: string,
  ): Promise<Space[]> {
    if (options?.joinedOnly && !userId) {
      return [];
    }
    const entities = await this.repo.listSpaces({
      ...options,
      ...(options?.joinedOnly && userId ? { joinedUserId: userId } : {}),
    });
    if (!userId) {
      return entities.filter((e) => !e.isPrivate).map((e) => this.toSpaceContract(e, false, null));
    }
    const spacesWithMembership = await Promise.all(
      entities.map(async (e) => {
        const membership = await this.repo.getMembership(e.id, userId);
        return this.toSpaceContract(e, Boolean(membership), membership?.role ?? null);
      }),
    );
    return spacesWithMembership.filter((s) => !s.isPrivate || s.isJoined);
  }

  public async listSpaceTopics(): Promise<SpaceTopicStats[]> {
    return this.repo.listSpaceTopics();
  }

  public async joinSpace(spaceId: string, userId: string): Promise<void> {
    const space = await this.repo.findSpaceById(spaceId);
    if (!space) throw new SpaceNotFoundError();
    if (space.status === 'ARCHIVED') {
      throw new InsufficientSpacePermissionError('Không gian này đã được lưu trữ');
    }

    const activeBan = await this.repo.getActiveSpaceBan(spaceId, userId);
    if (activeBan?.banType === 'BANNED') {
      throw new InsufficientSpacePermissionError(
        `Bạn đã bị cấm khỏi s/${space.slug}${activeBan.reason ? `: ${activeBan.reason}` : ''}`,
      );
    }

    const visibility = space.visibilityMode ?? (space.isPrivate ? 'PRIVATE' : 'PUBLIC');
    if (visibility === 'PRIVATE' || visibility === 'RESTRICTED') {
      const existing = await this.repo.getMembership(spaceId, userId);
      if (!existing) {
        throw new InsufficientSpacePermissionError(
          visibility === 'PRIVATE'
            ? 'Không gian riêng tư cần được phê duyệt hoặc mời tham gia'
            : 'Không gian hạn chế yêu cầu gửi đơn xin gia nhập để được duyệt thành viên',
        );
      }
    }
    await this.repo.joinSpace(spaceId, userId, 'MEMBER');
  }

  public async leaveSpace(spaceId: string, userId: string): Promise<void> {
    const space = await this.repo.findSpaceById(spaceId);
    if (!space) throw new SpaceNotFoundError();
    if (space.creatorId === userId) {
      throw new InsufficientSpacePermissionError(
        'Người tạo không gian không thể rời đi trước khi chuyển nhượng quyền sở hữu',
      );
    }
    await this.repo.leaveSpace(spaceId, userId);
  }

  public async updateSpace(
    spaceId: string,
    actorId: string,
    input: UpdateSpaceInput,
    actorGlobalRole?: string,
  ): Promise<Space> {
    const isCreatorOnlyField =
      input.visibilityMode !== undefined ||
      input.isPrivate !== undefined ||
      input.status !== undefined;
    const { space } = await assertSpaceModeratorOrCreator(
      this.repo,
      spaceId,
      actorId,
      isCreatorOnlyField ? ['CREATOR'] : ['CREATOR', 'MODERATOR'],
      actorGlobalRole,
    );

    const updated = await this.repo.updateSpace(space.id, input);
    if (!updated) throw new SpaceNotFoundError();
    const membership = await this.repo.getMembership(updated.id, actorId);
    return this.toSpaceContract(updated, Boolean(membership), membership?.role ?? null);
  }

  public async listMembers(
    spaceId: string,
    actorId: string,
    actorGlobalRole?: string,
  ): Promise<SpaceMemberItem[]> {
    await assertSpaceModeratorOrCreator(
      this.repo,
      spaceId,
      actorId,
      ['CREATOR', 'MODERATOR'],
      actorGlobalRole,
    );
    return this.repo.listSpaceMembers(spaceId, 100, 0);
  }

  public async setMemberRole(
    spaceId: string,
    actorId: string,
    targetUserId: string,
    role: 'MEMBER' | 'MODERATOR',
    actorGlobalRole?: string,
  ): Promise<void> {
    const { space } = await assertSpaceModeratorOrCreator(
      this.repo,
      spaceId,
      actorId,
      ['CREATOR'],
      actorGlobalRole,
    );
    if (targetUserId === space.creatorId) {
      throw new InsufficientSpacePermissionError(
        'Không thể hạ cấp Chủ sở hữu không gian; hãy dùng tính năng chuyển nhượng quyền sở hữu',
      );
    }
    const updated = await this.repo.updateMembershipRole(spaceId, targetUserId, role);
    if (!updated) {
      throw new InsufficientSpacePermissionError('Người dùng này chưa tham gia không gian');
    }
  }

  public async transferOwnership(
    spaceId: string,
    actorId: string,
    newCreatorId: string,
    actorGlobalRole?: string,
  ): Promise<void> {
    const { space } = await assertSpaceModeratorOrCreator(
      this.repo,
      spaceId,
      actorId,
      ['CREATOR'],
      actorGlobalRole,
    );
    if (space.creatorId === newCreatorId) return;
    await this.repo.transferOwnership(spaceId, space.creatorId, newCreatorId);
  }

  public async banOrMuteMember(
    spaceId: string,
    actorId: string,
    input: BanSpaceMemberInput,
    actorGlobalRole?: string,
  ): Promise<SpaceBan> {
    const { space, membershipRole } = await assertSpaceModeratorOrCreator(
      this.repo,
      spaceId,
      actorId,
      ['CREATOR', 'MODERATOR'],
      actorGlobalRole,
    );
    if (input.userId === space.creatorId) {
      throw new InsufficientSpacePermissionError(
        'Không thể cấm hoặc tắt tiếng Chủ sở hữu không gian',
      );
    }
    const targetMembership = await this.repo.getMembership(spaceId, input.userId);
    if (
      targetMembership?.role === 'MODERATOR' &&
      membershipRole !== 'CREATOR' &&
      actorGlobalRole !== 'ADMIN'
    ) {
      throw new InsufficientSpacePermissionError('Chỉ Chủ sở hữu mới có thể xử lý Điều hành viên');
    }

    const expiresAt = input.durationDays
      ? new Date(Date.now() + input.durationDays * 86400_000).toISOString()
      : null;

    return this.repo.upsertSpaceBan({
      spaceId,
      userId: input.userId,
      banType: input.banType,
      reason: input.reason ?? '',
      expiresAt,
      bannedBy: actorId,
    });
  }

  public async unbanMember(
    spaceId: string,
    actorId: string,
    targetUserId: string,
    actorGlobalRole?: string,
  ): Promise<void> {
    await assertSpaceModeratorOrCreator(
      this.repo,
      spaceId,
      actorId,
      ['CREATOR', 'MODERATOR'],
      actorGlobalRole,
    );
    await this.repo.removeSpaceBan(spaceId, targetUserId);
  }

  public async listBans(
    spaceId: string,
    actorId: string,
    actorGlobalRole?: string,
  ): Promise<SpaceBan[]> {
    await assertSpaceModeratorOrCreator(
      this.repo,
      spaceId,
      actorId,
      ['CREATOR', 'MODERATOR'],
      actorGlobalRole,
    );
    return this.repo.listSpaceBans(spaceId);
  }

  public async requestJoinSpace(
    spaceId: string,
    userId: string,
    answers: string[],
  ): Promise<SpaceJoinRequest> {
    const space = await this.repo.findSpaceById(spaceId);
    if (!space) throw new SpaceNotFoundError();
    if (space.status === 'ARCHIVED') {
      throw new InsufficientSpacePermissionError('Không gian này đã lưu trữ');
    }
    const ban = await this.repo.getActiveSpaceBan(spaceId, userId);
    if (ban?.banType === 'BANNED') {
      throw new InsufficientSpacePermissionError('Bạn đang bị cấm khỏi không gian này');
    }
    const existing = await this.repo.getMembership(spaceId, userId);
    if (existing) {
      throw new InsufficientSpacePermissionError('Bạn đã là thành viên của không gian này');
    }
    return this.repo.createJoinRequest({ spaceId, userId, answers });
  }

  public async listJoinRequests(
    spaceId: string,
    actorId: string,
    actorGlobalRole?: string,
  ): Promise<SpaceJoinRequest[]> {
    await assertSpaceModeratorOrCreator(
      this.repo,
      spaceId,
      actorId,
      ['CREATOR', 'MODERATOR'],
      actorGlobalRole,
    );
    return this.repo.listJoinRequests(spaceId, 'PENDING');
  }

  public async reviewJoinRequest(
    spaceId: string,
    requestId: string,
    actorId: string,
    status: 'APPROVED' | 'REJECTED',
    actorGlobalRole?: string,
  ): Promise<SpaceJoinRequest> {
    await assertSpaceModeratorOrCreator(
      this.repo,
      spaceId,
      actorId,
      ['CREATOR', 'MODERATOR'],
      actorGlobalRole,
    );
    const req = await this.repo.findJoinRequestById(requestId);
    if (!req || req.spaceId !== spaceId) {
      throw new SpaceJoinRequestNotFoundError();
    }
    const reviewed = await this.repo.reviewJoinRequest(requestId, status, actorId);
    if (!reviewed) throw new SpaceJoinRequestNotFoundError();
    return reviewed;
  }

  public async createFlair(
    spaceId: string,
    input: CreateFlairInput,
    userId: string,
    actorGlobalRole?: string,
  ): Promise<SpaceFlair> {
    await assertSpaceModeratorOrCreator(
      this.repo,
      spaceId,
      userId,
      ['CREATOR', 'MODERATOR'],
      actorGlobalRole,
    );

    return this.repo.createFlair(spaceId, {
      name: input.name,
      slug: input.slug,
      colorHex: input.colorHex,
      backgroundHex: input.backgroundHex,
    });
  }

  public async listFlairs(spaceId: string, viewerId?: string): Promise<SpaceFlair[]> {
    const space = await this.repo.findSpaceById(spaceId);
    if (!space) throw new SpaceNotFoundError();
    if (space.isPrivate) {
      const membership = viewerId ? await this.repo.getMembership(spaceId, viewerId) : null;
      if (!membership) {
        throw new InsufficientSpacePermissionError(
          'Không gian riêng tư, chỉ thành viên mới có quyền xem nhãn (Flair)',
        );
      }
    }
    return this.repo.listFlairs(spaceId);
  }
}
