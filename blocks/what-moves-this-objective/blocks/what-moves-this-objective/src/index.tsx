import "@fontsource/barlow/latin-400.css"
import "@fontsource/barlow/latin-500.css"
import "@fontsource/barlow/latin-600.css"
import "@fontsource/barlow-condensed/latin-600.css"
import { NotionCustomBlock } from "@notionhq/custom-blocks/react"
import { createRoot } from "react-dom/client"
import { App } from "./App"
import "./style.css"

const root = document.getElementById("root")
if (!root) throw new Error("Missing #root element")
// Wait for the bundled fonts so the numbers don't change shape on screen, but never for long.
const fonts = ["400 17px Barlow", "500 17px Barlow", "600 17px Barlow", '600 36px "Barlow Condensed"'].map(f => document.fonts.load(f))
await Promise.race([Promise.allSettled(fonts), new Promise(done => setTimeout(done, 1500))])

createRoot(root).render(
  <NotionCustomBlock>
    <App />
  </NotionCustomBlock>,
)
