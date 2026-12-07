import { useEffect, useState } from "react"
import type { NotionPage } from "@notionhq/custom-blocks/pages"
import { useContainingPage, usePage } from "@notionhq/custom-blocks/react"
import { mount } from "../../../shared/mount.tsx"
import { notionIO, useBatches, useTasks } from "../../../shared/notion-store.ts"
import { SlipModule } from "./SlipModule.tsx"
import "./style.css"

function Block() {
  const page = useContainingPage()
  if (page.status === "loading") return <p className="state" role="status">Loading the plan…</p>
  if (page.status === "error") return <p className="state" role="alert">{page.error.message}</p>
  if (page.type === "unavailable") return <p className="state">Open a task from the plan to see what depends on it.</p>
  return <ContainingTask page={page.page} />
}

// In a database page layout Notion does not yet ask the viewer to approve reading the containing page (custom blocks
// beta, December 2026), so the read fails with grant_required. On the task's own page Notion asks once and it works.
function NotApproved() {
  return (
    <p className="state" role="alert">
      Notion has not approved reading this page. Approve the block's "Access all pages" request (once per person), or
      add the block to the task page itself: type /waterfall-slip in the page and approve it there.
    </p>
  )
}

function ContainingTask({ page }: { page: NotionPage }) {
  const snapshot = usePage(page)
  const tasks = useTasks()
  const batches = useBatches()
  // The containing-page reference is contextual. Its URL identifies the row in the Tasks query.
  const path = snapshot.status === "success" && snapshot.url ? URL.parse(snapshot.url)?.pathname : null
  const pageId = path?.match(/([0-9a-f]{8}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{12})\/?$/i)?.[1] ?? null
  const [lastPageId, setLastPageId] = useState<string | null>(null)
  useEffect(() => {
    if (snapshot.status === "success") setLastPageId(pageId)
  }, [snapshot.status, pageId])

  if (snapshot.status === "error" && snapshot.error.code === "grant_required") return <NotApproved />
  if (snapshot.status === "error") return <p className="state" role="alert">{snapshot.error.message}</p>
  const loading = snapshot.status === "loading"
  if (loading && !lastPageId) return <p className="state" role="status">Loading the plan…</p>
  return (
    <div inert={loading} aria-busy={loading}>
      <SlipModule pageId={loading ? lastPageId : pageId} tasks={tasks} log={batches} io={notionIO} />
    </div>
  )
}

mount(<Block />)
