// The browser backend's own UI (docs/design/web-stack.md L6), on @quiet/ui: the sign-in page,
// Settings › Sync, joining the account's encryption, and the shell's sync status.
export { SignIn, signInErrorText } from "./sign-in";
export { SyncSettings, stateText, type Sub as SyncPage, type OpenPath } from "./sync-settings";
export { ConflictsPage, outsideName } from "./sync-conflicts";
export { UnlockCard, recoverErrorText } from "./e2ee";
export { SyncBadge, OfflineNotice, syncText } from "./offline";
export { QrCode } from "./qr";
export { useWebState, useSyncState } from "./hooks";
