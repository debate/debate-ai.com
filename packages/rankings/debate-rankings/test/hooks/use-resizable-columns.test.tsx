// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vite-plus/test";
import { mount, renderHook, flush } from "../helpers/mount";
import { useResizableColumns } from "../../src/leaderboard/grid/useResizableColumns";

const move = (x: number): void => {
  document.dispatchEvent(new MouseEvent("mousemove", { clientX: x }));
};
const touchMove = (x: number) => {
  const event = new Event("touchmove", { cancelable: true }) as Event & { touches: { clientX: number }[] };
  event.touches = [{ clientX: x }];
  document.dispatchEvent(event);
  return event;
};

afterEach(() => {
  document.body.className = "";
});

describe("useResizableColumns", () => {
  it("starts at the default widths", async () => {
    const hook = await renderHook(() => useResizableColumns({ name: 200, rating: 100 }));
    expect(hook.result.current.widths).toEqual({ name: 200, rating: 100 });
    await hook.unmount();
  });

  it("widens a column as the pointer drags, adding drag classes to the body", async () => {
    const hook = await renderHook(() => useResizableColumns({ name: 200, rating: 100 }));
    await flush(() => hook.result.current.startResize("name", 500));
    expect(document.body.classList.contains("cursor-col-resize")).toBe(true);
    expect(document.body.classList.contains("select-none")).toBe(true);
    await flush(() => move(540));
    expect(hook.result.current.widths).toEqual({ name: 240, rating: 100 });
    await flush(() => {
      document.dispatchEvent(new MouseEvent("mouseup"));
    });
    expect(document.body.classList.contains("cursor-col-resize")).toBe(false);
    await flush(() => move(900));
    expect(hook.result.current.widths.name).toBe(240);
    await hook.unmount();
  });

  it("clamps widths between 60 and 700 pixels", async () => {
    const hook = await renderHook(() => useResizableColumns({ name: 200 }));
    await flush(() => hook.result.current.startResize("name", 500));
    await flush(() => move(0));
    expect(hook.result.current.widths.name).toBe(60);
    await flush(() => move(5000));
    expect(hook.result.current.widths.name).toBe(700);
    await hook.unmount();
  });

  it("ignores moves and mouseups when no drag is active", async () => {
    const hook = await renderHook(() => useResizableColumns({ name: 200 }));
    await flush(() => move(300));
    await flush(() => {
      document.dispatchEvent(new MouseEvent("mouseup"));
    });
    expect(hook.result.current.widths.name).toBe(200);
    expect(touchMove(300).defaultPrevented).toBe(false);
    await hook.unmount();
  });

  it("supports touch dragging and prevents page scroll while dragging", async () => {
    const hook = await renderHook(() => useResizableColumns({ name: 200 }));
    await flush(() => hook.result.current.startResize("name", 100));
    let event!: Event;
    await flush(() => {
      event = touchMove(150);
    });
    expect(hook.result.current.widths.name).toBe(250);
    expect(event.defaultPrevented).toBe(true);
    await flush(() => {
      document.dispatchEvent(new Event("touchend"));
    });
    expect(document.body.classList.contains("select-none")).toBe(false);
    await hook.unmount();
  });

  it("resets to new defaults when the caller swaps them", async () => {
    const seen: number[] = [];
    function Harness({ date }: { date: number }) {
      const { widths } = useResizableColumns({ date });
      seen.push(widths.date);
      return <span>{widths.date}</span>;
    }
    const view = await mount(<Harness date={80} />);
    expect(view.container.textContent).toBe("80");
    await view.rerender(<Harness date={140} />);
    expect(view.container.textContent).toBe("140");
    await view.unmount();
  });

  it("stops listening after unmount", async () => {
    const hook = await renderHook(() => useResizableColumns({ name: 200 }));
    await hook.unmount();
    await flush(() => move(900));
    expect(hook.result.current.widths.name).toBe(200);
  });
});
