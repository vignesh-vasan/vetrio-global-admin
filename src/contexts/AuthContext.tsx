import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { getSupabaseClient, isDevDemoEnabled, isSupabaseConfigured } from '../lib/supabase';
import type { Business, BusinessMember, MemberRole, Profile } from '../types/database';
import { devDemoStore } from '../services/devDemoStore';

interface AuthContextValue {
  session: Session | null;
  user: User | null;
  profile: Profile | null;
  business: Business | null;
  membership: BusinessMember | null;
  role: MemberRole | null;
  isOwner: boolean;
  isLoading: boolean;
  isDemoMode: boolean;
  needsOnboarding: boolean;
  authError: string | null;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (email: string, password: string, fullName: string) => Promise<{ needsEmailConfirmation: boolean }>;
  signOut: () => Promise<void>;
  bootstrapBusiness: (name: string, phone: string, email: string, address: string) => Promise<void>;
  enterDevDemoMode: () => void;
  refreshAuthContext: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [business, setBusiness] = useState<Business | null>(null);
  const [membership, setMembership] = useState<BusinessMember | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isDemoMode, setIsDemoMode] = useState<boolean>(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const loadUserWorkspace = useCallback(async (activeUser: User) => {
    const sb = getSupabaseClient();
    setAuthError(null);

    // Accept any pending invitation for this user's email
    await sb.rpc('accept_pending_invitations');

    const [profRes, memRes] = await Promise.all([
      sb.from('profiles').select('*').eq('id', activeUser.id).maybeSingle(),
      sb
        .from('business_members')
        .select('*')
        .eq('user_id', activeUser.id)
        .eq('status', 'active')
        .maybeSingle(),
    ]);

    if (profRes.error) throw new Error(profRes.error.message);
    if (memRes.error) throw new Error(memRes.error.message);

    setProfile(profRes.data as Profile | null);
    const activeMem = memRes.data as BusinessMember | null;
    setMembership(activeMem);

    if (activeMem) {
      const { data: bizData, error: bizErr } = await sb
        .from('businesses')
        .select('*')
        .eq('id', activeMem.business_id)
        .single();
      if (bizErr) throw new Error(bizErr.message);
      setBusiness(bizData as Business);
    } else {
      setBusiness(null);
    }
  }, []);

  const refreshAuthContext = useCallback(async () => {
    if (isDemoMode && isDevDemoEnabled) {
      const s = devDemoStore.getState();
      setProfile(s.profile);
      setBusiness(s.business);
      setMembership(s.members[0]);
      return;
    }
    if (!isSupabaseConfigured) {
      setIsLoading(false);
      return;
    }
    try {
      const sb = getSupabaseClient();
      const { data, error } = await sb.auth.getSession();
      if (error) throw error;
      setSession(data.session);
      setUser(data.session?.user ?? null);
      if (data.session?.user) {
        await loadUserWorkspace(data.session.user);
      } else {
        setProfile(null);
        setBusiness(null);
        setMembership(null);
      }
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Failed to load session');
    } finally {
      setIsLoading(false);
    }
  }, [isDemoMode, loadUserWorkspace]);

  useEffect(() => {
    if (!isSupabaseConfigured) {
      setIsLoading(false);
      return;
    }

    const sb = getSupabaseClient();
    refreshAuthContext();

    const { data: listener } = sb.auth.onAuthStateChange(async (_event, nextSession) => {
      setSession(nextSession);
      setUser(nextSession?.user ?? null);
      if (nextSession?.user) {
        try {
          await loadUserWorkspace(nextSession.user);
        } catch (err) {
          setAuthError(err instanceof Error ? err.message : 'Failed to load workspace');
        }
      } else {
        setProfile(null);
        setBusiness(null);
        setMembership(null);
      }
      setIsLoading(false);
    });

    return () => {
      listener.subscription.unsubscribe();
    };
  }, [loadUserWorkspace, refreshAuthContext]);

  const signIn = async (email: string, password: string) => {
    const sb = getSupabaseClient();
    setAuthError(null);
    const { data, error } = await sb.auth.signInWithPassword({ email: email.trim(), password });
    if (error) throw new Error(error.message);
    if (data.user) {
      await loadUserWorkspace(data.user);
    }
  };

  const signUp = async (email: string, password: string, fullName: string) => {
    const sb = getSupabaseClient();
    setAuthError(null);
    const { data, error } = await sb.auth.signUp({
      email: email.trim(),
      password,
      options: {
        data: { full_name: fullName.trim() },
      },
    });
    if (error) throw new Error(error.message);
    if (data.session && data.user) {
      await loadUserWorkspace(data.user);
      return { needsEmailConfirmation: false };
    }
    return { needsEmailConfirmation: true };
  };

  const signOut = async () => {
    if (isDemoMode) {
      devDemoStore.reset();
      setIsDemoMode(false);
      setProfile(null);
      setBusiness(null);
      setMembership(null);
      return;
    }
    const sb = getSupabaseClient();
    const { error } = await sb.auth.signOut();
    if (error) throw new Error(error.message);
  };

  const bootstrapBusiness = async (name: string, phone: string, email: string, address: string) => {
    const sb = getSupabaseClient();
    const { error } = await sb.rpc('bootstrap_business', {
      p_name: name,
      p_phone: phone,
      p_email: email,
      p_address: address,
    });
    if (error) throw new Error(error.message);
    if (user) {
      await loadUserWorkspace(user);
    }
  };

  const enterDevDemoMode = () => {
    if (!isDevDemoEnabled) return;
    devDemoStore.reset();
    const s = devDemoStore.getState();
    setIsDemoMode(true);
    setProfile(s.profile);
    setBusiness(s.business);
    setMembership(s.members[0]);
    setIsLoading(false);
  };

  const role: MemberRole | null = membership?.role ?? null;
  const isOwner = role === 'owner';
  const needsOnboarding = Boolean(!isDemoMode && user && !membership);

  return (
    <AuthContext.Provider
      value={{
        session,
        user,
        profile,
        business,
        membership,
        role,
        isOwner,
        isLoading,
        isDemoMode,
        needsOnboarding,
        authError,
        signIn,
        signUp,
        signOut,
        bootstrapBusiness,
        enterDevDemoMode,
        refreshAuthContext,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
