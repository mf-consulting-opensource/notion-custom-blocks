// Opening Week right after scheduling: bring the new post into view and mark it once.
// Week lists two weeks top to bottom, so the post would often start off screen.
import { useEffect, type RefObject } from "react"

const FRESH_MS = 2 * 60_000

export function useLanding(fresh: RefObject<{ key: string; at: number } | null>) {
  useEffect(() => {
    const look = () => {
      const f = fresh.current
      if (!f) return
      if (Date.now() - f.at > FRESH_MS) return void (fresh.current = null)
      const card = document.querySelector<HTMLElement>(`.week [data-post="${f.key}"]`)
      const main = document.querySelector("main")
      if (!card || !main) return
      fresh.current = null
      // Scrolls the block's own list only; scrollIntoView would also move the Notion page.
      const day = card.closest<HTMLElement>(".wk-day") ?? card
      main.scrollTop += (day.getBoundingClientRect().top - main.getBoundingClientRect().top) / zoomOf(main) - 24
      card.classList.add("landed")
    }
    const seen = new MutationObserver(look)
    seen.observe(document.body, { childList: true, subtree: true })
    return () => seen.disconnect()
  }, [fresh])
}

/** Screen pixels per CSS pixel, in case the page is zoomed. */
const zoomOf = (el: HTMLElement) => el.getBoundingClientRect().width / el.offsetWidth || 1
