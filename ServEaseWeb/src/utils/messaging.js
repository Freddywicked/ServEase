export const isMessageFromMe = (message, currentUserId, viewer) => {
  if (currentUserId && message?.senderId) return message.senderId === currentUserId;
  return message?.sender === viewer;
};

export const toMessage = (message, currentUserId, viewer) => ({
  id: message.id,
  fromMe: isMessageFromMe(message, currentUserId, viewer),
  text: message.text,
  sentAt: message.createdAt,
});

export const toConversation = (conversation, currentUserId, viewer) => ({
  id: conversation.id,
  participant: {
    id: conversation.participantId,
    name: conversation.name,
    avatarUrl: conversation.avatarUrl || null,
    online: Boolean(conversation.isOnline),
  },
  unreadCount: conversation.hasUnread ? 1 : 0,
  messages: conversation.lastMessage
    ? [
        toMessage(
          {
            id: conversation.lastMessageId || `${conversation.id}-last`,
            senderId: conversation.lastMessageSenderId,
            sender: conversation.lastMessageSender,
            text: conversation.lastMessage,
            createdAt: conversation.lastMessageAt || null,
          },
          currentUserId,
          viewer
        ),
      ]
    : [],
});

export const mergeConversationPreviews = (previous, incoming, activeChatId) => {
  const previousById = new Map(previous.map((conversation) => [conversation.id, conversation]));
  const merged = incoming.map((conversation) => {
    const existing = previousById.get(conversation.id);
    if (conversation.id === activeChatId && existing) {
      return { ...conversation, messages: existing.messages };
    }
    return conversation;
  });

  // Keep a locally opened, empty thread until the backend returns it.
  const localOnly = previous.filter(
    (conversation) =>
      conversation.messages.length === 0 && !incoming.some((item) => item.id === conversation.id)
  );
  return [...merged, ...localOnly];
};
