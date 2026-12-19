/** @vitest-environment jsdom */
/**
 * @fileoverview The dropdown-menu wrappers: checkbox and radio items track
 * their state, labels and shortcuts render, and `inset` indents.
 */
import { afterEach, beforeAll, describe, expect, it, vi } from "vite-plus/test";

import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "../../src/ui/primitives/dropdown-menu";
import { cleanup, click, installDomShims, keyDown, mount } from "../helpers/dom";

beforeAll(installDomShims);
afterEach(cleanup);

const open = () => keyDown(document.querySelector("button")!, "Enter");
const item = (role: string, text: string) => [...document.querySelectorAll<HTMLElement>(`[role=${role}]`)].find((el) => el.textContent?.includes(text))!;

describe("dropdown menu primitives", () => {
  it("toggles a checkbox item and shows its indicator only while checked", () => {
    const onCheckedChange = vi.fn();
    function Harness({ checked }: { checked: boolean }) {
      return (
        <DropdownMenu>
          <DropdownMenuTrigger>Menu</DropdownMenuTrigger>
          <DropdownMenuContent>
            <DropdownMenuCheckboxItem checked={checked} onCheckedChange={onCheckedChange} className="extra">
              Show hidden
            </DropdownMenuCheckboxItem>
          </DropdownMenuContent>
        </DropdownMenu>
      );
    }
    const view = mount(<Harness checked={false} />);
    open();
    const row = item("menuitemcheckbox", "Show hidden");
    expect(row.getAttribute("aria-checked")).toBe("false");
    expect(row.className).toContain("extra");
    expect(row.querySelector("svg")).toBeNull();
    click(row);
    expect(onCheckedChange).toHaveBeenCalledWith(true);

    view.rerender(<Harness checked />);
    open();
    expect(item("menuitemcheckbox", "Show hidden").getAttribute("aria-checked")).toBe("true");
    expect(item("menuitemcheckbox", "Show hidden").querySelector("svg")).not.toBeNull();
  });

  it("selects one radio item at a time", () => {
    const onValueChange = vi.fn();
    mount(
      <DropdownMenu>
        <DropdownMenuTrigger>Menu</DropdownMenuTrigger>
        <DropdownMenuContent>
          <DropdownMenuRadioGroup value="b" onValueChange={onValueChange}>
            <DropdownMenuRadioItem value="a">Alpha</DropdownMenuRadioItem>
            <DropdownMenuRadioItem value="b" className="picked">
              Bravo
            </DropdownMenuRadioItem>
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenu>,
    );
    open();
    expect(item("menuitemradio", "Alpha").getAttribute("aria-checked")).toBe("false");
    expect(item("menuitemradio", "Bravo").getAttribute("aria-checked")).toBe("true");
    expect(item("menuitemradio", "Bravo").className).toContain("picked");
    click(item("menuitemradio", "Alpha"));
    expect(onValueChange).toHaveBeenCalledWith("a");
  });

  it("insets labels, items and sub-triggers on request, and renders shortcuts and separators", () => {
    mount(
      <DropdownMenu>
        <DropdownMenuTrigger>Menu</DropdownMenuTrigger>
        <DropdownMenuContent>
          <DropdownMenuLabel inset>Section</DropdownMenuLabel>
          <DropdownMenuLabel>Plain</DropdownMenuLabel>
          <DropdownMenuSeparator />
          <DropdownMenuItem inset>
            Save <DropdownMenuShortcut className="kbd">⌘S</DropdownMenuShortcut>
          </DropdownMenuItem>
          <DropdownMenuItem>Open</DropdownMenuItem>
          <DropdownMenuSub>
            <DropdownMenuSubTrigger inset>More</DropdownMenuSubTrigger>
            <DropdownMenuSubContent>
              <DropdownMenuItem>Nested</DropdownMenuItem>
            </DropdownMenuSubContent>
          </DropdownMenuSub>
        </DropdownMenuContent>
      </DropdownMenu>,
    );
    open();
    const classes = (text: string, role = "menuitem") => item(role, text).className;
    expect(document.body.textContent).toContain("Section");
    const section = [...document.querySelectorAll<HTMLElement>("div")].find((el) => el.textContent === "Section")!;
    expect(section.className).toContain("pl-8");
    const plain = [...document.querySelectorAll<HTMLElement>("div")].find((el) => el.textContent === "Plain")!;
    expect(plain.className).not.toContain("pl-8");
    expect(classes("Save")).toContain("pl-8");
    expect(classes("Open")).not.toContain("pl-8");
    expect(classes("More")).toContain("pl-8");
    expect(document.querySelector(".kbd")?.textContent).toBe("⌘S");
    expect(document.querySelector("[role=separator]")).not.toBeNull();
  });
});
