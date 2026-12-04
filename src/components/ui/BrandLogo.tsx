import { Gem } from 'lucide-react';

interface BrandLogoProps {
  collapsed?: boolean;
  logoUrl?: string;
  businessName?: string;
}

export function BrandLogo({ collapsed = false, logoUrl, businessName = 'VETRIO GLOBAL' }: BrandLogoProps) {
  return (
    <div className="flex items-center gap-3">
      {logoUrl ? (
        <img
          src={logoUrl}
          alt={businessName}
          className="h-9 w-9 shrink-0 rounded-lg border border-[#D4AF37]/40 object-cover"
        />
      ) : (
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#D4AF37]/40 bg-gradient-to-br from-[#D4AF37]/20 to-[#1A1D24] text-[#D4AF37]">
          <Gem className="h-5 w-5" />
        </div>
      )}
      {!collapsed && (
        <div className="min-w-0">
          <div className="font-brand truncate text-base font-bold tracking-wider text-white">
            {businessName.toUpperCase()}
          </div>
          <div className="text-[10px] font-medium tracking-[0.22em] text-[#D4AF37] uppercase">
            Business Manager
          </div>
        </div>
      )}
    </div>
  );
}
