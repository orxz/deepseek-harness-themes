import { describe, expect, it, vi } from "vitest";
import {
  apply,
  Config as HostConfig,
  type PickerHostContext,
} from "../src/index.ts";
import { Config } from "../src/schema.ts";

/** Build a fake host context capturing the optional settings seam. */
function makeHostCtx(withSettings = true) {
  const configure = vi.fn(() => () => {});
  const effect = vi.fn((thunk: () => unknown, _label?: string) => thunk());
  const fiber = { id: "dsh-themes" };
  const inject = vi.fn(
    (
      _deps: string[],
      callback: (ctx: {
        settings: { configure: typeof configure };
        effect: typeof effect;
      }) => void,
    ) => {
      if (!withSettings) return;
      callback({ settings: { configure }, effect });
    },
  );
  return {
    ctx: { inject, fiber } as PickerHostContext,
    inject,
    configure,
    effect,
  };
}

describe("host registration", () => {
  it("re-exports the durable Config schema for the settings service", () => {
    expect(HostConfig).toBe(Config);
  });

  it("registers the auto:false presentation policy when settings exist", () => {
    const { ctx, inject, configure, effect } = makeHostCtx();

    apply(ctx);

    expect(inject).toHaveBeenCalledWith(["settings"], expect.any(Function));
    expect(effect).toHaveBeenCalledTimes(1);
    expect(configure).toHaveBeenCalledWith({ auto: false }, ctx.fiber);
  });

  it("skips the policy when no settings service is composed", () => {
    const { ctx, configure } = makeHostCtx(false);

    apply(ctx);

    expect(configure).not.toHaveBeenCalled();
  });
});
