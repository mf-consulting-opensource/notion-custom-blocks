import react from "@vitejs/plugin-react"
import { fileURLToPath } from "node:url"
import { defineConfig, type Plugin } from "vite"

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url))

/** `--mode preview`: the custom blocks SDK becomes an in-memory stand-in with sample rows. */
const previewSdk: Plugin = {
  name: "preview-sdk",
  enforce: "pre",
  resolveId(source) {
    if (/^@notionhq\/custom-blocks\/(react|pages|data-sources|navigation)$/.test(source)) return here("./preview/sdk.tsx")
    return null
  },
}

// `vite build` makes the bundle the Worker deploys. `vite --mode preview` runs the same app
// in a browser on sample rows, for trying it out without Notion; it is never deployed.
export default defineConfig(({ mode }) => ({
  root: here("."),
  base: "./",
  plugins: [...(mode === "preview" ? [previewSdk] : []), react()],
  // Sample post images for the preview (in Notion they are uploaded files).
  publicDir: mode === "preview" ? here("../../seed/images") : false,
  build: { outDir: here("./dist"), emptyOutDir: true },
}))
