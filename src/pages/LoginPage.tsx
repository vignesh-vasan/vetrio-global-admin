import React, { useState } from 'react';
import { AlertCircle, ArrowRight, CheckCircle2, Lock, Mail, ShieldCheck, Terminal } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { isDevDemoEnabled, isSupabaseConfigured } from '../lib/supabase';
import { BrandLogo } from '../components/ui/BrandLogo';

export function LoginPage() {
  const { signIn, signUp, needsOnboarding, bootstrapBusiness, enterDevDemoMode, authError, user } =
    useAuth();

  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Onboarding state
  const [bizName, setBizName] = useState('Vetrio Global');
  const [bizPhone, setBizPhone] = useState('');
  const [bizEmail, setBizEmail] = useState(user?.email || '');
  const [bizAddress, setBizAddress] = useState('');

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);

    if (!email.trim() || !password) {
      setError('Please enter your email and password.');
      return;
    }

    setBusy(true);
    try {
      if (mode === 'signin') {
        await signIn(email, password);
      } else {
        if (!fullName.trim()) {
          setError('Please enter your full name.');
          setBusy(false);
          return;
        }
        if (password.length < 8) {
          setError('Password must be at least 8 characters.');
          setBusy(false);
          return;
        }
        const res = await signUp(email, password, fullName);
        if (res.needsEmailConfirmation) {
          setNotice(
            'Account created! Please check your email to confirm your address, then sign in.'
          );
          setMode('signin');
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleOnboardingSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await bootstrapBusiness(bizName, bizPhone, bizEmail, bizAddress);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to initialize workspace.');
    } finally {
      setBusy(false);
    }
  };

  if (needsOnboarding) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#0B0C0F] p-4">
        <div className="w-full max-w-lg rounded-2xl border border-zinc-800 bg-[#12141A] p-6 shadow-2xl sm:p-8">
          <div className="mb-6">
            <BrandLogo />
            <h1 className="mt-5 text-xl font-bold text-white">Initialize Vetrio Global Workspace</h1>
            <p className="mt-1 text-xs text-zinc-400">
              Complete business setup as Owner, or if you were invited as a Partner, verify that your
              login email ({user?.email}) matches your invitation.
            </p>
          </div>

          {error && (
            <div className="mb-4 flex items-start gap-2.5 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-300">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleOnboardingSubmit} className="space-y-4">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-zinc-300">Business Name</label>
              <input
                type="text"
                required
                value={bizName}
                onChange={(e) => setBizName(e.target.value)}
                className="w-full rounded-xl border border-zinc-700 bg-[#0B0C0F] px-3.5 py-2.5 text-sm text-white focus:border-[#D4AF37] focus:outline-none"
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-zinc-300">
                  Business Phone (+91)
                </label>
                <input
                  type="text"
                  value={bizPhone}
                  onChange={(e) => setBizPhone(e.target.value)}
                  placeholder="+91 98765 43210"
                  className="w-full rounded-xl border border-zinc-700 bg-[#0B0C0F] px-3.5 py-2.5 text-sm text-white focus:border-[#D4AF37] focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-zinc-300">
                  Business Email
                </label>
                <input
                  type="email"
                  value={bizEmail}
                  onChange={(e) => setBizEmail(e.target.value)}
                  placeholder="orders@vetrioglobal.in"
                  className="w-full rounded-xl border border-zinc-700 bg-[#0B0C0F] px-3.5 py-2.5 text-sm text-white focus:border-[#D4AF37] focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-zinc-300">
                Business Address
              </label>
              <textarea
                rows={2}
                value={bizAddress}
                onChange={(e) => setBizAddress(e.target.value)}
                placeholder="Street, City, State, PIN Code"
                className="w-full rounded-xl border border-zinc-700 bg-[#0B0C0F] px-3.5 py-2.5 text-sm text-white focus:border-[#D4AF37] focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={busy}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#D4AF37] px-4 py-2.5 text-sm font-semibold text-black hover:bg-[#E5C76B] disabled:opacity-50"
            >
              {busy ? 'Setting up workspace...' : 'Launch Business Manager'}
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#0B0C0F] px-4 py-10">
      <div className="w-full max-w-md rounded-2xl border border-zinc-800 bg-[#12141A] p-6 shadow-2xl sm:p-8">
        <div className="mb-6 flex flex-col items-center text-center">
          <BrandLogo />
          <p className="mt-3 text-xs text-zinc-400">
            Private Internal Operations &amp; Order Management Panel
          </p>
        </div>

        {!isSupabaseConfigured ? (
          <div className="space-y-4">
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-xs leading-relaxed text-amber-100">
              <div className="mb-1.5 flex items-center gap-2 font-semibold text-amber-300">
                <Terminal className="h-4 w-4" />
                Supabase Connection Required
              </div>
              <p className="text-zinc-300">
                Add your public Supabase credentials to <code className="text-white">.env</code>{' '}
                (using <code className="text-white">.env.example</code>) and run the SQL files in{' '}
                <code className="text-white">supabase/migrations/</code>.
              </p>
              <pre className="mt-3 overflow-x-auto rounded-lg bg-black/60 p-2.5 text-[11px] text-zinc-200">
                {`VITE_SUPABASE_URL=https://xxx.supabase.co\nVITE_SUPABASE_ANON_KEY=eyJ...`}
              </pre>
            </div>

            {isDevDemoEnabled && (
              <button
                type="button"
                onClick={enterDevDemoMode}
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-[#D4AF37]/50 bg-[#D4AF37]/15 px-4 py-2.5 text-sm font-semibold text-[#F5E7B2] hover:bg-[#D4AF37]/25"
              >
                Enter Development Demo Sandbox
                <ArrowRight className="h-4 w-4" />
              </button>
            )}
          </div>
        ) : (
          <>
            <div className="mb-5 grid grid-cols-2 gap-1 rounded-xl border border-zinc-800 bg-[#0B0C0F] p-1">
              <button
                type="button"
                onClick={() => {
                  setMode('signin');
                  setError(null);
                }}
                className={`rounded-lg py-2 text-xs font-semibold transition-colors ${
                  mode === 'signin' ? 'bg-[#D4AF37] text-black' : 'text-zinc-400 hover:text-white'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('signup');
                  setError(null);
                }}
                className={`rounded-lg py-2 text-xs font-semibold transition-colors ${
                  mode === 'signup' ? 'bg-[#D4AF37] text-black' : 'text-zinc-400 hover:text-white'
                }`}
              >
                Partner / Owner Sign Up
              </button>
            </div>

            {(error || authError) && (
              <div className="mb-4 flex items-start gap-2.5 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-300">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{error || authError}</span>
              </div>
            )}

            {notice && (
              <div className="mb-4 flex items-start gap-2.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-300">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{notice}</span>
              </div>
            )}

            <form onSubmit={handleAuthSubmit} className="space-y-4">
              {mode === 'signup' && (
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-zinc-300">
                    Full Name
                  </label>
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="e.g. Aarav Mehta"
                    className="w-full rounded-xl border border-zinc-700 bg-[#0B0C0F] px-3.5 py-2.5 text-sm text-white focus:border-[#D4AF37] focus:outline-none"
                  />
                </div>
              )}

              <div>
                <label className="mb-1.5 block text-xs font-medium text-zinc-300">
                  Work Email
                </label>
                <div className="relative">
                  <Mail className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-zinc-500" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="partner@vetrioglobal.in"
                    className="w-full rounded-xl border border-zinc-700 bg-[#0B0C0F] py-2.5 pr-3.5 pl-10 text-sm text-white focus:border-[#D4AF37] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-zinc-300">Password</label>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-zinc-500" />
                  <input
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Minimum 8 characters"
                    className="w-full rounded-xl border border-zinc-700 bg-[#0B0C0F] py-2.5 pr-3.5 pl-10 text-sm text-white focus:border-[#D4AF37] focus:outline-none"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={busy}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#D4AF37] px-4 py-2.5 text-sm font-semibold text-black transition-colors hover:bg-[#E5C76B] disabled:opacity-50"
              >
                {busy
                  ? 'Please wait...'
                  : mode === 'signin'
                  ? 'Sign In to Admin Panel'
                  : 'Create Account'}
              </button>
            </form>

            <div className="mt-5 flex items-center justify-center gap-2 border-t border-zinc-800/80 pt-4 text-[11px] text-zinc-500">
              <ShieldCheck className="h-3.5 w-3.5 text-[#D4AF37]" />
              <span>Protected by Supabase Auth &amp; Row Level Security</span>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
