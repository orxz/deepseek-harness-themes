/**
 * Durable settings schema for the picker's namespace, expressed with
 * `@deepseek-ai/schemastery` (the host's schema library). The Host entry
 * exports it as its `Config`: only `.volatile()` fields are exposed to the
 * browser through the entry's settings form, and the field default keeps the
 * durable document free of the marker until the user picks a third-party
 * theme.
 *
 * Only the Node half imports this module. Schemastery is a host package the
 * dsh installation resolves through the profile's module fallback; the
 * browser module table does not serve it, so pulling this module into the
 * client bundle would fail the plugin load.
 */

import z from "@deepseek-ai/schemastery";
import { DEFAULT_SELECTION, THEME_FIELD } from "./preference.ts";

/**
 * The Host Config schema; also the wire envelope the settings form validates
 * writes against. The default keeps the field optional in the stored document.
 */
export const Config = z.object({
  [THEME_FIELD]: z.string().default(DEFAULT_SELECTION).volatile(),
});
