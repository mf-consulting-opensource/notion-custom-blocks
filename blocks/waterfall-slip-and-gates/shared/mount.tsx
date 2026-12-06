import { NotionCustomBlock, useTheme } from "@notionhq/custom-blocks/react"
import { type ReactNode, useLayoutEffect } from "react"
import { createRoot } from "react-dom/client"

function Look({ children }: { children: ReactNode }) {
  const theme = useTheme()
  useLayoutEffect(() => {
    document.documentElement.dataset.look = theme
  }, [theme])
  return children
}

export const mount = (block: ReactNode) =>
  createRoot(document.getElementById("root")!).render(
    <NotionCustomBlock fallback={<p className="state">Loading the plan…</p>} errorFallback={<p className="state" role="alert">This couldn't start. Reload the page to try again.</p>}>
      <Look>{block}</Look>
    </NotionCustomBlock>,
  )
