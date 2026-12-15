/**
 * Host-side registration for the picker's durable settings namespace. The
 * browser plugin body lives in `./client.ts`; this entry is the Node half the
 * dsh Loader mounts when a composition row names this package.
 *
 * The Host settings service builds each entry's browser-facing form from the
 * plugin's exported `Config` schema (volatile fields only), so the durable
 * `dsh-themes` namespace is declared in `./schema.ts` and re-exported here.
 * The entry also opts out of the auto-generated settings presentation,
 * because the picker owns its own General-section row.
 *
 * Declared structurally so the package type-checks without the dsh
 * application tree; at runtime the real host Context satisfies it.
 */

export { Config } from "./schema.ts";

/** The host settings face this entry consumes. */
export interface HostSettingsService {
  /**
   * Register this entry's settings presentation policy.
   * @param policy - `auto: false` hides the auto-generated form; the plugin
   *   owns its settings surface.
   * @param owner - the plugin fiber the policy belongs to.
   * @returns the disposer removing the policy.
   */
  configure(policy: { auto?: boolean }, owner: unknown): () => void;
}

/** The settings-seam child context the optional inject delivers. */
export interface SettingsSeamContext {
  settings: HostSettingsService;
  effect(thunk: () => unknown, label?: string): void;
}

/** The host plugin face the dsh Loader mounts. */
export interface PickerHostContext {
  inject(deps: string[], callback: (ctx: SettingsSeamContext) => void): void;
  /** The plugin fiber handed to the settings presentation policy. */
  fiber: unknown;
}

/**
 * Host plugin body: when a settings service is composed, register the
 * `auto: false` presentation policy for this entry so the auto-generated form
 * stays hidden behind the picker's own row. The re-exported `Config` schema
 * is what makes the durable `dsh-themes` namespace readable and writable.
 */
export function apply(ctx: PickerHostContext): void {
  ctx.inject(["settings"], (settingsCtx) => {
    settingsCtx.effect(
      () => settingsCtx.settings.configure({ auto: false }, ctx.fiber),
      "dsh-themes: settings presentation policy",
    );
  });
}
