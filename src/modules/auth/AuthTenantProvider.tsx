import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { isSupabaseConfigured, supabase } from '@/lib/supabase/client';
import { fetchCurrentProfile, fetchUserMemberships } from '@/services/macrollService';
import { hasPermission as checkPerm } from '@/lib/permissions/rbac';
import type { Company, CompanyMembership, PermissionCode, Profile } from '@/types/database';

interface AuthTenantContextValue {
  configured: boolean;
  loading: boolean;
  session: Session | null;
  user: User | null;
  profile: Profile | null;
  memberships: CompanyMembership[];
  activeMembership: CompanyMembership | null;
  activeCompany: Company | null;
  isSuperAdmin: boolean;
  selectCompany: (companyId: string) => void;
  refreshWorkspace: () => Promise<void>;
  hydrateSession: (nextSession: Session | null) => Promise<void>;
  hasPermission: (permission: PermissionCode) => boolean;
  signOut: () => Promise<void>;
}

const AuthTenantContext = createContext<AuthTenantContextValue | null>(null);
const ACTIVE_COMPANY_KEY = 'macroll.activeCompanyId';

export function AuthTenantProvider({ children }: { children: React.ReactNode }) {
  const configured = isSupabaseConfigured();
  const [initializing, setInitializing] = useState(true);
  const [session, setSession] = useState<Session | null>(null);
  const [loadedUserId, setLoadedUserId] = useState<string | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [memberships, setMemberships] = useState<CompanyMembership[]>([]);
  const [activeCompanyId, setActiveCompanyId] = useState<string | null>(() =>
    typeof window !== 'undefined' ? window.localStorage.getItem(ACTIVE_COMPANY_KEY) : null,
  );

  const loadUserContext = useCallback(async (currentSession: Session | null) => {
    const uid = currentSession?.user?.id ?? null;
    if (!uid) {
      setProfile(null);
      setMemberships([]);
      setLoadedUserId(null);
      setInitializing(false);
      return;
    }

    const [profileResult, membershipsResult] = await Promise.allSettled([
      fetchCurrentProfile(uid),
      fetchUserMemberships(uid),
    ]);

    if (profileResult.status === 'fulfilled') {
      setProfile(profileResult.value);
    } else {
      console.error('MacRoll: failed to load user profile:', profileResult.reason);
      setProfile(null);
    }

    if (membershipsResult.status === 'fulfilled') {
      const userMemberships = membershipsResult.value;
      setMemberships(userMemberships);
      setActiveCompanyId((prev) => {
        if (prev && userMemberships.some((m) => m.company_id === prev)) return prev;
        const firstId = userMemberships[0]?.company_id ?? null;
        if (firstId && typeof window !== 'undefined') {
          window.localStorage.setItem(ACTIVE_COMPANY_KEY, firstId);
        }
        return firstId;
      });
    } else {
      console.error('MacRoll: failed to load company memberships:', membershipsResult.reason);
      setMemberships([]);
    }

    setLoadedUserId(uid);
    setInitializing(false);
  }, []);

  useEffect(() => {
    if (!configured) {
      setInitializing(false);
      return;
    }

    let mounted = true;
    supabase.auth.getSession().then(({ data }) => {
      if (!mounted) return;
      setSession(data.session);
      void loadUserContext(data.session);
    });

    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!mounted) return;
      setSession(nextSession);
      if (nextSession?.user?.id) {
        // Ensure consumers wait until profile & roles are fetched for this user
        setInitializing(true);
      }
      void loadUserContext(nextSession);
    });

    return () => {
      mounted = false;
      listener.subscription.unsubscribe();
    };
  }, [configured, loadUserContext]);

  const selectCompany = useCallback((companyId: string) => {
    setActiveCompanyId(companyId);
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(ACTIVE_COMPANY_KEY, companyId);
    }
  }, []);

  const refreshWorkspace = useCallback(async () => {
    setInitializing(true);
    await loadUserContext(session);
  }, [loadUserContext, session]);

  const hydrateSession = useCallback(
    async (nextSession: Session | null) => {
      setSession(nextSession);
      setInitializing(true);
      await loadUserContext(nextSession);
    },
    [loadUserContext],
  );

  const activeMembership = useMemo(
    () => memberships.find((m) => m.company_id === activeCompanyId) ?? memberships[0] ?? null,
    [memberships, activeCompanyId],
  );

  const activeCompany = activeMembership?.company ?? null;

  const hasPermission = useCallback(
    (permission: PermissionCode) => {
      if (!activeMembership) return false;
      return checkPerm(activeMembership.permissions ?? [], permission, activeMembership.is_owner);
    },
    [activeMembership],
  );

  const signOut = useCallback(async () => {
    await supabase.auth.signOut();
    setSession(null);
    setProfile(null);
    setMemberships([]);
    setLoadedUserId(null);
    setActiveCompanyId(null);
    if (typeof window !== 'undefined') {
      window.localStorage.removeItem(ACTIVE_COMPANY_KEY);
    }
  }, []);

  // Stay in loading state while an authenticated user's profile/memberships have not finished loading
  const loading = initializing || Boolean(session?.user?.id && loadedUserId !== session.user.id);

  const value = useMemo<AuthTenantContextValue>(
    () => ({
      configured,
      loading,
      session,
      user: session?.user ?? null,
      profile,
      memberships,
      activeMembership,
      activeCompany,
      isSuperAdmin: Boolean(profile?.is_platform_super_admin),
      selectCompany,
      refreshWorkspace,
      hydrateSession,
      hasPermission,
      signOut,
    }),
    [
      configured,
      loading,
      session,
      profile,
      memberships,
      activeMembership,
      activeCompany,
      selectCompany,
      refreshWorkspace,
      hydrateSession,
      hasPermission,
      signOut,
    ],
  );

  return <AuthTenantContext.Provider value={value}>{children}</AuthTenantContext.Provider>;
}

export function useAuthTenant(): AuthTenantContextValue {
  const ctx = useContext(AuthTenantContext);
  if (!ctx) throw new Error('useAuthTenant must be used inside AuthTenantProvider');
  return ctx;
}
