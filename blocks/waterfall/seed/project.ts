// Sample data: a fictional coffee roastery fitting out its shop. Dates come from the same engine
// the blocks use, so the seed is consistent by construction. `notBefore` adds a deliberate gap
// (slack) before a task. Every name here is invented.
import { addWorkdays, onOrAfter, toDay, toIso, today, weekday } from "../blocks/waterfall/src/calendar.ts"
import type { Status, Task } from "../blocks/waterfall/src/schedule.ts"

export const PROJECT_START = "2026-11-02"
/**
 * The plan is written for the week of this Monday: design done, build-out under way, opening
 * day about three months out. Seeding moves every date by whole weeks so that week is this week.
 */
export const PLAN_WEEK = "2026-11-30"

type Seed = { ref: string; title: string; owner: string; days: number; after: string[]; milestone?: true; status?: Status; notBefore?: string; notes?: string }

const PHASES: Record<string, Seed[]> = {
  "1 Site and permits": [
    { ref: "1.1", title: "Lease signed", owner: "Ines Falk", days: 1, after: [], milestone: true, status: "Done" },
    { ref: "1.2", title: "Measured survey", owner: "Jonas Reker", days: 3, after: ["1.1"], status: "Done" },
    { ref: "1.3", title: "Change-of-use application", owner: "Ines Falk", days: 8, after: ["1.2"], status: "Done" },
    { ref: "1.4", title: "Building permit granted", owner: "Ines Falk", days: 1, after: ["1.3"], milestone: true, status: "Done" },
  ],
  "2 Design": [
    { ref: "2.1", title: "Floor plan and bar layout", owner: "Mara Lind", days: 6, after: ["1.2"], status: "Done" },
    { ref: "2.2", title: "Extraction and gas design", owner: "Jonas Reker", days: 7, after: ["1.4", "2.1"], status: "Done" },
    { ref: "2.3", title: "Electrical load plan", owner: "Jonas Reker", days: 5, after: ["2.1"], status: "Done" },
    { ref: "2.4", title: "Interior and signage", owner: "Mara Lind", days: 9, after: ["2.1"], status: "Done" },
    { ref: "2.5", title: "Design signed off", owner: "Ines Falk", days: 1, after: ["2.2", "2.3", "2.4"], milestone: true, status: "Done" },
  ],
  "3 Build-out": [
    { ref: "3.1", title: "Strip-out and disposal", owner: "Jonas Reker", days: 5, after: ["2.5"], status: "In progress", notes: "Two skips booked. Old bar goes to the salvage yard." },
    { ref: "3.2", title: "First-fix electrics", owner: "Tomas Brandt", days: 6, after: ["3.1"], notes: "Three-phase supply for the roaster, separate circuit for the grinders." },
    { ref: "3.3", title: "First-fix plumbing", owner: "Tomas Brandt", days: 4, after: ["3.1"] },
    { ref: "3.4", title: "Gas line and exhaust duct", owner: "Jonas Reker", days: 7, after: ["3.1"], notes: "The duct runs through the rear wall. Walls can't be closed until it is pressure-tested." },
    { ref: "3.5", title: "Walls and ceiling closed", owner: "Jonas Reker", days: 6, after: ["3.2", "3.3", "3.4"] },
    { ref: "3.6", title: "Floor and tiling", owner: "Jonas Reker", days: 7, after: ["3.5"], notes: "The floor needs to cure before anything heavy stands on it. Included in the duration." },
    { ref: "3.7", title: "Build-out handover", owner: "Ines Falk", days: 1, after: ["3.6"], milestone: true },
  ],
  "4 Roaster and bar": [
    { ref: "4.1", title: "Roaster built and shipped", owner: "Selma Voss", days: 22, after: ["2.5"], status: "In progress", notes: "15 kg drum roaster. The maker confirms the shipping date two weeks ahead." },
    { ref: "4.2", title: "Bar counter joinery", owner: "Mara Lind", days: 16, after: ["2.5"], status: "In progress" },
    { ref: "4.3", title: "Roaster installed", owner: "Selma Voss", days: 3, after: ["3.7", "4.1"] },
    { ref: "4.4", title: "Espresso bar fitted", owner: "Mara Lind", days: 4, after: ["3.7", "4.2"] },
    { ref: "4.5", title: "Gas and fire inspection", owner: "Ines Falk", days: 2, after: ["4.3"], notes: "The inspector needs the roaster connected and the exhaust running." },
    { ref: "4.6", title: "Cleared to roast", owner: "Ines Falk", days: 1, after: ["4.4", "4.5"], milestone: true },
  ],
  "5 Coffee and team": [
    { ref: "5.1", title: "Hire head roaster", owner: "Selma Voss", days: 14, after: ["2.5"], status: "In progress" },
    { ref: "5.2", title: "Green coffee contracts", owner: "Selma Voss", days: 8, after: ["5.1"] },
    { ref: "5.3", title: "Hire the bar team", owner: "Noor Ebers", days: 14, after: ["5.1"], notBefore: "2027-01-04" },
    { ref: "5.4", title: "Test roasts, house blend", owner: "Selma Voss", days: 8, after: ["4.6", "5.2"] },
    { ref: "5.5", title: "Bar training", owner: "Noor Ebers", days: 5, after: ["4.6", "5.3"], notBefore: "2027-02-01", notes: "Planned late on purpose so the team trains on the final machines." },
    { ref: "5.6", title: "Menu and prices locked", owner: "Ines Falk", days: 1, after: ["5.4"], milestone: true },
  ],
  "6 Opening": [
    { ref: "6.1", title: "Website and photos", owner: "Mara Lind", days: 5, after: ["3.7"], notBefore: "2027-02-03" },
    { ref: "6.2", title: "Bags and labels printed", owner: "Mara Lind", days: 9, after: ["5.6"] },
    { ref: "6.3", title: "Friends-and-family days", owner: "Noor Ebers", days: 3, after: ["5.5", "6.2"] },
    { ref: "6.4", title: "Snag list fixed", owner: "Jonas Reker", days: 3, after: ["6.3"] },
    { ref: "6.5", title: "Opening day", owner: "Ines Falk", days: 1, after: ["6.1", "6.4"], milestone: true, notes: "Doors open at 8:00." },
  ],
}

/** Every task with computed dates. `id` is the ref; the setup script swaps in page IDs. `weeks` moves the plan. */
export function buildProject(weeks = 0): Task[] {
  const done = new Map<string, Task>()
  for (const [phase, seeds] of Object.entries(PHASES))
    for (const s of seeds) {
      const ends = s.after.map((r) => {
        const p = done.get(r)
        if (!p) throw new Error(`${s.ref} depends on ${r}, which comes later`)
        return p.end + 1
      })
      const start = onOrAfter(Math.max(toDay(s.notBefore ?? PROJECT_START) + 7 * weeks, ...ends))
      done.set(s.ref, {
        id: s.ref, ref: s.ref, title: s.title, phase, owner: s.owner, status: s.status ?? "Not started",
        milestone: !!s.milestone, dependsOn: s.after, notes: s.notes ?? "", start, end: addWorkdays(start, s.days - 1),
      })
    }
  return [...done.values()]
}

/** Whole weeks from the plan's week to the week of `day`. */
export function weeksUntil(day: number): number {
  const monday = day - ((weekday(day) + 6) % 7)
  return Math.round((monday - toDay(PLAN_WEEK)) / 7)
}

/** The seed as plain values by manifest property key, moved to the current week. Used by `npm run seed`. */
export function seedRows(day = today()) {
  return buildProject(weeksUntil(day)).map((t) => ({
    ref: t.ref, title: t.title, phase: t.phase, owner: t.owner, status: t.status, milestone: t.milestone,
    notes: t.notes, dependsOn: t.dependsOn, start: toIso(t.start), end: t.end === t.start ? null : toIso(t.end),
  }))
}
