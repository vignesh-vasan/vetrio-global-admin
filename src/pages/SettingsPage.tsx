import React, { useCallback, useEffect, useState } from 'react';
import { Lock, Save, Shield, Trash2, UserPlus, Users } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { useWorkspace } from '../contexts/WorkspaceContext';
import { dataService } from '../services/dataService';
import type { BusinessInvitation, BusinessMember, MemberRole } from '../types/database';
import { formatDateIST } from '../utils/formatters';
import { RoleBadge } from '../components/ui/Badges';
import { ErrorState, LoadingState } from '../components/ui/StateViews';

export function SettingsPage() {
  const { isOwner, user, isDemoMode, refreshAuthContext } = useAuth();
  const { showToast } = useToast();
  const { business, isLoading, error, reloadWorkspace } = useWorkspace();

  // Business Settings Form State
  const [name, setName] = useState(business?.name || 'Vetrio Global');
  const [address, setAddress] = useState(business?.address || '');
  const [email, setEmail] = useState(business?.email || '');
  const [phone, setPhone] = useState(business?.phone || '');
  const [gstin, setGstin] = useState(business?.gstin || '');
  const [logoUrl, setLogoUrl] = useState(business?.logo_url || '');
  const [invoiceFooter, setInvoiceFooter] = useState(business?.invoice_footer || '');
  const [orderPrefix, setOrderPrefix] = useState(business?.order_prefix || 'VG');
  const [invoicePrefix, setInvoicePrefix] = useState(business?.invoice_prefix || 'VG-INV-');
  const [defaultTaxRate, setDefaultTaxRate] = useState(business?.default_tax_rate ?? 0);
  const [waCatalogUrl, setWaCatalogUrl] = useState(business?.wa_catalog_url || '');
  const [metaCatalogId, setMetaCatalogId] = useState(business?.meta_catalog_id || '');
  const [savingSettings, setSavingSettings] = useState(false);

  // Team State
  const [members, setMembers] = useState<BusinessMember[]>([]);
  const [invitations, setInvitations] = useState<BusinessInvitation[]>([]);
  const [teamLoading, setTeamLoading] = useState(true);

  // Invite Partner Form
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteName, setInviteName] = useState('');
  const [inviteRole, setInviteRole] = useState<MemberRole>('partner');
  const [invitePassword, setInvitePassword] = useState('');
  const [inviting, setInviting] = useState(false);

  useEffect(() => {
    if (!business) return;
    setName(business.name);
    setAddress(business.address);
    setEmail(business.email);
    setPhone(business.phone);
    setGstin(business.gstin);
    setLogoUrl(business.logo_url);
    setInvoiceFooter(business.invoice_footer);
    setOrderPrefix(business.order_prefix);
    setInvoicePrefix(business.invoice_prefix);
    setDefaultTaxRate(business.default_tax_rate);
    setWaCatalogUrl(business.wa_catalog_url || '');
    setMetaCatalogId(business.meta_catalog_id || '');
  }, [business]);

  const loadTeam = useCallback(async () => {
    if (!business) return;
    setTeamLoading(true);
    try {
      const res = await dataService.fetchTeam(business.id, isDemoMode);
      setMembers(res.members);
      setInvitations(res.invitations);
    } catch (err) {
      showToast('Failed to load team', 'error', err instanceof Error ? err.message : undefined);
    } finally {
      setTeamLoading(false);
    }
  }, [business, isDemoMode, showToast]);

  useEffect(() => {
    loadTeam();
  }, [loadTeam]);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isOwner) return;
    setSavingSettings(true);
    try {
      await dataService.updateBusinessSettings(
        business.id,
        {
          name: name.trim() || 'Vetrio Global',
          address: address.trim(),
          email: email.trim(),
          phone: phone.trim(),
          gstin: gstin.trim().toUpperCase(),
          logo_url: logoUrl.trim(),
          invoice_footer: invoiceFooter.trim(),
          order_prefix: orderPrefix.trim() || 'VG',
          invoice_prefix: invoicePrefix.trim() || 'VG-INV-',
          default_tax_rate: Math.max(0, Math.min(100, Number(defaultTaxRate))),
          wa_catalog_url: waCatalogUrl.trim(),
          meta_catalog_id: metaCatalogId.trim(),
        },
        isDemoMode
      );
      await Promise.all([reloadWorkspace(), refreshAuthContext()]);
      showToast('Business settings saved', 'success');
    } catch (err) {
      showToast('Failed to save settings', 'error', err instanceof Error ? err.message : undefined);
    } finally {
      setSavingSettings(false);
    }
  };

  const handleInvitePartner = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isOwner) return;
    if (!inviteEmail.trim() || !inviteName.trim()) {
      showToast('Partner name and email are required', 'error');
      return;
    }
    if (invitePassword && invitePassword.length < 8) {
      showToast('Initial password must be at least 8 characters', 'error');
      return;
    }

    setInviting(true);
    try {
      const result = await dataService.invitePartner(
        business.id,
        inviteEmail,
        inviteName,
        inviteRole,
        invitePassword || undefined,
        isDemoMode
      );
      setInviteEmail('');
      setInviteName('');
      setInvitePassword('');
      await loadTeam();
      if (result.accountCreated) {
        showToast(
          'Partner invited & account created',
          'success',
          result.emailConfirmationRequired
            ? 'Partner should confirm their email before signing in.'
            : 'Partner can now sign in with the credentials provided.'
        );
      } else {
        showToast(
          'Partner invitation saved',
          'success',
          'Ask your partner to sign up on the login page using this exact email.'
        );
      }
    } catch (err) {
      showToast('Invitation issue', 'error', err instanceof Error ? err.message : undefined);
    } finally {
      setInviting(false);
    }
  };

  const handleToggleMemberStatus = async (member: BusinessMember) => {
    if (!isOwner || member.user_id === user?.id) return;
    const nextStatus = member.status === 'active' ? 'disabled' : 'active';
    try {
      await dataService.updateMemberRoleOrStatus(member.id, { status: nextStatus }, isDemoMode);
      await loadTeam();
      showToast(`Member ${nextStatus === 'active' ? 'activated' : 'disabled'}`, 'success');
    } catch (err) {
      showToast('Update failed', 'error', err instanceof Error ? err.message : undefined);
    }
  };

  const handleRevokeInvitation = async (invId: string) => {
    if (!isOwner) return;
    try {
      await dataService.revokeInvitation(invId, isDemoMode);
      await loadTeam();
      showToast('Invitation removed', 'info');
    } catch (err) {
      showToast('Could not remove invitation', 'error', err instanceof Error ? err.message : undefined);
    }
  };

  if (isLoading) return <LoadingState />;
  if (error) return <ErrorState message={error} onRetry={reloadWorkspace} />;

  return (
    <div className="space-y-6">
      {!isOwner && (
        <div className="flex items-center gap-3 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 text-xs text-amber-200">
          <Lock className="h-4 w-4 shrink-0 text-amber-400" />
          <span>
            You are signed in as a <strong>Partner</strong>. Only the <strong>Owner</strong> can
            edit critical business settings or manage team access.
          </span>
        </div>
      )}

      {/* Business Settings Card */}
      <form
        onSubmit={handleSaveSettings}
        className="space-y-5 rounded-2xl border border-zinc-800/80 bg-[#12141A] p-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 pb-4">
          <div>
            <h2 className="text-base font-semibold text-white">Business Profile &amp; Prefixes</h2>
            <p className="text-xs text-zinc-400">
              Country: {business.country} • Currency: {business.currency} • Timezone:{' '}
              {business.timezone}
            </p>
          </div>
          {isOwner && (
            <button
              type="submit"
              disabled={savingSettings}
              className="inline-flex items-center gap-2 rounded-xl bg-[#D4AF37] px-4 py-2 text-xs font-semibold text-black hover:bg-[#E5C76B] disabled:opacity-50"
            >
              <Save className="h-4 w-4" />
              {savingSettings ? 'Saving...' : 'Save Settings'}
            </button>
          )}
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-zinc-300">Business Name</label>
            <input
              type="text"
              disabled={!isOwner}
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full rounded-lg border border-zinc-700 bg-[#0B0C0F] px-3 py-2 text-sm text-white disabled:opacity-60 focus:border-[#D4AF37] focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-zinc-300">
              Contact Phone (+91)
            </label>
            <input
              type="text"
              disabled={!isOwner}
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="w-full rounded-lg border border-zinc-700 bg-[#0B0C0F] px-3 py-2 text-sm text-white disabled:opacity-60 focus:border-[#D4AF37] focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-zinc-300">Business Email</label>
            <input
              type="email"
              disabled={!isOwner}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full rounded-lg border border-zinc-700 bg-[#0B0C0F] px-3 py-2 text-sm text-white disabled:opacity-60 focus:border-[#D4AF37] focus:outline-none"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-medium text-zinc-300">
              Business Address
            </label>
            <input
              type="text"
              disabled={!isOwner}
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className="w-full rounded-lg border border-zinc-700 bg-[#0B0C0F] px-3 py-2 text-sm text-white disabled:opacity-60 focus:border-[#D4AF37] focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-zinc-300">
              GSTIN (Optional — leave blank if unregistered)
            </label>
            <input
              type="text"
              disabled={!isOwner}
              value={gstin}
              onChange={(e) => setGstin(e.target.value)}
              placeholder="e.g. 27ABCDE1234F1Z5"
              className="w-full rounded-lg border border-zinc-700 bg-[#0B0C0F] px-3 py-2 text-sm text-white uppercase disabled:opacity-60 focus:border-[#D4AF37] focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-zinc-300">
              Order ID Prefix
            </label>
            <input
              type="text"
              disabled={!isOwner}
              value={orderPrefix}
              onChange={(e) => setOrderPrefix(e.target.value)}
              className="w-full rounded-lg border border-zinc-700 bg-[#0B0C0F] px-3 py-2 text-sm text-white disabled:opacity-60 focus:border-[#D4AF37] focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-zinc-300">Invoice Prefix</label>
            <input
              type="text"
              disabled={!isOwner}
              value={invoicePrefix}
              onChange={(e) => setInvoicePrefix(e.target.value)}
              className="w-full rounded-lg border border-zinc-700 bg-[#0B0C0F] px-3 py-2 text-sm text-white disabled:opacity-60 focus:border-[#D4AF37] focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-zinc-300">
              Default Tax Rate (%)
            </label>
            <input
              type="number"
              min={0}
              max={100}
              step="0.1"
              disabled={!isOwner}
              value={defaultTaxRate}
              onChange={(e) => setDefaultTaxRate(Number(e.target.value))}
              className="w-full rounded-lg border border-zinc-700 bg-[#0B0C0F] px-3 py-2 text-sm text-white disabled:opacity-60 focus:border-[#D4AF37] focus:outline-none"
            />
          </div>

          <div className="sm:col-span-2 lg:col-span-3">
            <label className="mb-1 block text-xs font-medium text-zinc-300">
              Logo URL (optional)
            </label>
            <input
              type="url"
              disabled={!isOwner}
              value={logoUrl}
              onChange={(e) => setLogoUrl(e.target.value)}
              placeholder="https://..."
              className="w-full rounded-lg border border-zinc-700 bg-[#0B0C0F] px-3 py-2 text-sm text-white disabled:opacity-60 focus:border-[#D4AF37] focus:outline-none"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-medium text-zinc-300">
              WhatsApp Business Catalog Link (optional — auto-uses Business Phone if blank)
            </label>
            <input
              type="url"
              disabled={!isOwner}
              value={waCatalogUrl}
              onChange={(e) => setWaCatalogUrl(e.target.value)}
              placeholder="https://wa.me/c/919876543210"
              className="w-full rounded-lg border border-zinc-700 bg-[#0B0C0F] px-3 py-2 text-sm text-white disabled:opacity-60 focus:border-[#D4AF37] focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-zinc-300">
              Meta / WhatsApp Catalog ID (for live sync)
            </label>
            <input
              type="text"
              disabled={!isOwner}
              value={metaCatalogId}
              onChange={(e) => setMetaCatalogId(e.target.value)}
              placeholder="e.g. 123456789012345"
              className="w-full rounded-lg border border-zinc-700 bg-[#0B0C0F] px-3 py-2 text-sm text-white disabled:opacity-60 focus:border-[#D4AF37] focus:outline-none"
            />
          </div>

          <div className="sm:col-span-2 lg:col-span-3">
            <label className="mb-1 block text-xs font-medium text-zinc-300">
              Invoice Footer &amp; Terms Note
            </label>
            <textarea
              rows={2}
              disabled={!isOwner}
              value={invoiceFooter}
              onChange={(e) => setInvoiceFooter(e.target.value)}
              className="w-full rounded-lg border border-zinc-700 bg-[#0B0C0F] px-3 py-2 text-sm text-white disabled:opacity-60 focus:border-[#D4AF37] focus:outline-none"
            />
          </div>
        </div>
      </form>

      {/* Team & Partner Invitations */}
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-4 rounded-2xl border border-zinc-800/80 bg-[#12141A] p-6 lg:col-span-2">
          <div className="flex items-center gap-2">
            <Users className="h-4 w-4 text-[#D4AF37]" />
            <h2 className="text-base font-semibold text-white">Team Members</h2>
          </div>

          {teamLoading ? (
            <LoadingState message="Loading team members..." />
          ) : (
            <div className="space-y-2.5">
              {members.map((m) => (
                <div
                  key={m.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-zinc-800 bg-[#161922] px-4 py-3 text-xs"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-white">
                        {m.profile?.full_name || 'Team Member'}
                      </span>
                      <RoleBadge role={m.role} />
                      {m.status === 'disabled' && (
                        <span className="rounded-full bg-rose-500/20 px-2 py-0.5 text-[10px] text-rose-300">
                          Disabled
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 text-zinc-400">{m.profile?.email}</div>
                  </div>

                  {isOwner && m.user_id !== user?.id && (
                    <button
                      type="button"
                      onClick={() => handleToggleMemberStatus(m)}
                      className="rounded-lg border border-zinc-700 px-3 py-1.5 text-[11px] font-medium text-zinc-300 hover:bg-zinc-800"
                    >
                      {m.status === 'active' ? 'Disable Access' : 'Restore Access'}
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}

          {invitations.length > 0 && (
            <div className="space-y-2 pt-3">
              <div className="text-xs font-semibold text-zinc-400 uppercase">
                Partner Invitations
              </div>
              {invitations.map((inv) => (
                <div
                  key={inv.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-zinc-800 bg-[#0F1117] px-4 py-2.5 text-xs"
                >
                  <div>
                    <span className="font-medium text-white">{inv.full_name || inv.email}</span>{' '}
                    <span className="text-zinc-400">({inv.email})</span>
                    <div className="text-[11px] text-zinc-500">
                      Invited {formatDateIST(inv.created_at)} •{' '}
                      {inv.accepted_at ? 'Accepted' : 'Pending signup'}
                    </div>
                  </div>
                  {isOwner && !inv.accepted_at && (
                    <button
                      type="button"
                      onClick={() => handleRevokeInvitation(inv.id)}
                      className="rounded-lg p-1.5 text-zinc-400 hover:bg-rose-500/10 hover:text-rose-400"
                      title="Revoke invitation"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Invite Partner Form (Owner Only) */}
        <div className="rounded-2xl border border-zinc-800/80 bg-[#12141A] p-6">
          <div className="mb-4 flex items-center gap-2">
            <UserPlus className="h-4 w-4 text-[#D4AF37]" />
            <h2 className="text-base font-semibold text-white">Invite Business Partner</h2>
          </div>

          {!isOwner ? (
            <div className="flex items-start gap-2.5 rounded-xl border border-zinc-800 bg-[#161922] p-4 text-xs text-zinc-400">
              <Shield className="mt-0.5 h-4 w-4 shrink-0 text-zinc-500" />
              <span>Only the business Owner can invite or create partner accounts.</span>
            </div>
          ) : (
            <form onSubmit={handleInvitePartner} className="space-y-3.5">
              <div>
                <label className="mb-1 block text-xs font-medium text-zinc-300">
                  Partner Full Name *
                </label>
                <input
                  type="text"
                  required
                  value={inviteName}
                  onChange={(e) => setInviteName(e.target.value)}
                  placeholder="e.g. Rohan Verma"
                  className="w-full rounded-lg border border-zinc-700 bg-[#0B0C0F] px-3 py-2 text-xs text-white focus:border-[#D4AF37] focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-zinc-300">
                  Partner Email *
                </label>
                <input
                  type="email"
                  required
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  placeholder="partner@vetrioglobal.in"
                  className="w-full rounded-lg border border-zinc-700 bg-[#0B0C0F] px-3 py-2 text-xs text-white focus:border-[#D4AF37] focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-zinc-300">Role</label>
                <select
                  value={inviteRole}
                  onChange={(e) => setInviteRole(e.target.value as MemberRole)}
                  className="w-full rounded-lg border border-zinc-700 bg-[#0B0C0F] px-3 py-2 text-xs text-white focus:border-[#D4AF37] focus:outline-none"
                >
                  <option value="partner">Partner (Orders, Products, Invoices, Reports)</option>
                  <option value="owner">Co-Owner (Full Admin &amp; Settings)</option>
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-zinc-300">
                  Initial Password (optional, min 8 chars)
                </label>
                <input
                  type="password"
                  value={invitePassword}
                  onChange={(e) => setInvitePassword(e.target.value)}
                  placeholder="Leave blank if partner will self-register"
                  className="w-full rounded-lg border border-zinc-700 bg-[#0B0C0F] px-3 py-2 text-xs text-white focus:border-[#D4AF37] focus:outline-none"
                />
                <p className="mt-1 text-[11px] text-zinc-500">
                  Uses secure client signup without service keys. Partner is auto-linked via RLS
                  invitation.
                </p>
              </div>

              <button
                type="submit"
                disabled={inviting}
                className="w-full rounded-xl bg-[#D4AF37] py-2.5 text-xs font-semibold text-black hover:bg-[#E5C76B] disabled:opacity-50"
              >
                {inviting ? 'Sending Invitation...' : 'Invite Partner'}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
