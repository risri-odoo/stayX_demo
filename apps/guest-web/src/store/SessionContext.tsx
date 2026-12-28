import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from 'react';
import { io, type Socket } from 'socket.io-client';
import { SOCKET_EVENTS } from '@stayx/shared';
import i18n from '../i18n';
import { api, ApiClientError } from '../services/api';
import type { BootstrapResponse, QrResolveResponse } from '../types';

interface SessionContextValue {
  bootstrap: BootstrapResponse | null;
  qrContext: QrResolveResponse | null;
  qrToken: string | null;
  isLoading: boolean;
  isExpired: boolean;
  isOnline: boolean;
  socket: Socket | null;
  setQrData: (token: string, data: QrResolveResponse) => void;
  refreshBootstrap: () => Promise<BootstrapResponse | null>;
  setLanguage: (lang: string) => Promise<void>;
  markExpired: () => void;
  logout: () => Promise<void>;
}

const SessionContext = createContext<SessionContextValue | null>(null);

const SOCKET_URL = (import.meta.env.VITE_SOCKET_URL as string | undefined)?.trim() || undefined;

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const [bootstrap, setBootstrap] = useState<BootstrapResponse | null>(null);
  const [qrToken, setQrToken] = useState<string | null>(() =>
    sessionStorage.getItem('stayx_qr_token'),
  );
  const [qrContext, setQrContext] = useState<QrResolveResponse | null>(() => {
    try {
      const raw = sessionStorage.getItem('stayx_qr_ctx');
      return raw ? (JSON.parse(raw) as QrResolveResponse) : null;
    } catch {
      return null;
    }
  });
  const [isLoading, setIsLoading] = useState(true);
  const [isExpired, setIsExpired] = useState(false);
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );
  const [socket, setSocket] = useState<Socket | null>(null);

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const setQrData = useCallback((token: string, data: QrResolveResponse) => {
    setQrToken(token);
    setQrContext(data);
    setIsExpired(false);
    sessionStorage.setItem('stayx_qr_token', token);
    sessionStorage.setItem('stayx_qr_ctx', JSON.stringify(data));
  }, []);

  const refreshBootstrap = useCallback(async () => {
    try {
      const data = await api.get<BootstrapResponse>('/guest/bootstrap');
      setBootstrap(data);
      setIsExpired(false);
      if (data.guest.language) {
        void i18n.changeLanguage(data.guest.language);
        localStorage.setItem('stayx_lang', data.guest.language);
      }
      return data;
    } catch (err) {
      if (err instanceof ApiClientError && err.code === 'SESSION_EXPIRED') {
        setBootstrap(null);
      }
      return null;
    }
  }, []);

  useEffect(() => {
    void (async () => {
      await refreshBootstrap();
      setIsLoading(false);
    })();
  }, [refreshBootstrap]);

  // Connect Socket.IO whenever guest session is active
  useEffect(() => {
    if (!bootstrap?.guest.sessionId) {
      setSocket((prev) => {
        prev?.disconnect();
        return null;
      });
      return;
    }

    const s = io(SOCKET_URL || window.location.origin, {
      withCredentials: true,
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionDelay: 1500,
    });

    s.on(SOCKET_EVENTS.SESSION_CLEARED, () => {
      setBootstrap(null);
      setIsExpired(true);
    });

    setSocket(s);

    return () => {
      s.disconnect();
    };
  }, [bootstrap?.guest.sessionId]);

  const setLanguage = useCallback(
    async (lang: string) => {
      void i18n.changeLanguage(lang);
      localStorage.setItem('stayx_lang', lang);
      if (bootstrap) {
        await api.patch('/guest/session/language', { language: lang }).catch(() => {});
        setBootstrap((prev) =>
          prev ? { ...prev, guest: { ...prev.guest, language: lang } } : prev,
        );
      }
    },
    [bootstrap],
  );

  const markExpired = useCallback(() => {
    setBootstrap(null);
    setIsExpired(true);
  }, []);

  const logout = useCallback(async () => {
    await api.post('/guest/session/logout').catch(() => {});
    setBootstrap(null);
    setIsExpired(false);
  }, []);

  return (
    <SessionContext.Provider
      value={{
        bootstrap,
        qrContext,
        qrToken,
        isLoading,
        isExpired,
        isOnline,
        socket,
        setQrData,
        refreshBootstrap,
        setLanguage,
        markExpired,
        logout,
      }}
    >
      {children}
    </SessionContext.Provider>
  );
}

export function useSession() {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error('useSession must be used inside SessionProvider');
  return ctx;
}
