import { describe, expect, it, vi } from "vitest";
import { themes } from "@dshthemes/core";
import { createPicker } from "../src/picker.ts";
import type {
  PickerConfigForm,
  PickerConfigStatus,
  PickerThemeService,
} from "../src/picker.ts";

/** Build a theme service stub backed by the shipped catalog. */
function makeThemeService(
  overrides: Partial<PickerThemeService> = {},
): PickerThemeService {
  const registered = [...themes];
  const state: {
    preference: string;
    activeId: string;
    activeScheme: "light" | "dark";
    revision: number;
  } = {
    preference: "system",
    activeId: "dark",
    activeScheme: "dark",
    revision: 0,
  };
  return {
    register: vi.fn(() => () => {}),
    getTheme: vi.fn(() => ({
      preference: state.preference,
      active: {
        id: state.activeId,
        colorScheme: state.activeScheme,
        tokens: {},
      },
      themes: registered,
      revision: state.revision,
    })),
    setTheme: vi.fn((id: string) => {
      state.preference = id;
      state.activeId = id === "system" ? "dark" : id;
      const found = registered.find((t) => t.id === id);
      if (found !== undefined) state.activeScheme = found.colorScheme;
      state.revision += 1;
    }),
    ...overrides,
  };
}

/** Build a settings form stub with a mutable durable section. */
function makeForm(
  initial: Record<string, unknown> = {},
  initialStatus: PickerConfigStatus = "ready",
): PickerConfigForm<{ theme?: string }> & {
  change: (
    patch: Record<string, unknown>,
    status?: PickerConfigStatus,
  ) => Promise<boolean>;
} {
  const listeners: Array<() => void> = [];
  let section = initial;
  let status = initialStatus;
  const notify = (): void => {
    for (const listener of listeners) listener();
  };
  return {
    getSnapshot: vi.fn(() => ({
      status,
      value: section as { theme?: string } | undefined,
      writable: true,
    })),
    subscribe: vi.fn((listener: () => void) => {
      listeners.push(listener);
      return () => {
        const index = listeners.indexOf(listener);
        if (index >= 0) listeners.splice(index, 1);
      };
    }),
    set: vi.fn(async (field: string, value: unknown) => {
      status = "ready";
      section = { ...section, [field]: value };
      notify();
      return true;
    }),
    change: async (patch: Record<string, unknown>, next = "ready") => {
      status = next;
      section = { ...section, ...patch };
      notify();
      return true;
    },
  };
}

/** Build a Host `ui-theme` section stub with a mutable preference. */
function makeScheme(initial: string | undefined = undefined): PickerConfigForm<{
  preference?: string;
}> & {
  changePref: (next: string | undefined) => void;
} {
  const listeners: Array<() => void> = [];
  let preference = initial;
  return {
    getSnapshot: vi.fn(() => ({
      status: "ready" as const,
      value: preference === undefined ? undefined : { preference },
      writable: true,
    })),
    subscribe: vi.fn((listener: () => void) => {
      listeners.push(listener);
      return () => {
        const index = listeners.indexOf(listener);
        if (index >= 0) listeners.splice(index, 1);
      };
    }),
    set: vi.fn(async () => true),
    changePref: (next: string | undefined): void => {
      preference = next;
      for (const listener of listeners) listener();
    },
  };
}

const NORD = { id: "nord", colorScheme: "dark" as const };

describe("createPicker durable marker convergence", () => {
  it("adopts a persisted registered third-party marker on ready", () => {
    const theme = makeThemeService();
    const form = makeForm({ theme: "catppuccin" });
    const scheme = makeScheme();

    createPicker(theme, form, scheme);

    expect(theme.setTheme).toHaveBeenCalledWith("catppuccin");
  });

  it("converges on a marker change confirmed by the form", async () => {
    const theme = makeThemeService();
    const form = makeForm({ theme: "system" });
    const scheme = makeScheme();
    const picker = createPicker(theme, form, scheme);
    expect(theme.setTheme).not.toHaveBeenCalled();

    await form.change({ theme: "dracula" });

    expect(theme.setTheme).toHaveBeenCalledWith("dracula");
    picker.dispose();
  });

  it("ignores a marker the registry no longer knows", () => {
    const theme = makeThemeService();
    const form = makeForm({ theme: "gone" });
    const scheme = makeScheme();

    createPicker(theme, form, scheme);

    expect(theme.setTheme).not.toHaveBeenCalled();
  });

  it("ignores the system default marker", () => {
    const theme = makeThemeService();
    const form = makeForm({ theme: "system" });
    const scheme = makeScheme();

    createPicker(theme, form, scheme);

    expect(theme.setTheme).not.toHaveBeenCalled();
  });

  it("waits for a ready section, then converges", async () => {
    const theme = makeThemeService();
    const form = makeForm({}, "loading");
    const scheme = makeScheme();
    const picker = createPicker(theme, form, scheme);
    expect(theme.setTheme).not.toHaveBeenCalled();

    await form.change({ theme: "catppuccin" });

    expect(theme.setTheme).toHaveBeenCalledWith("catppuccin");
    picker.dispose();
  });

  it("ignores a non-string marker", () => {
    const theme = makeThemeService();
    const form = makeForm({ theme: 7 });
    const scheme = makeScheme();

    createPicker(theme, form, scheme);

    expect(theme.setTheme).not.toHaveBeenCalled();
  });
});

describe("createPicker select", () => {
  it("records, switches, and persists a third-party selection", () => {
    const theme = makeThemeService();
    const form = makeForm({ theme: "system" });
    const scheme = makeScheme();
    const picker = createPicker(theme, form, scheme);

    picker.select("catppuccin");

    expect(theme.setTheme).toHaveBeenCalledWith("catppuccin");
    expect(form.set).toHaveBeenCalledWith("theme", "catppuccin");
    picker.dispose();
  });

  it("clears the marker for a built-in selection", () => {
    const theme = makeThemeService();
    const form = makeForm({ theme: "catppuccin" });
    const scheme = makeScheme();
    const picker = createPicker(theme, form, scheme);

    picker.select("light");

    expect(theme.setTheme).toHaveBeenCalledWith("light");
    expect(form.set).toHaveBeenCalledWith("theme", "system");
    picker.dispose();
  });

  it("skips the durable write when the document already agrees", () => {
    const theme = makeThemeService();
    const form = makeForm({ theme: "catppuccin" });
    const scheme = makeScheme();
    const picker = createPicker(theme, form, scheme);

    picker.select("catppuccin");

    expect(theme.setTheme).toHaveBeenCalledWith("catppuccin");
    expect(form.set).not.toHaveBeenCalled();
    picker.dispose();
  });

  it("skips the durable write for a built-in selection with a clear marker", () => {
    const theme = makeThemeService();
    const form = makeForm({ theme: "system" });
    const scheme = makeScheme();
    const picker = createPicker(theme, form, scheme);

    picker.select("dark");

    expect(theme.setTheme).toHaveBeenCalledWith("dark");
    expect(form.set).not.toHaveBeenCalled();
    picker.dispose();
  });
});

describe("createPicker onChange", () => {
  const tick = (): Promise<void> => new Promise((r) => setTimeout(r, 0));

  it("syncs intent on a third-party activation without writing", async () => {
    const theme = makeThemeService();
    const form = makeForm({ theme: "system" });
    const scheme = makeScheme("dark");
    const picker = createPicker(theme, form, scheme);

    picker.onChange({ preference: "catppuccin", active: NORD });
    await tick();

    expect(theme.setTheme).not.toHaveBeenCalled();
    expect(form.set).not.toHaveBeenCalled();
    picker.dispose();
  });

  it("re-asserts the recorded intent after the event dispatch completes", async () => {
    const theme = makeThemeService();
    const form = makeForm({ theme: "catppuccin" });
    const scheme = makeScheme("dark");
    const picker = createPicker(theme, form, scheme);
    // The create-time convergence already switched to the marker; emulate
    // the host adoption copying the persisted section over the live one.
    theme.setTheme("dark");

    picker.onChange({
      preference: "dark",
      active: { id: "dark", colorScheme: "dark" },
    });
    // The dispatch must not see a synchronous undo.
    expect(theme.setTheme).toHaveBeenLastCalledWith("dark");

    await tick();

    expect(theme.setTheme).toHaveBeenLastCalledWith("catppuccin");
    picker.dispose();
  });

  it("skips the undo when the section preference lags a user built-in choice", async () => {
    const theme = makeThemeService();
    const form = makeForm({ theme: "catppuccin" });
    const scheme = makeScheme("light");
    const picker = createPicker(theme, form, scheme);
    theme.setTheme("dark");

    picker.onChange({
      preference: "dark",
      active: { id: "dark", colorScheme: "dark" },
    });
    await tick();

    expect(theme.setTheme).toHaveBeenLastCalledWith("dark");
    picker.dispose();
  });

  it("skips the undo when the recorded intent is the default", async () => {
    const theme = makeThemeService();
    const form = makeForm({ theme: "system" });
    const scheme = makeScheme("dark");
    const picker = createPicker(theme, form, scheme);

    picker.onChange({
      preference: "dark",
      active: { id: "dark", colorScheme: "dark" },
    });
    await tick();

    expect(theme.setTheme).not.toHaveBeenCalled();
    picker.dispose();
  });

  it("skips the undo for an unregistered intent", async () => {
    const theme = makeThemeService();
    const form = makeForm({ theme: "gone" });
    const scheme = makeScheme("dark");
    const picker = createPicker(theme, form, scheme);

    picker.onChange({
      preference: "dark",
      active: { id: "dark", colorScheme: "dark" },
    });
    await tick();

    expect(theme.setTheme).not.toHaveBeenCalled();
    picker.dispose();
  });

  it("skips the undo when the live preference already matches the intent", async () => {
    const theme = makeThemeService();
    const form = makeForm({ theme: "catppuccin" });
    const scheme = makeScheme("dark");
    const picker = createPicker(theme, form, scheme);
    // The create-time convergence already switched to the marker.
    const calls = (theme.setTheme as ReturnType<typeof vi.fn>).mock.calls
      .length;

    picker.onChange({
      preference: "dark",
      active: { id: "dark", colorScheme: "dark" },
    });
    await tick();

    expect((theme.setTheme as ReturnType<typeof vi.fn>).mock.calls.length).toBe(
      calls,
    );
    picker.dispose();
  });

  it("skips the undo after dispose", async () => {
    const theme = makeThemeService();
    const form = makeForm({ theme: "catppuccin" });
    const scheme = makeScheme("dark");
    const picker = createPicker(theme, form, scheme);
    theme.setTheme("dark");

    picker.onChange({
      preference: "dark",
      active: { id: "dark", colorScheme: "dark" },
    });
    picker.dispose();
    await tick();

    expect(theme.setTheme).toHaveBeenLastCalledWith("dark");
  });

  it("skips the undo when the intent cleared before the microtask ran", async () => {
    const theme = makeThemeService();
    const form = makeForm({ theme: "catppuccin" });
    const scheme = makeScheme("dark");
    const picker = createPicker(theme, form, scheme);
    theme.setTheme("light");

    picker.onChange({
      preference: "dark",
      active: { id: "dark", colorScheme: "dark" },
    });
    // The host section yields to a built-in choice before the undo runs.
    scheme.changePref("light");
    await tick();

    expect(theme.setTheme).toHaveBeenLastCalledWith("light");
    picker.dispose();
  });
});

describe("createPicker built-in section subscription", () => {
  it("records the first section value without acting", () => {
    const theme = makeThemeService();
    const form = makeForm({ theme: "catppuccin" });
    const scheme = makeScheme("dark");
    const picker = createPicker(theme, form, scheme);

    // The create-time convergence already switched to the marker.
    expect(theme.setTheme).toHaveBeenCalledWith("catppuccin");
    expect(form.set).not.toHaveBeenCalled();
    picker.dispose();
  });

  it("yields the marker when the section switches to a built-in", () => {
    const theme = makeThemeService();
    const form = makeForm({ theme: "catppuccin" });
    const scheme = makeScheme("light");
    const picker = createPicker(theme, form, scheme);

    scheme.changePref("dark");

    expect(form.set).toHaveBeenCalledWith("theme", "system");
    expect(theme.setTheme).toHaveBeenLastCalledWith("dark");
    // The cleared intent no longer re-asserts a built-in activation.
    picker.onChange({
      preference: "dark",
      active: { id: "dark", colorScheme: "dark" },
    });
    expect(theme.setTheme).toHaveBeenLastCalledWith("dark");
    picker.dispose();
  });

  it("yields the marker when the section switches to system", () => {
    const theme = makeThemeService();
    const form = makeForm({ theme: "catppuccin" });
    const scheme = makeScheme("light");
    const picker = createPicker(theme, form, scheme);

    scheme.changePref("system");

    expect(form.set).toHaveBeenCalledWith("theme", "system");
    picker.dispose();
  });

  it("skips the switch when the live preference already matches the section", () => {
    const theme = makeThemeService();
    const form = makeForm({ theme: "catppuccin" });
    const scheme = makeScheme("light");
    const picker = createPicker(theme, form, scheme);
    // The host row already switched the live preference to the new scheme.
    theme.setTheme("dark");

    scheme.changePref("dark");

    expect(theme.setTheme).toHaveBeenLastCalledWith("dark");
    expect(form.set).toHaveBeenCalledWith("theme", "system");
    picker.dispose();
  });

  it("ignores an unchanged section value", () => {
    const theme = makeThemeService();
    const form = makeForm({ theme: "catppuccin" });
    const scheme = makeScheme("light");
    const picker = createPicker(theme, form, scheme);

    scheme.changePref("light");

    expect(form.set).not.toHaveBeenCalled();
    picker.dispose();
  });

  it("ignores an undefined section value", () => {
    const theme = makeThemeService();
    const form = makeForm({ theme: "catppuccin" });
    const scheme = makeScheme(undefined);
    const picker = createPicker(theme, form, scheme);

    scheme.changePref(undefined);

    expect(form.set).not.toHaveBeenCalled();
    picker.dispose();
  });

  it("ignores a section preference outside the built-in vocabulary", () => {
    const theme = makeThemeService();
    const form = makeForm({ theme: "catppuccin" });
    const scheme = makeScheme("light");
    const picker = createPicker(theme, form, scheme);

    scheme.changePref("nord");

    expect(form.set).not.toHaveBeenCalled();
    picker.dispose();
  });
});

describe("createPicker misc", () => {
  it("delegates restore to the marker convergence", () => {
    const theme = makeThemeService();
    const form = makeForm({ theme: "catppuccin" });
    const scheme = makeScheme();
    const picker = createPicker(theme, form, scheme);
    theme.setTheme("dark");

    picker.restore();

    expect(theme.setTheme).toHaveBeenLastCalledWith("catppuccin");
    picker.dispose();
  });

  it("exposes the current snapshot through getTheme", () => {
    const theme = makeThemeService();
    const form = makeForm();
    const scheme = makeScheme();
    const picker = createPicker(theme, form, scheme);

    const snapshot = picker.getTheme();
    expect(snapshot.preference).toBe("system");
    expect(snapshot.active.id).toBe("dark");
    expect(snapshot.themes.map((t) => t.id)).toEqual(themes.map((t) => t.id));
    picker.dispose();
  });

  it("drops both form subscriptions on dispose", () => {
    const theme = makeThemeService();
    const form = makeForm();
    const scheme = makeScheme();
    const picker = createPicker(theme, form, scheme);

    picker.dispose();

    expect(form.subscribe).toHaveBeenCalledTimes(1);
    expect(scheme.subscribe).toHaveBeenCalledTimes(1);
  });
});
