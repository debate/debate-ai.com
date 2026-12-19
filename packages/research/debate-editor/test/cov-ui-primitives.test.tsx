// @vitest-environment jsdom
/**
 * Render tests for the overlay's shadcn primitives (menubar, dropdown menu,
 * tooltip, kbd, button) and `ui/lib/utils` — class merging and URL state.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { Button, buttonVariants } from "../src/ui/primitives/button";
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
} from "../src/ui/primitives/dropdown-menu";
import { Kbd, KbdGroup } from "../src/ui/primitives/kbd";
import {
  Menubar,
  MenubarContent,
  MenubarItem,
  MenubarLabel,
  MenubarMenu,
  MenubarSeparator,
  MenubarShortcut,
  MenubarTrigger,
} from "../src/ui/primitives/menubar";
import { Tooltip, TooltipContent, TooltipTrigger } from "../src/ui/primitives/tooltip";
import { cn, setStateInURL } from "../src/ui/lib/utils";
import { cleanup, click, installDomShims, mount } from "./cov-react-dom";

beforeEach(installDomShims);
afterEach(cleanup);

describe("cn", () => {
  it("merges conflicting tailwind classes in favour of the last and drops falsy values", () => {
    expect(cn("px-2 py-1", false && "hidden", "px-4")).toBe("py-1 px-4");
    expect(cn("text-sm", undefined, null, ["font-bold", { italic: true, underline: false }])).toBe("text-sm font-bold italic");
  });
});

describe("setStateInURL", () => {
  beforeEach(() => {
    window.history.replaceState({}, "", "/page?keep=1");
  });

  it("reads the current query as an object when called with no state", () => {
    expect(setStateInURL()).toEqual({ keep: "1" });
  });

  it("writes params, replacing the history entry by default", () => {
    const replace = vi.spyOn(window.history, "replaceState");
    const push = vi.spyOn(window.history, "pushState");
    expect(setStateInURL({ view: "search", n: "3" })).toEqual({ keep: "1", view: "search", n: "3" });
    expect(window.location.search).toBe("?keep=1&view=search&n=3");
    expect(replace).toHaveBeenCalledTimes(1);
    expect(push).not.toHaveBeenCalled();
    replace.mockRestore();
    push.mockRestore();
  });

  it("pushes a history entry when asked", () => {
    const push = vi.spyOn(window.history, "pushState");
    setStateInURL({ view: "results" }, { addToBrowserHistory: true });
    expect(push).toHaveBeenCalledTimes(1);
    expect(window.location.search).toContain("view=results");
    push.mockRestore();
  });

  it("removes params set to null, undefined or an empty string", () => {
    setStateInURL({ a: "1", b: "2", c: "3" });
    expect(setStateInURL({ a: null, b: undefined, c: "" })).toEqual({ keep: "1" });
    expect(window.location.search).toBe("?keep=1");
  });

  it("keeps empty values when removeNullish is false, but still skips null and undefined", () => {
    setStateInURL({ blank: "" }, { removeNullish: false });
    expect(window.location.search).toContain("blank=");
    setStateInURL({ keep: null }, { removeNullish: false });
    expect(window.location.search).toContain("keep=1");
  });

  it("does nothing when given an empty state object", () => {
    const replace = vi.spyOn(window.history, "replaceState");
    setStateInURL({});
    expect(replace).not.toHaveBeenCalled();
    replace.mockRestore();
  });
});

describe("Button", () => {
  it("renders a button with variant and size classes and merges className", () => {
    const view = mount(
      <Button variant="destructive" size="sm" className="extra" onClick={() => undefined}>
        Delete
      </Button>,
    );
    const el = view.container.querySelector("button")!;
    expect(el.dataset.slot).toBe("button");
    expect(el.textContent).toBe("Delete");
    expect(el.className).toContain("bg-destructive");
    expect(el.className).toContain("h-8");
    expect(el.className).toContain("extra");
  });

  it("renders its child element instead of a button with asChild", () => {
    const view = mount(
      <Button asChild variant="link">
        <a href="/docs">Docs</a>
      </Button>,
    );
    expect(view.container.querySelector("button")).toBeNull();
    const link = view.container.querySelector("a")!;
    expect(link.getAttribute("href")).toBe("/docs");
    expect(link.dataset.slot).toBe("button");
    expect(link.className).toContain("underline-offset-4");
  });

  it("exposes the variant builder", () => {
    expect(buttonVariants({ variant: "ghost", size: "icon" })).toContain("size-9");
  });
});

describe("Kbd", () => {
  it("renders key caps inside a group", () => {
    const view = mount(
      <KbdGroup className="grp">
        <Kbd>Ctrl</Kbd>
        <Kbd className="k">B</Kbd>
      </KbdGroup>,
    );
    const group = view.container.querySelector("[data-slot=kbd-group]")!;
    expect(group.className).toContain("grp");
    const caps = [...group.querySelectorAll("kbd")];
    expect(caps.map((k) => k.textContent)).toEqual(["Ctrl", "B"]);
    expect(caps[1]!.className).toContain("k");
  });
});

describe("Menubar", () => {
  it("opens a menu from its trigger and lists labelled items", () => {
    const onSelect = vi.fn();
    mount(
      <Menubar value="file" aria-label="Editor commands">
        <MenubarMenu value="file">
          <MenubarTrigger>File</MenubarTrigger>
          <MenubarContent>
            <MenubarLabel inset>Section</MenubarLabel>
            <MenubarItem inset onSelect={onSelect}>
              Save
              <MenubarShortcut>Ctrl+S</MenubarShortcut>
            </MenubarItem>
            <MenubarSeparator />
            <MenubarItem disabled>Locked</MenubarItem>
          </MenubarContent>
        </MenubarMenu>
      </Menubar>,
    );
    expect(document.querySelector("[role=menubar]")?.getAttribute("aria-label")).toBe("Editor commands");
    const items = [...document.querySelectorAll("[role=menu] [role=menuitem]")];
    expect(items.map((i) => i.textContent)).toEqual(["SaveCtrl+S", "Locked"]);
    expect(items[0]!.className).toContain("pl-8");
    expect(items[1]!.hasAttribute("data-disabled")).toBe(true);
    expect(document.querySelector("[role=separator]")).not.toBeNull();
    expect(document.body.textContent).toContain("Section");
    expect(document.querySelector("[role=menubar] button")?.textContent).toBe("File");
    expect(document.querySelector("[role=menubar] button")?.getAttribute("aria-expanded")).toBe("true");

    click(items[0]!);
    expect(onSelect).toHaveBeenCalledTimes(1);
  });
});

describe("DropdownMenu", () => {
  it("renders items, checkbox and radio items, labels, shortcuts and separators", () => {
    const onSelect = vi.fn();
    const onChecked = vi.fn();
    const onValue = vi.fn();
    mount(
      <DropdownMenu open>
        <DropdownMenuTrigger>Open</DropdownMenuTrigger>
        <DropdownMenuContent className="content">
          <DropdownMenuLabel inset>Actions</DropdownMenuLabel>
          <DropdownMenuItem inset onSelect={onSelect}>
            Rename
            <DropdownMenuShortcut>F2</DropdownMenuShortcut>
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuCheckboxItem checked onCheckedChange={onChecked}>
            Wrap
          </DropdownMenuCheckboxItem>
          <DropdownMenuRadioGroup value="a" onValueChange={onValue}>
            <DropdownMenuRadioItem value="a">Alpha</DropdownMenuRadioItem>
            <DropdownMenuRadioItem value="b">Beta</DropdownMenuRadioItem>
          </DropdownMenuRadioGroup>
          <DropdownMenuSub>
            <DropdownMenuSubTrigger inset>More</DropdownMenuSubTrigger>
            <DropdownMenuSubContent>
              <DropdownMenuItem>Nested</DropdownMenuItem>
            </DropdownMenuSubContent>
          </DropdownMenuSub>
        </DropdownMenuContent>
      </DropdownMenu>,
    );
    const menu = document.querySelector("[role=menu]")!;
    expect(menu.className).toContain("content");
    expect(menu.textContent).toContain("Actions");
    expect(document.querySelector("[role=menuitem]")?.textContent).toBe("RenameF2");
    expect(document.querySelector("[role=menuitem]")?.className).toContain("pl-8");
    expect(document.querySelector("[role=menuitemcheckbox]")?.getAttribute("aria-checked")).toBe("true");
    const radios = [...document.querySelectorAll("[role=menuitemradio]")];
    expect(radios.map((r) => r.getAttribute("aria-checked"))).toEqual(["true", "false"]);
    expect(document.querySelector("[role=separator]")).not.toBeNull();
    expect(document.body.textContent).toContain("More");

    click(document.querySelector("[role=menuitem]")!);
    expect(onSelect).toHaveBeenCalledTimes(1);
    click(document.querySelector("[role=menuitemcheckbox]")!);
    expect(onChecked).toHaveBeenCalledWith(false);
    click(radios[1]!);
    expect(onValue).toHaveBeenCalledWith("b");
  });
});

describe("Tooltip", () => {
  it("shows the content with an arrow when open", () => {
    mount(
      <Tooltip open>
        <TooltipTrigger>Hover me</TooltipTrigger>
        <TooltipContent className="tip">
          Bold <Kbd>Ctrl+B</Kbd>
        </TooltipContent>
      </Tooltip>,
    );
    const trigger = document.querySelector("[data-slot=tooltip-trigger]")!;
    expect(trigger.textContent).toBe("Hover me");
    const content = document.querySelector("[data-slot=tooltip-content]")!;
    expect(content.className).toContain("tip");
    expect(content.textContent).toContain("Bold");
    expect(content.querySelector("kbd")?.textContent).toBe("Ctrl+B");
  });
});
