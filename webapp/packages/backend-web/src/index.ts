// @quiet/backend-web: the browser's `Backend` (docs/design/web-stack.md L6). Start one per page:
//   const backend = new WebBackend({ lang, guides: "/guides/{lang}.bin" });
// Its UI pieces (sign-in, Settings › Sync, pairing, the offline notice) are in "@quiet/backend-web/ui";
// the offline app shell (Service Worker) in "@quiet/backend-web/offline" and its Vite plugin in "/vite".
export { WebBackend } from "./backend";
export type { WebBackendOptions, WebState } from "./backend";
export type { User, Usage, CloudLibrary, Session, SignIn, Deleted, Export, Server } from "./cloud";
export type { Unlock, EngineState, OpenedLib } from "./protocol";
