import { NotionCustomBlock } from "@notionhq/custom-blocks/react"
import { createRoot } from "react-dom/client"
import { App } from "./App.tsx"
import "@fontsource-variable/outfit"
import "./index.css"

// Probe, logged once: may the frame ask for the viewer's location? (Weather uses a fixed place either way.)
const policy = (document as Document & { featurePolicy?: { allowsFeature: (f: string) => boolean } }).featurePolicy
console.info("[daylight] geolocation allowed by frame policy:", policy ? policy.allowsFeature("geolocation") : "unknown (no featurePolicy)")

createRoot(document.getElementById("root")!).render(
  <NotionCustomBlock>
    <App />
  </NotionCustomBlock>,
)
