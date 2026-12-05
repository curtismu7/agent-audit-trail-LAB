// Mutation guard: each vendored shared package keeps all files named by its own pin.
// Change the canonical package, regenerate with its own command, then re-vendor byte for byte.
import { describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const hash = (file) => createHash("sha256").update(fs.readFileSync(file)).digest("hex");
const pins = (dir, name) => fs.readFileSync(path.join(dir, name), "utf8").split("\n").filter((line) => line && !line.startsWith("#")).map((line) => line.trim().split(/\s+/));

describe("vendored final UI package pins", () => {
  it("top-menu matches the carried TopMenu and stylesheet checksums", () => {
    const dir = path.join(process.cwd(), "src", "top-menu");
    expect(pins(dir, "top-menu.sha256").map(([, file]) => file).sort()).toEqual(["TopMenu.jsx", "top-menu.css"]);
    for (const [sum, file] of pins(dir, "top-menu.sha256")) expect(hash(path.join(dir, file)), file).toBe(sum);
  });

  it("floating-dialog matches every carried checksum", () => {
    const dir = path.join(process.cwd(), "src", "floating-dialog");
    const listed = pins(dir, "floating-dialog.sha256");
    expect(listed.map(([, file]) => file).sort()).toEqual(["FloatingDialog.jsx", "floating-dialog.css", "floating-dialog.test.jsx", "geometry.js", "useFloatingPanel.js"]);
    for (const [sum, file] of listed) expect(hash(path.join(dir, file)), file).toBe(sum);
  });

  it("every carried shared CSS checksum matches the re-vendored file", () => {
    for (const [pin, target] of [
      ["top-menu/top-menu.css.sha256", "top-menu/top-menu.css"],
      ["privilege-check/privilege-check.css.sha256", "privilege-check/privilege-check.css"],
    ]) {
      const dir = path.join(process.cwd(), "src");
      const [[sum]] = pins(path.join(dir, path.dirname(pin)), path.basename(pin));
      expect(hash(path.join(dir, target)), target).toBe(sum);
    }
  });

  it("lab-owned CSS meets the final type and side-border rules", () => {
    const css = fs.readFileSync(path.join(process.cwd(), "src", "app.css"), "utf8");
    expect(css.match(/(?:font-size:\s*|font:\s*(?:700\s+)?)12px/g) || []).toEqual([]);
    // Canonical --fs-xs is a 13px floor at every supported root size; smaller lab text is px, not sub-floor rem.
    expect(css.match(/(?:font-size:\s*|font:\s*(?:[67]00\s+)?)0\.(?:[0-7]\d*|8125)rem/g) || []).toEqual([]);
    expect(css.replace(/\/\*\s*ui-pattern: allow S1[^*]*\*\/[^}]*/, "").match(/border-(?:left|right):\s*[2-9]\d*px/g) || []).toEqual([]);
    expect(css).toMatch(/@media \(max-width: 600px\)\s*\{\s*\.shell-bar, \.shell-bar \.top-menu__row \{ flex-wrap: nowrap; \}/);
    // Measured production Chromium checks own the actual compact behavior (scripts/shell-layout.mjs).
    expect(css).toMatch(/@media \(min-width: 900px\)\s*\{\s*\.shell-bar, \.shell-bar \.top-menu__row \{ flex-wrap: nowrap; \}/);
  });

  it("JSON panes and the immutable stylesheet match their carried checksums", () => {
    const components = path.join(process.cwd(), "src", "components");
    for (const [pin, target] of [["JsonPane.sha256", "JsonPane.jsx"], ["JsonPane.css.sha256", "JsonPane.css"]]) {
      const [[sum]] = pins(components, pin);
      expect(hash(path.join(components, target)), target).toBe(sum);
    }
    const pin = path.join(process.cwd(), "..", "scripts", "standalone-ui.sha256");
    const [[sum]] = pins(path.dirname(pin), path.basename(pin));
    expect(hash(path.join(process.cwd(), "src", "styles", "standalone-ui.css"))).toBe(sum);
  });
});
