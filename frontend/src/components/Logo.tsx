import { cn } from '@/lib/utils';

// The app mark: a hexagon with a request and a response arrow, as on the app icon.
export function Logo({ className }: { className?: string }) {
  return (
    <svg viewBox="100 100 824 824" className={cn('h-6 w-6 shrink-0', className)} aria-hidden>
      <defs>
        <linearGradient id="logo-bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#132238" /><stop offset="1" stopColor="#071019" /></linearGradient>
        <linearGradient id="logo-ring" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#67e8f9" /><stop offset="1" stopColor="#34d399" /></linearGradient>
      </defs>
      <rect x="100" y="100" width="824" height="824" rx="186" fill="url(#logo-bg)" />
      <polygon points="512,232 754.5,372 754.5,652 512,792 269.5,652 269.5,372" fill="none" stroke="url(#logo-ring)" strokeWidth="48" strokeLinejoin="round" />
      <g strokeWidth="52" strokeLinecap="round" strokeLinejoin="round" fill="none">
        <path d="M382 448H626M574 396l56 52-56 52" stroke="#67e8f9" />
        <path d="M642 580H398M450 528l-56 52 56 52" stroke="#34d399" />
      </g>
    </svg>
  );
}
