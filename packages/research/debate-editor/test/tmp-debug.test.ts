import { it, expect } from "vite-plus/test";
import { RIBBON_HTML } from "../src/react/ribbon-template.js";
import { RIBBON_BUTTON_INFO } from "../src/editor/ribbon-button-info.js";

it("debug ids", () => {
  const host = document.createElement("div");
  host.innerHTML = RIBBON_HTML;
  const ids = new Set(
    [...host.querySelectorAll<HTMLElement>("#ribbon button:not([role='tab']), #ribbon input, #ribbon select")]
      .map((b) => b.id)
      .filter(Boolean),
  );
  const infoKeys = new Set(Object.keys(RIBBON_BUTTON_INFO));
  expect({ missingFromMarkup: [...infoKeys].filter((k) => !ids.has(k)), missingFromInfo: [...ids].filter((k) => !infoKeys.has(k)) }).toEqual({ missingFromMarkup: [], missingFromInfo: [] });
});
