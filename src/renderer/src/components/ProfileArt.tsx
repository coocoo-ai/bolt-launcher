// The picture for a profile. This is a placeholder until the launcher has a logo
// and profiles can have their own images.
export function ProfileArt({
  official,
  image,
  className = '',
  iconClassName = 'h-20 w-20'
}: {
  official: boolean
  image?: string
  className?: string
  iconClassName?: string
}) {
  return (
    <div
      className={`relative grid aspect-[4/3] w-full place-items-center overflow-hidden rounded-2xl bg-gradient-to-br from-raised via-panel to-ink ${className}`}
    >
      {image ? (
        <img src={image} alt="" className="absolute inset-0 h-full w-full object-cover" />
      ) : (
        <>
          <div className="absolute h-[82%] aspect-square rounded-full border border-brass/20 bg-ink/30 shadow-[0_0_40px_rgba(215,179,106,0.09)]" />
          <div className="absolute h-[68%] aspect-square rounded-full border border-dashed border-brass/20" />
          <svg
            viewBox="0 0 100 100"
            className={`${iconClassName} relative drop-shadow-[0_6px_12px_rgba(0,0,0,0.45)] ${official ? 'text-brass' : 'text-copper'}`}
            aria-hidden
          >
            <path
              d="M29 11h42l22 39-22 39H29L7 50l22-39Z"
              fill="currentColor"
              fillOpacity=".22"
              stroke="currentColor"
              strokeWidth="3"
            />
            <path
              d="M34 19h32l18 31-18 31H34L16 50l18-31Z"
              fill="currentColor"
              fillOpacity=".13"
              stroke="currentColor"
              strokeWidth="1.5"
            />
            <circle cx="50" cy="50" r="19" fill="#211c15" stroke="currentColor" strokeWidth="2.5" />
            <path d="M50 39v22M39 50h22" stroke="currentColor" strokeWidth="6" strokeLinecap="round" />
            <circle cx="50" cy="26" r="1.7" fill="currentColor" />
            <circle cx="76" cy="50" r="1.7" fill="currentColor" />
            <circle cx="50" cy="74" r="1.7" fill="currentColor" />
            <circle cx="24" cy="50" r="1.7" fill="currentColor" />
          </svg>
          <span className="absolute bottom-2 font-display text-[9px] font-semibold uppercase tracking-[0.24em] text-brass/50">
            {official ? 'Factory issue' : 'Custom build'}
          </span>
        </>
      )}
    </div>
  )
}
