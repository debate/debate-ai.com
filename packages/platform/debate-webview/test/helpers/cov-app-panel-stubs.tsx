/**
 * Stand-ins for the heavy research panels, so hub tests can assert which
 * panels a tab mounts (and with what props) without running each panel.
 */
import type { ReactElement } from "react";

export function stubPanel(name: string) {
  return function StubPanel(props: Record<string, unknown>): ReactElement {
    const rest = Object.entries(props).filter(([key]) => key !== "children");
    return (
      <div data-stub={name} data-props={rest.length ? JSON.stringify(Object.fromEntries(rest)) : undefined}>
        {name}
      </div>
    );
  };
}

/** Builds a module mock exposing `exportNames` as stubs, for `vi.mock(path, () => stubModule([...]))`. */
export function stubModule(exportNames: readonly string[]) {
  return Object.fromEntries(exportNames.map((name) => [name, stubPanel(name)]));
}
