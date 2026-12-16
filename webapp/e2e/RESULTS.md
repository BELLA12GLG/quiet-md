# Quiet Web E2E 测试结果汇总

- 运行时间：2026-12-16T07:00:10.052Z
- 目标地址：https://quiet-web-next-staging.sidashu233.workers.dev
- 用例定义总数：382 条
- 本次执行总实例数：1600（通过 1393，失败 21，跳过/fixme 186）

## 本轮说明（平台会话，2026-12-16）

- 部署：feat 7a5f905d，Worker 95f6ebc6-1fca-44fb-84a2-49c519bf0ef3，入口 index-GnDsd7i5.js；四个 project，2 个 worker。
- 断网看门狗：14:53–14:54 本机网络断了约一分钟，看门狗在 1528/1600 处停掉了这一轮；断线前没有失败用例。剩下的 phone-dark 15–20 在同一部署上补跑（86 条），两段合并成这一份。前一段的跳过原因没有并进来，所以「跳过」一栏不带说明。
- 21 条失败的归类：
  - 18 条是并发或网络慢：page.goto 超时 25s、ERR_CONNECTION、TLS 断开、等待 30s 超时。在同一部署上逐条单独补跑，全部通过：SB-010 BK-025 BK-046 BK-053 SC-005 SC-008 TB-004 TB-012 TB-023 BD-002 BD-003 BD-004 BD-016 BD-020 SR-010 ST-004 SY-011 OF-008。
  - 3 条稳定失败，是真问题：GM-005（desktop-light、desktop-dark、phone-dark）。斜杠菜单在页面底部弹出时，底边超出可视区 1.5px（897.5 > 896，841.5 > 840）。
- 上一轮（feat 519ad8d7）作废：440 条失败里有 435 条是 net::ERR_INTERNET_DISCONNECTED，集中在 09:40–09:50 的本机断网。

## 按 Project 汇总

| Project | 总数 | 通过 | 失败 | 跳过/fixme |
|---|---:|---:|---:|---:|
| desktop-light | 400 | 376 | 1 | 23 |
| desktop-dark | 400 | 372 | 5 | 23 |
| phone-light | 400 | 323 | 7 | 70 |
| phone-dark | 400 | 322 | 8 | 70 |

## 按区域汇总（所有 Project 合计）

| 区域 | 总数 | 通过 | 失败 | 跳过/fixme |
|---|---:|---:|---:|---:|
| 侧栏 | 112 | 79 | 1 | 32 |
| 文件夹页 | 88 | 78 | 0 | 10 |
| 编辑器各类 block | 212 | 207 | 3 | 2 |
| 选区与剪贴板与拖放 | 96 | 82 | 2 | 12 |
| Markdown 快捷输入 | 96 | 96 | 0 | 0 |
| 其他 | 60 | 53 | 3 | 4 |
| 斜杠菜单 | 64 | 64 | 0 | 0 |
| 表格（文档内表格） | 96 | 81 | 3 | 12 |
| 数据库 | 96 | 96 | 0 | 0 |
| 画板 | 88 | 81 | 5 | 2 |
| 评论 | 72 | 70 | 0 | 2 |
| 搜索 | 72 | 61 | 1 | 10 |
| 标签页和分屏 | 72 | 36 | 0 | 36 |
| 版本历史 | 48 | 40 | 0 | 8 |
| 回收站 | 40 | 36 | 0 | 4 |
| 设置 | 104 | 79 | 1 | 24 |
| 同步和 E2EE | 56 | 51 | 1 | 4 |
| 登录 | 32 | 28 | 0 | 4 |
| 导入导出 | 64 | 44 | 0 | 20 |
| 离线 | 32 | 31 | 1 | 0 |

## 失败用例明细（共 21 条执行失败）

| 用例 ID | Project | 区域 | 桌面预期（依据） | 实际错误首行 | 截图 |
|---|---|---|---|---|---|
| SB-010 | phone-light | 侧栏 | 同级目录新增一份副本，正文内容与原文档一致（`src/sidebar.rs:1035; shared-mock/guides/src/zh/08-organize.xml:9`） | TimeoutError: locator.click: Timeout 8000ms exceeded. | `test-results/01-sidebar-侧栏-SB-SB-010-文档行右键「创建副本」复制文档-phone-light/test-failed-1.png` |
| BK-025 | phone-dark | 编辑器各类 block | 渲染 .q-grid 与两个 .q-col，拖动栏缝可改变列宽比例（`shared-mock/guides/src/zh/03-tables.xml:27-32; tools/harness/column_handle.py:1`） | TimeoutError: locator.waitFor: Timeout 30000ms exceeded. | `test-results/03-blocks-编辑器各类-block-BK-B-8b433-rid）：插入两栏、调整栏宽比例、添加栏与清空自动拆栏-phone-dark/test-failed-1.png` |
| BK-053 | phone-dark | 编辑器各类 block |  | TimeoutError: page.goto: Timeout 25000ms exceeded. | - |
| BK-046 | phone-light | 编辑器各类 block | 自动补全计算结果 46（`crates/core/src/editor/core.rs:5659; crates/core/src/editor/calc.rs:123`） | TimeoutError: locator.waitFor: Timeout 30000ms exceeded. | `test-results/03-blocks-编辑器各类-block-BK-BK-046-行内算式自动计算（输入-12-34-自动出结果）-phone-light/test-failed-1.png` |
| SC-005 | phone-light | 选区与剪贴板与拖放 | 先删除最后一个词「gamma」，再删除至行首（`src/editor/keymap.rs:150-156`） | TimeoutError: locator.waitFor: Timeout 30000ms exceeded. | `test-results/04-selection-选区与剪贴板与拖放-SC--87953-删至行首（⌥Backspace-⌘Backspace）-phone-light/test-failed-1.png` |
| SC-008 | phone-dark | 选区与剪贴板与拖放 | 选区保持不变，弹出含剪切、复制、复制为 Markdown、链接、评论等的右键菜单（`crates/core/src/editor/core.rs:4868; src/editor/ctxmenu.rs:195`） | Error: page.goto: net::ERR_CONNECTION_CLOSED at https://quiet-web-next-staging.sidashu233.workers.dev/ | `test-results/04-selection-选区与剪贴板与拖放-SC-SC-008-右键已有选区不取消选区并弹出选区右键菜单-phone-dark/test-failed-1.png` |
| TB-004 | phone-dark | 表格（文档内表格） | 光标保持在第一列并上下换行（`crates/core/src/editor/core.rs:5605`） | Test timeout of 35000ms exceeded. | `test-results/07-doc-table-表格（文档内表格）-TB-TB-004-方向键-↑-↓-在同列跨行移动-phone-dark/test-failed-1.png` |
| TB-012 | phone-dark | 表格（文档内表格） | 单元格渲染对应底色与对齐样式（`crates/core/src/editor/table_ops.rs:692; shared-mock/guides/src/zh/03-tables.xml:15`） | TimeoutError: page.goto: Timeout 25000ms exceeded. | - |
| TB-023 | desktop-dark | 表格（文档内表格） | 2×2 数据完整复制到目标区域（`crates/core/src/editor/core.rs:6140; crates/core/src/editor/table_ops.rs:725`） | TimeoutError: locator.waitFor: Timeout 30000ms exceeded. | `test-results/07-doc-table-表格（文档内表格）-TB-TB-023-多单元格复制粘贴到另一区域-desktop-dark/test-failed-1.png` |
| BD-002 | phone-dark | 画板 | 打开空白 Excalidraw 画板，顶部工具栏显示选择、矩形、菱形、椭圆、箭头、线条、画笔、文字等工具（`shared-mock/guides/src/zh/06-boards.xml:13`） | TimeoutError: locator.waitFor: Timeout 15000ms exceeded. | `test-results/09-board-画板-BD-BD-002-新建独立画板显示工具栏与空白画布-phone-dark/test-failed-1.png` |
| BD-003 | phone-dark | 画板 | 画布上新增一个矩形图形并处于选中态（`src/board/keys.rs:320; shared-mock/guides/src/zh/06-boards.xml:13`） | TimeoutError: page.goto: Timeout 25000ms exceeded. | - |
| BD-004 | phone-light | 画板 | 画布上新增菱形与椭圆元素（`src/board/keys.rs:321; shared-mock/guides/src/zh/06-boards.xml:13`） | TimeoutError: locator.waitFor: Timeout 15000ms exceeded. | `test-results/09-board-画板-BD-BD-004-菱形（D-3）与椭圆（O-4）工具绘制图形-phone-light/test-failed-1.png` |
| BD-016 | desktop-dark | 画板 | 画框包裹元素，橡皮擦划过元素将其删除（`src/board/keys.rs:328; shared-mock/guides/src/zh/06-boards.xml:13`） | TimeoutError: page.goto: Timeout 25000ms exceeded. | `test-results/09-board-画板-BD-BD-016-画框（F）与橡皮擦（E-0）工具-desktop-dark/test-failed-1.png` |
| BD-020 | desktop-dark | 画板 | 刷新后矩形仍存在于画板中（`shared-mock/guides/src/zh/06-boards.xml:12`） | TimeoutError: page.goto: Timeout 25000ms exceeded. | - |
| SR-010 | phone-light | 搜索 | 打开第二条命中文档（`src/search.rs:1`） | TimeoutError: page.goto: Timeout 25000ms exceeded. | `test-results/11-search-搜索-SR-SR-010-搜索结果键盘-↑-↓-切换选中项并用-Enter-打开-phone-light/test-failed-1.png` |
| ST-004 | phone-light | 设置 | 页面根元素主题属性与背景色即时切换为浅色/深色（`src/settings.rs:2304; src/app.rs:256`） | TimeoutError: page.goto: Timeout 25000ms exceeded. | `test-results/15-settings-设置-ST-ST-004-外观-›-明暗模式切换（跟随系统-浅色-深色）与-⌃⌘D-快捷键-phone-light/test-failed-1.png` |
| SY-011 | phone-light | 同步和 E2EE | 密钥安全传输给新设备，同步解密恢复正常（`src/cloud/e2ee.rs:57; src/cloud/ui/e2ee.rs:1`） | Error: apiRequestContext.post: Client network socket disconnected before secure TLS connection was established (ECONNRESET) | `test-results/16-sync-同步和-E2EE-SY-SY-011-E2EE-新设备配对：4-位-SAS-验证码确认与-180-秒超时-phone-light/test-failed-1.png` |
| OF-008 | desktop-dark | 离线 | 断网期间不上传，恢复联网后自动将离线改动同步至 A 端（`webapp/packages/backend-web/test/e2e.mjs:102-115; src/cloud/desktop.rs:48`） | TimeoutError: locator.waitFor: Timeout 30000ms exceeded. | `test-results/19-offline-离线-OF-OF-008-登录态断网编辑后恢复联网自动同步到另一端-desktop-dark/test-failed-1.png` |
| GM-005 | phone-dark | 其他 |  | Error: slash menu (bottom) bottom (841.5) <= 840 | `test-results/20-geometry-弹层几何-GM-GM-005-编辑器斜杠菜单（-）在顶部与底部边缘的几何位置-phone-dark/test-failed-1.png` |
| GM-005 | desktop-light | 其他 |  | Error: slash menu (bottom) bottom (897.5) <= 896 | `test-results/20-geometry-弹层几何-GM-GM-005-编辑器斜杠菜单（-）在顶部与底部边缘的几何位置-desktop-light/test-failed-1.png` |
| GM-005 | desktop-dark | 其他 |  | Error: slash menu (bottom) bottom (897.5) <= 896 | `test-results/20-geometry-弹层几何-GM-GM-005-编辑器斜杠菜单（-）在顶部与底部边缘的几何位置-desktop-dark/test-failed-1.png` |
