# @quiet/table — 数据库（.sqlite 数据表，文档里的 <datatable>）

网格视图照桌面 src/table/ 与 docs/design/DATA_TABLE_V2.md，交互照飞书多维表格；SQLite（rusqlite → sqlite-wasm-rs）只在 Worker 的 quiet_library 里，VFS 建在 fdl_core::vfs 上（crates/core/src/table/sqlite_vfs.rs）。构建 wasm 需要 llvm-ar：`rustup component add llvm-tools`。

## 契约（L6 要接）
- `Backend.table(call, args)`，call 与 agent 面板 `/table/<op>` 相同：load / stamp / is / text / notes / save / create / rewrite / replace。
- args `{path, doc?, base?, from?, to?, body?}` → `{status, body?, stamp?, count?, error?}`。save 带 base stamp，过期回 409。
- L6 的 Worker 里调 `answerTable(call, op, args, resolve)`（`@quiet/table/worker`），它调 wasm 的 `tableCall`；`resolve` 由 L6 把库内相对路径解析成 vfs 路径。playground/worker.ts 是最小示例。

## 包 @quiet/table（webapp/packages/table）
- `install(slots)`：通过 L2 `registerBlock("dataTable")` 注册文档内嵌块（内嵌视图 + 全屏，共用一个 TableFile），pagehide 时 flushAll。
- `TablePage({backend, path, readOnly, onClose})`：独立 `.sqlite` 整页打开（外壳 L5 接）。
- `createFromCsv(backend, path, name, text)`：从 CSV 新建（外壳的「导入 › 从 CSV 新建数据库」调）。
- 保存：改动后 400ms 写回；409 时，结构改了就重读，否则用 base "*" 重试。
- 测试：`npm test`（Node 里两份 wasm 读写、409、回读）、`tests/roundtrip.sh`（桌面 quiet CLI 读回）、`npm run e2e`（Playwright 15 项，最后用 quiet CLI 核对网页写的字节）、`npm run shots`。都要先 `npm run playground`（5192）。

