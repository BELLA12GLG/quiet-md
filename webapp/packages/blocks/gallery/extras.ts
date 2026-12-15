// The gallery's session: the engine's, with what the contract's DocSession doesn't list yet
// (`threads`, from crates/web-core) passed through.
import type { DocSession } from "@quiet/core";
import type { BlocksSession } from "../src/host";

export function withExtras(s: DocSession): BlocksSession {
  return s as BlocksSession;
}
