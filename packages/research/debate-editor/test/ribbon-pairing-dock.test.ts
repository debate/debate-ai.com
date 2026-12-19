/**
 * Send / Receive pills reclaim into `#ribbon-pairing-dock` on the ribbon
 * strip (not the menu bar).
 */
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { RIBBON_HTML } from "../src/react/ribbon-template.js";
import { installRibbonPairingDock } from "../src/editor/ribbon-pairing-dock.js";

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
});
