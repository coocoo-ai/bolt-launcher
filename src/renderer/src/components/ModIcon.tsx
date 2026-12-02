// A mod's picture, or its first letter when it has none.
export function ModIcon({ name, url }: { name: string; url?: string | null }) {
  if (url) return <img src={url} alt="" className="h-12 w-12 shrink-0 rounded-lg bg-raised object-cover" />
  return (
    <span
      aria-hidden
      className="grid h-12 w-12 shrink-0 place-items-center rounded-lg bg-raised font-display text-lg font-semibold text-mute"
    >
      {name.charAt(0).toUpperCase()}
    </span>
  )
}
