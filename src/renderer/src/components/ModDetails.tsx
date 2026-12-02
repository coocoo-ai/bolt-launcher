import { useEffect, useState, type ReactNode } from 'react'
import ReactMarkdown from 'react-markdown'
import rehypeRaw from 'rehype-raw'
import rehypeSanitize, { defaultSchema } from 'rehype-sanitize'

interface Props {
  projectId: string
  mcVersion: string
  fallbackTitle: string
  selectedVersionId?: string
  isAdded: boolean
  canEdit: boolean
  relaunchNotice: ReactNode
  onAdd: () => void
  onSelectVersion: (version: ModVersionInfo | null) => void
  onBack: () => void
}

type Tab = 'description' | 'versions'

const descriptionSchema = {
  ...defaultSchema,
  tagNames: [...(defaultSchema.tagNames ?? []), 'details', 'summary'],
  attributes: { ...(defaultSchema.attributes ?? {}), details: ['open'] }
}

export function ModDetails({
  projectId,
  mcVersion,
  fallbackTitle,
  selectedVersionId,
  isAdded,
  canEdit,
  relaunchNotice,
  onAdd,
  onSelectVersion,
  onBack
}: Props) {
  const [tab, setTab] = useState<Tab>('description')
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [versions, setVersions] = useState<ModVersionInfo[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    setLoading(true)
    setError(null)
    window.launcher.mods.details({ projectId, mcVersion }).then((result) => {
      if (!active) return
      setLoading(false)
      if (!result.ok) {
        setError(result.error)
        return
      }
      setTitle(result.title)
      setDescription(result.description)
      setVersions(result.versions)
    }).catch((reason) => {
      if (!active) return
      setLoading(false)
      setError(reason instanceof Error ? reason.message : 'Could not load mod details.')
    })
    return () => {
      active = false
    }
  }, [projectId, mcVersion])

  const automaticVersion =
    versions.find((version) => version.versionType === 'release') ??
    versions.find((version) => version.versionType === 'beta') ??
    versions[0]
  const selectedInList = versions.some((version) => version.id === selectedVersionId)

  return (
    <div className="flex h-full min-h-0 flex-col px-8 py-7">
      <button onClick={onBack} className="self-start text-sm text-mute transition-colors hover:text-snow">
        Back to profile
      </button>

      <div className="mt-4 flex items-center justify-between gap-4">
        <h1 className="truncate font-display text-2xl font-semibold">{title || fallbackTitle}</h1>
        <button
          onClick={onAdd}
          disabled={isAdded || !canEdit}
          className="shrink-0 rounded-lg border border-line px-4 py-2 text-sm font-medium text-snow transition-colors hover:border-mute disabled:border-transparent disabled:text-mute"
        >
          {isAdded ? 'Added' : 'Add to profile'}
        </button>
      </div>
      <p className="mt-1 text-sm text-mute">Fabric, Minecraft {mcVersion}</p>
      {relaunchNotice}

      <div role="tablist" aria-label="Mod details" className="mt-6 flex shrink-0 gap-5 border-b border-line">
        <button
          role="tab"
          aria-selected={tab === 'description'}
          onClick={() => setTab('description')}
          className={`border-b-2 pb-2 text-sm transition-colors ${
            tab === 'description' ? 'border-accent text-snow' : 'border-transparent text-mute hover:text-snow'
          }`}
        >
          Description
        </button>
        <button
          role="tab"
          aria-selected={tab === 'versions'}
          onClick={() => setTab('versions')}
          className={`border-b-2 pb-2 text-sm transition-colors ${
            tab === 'versions' ? 'border-accent text-snow' : 'border-transparent text-mute hover:text-snow'
          }`}
        >
          Versions
        </button>
      </div>

      <div role="tabpanel" className="mt-4 min-h-0 flex-1 overflow-y-auto">
        {loading ? (
          <p className="text-sm text-mute">Loading mod details…</p>
        ) : error ? (
          <p role="alert" className="text-sm text-accent">
            {error}
          </p>
        ) : tab === 'description' ? (
          description ? (
            <div className="break-words text-sm leading-7 text-mute [&_a]:text-accent [&_a]:underline [&_details]:my-3 [&_details]:rounded-md [&_details]:border [&_details]:border-line [&_h1]:mb-3 [&_h1]:font-display [&_h1]:text-xl [&_h2]:mb-2 [&_h2]:mt-5 [&_h2]:font-display [&_h2]:text-lg [&_li]:ml-5 [&_ol]:list-decimal [&_p]:mb-3 [&_summary]:cursor-pointer [&_summary]:px-3 [&_summary]:py-2 [&_summary]:font-medium [&_summary]:text-snow [&_ul]:list-disc">
              <ReactMarkdown
                rehypePlugins={[rehypeRaw, [rehypeSanitize, descriptionSchema]]}
                components={{ a: ({ children }) => <span>{children}</span> }}
              >
                {description}
              </ReactMarkdown>
            </div>
          ) : (
            <p className="text-sm text-mute">No description provided.</p>
          )
        ) : (
          <div className="flex flex-col gap-2">
            <p className="mb-1 text-sm text-mute">Versions compatible with Fabric and Minecraft {mcVersion}.</p>
            {selectedVersionId && !selectedInList && (
              <p role="alert" className="text-sm text-accent">
                The selected version is not compatible with this Minecraft version. Choose another version.
              </p>
            )}
            <button
              aria-pressed={!selectedVersionId}
              disabled={!canEdit}
              onClick={() => onSelectVersion(null)}
              className={`flex items-center justify-between gap-4 rounded-lg border px-4 py-3 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${
                !selectedVersionId ? 'border-accent bg-raised' : 'border-line hover:border-mute'
              }`}
            >
              <span>
                <span className="block text-sm font-medium text-snow">Automatic (latest compatible)</span>
                <span className="block text-xs text-mute">
                  {automaticVersion ? automaticVersion.versionNumber : 'No compatible versions found'}
                </span>
              </span>
              {!selectedVersionId && <span className="text-xs text-accent">Selected</span>}
            </button>
            {versions.map((version) => {
              const selected = version.id === selectedVersionId
              return (
                <button
                  key={version.id}
                  aria-pressed={selected}
                  disabled={!canEdit}
                  onClick={() => onSelectVersion(version)}
                  className={`flex items-center justify-between gap-4 rounded-lg border px-4 py-3 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${
                    selected ? 'border-accent bg-raised' : 'border-line hover:border-mute'
                  }`}
                >
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium text-snow">
                      {version.name || version.versionNumber}
                    </span>
                    <span className="block text-xs text-mute">
                      {version.versionNumber} · {version.versionType}
                      {version.datePublished ? ` · ${version.datePublished.slice(0, 10)}` : ''}
                    </span>
                  </span>
                  {selected && <span className="shrink-0 text-xs text-accent">Selected</span>}
                </button>
              )
            })}
            {versions.length === 0 && <p className="text-sm text-mute">No compatible versions found.</p>}
          </div>
        )}
      </div>
    </div>
  )
}
