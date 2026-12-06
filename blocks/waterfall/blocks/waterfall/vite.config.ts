import react from "@vitejs/plugin-react"
import { defineConfig } from "vite"

// Builds index.html (the block) into dist/. preview.html is only served by `npm run preview`.
export default defineConfig({ plugins: [react()], base: "./", build: { outDir: "dist" } })
