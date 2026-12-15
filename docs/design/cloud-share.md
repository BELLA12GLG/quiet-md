# 设计：分享在线文档链接（服务端位置，2026-12-15）

状态：**只有设计，没建表、没部署**。用户 12-15 定：Web 端全部完成后再开工。产品面见 docs/design/web-stack.md 末节，本文只写服务端怎么放进现有的 API（cloud/api，`/v1`）和 D1，以及阅读页的入口。

## 1. 要满足的

- 默认明文公开：可被搜索引擎收录，链接预览显示标题和摘要。
- 可选端到端加密：钥匙放在链接 `#` 后面，服务器只存密文。
- 内容默认跟着文档更新，也可以冻结在某个版本。
- 可撤销，可设有效期和访问密码。
- 文件夹本身可能是端到端加密的（cloud-e2ee.md）：服务器读不到库里的文件。
- 以后要加可编辑的协作链接。

## 2. 关键决定：分享内容由客户端发布，服务器不从库里取

服务器**不**按路径去库里（Library DO 的 tree）读文档，而是由客户端把分享的那一版内容单独传上来。理由如下：

- 加密文件夹里的文档，服务器本来就读不到，只能由客户端出内容；
- 「端到端加密」的分享要用链接里的钥匙加密，也只能在客户端做；
- 明文分享走同一条路，服务器只有一种逻辑；分享内容和库的提交历史、配额、垃圾回收也互不牵连；
- 撤销就是删掉分享内容，不会碰库里的东西。

「跟随更新」由客户端负责：任何一台登录了这个账号的设备（桌面、网页、手机、插件面板经 `quiet` CLI）保存了一篇有分享的文档后，就把新内容发布上去。设备通过 `GET /v1/shares` 知道哪些文档有分享，结果带 `etag` 缓存。只有同步拉到改动、没有本机编辑的设备不需要重新发布，因为改动方已经发布过了。冻结的分享不再接受新内容（第 4 节）。

发布的内容包括三样：
- 文档的 DocxXML；
- 它引用的图片和附件，按 sha 去重；
- 一份引擎生成的静态 HTML，给爬虫、链接预览和关掉 JS 的读者用。

服务器全程不解析文档。

## 3. D1：两张表（预留迁移 `0008_shares.sql`，现在不建）

```sql
CREATE TABLE shares (
  id TEXT PRIMARY KEY,               -- 链接里的 id：22 位 base62，随机 128 位，不可猜
  user_id TEXT NOT NULL REFERENCES users(id),
  library_id TEXT REFERENCES libraries(id),   -- 来源文件夹；只用于列表和删库时连带撤销
  doc_ref TEXT NOT NULL,             -- 客户端给的文档标识：明文文件夹用文档 id；加密文件夹用 HMAC(文件夹密钥, 文档 id)，服务器看不出是哪篇
  mode TEXT NOT NULL DEFAULT 'plain',         -- 'plain' | 'e2ee'
  perm TEXT NOT NULL DEFAULT 'read',          -- 'read'；以后加 'comment'、'edit'（第 8 节）
  follow INTEGER NOT NULL DEFAULT 1,          -- 1 跟随更新；0 冻结
  rev INTEGER NOT NULL DEFAULT 0,             -- 当前内容版本，每次发布 +1；0 = 还没发布
  title TEXT,                        -- 只有 plain 才存（链接预览、列表）；e2ee 为 NULL
  summary TEXT,                      -- 同上，最多 300 字
  lang TEXT,
  indexable INTEGER NOT NULL DEFAULT 1,       -- 允许收录；e2ee 或设了密码时一律当 0
  password_hash TEXT,                -- PBKDF2-SHA256（WebCrypto，60 万次，带盐）；NULL = 不要密码
  expires_at INTEGER,                -- 毫秒；NULL = 不过期
  revoked_at INTEGER,                -- 撤销时间；撤销后 410，内容已删
  blocked_at INTEGER,                -- 运维下架（举报、滥用）；读者看到「已被下架」
  bytes INTEGER NOT NULL DEFAULT 0,  -- 当前内容大小，计入账号配额
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX shares_user ON shares(user_id);
CREATE UNIQUE INDEX shares_doc ON shares(user_id, doc_ref, perm) WHERE revoked_at IS NULL;  -- 一篇文档同一权限只有一条有效链接

-- 读者解锁密码后拿到的短期凭证（也给以后的协作会话用）
CREATE TABLE share_tickets (
  token_hash TEXT PRIMARY KEY,       -- 只存哈希，和 sessions 一样
  share_id TEXT NOT NULL REFERENCES shares(id),
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL        -- 12 小时
);
```

- 时间一律用毫秒，和 Web 端后端契约一致。
- 浏览量不放 D1，以免每次打开都写库：用 Analytics Engine 按分享 id 记，`GET /v1/shares` 返回近 30 天的汇总。
- 删账号（`DELETE /v1/me`）时连带撤销并删除全部分享。删文件夹时撤销来源是它的分享。导出包里附一份分享列表。
- 自建服务器（cloud-self-host.md）用同一份代码，同样可用。

## 4. R2：分享内容

内容放在现有的 `OBJECTS` 桶里，前缀单独，不和同步对象混放：

```
shares/<id>/<rev>/doc       DocxXML（e2ee：密文）
shares/<id>/<rev>/html      静态 HTML（e2ee：没有这一份）
shares/<id>/a/<sha>         图片和附件（e2ee：密文，sha 是密文的 sha）
```

- 每份内容按 `rev` 存成不可变的对象，旧的 `rev` 保留 10 分钟（给正在读的人），之后删掉。附件按引用计数，没人引用就删。
- 冻结：`follow` 设为 0 时，内容固定在当前 `rev`。要冻结在某个历史版本，客户端先把那一版的内容发布一次，再设 `follow=0`。冻结后 `PUT content` 返回 409 `frozen`。
- 上限：单次发布 32 MB（和 `/v1/objects` 一致）；全部分享计入账号配额。

## 5. API（`api.quiet.md/v1`）

### 5.1 分享者（要登录会话，和现有路由一样鉴权）

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/v1/shares` | 本账号的全部分享 `[{id, url, library_id, doc_ref, mode, perm, follow, rev, title, expires_at, has_password, indexable, views_30d, created_at, updated_at}]`，带 etag |
| POST | `/v1/shares` | `{library_id, doc_ref, mode, follow?, indexable?, expires_at?, password?}` → `{id, url}`。同一篇文档已有有效链接时返回那一条（200，不新建） |
| PATCH | `/v1/shares/:id` | 改 `follow`、`expires_at`、`password`（`null` 表示去掉）、`indexable`。`mode` 不能改：要改就撤销后重新建 |
| DELETE | `/v1/shares/:id` | 撤销：设 `revoked_at`，删 R2 内容，清边缘缓存。之后这个地址返回 410 |
| POST | `/v1/shares/:id/assets/missing` | `{shas}` → 缺的那些 |
| PUT | `/v1/shares/:id/assets/:sha` | 上传一个附件（服务器重算 sha；e2ee 是密文的 sha） |
| PUT | `/v1/shares/:id/content` | 发布新内容。请求体第一行是 JSON 头 `{base, title?, summary?, lang?, assets: [sha]}`，后面按分帧放 `doc`、`html`。`base` 是客户端看到的 `rev`：对不上就返回 409 `stale` 并附当前 `rev`，防止落后的设备覆盖较新的内容；缺附件返回 409 `missing_assets`。成功返回 `{rev}` |

### 5.2 读者（不要登录）

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/v1/s/:id` | `{mode, rev, title, summary, lang, needs_password, expires_at, updated_at}`。已撤销返回 410，过期 410 `expired`，下架 451 |
| POST | `/v1/s/:id/unlock` | `{password}` → `{ticket}`（12 小时）。按 IP 和分享 id 限流（现有的 `LIMITER`），连续错 10 次锁 15 分钟 |
| GET | `/v1/s/:id/:rev/doc`、`/v1/s/:id/:rev/html` | 内容。有密码的要带 `Authorization: Ticket <ticket>`。不要密码的明文分享按 `rev` 不可变，边缘缓存一年 |
| GET | `/v1/s/:id/a/:sha` | 附件，规则同上 |

所有读者路由都带 `X-Robots-Tag`。只有同时满足 `plain`、`indexable=1`、没有密码这三条才允许收录，否则都是 `noindex`。

## 6. 端到端加密的分享

- 客户端生成随机的 256 位钥匙 K，链接是 `…/s/<id>#k=<base64url(K)>`。`#` 后面的部分浏览器不会发给服务器。
- `doc` 和附件都用 AES-256-GCM 加密，每个对象一个随机 nonce，附加数据（AAD）是 `share:<id>:<rev>`（附件用 `share:<id>:a`）。
- 不存标题和摘要：链接预览只显示「Quiet 文档」；不出静态 HTML；一律不收录。
- 加密文件夹里的文档，分享时默认选端到端加密。改选明文时弹窗说明：「这篇文档会以明文存到服务器，任何拿到链接的人都能看到」。
- 丢了链接就丢了钥匙，分享者可以在设置的分享列表里重新复制：K 用账号的文件夹密钥包好，存在客户端那边（同步的元数据里），服务器拿不到 K。

## 7. 阅读页：`/s/<id>` 单独一个入口

- 地址：`https://app.quiet.md/s/<id>`。以后可以加短域名，比如 `quiet.md/s/<id>`，转到同一个地方。
- 由网页 Worker（cloud/web）提供。它是 Vite 的第二个入口 `webapp/apps/web/share.html`，只带只读渲染：packages/editor 和 packages/blocks 的块渲染器以只读方式工作，不加载编辑器、输入层、同步 Worker 和文件库 Worker。这个页面单独打包，目标是压缩后 300 KB 以内，不带引擎 wasm。数学公式、Mermaid 这类块直接用静态 HTML 里预先渲染好的结果。
- 网页 Worker 在返回 HTML 之前通过 service binding 调 `GET /v1/s/:id`，用 HTMLRewriter 写入：
  - `<title>`；
  - Open Graph / Twitter 的标题、摘要、`og:url`；
  - 明文可收录的分享，再写入静态 HTML 正文，搜索引擎和关掉 JS 的读者都能直接看到内容；
  - e2ee 或带密码的分享，只出空壳加「Quiet 文档」。
- 页面在浏览器里加载正文：
  - 明文：取 `/v1/s/:id/:rev/doc` 渲染；
  - 密码：先出密码框，解锁后再取；
  - e2ee：从 `location.hash` 取 K，在浏览器里解密后渲染。
  - 「跟随更新」的分享，页面每 60 秒或回到前台时查一次 `rev`，有新版本就换成新内容。
- 已撤销、已过期、已下架、链接坏了（e2ee 钥匙不对或缺失），各有一个说明页，不暴露文档是否存在过。

## 8. 以后的协作链接（现在只预留位置）

- `perm` 设为 `'edit'`。打开链接的人（登录或匿名）拿到 `share_tickets` 里的凭证，凭它连一个协作会话 DO，比如 `ShareRoom`，按分享 id 分实例。编辑在这个 DO 里汇合，然后由分享者的设备当作外部改动合并进库。也可以由 DO 以「分享:<id>」这台虚拟设备的身份往 Library DO 提交，但这只适用于明文文件夹。
- e2ee 的协作链接：K 同时用来加密协作消息，DO 只转发密文。
- 所以现在的表里先留着 `perm` 列和 `share_tickets` 表，路由前缀 `/v1/s/:id/…` 也留着位置给以后的 `live`（WebSocket）。

## 9. 滥用和运维

- 每个账号最多 1000 条有效分享；发布内容按用户限流。
- 读者页有「举报」入口，写进 `audit`；运维通过 `blocked_at` 下架，下架后返回 451。
- 撤销、过期、下架后，用 Cache API 和按 `rev` 变化的地址让边缘缓存失效。
- 测试：cloud 的 vitest 里加分享的增删改、发布冲突、密码限流和 e2ee 读取；网页端 Playwright 加 `/s/<id>` 的三种模式。

## 10. 开工时的顺序（Web 端完成后）

1. 迁移 `0008_shares.sql`，加 `cloud/api/src/shares.ts` 路由和 vitest；
2. 引擎导出静态 HTML，加只读渲染，加 `share.html` 入口和网页 Worker 的 `/s/*` 路由；
3. 各端加「分享」菜单、侧栏标记、设置里的分享列表；保存后有分享就重新发布；
4. 先部署 staging 冒烟测试，再上正式环境。
