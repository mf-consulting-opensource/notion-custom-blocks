import { useEffect, useRef, useState } from "react"
import { layout, PAGE, textWidth } from "../../../src/shared/layout.ts"
import type { DocumentModel } from "../../../src/shared/model.ts"

/** The shared layout painted as SVG: same positions, sizes and font files as the PDF. */
export function Paper({ model }: { model: DocumentModel }) {
  const pages = layout(model)
  const [wanted, setPage] = useState(0)
  const index = Math.min(wanted, pages.length - 1)
  const ops = pages[index]!.ops

  // Remember the last value of each figure, so a changed one gets a marker stroke.
  const seen = useRef(new Map<string, string>())
  const strokes = useRef(new Map<string, number>())
  for (const op of ops) {
    if (op.t !== "text" || !op.id) continue
    const before = seen.current.get(op.id)
    if (before !== undefined && before !== op.text) strokes.current.set(op.id, (strokes.current.get(op.id) ?? 0) + 1)
  }
  useEffect(() => {
    for (const op of ops) if (op.t === "text" && op.id) seen.current.set(op.id, op.text)
  })

  return (
    <div className="paper-wrap">
      <svg className="paper" viewBox={`0 0 ${PAGE.width} ${PAGE.height}`} role="img" aria-label={`Preview of ${model.number || "the document"}, page ${index + 1} of ${pages.length}`}>
        {ops.map((op, i) => op.t === "rect"
          ? <rect key={i} x={op.x} y={op.y} width={op.w} height={op.h} fill={op.color} />
          : (
            <g key={i}>
              {op.id && strokes.current.has(op.id) && (
                <rect key={strokes.current.get(op.id)} className="marker" x={op.x - 4} y={op.y - op.size * 0.92} width={textWidth(op.text, op.font, op.size) + 8} height={op.size * 1.22} />
              )}
              <text x={op.x} y={op.y} fontSize={op.size} fill={op.color} className={`f-${op.font}`}>{op.text}</text>
            </g>
          ))}
      </svg>
      {pages.length > 1 && (
        <nav className="pager" aria-label="Pages">
          {pages.map((_, i) => (
            <button key={i} type="button" aria-current={i === index ? "page" : undefined} onClick={() => setPage(i)}>Page {i + 1}</button>
          ))}
        </nav>
      )}
    </div>
  )
}

/** Same height as a page, so the block doesn't shrink while rows load and the Notion page doesn't jump. */
export const BlankPaper = () => <div className="paper-wrap"><svg className="paper" viewBox={`0 0 ${PAGE.width} ${PAGE.height}`} aria-hidden /></div>
