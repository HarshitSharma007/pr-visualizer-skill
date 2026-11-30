import { memo, useMemo } from "react";
import rough from "roughjs";

/** Hand-drawn SVG primitives. Fixed seeds keep the wobble stable across renders (SKILL.md: reproducible). */
const gen = rough.generator();

type Paths = { d: string; stroke: string; strokeWidth: number; fill?: string }[];

function Draw({ paths, dashed }: { paths: Paths; dashed?: boolean }) {
  return (
    <>
      {paths.map((p, i) => (
        <path
          key={i}
          d={p.d}
          stroke={p.stroke}
          strokeWidth={p.strokeWidth}
          fill={p.fill ?? "none"}
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeDasharray={dashed && p.stroke !== "none" ? "6 5" : undefined}
        />
      ))}
    </>
  );
}

export const RoughBox = memo(function RoughBox({ x, y, w, h, fill = "#fff", seed = 1, dashed, stroke = "#161616", strokeWidth = 1.5, r = 12 }: { x: number; y: number; w: number; h: number; fill?: string; seed?: number; dashed?: boolean; stroke?: string; strokeWidth?: number; r?: number }) {
  const paths = useMemo(() => {
    // rounded rect as a path so rough keeps the soft corners of the card style
    const d = `M${x + r},${y} L${x + w - r},${y} Q${x + w},${y} ${x + w},${y + r} L${x + w},${y + h - r} Q${x + w},${y + h} ${x + w - r},${y + h} L${x + r},${y + h} Q${x},${y + h} ${x},${y + h - r} L${x},${y + r} Q${x},${y} ${x + r},${y} Z`;
    const shape = gen.path(d, { seed, roughness: 0.9, bowing: 0.6, stroke, strokeWidth, fill, fillStyle: "solid", disableMultiStroke: !!dashed });
    return gen.toPaths(shape) as Paths;
  }, [x, y, w, h, fill, seed, dashed, stroke, strokeWidth, r]);
  return <Draw paths={paths} dashed={dashed} />;
});

export const RoughPath = memo(function RoughPath({ d, seed = 1, stroke = "#161616", strokeWidth = 1.5, dashed }: { d: string; seed?: number; stroke?: string; strokeWidth?: number; dashed?: boolean }) {
  const paths = useMemo(() => gen.toPaths(gen.path(d, { seed, roughness: 0.7, bowing: 0.8, stroke, strokeWidth, disableMultiStroke: true })) as Paths, [d, seed, stroke, strokeWidth]);
  return <Draw paths={paths} dashed={dashed} />;
});

export function hashSeed(s: string) {
  let h = 7;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 100000;
  return h + 1;
}
