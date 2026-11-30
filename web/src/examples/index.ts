import type { Narrative, RawBundle } from "../core/types";

export interface Example {
  id: string;
  ref: string; // owner/repo#n
  title: string;
  blurb: string;
  tags: string[];
  /** offline examples ship a bundle; live ones are fetched from GitHub on click */
  load?: () => Promise<{ bundle: RawBundle; narrative?: Narrative }>;
  url?: string;
}

export const EXAMPLES: Example[] = [
  {
    id: "gitdiagram-205",
    ref: "ahmedkhaleel2004/gitdiagram#205",
    title: "Tighten the mobile repo card layout",
    blurb: "A small UI PR with the full treatment: story, phone mock before/after, file cards from the skill's sample deck.",
    tags: ["UI", "3 files", "with narrative"],
    load: async () => ({
      bundle: (await import("./gitdiagram-205.bundle.json")).default as unknown as RawBundle,
      narrative: (await import("./gitdiagram-205.narrative")).narrative205,
    }),
  },
  {
    id: "flask-5812",
    ref: "pallets/flask#5812",
    title: "Merge app and request context",
    blurb: "A 36-file core refactor over the 400-line threshold — see how triage, groups and the map tame it. Engine only, no AI.",
    tags: ["Python", "36 files", "large PR"],
    load: async () => ({ bundle: (await import("./flask-5812.bundle.json")).default as unknown as RawBundle }),
  },
  {
    id: "flask-6133",
    ref: "pallets/flask#6133",
    title: "Add app.query route decorator",
    blurb: "Three files, one new HTTP method. A tiny PR — see what the engine reads straight off the diff, and what it honestly can't.",
    tags: ["Python", "3 files", "gates"],
    load: async () => ({ bundle: (await import("./flask-6133.bundle.json")).default as unknown as RawBundle }),
  },
];

/** Live PRs — fetched from GitHub in your browser when clicked. */
export const LIVE_EXAMPLES = [
  { url: "https://github.com/t3-oss/create-t3-app/pull/2142", ref: "t3-oss/create-t3-app#2142", title: "Add better-auth support" },
  { url: "https://github.com/pallets/flask/pull/6096", ref: "pallets/flask#6096", title: "Fix partition on IPv6 addresses" },
];
