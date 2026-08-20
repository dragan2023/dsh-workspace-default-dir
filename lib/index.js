// dsh-workspace-default-dir host plugin.
// On every dsh boot it re-applies the (idempotent) directory-picker patches so a
// dsh upgrade that restored the stock files is healed automatically. Never throws:
// a missing/unexpected install only logs a warning, so dsh always boots.
import { healAll } from "./patches.js";

/** Cordis plugin name. */
export const name = "workspace-default-dir";

/**
* Apply the host plugin: self-heal the picker backends once at boot.
* @param ctx - cordis context (unused; the heal touches files, not services).
*/
export function apply(ctx) {
  try {
    const results = healAll();
    for (const r of results) {
      if (r.status === "patched") console.warn("[workspace-default-dir] patched " + r.file);
      else if (r.status === "mismatch") console.warn("[workspace-default-dir] cannot patch " + r.file + " (dsh version changed?) — run `dsh-workspace-default-dir patch` for details");
    }
  } catch (e) {
    console.warn("[workspace-default-dir] self-heal skipped: " + String(e && e.message || e));
  }
}

export default { name, apply };
