interface ZacmaLogoProps {
  compact?: boolean;
}

export function ZacmaLogo({ compact = false }: ZacmaLogoProps) {
  return (
    <div className="flex items-center gap-2.5 shrink-0">
      <svg
        width="30"
        height="30"
        viewBox="0 0 36 36"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        <rect width="36" height="36" rx="8" fill="#1E40AF" />
        <path d="M10 11H21L13.5 25H26" stroke="#FFFFFF" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M23.5 10.5L28 13.5L23.5 16.5V10.5Z" fill="#DC2626" />
      </svg>
      <span className="font-display font-bold text-base tracking-tight text-slate-900 whitespace-nowrap shrink-0">
        {compact ? 'Zacma' : 'Zacma Studio'}
      </span>
    </div>
  );
}
