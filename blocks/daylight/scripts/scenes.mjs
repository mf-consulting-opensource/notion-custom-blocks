#!/usr/bin/env node
// Generates the landscape pictures with Google's Gemini image model, using your own API key, and writes
// them as WebP next to scenes.json: blocks/daylight/scenes/<scene>-2560.webp and <scene>-1280.webp.
// The pictures are not in this repo. Without them each scene shows its gradient instead.
//
//   GEMINI_API_KEY=<your key> npm run scenes                      all scenes that have no picture yet
//   GEMINI_API_KEY=<your key> npm run scenes -- alpine-lake       only these scenes
//   GEMINI_API_KEY=<your key> npm run scenes -- --force           regenerate even if the pictures exist
//
// Needs `cwebp` on your PATH for the WebP conversion (macOS: brew install webp; Debian/Ubuntu: apt install webp).
// GEMINI_IMAGE_MODEL picks another image model; IMAGE_SIZE (1K, 2K, 4K) the size asked for.
// The key is read from the environment only and never printed or written anywhere.
import { execFileSync } from "node:child_process"
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"

const MODEL = process.env.GEMINI_IMAGE_MODEL || "gemini-nano-banana-3"
const SIZE = process.env.IMAGE_SIZE || "4K"
const WIDTHS = [2560, 1280]
const COMMON = "Photorealistic landscape photograph, full-frame camera, natural light, calm and serene mood, wide uncluttered composition. Compose so the lower-left third of the frame is a calm, slightly darker, low-detail area (soft shadow, water or foreground ground) and the right edge is simple and not busy. Realistic natural colours, gentle contrast, no oversaturation, level horizon. No text, no people, no animals, no buildings, no signage, no logos, no watermark, no frame or border."

const scenesDir = new URL("../blocks/daylight/scenes/", import.meta.url)
const prompts = JSON.parse(readFileSync(new URL("./scene-prompts.json", import.meta.url), "utf8"))
const scenes = JSON.parse(readFileSync(new URL("scenes.json", scenesDir), "utf8")).map((s) => s.key)

const fail = (message) => {
  console.error(message)
  process.exit(2)
}

const args = process.argv.slice(2)
const force = args.includes("--force")
const asked = args.filter((a) => !a.startsWith("--"))
const unknown = asked.filter((k) => !scenes.includes(k) || !prompts[k])
if (unknown.length) fail(`Unknown scene ${unknown.join(", ")}. Scenes: ${scenes.join(", ")}.`)
const missing = scenes.filter((k) => !prompts[k])
if (missing.length) fail(`scripts/scene-prompts.json has no prompt for ${missing.join(", ")}.`)

const file = (key, width) => fileURLToPath(new URL(`${key}-${width}.webp`, scenesDir))
const todo = (asked.length ? asked : scenes).filter((k) => force || asked.length || WIDTHS.some((w) => !existsSync(file(k, w))))
if (!todo.length) {
  console.log("Every scene has its pictures. Pass a scene name or --force to regenerate.")
  process.exit(0)
}

const apiKey = process.env.GEMINI_API_KEY
if (!apiKey) fail("Set GEMINI_API_KEY to your own Google AI Studio key: GEMINI_API_KEY=<your key> npm run scenes")
try {
  execFileSync("cwebp", ["-version"], { stdio: "ignore" })
} catch {
  fail("cwebp is not installed or not on your PATH. Install it (macOS: brew install webp; Debian/Ubuntu: apt install webp) and run again.")
}

const work = mkdtempSync(join(tmpdir(), "daylight-scenes-"))
let failed = 0
try {
  for (const key of todo) {
    process.stdout.write(`${key}: generating… `)
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": apiKey },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: `${prompts[key]} ${COMMON}` }] }],
        generationConfig: { responseModalities: ["IMAGE"], imageConfig: { aspectRatio: "16:9", imageSize: SIZE } },
      }),
    })
    const json = await res.json().catch(() => ({}))
    const image = json.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data)
    if (!res.ok || !image) {
      console.log(`failed (${res.ok ? "no image in the answer" : `HTTP ${res.status}`}): ${JSON.stringify(json.error?.message ?? json.promptFeedback ?? "").slice(0, 300)}`)
      failed++
      continue
    }
    const source = join(work, `${key}.${(image.inlineData.mimeType || "").includes("jpeg") ? "jpg" : "png"}`)
    writeFileSync(source, Buffer.from(image.inlineData.data, "base64"))
    for (const width of WIDTHS) execFileSync("cwebp", ["-quiet", "-q", "80", "-resize", String(width), "0", source, "-o", file(key, width)])
    console.log(`saved ${WIDTHS.map((w) => `${key}-${w}.webp`).join(", ")}`)
  }
} finally {
  rmSync(work, { recursive: true, force: true })
}
if (failed) {
  console.error(`${failed} scene(s) failed; they keep their gradient. Run again to retry.`)
  process.exitCode = 1
} else {
  console.log("Done. Look at each picture, then rebuild and redeploy: ntn workers deploy")
}
