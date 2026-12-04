import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import {
  User,
  getRedirectResult,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  signOut as fbSignOut,
} from 'firebase/auth';
import { auth, googleAuthProvider } from '../lib/firebase';

export interface DbUserProfile {
  id: number;
  uid: string;
  email: string;
  displayName: string;
  role: 'admin' | 'user';
}

interface AuthContextValue {
  firebaseUser: User | null;
  dbUser: DbUserProfile | null;
  loading: boolean;
  isAdmin: boolean;
  authError: string | null;
  signInWithGoogle: () => Promise<void>;
  loginWithAdminPassword: (email: string, password: string) => Promise<{ ok: boolean; error?: string }>;
  claimAdminPassword: (email: string, password: string) => Promise<{ ok: boolean; error?: string }>;
  signOut: () => Promise<void>;
  getAuthToken: () => Promise<string | null>;
  authFetch: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [dbUser, setDbUser] = useState<DbUserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);
  // Strictly held in memory (never localStorage or sessionStorage)
  const adminTokenRef = useRef<string | null>(null);

  const restoreCookieSession = useCallback(async (): Promise<boolean> => {
    try {
      const resp = await fetch('/api/auth/me', {
        credentials: 'include',
        cache: 'no-store',
      });
      if (!resp.ok) {
        return false;
      }
      const data = (await resp.json()) as {
        user?: DbUserProfile;
        token?: string;
      };
      if (data.user) {
        if (data.token) {
          adminTokenRef.current = data.token;
        }
        setDbUser(data.user);
        setAuthError(null);
        return true;
      }
    } catch {
      // Preserve current in-memory state if network hiccups
    }
    return false;
  }, []);

  const syncUserWithBackend = useCallback(
    async (user: User | null) => {
      if (!user) {
        if (adminTokenRef.current) {
          return;
        }
        const restored = await restoreCookieSession();
        if (!restored && !adminTokenRef.current) {
          setDbUser(null);
        }
        return;
      }
      try {
        const token = await user.getIdToken();
        const resp = await fetch('/api/auth/me', {
          credentials: 'include',
          cache: 'no-store',
          headers: {
            Authorization: `Bearer ${token}`,
          },
        });
        if (resp.ok) {
          const data = (await resp.json()) as {
            user: DbUserProfile;
            token?: string;
          };
          if (data.token) {
            adminTokenRef.current = data.token;
          }
          setDbUser(data.user);
          setAuthError(null);
        } else if (!adminTokenRef.current) {
          const restored = await restoreCookieSession();
          if (!restored) {
            setDbUser(null);
          }
        }
      } catch (err) {
        console.error('Failed to sync user profile:', err);
      }
    },
    [restoreCookieSession]
  );

  useEffect(() => {
    let active = true;
    const init = async () => {
      await restoreCookieSession();
      try {
        const res = await getRedirectResult(auth);
        if (res?.user && active) {
          await syncUserWithBackend(res.user);
        }
      } catch {
        // Ignore redirect check failure
      }
    };
    void init();

    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (!active) return;
      setFirebaseUser(user);
      await syncUserWithBackend(user);
      if (active) {
        setLoading(false);
      }
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, [restoreCookieSession, syncUserWithBackend]);

  const signInWithGoogle = useCallback(async () => {
    setAuthError(null);
    try {
      const cred = await signInWithPopup(auth, googleAuthProvider);
      await syncUserWithBackend(cred.user);
    } catch (err: unknown) {
      const code = (err as { code?: string } | null)?.code || '';
      if (
        code === 'auth/popup-blocked' ||
        code === 'auth/operation-not-supported-in-this-environment'
      ) {
        try {
          await signInWithRedirect(auth, googleAuthProvider);
          return;
        } catch (redirErr) {
          const rMsg =
            redirErr instanceof Error
              ? redirErr.message
              : 'Não foi possível abrir o login Google.';
          setAuthError(rMsg);
          return;
        }
      }
      const msg =
        code === 'auth/popup-closed-by-user'
          ? 'A janela de login Google foi fechada antes de concluir.'
          : code === 'auth/unauthorized-domain'
            ? 'Este domínio precisa de estar autorizado no Firebase Authentication.'
            : err instanceof Error
              ? err.message
              : 'Erro ao iniciar sessão com Google.';
      setAuthError(msg);
    }
  }, [syncUserWithBackend]);

  const loginWithAdminPassword = useCallback(
    async (email: string, password: string) => {
      setAuthError(null);
      try {
        const resp = await fetch('/api/auth/admin-login', {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email, password }),
        });
        const data = await resp.json();
        if (!resp.ok) {
          const msg = data.error || 'Credenciais inválidas.';
          setAuthError(msg);
          return { ok: false, error: msg };
        }
        adminTokenRef.current = data.token;
        setDbUser(data.user);
        return { ok: true };
      } catch {
        const msg = 'Erro de ligação ao autenticar.';
        setAuthError(msg);
        return { ok: false, error: msg };
      }
    },
    []
  );

  const claimAdminPassword = useCallback(
    async (email: string, password: string) => {
      setAuthError(null);
      try {
        const resp = await fetch('/api/auth/admin-claim', {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email, password }),
        });
        const data = await resp.json();
        if (!resp.ok) {
          const msg = data.error || 'Erro ao definir palavra-passe.';
          setAuthError(msg);
          return { ok: false, error: msg };
        }
        adminTokenRef.current = data.token;
        setDbUser(data.user);
        return { ok: true };
      } catch {
        const msg = 'Erro de ligação ao configurar acesso.';
        setAuthError(msg);
        return { ok: false, error: msg };
      }
    },
    []
  );

  const signOut = useCallback(async () => {
    adminTokenRef.current = null;
    try {
      await fetch('/api/auth/admin-logout', {
        method: 'POST',
        credentials: 'include',
      });
    } catch {
      // Ignore network errors during explicit logout
    }
    if (auth.currentUser) {
      await fbSignOut(auth);
    }
    setDbUser(null);
    setAuthError(null);
  }, []);

  const getAuthToken = useCallback(async (): Promise<string | null> => {
    if (adminTokenRef.current) {
      return adminTokenRef.current;
    }
    if (auth.currentUser) {
      try {
        return await auth.currentUser.getIdToken();
      } catch {
        return null;
      }
    }
    return null;
  }, []);

  const authFetch = useCallback(
    async (input: RequestInfo | URL, init: RequestInit = {}) => {
      const buildHeaders = async (forceRefresh = false) => {
        const h = new Headers(init.headers);
        if (forceRefresh && auth.currentUser) {
          try {
            const fresh = await auth.currentUser.getIdToken(true);
            h.set('Authorization', `Bearer ${fresh}`);
            return h;
          } catch {
            // Fall through
          }
        }
        const token = await getAuthToken();
        if (token) {
          h.set('Authorization', `Bearer ${token}`);
        }
        return h;
      };

      const method = (init.method || 'GET').toUpperCase();
      let resp: Response;
      try {
        const headers = await buildHeaders(false);
        resp = await fetch(input, { ...init, headers, credentials: 'include' });
      } catch (err) {
        if (method === 'GET' || method === 'HEAD') {
          await new Promise((r) => setTimeout(r, 450));
          const headers = await buildHeaders(false);
          resp = await fetch(input, { ...init, headers, credentials: 'include' });
        } else {
          throw err;
        }
      }

      const urlStr = typeof input === 'string' ? input : input.toString();
      if (resp.status === 401 && urlStr.includes('/api/admin/')) {
        // Attempt silent token / cookie session recovery before treating session as expired
        const restored = await restoreCookieSession();
        if (restored) {
          const retryHeaders = await buildHeaders(false);
          resp = await fetch(input, {
            ...init,
            headers: retryHeaders,
            credentials: 'include',
          });
          if (resp.status !== 401) {
            return resp;
          }
        }
        if (auth.currentUser) {
          const refreshedHeaders = await buildHeaders(true);
          resp = await fetch(input, {
            ...init,
            headers: refreshedHeaders,
            credentials: 'include',
          });
          if (resp.status !== 401) {
            return resp;
          }
        }
        // Only clear admin state if server explicitly rejects both refreshed cookie & bearer
        if (resp.status === 401) {
          adminTokenRef.current = null;
          if (!auth.currentUser) {
            setDbUser(null);
          }
          setAuthError('Sessão administrativa expirada. Entre novamente para continuar.');
        }
      }
      return resp;
    },
    [getAuthToken, restoreCookieSession]
  );

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        dbUser,
        loading,
        isAdmin: dbUser?.role === 'admin',
        authError,
        signInWithGoogle,
        loginWithAdminPassword,
        claimAdminPassword,
        signOut,
        getAuthToken,
        authFetch,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
