import { describe, expect, it } from "vitest";
import type { ThemePreferenceSettings } from "../src/preference.ts";
import { Config } from "../src/schema.ts";

describe("durable schema", () => {
  it("applies the system default to an empty section", () => {
    const section = Config({});
    expect(section.theme.get()).toBe("system");
    expect(Config().theme.get()).toBe("system");
  });

  it("passes a string selection through", () => {
    const section = Config({ theme: "catppuccin" });
    expect(section.theme.get()).toBe("catppuccin");
  });

  it("rejects non-string values and falls back for null", () => {
    expect(() =>
      Config({
        theme: 42 as unknown as string,
      } as unknown as ThemePreferenceSettings),
    ).toThrow();
    // The schemastery default covers nullable input with the fallback.
    const section = Config({
      theme: null as unknown as string,
    } as unknown as ThemePreferenceSettings);
    expect(section.theme.get()).toBe("system");
  });
});
