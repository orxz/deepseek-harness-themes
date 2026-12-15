import { describe, expect, it, vi } from "vitest";
import {
  apply,
  BUILTIN_THEME_NAMESPACE,
  inject,
  SETTINGS_NS,
} from "../src/client.ts";
import type { PickerClientContext } from "../src/client.ts";

/** Build a fake client context capturing every seam the plugin touches. */
function makeCtx() {
  const effect = vi.fn((thunk: () => unknown, _label?: string) => thunk());
  const listeners = new Map<string, Array<(payload: unknown) => void>>();
  const onDispose = vi.fn();
  const on = vi.fn((event: string, listener: (payload: unknown) => void) => {
    const list = listeners.get(event) ?? [];
    list.push(listener);
    listeners.set(event, list);
    return onDispose;
  });
  const emit = (event: string, payload: unknown): void => {
    for (const listener of listeners.get(event) ?? []) listener(payload);
  };

  const themeState = {
    preference: "system",
    activeId: "dark",
    activeScheme: "dark" as "light" | "dark",
  };
  const registered = [
    { id: "catppuccin", colorScheme: "dark" as const, tokens: {} },
    { id: "dracula", colorScheme: "dark" as const, tokens: {} },
  ];
  const getTheme = vi.fn(() => ({
    preference: themeState.preference,
    active: {
      id: themeState.activeId,
      colorScheme: themeState.activeScheme,
      tokens: {},
    },
    themes: registered,
    revision: 0,
  }));
  // The host emits synchronously inside setTheme, exactly like ThemeRuntime.
  const setTheme = vi.fn((id: string) => {
    themeState.preference = id;
    themeState.activeId = id === "system" ? "dark" : id;
    const found = registered.find((t) => t.id === id);
    if (found !== undefined) themeState.activeScheme = found.colorScheme;
    emit("theme/change", {
      preference: themeState.preference,
      active: getTheme().active,
    });
  });
  const register = vi.fn(() => () => {});
  const form = {
    getSnapshot: vi.fn(() => ({
      status: "ready" as const,
      value: undefined as unknown,
      writable: true,
    })),
    subscribe: vi.fn(() => formSubscribeDispose),
    set: vi.fn(async () => true),
  };
  const schemeListeners: Array<() => void> = [];
  const scheme = {
    getSnapshot: vi.fn(() => ({
      status: "ready" as const,
      value: undefined as unknown,
      writable: true,
    })),
    subscribe: vi.fn((listener: () => void) => {
      schemeListeners.push(listener);
      return schemeSubscribeDispose;
    }),
    set: vi.fn(async () => true),
  };
  const schemeSubscribeDispose = vi.fn();
  const formSubscribeDispose = vi.fn();
  const configFormsGet = vi.fn((entryId: string) =>
    entryId === BUILTIN_THEME_NAMESPACE ? scheme : form,
  );
  const slotsInject = vi.fn((_name: string, factory: () => unknown) =>
    factory(),
  );
  const slotsRegister = vi.fn((_entry: unknown, _component: unknown) => ({}));
  const localeRegister = vi.fn();
  const ctx = {
    effect,
    on,
    theme: { register, setTheme, getTheme },
    configForms: { get: configFormsGet },
    slots: { inject: slotsInject, register: slotsRegister },
    locale: { register: localeRegister },
  } as PickerClientContext;
  return {
    ctx,
    effect,
    register,
    setTheme,
    getTheme,
    themeState,
    configFormsGet,
    form,
    scheme,
    schemeListeners,
    slotsInject,
    slotsRegister,
    localeRegister,
    onDispose,
    formSubscribeDispose,
    schemeSubscribeDispose,
    emit,
  };
}

/** Capture the row's injected face from the slot registration. */
function faceOf(slotsRegister: ReturnType<typeof vi.fn>) {
  const entry = slotsRegister.mock.calls[0]?.[0] as {
    inject: (actions: unknown) => { setTheme: (id: string) => void };
  };
  return entry.inject({ sync: () => {} });
}

describe("ui plugin assembly", () => {
  it("declares the seam injections it consumes", () => {
    expect([...inject].sort()).toEqual([
      "configForms",
      "locale",
      "remote",
      "slots",
      "theme",
    ]);
  });

  it("registers all themes through a labelled effect", () => {
    const { ctx, effect, register } = makeCtx();

    apply(ctx);

    expect(
      effect.mock.calls.some(
        (call) => call[1] === "dsh-themes: register themes",
      ),
    ).toBe(true);
    expect(register).toHaveBeenCalled();
  });

  it("reads the marker form and the host built-in section", () => {
    const { ctx, configFormsGet } = makeCtx();

    apply(ctx);

    expect(configFormsGet).toHaveBeenCalledWith("dsh-themes");
    expect(configFormsGet).toHaveBeenCalledWith(BUILTIN_THEME_NAMESPACE);
    expect(BUILTIN_THEME_NAMESPACE).toBe("ui-theme");
  });

  it("registers picker dictionaries through a labelled effect", () => {
    const { ctx, effect, localeRegister } = makeCtx();

    apply(ctx);

    expect(
      effect.mock.calls.some((call) => call[1] === "dsh-themes: picker locale"),
    ).toBe(true);
    expect(localeRegister).toHaveBeenCalledWith(
      SETTINGS_NS,
      expect.objectContaining({ en: expect.anything(), zh: expect.anything() }),
    );
  });

  it("injects the picker row into the settings general item slot", () => {
    const { ctx, slotsInject, slotsRegister } = makeCtx();

    apply(ctx);

    expect(slotsInject).toHaveBeenCalledWith(
      "settings.general.item",
      expect.any(Function),
    );
    expect(slotsRegister).toHaveBeenCalledTimes(1);
    const entry = slotsRegister.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(entry.name).toBe("settings.general.item");
    expect(entry.id).toBe("themes");
    expect(entry.order).toBe(12);
    expect(entry.locale).toBe(SETTINGS_NS);
  });

  it("routes the injected setTheme face to the picker selection", () => {
    const { ctx, setTheme, form, slotsRegister } = makeCtx();

    apply(ctx);

    faceOf(slotsRegister).setTheme("dracula");

    expect(setTheme).toHaveBeenCalledWith("dracula");
    expect(form.set).toHaveBeenCalledWith("theme", "dracula");
  });

  it("clears the durable marker for a built-in picker selection", () => {
    const { ctx, form, slotsRegister } = makeCtx();
    form.getSnapshot = vi.fn(() => ({
      status: "ready" as const,
      value: { theme: "catppuccin" },
      writable: true,
    }));

    apply(ctx);

    faceOf(slotsRegister).setTheme("light");

    expect(form.set).toHaveBeenCalledWith("theme", "system");
  });

  it("converges on the persisted selection at activation", () => {
    const { ctx, form, setTheme } = makeCtx();
    form.getSnapshot = vi.fn(() => ({
      status: "ready" as const,
      value: { theme: "catppuccin" },
      writable: true,
    }));

    apply(ctx);

    expect(setTheme).toHaveBeenCalledWith("catppuccin");
  });

  it("re-asserts the recorded selection when a built-in activation arrives", async () => {
    const { ctx, form, scheme, setTheme, themeState, emit } = makeCtx();
    form.getSnapshot = vi.fn(() => ({
      status: "ready" as const,
      value: { theme: "catppuccin" },
      writable: true,
    }));
    scheme.getSnapshot = vi.fn(() => ({
      status: "ready" as const,
      value: { preference: "dark" },
      writable: true,
    }));

    apply(ctx);
    // The activation converged to catppuccin; emulate the host adoption
    // copying the persisted built-in preference over the live one.
    themeState.preference = "dark";
    themeState.activeId = "dark";
    emit("theme/change", {
      preference: "dark",
      active: { id: "dark", colorScheme: "dark" },
    });

    await new Promise((r) => setTimeout(r, 0));

    expect(setTheme).toHaveBeenLastCalledWith("catppuccin");
  });

  it("leaves an external built-in activation alone when the marker is clear", () => {
    const { ctx, setTheme, emit } = makeCtx();

    apply(ctx);
    emit("theme/change", {
      preference: "dark",
      active: { id: "dark", colorScheme: "dark" },
    });

    expect(setTheme).not.toHaveBeenCalled();
  });

  it("yields the marker when the host section switches built-in", () => {
    const { ctx, form, scheme, schemeListeners } = makeCtx();
    form.getSnapshot = vi.fn(() => ({
      status: "ready" as const,
      value: { theme: "catppuccin" },
      writable: true,
    }));
    scheme.getSnapshot = vi.fn(() => ({
      status: "ready" as const,
      value: { preference: "light" },
      writable: true,
    }));

    apply(ctx);
    scheme.getSnapshot = vi.fn(() => ({
      status: "ready" as const,
      value: { preference: "dark" },
      writable: true,
    }));
    for (const listener of schemeListeners) listener();

    expect(form.set).toHaveBeenCalledWith("theme", "system");
  });

  it("tears the picker lifecycle down through the effect disposer", () => {
    const {
      ctx,
      effect,
      onDispose,
      form,
      formSubscribeDispose,
      schemeSubscribeDispose,
    } = makeCtx();

    apply(ctx);

    // The lifecycle effect is the one returning the picker teardown.
    const lifecycleCall = effect.mock.results.find((result, index) => {
      return (
        effect.mock.calls[index]?.[1] === "dsh-themes: picker lifecycle" &&
        typeof result.value === "function"
      );
    });
    const teardown = lifecycleCall?.value as () => void;
    expect(teardown).toBeTypeOf("function");

    teardown();

    expect(onDispose).toHaveBeenCalledTimes(1);
    expect(formSubscribeDispose).toHaveBeenCalledTimes(1);
    expect(schemeSubscribeDispose).toHaveBeenCalledTimes(1);
    expect(form.set).not.toHaveBeenCalled();
  });
});
