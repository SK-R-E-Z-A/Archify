import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { Icon, type IconName } from "./Icon";

export type Command = {
  id: string;
  title: string;
  group: string;
  hint?: string;
  keywords?: string;
  icon?: IconName;
  run: () => void;
};

function score(command: Command, query: string): number {
  if (!query) return 1;
  const title = command.title.toLowerCase();
  if (title.startsWith(query)) return 4;
  if (title.split(/\s+/).some((word) => word.startsWith(query))) return 3;
  if (title.includes(query)) return 2;
  return (command.keywords ?? "").toLowerCase().includes(query) || command.group.toLowerCase().includes(query) ? 1 : 0;
}

export function rankCommands(commands: Command[], rawQuery: string): Command[] {
  const query = rawQuery.trim().toLowerCase();
  return commands
    .map((command, order) => ({ command, order, score: score(command, query) }))
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score || a.order - b.order)
    .map((entry) => entry.command);
}

export function CommandPalette({
  open,
  onClose,
  commands,
}: {
  open: boolean;
  onClose: () => void;
  commands: Command[];
}) {
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const restoreFocus = useRef<HTMLElement | null>(null);

  const results = useMemo(() => rankCommands(commands, query), [commands, query]);

  useEffect(() => {
    if (!open) return;
    restoreFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setQuery("");
    setActive(0);
    const frame = requestAnimationFrame(() => inputRef.current?.focus());
    return () => {
      cancelAnimationFrame(frame);
      restoreFocus.current?.focus?.();
    };
  }, [open]);

  useEffect(() => setActive(0), [query]);

  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-index="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active]);

  if (!open) return null;

  function run(command: Command | undefined) {
    if (!command) return;
    onClose();
    // Let the palette close (and focus return) before the command moves focus elsewhere.
    requestAnimationFrame(() => command.run());
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActive((index) => (results.length ? (index + 1) % results.length : 0));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActive((index) => (results.length ? (index - 1 + results.length) % results.length : 0));
    } else if (event.key === "Enter") {
      event.preventDefault();
      run(results[active]);
    } else if (event.key === "Escape") {
      event.preventDefault();
      onClose();
    }
  }

  let lastGroup = "";

  return (
    <div className="palette-backdrop" onMouseDown={onClose}>
      <div
        className="palette"
        role="dialog"
        aria-modal="true"
        aria-label="Command palette"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="palette-search">
          <Icon name="search" size={16} />
          <input
            ref={inputRef}
            role="combobox"
            aria-expanded="true"
            aria-controls="palette-results"
            aria-activedescendant={results[active] ? `palette-${results[active].id}` : undefined}
            aria-autocomplete="list"
            placeholder="Search actions, projects and conversations"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={onKeyDown}
          />
          <span className="kbd">Esc</span>
        </div>
        <ul ref={listRef} id="palette-results" role="listbox" className="palette-results" aria-label="Results">
          {results.length === 0 && <li className="palette-empty">No matching actions.</li>}
          {results.map((command, index) => {
            const header = command.group !== lastGroup ? command.group : null;
            lastGroup = command.group;
            return (
              <li key={command.id} role="presentation">
                {header && <div className="palette-group eyebrow">{header}</div>}
                <div
                  id={`palette-${command.id}`}
                  role="option"
                  aria-selected={index === active}
                  data-index={index}
                  className={`palette-item ${index === active ? "active" : ""}`}
                  onMouseMove={() => setActive(index)}
                  onClick={() => run(command)}
                >
                  <span className="palette-item-icon">{command.icon && <Icon name={command.icon} size={15} />}</span>
                  <span className="palette-item-title truncate">{command.title}</span>
                  {command.hint && <span className="kbd">{command.hint}</span>}
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
