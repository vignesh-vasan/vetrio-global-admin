import React, { useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import {
  BarChart3,
  ChevronLeft,
  ChevronRight,
  FileText,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  Receipt,
  RefreshCw,
  Settings,
  ShoppingBag,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useWorkspace } from '../../contexts/WorkspaceContext';
import { BrandLogo } from '../ui/BrandLogo';
import { RoleBadge } from '../ui/Badges';

interface NavItem {
  to: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

const NAV_ITEMS: NavItem[] = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/orders', label: 'Orders', icon: ShoppingBag },
  { to: '/invoices', label: 'Invoices', icon: FileText },
  { to: '/products', label: 'Products & Stock', icon: Package },
  { to: '/customers', label: 'Customers', icon: Users },
  { to: '/expenses', label: 'Expenses', icon: Receipt },
  { to: '/reports', label: 'Sales & Profit', icon: BarChart3 },
  { to: '/settings', label: 'Settings & Team', icon: Settings },
];

export function AppLayout() {
  const { profile, role, signOut, isDemoMode } = useAuth();
  const { business, reloadWorkspace, isLoading } = useWorkspace();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const location = useLocation();

  const currentTitle =
    NAV_ITEMS.find((item) =>
      item.to === '/' ? location.pathname === '/' : location.pathname.startsWith(item.to)
    )?.label || 'VETRIO GLOBAL';

  const renderLinks = (onClickItem?: () => void) => (
    <nav className="flex-1 space-y-1 px-2.5 py-4">
      {NAV_ITEMS.map((item) => {
        const Icon = item.icon;
        return (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.to === '/'}
            onClick={onClickItem}
            className={({ isActive }) =>
              `flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors ${
                isActive
                  ? 'border border-[#D4AF37]/30 bg-[#D4AF37]/12 text-[#F5E7B2]'
                  : 'border border-transparent text-zinc-400 hover:bg-white/5 hover:text-white'
              }`
            }
          >
            <Icon className="h-4.5 w-4.5 shrink-0" />
            {!collapsed && <span className="truncate">{item.label}</span>}
          </NavLink>
        );
      })}
    </nav>
  );

  return (
    <div className="flex min-h-screen bg-[#0B0C0F] text-white">
      {/* Desktop Sidebar */}
      <aside
        className={`hidden flex-col border-r border-zinc-800/80 bg-[#101217] transition-all duration-200 lg:flex ${
          collapsed ? 'w-[74px]' : 'w-64'
        }`}
      >
        <div className="flex h-16 items-center justify-between border-b border-zinc-800/80 px-4">
          <BrandLogo
            collapsed={collapsed}
            logoUrl={business?.logo_url}
            businessName={business?.name || 'VETRIO GLOBAL'}
          />
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            className="rounded-lg p-1.5 text-zinc-400 hover:bg-white/5 hover:text-white"
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
          </button>
        </div>

        {renderLinks()}

        <div className="border-t border-zinc-800/80 p-3">
          {!collapsed && profile && (
            <div className="mb-3 rounded-xl border border-zinc-800/80 bg-[#151820] p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="truncate text-xs font-semibold text-white">
                  {profile.full_name || profile.email}
                </span>
                {role && <RoleBadge role={role} />}
              </div>
              <div className="mt-1 truncate text-[11px] text-zinc-400">{profile.email}</div>
            </div>
          )}
          <button
            type="button"
            onClick={signOut}
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-zinc-800 px-3 py-2 text-xs font-medium text-zinc-300 hover:border-rose-500/40 hover:bg-rose-500/10 hover:text-rose-300"
          >
            <LogOut className="h-4 w-4 shrink-0" />
            {!collapsed && <span>{isDemoMode ? 'Exit Demo Mode' : 'Sign Out'}</span>}
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/75 backdrop-blur-xs"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-10 flex w-72 max-w-[85vw] flex-col border-r border-zinc-800 bg-[#101217]">
            <div className="flex h-16 items-center justify-between border-b border-zinc-800 px-4">
              <BrandLogo
                logoUrl={business?.logo_url}
                businessName={business?.name || 'VETRIO GLOBAL'}
              />
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                className="rounded-lg p-1.5 text-zinc-400 hover:bg-white/5 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            {renderLinks(() => setMobileOpen(false))}
            <div className="border-t border-zinc-800 p-4">
              {profile && (
                <div className="mb-3 flex items-center justify-between">
                  <div className="min-w-0">
                    <div className="truncate text-xs font-semibold text-white">
                      {profile.full_name}
                    </div>
                    <div className="truncate text-[11px] text-zinc-400">{profile.email}</div>
                  </div>
                  {role && <RoleBadge role={role} />}
                </div>
              )}
              <button
                type="button"
                onClick={signOut}
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-zinc-800 px-3 py-2 text-xs font-medium text-zinc-300 hover:bg-rose-500/10 hover:text-rose-300"
              >
                <LogOut className="h-4 w-4" />
                <span>{isDemoMode ? 'Exit Demo Mode' : 'Sign Out'}</span>
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {isDemoMode && (
          <div className="border-b border-amber-500/30 bg-amber-500/10 px-4 py-2 text-center text-xs font-medium text-amber-200">
            DEV DEMO SANDBOX ACTIVE — Changes are stored only in memory for this session. Configure
            Supabase credentials in <code className="rounded bg-black/40 px-1">.env</code> for
            permanent persistence.
          </div>
        )}

        <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b border-zinc-800/80 bg-[#0B0C0F]/90 px-4 backdrop-blur-md sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="rounded-lg border border-zinc-800 p-2 text-zinc-300 hover:bg-zinc-800 lg:hidden"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div>
              <h1 className="text-base font-semibold text-white sm:text-lg">{currentTitle}</h1>
              <p className="hidden text-[11px] text-zinc-400 sm:block">
                {business?.name || 'Vetrio Global'} • Internal Operations (INR / IST)
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => reloadWorkspace()}
              disabled={isLoading}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-[#12141A] px-3 py-1.5 text-xs font-medium text-zinc-300 hover:border-zinc-700 hover:text-white disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin text-[#D4AF37]' : ''}`} />
              <span className="hidden sm:inline">Sync</span>
            </button>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1440px] flex-1 p-4 sm:p-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
