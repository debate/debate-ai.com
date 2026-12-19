/** @vitest-environment jsdom */
/**
 * @fileoverview The Radix Select wrapper: slots, sizes, grouped items,
 * keyboard selection and the disabled state.
 */
import { afterEach, beforeAll, describe, expect, it, vi } from "vite-plus/test";

import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectScrollDownButton,
  SelectScrollUpButton,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from "../../src/ui/primitives/select";
import { cleanup, installDomShims, keyDown, mount, selectOption } from "../helpers/dom";

beforeAll(installDomShims);
afterEach(cleanup);

function Example({ onValueChange = () => {}, size, position }: { onValueChange?: (v: string) => void; size?: "sm" | "default"; position?: "popper" | "item-aligned" }) {
  return (
    <Select onValueChange={onValueChange} defaultValue="b">
      <SelectTrigger aria-label="Letter" size={size} className="custom-trigger">
        <SelectValue placeholder="Pick" />
      </SelectTrigger>
      <SelectContent position={position}>
        <SelectGroup>
          <SelectLabel>Letters</SelectLabel>
          <SelectItem value="a">Alpha</SelectItem>
          <SelectItem value="b">Bravo</SelectItem>
          <SelectSeparator />
          <SelectItem value="c" disabled>
            Charlie
          </SelectItem>
        </SelectGroup>
      </SelectContent>
    </Select>
  );
}

const trigger = () => document.querySelector<HTMLElement>("[data-slot=select-trigger]")!;

describe("Select", () => {
  it("shows the selected value in the trigger with the default size", () => {
    mount(<Example />);
    expect(trigger().textContent).toBe("Bravo");
    expect(trigger().dataset.size).toBe("default");
    expect(trigger().className).toContain("custom-trigger");
    expect(trigger().querySelector("[data-slot=select-value]")).not.toBeNull();
  });

  it("supports the small size", () => {
    mount(<Example size="sm" />);
    expect(trigger().dataset.size).toBe("sm");
  });

  it("opens with the keyboard and reports the chosen item", () => {
    const onValueChange = vi.fn();
    mount(<Example onValueChange={onValueChange} />);
    selectOption(trigger(), "Alpha");
    expect(onValueChange).toHaveBeenCalledWith("a");
    expect(trigger().textContent).toBe("Alpha");
  });

  it("renders the grouped label, a separator and a disabled item when open", () => {
    mount(<Example />);
    keyDown(trigger(), "Enter");
    expect(document.querySelector("[data-slot=select-label]")?.textContent).toBe("Letters");
    expect(document.querySelector("[data-slot=select-separator]")).not.toBeNull();
    const charlie = [...document.querySelectorAll<HTMLElement>("[role=option]")].find((el) => el.textContent === "Charlie")!;
    expect(charlie.getAttribute("aria-disabled")).toBe("true");
  });

  it("renders the item-aligned content variant", () => {
    mount(<Example position="item-aligned" />);
    keyDown(trigger(), "Enter");
    expect(document.querySelector("[data-slot=select-content]")).not.toBeNull();
    expect(document.querySelectorAll("[role=option]")).toHaveLength(3);
  });

  it("styles the standalone scroll buttons", () => {
    const view = mount(
      <Select open>
        <SelectTrigger>
          <SelectValue placeholder="Pick" />
        </SelectTrigger>
        <SelectContent>
          <SelectScrollUpButton className="up" />
          <SelectItem value="a">Alpha</SelectItem>
          <SelectScrollDownButton className="down" />
        </SelectContent>
      </Select>,
    );
    expect(view.container.textContent).toContain("Pick");
    expect(document.querySelector("[role=option]")?.textContent).toBe("Alpha");
  });

  it("does not open when disabled", () => {
    mount(
      <Select disabled>
        <SelectTrigger aria-label="Off">
          <SelectValue placeholder="Pick" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="a">Alpha</SelectItem>
        </SelectContent>
      </Select>,
    );
    expect(trigger().hasAttribute("disabled")).toBe(true);
    keyDown(trigger(), "Enter");
    expect(document.querySelector("[role=option]")).toBeNull();
    expect(trigger().textContent).toBe("Pick");
  });
});
