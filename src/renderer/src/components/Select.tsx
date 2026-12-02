import type { SelectHTMLAttributes } from 'react'

interface Props extends SelectHTMLAttributes<HTMLSelectElement> {
  wrapperClassName?: string
}

// A native dropdown with our styling. Native keeps it accessible and keyboard friendly.
export function Select({ wrapperClassName = '', children, ...props }: Props) {
  return (
    <span className={`relative inline-block ${wrapperClassName}`}>
      <select
        {...props}
        className="w-full appearance-none rounded-lg border border-line bg-raised py-2 pl-3 pr-9 text-sm font-medium text-snow transition-colors hover:border-mute"
      >
        {children}
      </select>
      <svg
        className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-mute"
        width="14"
        height="14"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden
      >
        <path d="m6 9 6 6 6-6" />
      </svg>
    </span>
  )
}
