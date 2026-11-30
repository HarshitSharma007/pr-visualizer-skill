import type { Narrative } from "../core/types";

/**
 * Narrative for gitdiagram#205, taken from the PR Visualizer skill's sample deck
 * (examples/gitdiagram-pr-205). Explanations are model-written ("ai"); measurements are the
 * author's ("author"); anything read straight off the diff is "verified".
 */
const M = "src/components/main-card.tsx";
const E = "src/components/export-dropdown.tsx";
const C = "src/components/copy-button.tsx";

export const narrative205: Narrative = {
  generator: "PR Visualizer skill (sample deck)",
  intent: {
    text: "On a phone, the repo card's buttons stacked up tall and uneven. This PR packs them into one neat row — same card, same buttons, about 98px shorter.",
    source: "ai",
  },
  groups: {
    g1: {
      name: "Tighten the mobile repo card",
      reason: { text: "Three components that make up the repo card and its export panel. One owns the action row; the other two apply the same 44px mobile sizing rule.", source: "ai" },
    },
  },
  facts: [
    { text: "Closed card at 390px wide: 376px → 278px tall.", source: "author", evidence: ["PR description · Impact"] },
    { text: "Expanded export card at 390px: 516px → 416px tall.", source: "author", evidence: ["PR description · Impact"] },
    { text: "Controls fit at 320px with no overflow.", source: "author", evidence: ["PR description · Impact"] },
    { text: "282 tests passing — reported by the author, not re-run here.", source: "author", evidence: ["PR description · Validation"] },
  ],
  story: [
    {
      title: "The problem",
      text: { text: "On mobile the card stacked each action on its own row at its own width, and split the zoom label from its switch. The closed card grew to 376px tall and was hard to scan.", source: "ai", evidence: ["PR description · Why"] },
      files: [],
    },
    {
      title: "The core change: rebuild the action row",
      text: { text: "MainCard turns its mobile action row into an equal two-column grid. Regenerate and Export become full-width 44px buttons with short labels, and the zoom label and switch share one row. Every value steps back up at the sm: breakpoint.", source: "ai", evidence: [`${M}:107-110`, `${M}:120`] },
      files: [M],
    },
    {
      title: "Supporting: tighten the export panel",
      text: { text: "When Export opens, the panel uses tighter mobile gaps and smaller notes, and Download PNG gets the same full-width 44px treatment.", source: "ai", evidence: [`${E}:24-25`, `${E}:33`] },
      files: [E],
    },
    {
      title: "Supporting: match the copy button",
      text: { text: "One class swap gives Copy the same 44px full-width size as Download PNG beside it, so the panel reads as one tidy tool stack.", source: "ai", evidence: [`${C}:42`] },
      files: [C],
    },
    {
      title: "Tests & evidence",
      text: { text: "No test files change in this PR. An existing MainCard test imports the changed component; the author reports 282 passing tests, which this walkthrough did not re-run.", source: "ai" },
      files: ["src/components/main-card.test.tsx"],
    },
    {
      title: "The result",
      text: { text: "A shorter, even card on phones — 376px → 278px closed, 516px → 416px expanded (author's measurements). Desktop is unchanged and no button changes what it does.", source: "author", evidence: ["PR description · Impact"] },
      files: [M, E, C],
    },
  ],
  files: {
    [M]: {
      why: { text: "On mobile the actions stacked one under another at uneven widths, and the zoom label and switch sat on separate rows. The fix has to live here, because this file owns the action row.", source: "ai" },
      input: { text: "A user opens a repo page on a phone; the diagram is generated and MainCard renders the repo card with Regenerate, Export and the zoom control.", source: "ai" },
      thisFile: { text: "Lays out the action row (changed lines 104–179): Regenerate + Export become an equal two-column grid on mobile, each a full-width 44px button with a short label (“Regenerate” / “Export”); the zoom label + switch become one aligned row. +32 −30.", source: "ai", evidence: [`${M}:104-179`] },
      result: { text: "At 390px the closed card is 278px tall (was 376px); expanded export card 416px (was 516px). Controls still fit at 320px. ExportDropdown and CopyButton render inside this card.", source: "author", evidence: ["PR description · Impact", `${M}:9`] },
      distinction: { text: "This only rearranges the mobile layout. Regenerate, Export and zoom call the same handlers as before, and desktop keeps “Regenerate Diagram” / “Export Diagram”.", source: "ai" },
    },
    [E]: {
      why: { text: "When the panel opens on a phone it added a lot of height — loose spacing, a roomy button and full-size notes made the expanded card the tallest state, 516px.", source: "ai" },
      input: { text: "space-y-4 gaps, a gap-3 button row with desktop padding, and text-sm notes — comfortable on desktop, wasteful on a 390px screen.", source: "verified", evidence: [`${E}:24-25`, `${E}:33`, `${E}:48`, `${E}:55`] },
      thisFile: { text: "Mobile spacing drops to space-y-3 and gap-2.5; Download PNG gets h-11 w-full; both notes shrink to text-xs on mobile. Every value steps back up at sm:.", source: "verified", evidence: [`${E}:24-25`, `${E}:33`, `${E}:48`, `${E}:55`] },
      result: { text: "Same panel, about 100px shorter when expanded (516px → 416px at 390px). Every control and both notes still render.", source: "author", evidence: ["PR description · Impact"] },
      distinction: { text: "Nothing is hidden on mobile. Download PNG, “Last generated” and “Actual cost” all still render — smaller and tighter, not removed.", source: "ai" },
    },
    [C]: {
      why: { text: "Inside the export panel this button kept its big desktop padding on phones, so it didn't match Download PNG beside it.", source: "ai" },
      input: { text: "The button used p-4 padding with text-base at every screen size.", source: "verified", evidence: [`${C}:42`] },
      thisFile: { text: "One class swap: h-11 w-full px-3 text-sm on mobile; from sm: up it returns to the previous padding and size.", source: "verified", evidence: [`${C}:42`] },
      result: { text: "Copy and Download PNG line up at the same height and full width on mobile.", source: "ai" },
      distinction: { text: "One line of styling — it does not change what gets copied, the click handler, or the “copied” state.", source: "ai" },
    },
  },
  appDemo: {
    kind: "mock",
    note: "The sample deck includes a labelled HTML mock rebuilt from the diff — not a screenshot of the live app.",
  },
};
