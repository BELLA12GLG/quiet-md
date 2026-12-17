# 设计：移除云同步端到端加密（0.2.14）

状态：施工中（2026-12-18），分支 `feat/remove-e2ee`。用户定（2026-12-16，按账号鉴权、对齐飞书云文档；12-18 批准方案「按照你推荐的吧，全部继续推进」）。取代 [cloud-e2ee.md](cloud-e2ee.md)，那份只留作 0.2.8–0.2.13 的格式说明，迁移读旧数据时照它解。

为什么：端到端加密让服务器读不了文件，导出、网页历史、丢了全部设备后的找回、将来的 AI 和搜索都只能在设备上做；恢复码、配对、「允许」把多设备同步变成了要教的事。正式环境 580 个用户里 255 个有加密的库（341 个），绝大多数只是默认开着。

## 1. 用户看到的

- 新版本不再加密，也没有任何加密的设置、配对、恢复码、恢复密码界面。
- 旧版本加密过的文件夹，第一次同步时在本机转成普通的云端文件夹（状态行「正在整理云端文件夹… N%」），历史版本原样保留。之后其他设备照常同步。
- 这台设备拿不到密钥（只在别的设备加入过、系统同步里也没有副本）的文件夹：「需要处理」里一行，说明本机文件完好，入口只有「输入恢复码…」（决定 1）。恢复码只在内存里用一次，不落盘；转完就和普通文件夹一样。网页和 CLI（`quiet sync e2ee recover`）同样。
- 还在用 0.2.13 及更早版本的设备，碰到转过的文件夹收到 426，界面是现成的「请更新 Quiet 后继续同步」（决定 3）。
- 账号下所有文件夹都转完 35 天后，本机的设备密钥、托管在 iCloud 钥匙串 / Google Block Store 的副本、`e2ee/` 目录自动删除（决定 2）。35 天对齐备份过期。

## 2. 迁移（`local::decrypt_folder`）

1. 同步前（`sync_in` 的开头），链接的库还是加密的就先转。需要密钥：设备在设备名单上的本机密钥（`account::unlock`），没有就看托管副本（只读，`Home::unlocked` 的回退），再没有就看这次运行里输过的恢复码（`account::open_held`）。都没有：`Error::Locked`。
2. 从服务器的日志拿全部 commit，从旧到新逐个解开、校验签名，复制成明文 commit：时间、设备、说明照旧，`Commit.migrated_from` 记原来的 sha。内容相同的对象 id 相同，已经上去的不再传。
3. `POST /v1/libraries/:id/decrypt { expect, commits }`：服务器在一个事务里核对 head 仍是 `expect`、新链完整，然后把 head 换成明文链、`enc = 'none'`、写 `decrypted_at`、删 `library_keys`，加密对象交给下一次回收（立即）。
4. 中途断了：进度在 `decrypting.json`，下次接着做。另一台设备同时在转：后到的拿到 `head_moved`，把对方新加的 commit 也复制上再换；对方已经换完则直接用对方的结果（`decrypted_at` 已在，返回 head）。两台设备各自同时有改动：照常的冲突处理，合并或另存，不丢。
5. 本机的同步状态（`State.commit`）指到复制后的对应 commit，转完后的第一次同步不会把全部文件当成改动。

协议：`PROTOCOL = 4`。`decrypted_at` 不空的库拒绝协议 < 4 的写和读密钥（426），只留 `GET /v1/libraries/:id` 让旧版本能显示文件夹。`/v1/keys/*` 和 `E2EE` 变量为还没更新的旧版本保留，新客户端不再调用；`/encrypt` 拒绝已转过的库。

## 3. 代码里留下的

只读解密：`e2ee::{envelope, keys, crypto}`、`e2ee::account` 的 `unlock` / `open_held` / `Unlocked`（只读）、`recovery::RecoveryKey::parse`、`Home::{unlocked, unlock_with_code, keys_no_longer_needed}`、`Escrow::{get, remove}`、`decrypt_folder`。造加密库的函数（setup、recover、new_library、encrypt_folder 等）只在测试和 `e2ee-fixtures` 特性下编译，给迁移测试用。删掉的：配对（spake2）、恢复密码（argon2、zxcvbn）、设备管理、加入请求、扫码（iOS / Android 相机）、全部加密界面和文案。

## 4. 下线条件

满足以下两条后，删除第 3 节全部只读解密代码、`e2ee-fixtures`、服务端 `/v1/keys/*`、`/encrypt`、`E2EE` 变量和 `library_keys` 表：

- 正式环境 `SELECT count(*) FROM libraries WHERE enc != 'none'` 为 0（剩下的长期无人同步的库，届时由用户决定是否只读保留）；
- 同步设备里 0.2.13 及更早版本少于 5%（检查更新的统计）。

## 5. 验收

见 Quiet 文档「Quiet Notes/审核/移除端到端加密方案 · 0.2.14 · 12-18」末尾：staging 上 0.2.13 加密、0.2.14 迁移、中途断网、两台同时、冲突、网页、0.2.13 收到「请更新」。自动化的部分：`local_tests.rs` 的迁移测试、`crates/web-sync` 的恢复码测试、`cloud/test/e2ee.test.ts` 的服务端测试、`crates/core/tests/cloud_decrypt_staging.rs`（对部署的服务跑）。
