import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isMessageFromMe,
  mergeConversationPreviews,
  toConversation,
  toMessage,
} from '../src/utils/messaging.js';

const sentMessage = {
  id: 'message-1',
  text: 'I can pay PHP 50.00 instead.',
  sender: 'provider',
  senderId: 'account-1',
  createdAt: '2026-12-07T12:16:00.000Z',
};

const conversationPreview = {
  id: 'SR-0168',
  participantId: 'provider-1',
  name: 'Fred Besmonte',
  lastMessage: sentMessage.text,
  lastMessageId: sentMessage.id,
  lastMessageSender: sentMessage.sender,
  lastMessageSenderId: sentMessage.senderId,
  lastMessageAt: sentMessage.createdAt,
  hasUnread: false,
};

test('message ownership uses senderId even when a dual-role account changes viewer', () => {
  assert.equal(toMessage(sentMessage, 'account-1', 'customer').fromMe, true);
  assert.equal(toMessage(sentMessage, 'another-account', 'provider').fromMe, false);
});

test('role-based ownership remains a fallback for older message responses', () => {
  const legacyMessage = { ...sentMessage, senderId: null, sender: 'customer' };
  assert.equal(isMessageFromMe(legacyMessage, 'account-1', 'customer'), true);
  assert.equal(isMessageFromMe(legacyMessage, 'account-1', 'provider'), false);
});

test('latest-message previews identify messages sent by the signed-in user', () => {
  const conversation = toConversation(conversationPreview, 'account-1', 'customer');
  assert.equal(conversation.messages.length, 1);
  assert.equal(conversation.messages[0].fromMe, true);
  assert.equal(conversation.messages[0].sentAt, sentMessage.createdAt);
});

test('inbox polling preserves every loaded message in the active chat', () => {
  const loadedMessages = [
    { id: 'message-0', fromMe: false, text: 'Provider reply', sentAt: '2026-12-07T12:14:00.000Z' },
    toMessage(sentMessage, 'account-1', 'customer'),
  ];
  const previous = [
    { id: 'SR-0168', participant: { id: 'provider-1' }, messages: loadedMessages },
  ];
  const incoming = [
    {
      ...toConversation(conversationPreview, 'account-1', 'customer'),
      unreadCount: 1,
    },
  ];

  const merged = mergeConversationPreviews(previous, incoming, 'SR-0168');
  assert.deepEqual(merged[0].messages, loadedMessages);
  assert.equal(merged[0].unreadCount, 1, 'fresh inbox metadata is still applied');
});

test('inbox polling still updates inactive previews and retains new empty threads', () => {
  const previous = [
    {
      id: 'SR-0168',
      participant: { id: 'provider-1' },
      messages: [{ id: 'old', fromMe: false, text: 'Old preview', sentAt: null }],
    },
    { id: 'SR-0170', participant: { id: 'provider-2' }, messages: [] },
  ];
  const incoming = [toConversation(conversationPreview, 'account-1', 'customer')];

  const merged = mergeConversationPreviews(previous, incoming, null);
  assert.equal(merged.length, 2);
  assert.equal(merged[0].messages[0].id, sentMessage.id);
  assert.equal(merged[1].id, 'SR-0170');
});
