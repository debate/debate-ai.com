/**
 * Send / Receive pills reclaim into `#ribbon-pairing-dock` on the ribbon
 * tab bar, just under the Tools menu.
 */
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { RIBBON_HTML } from "../src/react/ribbon-template.js";
import {
  installRibbonPairingDock,
  pairingDockMarginUnderTools,
} from "../src/editor/ribbon-pairing-dock.js";

vi.mock("../src/editor/ribbon-tooltips.js", () => ({
  registerRibbonTooltip: vi.fn(),
  unregisterRibbonTooltip: vi.fn(),
}));

function pill(cls: string): HTMLElement {
  const root = document.createElement("div");
  root.className = `pmd-pill ${cls}`;
  const bar = document.createElement("div");
  bar.className = "pmd-pill-bar";
  root.appendChild(bar);
  return root;
}

function rect(left: number, width: number, top = 0, height = 24): DOMRect {
  return {
    x: left,
    y: top,
    left,
    top,
    width,
    height,
    right: left + width,
    bottom: top + height,
    toJSON() {
      return {};
    },
  } as DOMRect;
}

describe("ribbon pairing dock", () => {
  let uninstall: (() => void) | undefined;

  afterEach(() => {
    uninstall?.();
    uninstall = undefined;
    document.body.innerHTML = "";
  });

  it("claims Send then Receive from an existing tray", () => {
    const host = document.createElement("div");
    host.innerHTML = RIBBON_HTML;
    document.body.appendChild(host);
    const tray = document.createElement("div");
    tray.className = "pmd-pill-tray";
    tray.append(pill("pmd-receive-pill"), pill("pmd-send-pill"));
    document.body.appendChild(tray);

    uninstall = installRibbonPairingDock();
    const dock = document.getElementById("ribbon-pairing-dock")!;
    expect(dock.closest("#ribbon-tabbar")).not.toBeNull();
    expect([...dock.children].map((c) => c.className)).toEqual([
      "pmd-pill pmd-send-pill",
      "pmd-pill pmd-receive-pill",
    ]);
    expect(tray.children).toHaveLength(0);
  });

  it("waits for a tray created after install and reclaims later pills", async () => {
    const host = document.createElement("div");
    host.innerHTML = RIBBON_HTML;
    document.body.appendChild(host);
    uninstall = installRibbonPairingDock();
    const dock = document.getElementById("ribbon-pairing-dock")!;
    expect(dock.children).toHaveLength(0);

    const tray = document.createElement("div");
    tray.className = "pmd-pill-tray";
    tray.append(pill("pmd-send-pill"));
    document.body.appendChild(tray);
    await Promise.resolve();
    expect([...dock.children].map((c) => c.className)).toEqual(["pmd-pill pmd-send-pill"]);

    tray.appendChild(pill("pmd-receive-pill"));
    await Promise.resolve();
    expect([...dock.children].map((c) => c.className)).toEqual([
      "pmd-pill pmd-send-pill",
      "pmd-pill pmd-receive-pill",
    ]);
  });

  it("returns pills to the tray on uninstall", () => {
    const host = document.createElement("div");
    host.innerHTML = RIBBON_HTML;
    document.body.appendChild(host);
    const tray = document.createElement("div");
    tray.className = "pmd-pill-tray";
    tray.append(pill("pmd-send-pill"), pill("pmd-receive-pill"));
    document.body.appendChild(tray);

    uninstall = installRibbonPairingDock();
    uninstall();
    uninstall = undefined;
    expect([...tray.children].map((c) => c.className).sort()).toEqual([
      "pmd-pill pmd-receive-pill",
      "pmd-pill pmd-send-pill",
    ]);
  });

  it("centers the dock under the Tools trigger and clamps it to the tab bar", () => {
    const dock = document.createElement("div");
    const tools = document.createElement("button");
    const tabbar = document.createElement("div");
    dock.getBoundingClientRect = () => rect(400, 120);
    tools.getBoundingClientRect = () => rect(520, 40);
    tabbar.getBoundingClientRect = () => rect(0, 800);
    // Tools center 540; dock half-width 60 → desired left 480; natural left 400.
    expect(pairingDockMarginUnderTools(dock, tools, tabbar)).toBe(80);

    tools.getBoundingClientRect = () => rect(780, 40);
    // Would overflow the 800-wide bar; clamp to right edge (800-120=680).
    expect(pairingDockMarginUnderTools(dock, tools, tabbar)).toBe(280);
  });

  it("parks the dock under Tools once that menu trigger is on the bar", () => {
    const host = document.createElement("div");
    host.innerHTML = RIBBON_HTML;
    document.body.appendChild(host);
    const menubar = document.createElement("div");
    menubar.className = "dec-menubar";
    const tools = document.createElement("button");
    tools.setAttribute("data-editor-menu", "Tools");
    tools.textContent = "Tools";
    menubar.appendChild(tools);
    document.body.appendChild(menubar);

    const dock = document.getElementById("ribbon-pairing-dock")!;
    const tabbar = document.getElementById("ribbon-tabbar")!;
    dock.getBoundingClientRect = () => rect(300, 100);
    tools.getBoundingClientRect = () => rect(500, 40);
    tabbar.getBoundingClientRect = () => rect(0, 800);

    const tray = document.createElement("div");
    tray.className = "pmd-pill-tray";
    tray.append(pill("pmd-send-pill"), pill("pmd-receive-pill"));
    document.body.appendChild(tray);

    uninstall = installRibbonPairingDock();
    // Tools center 520; dock half 50 → left 470; natural 300 → margin 170.
    expect(dock.style.marginLeft).toBe("170px");
  });
});
