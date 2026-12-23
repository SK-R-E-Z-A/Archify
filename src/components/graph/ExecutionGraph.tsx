import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { createPortal } from "react-dom";
import { Icon } from "../Icon";
import { Segmented } from "../Segmented";
import type { TaskRecord } from "../../types";
import { buildGraph, KIND_INFO, STATE_INFO, type GraphNode, type NodeKind } from "./model";
import { clampPan, descendants, layoutTree, NODE_H, NODE_W, wheelIntent, type Orientation } from "./layout";
import { usePersistentState } from "../../lib/layout";
import "./ExecutionGraph.css";

type View = { x: number; y: number; k: number };
const PAD = 40;
const MIN_READABLE = 0.7;
const clampK = (k: number) => Math.min(2, Math.max(0.25, k));
const short = (text: string, max: number) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);
const MINI_W = 168;
const MINI_H = 104;
const REPLAY_MS = 450;
type Gesture = { px: number; py: number; x: number; y: number; k: number; dist: number; moved: boolean };

/** The Live Work Graph: a hierarchical tree of the task's real plan, steps, attempts, checks and outcome. */
export function ExecutionGraph({ task }: { projectId?: string | null; task: TaskRecord | null }) {
  const [orientation, setOrientation] = usePersistentState<Orientation>("graph-orientation", "down");
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set());
  const [hidden, setHidden] = useState<Set<NodeKind>>(() => new Set());
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const [focus, setFocus] = useState(false);
  const viewportRef = useRef<HTMLDivElement>(null);
  const layerRef = useRef<SVGGElement>(null);
  const view = useRef<View>({ x: 0, y: 0, k: 1 });
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<Gesture | null>(null);
  const miniViewRef = useRef<SVGRectElement>(null);
  const [replay, setReplay] = useState<number | null>(null);

  const graph = useMemo(() => (task ? buildGraph(task) : { nodes: [], edges: [] }), [task]);
  const kinds = useMemo(() => [...new Set(graph.nodes.map((n) => n.kind))].filter((k) => k !== "task"), [graph]);

  // Hide filtered kinds (re-parenting their children would invent structure, so their subtrees hide too)
  // and the subtrees of collapsed nodes.
  const visible = useMemo(() => {
    const drop = new Set<string>();
    // Replay reveals the nodes in the order the task produced them.
    if (replay !== null) graph.nodes.slice(replay).forEach((n) => drop.add(n.id));
    for (const node of graph.nodes) {
      if (hidden.has(node.kind)) {
        drop.add(node.id);
        descendants(graph.nodes, node.id).forEach((id) => drop.add(id));
      }
    }
    for (const id of collapsed) descendants(graph.nodes, id).forEach((d) => drop.add(d));
    return graph.nodes.filter((n) => !drop.has(n.id));
  }, [graph, hidden, collapsed, replay]);

  const layout = useMemo(() => layoutTree(visible, orientation, collapsed), [visible, orientation, collapsed]);
  const byId = useMemo(() => new Map(graph.nodes.map((n) => [n.id, n])), [graph]);
  const childCount = useMemo(() => {
    const counts = new Map<string, number>();
    for (const n of graph.nodes) if (n.parent) counts.set(n.parent, (counts.get(n.parent) ?? 0) + 1);
    return counts;
  }, [graph]);
  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? new Set(visible.filter((n) => n.label.toLowerCase().includes(q)).map((n) => n.id)) : null;
  }, [visible, query]);
  const activeId = useMemo(() => {
    const running = visible.filter((n) => n.state === "running" || n.state === "attention");
    return running.length ? running[running.length - 1].id : null;
  }, [visible]);

  // Pan and zoom write the transform straight to the SVG group: no React render per pointer move.
  // The tree is clamped so it can never be dragged out of sight, and the minimap frame follows the view.
  const apply = useCallback(() => {
    const box = viewportRef.current?.getBoundingClientRect();
    const { k } = view.current;
    if (box?.width) {
      view.current.x = clampPan(view.current.x, layout.width * k, box.width, PAD);
      view.current.y = clampPan(view.current.y, layout.height * k, box.height, PAD);
    }
    const { x, y } = view.current;
    layerRef.current?.setAttribute("transform", `translate(${x} ${y}) scale(${k})`);
    const mini = miniViewRef.current;
    if (mini && box?.width) {
      const s = Math.min(MINI_W / layout.width, MINI_H / layout.height);
      mini.setAttribute("x", String((-x / k) * s));
      mini.setAttribute("y", String((-y / k) * s));
      mini.setAttribute("width", String((box.width / k) * s));
      mini.setAttribute("height", String((box.height / k) * s));
    }
  }, [layout]);

  const centreOn = useCallback((id: string | null) => {
    const pos = id && layout.positions.get(id);
    const box = viewportRef.current?.getBoundingClientRect();
    if (!pos || !box) return;
    const { k } = view.current;
    view.current = { k, x: box.width / 2 - (pos.x + NODE_W / 2) * k, y: box.height / 2 - (pos.y + NODE_H / 2) * k };
    apply();
  }, [layout, apply]);

  // Fit the whole tree, but never below a readable scale: a big tree centres on its live node instead.
  const fit = useCallback(() => {
    const box = viewportRef.current?.getBoundingClientRect();
    if (!box || !box.width) return;
    const k = Math.min((box.width - PAD * 2) / layout.width, (box.height - PAD * 2) / layout.height, 1);
    const floor = focus ? 0.5 : MIN_READABLE;
    if (k < floor) {
      view.current = { ...view.current, k: floor };
      centreOn(activeId ?? "task");
      return;
    }
    view.current = { k, x: (box.width - layout.width * k) / 2, y: Math.max(PAD, (box.height - layout.height * k) / 2) };
    apply();
  }, [layout, apply, centreOn, activeId, focus]);

  const zoom = useCallback((factor: number, cx?: number, cy?: number) => {
    const box = viewportRef.current?.getBoundingClientRect();
    if (!box) return;
    const ox = cx ?? box.width / 2;
    const oy = cy ?? box.height / 2;
    const { x, y, k } = view.current;
    const next = clampK(k * factor);
    view.current = { k: next, x: ox - ((ox - x) * next) / k, y: oy - ((oy - y) * next) / k };
    apply();
  }, [apply]);

  // Refit when the shape of the tree changes (new nodes, layout switch, focus mode), not on every live update.
  const shapeKey = `${orientation}|${focus}|${visible.length}`;
  useLayoutEffect(() => { fit(); }, [shapeKey]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!focus) return;
    const onKey = (event: globalThis.KeyboardEvent) => { if (event.key === "Escape") setFocus(false); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [focus]);

  useEffect(() => {
    if (selected && !byId.has(selected)) setSelected(null);
  }, [byId, selected]);

  useEffect(() => {
    if (replay === null) return;
    const done = replay >= graph.nodes.length;
    const timer = window.setTimeout(() => setReplay(done ? null : replay + 1), done ? REPLAY_MS * 3 : REPLAY_MS);
    return () => window.clearTimeout(timer);
  }, [replay, graph.nodes.length]);

  // A native, non-passive listener: React's onWheel is passive, so it could not stop the page scrolling under the graph.
  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const onWheel = (event: globalThis.WheelEvent) => {
      event.preventDefault();
      const box = el.getBoundingClientRect();
      if (wheelIntent(event) === "zoom") {
        zoom(Math.exp(-event.deltaY * (event.ctrlKey ? 0.01 : 0.0015)), event.clientX - box.left, event.clientY - box.top);
      } else {
        view.current = { ...view.current, x: view.current.x - event.deltaX, y: view.current.y - event.deltaY };
        apply();
      }
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [zoom, apply, focus, task]);

  // One finger or the mouse pans, two fingers pinch-zoom. Dragging may start on a node; a tap still selects it.
  function beginGesture(moved: boolean) {
    const pts = [...pointers.current.values()];
    if (!pts.length) { gesture.current = null; return; }
    const px = pts.reduce((sum, p) => sum + p.x, 0) / pts.length;
    const py = pts.reduce((sum, p) => sum + p.y, 0) / pts.length;
    const dist = pts.length > 1 ? Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) : 0;
    gesture.current = { px, py, dist, moved, ...view.current };
  }
  function onPointerDown(event: PointerEvent<HTMLDivElement>) {
    if (event.button > 0 || (event.target as Element).closest(".graph-toggle")) return;
    const fresh = pointers.current.size === 0;
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    beginGesture(fresh ? false : gesture.current?.moved ?? false);
  }
  function onPointerMove(event: PointerEvent<HTMLDivElement>) {
    const g = gesture.current;
    if (!g || !pointers.current.has(event.pointerId)) return;
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const pts = [...pointers.current.values()];
    const cx = pts.reduce((sum, p) => sum + p.x, 0) / pts.length;
    const cy = pts.reduce((sum, p) => sum + p.y, 0) / pts.length;
    if (!g.moved && Math.hypot(cx - g.px, cy - g.py) < 4) return;
    if (!g.moved) {
      g.moved = true;
      event.currentTarget.classList.add("panning");
    }
    // Capture can fail for a pointer that was just released; panning works without it.
    try { if (!event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.setPointerCapture(event.pointerId); } catch { /* ignore */ }
    const box = event.currentTarget.getBoundingClientRect();
    if (pts.length > 1 && g.dist) {
      const k = clampK((g.k * Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y)) / g.dist);
      const lx = (g.px - box.left - g.x) / g.k;
      const ly = (g.py - box.top - g.y) / g.k;
      view.current = { k, x: cx - box.left - lx * k, y: cy - box.top - ly * k };
    } else {
      view.current = { ...view.current, x: g.x + cx - g.px, y: g.y + cy - g.py };
    }
    apply();
  }
  function onPointerUp(event: PointerEvent<HTMLDivElement>) {
    if (!pointers.current.delete(event.pointerId)) return;
    const moved = gesture.current?.moved ?? false;
    beginGesture(moved);
    if (!pointers.current.size) {
      event.currentTarget.classList.remove("panning");
      // Keep the flag until the click that follows this pointerup has been swallowed.
      gesture.current = moved ? { px: 0, py: 0, x: 0, y: 0, k: 1, dist: 0, moved: true } : null;
      window.setTimeout(() => { if (!pointers.current.size) gesture.current = null; }, 0);
    }
  }
  function onMiniPointer(event: PointerEvent<SVGSVGElement>) {
    if (event.type === "pointerdown") event.currentTarget.setPointerCapture(event.pointerId);
    else if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
    const mini = event.currentTarget.getBoundingClientRect();
    const box = viewportRef.current?.getBoundingClientRect();
    if (!box) return;
    const s = Math.min(MINI_W / layout.width, MINI_H / layout.height);
    const { k } = view.current;
    const lx = (event.clientX - mini.left) / s;
    const ly = (event.clientY - mini.top) / s;
    view.current = { k, x: box.width / 2 - lx * k, y: box.height / 2 - ly * k };
    apply();
  }
  function onViewportKey(event: KeyboardEvent<HTMLDivElement>) {
    if (event.target !== event.currentTarget) return;
    if (event.key === "+" || event.key === "=") zoom(1.2);
    else if (event.key === "-") zoom(1 / 1.2);
    else if (event.key === "0") fit();
    else return;
    event.preventDefault();
  }

  function moveFrom(node: GraphNode, key: string) {
    const siblings = visible.filter((n) => n.parent === node.parent);
    const index = siblings.findIndex((n) => n.id === node.id);
    const toParent = orientation === "down" ? "ArrowUp" : "ArrowLeft";
    const toChild = orientation === "down" ? "ArrowDown" : "ArrowRight";
    const prev = orientation === "down" ? "ArrowLeft" : "ArrowUp";
    const next = orientation === "down" ? "ArrowRight" : "ArrowDown";
    let target: GraphNode | undefined;
    if (key === toParent && node.parent) target = byId.get(node.parent);
    else if (key === toChild) target = visible.find((n) => n.parent === node.id);
    else if (key === prev) target = siblings[index - 1];
    else if (key === next) target = siblings[index + 1];
    if (!target) return false;
    viewportRef.current?.querySelector<SVGGElement>(`[data-node="${CSS.escape(target.id)}"]`)?.focus();
    centreOn(target.id);
    return true;
  }

  function onNodeKey(event: KeyboardEvent<SVGGElement>, node: GraphNode) {
    if (event.key === "Enter" || event.key === " ") setSelected(node.id);
    else if (event.key === "Escape") setSelected(null);
    else if (!moveFrom(node, event.key)) return;
    event.preventDefault();
    event.stopPropagation();
  }

  const toggleCollapse = (id: string) =>
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  const toggleKind = (kind: NodeKind) =>
    setHidden((prev) => {
      const next = new Set(prev);
      if (next.has(kind)) next.delete(kind); else next.add(kind);
      return next;
    });

  if (!task) {
    return (
      <div className="empty-state graph-empty">
        <span className="empty-state-icon"><Icon name="layers" /></span>
        <h3>No live work yet</h3>
        <p>The graph grows as a task runs: the plan, each step, every attempt, its checks and the outcome.</p>
      </div>
    );
  }

  const selectedNode = selected ? byId.get(selected) ?? null : null;
  const edgePath = (from: string, to: string) => {
    const a = layout.positions.get(from);
    const b = layout.positions.get(to);
    if (!a || !b) return null;
    if (orientation === "down") {
      const x1 = a.x + NODE_W / 2, y1 = a.y + NODE_H, x2 = b.x + NODE_W / 2, y2 = b.y, m = (y1 + y2) / 2;
      return `M${x1} ${y1} C${x1} ${m} ${x2} ${m} ${x2} ${y2}`;
    }
    const x1 = a.x + NODE_W, y1 = a.y + NODE_H / 2, x2 = b.x, y2 = b.y + NODE_H / 2, m = (x1 + x2) / 2;
    return `M${x1} ${y1} C${m} ${y1} ${m} ${y2} ${x2} ${y2}`;
  };

  const content = (
    <div className={`graph ${focus ? "graph-focus" : ""}`} role={focus ? "dialog" : undefined} aria-modal={focus || undefined} aria-label="Live Work Graph">
      <div className="graph-toolbar">
        <strong className="graph-title"><Icon name="layers" size={14} /> Live Work Graph</strong>
        <Segmented
          label="Graph layout"
          value={orientation}
          onChange={setOrientation}
          options={[{ value: "down", label: "Top-down" }, { value: "right", label: "Left to right" }]}
        />
        <div className="graph-filters" role="group" aria-label="Show node types">
          {kinds.map((kind) => (
            <button key={kind} type="button" className="chip graph-filter" aria-pressed={!hidden.has(kind)} onClick={() => toggleKind(kind)}>
              <Icon name={KIND_INFO[kind].icon} size={11} /> {KIND_INFO[kind].label}
            </button>
          ))}
        </div>
        <label className="graph-search">
          <Icon name="search" size={12} />
          <span className="sr-only">Search the graph</span>
          <input
            value={query}
            placeholder="Search"
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && matches?.size) {
                const first = [...matches][0];
                setSelected(first);
                centreOn(first);
              }
            }}
          />
        </label>
        <div className="graph-zoom">
          <button type="button" className="icon-button small" title="Zoom out (-)" aria-label="Zoom out" onClick={() => zoom(1 / 1.2)}><Icon name="minus" size={12} /></button>
          <button type="button" className="icon-button small" title="Zoom in (+)" aria-label="Zoom in" onClick={() => zoom(1.2)}><Icon name="plus" size={12} /></button>
          <button type="button" className="icon-button small" title="Fit to view (0)" aria-label="Fit to view" onClick={fit}><Icon name="gauge" size={12} /></button>
          <button type="button" className="icon-button small" title="Centre the active node" aria-label="Centre the active node" disabled={!activeId} onClick={() => centreOn(activeId)}><Icon name="activity" size={12} /></button>
          <button type="button" className="icon-button small" title={replay === null ? "Replay how the task unfolded" : "Stop the replay"} aria-label={replay === null ? "Replay the task" : "Stop the replay"} aria-pressed={replay !== null} onClick={() => setReplay(replay === null ? 1 : null)}>
            <Icon name={replay === null ? "play" : "stop"} size={12} />
          </button>
          <button type="button" className="icon-button small" title={focus ? "Exit focus mode (Esc)" : "Focus mode"} aria-label={focus ? "Exit focus mode" : "Focus mode"} aria-pressed={focus} onClick={() => setFocus(!focus)}>
            <Icon name={focus ? "x" : "external"} size={12} />
          </button>
        </div>
      </div>

      <div className="graph-body">
        <div
          ref={viewportRef}
          className="graph-viewport"
          tabIndex={0}
          aria-label="Graph canvas. Drag or two-finger scroll to pan, pinch or mouse wheel to zoom, plus and minus keys zoom, 0 fits."
          onClickCapture={(event) => { if (gesture.current?.moved) { event.stopPropagation(); gesture.current = null; } }}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          onKeyDown={onViewportKey}
          onClick={(event) => { if (event.target === event.currentTarget || (event.target as Element).tagName === "svg") setSelected(null); }}
        >
          <svg className="graph-svg" role="tree" aria-label={`Task graph with ${visible.length} nodes`}>
            <g ref={layerRef}>
              {graph.edges.map((edge) => {
                const d = edgePath(edge.from, edge.to);
                if (!d) return null;
                const target = byId.get(edge.to);
                const flowing = target?.state === "running";
                return <path key={`${edge.from}>${edge.to}`} d={d} className={`graph-edge ${edge.dependency ? "dependency" : ""} ${flowing ? "flowing" : ""}`} />;
              })}
              {visible.map((node) => {
                const pos = layout.positions.get(node.id);
                if (!pos) return null;
                const kids = childCount.get(node.id) ?? 0;
                const state = STATE_INFO[node.state];
                const dim = matches && !matches.has(node.id);
                return (
                  <g
                    key={node.id}
                    data-node={node.id}
                    className={`graph-node kind-${node.kind} state-${node.state} ${selected === node.id ? "selected" : ""} ${dim ? "dim" : ""} ${matches?.has(node.id) ? "match" : ""}`}
                    transform={`translate(${pos.x} ${pos.y})`}
                    role="treeitem"
                    aria-selected={selected === node.id}
                    aria-expanded={kids ? !collapsed.has(node.id) : undefined}
                    aria-label={`${KIND_INFO[node.kind].label}: ${node.label}. ${state.label}${node.agent ? `. ${node.agent}` : ""}`}
                    tabIndex={0}
                    onClick={() => setSelected(node.id)}
                    onKeyDown={(event) => onNodeKey(event, node)}
                  >
                    <g className="graph-node-in">
                      <rect className="graph-node-box" width={NODE_W} height={NODE_H} />
                      <g transform="translate(12 12)"><Icon name={KIND_INFO[node.kind].icon} size={14} /></g>
                      <text x={34} y={24} className="graph-node-label">{short(node.label, 26)}</text>
                      <g className="graph-node-state" transform="translate(12 36)">
                        <Icon name={state.icon} size={12} />
                        <text x={17} y={10}>{state.label}{node.agent ? ` · ${node.agent}` : ""}</text>
                      </g>
                      {node.state === "running" && <circle className="graph-pulse" cx={NODE_W - 14} cy={14} r={4} />}
                      {kids > 0 && (
                        <g
                          className="graph-toggle"
                          transform={orientation === "down" ? `translate(${NODE_W / 2} ${NODE_H})` : `translate(${NODE_W} ${NODE_H / 2})`}
                          onClick={(event) => { event.stopPropagation(); toggleCollapse(node.id); }}
                        >
                          <circle r={8} />
                          <text y={4} textAnchor="middle">{collapsed.has(node.id) ? `+${kids}` : "−"}</text>
                        </g>
                      )}
                    </g>
                  </g>
                );
              })}
            </g>
          </svg>
        </div>

        {visible.length > 6 && (
          <svg
            className="graph-minimap"
            width={MINI_W}
            height={MINI_H}
            viewBox={`0 0 ${MINI_W} ${MINI_H}`}
            aria-label="Minimap. Click or drag to move the view."
            role="img"
            onPointerDown={onMiniPointer}
            onPointerMove={onMiniPointer}
          >
            {(() => {
              const s = Math.min(MINI_W / layout.width, MINI_H / layout.height);
              return visible.map((node) => {
                const pos = layout.positions.get(node.id);
                return pos ? <rect key={node.id} className={`graph-mini-node state-${node.state}`} x={pos.x * s} y={pos.y * s} width={NODE_W * s} height={NODE_H * s} /> : null;
              });
            })()}
            <rect ref={miniViewRef} className="graph-mini-view" />
          </svg>
        )}

        {selectedNode && (
          <aside className="graph-inspector" aria-label="Node details">
            <div className="graph-inspector-head">
              <span className="eyebrow">{KIND_INFO[selectedNode.kind].label.replace(/s$/, "")}</span>
              <button type="button" className="icon-button small" aria-label="Close details" onClick={() => setSelected(null)}><Icon name="x" size={12} /></button>
            </div>
            <p className="graph-inspector-label">{selectedNode.label}</p>
            <div className="graph-inspector-meta">
              <span className={`chip graph-state-chip state-${selectedNode.state}`}><Icon name={STATE_INFO[selectedNode.state].icon} size={11} /> {STATE_INFO[selectedNode.state].label}</span>
              {selectedNode.agent && <span className="chip">{selectedNode.agent}</span>}
            </div>
            {selectedNode.observed?.length ? (
              <section>
                <h4>Observed by Archify</h4>
                <ul>{selectedNode.observed.map((line, i) => <li key={i} className="mono">{line}</li>)}</ul>
              </section>
            ) : null}
            {selectedNode.claimed?.length ? (
              <section>
                <h4>Reported by the agents <span className="muted-note">(not independently verified)</span></h4>
                <ul>{selectedNode.claimed.map((line, i) => <li key={i}>{line}</li>)}</ul>
              </section>
            ) : null}
          </aside>
        )}
      </div>
    </div>
  );
  // Focus mode renders at the document root: an animated ancestor would otherwise trap the fixed overlay.
  return focus ? createPortal(content, document.body) : content;
}
