import { useEffect, useMemo, useState, type KeyboardEvent } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Icon } from "../Icon";
import type { ProjectRecord, ProviderProfile, SessionRecord, TaskRecord } from "../../types";
import { describeError } from "../../lib/task";
import { buildProjectMap, COLUMNS, neighbourhood, type InstructionLike, type MapColumn, type MapNode } from "./mapModel";
import "./ProjectMap.css";

const COL_W = 240;
const COL_GAP = 64;
const CARD_H = 54;
const ROW_GAP = 12;
const TOP = 36;
const short = (text: string, max: number) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);

type Data = { tasks: TaskRecord[]; sessions: SessionRecord[]; instructions: InstructionLike[] };

/** The Project Map: how this project's conversations, tasks, changed areas and resources relate. */
export function ProjectMap({
  project,
  profiles,
  version,
  onOpenTask,
  onOpenConversations,
}: {
  project: ProjectRecord;
  profiles: ProviderProfile[];
  /** Changes whenever the live task changes, so the map reloads with it. */
  version?: string;
  onOpenTask: (taskId: string) => void;
  onOpenConversations: () => void;
}) {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [hidden, setHidden] = useState<Set<MapColumn>>(() => new Set());

  useEffect(() => {
    let disposed = false;
    setError(null);
    Promise.all([
      invoke<TaskRecord[]>("list_task_history"),
      invoke<SessionRecord[]>("list_sessions", { projectId: project.id }),
      // Instructions are optional context: the map still draws if they cannot be read.
      invoke<InstructionLike[]>("list_instructions", { projectRoot: project.root, projectId: project.id }).catch(() => []),
    ])
      .then(([tasks, sessions, instructions]) => { if (!disposed) setData({ tasks, sessions, instructions }); })
      .catch((e) => { if (!disposed) setError(describeError(e)); });
    return () => { disposed = true; };
  }, [project.id, project.root, version]);

  const map = useMemo(
    () => (data ? buildProjectMap({ project, profiles, ...data }) : { nodes: [], edges: [] }),
    [data, project, profiles],
  );
  const columns = COLUMNS.filter((c) => !hidden.has(c.id));
  const positions = useMemo(() => {
    const out = new Map<string, { x: number; y: number }>();
    columns.forEach((column, ci) => {
      map.nodes.filter((n) => n.column === column.id).forEach((node, ri) => out.set(node.id, { x: ci * (COL_W + COL_GAP), y: TOP + ri * (CARD_H + ROW_GAP) }));
    });
    return out;
  }, [map, columns]);
  const lit = selected ? neighbourhood(map.edges, selected) : null;
  const height = Math.max(...columns.map((c) => map.nodes.filter((n) => n.column === c.id).length), 1) * (CARD_H + ROW_GAP) + TOP;
  const width = Math.max(columns.length, 1) * (COL_W + COL_GAP) - COL_GAP;
  const selectedNode = selected ? map.nodes.find((n) => n.id === selected) ?? null : null;

  function onKey(event: KeyboardEvent<SVGGElement>, node: MapNode) {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      setSelected(selected === node.id ? null : node.id);
    } else if (event.key === "Escape") setSelected(null);
  }

  if (error) {
    return (
      <div className="empty-state">
        <span className="empty-state-icon"><Icon name="alert" /></span>
        <h3>The Project Map could not load</h3>
        <p>{error}</p>
      </div>
    );
  }
  if (!data) return <div className="pmap-loading"><span className="spinner" aria-hidden="true" /> Loading the Project Map…</div>;
  // Agents and settings alone don't make a map: everything hangs off conversations and tasks.
  if (!map.nodes.some((n) => n.column === "conversations" || n.column === "tasks")) {
    return (
      <div className="empty-state ax-enter">
        <span className="empty-state-icon"><Icon name="layers" /></span>
        <h3>Nothing to map yet</h3>
        <p>The map fills in as this project gets conversations and tasks: which areas each task changed, and which agents and settings it used.</p>
      </div>
    );
  }

  return (
    <div className="pmap">
      <div className="pmap-toolbar">
        <strong className="graph-title"><Icon name="layers" size={14} /> Project Map</strong>
        <div className="graph-filters" role="group" aria-label="Show columns">
          {COLUMNS.map((column) => (
            <button
              key={column.id}
              type="button"
              className="chip graph-filter"
              aria-pressed={!hidden.has(column.id)}
              onClick={() => setHidden((prev) => { const next = new Set(prev); if (next.has(column.id)) next.delete(column.id); else next.add(column.id); return next; })}
            >
              <Icon name={column.icon} size={11} /> {column.label}
            </button>
          ))}
        </div>
        <span className="muted-note pmap-hint">Select an item to see what it connects to.</span>
      </div>
      <div className="pmap-body">
        <div className="pmap-scroll" onClick={(e) => { if ((e.target as Element).tagName === "svg") setSelected(null); }}>
          <svg className="pmap-svg" width={width + 2} height={height + 8} role="group" aria-label={`Project Map with ${map.nodes.length} items`}>
            {columns.map((column, ci) => (
              <text key={column.id} x={ci * (COL_W + COL_GAP)} y={14} className="pmap-col-label">
                {column.label.toUpperCase()} · {map.nodes.filter((n) => n.column === column.id).length}
              </text>
            ))}
            {map.edges.map((edge) => {
              const a = positions.get(edge.from);
              const b = positions.get(edge.to);
              if (!a || !b) return null;
              const [l, r] = a.x <= b.x ? [a, b] : [b, a];
              const x1 = l.x + COL_W, y1 = l.y + CARD_H / 2, x2 = r.x, y2 = r.y + CARD_H / 2, m = (x1 + x2) / 2;
              const on = lit && lit.has(edge.from) && lit.has(edge.to) && (edge.from === selected || edge.to === selected);
              return (
                <path
                  key={`${edge.from}>${edge.to}`}
                  d={`M${x1} ${y1} C${m} ${y1} ${m} ${y2} ${x2} ${y2}`}
                  className={`pmap-edge ${on ? "on" : lit ? "off" : ""}`}
                  strokeWidth={Math.min(1 + edge.weight * 0.5, 4)}
                />
              );
            })}
            {map.nodes.map((node) => {
              const pos = positions.get(node.id);
              if (!pos) return null;
              const state = lit ? (lit.has(node.id) ? "lit" : "dim") : "";
              return (
                <g
                  key={node.id}
                  className={`pmap-node col-${node.column} tone-${node.tone ?? "none"} ${state} ${selected === node.id ? "selected" : ""}`}
                  transform={`translate(${pos.x} ${pos.y})`}
                  tabIndex={0}
                  role="button"
                  aria-pressed={selected === node.id}
                  aria-label={`${node.label}. ${node.sub}`}
                  onClick={() => setSelected(selected === node.id ? null : node.id)}
                  onKeyDown={(event) => onKey(event, node)}
                >
                  <rect width={COL_W} height={CARD_H} className="pmap-card" />
                  <g transform="translate(12 12)"><Icon name={node.icon} size={14} /></g>
                  <text x={34} y={23} className="pmap-label">{short(node.label, 27)}</text>
                  <text x={34} y={41} className="pmap-sub">{short(node.sub, 34)}</text>
                </g>
              );
            })}
          </svg>
        </div>

        {selectedNode && (
          <aside className="graph-inspector" aria-label="Item details">
            <div className="graph-inspector-head">
              <span className="eyebrow">{COLUMNS.find((c) => c.id === selectedNode.column)?.label}</span>
              <button type="button" className="icon-button small" aria-label="Close details" onClick={() => setSelected(null)}><Icon name="x" size={12} /></button>
            </div>
            <p className="graph-inspector-label">{selectedNode.label}</p>
            <p className="muted-note">{selectedNode.sub}</p>
            {selectedNode.details.length > 0 && (
              <ul>{selectedNode.details.map((line, i) => <li key={i} className={selectedNode.column === "areas" ? "mono" : ""}>{line}</li>)}</ul>
            )}
            <h4>Connected to</h4>
            <ul className="pmap-links">
              {[...neighbourhood(map.edges, selectedNode.id)].filter((id) => id !== selectedNode.id).map((id) => (
                <li key={id}>
                  <button type="button" className="pmap-link" onClick={() => setSelected(id)}>{map.nodes.find((n) => n.id === id)?.label ?? id}</button>
                </li>
              ))}
              {neighbourhood(map.edges, selectedNode.id).size === 1 && <li className="muted-note">No recorded connections.</li>}
            </ul>
            <div className="pmap-actions">
              {selectedNode.taskId && (
                <button type="button" className="secondary-button compact" onClick={() => onOpenTask(selectedNode.taskId!)}>
                  <Icon name="report" size={12} /> Open task report
                </button>
              )}
              {selectedNode.column === "conversations" && (
                <button type="button" className="secondary-button compact" onClick={onOpenConversations}>
                  <Icon name="message" size={12} /> Open conversations
                </button>
              )}
            </div>
          </aside>
        )}
      </div>
    </div>
  );
}
