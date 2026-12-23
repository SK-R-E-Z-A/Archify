# Graph / tree / spider overview: recovered requirements (spec items 81-86)

Spec items 81-86 ask that the original discussion of the graph overview be recovered before the feature is built, and that nothing be invented. This file records what was recovered from the local project history on 2026-12-22, and how the build resolves it.

## Sources

| Date | Source | What it says |
| --- | --- | --- |
| 2026-11-16 | User prompt "Redesign continuation & completion mission", section 6 "Live Work Graph — flagship experience" | The Live Work Graph "is a major differentiator. It must be a hierarchical tree, not a decorative spiderweb." It should exist both as a dedicated full-screen page and as a view embedded in task execution. |
| 2026-11-18 | User prompt "Phase 5.0", section 7 "Execution workspace and graph experience" | The user wants to watch the live execution graph and focus on the work. The graph gets the largest share of space; a focus mode hides the sidebar and secondary panels, with a clear exit and no lost state. |
| 2026-11-22 | User prompt creating the permanent design specification, section J | The user selected a dedicated **Project Map** destination in each project's navigation, with at most a small preview elsewhere. |
| 2026-11-23 | Approved design specification (design.md §8 and §13) | The **Project Playground** opens on its **Graph** tab (the live execution visualization: a connected execution tree of parent tasks, subtasks, dependencies, agents, execution steps, affected files, states and progress) next to a **Chat** tab. The **Project Map** is a separate destination for the broader project structure. The two must not be combined into one screen. |

The user's own first description of a "spider-style" view was not found in any local record. It probably happened outside Claude Code. The only local use of the word "spider" rejects a spiderweb layout.

## Live Work Graph (Playground › Graph)

- **Structure:** a hierarchical tree built only from real data ("Use actual application relationships… Never invent nodes or dependencies").
- **Node types:** root task; plans and subtasks; dependencies; agents; tools and commands; files; verification; reviewer decisions; retries and corrections; completion.
- **States:** pending, queued, running, completed, failed, blocked, cancelled and awaiting user attention. Each is shown with a shape, an icon and a label, not by colour alone.
- **Event-driven:** the root appears when the task is created and branches when the plan arrives. Active agents pulse. Files appear only when real changes are recorded. Failures and corrections are shown truthfully. Completion is shown only after verified completion. There is no animation when nothing is happening.
- **Interactions:**
  - Zoom, pan, fit to screen and center on the active node.
  - Node details; expand and collapse.
  - Category filters and search.
  - Focus on one agent or task.
  - A historical view of past tasks. Replay only if persisted event data supports it.
  - A minimap for large trees.
  - Reduced-motion support.
  - Switching between the supported layouts.
- **Adaptive complexity:** compact for small trees; grouping and expansion for large ones; search, filters and a minimap for very large ones. The graph must never freeze the app.
- **Placement:**
  - The default tab of each project's Playground.
  - Embedded in task execution views.
  - A focus mode that fills the window.

## Project Map (separate project destination)

- **Purpose:** the broader project structure. It covers relationships between architecture, tasks, dependencies, connected resources and project components, and it must be "useful for understanding the project, not merely decorative".
- **Look:** visually distinct from the execution graph but in the same visual language.
- **Not this:** a file-directory listing (spec 177 excludes a file explorer).

## Resolution used for the build

1. Build the Live Work Graph as a hierarchical tree with two tree orientations, top-down and left-to-right. These are the "supported graph layouts". No radial or spiderweb layout is built, because the only recorded user text on the subject rejects one.
2. Build the Project Map from real Archify data only: tasks, their components, the folders their changes touched, conversations, instructions and connected providers or agents.
3. **Open question for the user:** item 81 says "spider-style", but the November 16 requirement says "not a decorative spiderweb". If a radial or spider layout is wanted after all, it can be added as a third layout of the same graph.
