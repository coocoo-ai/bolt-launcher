import { APP_NAME } from '../data/app'

export function TitleBar() {
  const isMac = window.launcher.platform === 'darwin'
  // Leave room for the native window buttons (left on macOS, right elsewhere).
  return (
    <header
      className={`drag flex h-10 shrink-0 items-center border-b border-brass/25 bg-ink/95 ${
        isMac ? 'pl-20' : 'pl-4 pr-36'
      }`}
    >
      <div className="flex items-center gap-2.5">
        <svg viewBox="0 0 24 24" className="h-5 w-5 text-brass" fill="none" aria-hidden>
          <path
            d="M7.5 2.8h9l5.2 8.7-5.2 9.7h-9l-5.2-9.7 5.2-8.7Z"
            fill="currentColor"
            fillOpacity=".2"
            stroke="currentColor"
            strokeWidth="1.5"
          />
          <circle cx="12" cy="11.5" r="4.4" stroke="currentColor" strokeWidth="1.2" />
          <path d="M12 8.8v5.4M9.3 11.5h5.4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
        <span className="font-display text-xs font-bold uppercase tracking-[0.18em] text-snow">{APP_NAME}</span>
        <span className="ml-1 border-l border-brass/30 pl-3 text-[9px] font-semibold uppercase tracking-[0.2em] text-brass/70">
          Steam &amp; steel
        </span>
      </div>
    </header>
  )
}
