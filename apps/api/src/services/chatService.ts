import { prisma } from '../database/prisma.js';
import { Errors } from '../utils/errors.js';
import type { AuthenticatedGuestContext } from '../middleware/guestAuth.js';
import { emitEvent, receptionRoom, sessionRoom, SOCKET_EVENTS } from '../events/eventBus.js';

export class ChatService {
  async getOrCreateConversation(guest: AuthenticatedGuestContext) {
    let conversation = await prisma.chatConversation.findFirst({
      where: {
        guestSessionId: guest.sessionId,
        hotelId: guest.hotelId,
        status: 'OPEN',
      },
      orderBy: { createdAt: 'desc' },
    });

    if (!conversation) {
      conversation = await prisma.chatConversation.create({
        data: {
          hotelId: guest.hotelId,
          roomId: guest.roomId,
          guestSessionId: guest.sessionId,
          propertyId: guest.propertyId,
          status: 'OPEN',
          isDemo: guest.isDemo,
        },
      });
    }

    const hotel = await prisma.hotel.findUnique({
      where: { id: guest.hotelId },
      select: { receptionOnline: true, receptionPhone: true },
    });

    return {
      id: conversation.id,
      status: conversation.status,
      receptionOnline: hotel?.receptionOnline ?? true,
      receptionPhone: hotel?.receptionPhone ?? null,
      createdAt: conversation.createdAt.toISOString(),
    };
  }

  async listMessages(guest: AuthenticatedGuestContext, conversationId: string) {
    const conv = await prisma.chatConversation.findFirst({
      where: {
        id: conversationId,
        guestSessionId: guest.sessionId,
        hotelId: guest.hotelId,
      },
    });
    if (!conv) throw Errors.notFound('CONVERSATION_NOT_FOUND', 'Conversation not found.');

    const messages = await prisma.chatMessage.findMany({
      where: { conversationId: conv.id },
      orderBy: { createdAt: 'asc' },
    });

    const hotel = await prisma.hotel.findUnique({
      where: { id: guest.hotelId },
      select: { receptionOnline: true, receptionPhone: true },
    });

    return {
      receptionOnline: hotel?.receptionOnline ?? true,
      receptionPhone: hotel?.receptionPhone ?? null,
      messages: messages.map((m) => ({
        id: m.id,
        conversationId: m.conversationId,
        senderType: m.senderType,
        senderName: m.senderName,
        body: m.body,
        createdAt: m.createdAt.toISOString(),
      })),
    };
  }

  async sendGuestMessage(
    guest: AuthenticatedGuestContext,
    conversationId: string,
    body: string,
    idempotencyKey?: string,
  ) {
    const conv = await prisma.chatConversation.findFirst({
      where: {
        id: conversationId,
        guestSessionId: guest.sessionId,
        hotelId: guest.hotelId,
      },
    });
    if (!conv) throw Errors.notFound('CONVERSATION_NOT_FOUND', 'Conversation not found.');

    if (idempotencyKey) {
      const existing = await prisma.chatMessage.findFirst({
        where: { conversationId: conv.id, idempotencyKey },
      });
      if (existing) {
        return {
          id: existing.id,
          conversationId: existing.conversationId,
          senderType: existing.senderType,
          senderName: existing.senderName,
          body: existing.body,
          createdAt: existing.createdAt.toISOString(),
        };
      }
    }

    const msg = await prisma.chatMessage.create({
      data: {
        conversationId: conv.id,
        senderType: 'GUEST',
        senderId: guest.guestId,
        senderName: guest.guestName,
        body,
        idempotencyKey: idempotencyKey ?? null,
      },
    });

    const payload = {
      id: msg.id,
      conversationId: msg.conversationId,
      senderType: msg.senderType,
      senderName: msg.senderName,
      body: msg.body,
      createdAt: msg.createdAt.toISOString(),
    };

    emitEvent(
      [sessionRoom(guest.sessionId), receptionRoom(guest.hotelId)],
      SOCKET_EVENTS.CHAT_MESSAGE,
      payload,
    );

    return payload;
  }
}

export const chatService = new ChatService();
