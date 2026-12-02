import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

interface Props {
  id?: string
  value: string
  versions: string[]
  disabledVersions?: string[]
  disableUnlistedVersion?: boolean
  disabled?: boolean
  wrapperClassName?: string
  onChange: (version: string) => void
}

interface VersionGroup {
  label: string
  versions: string[]
}

function versionGroup(version: string): string {
  const [major, minor] = version.split('.')
  return Number(major) >= 26 ? `${major}.x` : `${major}.${minor ?? '0'}.x`
}

function groupVersions(versions: string[]): VersionGroup[] {
  const groups = new Map<string, string[]>()
  for (const version of versions) {
    const label = versionGroup(version)
    const entries = groups.get(label) ?? []
    if (!entries.includes(version)) entries.push(version)
    groups.set(label, entries)
  }
  return [...groups].map(([label, entries]) => ({
    label,
    versions: entries.sort((a, b) => b.localeCompare(a, undefined, { numeric: true }))
  }))
}

export function VersionSelect({
  id,
  value,
  versions,
  disabledVersions = [],
  disableUnlistedVersion = false,
  disabled = false,
  wrapperClassName = '',
  onChange
}: Props) {
  const triggerRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)
  const [expandedGroups, setExpandedGroups] = useState<string[]>([])
  const [position, setPosition] = useState({ top: 0, left: 8, width: 240, maxHeight: 320 })
  const allVersions = [...new Set([...versions, ...disabledVersions, ...(versions.includes(value) ? [] : [value])])]
  const groups = groupVersions(allVersions)

  function updatePosition() {
    const trigger = triggerRef.current
    if (!trigger) return
    const bounds = trigger.getBoundingClientRect()
    const width = Math.min(Math.max(bounds.width, 240), window.innerWidth - 16)
    const left = Math.max(8, Math.min(bounds.left, window.innerWidth - width - 8))
    const spaceBelow = window.innerHeight - bounds.bottom - 8
    const spaceAbove = bounds.top - 8
    const openAbove = spaceBelow < 240 && spaceAbove > spaceBelow
    const available = openAbove ? spaceAbove : spaceBelow
    const maxHeight = Math.max(120, Math.min(320, available))
    setPosition({
      top: openAbove ? Math.max(8, bounds.top - maxHeight - 4) : bounds.bottom + 4,
      left,
      width,
      maxHeight
    })
  }

  useEffect(() => {
    if (!open) return
    updatePosition()
    const closeOnOutsidePointer = (event: PointerEvent) => {
      const target = event.target as Node
      if (triggerRef.current?.contains(target) || menuRef.current?.contains(target)) return
      setOpen(false)
    }
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      setOpen(false)
      triggerRef.current?.focus()
    }
    window.addEventListener('pointerdown', closeOnOutsidePointer)
    window.addEventListener('keydown', closeOnEscape)
    window.addEventListener('resize', updatePosition)
    window.addEventListener('scroll', updatePosition, true)
    return () => {
      window.removeEventListener('pointerdown', closeOnOutsidePointer)
      window.removeEventListener('keydown', closeOnEscape)
      window.removeEventListener('resize', updatePosition)
      window.removeEventListener('scroll', updatePosition, true)
    }
  }, [open])

  useEffect(() => {
    if (open) menuRef.current?.querySelector<HTMLButtonElement>('button')?.focus()
  }, [open])

  function toggleOpen() {
    if (disabled) return
    if (!open) setExpandedGroups([versionGroup(value)])
    setOpen((current) => !current)
  }

  return (
    <span className={`relative inline-block w-full ${wrapperClassName}`}>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        disabled={disabled}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={toggleOpen}
        className="flex min-h-10 w-full items-center justify-between gap-3 rounded-lg border border-line bg-raised py-2 pl-3 pr-3 text-left text-sm font-medium text-snow transition-colors hover:border-mute disabled:cursor-not-allowed disabled:opacity-60"
      >
        <span className="truncate">{value}</span>
        <svg
          className={`shrink-0 text-mute transition-transform ${open ? 'rotate-180' : ''}`}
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
      </button>
      {open &&
        createPortal(
          <div
            ref={menuRef}
            role="dialog"
            aria-label="Choose a Minecraft version"
            className="fixed z-[100] overflow-y-auto rounded-lg border border-line bg-raised p-1.5 shadow-2xl"
            style={{ top: position.top, left: position.left, width: position.width, maxHeight: position.maxHeight }}
          >
            {groups.map((group) => {
              const expanded = expandedGroups.includes(group.label)
              return (
                <section key={group.label}>
                  <button
                    type="button"
                    aria-expanded={expanded}
                    onClick={() =>
                      setExpandedGroups((current) =>
                        expanded ? current.filter((label) => label !== group.label) : [...current, group.label]
                      )
                    }
                    className="flex w-full items-center justify-between rounded-md px-2.5 py-2 text-left text-xs font-semibold uppercase tracking-[0.12em] text-brass hover:bg-panel"
                  >
                    <span>{group.label}</span>
                    <svg
                      className={`text-mute transition-transform ${expanded ? 'rotate-90' : ''}`}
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
                      <path d="m9 18 6-6-6-6" />
                    </svg>
                  </button>
                  {expanded && (
                    <div className="pb-1">
                      {group.versions.map((version) => {
                        const comingSoon = disabledVersions.includes(version)
                        const unavailable = comingSoon || (disableUnlistedVersion && !versions.includes(version))
                        return (
                          <button
                            key={version}
                            type="button"
                            disabled={unavailable}
                            aria-pressed={version === value}
                            onClick={() => {
                              onChange(version)
                              setOpen(false)
                              triggerRef.current?.focus()
                            }}
                            className={`flex w-full items-center justify-between rounded-md px-3 py-1.5 text-left text-sm transition-colors ${
                              unavailable
                                ? 'cursor-not-allowed text-mute/50'
                                : version === value
                                  ? 'bg-accent/15 text-accent'
                                  : 'text-snow hover:bg-panel'
                            }`}
                          >
                            <span>{version}</span>
                            {comingSoon && (
                              <span className="text-[9px] uppercase tracking-wide text-mute">Soon</span>
                            )}
                          </button>
                        )
                      })}
                    </div>
                  )}
                </section>
              )
            })}
          </div>,
          document.body
        )}
    </span>
  )
}
