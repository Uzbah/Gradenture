// GitHub-style identicon: a 5×5 grid mirrored left to right, its cells and colour taken from a hash
// of `seed`. Pass the user id (stable and unique; a name changes and repeats). Drawn on the fly,
// nothing stored. Never show it on anonymous content: the same picture would link someone's posts.
const COLORS = ["lime", "violet", "teal", "tomato", "amber", "blue", "green"]; // Radix scales imported in main.tsx

export function identiconHash(s: string): number {
  let h = 0x811c9dc5; // FNV-1a
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b); h ^= h >>> 13; // spread near-identical ids apart
  return h >>> 0;
}

export default function Avatar({ seed, size = 32 }: { seed: string; size?: number }) {
  const h = identiconHash(seed);
  const color = COLORS[(h >>> 15) % COLORS.length];
  const bits = h & 0x7fff || 0b001001001001001; // 15 bits = left 3 columns × 5 rows; never blank
  const cells: [number, number][] = [];
  for (let i = 0; i < 15; i++) {
    if (!(bits & (1 << i))) continue;
    const col = i % 3, row = Math.floor(i / 3);
    cells.push([col, row]);
    if (col < 2) cells.push([4 - col, row]); // mirror; the middle column stands alone
  }
  return (
    <svg width={size} height={size} viewBox="-0.75 -0.75 6.5 6.5" aria-hidden="true" className="identicon" data-color={color}
         shapeRendering="crispEdges" style={{ flexShrink: 0, display: "block" }}>
      <rect x="-0.75" y="-0.75" width="6.5" height="6.5" rx="1.1" fill={`var(--${color}-a3)`} />
      {cells.map(([x, y]) => <rect key={`${x}-${y}`} className="cell" x={x} y={y} width="1" height="1" fill={`var(--${color}-9)`} />)}
    </svg>
  );
}
