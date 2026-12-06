// The block's entry: the scheduler app plus the simulated publisher that answers its send
// requests. To publish for real, see AGENTS.md ("Publishing for real").
import { NotionCustomBlock } from "@notionhq/custom-blocks/react"
import { useCallback, useRef } from "react"
import { createRoot } from "react-dom/client"
import { App } from "./App.tsx"
import "./prototype.css"
import "./additions.css"
import { SimulatedPublisher } from "./SimulatedPublisher.tsx"
import { useLanding } from "./landing.ts"

function Block() {
  const fresh = useRef<{ key: string; at: number } | null>(null)
  const onReceipt = useCallback((key: string) => {
    fresh.current = { key, at: Date.now() }
  }, [])
  useLanding(fresh)
  return (
    <>
      <App />
      <SimulatedPublisher onReceipt={onReceipt} />
    </>
  )
}

const root = document.getElementById("root")
if (!root) throw new Error("The root element is missing.")
createRoot(root).render(
  <NotionCustomBlock>
    <Block />
  </NotionCustomBlock>,
)
