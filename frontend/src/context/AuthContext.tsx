import React, { createContext, useCallback, useContext, useRef, useState, useEffect } from 'react';
import { User, UserProfile } from '../types';
import { api, getAuthToken, setAuthToken, removeAuthToken } from '../services/api';
import { chatService } from '../services/chatService';
import { historyStore } from '../services/historyStore';
import { practiceProgressStore } from '../services/practiceProgressStore';
import { AUTH_REFRESH_KEY, AUTH_SESSION_KEY, cancelNavigationRequests, expireAuthSession, LEARNER_DATA_CHANGED, readSessionRefresh, readSessionRevision, SESSION_EXPIRED, SESSION_REFRESHED } from '../services/apiRequest';
import { clearSwrCache } from '../utils/swrCache';

const AUTH_SESSION_CACHE_KEY = 'toeic_auth_user_cache_v1';

interface AuthSessionCache {
  revision: string | null;
  user: User;
  profile: UserProfile | null;
  unreadNotifications: number;
}

function readAuthSessionCache(): AuthSessionCache | null {
  try {
    if (typeof sessionStorage === 'undefined') return null;
    const raw = sessionStorage.getItem(AUTH_SESSION_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    const revision = readSessionRevision();
    if (parsed?.user && parsed.revision === revision && (revision || getAuthToken())) {
      return parsed as AuthSessionCache;
    }
    sessionStorage.removeItem(AUTH_SESSION_CACHE_KEY);
  } catch {}
  return null;
}

function writeAuthSessionCache(user: User, profile: UserProfile | null, unreadNotifications: number): void {
  try {
    if (typeof sessionStorage === 'undefined') return;
    sessionStorage.setItem(
      AUTH_SESSION_CACHE_KEY,
      JSON.stringify({ revision: readSessionRevision(), user, profile, unreadNotifications })
    );
  } catch {}
}

function clearAuthSessionCache(): void {
  try {
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.removeItem(AUTH_SESSION_CACHE_KEY);
    }
  } catch {}
}

interface AuthContextType {
  user: User | null;
  profile: UserProfile | null;
  unreadNotifications: number;
  isLoading: boolean;
  updateUnreadNotifications: (count: number) => void;
  isInitializing: boolean;
  learnerDataVersion: number;
  login: (email: string, pass: string) => Promise<void>;
  register: (name: string, email: string, pass: string, referralCode?: string) => Promise<void>;
  loginDemo: (role?: 'student' | 'vip' | 'admin') => Promise<void>;
  loginWithGoogle: (payloadOrCredential?: string | { credential?: string; email?: string; full_name?: string; avatar_url?: string; referral_code?: string }, customReferralCode?: string) => Promise<void>;
  resetPasswordAuth: (data: { email: string; otp?: string; reset_token?: string; new_password: string; confirm_password: string }) => Promise<void>;
  logout: (onSuccess?: () => void) => void;
  refreshMe: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [initialCache] = useState<AuthSessionCache | null>(() => readAuthSessionCache());
  const [user, setUser] = useState<User | null>(() => initialCache?.user ?? null);
  const [profile, setProfile] = useState<UserProfile | null>(() => initialCache?.profile ?? null);
  const [unreadNotifications, setUnreadNotifications] = useState<number>(() => initialCache?.unreadNotifications ?? 0);
  const [isInitializing, setIsInitializing] = useState<boolean>(() => !initialCache);
  const [learnerDataVersion, setLearnerDataVersion] = useState(0);
  const refreshVersion = useRef(0);
  const unreadRevision = useRef(0);
  const latestUnread = useRef(unreadNotifications);
  const profileRequest = useRef<AbortController | null>(null);
  const chatUserId = useRef<number | null>(null);
  const logoutPending = useRef(false);
  const activeSessionRevision = useRef(readSessionRevision());
  const lastProfileCheck = useRef(0);

  const clearSession = useCallback(() => {
    activeSessionRevision.current = readSessionRevision();
    refreshVersion.current += 1;
    profileRequest.current?.abort();
    cancelNavigationRequests();
    chatService.disconnect();
    chatUserId.current = null;
    clearAuthSessionCache();
    clearSwrCache();
    setUser(null);
    setProfile(null);
    setUnreadNotifications(0);
    latestUnread.current = 0;
    unreadRevision.current += 1;
    historyStore.setUserScope(null);
    practiceProgressStore.setUserScope(null);
    setIsInitializing(false);
  }, []);

  const updateUnreadNotifications = useCallback((count: number) => {
    const session = readAuthSessionCache();
    unreadRevision.current += 1;
    latestUnread.current = count;
    setUnreadNotifications(count);
    if (session) writeAuthSessionCache(session.user, session.profile, count);
  }, []);

  const refreshMe = useCallback(async () => {
    const token = getAuthToken();
    const revision = readSessionRevision();
    activeSessionRevision.current = revision;
    lastProfileCheck.current = Date.now();
    const version = ++refreshVersion.current;
    const notificationVersion = unreadRevision.current;
    profileRequest.current?.abort();
    const controller = new AbortController();
    profileRequest.current = controller;
    try {
      const data = await api.getMe(controller.signal);
      if (version !== refreshVersion.current || token !== getAuthToken() || revision !== readSessionRevision()) return;
      if (!data || typeof data.id !== 'number') return;
      const isVip = data.role === 'admin' || (typeof data.is_vip === 'boolean' ? data.is_vip : data.role === 'vip');
      const nextUser: User = {
        id: data.id,
        email: data.email,
        full_name: data.full_name,
        role: data.role === 'admin' ? 'admin' : (isVip ? 'vip' : 'student'),
        membership_tier: data.role === 'admin' ? 'admin' : (isVip ? 'vip' : 'free'),
        is_vip: isVip,
        is_admin: data.role === 'admin',
        avatar_url: data.avatar_url,
        onboarding_completed: data.profile?.onboarding_completed ?? false,
        placement_completed: data.profile?.placement_completed ?? false,
        current_score: data.profile?.current_score ?? 0,
        target_score: data.profile?.target_score ?? 650,
        coins: data.profile?.coins ?? 0,
        vip_expires_at: data.profile?.vip_expires_at ?? null,
      };
      const nextUnread = notificationVersion === unreadRevision.current ? data.unread_notifications || 0 : latestUnread.current;
      latestUnread.current = nextUnread;
      setUser(nextUser);
      setProfile(data.profile ?? null);
      setUnreadNotifications(nextUnread);
      writeAuthSessionCache(nextUser, data.profile ?? null, nextUnread);
      historyStore.setUserScope(data.id);
      practiceProgressStore.setUserScope(data.id);
      if (chatUserId.current !== data.id) {
        chatUserId.current = data.id;
        chatService.reconnectForSession();
      }
    } catch (err: any) {
      if (version !== refreshVersion.current || token !== getAuthToken() || revision !== readSessionRevision()) return;
      if (err?.status === 401 || err?.statusCode === 401) {
        if (token || readAuthSessionCache()) expireAuthSession(token || '');
        else clearSession();
      }
    } finally {
      if (profileRequest.current === controller) profileRequest.current = null;
      if (version === refreshVersion.current) setIsInitializing(false);
    }
  }, [clearSession]);

  useEffect(() => {
    let refreshTimer: ReturnType<typeof setTimeout> | undefined;
    const onLearnerDataChanged = () => {
      if (refreshTimer !== undefined) return;
      const token = getAuthToken();
      const revision = readSessionRevision();
      refreshTimer = setTimeout(() => {
        refreshTimer = undefined;
        if (token !== getAuthToken() || revision !== readSessionRevision()) return;
        void refreshMe();
        setLearnerDataVersion((version) => version + 1);
      }, 120);
    };
    window.addEventListener(SESSION_EXPIRED, clearSession);
    const reconnectChat = () => chatService.reconnectForSession();
    window.addEventListener(SESSION_REFRESHED, reconnectChat);
    window.addEventListener(LEARNER_DATA_CHANGED, onLearnerDataChanged);
    if (initialCache?.user?.id) {
      historyStore.setUserScope(initialCache.user.id);
      practiceProgressStore.setUserScope(initialCache.user.id);
    }
    void refreshMe();

    const handleStorageChange = (e: StorageEvent) => {
      if (e.key === AUTH_SESSION_KEY) {
        removeAuthToken();
        clearSession();
        if (e.newValue) {
          setIsInitializing(true);
          void refreshMe();
        }
        return;
      }
      if (e.key === AUTH_REFRESH_KEY) {
        if (e.newValue && e.newValue === readSessionRefresh(readSessionRevision())) reconnectChat();
        return;
      }
      if (e.key === 'toeic_token') {
        if (!e.newValue) {
          clearSession();
        } else if (e.newValue !== e.oldValue) {
          clearSession();
          void refreshMe();
        }
      }
    };

    const resumeSession = () => {
      if (document.visibilityState !== 'visible') return;
      const revision = readSessionRevision();
      if (revision !== activeSessionRevision.current) {
        removeAuthToken();
        clearSession();
        if (!revision) return;
        setIsInitializing(true);
      } else if (!revision || profileRequest.current || Date.now() - lastProfileCheck.current < 60_000) {
        return;
      }
      void refreshMe();
    };

    window.addEventListener('storage', handleStorageChange);
    document.addEventListener('visibilitychange', resumeSession);
    window.addEventListener('pageshow', resumeSession);
    return () => {
      refreshVersion.current += 1;
      profileRequest.current?.abort();
      clearTimeout(refreshTimer);
      window.removeEventListener(SESSION_EXPIRED, clearSession);
      window.removeEventListener(SESSION_REFRESHED, reconnectChat);
      window.removeEventListener(LEARNER_DATA_CHANGED, onLearnerDataChanged);
      window.removeEventListener('storage', handleStorageChange);
      document.removeEventListener('visibilitychange', resumeSession);
      window.removeEventListener('pageshow', resumeSession);
    };
  }, [clearSession, initialCache, refreshMe]);

  const login = async (email: string, pass: string) => {
    const res = await api.login({ email, password: pass });
    setAuthToken(res.access_token);
    await refreshMe();
  };

  const register = async (name: string, email: string, pass: string, customReferralCode?: string) => {
    const referralCode = (customReferralCode && customReferralCode.trim())
      ? customReferralCode.trim()
      : (localStorage.getItem('referral_code') || sessionStorage.getItem('referral_code') || undefined);
    const res = await api.register({
      full_name: name,
      email,
      password: pass,
      referral_code: referralCode ? referralCode.trim().toUpperCase() : undefined
    });
    setAuthToken(res.access_token);
    await refreshMe();
  };

  const loginDemo = async (role: 'student' | 'vip' | 'admin' = 'student') => {
    const res = await api.loginDemo(role);
    setAuthToken(res.access_token);
    await refreshMe();
  };

  const logout = async (onSuccess?: () => void) => {
    if (logoutPending.current) return;
    logoutPending.current = true;
    const token = getAuthToken();
    const revision = readSessionRevision();
    try {
      await api.logout();
    } catch (error) {
      if ((error as { status?: number } | null)?.status !== 401) return;
    } finally {
      logoutPending.current = false;
    }
    if (token !== getAuthToken() || revision !== readSessionRevision()) return;
    expireAuthSession(token || '');
    try {
      localStorage.removeItem('toeic_saved_vocab');
      localStorage.removeItem('toeic_practice_notes');
      localStorage.removeItem('toeic_last_study_date');
      localStorage.removeItem('toeic_saved_vocab_list_v2');
      localStorage.removeItem('toeic_saved_vocab_guest');
      localStorage.removeItem('toeic_practice_notes_guest');
      localStorage.removeItem('toeic_last_study_date_guest');
      localStorage.removeItem('toeic_user_video_notes');
      localStorage.removeItem('toeic_user_video_notes_guest');
      const todayStr = new Date().toISOString().slice(0, 10);
      localStorage.removeItem(`toeic_ai_tutor_queries_${todayStr}`);
      localStorage.removeItem(`toeic_ai_tutor_queries_${todayStr}_guest`);
    } catch {}
    onSuccess?.();
  };

  const loginWithGoogle = async (payloadOrCredential?: string | { credential?: string; email?: string; full_name?: string; avatar_url?: string; referral_code?: string }, customReferralCode?: string) => {
    const storedRef = customReferralCode || localStorage.getItem('referral_code') || sessionStorage.getItem('referral_code') || undefined;
    const res = await api.googleAuth(payloadOrCredential || '', storedRef);
    if (res?.session === 'cookie' || res?.access_token) {
      setAuthToken(res.access_token);
      await refreshMe();
    }
  };

  const resetPasswordAuth = async (data: { email: string; otp?: string; reset_token?: string; new_password: string; confirm_password: string }) => {
    const res = await api.resetPassword(data);
    if (res?.session === 'cookie' || res?.access_token) {
      setAuthToken(res.access_token);
      await refreshMe();
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        unreadNotifications,
        updateUnreadNotifications,
        isLoading: isInitializing,
        isInitializing,
        learnerDataVersion,
        login,
        register,
        loginDemo,
        loginWithGoogle,
        resetPasswordAuth,
        logout,
        refreshMe,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
};

export const useOptionalAuth = () => useContext(AuthContext);
