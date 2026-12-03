import type {
  ChatAttachment,
  ChatChannel,
  ChatGroupInvite,
  ChatMemberSummary,
  ChatMessage,
  ChatRequest,
  SendMessageInput,
} from '@acad/contracts';
import type { PresenceManager } from '../realtime/presence-manager.js';
import type { SseManager } from '../realtime/sse-manager.js';
import type {
  ChatChannelEntity,
  ChatGroupInviteEntity,
  ChatMessageEntity,
  IChatRepository,
  MessageListOptions,
} from '../repository/chat-repository.js';

export class ChatChannelNotFoundError extends Error {
  constructor(channelId: string) {
    super(`Không tìm thấy phòng chat với mã định danh: ${channelId}`);
    this.name = 'ChatChannelNotFoundError';
  }
}

export class ChatRequestNotFoundError extends Error {
  constructor(requestId: string) {
    super(`Không tìm thấy yêu cầu trò chuyện với mã định danh: ${requestId}`);
    this.name = 'ChatRequestNotFoundError';
  }
}

export class ParentMessageNotFoundError extends Error {
  constructor(parentId: string) {
    super(`Không tìm thấy tin nhắn gốc của nhánh thảo luận con: ${parentId}`);
    this.name = 'ParentMessageNotFoundError';
  }
}

export class NotChannelMemberError extends Error {
  constructor() {
    super('Bạn không phải là thành viên của phòng chat này');
    this.name = 'NotChannelMemberError';
  }
}

export class UserBlockedError extends Error {
  constructor() {
    super('Bạn đã bị chặn bởi người dùng này và không thể gửi tin nhắn');
    this.name = 'UserBlockedError';
  }
}

export class DuplicateChatRequestError extends Error {
  constructor() {
    super('Yêu cầu trò chuyện của bạn đã được gửi trước đó và đang chờ phản hồi');
    this.name = 'DuplicateChatRequestError';
  }
}

export class CannotChatWithSelfError extends Error {
  constructor() {
    super('Không thể bắt đầu cuộc trò chuyện với chính mình');
    this.name = 'CannotChatWithSelfError';
  }
}

export class RecipientNotFoundError extends Error {
  constructor(recipientId: string) {
    super(`Không tìm thấy người nhận với mã định danh: ${recipientId}`);
    this.name = 'RecipientNotFoundError';
  }
}

export class CannotCreateSoloGroupError extends Error {
  constructor() {
    super('Phòng chat nhóm cần tối thiểu 1 thành viên khác để gửi lời mời');
    this.name = 'CannotCreateSoloGroupError';
  }
}

export class GroupInviteNotFoundError extends Error {
  constructor(inviteId: string) {
    super(`Không tìm thấy lời mời nhóm với mã định danh: ${inviteId}`);
    this.name = 'GroupInviteNotFoundError';
  }
}

export class NotGroupAdminError extends Error {
  constructor() {
    super('Chỉ người tạo hoặc quản trị viên nhóm mới có quyền mời thêm thành viên');
    this.name = 'NotGroupAdminError';
  }
}

export class CannotLeaveDirectChannelError extends Error {
  constructor() {
    super('Không thể rời khỏi hội thoại 1-1; bạn chỉ có thể rời khỏi phòng chat nhóm');
    this.name = 'CannotLeaveDirectChannelError';
  }
}

export class ChatService {
  constructor(
    private readonly repo: IChatRepository,
    private readonly sseManager: SseManager,
    private readonly presenceManager: PresenceManager,
  ) {}

  public async initiateDirectChat(
    senderId: string,
    recipientId: string,
    initialMessage: string,
  ): Promise<{
    isRequest: boolean;
    channel?: ChatChannel | undefined;
    request?: ChatRequest | undefined;
  }> {
    if (senderId === recipientId) {
      throw new CannotChatWithSelfError();
    }

    const recipient = await this.repo.findUserById(recipientId);
    if (!recipient) {
      throw new RecipientNotFoundError(recipientId);
    }

    const existingReq = await this.repo.findChatRequestBetween(senderId, recipientId);
    if (existingReq?.status === 'BLOCKED') {
      throw new UserBlockedError();
    }

    const existingChannel = await this.repo.findDirectChannelBetween(senderId, recipientId);
    if (existingChannel) {
      await this.sendMessage(senderId, {
        channelId: existingChannel.id,
        content: initialMessage,
      });
      const hydrated = await this.hydrateChannel(existingChannel, senderId);
      return { isRequest: false, channel: hydrated };
    }

    if (existingReq?.status === 'PENDING') {
      if (existingReq.senderId === senderId) {
        throw new DuplicateChatRequestError();
      }
      // Người nhận chủ động gửi tin ngược lại -> tự động ACCEPT luôn
      const accepted = await this.respondChatRequest(existingReq.id, senderId, 'ACCEPTED');
      if (accepted.channel) {
        await this.sendMessage(senderId, {
          channelId: accepted.channel.id,
          content: initialMessage,
        });
        return { isRequest: false, channel: accepted.channel };
      }
    }

    const requestEntity = await this.repo.createChatRequest({
      senderId,
      receiverId: recipientId,
      initialMessage,
    });
    const sender = await this.repo.findUserById(senderId);

    const requestDto: ChatRequest = {
      id: requestEntity.id,
      senderId: requestEntity.senderId,
      senderUsername: sender?.username ?? 'Unknown',
      senderAvatarUrl: sender?.avatarUrl ?? null,
      receiverId: requestEntity.receiverId,
      receiverUsername: recipient.username,
      receiverAvatarUrl: recipient.avatarUrl,
      initialMessage: requestEntity.initialMessage,
      status: requestEntity.status,
      createdAt: requestEntity.createdAt.toISOString(),
      updatedAt: requestEntity.updatedAt.toISOString(),
    };

    this.sseManager.sendToUser(recipientId, 'chat_request:new', requestDto);
    return { isRequest: true, request: requestDto };
  }

  public async respondChatRequest(
    requestId: string,
    responderId: string,
    action: 'ACCEPTED' | 'IGNORED' | 'BLOCKED',
  ): Promise<{ request: ChatRequest; channel?: ChatChannel | undefined }> {
    const existing = await this.repo.findChatRequestById(requestId);
    if (!existing) {
      throw new ChatRequestNotFoundError(requestId);
    }
    if (existing.receiverId !== responderId) {
      throw new NotChannelMemberError();
    }

    if (action !== 'ACCEPTED') {
      const updated = await this.repo.updateChatRequestStatus(requestId, action);
      const sender = await this.repo.findUserById(existing.senderId);
      const receiver = await this.repo.findUserById(existing.receiverId);
      const requestDto: ChatRequest = {
        id: existing.id,
        senderId: existing.senderId,
        senderUsername: sender?.username ?? 'Unknown',
        senderAvatarUrl: sender?.avatarUrl ?? null,
        receiverId: existing.receiverId,
        receiverUsername: receiver?.username,
        receiverAvatarUrl: receiver?.avatarUrl ?? null,
        initialMessage: existing.initialMessage,
        status: updated?.status ?? action,
        createdAt: existing.createdAt.toISOString(),
        updatedAt: (updated?.updatedAt ?? new Date()).toISOString(),
      };
      this.sseManager.sendToUser(existing.senderId, 'chat_request:updated', requestDto);
      return { request: requestDto };
    }

    let channel = await this.repo.findDirectChannelBetween(existing.senderId, existing.receiverId);
    if (!channel) {
      channel = await this.repo.createChannel({
        type: 'DIRECT',
        creatorId: existing.senderId,
      });
      await this.repo.addMember(channel.id, existing.senderId);
      await this.repo.addMember(channel.id, existing.receiverId);

      await this.repo.createMessage({
        channelId: channel.id,
        senderId: existing.senderId,
        content: existing.initialMessage,
      });
    }

    const updated = await this.repo.updateChatRequestStatus(requestId, 'ACCEPTED', channel.id);
    const [sender, receiver] = await Promise.all([
      this.repo.findUserById(existing.senderId),
      this.repo.findUserById(existing.receiverId),
    ]);

    const channelForReceiver = await this.hydrateChannel(channel, existing.receiverId);
    const channelForSender = await this.hydrateChannel(channel, existing.senderId);

    const requestDto: ChatRequest = {
      id: existing.id,
      senderId: existing.senderId,
      senderUsername: sender?.username ?? 'Unknown',
      senderAvatarUrl: sender?.avatarUrl ?? null,
      receiverId: existing.receiverId,
      receiverUsername: receiver?.username,
      receiverAvatarUrl: receiver?.avatarUrl ?? null,
      initialMessage: existing.initialMessage,
      status: 'ACCEPTED',
      createdAt: existing.createdAt.toISOString(),
      updatedAt: (updated?.updatedAt ?? new Date()).toISOString(),
    };

    this.sseManager.sendToUser(existing.senderId, 'chat_request:updated', requestDto);
    this.sseManager.sendToUser(existing.senderId, 'channel:created', channelForSender);
    this.sseManager.sendToUser(existing.receiverId, 'channel:created', channelForReceiver);

    return { request: requestDto, channel: channelForReceiver };
  }

  public async cancelChatRequest(requestId: string, senderId: string): Promise<void> {
    const existing = await this.repo.findChatRequestById(requestId);
    if (!existing) {
      throw new ChatRequestNotFoundError(requestId);
    }
    if (existing.senderId !== senderId) {
      throw new NotChannelMemberError();
    }
    await this.repo.deleteChatRequest(requestId);
  }

  public async listRequests(
    userId: string,
    direction: 'incoming' | 'sent' | 'all' = 'incoming',
  ): Promise<{ incoming: ChatRequest[]; sent: ChatRequest[] }> {
    const [incomingEntities, sentEntities] = await Promise.all([
      direction === 'sent' ? Promise.resolve([]) : this.repo.listPendingRequestsForReceiver(userId),
      direction === 'incoming'
        ? Promise.resolve([])
        : this.repo.listPendingRequestsForSender(userId),
    ]);

    const hydrateList = async (
      entities: Awaited<ReturnType<IChatRepository['listPendingRequestsForReceiver']>>,
    ) =>
      Promise.all(
        entities.map(async (req) => {
          const [sender, receiver] = await Promise.all([
            this.repo.findUserById(req.senderId),
            this.repo.findUserById(req.receiverId),
          ]);
          return {
            id: req.id,
            senderId: req.senderId,
            senderUsername: sender?.username ?? 'Unknown',
            senderAvatarUrl: sender?.avatarUrl ?? null,
            receiverId: req.receiverId,
            receiverUsername: receiver?.username,
            receiverAvatarUrl: receiver?.avatarUrl ?? null,
            initialMessage: req.initialMessage,
            status: req.status,
            createdAt: req.createdAt.toISOString(),
            updatedAt: req.updatedAt.toISOString(),
          } satisfies ChatRequest;
        }),
      );

    const [incoming, sent] = await Promise.all([
      hydrateList(incomingEntities),
      hydrateList(sentEntities),
    ]);
    return { incoming, sent };
  }

  private async hydrateGroupInvite(invite: ChatGroupInviteEntity): Promise<ChatGroupInvite> {
    const [channel, inviter, invitee] = await Promise.all([
      this.repo.findChannelById(invite.channelId),
      this.repo.findUserById(invite.inviterId),
      this.repo.findUserById(invite.inviteeId),
    ]);
    return {
      id: invite.id,
      channelId: invite.channelId,
      channelName: channel?.name ?? 'Nhóm thảo luận',
      inviterId: invite.inviterId,
      inviterUsername: inviter?.username ?? 'Unknown',
      inviterAvatarUrl: inviter?.avatarUrl ?? null,
      inviteeId: invite.inviteeId,
      inviteeUsername: invitee?.username,
      inviteeAvatarUrl: invitee?.avatarUrl ?? null,
      status: invite.status,
      createdAt: invite.createdAt.toISOString(),
      updatedAt: invite.updatedAt.toISOString(),
    };
  }

  public async createGroupChannel(
    creatorId: string,
    name: string,
    memberIds: string[],
  ): Promise<ChatChannel> {
    const uniqueOtherIds = Array.from(new Set(memberIds.filter((id) => id !== creatorId)));
    if (uniqueOtherIds.length === 0) {
      throw new CannotCreateSoloGroupError();
    }

    const validOtherIds: string[] = [];
    for (const uid of uniqueOtherIds) {
      const user = await this.repo.findUserById(uid);
      if (!user) throw new RecipientNotFoundError(uid);
      const directReq = await this.repo.findChatRequestBetween(creatorId, uid);
      if (directReq?.status === 'BLOCKED') {
        throw new UserBlockedError();
      }
      validOtherIds.push(uid);
    }

    const channel = await this.repo.createChannel({
      type: 'GROUP',
      name: name.trim(),
      creatorId,
    });

    // Fix-02: Chỉ thêm creator vào phòng ngay lập tức; người khác nhận lời mời PENDING
    await this.repo.addMember(channel.id, creatorId, 'OWNER');

    for (const uid of validOtherIds) {
      const inviteEntity = await this.repo.upsertGroupInvite({
        channelId: channel.id,
        inviterId: creatorId,
        inviteeId: uid,
      });
      const inviteDto = await this.hydrateGroupInvite(inviteEntity);
      this.sseManager.sendToUser(uid, 'group_invite:new', inviteDto);
    }

    return this.hydrateChannel(channel, creatorId);
  }

  public async inviteToGroup(
    channelId: string,
    inviterId: string,
    memberIds: string[],
  ): Promise<ChatGroupInvite[]> {
    const channel = await this.repo.findChannelById(channelId);
    if (channel?.type !== 'GROUP') {
      throw new ChatChannelNotFoundError(channelId);
    }

    const members = await this.repo.getChannelMembers(channelId);
    const inviterMember = members.find((m) => m.userId === inviterId);
    if (!inviterMember) {
      throw new NotChannelMemberError();
    }
    const isAdmin =
      channel.creatorId === inviterId ||
      inviterMember.role === 'OWNER' ||
      inviterMember.role === 'ADMIN';
    if (!isAdmin) {
      throw new NotGroupAdminError();
    }

    const memberSet = new Set(members.map((m) => m.userId));
    const uniqueTargets = Array.from(
      new Set(memberIds.filter((id) => id !== inviterId && !memberSet.has(id))),
    );

    const createdInvites: ChatGroupInvite[] = [];
    for (const uid of uniqueTargets) {
      const user = await this.repo.findUserById(uid);
      if (!user) throw new RecipientNotFoundError(uid);

      const [directReq, existingGroupInv] = await Promise.all([
        this.repo.findChatRequestBetween(inviterId, uid),
        this.repo.findGroupInvite(channelId, uid),
      ]);
      if (directReq?.status === 'BLOCKED' || existingGroupInv?.status === 'BLOCKED') {
        throw new UserBlockedError();
      }

      const inv = await this.repo.upsertGroupInvite({
        channelId,
        inviterId,
        inviteeId: uid,
      });
      const dto = await this.hydrateGroupInvite(inv);
      createdInvites.push(dto);
      this.sseManager.sendToUser(uid, 'group_invite:new', dto);
    }

    return createdInvites;
  }

  public async listGroupInvites(
    userId: string,
    direction: 'incoming' | 'sent' | 'all' = 'incoming',
  ): Promise<{ incoming: ChatGroupInvite[]; sent: ChatGroupInvite[] }> {
    const [incomingEntities, sentEntities] = await Promise.all([
      direction === 'sent'
        ? Promise.resolve([])
        : this.repo.listPendingGroupInvitesForInvitee(userId),
      direction === 'incoming'
        ? Promise.resolve([])
        : this.repo.listPendingGroupInvitesForInviter(userId),
    ]);

    const [incoming, sent] = await Promise.all([
      Promise.all(incomingEntities.map((inv) => this.hydrateGroupInvite(inv))),
      Promise.all(sentEntities.map((inv) => this.hydrateGroupInvite(inv))),
    ]);
    return { incoming, sent };
  }

  public async respondGroupInvite(
    inviteId: string,
    responderId: string,
    action: 'ACCEPTED' | 'DECLINED' | 'BLOCKED',
  ): Promise<{ invite: ChatGroupInvite; channel?: ChatChannel | undefined }> {
    const existing = await this.repo.findGroupInviteById(inviteId);
    if (!existing) {
      throw new GroupInviteNotFoundError(inviteId);
    }
    if (existing.inviteeId !== responderId) {
      throw new NotChannelMemberError();
    }

    const updated = await this.repo.updateGroupInviteStatus(inviteId, action);
    const inviteDto = await this.hydrateGroupInvite(updated ?? existing);

    if (action !== 'ACCEPTED') {
      this.sseManager.sendToUser(existing.inviterId, 'group_invite:updated', inviteDto);
      return { invite: inviteDto };
    }

    await this.repo.addMember(existing.channelId, responderId, 'MEMBER');
    const channel = await this.repo.findChannelById(existing.channelId);
    const channelDto = channel ? await this.hydrateChannel(channel, responderId) : undefined;

    this.sseManager.sendToUser(existing.inviterId, 'group_invite:updated', inviteDto);
    if (channelDto) {
      this.sseManager.sendToUser(responderId, 'channel:created', channelDto);
    }

    return { invite: inviteDto, channel: channelDto };
  }

  public async cancelGroupInvite(inviteId: string, actorId: string): Promise<void> {
    const existing = await this.repo.findGroupInviteById(inviteId);
    if (!existing) {
      throw new GroupInviteNotFoundError(inviteId);
    }
    if (existing.inviterId !== actorId) {
      throw new NotGroupAdminError();
    }
    await this.repo.deleteGroupInvite(inviteId);
  }

  public async leaveChannel(channelId: string, userId: string): Promise<void> {
    const channel = await this.repo.findChannelById(channelId);
    if (!channel) {
      throw new ChatChannelNotFoundError(channelId);
    }
    if (channel.type !== 'GROUP') {
      throw new CannotLeaveDirectChannelError();
    }
    const isMember = await this.repo.isMember(channelId, userId);
    if (!isMember) {
      throw new NotChannelMemberError();
    }
    await this.repo.removeMember(channelId, userId);
  }

  public async listUserChannels(userId: string): Promise<ChatChannel[]> {
    const channels = await this.repo.listUserChannels(userId);
    return Promise.all(channels.map((ch) => this.hydrateChannel(ch, userId)));
  }

  public async sendMessage(senderId: string, input: SendMessageInput): Promise<ChatMessage> {
    if (!input.channelId) {
      throw new ChatChannelNotFoundError('missing');
    }

    const channel = await this.repo.findChannelById(input.channelId);
    if (!channel) {
      throw new ChatChannelNotFoundError(input.channelId);
    }

    const isMember = await this.repo.isMember(channel.id, senderId);
    if (!isMember) {
      throw new NotChannelMemberError();
    }

    if (channel.type === 'DIRECT') {
      const members = await this.repo.getChannelMembers(channel.id);
      const other = members.find((m) => m.userId !== senderId);
      if (other) {
        const req = await this.repo.findChatRequestBetween(senderId, other.userId);
        if (req?.status === 'BLOCKED') {
          throw new UserBlockedError();
        }
      }
    }

    if (input.parentMessageId) {
      const parent = await this.repo.findMessageById(input.parentMessageId);
      if (!parent || parent.channelId !== channel.id) {
        throw new ParentMessageNotFoundError(input.parentMessageId);
      }
    }

    const entity = await this.repo.createMessage({
      channelId: channel.id,
      senderId,
      parentMessageId: input.parentMessageId,
      content: input.content,
      attachments: input.attachments,
    });

    await this.repo.updateLastRead(channel.id, senderId, entity.id);

    const dto = await this.mapMessageToDto(entity);
    const members = await this.repo.getChannelMembers(channel.id);
    this.sseManager.broadcastToChannel(
      members.map((m) => m.userId),
      'message:new',
      dto,
    );

    return dto;
  }

  public async listMessages(
    channelId: string,
    userId: string,
    options?: MessageListOptions,
  ): Promise<{ messages: ChatMessage[]; nextCursor: string | null }> {
    const channel = await this.repo.findChannelById(channelId);
    if (!channel) {
      throw new ChatChannelNotFoundError(channelId);
    }
    const isMember = await this.repo.isMember(channelId, userId);
    if (!isMember) {
      throw new NotChannelMemberError();
    }

    const limit = Math.min(Math.max(options?.limit ?? 50, 1), 100);
    const raw = await this.repo.listMessages(channelId, { ...options, limit: limit + 1 });
    const hasMore = raw.length > limit;
    const page = hasMore ? raw.slice(0, limit) : raw;

    const messages = await Promise.all(page.map((m) => this.mapMessageToDto(m)));
    const last = page[page.length - 1];
    const nextCursor =
      hasMore && last
        ? Buffer.from(`${last.createdAt.getTime()}:${last.id}`, 'utf8').toString('base64url')
        : null;

    // Fix-01: Truy vấn root lấy N tin mới nhất (DESC) rồi đảo về thứ tự thời gian (cũ -> mới)
    if (!options?.parentMessageId) {
      messages.reverse();
    }

    return { messages, nextCursor };
  }

  public async markChannelAsRead(
    channelId: string,
    userId: string,
    messageId?: string,
  ): Promise<void> {
    const channel = await this.repo.findChannelById(channelId);
    if (!channel) throw new ChatChannelNotFoundError(channelId);

    const isMember = await this.repo.isMember(channelId, userId);
    if (!isMember) throw new NotChannelMemberError();

    const targetMessageId = messageId ?? (await this.repo.getLatestMessage(channelId))?.id;
    if (targetMessageId) {
      await this.repo.updateLastRead(channelId, userId, targetMessageId);
    }
  }

  public async notifyTyping(channelId: string, userId: string, isTyping: boolean): Promise<void> {
    const isMember = await this.repo.isMember(channelId, userId);
    if (!isMember) throw new NotChannelMemberError();

    await this.presenceManager.setTyping(channelId, userId, isTyping);
    const user = await this.repo.findUserById(userId);
    const members = await this.repo.getChannelMembers(channelId);
    const otherIds = members.map((m) => m.userId).filter((uid) => uid !== userId);

    this.sseManager.broadcastToChannel(otherIds, 'typing:update', {
      channelId,
      userId,
      username: user?.username ?? 'Unknown',
      isTyping,
    });
  }

  private async hydrateChannel(channel: ChatChannelEntity, viewerId: string): Promise<ChatChannel> {
    const [members, latestMsg, unreadCount, pendingInvitesCount] = await Promise.all([
      this.repo.getChannelMembers(channel.id),
      this.repo.getLatestMessage(channel.id),
      this.repo.countUnreadMessages(channel.id, viewerId),
      channel.type === 'GROUP'
        ? this.repo.countPendingGroupInvites(channel.id)
        : Promise.resolve(0),
    ]);

    let resolvedName = channel.name;
    let otherMember: ChatMemberSummary | null = null;
    if (channel.type === 'DIRECT') {
      const other = members.find((m) => m.userId !== viewerId);
      if (other) {
        const otherUser = await this.repo.findUserById(other.userId);
        if (otherUser) {
          otherMember = {
            id: otherUser.id,
            username: otherUser.username,
            avatarUrl: otherUser.avatarUrl,
          };
          if (!resolvedName) {
            resolvedName = otherUser.username;
          }
        }
      }
    }

    const viewerMember = members.find((m) => m.userId === viewerId);

    return {
      id: channel.id,
      type: channel.type,
      name: resolvedName,
      creatorId: channel.creatorId,
      membersCount: members.length,
      pendingInvitesCount: channel.type === 'GROUP' ? pendingInvitesCount : undefined,
      myRole: viewerMember?.role,
      otherMember,
      lastMessage: latestMsg ? await this.mapMessageToDto(latestMsg) : null,
      unreadCount,
      createdAt: channel.createdAt.toISOString(),
      updatedAt: channel.updatedAt.toISOString(),
    };
  }

  private async mapMessageToDto(entity: ChatMessageEntity): Promise<ChatMessage> {
    const sender = await this.repo.findUserById(entity.senderId);
    return {
      id: entity.id,
      channelId: entity.channelId,
      senderId: entity.senderId,
      senderUsername: sender?.username ?? 'Unknown',
      senderAvatarUrl: sender?.avatarUrl ?? null,
      parentMessageId: entity.parentMessageId,
      content: entity.content,
      attachments: (entity.attachments ?? []) as ChatAttachment[],
      repliesCount: entity.repliesCount ?? 0,
      isDeleted: entity.isDeleted,
      createdAt: entity.createdAt.toISOString(),
    };
  }
}
