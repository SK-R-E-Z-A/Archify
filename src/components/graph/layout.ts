// Tidy tree layout: leaves get consecutive slots, each parent is centred over its children.
// Pure and deterministic, so the same task always draws the same tree.
export type Orientation = "down" | "right";
export type LayoutNode = { id: string; parent: string | null };
export type Placed = { x: number; y: number };

export const NODE_W = 220;
export const NODE_H = 60;
const SLOT = { down: NODE_W + 28, right: NODE_H + 22 };
const LEVEL = { down: NODE_H + 56, right: NODE_W + 64 };

export function layoutTree(
  nodes: LayoutNode[],
  orientation: Orientation,
  collapsed: ReadonlySet<string> = new Set(),
): { positions: Map<string, Placed>; width: number; height: number } {
  const children = new Map<string, string[]>();
  const roots: string[] = [];
  const known = new Set(nodes.map((n) => n.id));
  for (const node of nodes) {
    if (node.parent && known.has(node.parent)) {
      const list = children.get(node.parent) ?? [];
      list.push(node.id);
      children.set(node.parent, list);
    } else roots.push(node.id);
  }

  const positions = new Map<string, Placed>();
  let slot = 0;
  let maxDepth = 0;
  const place = (id: string, depth: number): number => {
    maxDepth = Math.max(maxDepth, depth);
    const kids = collapsed.has(id) ? [] : children.get(id) ?? [];
    let centre: number;
    if (kids.length === 0) centre = slot++;
    else {
      const centres = kids.map((kid) => place(kid, depth + 1));
      centre = (centres[0] + centres[centres.length - 1]) / 2;
    }
    const along = centre * SLOT[orientation];
    const across = depth * LEVEL[orientation];
    positions.set(id, orientation === "down" ? { x: along, y: across } : { x: across, y: along });
    return centre;
  };
  roots.forEach((root) => place(root, 0));

  const alongSize = Math.max(slot - 1, 0) * SLOT[orientation];
  const acrossSize = maxDepth * LEVEL[orientation];
  return orientation === "down"
    ? { positions, width: alongSize + NODE_W, height: acrossSize + NODE_H }
    : { positions, width: acrossSize + NODE_W, height: alongSize + NODE_H };
}

/** Every descendant of id (used to hide collapsed subtrees). */
export function descendants(nodes: LayoutNode[], id: string): Set<string> {
  const out = new Set<string>();
  const walk = (parent: string) => {
    for (const node of nodes) if (node.parent === parent && !out.has(node.id)) {
      out.add(node.id);
      walk(node.id);
    }
  };
  walk(id);
  return out;
}

/**
 * A wheel event from a touchpad scroll pans; a pinch (ctrlKey) or a notched mouse wheel zooms.
 * ponytail: mouse vs touchpad is guessed from the delta shape (whole 50+ steps, no sideways part);
 * add a setting if a device guesses wrong.
 */
export function wheelIntent(e: { deltaX: number; deltaY: number; deltaMode: number; ctrlKey: boolean }): "pan" | "zoom" {
  if (e.ctrlKey || e.deltaMode !== 0) return "zoom";
  return e.deltaX === 0 && Number.isInteger(e.deltaY) && Math.abs(e.deltaY) >= 50 ? "zoom" : "pan";
}

/** Clamp one pan axis so the tree (size px at current scale) can never leave the viewport (view px). */
export function clampPan(offset: number, size: number, view: number, pad: number): number {
  const a = pad;
  const b = view - pad - size;
  return Math.min(Math.max(offset, Math.min(a, b)), Math.max(a, b));
}
