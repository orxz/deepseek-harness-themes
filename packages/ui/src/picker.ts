import type { ThemeRegistry } from "@dshthemes/core";
import {
  DEFAULT_SELECTION,
  isThemeSelection,
  THEME_FIELD,
} from "./preference.ts";
import type { ThemePreferenceSettings } from "./preference.ts";

/** One theme as the picker renders it (no token payload). */
export interface PickerTheme {
  id: string;
  colorScheme: "light" | "dark";
}

/** Snapshot subset the picker consumes from the host theme service. */
export interface PickerThemeSnapshot {
  preference: string;
  active: PickerTheme;
  themes: readonly PickerTheme[];
  revision: number;
}

/** Payload carried by the host's `theme/change` event. */
export interface ThemeChangePayload {
  preference: string;
  active: PickerTheme;
}

/** The host theme service face the picker consumes (a superset of registration). */
export interface PickerThemeService extends ThemeRegistry {
  getTheme(): PickerThemeSnapshot;
  setTheme(id: string): void;
}

/** Client-side sync status of one Host settings namespace. */
export type PickerConfigStatus = "loading" | "ready" | "unavailable";

/**
 * The durable settings form the picker consumes: a structural mirror of the
 * `ConfigForm` face `@deepseek-ai/dsh-client-ui-settings` publishes through
 * `ctx.configForms.get(entryId)`, narrowed to the namespace reads and writes
 * the picker performs. One form owns one shared write queue per Host entry.
 */
export interface PickerConfigForm<T> {
  getSnapshot(): {
    status: PickerConfigStatus;
    value: T | undefined;
    writable: boolean;
  };
  subscribe(listener: () => void): () => void;
  set(field: string, value: unknown): Promise<boolean>;
}

/** The built-in preference section the picker watches (`ui-theme` namespace). */
export interface PickerBuiltinSection {
  preference?: string;
}

/** One assembled picker instance. */
export interface Picker {
  /** Adopt the persisted third-party selection when it is still registered. */
  restore(): void;
  /**
   * Apply one user selection from the picker row: record the intent
   * synchronously, switch through the host service, and persist the marker.
   * @param id - a registered theme id or a built-in preference.
   */
  select(id: string): void;
  /**
   * Answer one `theme/change` event. A third-party activation syncs the
   * recorded intent; a built-in activation re-asserts the recorded third-party
   * selection unless the intent is the default. The Host settings adoption
   * copies the persisted built-in preference over an unpersisted third-party
   * id whenever the settings mirror refreshes — including the refresh the
   * marker write itself echoes back — so the intent, never the live
   * preference, decides whether the built-in state is a reset to undo.
   * The undo runs in a microtask: the adoption's snapshot and the re-assert
   * travel through the same emit dispatch, and a synchronous undo would let
   * the dispatcher's later listeners paint the discarded snapshot over the
   * restored theme. Only an adoption-shaped event undoes — one whose
   * preference already equals the persisted section, because a user's own
   * built-in choice leaves the section stale until its write lands.
   * @param payload - the event's snapshot subset.
   */
  onChange(payload: ThemeChangePayload): void;
  /** Read the current theme snapshot. */
  getTheme(): PickerThemeSnapshot;
  /** Drop both settings form subscriptions. */
  dispose(): void;
}

const BUILTIN_IDS = new Set(["light", "dark"]);
/** Preference values of the host built-in section (`system` resolves upstream). */
const BUILTIN_PREFERENCES = new Set(["light", "dark", "system"]);

/**
 * Assemble a picker over the host theme service, its own durable marker form,
 * and the Host `ui-theme` section. All reads go through the service snapshot
 * and the two forms; all writes either the service (selection) or the marker
 * form (durability).
 */
export function createPicker(
  theme: PickerThemeService,
  form: PickerConfigForm<ThemePreferenceSettings>,
  scheme: PickerConfigForm<PickerBuiltinSection>,
): Picker {
  /**
   * The synchronously known marker: the picker row's last selection, or the
   * last value the durable form confirmed. The mirror notification loop
   * derives the Host `ui-theme` form (and its adoption) before this plugin's
   * own form, so an event-driven read of the form snapshot can still be one
   * reload stale — the intent mirror closes that race.
   */
  let localMarker: string = DEFAULT_SELECTION;
  /** The last observed built-in preference of the Host section. */
  let lastScheme: string | undefined;
  /** True once dispose ran; a queued undo must not touch a torn-down picker. */
  let disposed = false;

  /** The string marker carried by one durable section, if any. */
  const markerOf = (
    value: ThemePreferenceSettings | undefined,
  ): string | undefined => {
    const marker = value?.theme;
    return isThemeSelection(marker) ? marker : undefined;
  };

  const isThirdParty = (id: string): boolean => !BUILTIN_IDS.has(id);

  const isRegistered = (id: string): boolean =>
    theme.getTheme().themes.some((candidate) => candidate.id === id);

  /** Write the recorded intent when the durable document disagrees. */
  const persist = (): void => {
    if (markerOf(form.getSnapshot().value) === localMarker) return;
    void form.set(THEME_FIELD, localMarker);
  };

  /**
   * Adopt the durable marker once the form is ready, then converge on every
   * confirmed change: another browser's selection lands here, and so does the
   * echo of this picker's own writes.
   */
  const onFormUpdate = (): void => {
    const snapshot = form.getSnapshot();
    if (snapshot.status !== "ready") return;
    const next = markerOf(snapshot.value);
    if (next === undefined) return;
    localMarker = next;
    if (
      isThirdParty(next) &&
      isRegistered(next) &&
      theme.getTheme().preference !== next
    ) {
      theme.setTheme(next);
    }
  };

  /**
   * Answer built-in preference changes of the Host section: the host
   * Appearance row (or another browser) chose a base scheme, so the
   * third-party marker is stale and yields to it.
   */
  const onSchemeUpdate = (): void => {
    const next = scheme.getSnapshot().value?.preference;
    if (typeof next !== "string") return;
    if (lastScheme === undefined) {
      lastScheme = next;
      return;
    }
    if (next === lastScheme) return;
    lastScheme = next;
    if (!BUILTIN_PREFERENCES.has(next)) return;
    localMarker = DEFAULT_SELECTION;
    if (theme.getTheme().preference !== next) theme.setTheme(next);
    persist();
  };

  const unsubForm = form.subscribe(onFormUpdate);
  const unsubScheme = scheme.subscribe(onSchemeUpdate);
  onFormUpdate();
  onSchemeUpdate();

  return {
    getTheme(): PickerThemeSnapshot {
      return theme.getTheme();
    },
    restore(): void {
      onFormUpdate();
    },
    select(id: string): void {
      localMarker = isThirdParty(id) ? id : DEFAULT_SELECTION;
      theme.setTheme(id);
      persist();
    },
    onChange(payload: ThemeChangePayload): void {
      const activeId = payload.active.id;
      if (isThirdParty(activeId)) {
        // An activation of a third-party theme — this picker's selection, a
        // restore, or another browser's — is already the recorded intent.
        localMarker = activeId;
        return;
      }
      // An adoption signature: the preference was copied from the persisted
      // section. A user's own built-in choice diverges from the stale
      // section until its write lands, so it is never undone here.
      if (payload.preference !== scheme.getSnapshot().value?.preference) return;
      queueMicrotask(() => {
        if (
          disposed ||
          localMarker === DEFAULT_SELECTION ||
          !isRegistered(localMarker) ||
          theme.getTheme().preference === localMarker
        ) {
          return;
        }
        theme.setTheme(localMarker);
      });
    },
    dispose(): void {
      disposed = true;
      unsubForm();
      unsubScheme();
    },
  };
}
