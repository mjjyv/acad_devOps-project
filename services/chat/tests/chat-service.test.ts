import { describe, expect, it } from 'vitest';
import {
  CannotChatWithSelfError,
  CannotCreateSoloGroupError,
  ChannelAccessDeniedError,
  ChatService,
  DuplicateChatRequestError,
  InMemoryChatRepository,
  PresenceManager,
  SseManager,
  UserBlockedError,
} from '../src/index.js';

describe('@acad/chat-service Direct Chat, Stranger Queue, Group & Chat Threads', () => {
  it('routes stranger DM through PENDING queue -> ACCEPTED channel + threads + mark-read', async () => {
    const repo = new InMemoryChatRepository();
    const sse = new SseManager();
    const presence = new PresenceManager();
    const chat = new ChatService(repo, sse, presence);

    const aliceId = 'a0000000-0000-0000-0000-000000000001';
    const bobId = 'a0000000-0000-0000-0000-000000000002';
    repo.registerUser({ id: aliceId, username: 'alice', avatarUrl: null });
    repo.registerUser({ id: bobId, username: 'bob', avatarUrl: null });

    await expect(chat.initiateDirectChat(aliceId, aliceId, 'self')).rejects.toThrow(
      CannotChatWithSelfError,
    );

    // 1. Alice sends DM request to Bob -> PENDING
    const init = await chat.initiateDirectChat(aliceId, bobId, 'Xin chao Bob!');
    expect(init.isRequest).toBe(true);
    expect(init.request?.status).toBe('PENDING');

    // Duplicate pending throws 409 domain error
    await expect(chat.initiateDirectChat(aliceId, bobId, 'Ping again')).rejects.toThrow(
      DuplicateChatRequestError,
    );

    const bobQueue = await chat.listRequests(bobId, 'incoming');
    expect(bobQueue.incoming).toHaveLength(1);

    // 2. Bob accepts -> DIRECT channel created with initialMessage
    const accepted = await chat.respondChatRequest(init.request?.id ?? '', bobId, 'ACCEPTED');
    expect(accepted.channel?.type).toBe('DIRECT');
    expect(accepted.channel?.unreadCount).toBe(1);

    await chat.markChannelAsRead(accepted.channel?.id ?? '', bobId);
    const bobChannels = await chat.listUserChannels(bobId);
    expect(bobChannels[0]?.unreadCount).toBe(0);

    // 3. Nested Chat Thread reply
    const listed = await chat.listMessages(accepted.channel?.id ?? '', bobId);
    const parentMsg = listed.messages[0];
    expect(parentMsg).toBeDefined();

    const reply = await chat.sendMessage(bobId, {
      channelId: accepted.channel?.id,
      parentMessageId: parentMsg?.id,
      content: 'Chao Alice!',
    });
    expect(reply.parentMessageId).toBe(parentMsg?.id);

    const threadReplies = await chat.listMessages(accepted.channel?.id ?? '', aliceId, {
      parentMessageId: parentMsg?.id,
    });
    expect(threadReplies.messages).toHaveLength(1);
    expect(threadReplies.messages[0]?.content).toBe('Chao Alice!');

    // Pure-image attachment message without text
    const imageMsg = await chat.sendMessage(aliceId, {
      channelId: accepted.channel?.id,
      content: '',
      attachments: [{ type: 'IMAGE', url: 'https://cdn.acad.vn/uploads/a.png', title: 'a.png' }],
    });
    expect(imageMsg.attachments).toHaveLength(1);
    expect(imageMsg.attachments[0]?.type).toBe('IMAGE');
  });

  it('enforces BLOCKED anti-harassment and prevents solo groups', async () => {
    const repo = new InMemoryChatRepository();
    const chat = new ChatService(repo, new SseManager(), new PresenceManager());

    const u1 = 'a0000000-0000-0000-0000-000000000011';
    const u2 = 'a0000000-0000-0000-0000-000000000012';
    repo.registerUser({ id: u1, username: 'spammer', avatarUrl: null });
    repo.registerUser({ id: u2, username: 'target', avatarUrl: null });

    const req = await chat.initiateDirectChat(u1, u2, 'spam');
    await chat.respondChatRequest(req.request?.id ?? '', u2, 'BLOCKED');

    await expect(chat.initiateDirectChat(u1, u2, 'more spam')).rejects.toThrow(UserBlockedError);
    await expect(chat.createGroupChannel(u1, 'Solo', [u1])).rejects.toThrow(
      CannotCreateSoloGroupError,
    );
  });

  it('Fix-01: returns root messages in chronological ASC order and populates otherMember', async () => {
    const repo = new InMemoryChatRepository();
    const chat = new ChatService(repo, new SseManager(), new PresenceManager());

    const u1 = 'a0000000-0000-0000-0000-000000000021';
    const u2 = 'a0000000-0000-0000-0000-000000000022';
    repo.registerUser({ id: u1, username: 'sender_one', avatarUrl: null });
    repo.registerUser({ id: u2, username: 'peer_two', avatarUrl: null });

    const req = await chat.initiateDirectChat(u1, u2, 'msg-1');
    const acc = await chat.respondChatRequest(req.request?.id ?? '', u2, 'ACCEPTED');
    const chId = acc.channel?.id ?? '';

    await new Promise((r) => setTimeout(r, 5));
    await chat.sendMessage(u2, { channelId: chId, content: 'msg-2' });
    await new Promise((r) => setTimeout(r, 5));
    await chat.sendMessage(u1, { channelId: chId, content: 'msg-3' });

    const listed = await chat.listMessages(chId, u1, { limit: 10 });
    expect(listed.messages.map((m) => m.content)).toEqual(['msg-1', 'msg-2', 'msg-3']);

    // Check hydrated otherMember on DIRECT channel
    const chs = await chat.listUserChannels(u1);
    expect(chs[0]?.otherMember?.username).toBe('peer_two');
  });

  it('Fix-02: enforces group consent invites (creator-only membership until accepted + BLOCKED protection)', async () => {
    const repo = new InMemoryChatRepository();
    const chat = new ChatService(repo, new SseManager(), new PresenceManager());

    const creator = 'a0000000-0000-0000-0000-000000000031';
    const alice = 'a0000000-0000-0000-0000-000000000032';
    const bob = 'a0000000-0000-0000-0000-000000000033';
    repo.registerUser({ id: creator, username: 'group_owner', avatarUrl: null });
    repo.registerUser({ id: alice, username: 'alice_consent', avatarUrl: null });
    repo.registerUser({ id: bob, username: 'bob_block', avatarUrl: null });

    const group = await chat.createGroupChannel(creator, 'Test Group Consent', [alice, bob]);
    expect(group.membersCount).toBe(1);
    expect(group.pendingInvitesCount).toBe(2);
    expect(group.myRole).toBe('OWNER');

    // Invitees cannot access group channel before accepting
    await expect(chat.listMessages(group.id, alice)).rejects.toThrow(ChannelAccessDeniedError);
    expect(await chat.listUserChannels(alice)).toHaveLength(0);

    // Alice accepts -> enters group
    const aliceInvites = await chat.listGroupInvites(alice, 'incoming');
    expect(aliceInvites.incoming).toHaveLength(1);
    const aliceRes = await chat.respondGroupInvite(
      aliceInvites.incoming[0]?.id ?? '',
      alice,
      'ACCEPTED',
    );
    expect(aliceRes.channel?.membersCount).toBe(2);
    expect(await chat.listUserChannels(alice)).toHaveLength(1);

    // Bob blocks -> future re-invites rejected with UserBlockedError
    const bobInvites = await chat.listGroupInvites(bob, 'incoming');
    await chat.respondGroupInvite(bobInvites.incoming[0]?.id ?? '', bob, 'BLOCKED');
    await expect(chat.inviteToGroup(group.id, creator, [bob])).rejects.toThrow(UserBlockedError);

    // Alice leaves group voluntarily
    await chat.leaveChannel(group.id, alice);
    expect(await chat.listUserChannels(alice)).toHaveLength(0);
  });
});
