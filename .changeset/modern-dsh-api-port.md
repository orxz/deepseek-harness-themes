---
"@dshthemes/core": minor
"@dshthemes/ui": minor
---

Port both packages to the DSH 0.3.x client API. Themes register through the current `ThemeRuntime` (`ctx.theme`); the picker reads and writes its durable third-party selection through the Host config form (`ctx.configForms.get("dsh-themes")`) instead of the removed settings scope, and the host entry declares that namespace as a volatile `Config` schema with an `auto: false` presentation policy. The picker store moves from `@deepseek-ai/dsh-client-runtime` to the statically linked `@deepseek-ai/dsh-client-store`, the settings row registers at order 12 behind the host Appearance and font rows, and both packages declare `engines.dsh ^0.3.0-rc.1`. The picker also treats the durable marker as the source of truth for the selection: when the Host settings adoption drops the live preference, the persisted theme re-asserts itself, so third-party themes survive settings-mirror refreshes (including the echo of the marker write itself).
