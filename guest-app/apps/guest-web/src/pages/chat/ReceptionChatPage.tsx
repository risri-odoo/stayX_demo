import React, { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowUp, PhoneCall } from 'lucide-react';
import { SOCKET_EVENTS } from '@stayx/shared';
import { AppShell } from '../../components/AppShell';
import { TopHeader } from '../../components/TopHeader';
import { api } from '../../services/api';
import { useSession } from '../../store/SessionContext';
import { resolveReceptionPhone } from '../../utils/contact';
import type { ChatMessageDto } from '../../types';

export function ReceptionChatPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const { t } = useTranslation();
  const { bootstrap, socket } = useSession();

  const navState = location.state as { prefill?: string; origin?: string } | null;
  const origin = navState?.origin || '/home';
  const prefill = navState?.prefill || '';
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessageDto[]>([]);
  const [receptionOnline, setReceptionOnline] = useState<boolean>(
    bootstrap?.hotel.receptionOnline ?? true,
  );
  const [text, setText] = useState(prefill);
  const [sending, setSending] = useState(false);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let active = true;
    void (async () => {
      const conv = await api.post<{ id: string; receptionOnline: boolean }>(
        '/guest/conversations',
      );
      if (!active) return;
      setConversationId(conv.id);
      setReceptionOnline(conv.receptionOnline);
      const history = await api.get<{
        receptionOnline: boolean;
        messages: ChatMessageDto[];
      }>(`/guest/conversations/${conv.id}/messages`);
      if (!active) return;
      setReceptionOnline(history.receptionOnline);
      setMessages(history.messages);
    })();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!socket || !conversationId) return;
    const handler = (msg: ChatMessageDto) => {
      if (msg.conversationId !== conversationId) return;
      setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
    };
    socket.on(SOCKET_EVENTS.CHAT_MESSAGE, handler);
    return () => {
      socket.off(SOCKET_EVENTS.CHAT_MESSAGE, handler);
    };
  }, [socket, conversationId]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = text.trim();
    if (!trimmed || !conversationId || sending) return;
    setSending(true);
    try {
      const msg = await api.post<ChatMessageDto>(
        `/guest/conversations/${conversationId}/messages`,
        { body: trimmed, idempotencyKey: crypto.randomUUID() },
      );
      setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
      setText('');
    } finally {
      setSending(false);
    }
  };

  const phone = resolveReceptionPhone(bootstrap?.hotel.receptionPhone);

  return (
    <AppShell>
      <TopHeader
        title={t('chat.title')}
        onBack={() => navigate(origin, { replace: true })}
      />

      <div className="shrink-0 px-4 py-2 border-b border-stayx-border/50 flex items-center justify-between gap-2 text-[12px]">
        <a
          href={phone.href}
          className="inline-flex items-center gap-1.5 text-stayx-navy font-semibold hover:underline truncate"
        >
          <PhoneCall className="w-3.5 h-3.5 shrink-0" />
          <span>{phone.display}</span>
        </a>
        {receptionOnline ? (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-stayx-successSoft text-stayx-success text-[11px] font-semibold shrink-0">
            <span className="w-1.5 h-1.5 rounded-full bg-stayx-success" />
            {t('chat.online')}
          </span>
        ) : (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-stayx-surface text-stayx-muted text-[11px] font-semibold shrink-0">
            <span className="w-1.5 h-1.5 rounded-full bg-stayx-muted" />
            {t('chat.offline')}
          </span>
        )}
      </div>

      <main className="flex-1 min-h-0 overflow-y-auto px-4 py-3 space-y-3">
        {messages.map((m) => {
          const isGuest = m.senderType === 'GUEST';
          const time = new Date(m.createdAt).toLocaleTimeString([], {
            hour: '2-digit',
            minute: '2-digit',
          });
          return (
            <div key={m.id} className={`flex ${isGuest ? 'justify-end' : 'justify-start'}`}>
              <div
                className={`max-w-[82%] rounded-2xl px-3.5 py-2.5 text-[13.5px] leading-snug ${
                  isGuest
                    ? 'bg-stayx-navy text-white rounded-br-md'
                    : 'bg-stayx-surface text-stayx-text rounded-bl-md border border-stayx-border'
                }`}
              >
                <p>{m.body}</p>
                <div
                  className={`mt-1 text-[10.5px] ${
                    isGuest ? 'text-white/65 text-right' : 'text-stayx-muted'
                  }`}
                >
                  {time}
                </div>
              </div>
            </div>
          );
        })}

        {/* Screen 29: Reception Offline Notice */}
        {!receptionOnline && (
          <div className="rounded-2xl bg-stayx-warnSoft border border-stayx-warnBorder px-4 py-3 text-[12.5px] text-stayx-warn leading-relaxed">
            {t('chat.offlineBanner', { phone: phone.display })}
          </div>
        )}

        <div ref={bottomRef} />
      </main>

      <form
        onSubmit={(e) => void handleSend(e)}
        className="shrink-0 px-4 py-2.5 border-t border-stayx-border bg-white flex items-center gap-2 safe-bottom"
      >
        <input
          type="text"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={t('chat.placeholder')}
          data-testid="chat-input"
          className="flex-1 h-10 px-4 rounded-full bg-stayx-surface border border-stayx-border text-[14px] outline-none focus:border-stayx-navy focus:bg-white"
        />
        <button
          type="submit"
          disabled={!text.trim() || sending}
          data-testid="chat-send-btn"
          aria-label="Send message"
          className="w-10 h-10 rounded-full bg-stayx-navy text-white flex items-center justify-center disabled:opacity-40 active:scale-95 transition shrink-0"
        >
          <ArrowUp className="w-4 h-4" strokeWidth={2.5} />
        </button>
      </form>
    </AppShell>
  );
}
