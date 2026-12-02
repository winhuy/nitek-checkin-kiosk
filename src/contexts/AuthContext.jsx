import { createContext, useContext, useState, useCallback, useEffect, useRef } from 'react';
import {
  login as doLogin,
  logout as doLogout,
  verifySessionFromServer,
  purgeLegacyStorageSession,
  isAdmin,
  isReception,
} from '../lib/auth';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const lastCheckRef = useRef(0);

  const syncSession = useCallback(async (force = false) => {
    const now = Date.now();
    if (!force && now - lastCheckRef.current < 45000) return;
    lastCheckRef.current = now;
    const verified = await verifySessionFromServer();
    setSession(verified);
  }, []);

  useEffect(() => {
    purgeLegacyStorageSession();
    syncSession(true);

    const handleFocus = () => {
      syncSession(false);
    };
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        syncSession(false);
      }
    };
    const handleStorage = (e) => {
      if (!e.key || e.key === 'nitek_checkin_session') {
        purgeLegacyStorageSession();
        syncSession(true);
      }
    };

    window.addEventListener('focus', handleFocus);
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('storage', handleStorage);
    return () => {
      window.removeEventListener('focus', handleFocus);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('storage', handleStorage);
    };
  }, [syncSession]);

  const login = useCallback(async (username, password) => {
    setLoading(true);
    setError(null);
    try {
      const s = await doLogin(username, password);
      lastCheckRef.current = Date.now();
      setSession(s);
      return s;
    } catch (err) {
      setError(err.message);
      throw err;
    } finally {
      setLoading(false);
    }
  }, []);

  const logout = useCallback(() => {
    doLogout();
    setSession(null);
  }, []);

  const value = {
    session,
    loading,
    error,
    login,
    logout,
    isAdmin: isAdmin(session),
    isReception: isReception(session),
    isGuest: !session,
    role: session?.role ?? 'guest',
    username: session?.username ?? null,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
