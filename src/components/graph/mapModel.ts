import type { ProjectRecord, ProviderProfile, SessionRecord, TaskRecord } from "../../types";
import type { IconName } from "../Icon";
import { taskStatus } from "../task/TaskStatus";

// The Project Map: the project's broader structure, built only from real Archify records
// (docs/GRAPH_HISTORY.md). It is not a file explorer: changed files are grouped into top-level areas.
export type MapColumn = "conversations" | "tasks" | "areas" | "resources";
export type MapNode = {
  id: string;
  column: MapColumn;
  label: string;
  sub: string;
  icon: IconName;
  tone?: "success" | "danger" | "warning" | "accent" | "highlight" | "neutral";
  details: string[];
  taskId?: string;
};
export type MapEdge = { from: string; to: string; weight: number };

export type InstructionLike = { id: string; title: string; scope: string; enabled: boolean; project_id: string | null; project_root: string | null };

export const COLUMNS: { id: MapColumn; label: string; icon: IconName }[] = [
  { id: "conversations", label: "Conversations", icon: "message" },
  { id: "tasks", label: "Tasks", icon: "tasks" },
  { id: "areas", label: "Areas changed", icon: "folder" },
  { id: "resources", label: "Agents and settings", icon: "layers" },
];

const samePath = (a: string, b: string) => a.replace(/[\\/]+$/, "").toLowerCase() === b.replace(/[\\/]+$/, "").toLowerCase();

export function topArea(path: string, root: string): string {
  let rel = path.replace(/\\/g, "/");
  const base = root.replace(/\\/g, "/").replace(/\/+$/, "");
  if (rel.toLowerCase().startsWith(base.toLowerCase() + "/")) rel = rel.slice(base.length + 1);
  const parts = rel.replace(/^\.?\//, "").split("/").filter(Boolean);
  return parts.length > 1 ? `${parts[0]}/` : "(project root)";
}

export function belongsToProject(task: Pick<TaskRecord, "project_id" | "project_root">, project: ProjectRecord): boolean {
  return task.project_id ? task.project_id === project.id : samePath(task.project_root, project.root);
}

export function buildProjectMap(input: {
  project: ProjectRecord;
  tasks: TaskRecord[];
  sessions: SessionRecord[];
  profiles: ProviderProfile[];
  instructions: InstructionLike[];
}): { nodes: MapNode[]; edges: MapEdge[] } {
  const { project } = input;
  const nodes: MapNode[] = [];
  const edges: MapEdge[] = [];
  const edgeWeights = new Map<string, number>();
  const link = (from: string, to: string, weight = 1) => edgeWeights.set(`${from}\n${to}`, (edgeWeights.get(`${from}\n${to}`) ?? 0) + weight);

  for (const session of input.sessions.filter((s) => s.project_id === project.id)) {
    nodes.push({
      id: `session:${session.id}`,
      column: "conversations",
      label: session.title || "Untitled conversation",
      sub: `${session.messages.length} message${session.messages.length === 1 ? "" : "s"} · ${session.kind}`,
      icon: "message",
      details: [`Updated ${session.updated_at}`, ...(session.error ? [`Error: ${session.error}`] : [])],
    });
  }

  const areas = new Map<string, Set<string>>();
  const tasks = input.tasks.filter((t) => belongsToProject(t, project)).sort((a, b) => b.created_at.localeCompare(a.created_at));
  for (const task of tasks) {
    const status = taskStatus(task);
    const files = new Set<string>();
    for (const record of task.iterations) {
      for (const f of [...record.changed_files.created, ...record.changed_files.modified, ...record.changed_files.deleted]) files.add(f);
    }
    nodes.push({
      id: `task:${task.id}`,
      column: "tasks",
      label: task.user_task,
      sub: `${status.label} · ${task.iterations.length} attempt${task.iterations.length === 1 ? "" : "s"} · ${files.size} file${files.size === 1 ? "" : "s"}`,
      icon: status.icon,
      tone: status.tone,
      details: [`State: ${status.label}`, `Created ${task.created_at}`, ...(task.error ? [`Error: ${task.error}`] : [])],
      taskId: task.id,
    });
    for (const file of files) {
      const area = topArea(file, project.root);
      if (!areas.has(area)) areas.set(area, new Set());
      areas.get(area)!.add(file);
      link(`task:${task.id}`, `area:${area}`);
    }
    const profileId = task.provider_profile_id ?? project.provider_profile_id;
    if (profileId) link(`task:${task.id}`, `profile:${profileId}`);
    if (task.agent_name) link(`task:${task.id}`, `agent:${task.agent_name}`);
  }

  for (const [area, files] of [...areas].sort((a, b) => b[1].size - a[1].size)) {
    nodes.push({
      id: `area:${area}`,
      column: "areas",
      label: area,
      sub: `${files.size} file${files.size === 1 ? "" : "s"} changed`,
      icon: "folder",
      details: [...files].sort().slice(0, 40),
    });
  }

  const profileIds = new Set<string>([...edgeWeights.keys()].map((k) => k.split("\n")[1]).filter((id) => id.startsWith("profile:")).map((id) => id.slice(8)));
  if (project.provider_profile_id) profileIds.add(project.provider_profile_id);
  for (const id of profileIds) {
    const profile = input.profiles.find((p) => p.id === id);
    nodes.push({
      id: `profile:${id}`,
      column: "resources",
      label: profile?.name ?? "Unknown profile",
      sub: id === project.provider_profile_id ? "Provider profile · project default" : "Provider profile",
      icon: "key",
      details: profile ? [`Profile id: ${profile.id}`] : ["This profile no longer exists."],
    });
  }
  const agents = new Set([...edgeWeights.keys()].map((k) => k.split("\n")[1]).filter((id) => id.startsWith("agent:")));
  for (const id of agents) nodes.push({ id, column: "resources", label: id.slice(6), sub: "Coding agent", icon: "bot", details: [] });

  for (const instruction of input.instructions.filter((i) => i.scope === "global" || i.project_id === project.id || (i.project_root && samePath(i.project_root, project.root)))) {
    nodes.push({
      id: `instruction:${instruction.id}`,
      column: "resources",
      label: instruction.title,
      sub: `${instruction.scope === "global" ? "Global" : "Project"} instruction${instruction.enabled ? "" : " · disabled"}`,
      icon: "book",
      tone: instruction.enabled ? undefined : "neutral",
      details: ["Applies to every task in this project when enabled."],
    });
  }

  for (const [key, weight] of edgeWeights) {
    const [from, to] = key.split("\n");
    edges.push({ from, to, weight });
  }
  return { nodes, edges };
}

/** Ids directly connected to id (both directions), including id itself. */
export function neighbourhood(edges: MapEdge[], id: string): Set<string> {
  const out = new Set([id]);
  for (const edge of edges) {
    if (edge.from === id) out.add(edge.to);
    if (edge.to === id) out.add(edge.from);
  }
  return out;
}
