/* tslint:disable */
/* eslint-disable */

/**
 * `requester`: the browser's id and this tab's mark, its requests' `Quiet-Device`.
 */
export class QuietSync {
    free(): void;
    [Symbol.dispose](): void;
    /**
     * `{usage, libraries}` or `{error}`.
     */
    account(): string;
    ack(ver: number): void;
    /**
     * A first download's next files, for the script to fetch side by side before the next step
     * (`Worker::ahead`): `{url, headers: [[name, value]], groups: [[sha]]}` (no groups: nothing
     * to fetch ahead) or `{error}`. Each answer goes to `take_ahead`.
     */
    ahead(id: string, room: number): string;
    /**
     * Every file the page should start with: the folders and what goes with them, not the worker's own.
     */
    all(lazy: boolean): Array<any>;
    /**
     * The page's edits: `[{path, ver, bytes, dir, from}]`; `from`: a file the page never read
     * (a picture copied or moved before it was shown), taken from where it is here. All of
     * those are read before any edit goes in (one may remove where another comes from).
     */
    apply(edits: Array<any>): string;
    ask_step(): string;
    /**
     * `{user, usage, libraries, opened}` or `{error}`.
     */
    boot(): string;
    close(id: string): string;
    /**
     * Connects this browser to a server of the person's own with a connection link: `{base}` or
     * `{error}`. Not over an account's copies (signed in, or a session that ended with them
     * here): those go first, by signing out.
     */
    connect(link: string): string;
    /**
     * The folders under `dir` with nothing in them (made in OPFS too, as they are here).
     */
    dirs_under(dir: string): Array<any>;
    file(path: string): any;
    /**
     * Every file under `dir` here, the ones left in OPFS too.
     */
    files_under(dir: string): Array<any>;
    /**
     * The account's libraries (JSON as `/v1/libraries` lists them): folders here of those renamed
     * elsewhere follow (`Worker::follow_names`). `[{id, from, to}]`.
     */
    follow_names(libraries: string): string;
    forget_all(): void;
    history(lib: string, path: string): string;
    /**
     * Where this browser stands on end-to-end encryption (`Worker::keys`): `{state: off | ready |
     * asking, pairing, digits}` or `{error}`; asking, the script calls `ask_step` every few seconds.
     */
    keys(): string;
    /**
     * The ids of the libraries the page lists as folders (`Worker::listed`).
     */
    listed(): string;
    /**
     * `origin`: the page's origin (its `/v1` reaches Quiet's service with the session cookie),
     * unless a server of the person's own is connected (`connect`): then that server, across
     * origins, with the token kept here; `device`: this browser's name in commits (`Chrome on
     * macOS`); `tab`: this tab's own mark, added to the browser's id in its requests and its live
     * feeds, so that another tab of the same browser hears of this one's commits (the service
     * echoes nothing to the device that made one).
     */
    constructor(origin: string, device: string, tab: string);
    /**
     * Opens a library (JSON as `/v1/libraries` lists it): `{opened}` or `{error}`.
     */
    open(library: string): string;
    /**
     * Let in: the encrypted libraries that waited for it open (`Worker::open_waiting`), with the
     * account's list as `account` has it. `[opened]`.
     */
    open_waiting(libraries: string): string;
    opened(): string;
    /**
     * 用恢复码找回: the recovery code, or the recovery password. As `keys`.
     */
    recover(text: string, password: boolean): string;
    remove(id: string): string;
    /**
     * The page renamed library `id`'s folder to `to`, named `name` (`Worker::rename`; the
     * service told, or asked again later): `{from, to}` or `{error}`. The script moves the
     * copy in OPFS (`files_under`, `dirs_under`).
     */
    rename(id: string, to: string, name: string): string;
    states(): string;
    stop_asking(): void;
    /**
     * `{state, retry_in, signed_out, changed, more}`. A first download stops after about `budget` ms
     * (`more`: keep what came, then sync again); meanwhile `progress(state)` hears how it goes,
     * ten times a second at most (JSON, as `states()` has it).
     */
    sync(id: string, edit: boolean, budget: number | null | undefined, progress: Function): string;
    /**
     * What changed since the last call: `{persist: [{path, bytes}], page: [{path, ver, bytes}]}`,
     * every change for OPFS, and those the page should have (`lazy`: as `entry`).
     */
    take(lazy: boolean): object;
    /**
     * An answer of a request `ahead` asked for, kept for the next step: how many files came (-1: a bad answer).
     */
    take_ahead(body: Uint8Array): number;
    /**
     * Folders where libraries open that are none of theirs go (`Worker::tidy`).
     */
    tidy(): void;
    /**
     * What would be lost with the copies here: `[path]` (see `Worker::unsynced`).
     */
    unsynced(): string;
    /**
     * Those files, as a zip to download.
     */
    unsynced_zip(): Uint8Array;
    version(lib: string, sha: string): Uint8Array;
    version_at(lib: string, commit: string, path: string): Uint8Array;
    /**
     * Where the worker syncs: the page's origin, or a server of the person's own.
     */
    readonly base: string;
    /**
     * Where this browser's device id is kept (`fdl_core::store::device`): what signing out
     * leaves, so this browser stays one device in the folders' metadata, as a computer does.
     */
    readonly device_file: string;
    readonly device_id: string;
    readonly device_name: string;
    /**
     * Whether an account was signed in here (its copies, or its name in the page's shell, are here).
     */
    readonly had_account: boolean;
    /**
     * This browser holds device keys: false again once another device removed it (the
     * engine let them go), and the script asks `keys` to ask to be let in again.
     */
    readonly has_keys: boolean;
    /**
     * A server of the person's own is connected (cloud-self-host.md §1.3).
     */
    readonly own: boolean;
    /**
     * The protocol this engine speaks (`api::PROTOCOL`): the live feed's `?protocol=`, as a
     * browser's WebSocket can't send the header; an encrypted library's feed needs 3.
     */
    readonly protocol: number;
    /**
     * The session's token on a server of one's own (the live feed offers it as a subprotocol,
     * the page sends it with its own calls); none for Quiet's service, whose cookie the browser keeps.
     */
    readonly token: string | undefined;
}

/**
 * A file just written to OPFS, `len` bytes: let go of it here (read from there from now on).
 */
export function evict(path: string, len: number): boolean;

/**
 * What IndexedDB kept of this browser's end-to-end keys (`account` → the secret, opened by the
 * script with its key WebCrypto won't export), before the first sync reads them.
 */
export function keychain_seed(account: string, value: string): void;

/**
 * Puts a file kept in OPFS back into memory at start, unnoted, with its time there
 * (`modified`, ms): a sync after a reload knows it unchanged without reading it again.
 */
export function seed(path: string, bytes: Uint8Array, modified?: number | null): void;

/**
 * A big file kept in OPFS, left there (`len` bytes, `modified` ms): read from there when
 * asked for (`quietRead`), never held.
 */
export function seed_backed(path: string, len: number, modified: number): void;

/**
 * A folder kept in OPFS (an empty one would otherwise not come back).
 */
export function seed_dir(path: string): void;

export type InitInput = RequestInfo | URL | Response | BufferSource | WebAssembly.Module;

export interface InitOutput {
    readonly memory: WebAssembly.Memory;
    readonly __wbg_quietsync_free: (a: number, b: number) => void;
    readonly evict: (a: number, b: number, c: number) => number;
    readonly keychain_seed: (a: number, b: number, c: number, d: number) => void;
    readonly quietsync_account: (a: number) => [number, number];
    readonly quietsync_ack: (a: number, b: number) => void;
    readonly quietsync_ahead: (a: number, b: number, c: number, d: number) => [number, number];
    readonly quietsync_all: (a: number, b: number) => any;
    readonly quietsync_apply: (a: number, b: any) => [number, number];
    readonly quietsync_ask_step: (a: number) => [number, number];
    readonly quietsync_base: (a: number) => [number, number];
    readonly quietsync_boot: (a: number) => [number, number];
    readonly quietsync_close: (a: number, b: number, c: number) => [number, number];
    readonly quietsync_connect: (a: number, b: number, c: number) => [number, number];
    readonly quietsync_device_file: (a: number) => [number, number];
    readonly quietsync_device_id: (a: number) => [number, number];
    readonly quietsync_device_name: (a: number) => [number, number];
    readonly quietsync_dirs_under: (a: number, b: number, c: number) => any;
    readonly quietsync_file: (a: number, b: number, c: number) => any;
    readonly quietsync_files_under: (a: number, b: number, c: number) => any;
    readonly quietsync_follow_names: (a: number, b: number, c: number) => [number, number];
    readonly quietsync_forget_all: (a: number) => void;
    readonly quietsync_had_account: (a: number) => number;
    readonly quietsync_has_keys: (a: number) => number;
    readonly quietsync_history: (a: number, b: number, c: number, d: number, e: number) => [number, number];
    readonly quietsync_keys: (a: number) => [number, number];
    readonly quietsync_listed: (a: number) => [number, number];
    readonly quietsync_new: (a: number, b: number, c: number, d: number, e: number, f: number) => [number, number, number];
    readonly quietsync_open: (a: number, b: number, c: number) => [number, number];
    readonly quietsync_open_waiting: (a: number, b: number, c: number) => [number, number];
    readonly quietsync_opened: (a: number) => [number, number];
    readonly quietsync_own: (a: number) => number;
    readonly quietsync_protocol: (a: number) => number;
    readonly quietsync_recover: (a: number, b: number, c: number, d: number) => [number, number];
    readonly quietsync_remove: (a: number, b: number, c: number) => [number, number];
    readonly quietsync_rename: (a: number, b: number, c: number, d: number, e: number, f: number, g: number) => [number, number];
    readonly quietsync_states: (a: number) => [number, number];
    readonly quietsync_stop_asking: (a: number) => void;
    readonly quietsync_sync: (a: number, b: number, c: number, d: number, e: number, f: number, g: any) => [number, number];
    readonly quietsync_take: (a: number, b: number) => any;
    readonly quietsync_take_ahead: (a: number, b: number, c: number) => number;
    readonly quietsync_tidy: (a: number) => void;
    readonly quietsync_token: (a: number) => [number, number];
    readonly quietsync_unsynced: (a: number) => [number, number];
    readonly quietsync_unsynced_zip: (a: number) => any;
    readonly quietsync_version: (a: number, b: number, c: number, d: number, e: number) => [number, number, number];
    readonly quietsync_version_at: (a: number, b: number, c: number, d: number, e: number, f: number, g: number) => [number, number, number];
    readonly seed: (a: number, b: number, c: number, d: number, e: number, f: number) => void;
    readonly seed_backed: (a: number, b: number, c: number, d: number) => void;
    readonly seed_dir: (a: number, b: number) => void;
    readonly __wbindgen_malloc: (a: number, b: number) => number;
    readonly __wbindgen_realloc: (a: number, b: number, c: number, d: number) => number;
    readonly __wbindgen_exn_store: (a: number) => void;
    readonly __externref_table_alloc: () => number;
    readonly __wbindgen_externrefs: WebAssembly.Table;
    readonly __wbindgen_free: (a: number, b: number, c: number) => void;
    readonly __externref_table_dealloc: (a: number) => void;
    readonly __wbindgen_start: () => void;
}

export type SyncInitInput = BufferSource | WebAssembly.Module;

/**
 * Instantiates the given `module`, which can either be bytes or
 * a precompiled `WebAssembly.Module`.
 *
 * @param {{ module: SyncInitInput }} module - Passing `SyncInitInput` directly is deprecated.
 *
 * @returns {InitOutput}
 */
export function initSync(module: { module: SyncInitInput } | SyncInitInput): InitOutput;

/**
 * If `module_or_path` is {RequestInfo} or {URL}, makes a request and
 * for everything else, calls `WebAssembly.instantiate` directly.
 *
 * @param {{ module_or_path: InitInput | Promise<InitInput> }} module_or_path - Passing `InitInput` directly is deprecated.
 *
 * @returns {Promise<InitOutput>}
 */
export default function __wbg_init (module_or_path?: { module_or_path: InitInput | Promise<InitInput> } | InitInput | Promise<InitInput>): Promise<InitOutput>;
