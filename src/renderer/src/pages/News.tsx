import { useEffect, useState, type FormEvent } from 'react'

const EMPTY_DRAFT: NewsPostDraft = {
  title: '',
  tag: 'Update',
  summary: '',
  body: '',
  link: ''
}

function formatDate(value: string): string {
  const date = new Date(`${value}T00:00:00`)
  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' })
}

export function NewsPage() {
  const canPublish = import.meta.env.DEV
  const [feed, setFeed] = useState<NewsFeed | null>(null)
  const [loading, setLoading] = useState(true)
  const [feedError, setFeedError] = useState<string | null>(null)
  const [publisherLogin, setPublisherLogin] = useState<string | null>(null)
  const [publisherLoading, setPublisherLoading] = useState(canPublish)
  const [token, setToken] = useState('')
  const [publisherError, setPublisherError] = useState<string | null>(null)
  const [draft, setDraft] = useState<NewsPostDraft>(EMPTY_DRAFT)
  const [publishing, setPublishing] = useState(false)
  const [publishMessage, setPublishMessage] = useState<string | null>(null)

  async function refreshNews() {
    setLoading(true)
    setFeedError(null)
    try {
      const result = await window.launcher.news.get()
      if (!result.ok) {
        setFeedError(result.error)
        return
      }
      setFeed(result.feed)
    } catch (error) {
      setFeedError(error instanceof Error ? error.message : 'Could not load news.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void refreshNews()
    if (!canPublish) return

    let active = true
    window.launcher.news.publisher().then((result) => {
      if (!active) return
      if (!result.ok) {
        setPublisherError(result.error)
      } else {
        setPublisherLogin(result.connected ? result.login ?? null : null)
      }
      setPublisherLoading(false)
    }).catch((error: unknown) => {
      if (!active) return
      setPublisherError(error instanceof Error ? error.message : 'Could not check the connected GitHub account.')
      setPublisherLoading(false)
    })
    return () => {
      active = false
    }
  }, [canPublish])

  async function connectPublisher(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setPublisherError(null)
    setPublishMessage(null)
    setPublisherLoading(true)
    try {
      const result = await window.launcher.news.connect(token.trim())
      if (!result.ok) {
        setPublisherError(result.error)
        return
      }
      setPublisherLogin(result.login)
      setToken('')
    } catch (error) {
      setPublisherError(error instanceof Error ? error.message : 'Could not connect the GitHub account.')
    } finally {
      setPublisherLoading(false)
    }
  }

  async function disconnectPublisher() {
    setPublisherError(null)
    try {
      const result = await window.launcher.news.disconnect()
      if (!result.ok) {
        setPublisherError(result.error)
        return
      }
      setPublisherLogin(null)
      setToken('')
    } catch (error) {
      setPublisherError(error instanceof Error ? error.message : 'Could not disconnect the GitHub account.')
    }
  }

  async function publishPost(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setPublisherError(null)
    setPublishMessage(null)
    setPublishing(true)
    try {
      const result = await window.launcher.news.publish(draft)
      if (!result.ok) {
        setPublisherError(result.error)
        return
      }
      setFeed((current) =>
        current
          ? {
              ...current,
              lastUpdated: new Date().toISOString(),
              posts: [result.post, ...current.posts]
            }
          : current
      )
      setDraft(EMPTY_DRAFT)
      setPublishMessage('Published. It may take a short time for the post to appear for everyone.')
    } catch (error) {
      setPublisherError(error instanceof Error ? error.message : 'Could not publish the news post.')
    } finally {
      setPublishing(false)
    }
  }

  function updateDraft<K extends keyof NewsPostDraft>(key: K, value: NewsPostDraft[K]) {
    setDraft((current) => ({ ...current, [key]: value }))
  }

  return (
    <div className="h-full overflow-y-auto px-8 py-7">
      <div className="mx-auto max-w-4xl">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl font-semibold">News</h1>
            <p className="mt-1 text-sm text-mute">Updates, notices, and messages from the Bolt team.</p>
          </div>
          <button
            onClick={refreshNews}
            disabled={loading}
            className="rounded-lg border border-line px-3 py-2 text-sm text-mute transition-colors hover:border-mute hover:text-snow disabled:opacity-60"
          >
            {loading ? 'Refreshing…' : 'Refresh'}
          </button>
        </div>

        {canPublish && (
          <section className="mt-7 rounded-2xl border border-line bg-panel p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="font-display text-lg font-semibold">Developer publishing</h2>
                <p className="mt-1 max-w-2xl text-sm text-mute">
                  Posts are committed to the public news repository. Connect a fine-grained GitHub token restricted to{' '}
                  <code>coocoo-ai/coocoo-ai.github.co</code> with Contents read/write permission. The token is stored
                  encrypted on this computer.
                </p>
              </div>
              <a
                href="https://github.com/settings/personal-access-tokens/new"
                target="_blank"
                rel="noreferrer"
                className="text-sm text-accent underline underline-offset-2"
              >
                Create a fine-grained token
              </a>
            </div>

            {publisherLoading ? (
              <p className="mt-4 text-sm text-mute">Checking GitHub connection…</p>
            ) : publisherLogin ? (
              <>
                <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-raised px-4 py-3">
                  <p className="text-sm text-snow">
                    Connected as <span className="font-semibold">@{publisherLogin}</span>
                  </p>
                  <button
                    onClick={disconnectPublisher}
                    className="text-sm text-mute transition-colors hover:text-snow"
                  >
                    Disconnect
                  </button>
                </div>
                <form onSubmit={publishPost} className="mt-5 grid gap-3">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="grid gap-1.5 text-sm text-mute">
                      Title
                      <input
                        required
                        maxLength={160}
                        value={draft.title}
                        onChange={(event) => updateDraft('title', event.target.value)}
                        className="rounded-lg border border-line bg-ink px-3 py-2 text-snow"
                      />
                    </label>
                    <label className="grid gap-1.5 text-sm text-mute">
                      Category
                      <select
                        value={draft.tag}
                        onChange={(event) => updateDraft('tag', event.target.value as NewsPostDraft['tag'])}
                        className="rounded-lg border border-line bg-ink px-3 py-2 text-snow"
                      >
                        <option>Update</option>
                        <option>Notice</option>
                        <option>Message</option>
                      </select>
                    </label>
                  </div>
                  <label className="grid gap-1.5 text-sm text-mute">
                    Summary
                    <input
                      required
                      maxLength={400}
                      value={draft.summary}
                      onChange={(event) => updateDraft('summary', event.target.value)}
                      className="rounded-lg border border-line bg-ink px-3 py-2 text-snow"
                    />
                  </label>
                  <label className="grid gap-1.5 text-sm text-mute">
                    Message
                    <textarea
                      required
                      rows={4}
                      maxLength={8000}
                      value={draft.body}
                      onChange={(event) => updateDraft('body', event.target.value)}
                      className="resize-y rounded-lg border border-line bg-ink px-3 py-2 text-snow"
                    />
                  </label>
                  <label className="grid gap-1.5 text-sm text-mute">
                    Link (optional, HTTPS only)
                    <input
                      type="url"
                      value={draft.link}
                      onChange={(event) => updateDraft('link', event.target.value)}
                      className="rounded-lg border border-line bg-ink px-3 py-2 text-snow"
                    />
                  </label>
                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="submit"
                      disabled={publishing}
                      className="rounded-lg bg-accent px-4 py-2 font-medium text-ink transition-[filter] hover:brightness-110 disabled:opacity-60"
                    >
                      {publishing ? 'Publishing…' : 'Publish news'}
                    </button>
                    {publishMessage && <p role="status" className="text-sm text-mute">{publishMessage}</p>}
                  </div>
                </form>
              </>
            ) : (
              <form onSubmit={connectPublisher} className="mt-4 flex flex-wrap items-end gap-3">
                <label className="grid min-w-64 flex-1 gap-1.5 text-sm text-mute">
                  Fine-grained GitHub token
                  <input
                    type="password"
                    autoComplete="off"
                    value={token}
                    onChange={(event) => setToken(event.target.value)}
                    className="rounded-lg border border-line bg-ink px-3 py-2 text-snow"
                  />
                </label>
                <button
                  type="submit"
                  disabled={publisherLoading || !token.trim()}
                  className="rounded-lg bg-accent px-4 py-2 font-medium text-ink transition-[filter] hover:brightness-110 disabled:opacity-60"
                >
                  {publisherLoading ? 'Connecting…' : 'Connect GitHub'}
                </button>
              </form>
            )}
            {publisherError && (
              <p role="alert" className="mt-3 text-sm text-accent">
                {publisherError}
              </p>
            )}
          </section>
        )}

        <section className="mt-7">
          <h2 className="font-display text-lg font-semibold">Latest posts</h2>
          {feedError && (
            <div role="alert" className="mt-4 rounded-xl border border-accent/40 bg-panel p-4 text-sm text-accent">
              {feedError}
            </div>
          )}
          {loading && !feed ? (
            <p aria-live="polite" className="mt-4 text-sm text-mute">Loading news…</p>
          ) : !feedError && feed?.posts.length === 0 ? (
            <p className="mt-4 rounded-xl border border-line bg-panel p-4 text-sm text-mute">There are no news posts yet.</p>
          ) : (
            <div className="mt-4 grid gap-4">
              {feed?.posts.map((post) => (
                <article key={post.id} className="rounded-2xl border border-line bg-panel p-5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-full bg-raised px-2.5 py-1 text-xs font-medium text-accent">{post.tag}</span>
                    <time dateTime={post.date} className="text-xs text-mute">{formatDate(post.date)}</time>
                    <span className="text-xs text-mute">by {post.author}</span>
                  </div>
                  <h3 className="mt-3 font-display text-xl font-semibold">{post.title}</h3>
                  <p className="mt-1 text-sm font-medium text-snow">{post.summary}</p>
                  <p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-mute">{post.body}</p>
                  {post.link && (
                    <a
                      href={post.link}
                      target="_blank"
                      rel="noreferrer"
                      className="mt-3 inline-block text-sm text-accent underline underline-offset-2"
                    >
                      Read more
                    </a>
                  )}
                </article>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  )
}
