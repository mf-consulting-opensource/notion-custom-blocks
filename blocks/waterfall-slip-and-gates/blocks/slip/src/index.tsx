import { useContainingPage } from "@notionhq/custom-blocks/react"
import { mount } from "../../../shared/mount.tsx"
import { notionIO, useBatches, useTasks } from "../../../shared/notion-store.ts"
import { SlipModule } from "./SlipModule.tsx"
import "./style.css"

function Block() {
  const page = useContainingPage()
  const tasks = useTasks()
  const batches = useBatches()
  if (page.status === "loading") return <p className="state" role="status">Loading the plan…</p>
  if (page.status === "error") return <p className="state" role="alert">{page.error.message}</p>
  return <SlipModule pageId={page.value.type === "page" ? page.value.page.getKey() : null} tasks={tasks} log={batches} io={notionIO} />
}

mount(<Block />)
