# Quiet Web 端到端用例清单（以桌面版为准）

- 总计：**384** 条（Web 适用 367 条，Web 不适用 17 条）
- 自动化状态：可自动化 346 条，`test.fixme` 21 条，`test.skip` 17 条

## 各区域统计

| 区域 | 总数 | 可自动化 | fixme | 不适用 (skip) |
|---|---:|---:|---:|---:|
| 侧栏 | 28 | 24 | 0 | 4 |
| 文件夹页 | 22 | 22 | 0 | 0 |
| 编辑器各类 block | 52 | 52 | 0 | 0 |
| 选区与剪贴板与拖放 | 24 | 23 | 1 | 0 |
| Markdown 快捷输入 | 24 | 24 | 0 | 0 |
| 斜杠菜单 | 16 | 16 | 0 | 0 |
| 表格（文档内表格） | 24 | 24 | 0 | 0 |
| 数据库 | 24 | 24 | 0 | 0 |
| 画板 | 22 | 22 | 0 | 0 |
| 评论 | 18 | 18 | 0 | 0 |
| 搜索 | 18 | 17 | 0 | 1 |
| 标签页和分屏 | 18 | 17 | 0 | 1 |
| 版本历史 | 12 | 11 | 0 | 1 |
| 回收站 | 10 | 10 | 0 | 0 |
| 设置 | 26 | 21 | 0 | 5 |
| 同步和 E2EE | 14 | 3 | 10 | 1 |
| 登录 | 8 | 2 | 6 | 0 |
| 导入导出 | 16 | 9 | 3 | 4 |
| 离线 | 8 | 7 | 1 | 0 |

## 侧栏（28 条）

| ID | 标题 | 步骤 | 预期结果（桌面为准） | 桌面依据 | Web 适用 |
|---|---|---|---|---|---|
| SB-001 | 首次打开自动加载中文「Quiet 指南」示例库并展开 | 使用全新浏览器上下文打开首页，等待页面加载完成 | 侧栏显示顶层文件夹「Quiet 指南」且默认展开，列表可见「欢迎使用 Quiet」等示例文档 | `tools/harness/sidebar_open.py:1; shared-mock/guides/src/zh/01-welcome.xml:7` | 是 |
| SB-002 | 点击侧栏文档行打开对应文档并高亮当前行 | 点击侧栏中的「欢迎使用 Quiet」 | 右侧内容区挂载编辑器并显示「欢迎使用 Quiet」标题与正文，URL 变为 /d/...，侧栏该行呈选中态 | `shared-mock/guides/src/zh/01-welcome.xml:7; src/sidebar.rs:962` | 是 |
| SB-003 | 快捷键 ⌘⌥B / ⌘\ 收起与展开侧栏 | 按 ⌘⌥B（或点击收起侧栏按钮），再按 ⌘⌥B | 首次按收起侧栏，内容区占满宽度；再次按重新展开侧栏 | `src/app.rs:223; shared-mock/guides/src/zh/10-personalize.xml:10` | 是 |
| SB-004 | 侧栏收起状态刷新后保持记住 | 收起侧栏后刷新页面 | 刷新后侧栏仍保持收起状态 | `tools/harness/sidebar_remembered.py:1` | 是 |
| SB-005 | 拖动侧栏右边缘调整侧栏宽度 | 按住侧栏右边缘分隔条向右拖动 80px 后松开 | 侧栏宽度随之增大并保持在新宽度 | `shared-mock/guides/src/zh/01-welcome.xml:7` | 是 |
| SB-006 | 点击侧栏顶部「新建文件夹」创建文件夹并内联命名 | 点击侧栏「新建文件夹」按钮，输入「测试目录」并按 Enter | 侧栏中出现名为「测试目录」的新文件夹 | `src/sidebar.rs:962; shared-mock/guides/src/zh/08-organize.xml:5` | 是 |
| SB-007 | 点击文件夹行折叠箭头仅折叠/展开而不跳转 | 点击已展开文件夹的折叠箭头 | 子项收起或展开，不切换当前打开的文档 | `shared-mock/guides/src/zh/08-organize.xml:5` | 是 |
| SB-008 | 文档行右键「重命名」修改标题 | 右键新建的文档 -> 点击「重命名」-> 输入「侧栏改名」并按 Enter | 侧栏显示「侧栏改名」，打开后文档标题同步为「侧栏改名」 | `src/sidebar.rs:1140; tools/harness/optimistic_rename.py:69` | 是 |
| SB-009 | 重命名按 Esc 取消保留原名 | 右键文档 -> 「重命名」-> 输入「不保存名」-> 按 Esc | 退出重命名输入框，文档保持原名不变 | `shared-mock/guides/src/zh/08-organize.xml:9` | 是 |
| SB-010 | 文档行右键「创建副本」复制文档 | 右键某文档 -> 点击「创建副本」 | 同级目录新增一份副本，正文内容与原文档一致 | `src/sidebar.rs:1035; shared-mock/guides/src/zh/08-organize.xml:9` | 是 |
| SB-011 | 文档行右键「置顶」与「取消置顶」 | 右键「欢迎使用 Quiet」-> 点击「置顶」；再对置顶项右键「取消置顶」 | 置顶后出现在侧栏顶部置顶区；取消置顶后从置顶区移除 | `src/sidebar.rs:1070; tools/harness/pins_order.py:98` | 是 |
| SB-012 | 文件夹置顶后在置顶区显示文件夹图标并可打开 | 新建文件夹并右键「置顶」，点击置顶区中的该文件夹 | 置顶区显示文件夹图标，点击打开该文件夹页 | `tools/harness/pin_folder.py:1; src/folders.rs:500` | 是 |
| SB-013 | 文档行右键「删除」移入回收站 | 新建文档后右键 -> 「删除」-> 确认对话框点确定 | 侧栏树中该文档消失，移入回收站 | `src/sidebar.rs:1145; shared-mock/guides/src/zh/08-organize.xml:9` | 是 |
| SB-014 | 文档行右键「移动到」将文档移入子文件夹 | 新建文件夹「目标夹」与文档「待移动」-> 右键「待移动」-> 「移动到」-> 选择「目标夹」 | 「待移动」出现在「目标夹」下，原位置移除 | `src/sidebar.rs:1045; shared-mock/guides/src/zh/08-organize.xml:9` | 是 |
| SB-015 | 文档行右键「新建子文档」创建层级子文档 | 右键文档 -> 点击「新建子文档」 | 该文档左侧出现展开箭头，其下新增子文档并自动打开 | `src/sidebar.rs:1017; shared-mock/guides/src/zh/08-organize.xml:6` | 是 |
| SB-016 | 文档行右键「转换为 Markdown」与「转换为 Quiet 文档」 | 新建富文本文档 -> 右键「转换为 Markdown」-> 确认；再右键「转换为 Quiet 文档」 | 文档成功在富文本与 Markdown 格式间转换，标题和内容保留 | `src/sidebar.rs:1120; shared-mock/guides/src/zh/05-markdown.xml:26` | 是 |
| SB-017 | 文档行右键「存为模板」并从模板新建 | 新建含 {{title}} 与 {{date}} 的文档 -> 右键「存为模板」-> 点击「新建」›「从模板新建」选择该模板 | 自动出现「模板」文件夹；从模板新建的文档已替换占位符为标题和当天日期 | `src/templates.rs:37; tools/harness/templates_menu.py:23` | 是 |
| SB-018 | 侧栏键盘导航（↑/↓/←/→/Enter/F2） | 聚焦侧栏树，按 ↓ 移动选中行，按 Enter 打开，按 F2 进入重命名 | 焦点行随方向键移动，Enter 打开对应页，F2 触发内联重命名 | `src/tree_keys.rs:12-94` | 是 |
| SB-019 | ⌘⇧B 在侧栏中定位当前打开的文档 | 打开折叠文件夹内的文档，折叠其父文件夹后按 ⌘⇧B | 自动展开父文件夹并高亮滚动到当前文档行 | `src/app.rs:224; shared-mock/guides/src/zh/08-organize.xml:5` | 是 |
| SB-020 | 侧栏拖拽调整同级文档顺序（手动排序） | 拖动侧栏中一个文档到另一文档上方释放 | 文档顺序更新并在刷新后保持 | `tools/harness/manual_order.py:137; src/sidebar_drag.rs:1097` | 是 |
| SB-021 | 编辑器中修改标题时侧栏标题实时跟随 | 打开「欢迎使用 Quiet」，在文档标题开头输入「前缀」 | 无需手动保存，侧栏对应行标题实时变为「前缀欢迎使用 Quiet」 | `tools/harness/optimistic_rename.py:69; src/tree_writes.rs:1` | 是 |
| SB-022 | 移动端抽屉式侧栏打开与选择文档后自动关闭 | 在手机宽度（390×844）下点击左上角打开侧栏按钮，再点击「欢迎使用 Quiet」 | 抽屉滑出显示文档树；点击文档后自动收起抽屉并打开文档 | `shared-mock/guides/src/zh/01-welcome.xml:7; webapp/apps/web/src/shell/dev/e2e.mjs:115` | 是 |
| SB-023 | 侧栏「在访达中显示」 | 右键文档或文件夹 -> 点击「在访达中显示」 | 在系统文件管理器中选中该文件 | `src/sidebar.rs:1055; src/folders.rs:495` | 否（Web 端运行在浏览器 OPFS 沙箱中，无系统文件管理器） |
| SB-024 | 侧栏「复制路径 / 复制相对路径」（⌘⌥⇧C / ⌘⌥⇧R） | 右键文档 -> 点击「复制路径」或按 ⌘⌥⇧C | 将本地磁盘绝对路径写入剪贴板 | `src/copy_path.rs:11; src/app.rs:225` | 否（桌面版已明确在 wasm 隐藏复制磁盘路径（src/app.rs:225）） |
| SB-025 | 侧栏「在新窗口中打开」 | 右键文档或文件夹 -> 点击「在新窗口中打开」 | 打开新的原生桌面窗口并继承主窗口尺寸和侧栏状态 | `src/sidebar.rs:1030; tools/harness/new_window.py:1` | 否（桌面版原生多窗口管理在 Web 端不适用（src/docmenu.rs:436）） |
| SB-026 | 侧栏「添加文件夹」（⌘⇧O）原位打开本地磁盘目录 | 点击「添加文件夹」选择本机任意磁盘目录 | 将该本地目录作为顶层文件夹加入侧栏并原位读写 | `src/app.rs:222; shared-mock/guides/src/zh/09-data.xml:11` | 否（依赖桌面原生文件系统原位挂载，浏览器沙箱无法直接挂载任意磁盘目录） |
| SB-027 | 文档「…」›「视图」›「显示引用列表」隐藏、不再提示、再显示 | 打开文档 -> 「…」›「视图」› 点「显示引用列表」-> 确认隐藏 -> 刷新 -> 再点一次确认显示 -> 勾「不再提示」隐藏 -> 显示后再隐藏 | 隐藏和显示都先确认；隐藏可勾「不再提示」，之后隐藏不再询问；状态存在页面 meta，刷新后保留 | `src/app.rs:2300; src/docmenu.rs:401; src/trash.rs:646` | 是 |
| SB-028 | 地址里的页面已不在库中时打开它的顶层文件夹页 | 打开一个已被删除或不存在的文档地址 | 不显示「无法打开这篇文档」，改开该顶层文件夹页（恢复的标签页同样丢弃已不在的页面） | `src/tabs.rs restore_tabs` | 是 |

## 文件夹页（22 条）

| ID | 标题 | 步骤 | 预期结果（桌面为准） | 桌面依据 | Web 适用 |
|---|---|---|---|---|---|
| FL-001 | 点击顶层或子文件夹打开文件夹页并展示卡片网格 | 点击侧栏中的「Quiet 指南」顶层文件夹 | 主区域显示文件夹页，顶部有面包屑/新建/显示/搜索/更多按钮，内容区以网格展示文档卡片 | `shared-mock/guides/src/zh/08-organize.xml:4; src/folder_page.rs:1` | 是 |
| FL-002 | 点击文档卡片打开对应文档 | 在文件夹页网格视图中点击「欢迎使用 Quiet」卡片 | 进入该文档编辑页，URL 变为 /d/... | `shared-mock/guides/src/zh/08-organize.xml:4; src/folder_page.rs:1` | 是 |
| FL-003 | 视图切换：网格视图与列表视图切换 | 点击文件夹页顶栏「显示」-> 选择「列表」；再切回「网格」 | 列表视图以行显示标题、修改/创建时间等列；切回网格恢复卡片缩略图 | `src/folder_header.rs:95; shared-mock/guides/src/zh/08-organize.xml:4` | 是 |
| FL-004 | 视图切换：表格视图（文件夹作为数据表） | 点击文件夹页「显示」-> 选择「表格」 | 以表格形式列出文件夹内各页面及其属性列 | `src/folder_header.rs:105; crates/core/src/table/folder.rs:468` | 是 |
| FL-005 | 视图切换：瀑布流视图（Masonry） | 点击文件夹页「显示」-> 选择「瀑布流」 | 按卡片纵横比多列瀑布流排布图片与页面 | `src/masonry/mod.rs:1; shared-mock/guides/src/zh/08-organize.xml:4` | 是 |
| FL-006 | 排序方式：按标题自然排序（数字顺序且不区分大小写） | 新建文档「第10章」「第2章」「第1章」，在「显示」中选择按「标题」升序排序 | 排序结果为 第1章 -> 第2章 -> 第10章，而非字典序 1/10/2 | `tools/harness/sort_names.py:28; shared-mock/guides/src/zh/08-organize.xml:4` | 是 |
| FL-007 | 排序方向：升序与降序切换 | 在「显示」中按标题排序，先选升序再切换降序 | 卡片列表顺序完全反转 | `src/folder_header.rs:140; shared-mock/guides/src/zh/08-organize.xml:4` | 是 |
| FL-008 | 排序选项：「文件夹优先」开关 | 新建一个以「z」开头的文件夹，在「显示」中开启和关闭「文件夹优先」 | 开启时子文件夹排在所有文档之前；关闭时与文档混排 | `src/folder_page.rs:1641; shared-mock/guides/src/zh/08-organize.xml:4` | 是 |
| FL-009 | 排序方式：按修改时间 / 创建时间 / 最近访问排序 | 在「显示」菜单中依次选择按修改时间、创建时间、最近访问排序 | 排序项正确勾选且卡片顺序按对应时间戳排列 | `src/folder_header.rs:130; tools/harness/sort_stable.py:58` | 是 |
| FL-010 | 单个文件夹独立排序设置（仅此文件夹） | 新建子文件夹，在其中设置「仅此文件夹」按标题降序，切回父文件夹检查 | 子文件夹使用独立排序，父文件夹仍保持全局排序 | `tools/harness/folder_sort.py:93; src/folder_page.rs:992` | 是 |
| FL-011 | 文件夹页顶栏「+」菜单新建富文本文档 | 在文件夹页点击顶栏「+」-> 选择「文档」 | 在当前文件夹新建空文档并自动打开编辑器 | `src/folders.rs:190; tools/harness/create_menu_stable.py:1` | 是 |
| FL-012 | 文件夹页顶栏「+」菜单新建 Markdown 文档 | 在文件夹页点击顶栏「+」-> 选择「Markdown」 | 新建 .md 文档并打开，隐藏不支持 Markdown 的富文本选项 | `src/folders.rs:205; shared-mock/guides/src/zh/05-markdown.xml:2` | 是 |
| FL-013 | 文件夹页顶栏「+」菜单新建画板 | 在文件夹页点击顶栏「+」-> 选择「画板」 | 新建独立 .excalidraw 画板并打开画板视图 | `src/folders.rs:212; shared-mock/guides/src/zh/06-boards.xml:2` | 是 |
| FL-014 | 文件夹页顶栏「+」菜单新建数据库 | 在文件夹页点击顶栏「+」-> 选择「数据库」 | 新建独立 .sqlite 数据库并打开表格视图 | `src/folders.rs:218; shared-mock/guides/src/zh/07-data-tables.xml:2` | 是 |
| FL-015 | 文件夹页顶栏「+」菜单新建子文件夹 | 在文件夹页点击顶栏「+」-> 选择「文件夹」 | 当前文件夹内新增子文件夹卡片 | `src/folders.rs:224` | 是 |
| FL-016 | 卡片右键菜单：重命名、副本、置顶、删除 | 右键文件夹页中的新建文档卡片，检查菜单项并执行删除 | 菜单包含重命名、创建副本、置顶、移动到、删除等项，删除后卡片消失 | `src/sidebar.rs:1017; shared-mock/guides/src/zh/08-organize.xml:9` | 是 |
| FL-017 | 批量管理：多选文档卡片并批量删除 | 新建两篇文档 -> 文件夹页「…」›「批量管理」-> 勾选两篇 -> 点击批量删除并确认 | 两篇文档同时被移入回收站，按 Esc 可退出批量模式 | `tools/harness/batch_folders.py:74; shared-mock/guides/src/zh/08-organize.xml:13` | 是 |
| FL-018 | 网格视图拖动卡片到子文件夹卡片内移动文档 | 新建子文件夹和文档，在网格视图拖动文档卡片到子文件夹卡片上释放 | 文档移入该子文件夹 | `tools/harness/manual_order.py:114; src/folder_card.rs:1` | 是 |
| FL-019 | 顶栏面包屑导航返回上级文件夹与浏览器前进/后退 | 进入子文件夹 -> 打开文档 -> 点击面包屑中的文件夹名 -> 使用浏览器后退/前进 | 面包屑正确跳回对应文件夹，前进/后退在文件夹页和文档页间切换 | `src/folders.rs:517; shared-mock/guides/src/zh/08-organize.xml:15` | 是 |
| FL-020 | 键盘导航文件夹页卡片（方向键 + Enter 打开） | 聚焦文件夹页卡片区，按方向键移动光标并按 Enter | 焦点框在卡片间按行列移动，Enter 打开光标所在文档 | `src/page_keys.rs:25-88` | 是 |
| FL-021 | 文件夹页顶栏「…」›「图片与附件」查看全部与未使用资源 | 在顶层文件夹页点击「…」-> 选择「图片与附件」 | 弹出资源管理窗口，可切换全部/未使用资源并清理 | `tools/harness/assets_page.py:1; src/local_folders.rs:370` | 是 |
| FL-022 | 卡片缩略图预览文档正文、封面与数据表微缩网格 | 在「Quiet 指南」网格视图查看带正文、封面和数据库示例的卡片 | 卡片显示正文预览、封面图或数据表缩略图 | `docs/ARCHITECTURE.md:108; shared-mock/guides/src/zh/04-media.xml:18` | 是 |

## 编辑器各类 block（52 条）

| ID | 标题 | 步骤 | 预期结果（桌面为准） | 桌面依据 | Web 适用 |
|---|---|---|---|---|---|
| BK-001 | 文档标题编辑与 Enter 跳至正文首段 | 新建文档，在标题区输入「新标题测试」，按 Enter 后输入「首段正文」 | 标题保存为「新标题测试」，光标落入正文第一段并输入「首段正文」 | `src/editor/view.rs:1; crates/core/src/editor/core.rs:5357` | 是 |
| BK-002 | 段落输入、Enter 分段、Shift+Enter 软换行、Backspace 合并 | 输入「第一行」，Shift+Enter 输入「软换行」，Enter 输入「第二段」，行首 Backspace | Shift+Enter 在同段内换行，Enter 创建新段落，行首 Backspace 将两段合并 | `crates/core/src/editor/core.rs:5402; shared-mock/guides/src/zh/02-writing.xml:40` | 是 |
| BK-003 | 撤销与重做（⌘Z / ⌘⇧Z / ⌘Y） | 在段落输入「第一段内容」，停顿后按 Enter 输入「第二段」，按 ⌘Z 再按 ⌘⇧Z | ⌘Z 撤销上一步编辑，⌘⇧Z 恢复被撤销的内容 | `src/editor/keymap.rs:175; shared-mock/guides/src/zh/02-writing.xml:82` | 是 |
| BK-004 | 段落对齐：左对齐 / 居中 / 右对齐（⌘⇧L / ⌘⇧E / ⌘⇧R） | 选中段落分别按 ⌘⇧E、⌘⇧R、⌘⇧L | 段落样式依次切换为居中、右对齐、左对齐 | `src/editor/keymap.rs:208; shared-mock/guides/src/zh/02-writing.xml:41` | 是 |
| BK-005 | 段落嵌套缩进与取消缩进（Tab / Shift+Tab） | 输入两段文字，在第二段按 Tab，再按 Shift+Tab | Tab 将第二段缩进为第一段子块，Shift+Tab 恢复同级 | `crates/core/src/editor/core.rs:6014; shared-mock/guides/src/zh/02-writing.xml:42` | 是 |
| BK-006 | 行内格式快捷键：粗体 ⌘B、斜体 ⌘I、下划线 ⌘U、删除线 ⌘⇧X、行内代码 ⌘⌃C | 输入「样式测试」并全选，依次应用 ⌘B、⌘I、⌘U、⌘⇧X、⌘⌃C | 文字分别叠加粗体、斜体、下划线、删除线与行内代码样式，再次按可取消 | `src/editor/keymap.rs:177-185; shared-mock/guides/src/zh/02-writing.xml:20` | 是 |
| BK-007 | 浮动格式工具栏：选区文字设置字体颜色与高亮背景 | 输入并选中「彩色文字」，在浮动工具栏点 A 颜色按钮，选择红色文字与黄色高亮 | 文字呈现红色与黄色高亮背景，点「恢复默认」后清除 | `shared-mock/guides/src/zh/02-writing.xml:32-37; src/editor/overlays.rs:1755` | 是 |
| BK-008 | 行内链接：⌘K 插入带文字的超链接与悬停编辑/移除 | 选中「官网」，按 ⌘K 输入 https://quiet.md 并确认 | 文字变为可点击超链接，悬停可编辑/复制/移除链接 | `src/editor/keymap.rs:186; shared-mock/guides/src/zh/02-writing.xml:38` | 是 |
| BK-009 | 输入 URL 后按空格自动识别为超链接 | 在段落输入 https://quiet.md 后按空格 | URL 自动转换为可点击的超链接节点 | `crates/core/src/editor/core.rs:5628; shared-mock/guides/src/zh/02-writing.xml:38` | 是 |
| BK-010 | 九级标题快捷键（⌘⌥1 ~ ⌘⌥9）与还原正文（⌘⌥0） | 在段落分别按 ⌘⌥1、⌘⌥2、⌘⌥3、⌘⌥6、⌘⌥0 | 块类型依次变为 H1、H2、H3、H6，最后还原为普通正文段落 | `src/editor/keymap.rs:195; shared-mock/guides/src/zh/02-writing.xml:7-13` | 是 |
| BK-011 | 标题自动编号：标题行首输入「1. 」开启层级编号 | 创建一级标题「第一章」与二级标题「小节」，在标题行首输入「1. 」 | 标题显示层级自动编号并在目录中同步显示 | `crates/core/src/editor/core.rs:6390; shared-mock/guides/src/zh/02-writing.xml:16` | 是 |
| BK-012 | 标题折叠与展开（隐藏下属正文与子标题） | 创建一级标题与下方段落，点击标题左侧折叠三角 | 下方所属段落被折叠隐藏，再次点击恢复显示 | `crates/core/src/editor/core.rs:5263; shared-mock/guides/src/zh/02-writing.xml:18` | 是 |
| BK-013 | 文档目录（TOC）：点击跳转、滚动高亮、折叠收起 | 打开「欢迎使用 Quiet」或「写作、格式与内容块」，点击目录中的某个标题 | 页面滚动到对应标题，目录高亮当前章节，可收起/展开目录栏 | `src/editor/catalogue.rs:874; shared-mock/guides/src/zh/01-welcome.xml:9` | 是 |
| BK-014 | 无序列表（⌘⇧8）：回车延续、空行回车退出、Tab 嵌套 | 按 ⌘⇧8 输入「项1」回车「项2」Tab 缩进，再连续两次回车 | 生成嵌套无序列表，空列表项按回车退出列表恢复普通段落 | `crates/core/src/editor/core.rs:5828; src/editor/keymap.rs:198` | 是 |
| BK-015 | 有序列表（⌘⇧7）：自动递增编号与嵌套编号样式切换 | 按 ⌘⇧7 输入「一」回车「二」回车，在第二项按 Tab | 同级自动编号 1. 2.，嵌套子项切换编号样式 | `src/editor/keymap.rs:197; shared-mock/guides/src/zh/02-writing.xml:51` | 是 |
| BK-016 | 待办列表（⌘⌥T）：点击复选框与 ⌘Enter 切换完成状态 | 按 ⌘⌥T 输入「买牛奶」，点击复选框后再按 ⌘Enter | 复选框勾选时文字带删除线与完成态样式（.q-done），再切换恢复未完成 | `tools/harness/checkbox_toggle.py:1; src/editor/keymap.rs:163,199` | 是 |
| BK-017 | 代码块（⌘⌥C）：输入多行代码、Tab 缩进与语言选择 | 按 ⌘⌥C 创建代码块，输入 const a = 1;，点击右上角语言选择器切换为 TypeScript | 生成代码块，Enter 换行不退出块，Tab 插入空格，语言标签变为 TypeScript 并高亮 | `tools/harness/code_lang_menu.py:1; shared-mock/guides/src/zh/03-tables.xml:34` | 是 |
| BK-018 | 代码块复制按钮与自动换行切换 | 悬停代码块工具栏，点击「自动换行」与「复制」按钮 | 长代码行自动折行，复制按钮将纯代码（不含行号）复制到剪贴板 | `shared-mock/guides/src/zh/03-tables.xml:36; tools/harness/scroll_intent.py:141` | 是 |
| BK-019 | 代码块折叠与展开 | 点击代码块左侧折叠三角 | 代码内容折叠收起，再次点击展开 | `crates/core/src/editor/core.rs:4943; shared-mock/guides/src/zh/03-tables.xml:36` | 是 |
| BK-020 | 代码块不支持富文本样式（⌘B 无效） | 在代码块内选中代码按 ⌘B | 代码文本不加粗，保持纯文本无样式 runs | `crates/core/src/editor/core.rs:5119; AGENTS.md:20` | 是 |
| BK-021 | JSON 代码块格式化（⌥⇧M）与压缩（⌥⇧N） | 创建 json 代码块输入 {"a":1,"b":[2,3]}，按 ⌥⇧M 再按 ⌥⇧N | ⌥⇧M 格式化为多行缩进 JSON，⌥⇧N 压缩为单行 | `tools/harness/json_format.py:53; src/editor/keymap.rs:173` | 是 |
| BK-022 | 引用块（⌘⇧>）：内部可含多段与列表 | 按 ⌘⇧> 创建引用块，输入第一段后回车输入第二段 | 渲染带左侧竖线的引用容器（.q-quote），内部支持多段落 | `src/editor/keymap.rs:201; shared-mock/guides/src/zh/02-writing.xml:60` | 是 |
| BK-023 | 高亮块（Callout）：插入、更换图标与切换配色 | 通过斜杠菜单插入「高亮块」，点击图标更换 emoji，点击调色板更改配色 | 渲染带 emoji 与底色边框的 .q-callout，图标与配色即时更新 | `shared-mock/guides/src/zh/02-writing.xml:62; tools/harness/pointer_properties.py:197` | 是 |
| BK-024 | 分隔线（⌘⌥S）：插入水平分隔线 | 按 ⌘⌥S 插入分隔线 | 文档中插入 .q-divider 分隔线块 | `src/editor/keymap.rs:202; shared-mock/guides/src/zh/02-writing.xml:68` | 是 |
| BK-025 | 分栏（Grid）：插入两栏、调整栏宽比例、添加栏与清空自动拆栏 | 通过斜杠菜单插入「两栏」，在左右两栏分别输入内容，拖动中间栏缝调整宽度 | 渲染 .q-grid 与两个 .q-col，拖动栏缝可改变列宽比例 | `shared-mock/guides/src/zh/03-tables.xml:27-32; tools/harness/column_handle.py:1` | 是 |
| BK-026 | 图片块：示例文档中图片正常渲染且加载成功 | 打开「图片、附件与封面」指南文档 | 文档中的图片块（.q-image）正常加载（naturalWidth > 0） | `shared-mock/guides/src/zh/04-media.xml:3; webapp/packages/backend-web/test/e2e.mjs:44` | 是 |
| BK-027 | 图片块工具栏：对齐方式与 25%/50%/75%/100% 宽度预设 | 打开含图片的文档，点击选中图片，切换宽度预设与左/中/右对齐 | 图片宽度按预设缩放，对齐方式即时切换 | `tools/harness/image_presets.py:36; shared-mock/guides/src/zh/04-media.xml:5` | 是 |
| BK-028 | 图片双击打开全屏灯箱查看器并支持缩放/旋转/Esc 关闭 | 双击文档中的图片，按 R 旋转、⌘+ 放大、Esc 关闭 | 弹出图片查看器灯箱，支持缩放旋转，Esc 关闭回到文档 | `tools/harness/image_dclick.py:1; src/editor/image.rs:123` | 是 |
| BK-029 | 图片裁剪与添加图片描述（Caption） | 选中图片点击「添加描述」输入说明文字；点击「裁剪」进入裁剪模式 | 图片下方显示描述文字，裁剪后非破坏性裁切并可重置 | `shared-mock/guides/src/zh/04-media.xml:5; docs/ARCHITECTURE.md:66` | 是 |
| BK-030 | 粘贴剪贴板图片插入文档 | 向编辑器派发含 PNG 图片的 paste 事件 | 文档中插入新图片块并保存到资产目录，刷新后仍正常显示 | `tools/harness/clipboard_images.py:1; crates/core/src/editor/core.rs:6099` | 是 |
| BK-031 | 文件/附件块：卡片、预览、文字三种视图切换 | 打开「图片、附件与封面」查看附件块，切换卡片/预览/文字视图 | 附件块正确显示文件名与大小，并可切换展示模式 | `shared-mock/guides/src/zh/04-media.xml:10-14` | 是 |
| BK-032 | 文件/附件块：点击下载保存附件副本 | 在附件块点击下载按钮 | 触发浏览器下载该附件文件 | `shared-mock/guides/src/zh/04-media.xml:12; src/editor/overlays.rs:1020` | 是 |
| BK-033 | 行内 LaTeX 公式（$E=mc^2$）渲染与点击重新编辑 | 在段落输入 $E=mc^2$ 后按 Esc 或失焦，再点击已渲染的公式 | 渲染为数学排版公式（非纯源码），点击可重新进入编辑框修改 | `shared-mock/guides/src/zh/03-tables.xml:199; crates/core/src/editor/core.rs:5936` | 是 |
| BK-034 | 块级公式（$$...$$ 或斜杠「公式」）居中渲染 | 通过斜杠菜单插入公式，输入 \frac{N}{2} 并确认 | 分数线与上下标正确排版渲染 | `tools/harness/math_frac.py:36; shared-mock/guides/src/zh/03-tables.xml:200` | 是 |
| BK-035 | Mermaid 代码块渲染为 SVG 图表并支持编辑/隐藏图表 | 打开「表格、分栏、代码与公式」文档查看 Mermaid 示例，或新建 ```mermaid 代码块输入 graph LR; A-->B | 渲染出 SVG 流程图，点击图表可编辑源码，支持「隐藏图表」/「显示图表」切换 | `tools/harness/mermaid_shots.py:81; shared-mock/guides/src/zh/03-tables.xml:86` | 是 |
| BK-036 | Mermaid 语法错误友好提示（显示行列号不崩溃） | 在 mermaid 代码块输入无效语法「graph LR  A -->>」 | 显示语法错误提示且页面不崩溃，修改正确后自动恢复图表 | `tools/harness/mermaid_shots.py:81; src/mermaid.rs:379` | 是 |
| BK-037 | 子文档：通过文档「…」›「新建子文档」创建并跳转 | 在文档页点击顶栏「…」-> 选择「新建子文档」 | 创建该文档的子文档并自动打开，面包屑显示父文档层级 | `src/docmenu.rs:431; shared-mock/guides/src/zh/08-organize.xml:6` | 是 |
| BK-038 | 倒计时块：插入倒计时、修改目标时间与配色 | 通过斜杠菜单插入「倒计时」，点击设置修改时长/目标日期与颜色 | 渲染倒计时卡片并实时递减，配色可更改 | `shared-mock/guides/src/zh/02-writing.xml:73; tools/harness/pointer_properties.py:182` | 是 |
| BK-039 | 日期提醒（⌘⌥W 或斜杠「日期提醒」）：插入与修改日期 | 按 ⌘⌥W 或通过斜杠菜单插入日期提醒，点击提醒芯片修改日期 | 插入行内日期提醒芯片，按到期远近显示不同颜色，点击可编辑日期与提醒时间 | `src/editor/keymap.rs:193; shared-mock/guides/src/zh/02-writing.xml:71` | 是 |
| BK-040 | 按钮块：通过斜杠菜单插入并编辑文字、颜色与动作 | 通过斜杠菜单插入「按钮」，编辑按钮文案与打开链接动作 | 渲染自定义按钮块，悬停可修改文案、颜色与触发动作 | `shared-mock/guides/src/zh/02-writing.xml:75` | 是 |
| BK-041 | 文档图标（Emoji）添加、更换与移除 | 悬停文档标题上方点击「添加图标」，选择表情；再点击图标选择「移除」 | 标题旁与侧栏行同步显示所选 emoji，移除后消失 | `shared-mock/guides/src/zh/04-media.xml:15; docs/ARCHITECTURE.md:69` | 是 |
| BK-042 | 文档封面：从内置图库添加、随机切换与移除 | 悬停文档标题上方点击「添加封面」，在图库中选择封面或点「随机」，最后点「移除」 | 标题上方显示封面横幅，移除后恢复无封面 | `shared-mock/guides/src/zh/04-media.xml:16` | 是 |
| BK-043 | 块手柄菜单：转换为、颜色、复制、删除、在下方添加 | 悬停段落左侧出现块手柄，点击打开块菜单，执行「转换为」一级标题或「删除」 | 块菜单弹出，转换或删除准确作用于当前块 | `src/editor/overlays.rs:898; shared-mock/guides/src/zh/02-writing.xml:46` | 是 |
| BK-044 | 快捷键上移/下移块（⌃⇧↑ / ⌃⇧↓） | 创建段落 A 与段落 B，光标在 B 按 ⌃⇧↑，再按 ⌃⇧↓ | 段落 B 先移到 A 上方，再移回 A 下方 | `src/editor/keymap.rs:211; shared-mock/guides/src/zh/02-writing.xml:49` | 是 |
| BK-045 | @ 提及另一篇文档创建双向链接并在目标页显示反向链接 | 在新建文档输入 @ 选择「欢迎使用 Quiet」，点击生成的提及链接跳转 | 生成可点击文档提及芯片，跳转至目标文档且底部「引用」区列出反向链接 | `shared-mock/guides/src/zh/08-organize.xml:14; src/editor/comments.rs:1497` | 是 |
| BK-046 | 行内算式自动计算（输入 12+34= 自动出结果） | 确保设置中开启自动计算，在段落输入 12+34= 后按空格 | 自动补全计算结果 46 | `crates/core/src/editor/core.rs:5659; crates/core/src/editor/calc.rs:123` | 是 |
| BK-047 | 阅读模式与编辑模式切换（⌃⌥V / ⌃⌥E） | 在文档页按 ⌃⌥V 或通过「…」›「视图」切换为阅读模式，尝试键入文字；再切回编辑模式 | 阅读模式下只读不可输入，可选择复制与折叠；切回编辑模式恢复输入 | `src/modes.rs:10; shared-mock/guides/src/zh/08-organize.xml:18` | 是 |
| BK-048 | 页面宽度切换（标准 / 较宽 / 全宽）与首行缩进 | 打开文档「…」›「页面设置」，依次切换标准、较宽、全宽及首行缩进开关 | 正文容器宽度类按选项变化，首行缩进对正文段落生效 | `src/docmenu.rs:569,720; shared-mock/guides/src/zh/08-organize.xml:18` | 是 |
| BK-049 | 专注模式（⌘.）、打字机模式（⌃⌘T）、段落聚焦（⌘⇧F） | 通过文档「…」›「视图」依次开启专注模式、打字机模式与段落聚焦 | 专注模式隐藏侧栏和顶栏（Esc 退出）；打字机保持当前行居中；段落聚焦淡化非当前段 | `src/focus.rs:14; src/typewriter.rs:13; shared-mock/guides/src/zh/08-organize.xml:19` | 是 |
| BK-050 | 文档信息弹窗（字数、字符数、创建/修改时间） | 点击文档「…」›「文档信息」 | 显示文档字数、字符数、创建时间与修改时间统计 | `src/docmenu.rs:480; shared-mock/guides/src/zh/08-organize.xml:18` | 是 |
| BK-051 | 快捷键速查面板（⌘/）打开与 Esc 关闭 | 在文档页按 ⌘/（或点「…」›「快捷键」），检查内容后按 Esc | 弹出快捷键列表面板，按 Esc 关闭 | `src/modes.rs:15; shared-mock/guides/src/zh/01-welcome.xml:21` | 是 |
| BK-052 | Markdown 文件 YAML Front Matter 文档属性展示与编辑 | 打开「Markdown 文档」示例（05a-markdown-example.md）并开启「文档属性」 | 标题下方展示可编辑的文档属性区，修改属性后写回 YAML front matter | `shared-mock/guides/src/zh/05-markdown.xml:14; crates/core/src/props.rs:478` | 是 |

## 选区与剪贴板与拖放（24 条）

| ID | 标题 | 步骤 | 预期结果（桌面为准） | 桌面依据 | Web 适用 |
|---|---|---|---|---|---|
| SC-001 | 跨段文本选区与 Backspace 一次删除 | 输入两段文字「甲乙丙」「丁戊己」，拖选跨两段文字后按 Backspace | 跨段选中内容被删除，首尾剩余文字合并为一段 | `crates/core/src/editor/core.rs:6026` | 是 |
| SC-002 | ⌘A 逐级全选（块内 -> 整篇文档） | 在包含多段的文档中按一次 ⌘A，再按一次 ⌘A | 逐级扩大选区直至选中整篇文档全部正文块 | `crates/core/src/editor/core.rs:6476; src/editor/keymap.rs:137` | 是 |
| SC-003 | 按词移动光标与按词选择（⌥←/→、⌥⇧←/→） | 输入「hello world 中文分词」，按 ⌥← 与 ⌥⇧← | 光标按英文单词和中文词边界跳转与选区 | `crates/core/src/editor/core.rs:4709,6503; src/editor/keymap.rs:115` | 是 |
| SC-004 | 行首/行尾与文档首/尾跳转（⌘←/→、⌘↑/↓） | 在多段文档中按 ⌘←、⌘→、⌘↑、⌘↓ | 光标分别跳到当前行首、行尾、文档开头、文档末尾 | `src/editor/keymap.rs:120-130` | 是 |
| SC-005 | 按词向后/向前删除与删至行首（⌥Backspace / ⌘Backspace） | 输入「alpha beta gamma」，按 ⌥Backspace 再按 ⌘Backspace | 先删除最后一个词「gamma」，再删除至行首 | `src/editor/keymap.rs:150-156` | 是 |
| SC-006 | 双击选词、三击选整段 | 在包含多个单词的段落双击某单词，再三击该段落 | 双击选中该词，三击选中整段文字 | `crates/core/src/editor/core.rs:4709` | 是 |
| SC-007 | 右侧空白区框选多个块（Marquee 选区）并删除 | 在正文边缘空白处按下鼠标拖动框选两个段落，按 Backspace | 两个段落呈块选区高亮，按 Backspace 一起删除 | `tools/harness/marquee_select.py:27; crates/core/src/editor/core.rs:6401` | 是 |
| SC-008 | 右键已有选区不取消选区并弹出选区右键菜单 | 选中一段文字后在选区内点击右键 | 选区保持不变，弹出含剪切、复制、复制为 Markdown、链接、评论等的右键菜单 | `crates/core/src/editor/core.rs:4868; src/editor/ctxmenu.rs:195` | 是 |
| SC-009 | 内部复制与粘贴保留富文本样式（粗体/颜色/列表） | 选中带粗体和颜色的段落按 ⌘C，移至文末按 ⌘V | 粘贴后的段落保留完整的粗体和颜色样式 | `shared-mock/guides/src/zh/02-writing.xml:82; src/editor/keymap.rs:168` | 是 |
| SC-010 | 剪切（⌘X）移除原内容并可粘贴恢复 | 选中文字按 ⌘X，移动光标按 ⌘V | 原处文字移除，目标处粘贴出相同文字与样式 | `src/editor/keymap.rs:167` | 是 |
| SC-011 | 无格式纯文本粘贴（⌘⇧V）剥离富文本样式 | 复制带粗体/标题的富文本，按 ⌘⇧V 粘贴到普通段落 | 仅粘贴纯文本内容，不带粗体或标题格式 | `src/editor/keymap.rs:170; shared-mock/guides/src/zh/02-writing.xml:82` | 是 |
| SC-012 | 复制为 Markdown（⌘⇧C） | 选中含标题和粗体的块，按 ⌘⇧C（或右键「复制为 Markdown」） | 剪贴板内容为规范的 Markdown 语法（如 # 标题、**粗体**） | `src/editor/keymap.rs:171; src/docmenu.rs:450` | 是 |
| SC-013 | 粘贴 Markdown 文本自动转换为富文本结构 | 向编辑器粘贴「# 标题\n\n- 列表1\n- **粗体2**」 | 自动解析为一级标题与无序列表，粗体生效 | `crates/core/src/editor/core.rs:6056; shared-mock/guides/src/zh/02-writing.xml:82` | 是 |
| SC-014 | 粘贴网页 HTML 片段保留标题、粗体、链接与列表 | 向编辑器派发含 text/html（<h2>小节</h2><p><b>粗体</b><a href="https://quiet.md">链接</a></p>）的 paste 事件 | 还原为二级标题与带粗体、超链接的段落 | `crates/core/src/paste.rs:3532; shared-mock/guides/src/zh/02-writing.xml:82` | 是 |
| SC-015 | 粘贴 Markdown 表格自动生成文档内表格块 | 向编辑器粘贴标准 GFM 表格文本（\| 列1 \| 列2 \|\n\|---\|---\|\n\| A \| B \|） | 生成 2×2 文档内表格，单元格包含对应文字 | `tools/harness/table_paste.py:53; crates/core/src/paste.rs:3406` | 是 |
| SC-016 | 粘贴多块内容到代码块内部自动拍平为纯文本 | 在代码块内粘贴带格式的多段 HTML/Markdown | 粘贴内容在代码块内保持纯文本多行，不破坏代码块结构 | `crates/core/src/editor/core.rs:6131; shared-mock/guides/src/zh/03-tables.xml:35` | 是 |
| SC-017 | 粘贴飞书 HTML 待办与高亮块结构 | 派发飞书格式 HTML 的 paste 事件 | 正确还原为 Quiet 待办块与高亮块 | `crates/core/src/paste.rs:3146` | 是 |
| SC-018 | 拖动块手柄重排段落顺序 | 创建段落「第一」和「第二」，拖动「第二」左侧手柄到「第一」上方蓝线释放 | 「第二」排到「第一」上方，⌘Z 可撤销 | `crates/core/src/editor/core.rs:5246; shared-mock/guides/src/zh/02-writing.xml:49` | 是 |
| SC-019 | 拖动块手柄到另一块右侧自动形成分栏 | 拖动段落 B 的块手柄到段落 A 右侧边缘释放 | 自动生成两栏 .q-grid，A 在左栏 B 在右栏 | `crates/core/src/editor/core.rs:4990; tools/harness/night_1211.py:119` | 是 |
| SC-020 | 目录中拖动标题章节重排整节内容 | 在含多个标题与正文的文档目录中，拖动第二个标题到第一个标题之前 | 该标题及其下属全部正文整节移动到前面 | `crates/core/src/editor/core.rs:4963; tools/harness/night_1211.py:119` | 是 |
| SC-021 | 块选区上粘贴新内容替换所选块 | 框选一个块后执行粘贴 | 新内容替换掉原先选中的块 | `crates/core/src/editor/core.rs:5038` | 是 |
| SC-022 | 拖入外部图片文件到编辑器插入图片块 | 构造带 PNG 文件的 drop 事件拖放到编辑器正文区 | 在落点插入图片块并显示图片 | `shared-mock/guides/src/zh/04-media.xml:3; tools/harness/image_gallery.py:1` | 是 |
| SC-023 | 选中图片时按 ⌘C / ⌘X 复制与剪切图片块 | 选中图片块后按 ⌘C，移至文末按 ⌘V | 文末出现相同图片的副本 | `crates/core/src/editor/core.rs:5452` | 是 |
| SC-024 | 从系统 Finder 拖入外部文件夹批量导入 | 从系统 Finder 直接拖入本地目录到侧栏 | 递归导入目录内全部 Markdown 与图片 | `src/transfer.rs:86; shared-mock/guides/src/zh/09-data.xml:4` | 是（fixme：Playwright 无法模拟来自原生系统 Finder 的带目录句柄拖放） |

## Markdown 快捷输入（24 条）

| ID | 标题 | 步骤 | 预期结果（桌面为准） | 桌面依据 | Web 适用 |
|---|---|---|---|---|---|
| MD-001 | 输入「# 」转为一级标题 | 在空段输入「# 」后输入「一级标题」 | 段落变为一级标题（.q-h1），井号消失 | `crates/core/src/editor/core.rs:6178; shared-mock/guides/src/zh/05-markdown.xml:19` | 是 |
| MD-002 | 输入「## 」到「###### 」转为二至六级标题 | 依次在新行输入「## 」「### 」「#### 」 | 分别转换为对应级别的标题块 | `crates/core/src/editor/core.rs:6283; shared-mock/guides/src/zh/02-writing.xml:7` | 是 |
| MD-003 | 输入「- 」「* 」「+ 」转为无序列表 | 在新行分别输入「- 项1」、新起普通段输入「* 项2」 | 自动转为无序列表块 | `crates/core/src/editor/core.rs:6178; shared-mock/guides/src/zh/05-markdown.xml:19` | 是 |
| MD-004 | 输入「1. 」与自定义起始号「5. 」转为有序列表 | 在空段输入「1. 第一」，另起段输入「5. 第五」 | 分别生成起始编号为 1 和 5 的有序列表 | `crates/core/src/editor/core.rs:6178; shared-mock/guides/src/zh/05-markdown.xml:19` | 是 |
| MD-005 | 输入「[] 」或「[ ] 」转为待办事项 | 在空段输入「[] 待办项」 | 自动转为未勾选的待办列表项（.q-todo） | `crates/core/src/editor/core.rs:5838; shared-mock/guides/src/zh/02-writing.xml:53` | 是 |
| MD-006 | 输入「[x] 」转为已完成待办事项 | 在空段输入「[x] 已做完」 | 自动转为已勾选状态的待办列表项 | `crates/core/src/editor/core.rs:5838` | 是 |
| MD-007 | 输入「> 」转为引用块 | 在空段输入「> 一句引用」 | 自动转为引用块（.q-quote） | `crates/core/src/editor/core.rs:6178; shared-mock/guides/src/zh/02-writing.xml:60` | 是 |
| MD-008 | 输入「```」或「```js 」转为代码块并设置语言 | 在空段输入「```js 」 | 自动转为 JavaScript 代码块 | `crates/core/src/editor/core.rs:6178; shared-mock/guides/src/zh/03-tables.xml:34` | 是 |
| MD-009 | 输入「---」转为水平分隔线 | 在空段输入「---」并按空格或回车 | 生成水平分隔线块（.q-divider）且下方可继续输入 | `crates/core/src/editor/core.rs:6178; shared-mock/guides/src/zh/02-writing.xml:68` | 是 |
| MD-010 | 行内粗体「**文字**」闭合自动格式化 | 在段落输入「这是 **粗体** 测试」 | 「粗体」变为粗体样式，星号自动移除 | `crates/core/src/editor/core.rs:6348; shared-mock/guides/src/zh/02-writing.xml:24` | 是 |
| MD-011 | 行内斜体「*文字*」闭合自动格式化 | 在段落输入「这是 *斜体* 测试」 | 「斜体」变为斜体样式，星号自动移除 | `crates/core/src/editor/core.rs:6348; shared-mock/guides/src/zh/02-writing.xml:24` | 是 |
| MD-012 | 行内粗斜体「***文字***」闭合自动格式化 | 在段落输入「***粗斜体***」 | 文字同时带有粗体和斜体样式 | `shared-mock/guides/src/zh/02-writing.xml:24` | 是 |
| MD-013 | 行内删除线「~~文字~~」闭合自动格式化 | 在段落输入「~~已删除~~」 | 文字带删除线样式，波浪号移除 | `crates/core/src/editor/core.rs:6348; shared-mock/guides/src/zh/02-writing.xml:24` | 是 |
| MD-014 | 行内下划线「~文字~」闭合自动格式化 | 在段落输入「 ~下划线~ 」 | 文字带下划线样式（单波浪号需空白边界） | `crates/core/src/editor/core.rs:6348; shared-mock/guides/src/zh/02-writing.xml:24` | 是 |
| MD-015 | 行内代码「`code`」闭合自动格式化 | 在段落输入「执行 `npm test` 命令」 | 「npm test」变为行内代码样式（.q-code-i） | `crates/core/src/editor/core.rs:6348; shared-mock/guides/src/zh/02-writing.xml:24` | 是 |
| MD-016 | 行内公式「$x^2$」闭合自动转为公式对象 | 在段落输入「面积为 $x^2$ 平方」 | 「x^2」转为行内公式渲染节点 | `crates/core/src/editor/core.rs:5936; shared-mock/guides/src/zh/03-tables.xml:199` | 是 |
| MD-017 | 全角中文快捷触发：「＃ 」转标题、「－ 」或「——」转无序列表 | 在空段输入全角「＃ 标题」与「－ 列表」 | 与半角 # / - 同样自动转换为一级标题与无序列表 | `crates/core/src/editor/core.rs:6233; shared-mock/guides/src/zh/05-markdown.xml:22` | 是 |
| MD-018 | 全角中文快捷触发：「【】」转待办、「＞ 」或「》 」转引用 | 在空段输入「【】 买菜」与「＞ 引用」 | 分别转换为待办块与引用块 | `crates/core/src/editor/core.rs:6233; shared-mock/guides/src/zh/05-markdown.xml:22` | 是 |
| MD-019 | 全角中文快捷触发：「1．」/「1。」转有序列表、「···」转代码块 | 在空段输入「1。第一项」与「···」 | 分别转换为有序列表与代码块 | `crates/core/src/editor/core.rs:6233; shared-mock/guides/src/zh/05-markdown.xml:22` | 是 |
| MD-020 | Markdown 快捷转换后立即按 ⌘Z 退回原符号 | 输入「**粗体**」触发转换后立刻按 ⌘Z | 撤销格式化，文字恢复为原始字符「**粗体**」 | `shared-mock/guides/src/zh/02-writing.xml:24; shared-mock/guides/src/zh/05-markdown.xml:24` | 是 |
| MD-021 | 中文标点后接粗体「，**重点**」正确触发 | 输入「请注意，**重点**内容」 | 「重点」正确转为粗体，不受前置中文逗号阻断 | `crates/core/src/paste.rs:3348; crates/core/src/markdown.rs:4087` | 是 |
| MD-022 | 括号与引号自动配对（设置开启时） | 在段落输入左括号「(」或左引号「"」 | 自动补全右括号/右引号并将光标置于中间 | `crates/core/src/editor/core.rs:5725; shared-mock/guides/src/zh/10-personalize.xml:10` | 是 |
| MD-023 | 中英文之间自动加空格（盘古之白，设置开启时） | 开启「中英文之间自动加空格」后输入「使用Quiet写笔记」 | 自动格式化为「使用 Quiet 写笔记」 | `crates/core/src/editor/core.rs:5798; shared-mock/guides/src/zh/10-personalize.xml:10` | 是 |
| MD-024 | Markdown 页面隐藏不支持的富文本格式项（颜色/分栏/高亮块） | 新建 Markdown 文档，选中文字查看浮动工具栏并输入 / 查看斜杠菜单 | 不显示仅 Quiet 文档支持的颜色、分栏、按钮、倒计时等选项 | `shared-mock/guides/src/zh/05-markdown.xml:5; src/app.rs:133` | 是 |

## 斜杠菜单（16 条）

| ID | 标题 | 步骤 | 预期结果（桌面为准） | 桌面依据 | Web 适用 |
|---|---|---|---|---|---|
| SL-001 | 空行输入「/」弹出斜杠插入菜单，Esc 关闭 | 在空段落输入「/」，观察菜单出现后按 Esc | 光标旁弹出斜杠菜单，列出标题/列表/任务/代码块/引用/高亮块/表格等，Esc 关闭并保留「/」 | `src/editor/overlays.rs:533; shared-mock/guides/src/zh/02-writing.xml:45` | 是 |
| SL-002 | 空行输入中文顿号「、」同样弹出斜杠菜单 | 在空段落输入全角顿号「、」 | 弹出斜杠插入菜单 | `shared-mock/guides/src/zh/05-markdown.xml:23; tools/harness/slash_ime.py:1` | 是 |
| SL-003 | 输入英文关键词筛选斜杠菜单（如 /code、/table） | 在空段输入「/code」后按 Enter | 菜单筛选出「代码块」，按 Enter 插入代码块且清除「/code」 | `src/editor/menus.rs:481; shared-mock/guides/src/zh/02-writing.xml:45` | 是 |
| SL-004 | 输入中文或拼音首字母筛选斜杠菜单（如 /biaoge、/高亮） | 在空段输入「/高亮」或「/gaoliang」后按 Enter | 菜单匹配「高亮块」，按 Enter 插入高亮块 | `src/editor/menus.rs:481; tools/harness/slash_ime.py:26` | 是 |
| SL-005 | 上下方向键在斜杠菜单中移动高亮项并回车插入 | 输入「/」，按 ↓ 两次后按 Enter | 高亮项随 ↓ 下移并插入选中的块类型 | `src/editor/overlays.rs:533` | 是 |
| SL-006 | 斜杠菜单插入一级至五级标题 | 输入「/标题」选择一级标题并输入内容 | 插入一级标题块 | `shared-mock/guides/src/zh/02-writing.xml:45` | 是 |
| SL-007 | 斜杠菜单插入引用块与高亮块 | 通过斜杠菜单依次插入引用块和高亮块 | 文档中生成 .q-quote 与 .q-callout | `shared-mock/guides/src/zh/02-writing.xml:45,60,62` | 是 |
| SL-008 | 斜杠菜单插入表格（带 9×9 网格行列选择器） | 输入「/表格」悬停展开尺寸网格选择 3×4 后点击 | 插入 3 行 4 列的文档内表格 | `tools/harness/slash_grace.py:57; shared-mock/guides/src/zh/03-tables.xml:4` | 是 |
| SL-009 | 斜杠菜单插入分栏 | 输入「/分栏」回车 | 插入多栏布局块（.q-grid） | `shared-mock/guides/src/zh/03-tables.xml:27` | 是 |
| SL-010 | 斜杠菜单插入分隔线 | 输入「/分隔线」回车 | 插入分隔线块（.q-divider） | `shared-mock/guides/src/zh/02-writing.xml:45,68` | 是 |
| SL-011 | 斜杠菜单插入嵌入式画板（/画板 或 /board） | 输入「/画板」回车 | 在文档内插入嵌入式画板块 | `shared-mock/guides/src/zh/06-boards.xml:2` | 是 |
| SL-012 | 斜杠菜单插入嵌入式数据库（/数据库） | 输入「/数据库」回车 | 在文档内插入嵌入式数据库表格块 | `shared-mock/guides/src/zh/07-data-tables.xml:3` | 是 |
| SL-013 | 斜杠菜单插入日期提醒、倒计时、按钮与公式 | 分别通过 /日期提醒、/倒计时、/按钮、/公式 插入对应块 | 四种交互/公式块均成功插入文档 | `shared-mock/guides/src/zh/02-writing.xml:45,70-77` | 是 |
| SL-014 | 空行左侧「+」插入按钮打开插入面板 | 悬停空段落左侧，点击出现的「+」按钮 | 弹出与斜杠菜单一致的插入面板 | `shared-mock/guides/src/zh/02-writing.xml:48; tools/harness/insert_tiles.py:1` | 是 |
| SL-015 | 斜杠菜单无匹配项时自动收起或提示无结果，Backspace 退回 | 输入「/zzzznotexist」再连续按 Backspace 删掉筛选词 | 无匹配时不崩溃，删掉无效字符后重新显示候选列表 | `tools/harness/slash_ime.py:28` | 是 |
| SL-016 | 代码块内部输入「/」不弹出斜杠菜单 | 在代码块空行输入「/」 | 仅输入普通斜杠字符，不弹出斜杠菜单 | `shared-mock/guides/src/zh/03-tables.xml:35` | 是 |

## 表格（文档内表格）（24 条）

| ID | 标题 | 步骤 | 预期结果（桌面为准） | 桌面依据 | Web 适用 |
|---|---|---|---|---|---|
| TB-001 | 快捷键 ⌘⌥A 插入默认 3×3 文档内表格 | 在空段按 ⌘⌥A | 插入 3 行 3 列的文档内表格（.q-table），光标落入首单元格 | `src/editor/keymap.rs:203; shared-mock/guides/src/zh/03-tables.xml:4` | 是 |
| TB-002 | 单元格输入文字与 Tab / Shift+Tab 在单元格间切换 | 在 3×3 表格首格输入「A1」，按 Tab 输入「B1」，按 Shift+Tab 返回首格 | Tab 跳至下一单元格，Shift+Tab 返回上一单元格 | `crates/core/src/editor/core.rs:5582; shared-mock/guides/src/zh/10-personalize.xml:13` | 是 |
| TB-003 | 末单元格按 Tab 自动在底部新增一行 | 光标移至表格最后一个单元格并按 Tab | 表格底部新增一行，光标落入新行第一列 | `crates/core/src/editor/core.rs:5582` | 是 |
| TB-004 | 方向键 ↑/↓ 在同列跨行移动 | 在首行首列按 ↓ 两次再按 ↑ 一次 | 光标保持在第一列并上下换行 | `crates/core/src/editor/core.rs:5605` | 是 |
| TB-005 | 单元格内按 Backspace 不越出单元格边界 | 在第二列单元格行首按 Backspace | 不会合并到前一列，保持在当前单元格内 | `crates/core/src/editor/core.rs:5466` | 是 |
| TB-006 | 单元格右键菜单：在上方/下方插入行 | 右键表格单元格 -> 点击「在下方插入行」与「在上方插入行」 | 表格行数相应加一，光标移至新行 | `src/editor/ctxmenu.rs:246; crates/core/src/editor/table_ops.rs:681` | 是 |
| TB-007 | 单元格右键菜单：在左侧/右侧插入列 | 右键表格单元格 -> 点击「在右侧插入列」与「在左侧插入列」 | 表格列数相应加一 | `src/editor/ctxmenu.rs:255; crates/core/src/editor/table_ops.rs:681` | 是 |
| TB-008 | 单元格右键菜单：删除当前行与删除当前列 | 右键表格单元格 -> 分别执行「删除行」和「删除列」 | 对应行与列被移除 | `src/editor/ctxmenu.rs:300; crates/core/src/editor/table_ops.rs:652` | 是 |
| TB-009 | 单元格右键菜单：删除整张表格 | 右键表格单元格 -> 点击「删除表格」 | 整张表格从文档中移除，⌘Z 可恢复 | `src/editor/ctxmenu.rs:315; crates/core/src/editor/table_ops.rs:652` | 是 |
| TB-010 | 矩形框选多个单元格并合并单元格 | 从 (0,0) 拖选到 (0,1) 选中两个单元格 -> 点击工具栏或右键「合并单元格」 | 两格合并为 colspan=2 的单个单元格 | `crates/core/src/editor/table_ops.rs:665; shared-mock/guides/src/zh/03-tables.xml:15` | 是 |
| TB-011 | 拆分已合并的单元格 | 选中已合并的单元格 -> 点击「拆分单元格」 | 还原为合并前的多个独立单元格 | `crates/core/src/editor/table_ops.rs:665; src/editor/ctxmenu.rs:285` | 是 |
| TB-012 | 单元格背景颜色与水平/垂直对齐设置 | 选中单元格，在表格浮动工具栏设置背景色、居中对齐与垂直居中 | 单元格渲染对应底色与对齐样式 | `crates/core/src/editor/table_ops.rs:692; shared-mock/guides/src/zh/03-tables.xml:15` | 是 |
| TB-013 | 点击行手柄/列手柄选中整行或整列 | 点击表格左侧行手柄选中整行，点击顶部列手柄选中整列 | 整行或整列所有单元格高亮选中 | `crates/core/src/editor/table_ops.rs:642; shared-mock/guides/src/zh/03-tables.xml:7` | 是 |
| TB-014 | 拖拽行手柄/列手柄重排行或列顺序 | 在第一行输入「R1」、第二行输入「R2」，拖动第二行手柄到第一行上方 | 两行位置互换且内容跟随移动 | `crates/core/src/editor/table_ops.rs:740; shared-mock/guides/src/zh/03-tables.xml:9` | 是 |
| TB-015 | 拖动列边框调整列宽 | 按住表格列分隔边框向右拖动 60px 释放 | 该列宽度增加并在刷新后保持 | `tools/harness/table_resize.py:36; crates/core/src/editor/table_ops.rs:711` | 是 |
| TB-016 | 表格块菜单：均分列宽 | 不等宽调整列宽后，打开表格块菜单点击「均分列宽」 | 所有列恢复等宽 | `src/editor/overlays.rs:2240; shared-mock/guides/src/zh/03-tables.xml:10` | 是 |
| TB-017 | 表格块菜单：切换标题行与标题列 | 打开表格块菜单分别切换「标题行」与「标题列」开关 | 首行与首列分别获得表头样式（加粗/底色） | `src/editor/overlays.rs:2225; crates/core/src/editor/table_ops.rs:692` | 是 |
| TB-018 | 表格块菜单：添加并编辑表格标题（Caption，支持 LaTeX） | 打开表格块菜单点击「添加标题」，输入「表 1：$E=mc^2$」并回车 | 表格上方显示标题且支持公式渲染，保存刷新后仍在 | `crates/core/src/editor/core.rs:5541; shared-mock/guides/src/zh/03-tables.xml:19` | 是 |
| TB-019 | 单元格右键「自动换行」开关 | 在单元格输入很长的文本，右键关闭/开启「自动换行」 | 关闭时单行截断，开启时自动折行显示 | `src/editor/ctxmenu.rs:270; shared-mock/guides/src/zh/03-tables.xml:11` | 是 |
| TB-020 | 单元格右下角填充柄拖拽自动填充数字序列 | 在 (0,0) 输入 1、(1,0) 输入 2，选中两格后拖动右下角填充柄到 (2,0) | (2,0) 自动填充为 3，且可切换「复制单元格」/「填充序列」 | `crates/core/src/editor/table_ops.rs:561; shared-mock/guides/src/zh/03-tables.xml:13` | 是 |
| TB-021 | 多格选区按 Backspace / Delete 清空单元格内容 | 选中多个含文字的单元格，按 Backspace 或右键「清空内容」 | 所选单元格文字全部清空，表格结构保留 | `crates/core/src/editor/table_ops.rs:725; src/editor/ctxmenu.rs:295` | 是 |
| TB-022 | 单元格内支持嵌套列表、待办、粗体与行内公式 | 在单元格内输入粗体、待办项与 $a+b$ | 单元格内部正确渲染粗体、可勾选待办与数学公式 | `crates/core/src/editor/core.rs:5883; shared-mock/guides/src/zh/03-tables.xml:21` | 是 |
| TB-023 | 多单元格复制粘贴到另一区域 | 选中 2×2 单元格区域按 ⌘C，选中下方起始单元格按 ⌘V | 2×2 数据完整复制到目标区域 | `crates/core/src/editor/core.rs:6140; crates/core/src/editor/table_ops.rs:725` | 是 |
| TB-024 | 表格指南示例文档中的复杂合并单元格正常渲染 | 打开「表格、分栏、代码与公式」指南文档 | 文档内的示例表格及合并单元格完整展示无报错 | `shared-mock/guides/src/zh/03-tables.xml:1; crates/core/src/docxml.rs:1714` | 是 |

## 数据库（24 条）

| ID | 标题 | 步骤 | 预期结果（桌面为准） | 桌面依据 | Web 适用 |
|---|---|---|---|---|---|
| DB-001 | 打开指南中的示例数据库「阅读清单」正常加载记录 | 在侧栏或文件夹页打开示例数据库（阅读清单 / 07a-reading-list.sqlite） | 渲染数据库网格，显示已有字段列与记录行 | `shared-mock/guides/src/zh/07-data-tables.xml:2; crates/core/src/table/sqlite.rs:898` | 是 |
| DB-002 | 新建独立数据库并展示默认列与空记录区 | 点击「+」›「数据库」新建独立数据库 | 打开全新数据库视图，URL 为 /d/...，可编辑标题与记录 | `shared-mock/guides/src/zh/07-data-tables.xml:2; src/folders.rs:218` | 是 |
| DB-003 | 点击「添加记录」或底部「+」新增记录行 | 打开数据库，点击「添加记录」按钮或表格底部「+」 | 新增一条空白记录行且可立即编辑 | `shared-mock/guides/src/zh/07-data-tables.xml:6` | 是 |
| DB-004 | 编辑文本单元格并在刷新后持久化（SQLite OPFS） | 双击或回车编辑第一行首列，输入「测试书名」并回车，刷新页面 | 单元格更新为「测试书名」，刷新后依然存在 | `crates/core/src/table/sqlite.rs:985; shared-mock/guides/src/zh/07-data-tables.xml:6` | 是 |
| DB-005 | 点击最右侧「+」新增字段（数字/单选/日期/复选框） | 点击表头最右侧「+」按钮，添加数字或单选字段并命名 | 表头新增该字段列，所有行出现对应类型单元格 | `shared-mock/guides/src/zh/07-data-tables.xml:6-12` | 是 |
| DB-006 | 列头菜单修改字段名称与类型 | 点击列头下拉/右键菜单 -> 选择「修改字段」-> 改名并保存 | 列头名称更新，已有数据按类型转换保留 | `src/table/menus.rs:246; shared-mock/guides/src/zh/07-data-tables.xml:6` | 是 |
| DB-007 | 列头菜单删除字段与 ⌘Z 撤销 | 新增一列后点击列头菜单「删除字段」，再按 ⌘Z | 删除后该列消失，按 ⌘Z 整列及数据恢复 | `tools/harness/table_undo.py:58; crates/core/src/table/model.rs:859` | 是 |
| DB-008 | 复选框字段：点击或按空格切换勾选状态 | 在复选框类型单元格点击或聚焦按 Space | 复选框在勾选与未勾选间切换 | `src/table/keys.rs:50; shared-mock/guides/src/zh/07-data-tables.xml:10` | 是 |
| DB-009 | 单选与多选字段：选择已有标签与新建选项 | 点击单选/多选单元格，选择已有标签或输入新标签名回车 | 单元格显示彩色选项胶囊 | `shared-mock/guides/src/zh/07-data-tables.xml:9; crates/core/src/table/field.rs:452` | 是 |
| DB-010 | 评分、进度、货币与日期字段输入与格式化显示 | 添加或编辑评分/进度/货币/日期字段 | 评分显示星标，进度显示进度条，货币带符号，日期按格式渲染 | `shared-mock/guides/src/zh/07-data-tables.xml:7-11` | 是 |
| DB-011 | 公式字段计算（如 {单价} * {数量}）与实时联动 | 添加公式字段引用其他数值字段，修改源单元格数值 | 公式列自动计算并随源数值变化实时更新 | `crates/core/src/table/formula/tests.rs:97; shared-mock/guides/src/zh/07-data-tables.xml:13` | 是 |
| DB-012 | 笔记字段：新建关联笔记并在侧边打开编辑 | 在笔记类型单元格点击「新建笔记」并输入内容 | 生成关联文档链接，双击可侧边打开编辑，未点新建前 Esc 取消不建空文件 | `tools/harness/table_note.py:86; shared-mock/guides/src/zh/07-data-tables.xml:14,20` | 是 |
| DB-013 | 筛选视图：按字段条件筛选记录（非破坏性） | 点击工具栏「筛选」，添加按某字段包含/等于条件 | 仅显示匹配条件的记录，清除筛选后全部记录恢复 | `crates/core/src/table/query.rs:702; shared-mock/guides/src/zh/07-data-tables.xml:17` | 是 |
| DB-014 | 排序视图：按字段升序/降序排列记录 | 点击工具栏「排序」或列头菜单按某字段升序/降序排序 | 记录行按该字段值重新排序 | `crates/core/src/table/query.rs:953; shared-mock/guides/src/zh/07-data-tables.xml:17` | 是 |
| DB-015 | 分组视图：按单选/状态字段分组展示记录 | 点击工具栏「分组」选择一个分类字段 | 记录按分组值折叠/分块展示并显示组内计数 | `crates/core/src/table/query.rs:1077; shared-mock/guides/src/zh/07-data-tables.xml:17` | 是 |
| DB-016 | 字段显隐、行高与行着色设置 | 点击工具栏「字段」隐藏一列，再调整行高 | 隐藏列不再显示在网格中，行高随之变化 | `shared-mock/guides/src/zh/07-data-tables.xml:17; crates/core/src/table/query.rs:1172` | 是 |
| DB-017 | 数据库内「搜索记录」（⌘F）高亮匹配单元格 | 在数据库按 ⌘F 或点「搜索记录」，输入已有书名关键词 | 定位并高亮匹配的单元格 | `src/table/keys.rs:15; shared-mock/guides/src/zh/07-data-tables.xml:17` | 是 |
| DB-018 | 行右键菜单：上方/下方插入行、复制记录、删除记录 | 右键记录行 -> 执行「在下方插入一行」与「删除记录」 | 正确插入与删除记录，⌘Z 可撤销 | `src/table/menus.rs:310; tools/harness/table_undo.py:1` | 是 |
| DB-019 | 展开记录详情弹窗（查看详情）编辑所有字段 | 点击行首展开按钮或右键「查看详情」 | 弹出记录详情表单，展示全部字段并支持直接修改，Esc 关闭 | `shared-mock/guides/src/zh/07-data-tables.xml:6; src/table/menus.rs:320` | 是 |
| DB-020 | 数据库单元格 TSV 复制与粘贴 | 选中多行多列按 ⌘C，在下方单元格按 ⌘V | 数据按行列准确粘贴进目标单元格 | `src/table/keys.rs:25; shared-mock/guides/src/zh/07-data-tables.xml:19` | 是 |
| DB-021 | 数据库「…」菜单：导出 CSV 与复制为 Markdown 表格 | 点击数据库「…」菜单 -> 点击「复制为 Markdown 表格」与「导出为 CSV」 | 分别输出 Markdown 表格文本与触发 CSV 下载 | `src/table/menus.rs:376; crates/core/src/table/csv.rs:285` | 是 |
| DB-022 | 数据库键盘导航（方向键、Tab、Enter 编辑、Delete 清空） | 使用方向键、Tab、Enter、Delete 操作数据库网格 | 活动单元格随键位移动，Enter 进入编辑，Delete 清空值 | `src/table/keys.rs:7-58` | 是 |
| DB-023 | 文档内嵌入数据库支持悬停点击「全屏」进入整页模式 | 打开「数据库」指南（07-data-tables.xml），悬停嵌入式数据库点击「全屏」 | 切换到整页数据库视图，可通过返回按钮回到原文档 | `shared-mock/guides/src/zh/07-data-tables.xml:3` | 是 |
| DB-024 | 切换或新建多个视图（如表格视图 / 看板视图） | 在数据库顶部视图栏点击新建视图或切换视图 | 可新增视图并独立保存筛选/排序/分组配置 | `crates/core/src/table/query.rs:1245; shared-mock/guides/src/zh/07-data-tables.xml:17` | 是 |

## 画板（22 条）

| ID | 标题 | 步骤 | 预期结果（桌面为准） | 桌面依据 | Web 适用 |
|---|---|---|---|---|---|
| BD-001 | 打开指南示例画板（06a-trip.excalidraw）正常渲染画布与图形 | 在侧栏或文件夹页打开示例画板 | 画板画布（canvas）挂载且包含已有图形元素，无控制台报错 | `shared-mock/guides/src/zh/06-boards.xml:2; tools/harness/board_canvas.py:1` | 是 |
| BD-002 | 新建独立画板显示工具栏与空白画布 | 点击「+」›「画板」新建独立画板 | 打开空白 Excalidraw 画板，顶部工具栏显示选择、矩形、菱形、椭圆、箭头、线条、画笔、文字等工具 | `shared-mock/guides/src/zh/06-boards.xml:13` | 是 |
| BD-003 | 矩形工具（R / 2）在画布上拖拽绘制矩形 | 按 R 选矩形工具，在画布中按住拖拽一段距离释放 | 画布上新增一个矩形图形并处于选中态 | `src/board/keys.rs:320; shared-mock/guides/src/zh/06-boards.xml:13` | 是 |
| BD-004 | 菱形（D / 3）与椭圆（O / 4）工具绘制图形 | 分别按 D 与 O 在画布拖拽绘制菱形和椭圆 | 画布上新增菱形与椭圆元素 | `src/board/keys.rs:321; shared-mock/guides/src/zh/06-boards.xml:13` | 是 |
| BD-005 | 箭头（A / 5）与线条（L / 6）工具绘制连线 | 按 A 从一个图形拖到另一个图形绘制箭头，再按 L 绘制线条 | 画布上生成箭头与线条 | `src/board/keys.rs:323; shared-mock/guides/src/zh/06-boards.xml:13,15` | 是 |
| BD-006 | 自由画笔（P / 7）绘制手绘笔迹 | 按 P 选画笔工具，在画布拖拽绘制折线 | 画布渲染自由绘制路径 | `src/board/keys.rs:325; shared-mock/guides/src/zh/06-boards.xml:13` | 是 |
| BD-007 | 文字工具（T / 8）或双击画布输入文字 | 按 T 点击画布，输入「画板文字」后按 Esc 确认 | 画布上渲染「画板文字」元素 | `tools/harness/board_text_tool.py:1; shared-mock/guides/src/zh/06-boards.xml:14` | 是 |
| BD-008 | 选中图形按 Enter 或双击添加绑定标签文字 | 绘制矩形后按 Enter，输入「节点标签」按 Esc | 文字居中绑定在矩形内部并随矩形一起移动 | `shared-mock/guides/src/zh/06-boards.xml:14` | 是 |
| BD-009 | 画板撤销与重做（⌘Z / ⌘⇧Z） | 绘制矩形后按 ⌘Z，再按 ⌘⇧Z | ⌘Z 撤销新建矩形，⌘⇧Z 恢复该矩形 | `src/board/keys.rs:35; shared-mock/guides/src/zh/06-boards.xml:18` | 是 |
| BD-010 | 复制元素（⌘D）与删除元素（Backspace / Delete） | 选中矩形按 ⌘D 复制，再按 Backspace 删除 | ⌘D 生成偏移副本，Backspace 删除选中图形 | `src/board/keys.rs:42; shared-mock/guides/src/zh/06-boards.xml:18` | 是 |
| BD-011 | 左侧属性面板修改描边色、填充色、线宽与透明度 | 选中矩形，在左侧属性面板更改描边颜色与背景填充色 | 矩形外观实时按所选样式更新 | `shared-mock/guides/src/zh/06-boards.xml:16; src/board/chrome/properties.rs:809` | 是 |
| BD-012 | 多选编组（⌘G）与取消编组（⌘⇧G） | 绘制两个图形，按 ⌘A 全选后按 ⌘G 编组，再按 ⌘⇧G 取消编组 | 编组后整体选中移动，取消编组后恢复独立元素 | `src/board/keys.rs:50; shared-mock/guides/src/zh/06-boards.xml:18` | 是 |
| BD-013 | 画布缩放（⌘+ / ⌘- / ⌘0）与适配视图（⇧1） | 在画板按 ⌘+ 放大、⌘- 缩小、⌘0 重置 100%、⇧1 适配全部内容 | 左下角缩放百分比随之更新，画布视角正确缩放 | `tools/harness/board_keys.py:1; shared-mock/guides/src/zh/06-boards.xml:18` | 是 |
| BD-014 | 切换网格显示（⌘'） | 在画板按 ⌘' 或通过右键菜单切换「网格」 | 画布背景显示/隐藏对齐网格 | `tools/harness/board_canvas.py:1; src/board/keys.rs:62` | 是 |
| BD-015 | 工具锁定（Q）连续绘制多个同类图形 | 按 Q 开启工具锁定，选矩形工具连续拖拽两次 | 第一次绘制后仍保持矩形工具，第二次直接画出第二个矩形 | `src/board/keys.rs:315; shared-mock/guides/src/zh/06-boards.xml:13` | 是 |
| BD-016 | 画框（F）与橡皮擦（E / 0）工具 | 按 F 绘制画框，按 E 拖拽擦除图形 | 画框包裹元素，橡皮擦划过元素将其删除 | `src/board/keys.rs:328; shared-mock/guides/src/zh/06-boards.xml:13` | 是 |
| BD-017 | 画板右键上下文菜单（置顶/置底/锁定/复制为 PNG） | 选中图形右键打开上下文菜单 | 菜单包含复制、删除、编组、图层顺序、锁定、复制为 PNG/SVG 等项 | `src/board/chrome/context_menu.rs:38; shared-mock/guides/src/zh/06-boards.xml:17` | 是 |
| BD-018 | 画板禅模式（⌥Z）与只读查看模式（⌥R） | 在画板按 ⌥Z 切换禅模式，按 ⌥R 切换只读查看模式 | 禅模式精简工具栏，只读模式禁止修改元素 | `tools/harness/board_modes.py:1; src/board/keys.rs:65` | 是 |
| BD-019 | 画板快捷键帮助弹窗（?） | 在画板按 ? 键打开快捷键说明，按 Esc 关闭 | 弹出画板快捷键帮助对话框，Esc 关闭 | `src/board/keys.rs:82; shared-mock/guides/src/zh/06-boards.xml:18` | 是 |
| BD-020 | 画板修改自动保存并在刷新后保留 | 在新建画板绘制矩形，等待 2 秒后刷新页面 | 刷新后矩形仍存在于画板中 | `shared-mock/guides/src/zh/06-boards.xml:12` | 是 |
| BD-021 | 文档内嵌入式画板双击/点「编辑」进入与退出 | 打开「画板」指南文档，悬停嵌入式画板点「编辑」进入画板，再退出返回文档 | 进入全屏画板编辑，退出后文档缩略图更新 | `shared-mock/guides/src/zh/06-boards.xml:12; src/editor/board.rs:1` | 是 |
| BD-022 | 画板导出为 PNG / SVG / .excalidraw 文件 | 在画板菜单点击导出图像（⇧⌘E）或文档「…」›「导出」 | 打开导出弹窗并可下载 PNG/SVG/.excalidraw | `tools/harness/board_export.py:1; src/docmenu.rs:554` | 是 |

## 评论（18 条）

| ID | 标题 | 步骤 | 预期结果（桌面为准） | 桌面依据 | Web 适用 |
|---|---|---|---|---|---|
| CM-001 | 选中文字按 ⌘⌥M 添加行内评论并提交 | 在文档输入「需要评审的一段」，选中「评审」按 ⌘⌥M，输入「请确认」并提交 | 右侧评论栏展开，被评文字出现浅蓝高亮下划线，评论卡片显示「请确认」 | `src/editor/keymap.rs:139; shared-mock/guides/src/zh/02-writing.xml:79` | 是 |
| CM-002 | 通过浮动工具栏「评论」按钮添加行内评论 | 选中正文文字，点击浮动格式工具栏中的评论按钮，输入内容提交 | 成功创建评论并在右侧栏展示 | `shared-mock/guides/src/zh/02-writing.xml:79; src/editor/comments.rs:1` | 是 |
| CM-003 | 通过文档「…」›「全文评论」添加整页评论 | 点击文档顶栏「…」-> 选择「全文评论」，输入「整体不错」并提交 | 页面底部或评论区新增全文评论卡片 | `src/docmenu.rs:491; shared-mock/guides/src/zh/02-writing.xml:79` | 是 |
| CM-004 | 对已有评论进行回复（多条回复串） | 点击已有评论卡片中的回复输入框，输入「收到，已修改」并提交 | 同一评论线程下追加第二条回复 | `crates/core/src/editor/core.rs:1; shared-mock/guides/src/zh/02-writing.xml:80` | 是 |
| CM-005 | 编辑已有评论/回复内容 | 打开评论卡片/回复的「…」菜单 -> 点击「编辑」-> 修改文字并保存 | 评论内容更新为修改后的文字 | `src/editor/comments.rs:1051,1260; shared-mock/guides/src/zh/02-writing.xml:80` | 是 |
| CM-006 | 解决评论（✓）使其隐藏并进入「历史评论」 | 点击评论卡片右上角「✓」解决按钮 | 正文评论高亮消失，卡片从活跃评论栏移除，可在「…」›「历史评论」中查看 | `shared-mock/guides/src/zh/02-writing.xml:80; src/docmenu.rs:499` | 是 |
| CM-007 | 在「历史评论」中重新打开已解决的评论 | 打开「…」›「历史评论」，对已解决评论点击「重新打开」 | 评论重新回到活跃评论栏，正文高亮恢复 | `shared-mock/guides/src/zh/02-writing.xml:80; src/editor/comments.rs:1323` | 是 |
| CM-008 | 删除评论并支持通过 Toast 或 ⌘Z 撤销 | 在评论卡片「…」点击「删除评论」，检查正文高亮移除后按撤销 | 删除后线程与高亮消失，撤销可恢复原评论及锚点 | `crates/core/src/editor/core.rs:4735; shared-mock/guides/src/zh/02-writing.xml:80` | 是 |
| CM-009 | 对回复添加 👍 表情回应 | 悬停评论回复点击 👍 按钮 | 回复下方出现 👍 计数 1，再次点击取消 | `crates/core/src/comments.rs:822; shared-mock/guides/src/zh/02-writing.xml:80` | 是 |
| CM-010 | 收起与展开右侧评论栏（» 按钮与边缘悬浮计数标） | 有评论时点击评论栏「»」收起，再点击右侧边缘悬浮评论按钮 | 收起后边缘出现评论计数徽标，点击重新展开评论栏 | `tools/harness/comment_states.py:37; shared-mock/guides/src/zh/02-writing.xml:79` | 是 |
| CM-011 | 无评论的空白文档默认不显示边缘评论徽标 | 新建空白文档，检查页面右侧与顶栏 | 不出现无意义的评论计数徽标，仅可通过选区或「…」›「全文评论」添加 | `tools/harness/comment_states.py:37` | 是 |
| CM-012 | 评论栏「需要时打开」模式下悬停被评文字弹出悬浮预览卡 | 在设置›编辑将评论栏设为「需要时打开」，悬停已评论的高亮文字 | 评论栏保持收起，被评文字旁弹出悬浮预览卡支持快速回复/解决 | `tools/harness/comment_peek.py:31; shared-mock/guides/src/zh/02-writing.xml:79` | 是 |
| CM-013 | 空的新建评论草稿失焦自动消失 | 选中文字按 ⌘⌥M 打开新评论框但不输入文字，点击正文其他位置 | 空评论卡片自动关闭，不留下空线程 | `shared-mock/guides/src/zh/02-writing.xml:81` | 是 |
| CM-014 | 删除被评论正文后评论标记「原文已删除」不崩溃 | 对某词添加评论后删除整段被评论文字 | 不崩溃，评论保留引用原文并标记「原文已删除」 | `tools/harness/comment_draft_deleted.py:1; shared-mock/guides/src/zh/02-writing.xml:81` | 是 |
| CM-015 | 对整块对象（代码块/图片）通过块菜单或右键添加评论 | 插入代码块，打开块菜单点击「评论」并提交 | 整块左侧显示评论竖线并在评论栏关联该块 | `docs/ARCHITECTURE.md:87; shared-mock/guides/src/zh/02-writing.xml:79` | 是 |
| CM-016 | 阅读模式下仍可查看与添加评论 | 切换到阅读模式（⌃⌥V），选中文字添加评论 | 阅读模式禁止改正文但允许添加/回复评论 | `docs/ARCHITECTURE.md:93; src/editor/ctxmenu.rs:210` | 是 |
| CM-017 | 评论刷新后持久化保存 | 添加一条评论，等待自动保存后刷新页面 | 刷新后评论内容与正文高亮锚点完好保留 | `crates/core/src/docxml.rs:1; shared-mock/guides/src/zh/02-writing.xml:81` | 是 |
| CM-018 | 评论回复内可划选复制文字不触发卡片拖拽 | 在评论卡片文字上双击或拖选并按 ⌘C | 正确选中并复制评论内的文字 | `tools/harness/comment_select_copy.py:1` | 是 |

## 搜索（18 条）

| ID | 标题 | 步骤 | 预期结果（桌面为准） | 桌面依据 | Web 适用 |
|---|---|---|---|---|---|
| SR-001 | 快捷键 ⌘J 打开全局文档搜索弹窗，Esc 关闭 | 按 ⌘J，观察搜索框聚焦，再按 Esc | 弹出全局搜索对话框并自动聚焦输入框，Esc 关闭 | `src/app.rs:227; shared-mock/guides/src/zh/08-organize.xml:16` | 是 |
| SR-002 | 点击顶栏搜索图标打开全局搜索 | 点击顶栏搜索按钮 | 弹出全局搜索对话框 | `shared-mock/guides/src/zh/08-organize.xml:16` | 是 |
| SR-003 | 空搜索词时展示最近访问的文档列表 | 打开两篇文档后按 ⌘J（不输入文字） | 搜索结果区展示最近访问过的文档 | `shared-mock/guides/src/zh/08-organize.xml:16; src/search.rs:61` | 是 |
| SR-004 | 按标题关键词搜索并高亮匹配，Enter 打开目标文档 | 按 ⌘J 输入「表格」，按 Enter | 结果中「表格、分栏、代码与公式」排在前列，按 Enter 打开该文档并关闭弹窗 | `shared-mock/guides/src/zh/08-organize.xml:16; src/search.rs:1284` | 是 |
| SR-005 | 按中文拼音首字母搜索标题（如输入 bj 搜到「笔记」/ bg 搜到「表格」） | 按 ⌘J 输入「bg」 | 命中标题含「表格」的文档 | `src/search.rs:1284; webapp/apps/web/src/shell/dev/e2e.mjs:83` | 是 |
| SR-006 | 全文正文内容搜索并展示上下文片段 | 按 ⌘J 输入正文专有词「Mermaid」或「Excalidraw」 | 命中包含该词的文档并在结果行展示带高亮的正文摘录 | `shared-mock/guides/src/zh/08-organize.xml:16` | 是 |
| SR-007 | 搜索选项「Aa」区分大小写开关 | 在搜索弹窗开启「Aa」按钮，搜索「MERMAID」与「Mermaid」 | 开启区分大小写后「MERMAID」与「Mermaid」命中结果不同 | `src/search.rs:61,1400; shared-mock/guides/src/zh/08-organize.xml:16` | 是 |
| SR-008 | 搜索选项「ab」全词匹配开关 | 开启「ab」全词匹配，搜索部分词根与完整词 | 全词匹配时仅命中完整单词 | `src/search.rs:63,1420; shared-mock/guides/src/zh/08-organize.xml:16` | 是 |
| SR-009 | 搜索选项「T」仅搜标题开关 | 开启「T」仅搜标题，输入仅在正文中出现的词 | 仅搜标题开启后不命中仅正文含该词的文档 | `src/search.rs:65; shared-mock/guides/src/zh/08-organize.xml:16` | 是 |
| SR-010 | 搜索结果键盘 ↑/↓ 切换选中项并用 Enter 打开 | 按 ⌘J 输入「Quiet」，按 ↓ 切换下一条结果再按 Enter | 打开第二条命中文档 | `src/search.rs:1` | 是 |
| SR-011 | 搜索无匹配结果时显示空状态提示 | 按 ⌘J 输入「xyz_nonexistent_99999」 | 显示无匹配结果空状态，不报错 | `src/search.rs:1` | 是 |
| SR-012 | 文档内查找（⌘F）：高亮匹配数与 Enter / Shift+Enter 上下跳转 | 打开「欢迎使用 Quiet」按 ⌘F 输入「Quiet」，按 Enter 与 Shift+Enter | 显示查找栏与匹配计数（如 1/N），Enter 跳转下一处，Shift+Enter 跳转上一处，Esc 关闭 | `src/app.rs:228; src/editor/find.rs:474; shared-mock/guides/src/zh/08-organize.xml:17` | 是 |
| SR-013 | 文档内查找支持正则表达式（.* 开关） | 在文档输入「abc123 def456」，按 ⌘F 开启「.*」正则开关并输入 [0-9]+ | 匹配到 123 和 456 两处 | `src/editor/find.rs:474; shared-mock/guides/src/zh/08-organize.xml:17` | 是 |
| SR-014 | 文档内查找替换（⌘⇧H）：单个替换 | 在新建文档输入「苹果 香蕉 苹果」，按 ⌘⇧H 查找「苹果」替换为「橘子」点「替换」 | 仅第一处「苹果」被替换为「橘子」，第二处保留 | `src/app.rs:229; shared-mock/guides/src/zh/08-organize.xml:17` | 是 |
| SR-015 | 文档内查找替换：全部替换与 ⌘Z 一次撤销 | 在「苹果 香蕉 苹果」中用 ⌘⇧H 全部替换为「梨子」，再按 ⌘Z | 两处均变为「梨子」，按 ⌘Z 还原 | `shared-mock/guides/src/zh/08-organize.xml:17` | 是 |
| SR-016 | 已删除至回收站的文档不再出现在全局搜索结果中 | 新建文档「唯一搜索词XYZ」-> 删除至回收站 -> 按 ⌘J 搜索「唯一搜索词XYZ」 | 全局搜索不返回已删除文档 | `crates/core/src/store.rs:8669` | 是 |
| SR-017 | 按文档属性 key:value 筛选搜索结果 | 按 ⌘J 输入带冒号的属性查询语法 | 支持属性过滤查询 | `src/search.rs:1450` | 是 |
| SR-018 | 网页搜索（右键选中词「网页搜索」） | 选中文字点击右键「网页搜索」 | 调用默认浏览器用设置的搜索引擎打开搜索页 | `src/settings.rs:2150; AGENTS.md:62` | 否（涉及打开外部浏览器搜索引擎（桌面外链规则不适用/无需在 Web 内测外部网站）） |

## 标签页和分屏（18 条）

| ID | 标题 | 步骤 | 预期结果（桌面为准） | 桌面依据 | Web 适用 |
|---|---|---|---|---|---|
| TS-001 | ⌘-点击侧栏文档在新标签页中打开 | 打开「欢迎使用 Quiet」，再按住 ⌘ 点击「写作、格式与内容块」 | 顶部出现标签栏并包含 2 个标签页 | `tools/harness/tabs_splits.py:95; shared-mock/guides/src/zh/08-organize.xml:19` | 是 |
| TS-002 | 右键侧栏文档选择「在新标签页中打开」 | 右键侧栏中另一篇文档 -> 点击「在新标签页中打开」 | 新增一个标签页打开该文档 | `src/sidebar.rs:1022; shared-mock/guides/src/zh/08-organize.xml:19` | 是 |
| TS-003 | 点击标签页切换与数字快捷键（⌘1 / ⌘2）切换 | 打开 2 个标签页，点击第一个标签或按 ⌘1 / ⌘2 | 活动标签页与下方编辑器内容随之切换 | `src/tabs.rs:64; tools/harness/tabs_splits.py:95` | 是 |
| TS-004 | 关闭当前标签页（关闭按钮或 ⌥W / ⌘W） | 打开 2 个标签页后点击当前标签关闭按钮（或按 ⌥W） | 当前标签页关闭，自动切换到剩余标签页 | `src/tabs.rs:58; webapp/apps/web/src/shell/dev/e2e.mjs:73` | 是 |
| TS-005 | 重新打开最近关闭的标签页（⌘⇧T） | 关闭一个标签页后按 ⌘⇧T | 刚关闭的文档标签页重新恢复打开 | `src/tabs.rs:60; tools/harness/tabs_splits.py:95` | 是 |
| TS-006 | 标签页右键菜单：关闭其他标签页、关闭右侧标签页 | 打开 3 个标签页，右键第一个标签点击「关闭其他标签页」 | 仅保留第一个标签页，其余全部关闭 | `src/tabs.rs:1047-1060` | 是 |
| TS-007 | 标签页右键「固定标签页」后不被普通点击替换 | 右键标签页点击「固定」，再普通点击侧栏另一篇文档 | 固定标签页保持保留，新文档在新标签页打开 | `src/tabs.rs:1062; shared-mock/guides/src/zh/08-organize.xml:19` | 是 |
| TS-008 | 同一文档重复 ⌘-点击聚焦已有标签而不重复开两个 | 已打开「欢迎使用 Quiet」标签后再次 ⌘-点击它 | 聚焦已有标签页，标签总数不增加 | `tools/harness/tab_overflow.py:71; shared-mock/guides/src/zh/08-organize.xml:19` | 是 |
| TS-009 | 中键点击标签页快速关闭 | 打开 2 个标签页，用鼠标中键点击其中一个标签 | 该标签页被关闭 | `shared-mock/guides/src/zh/08-organize.xml:19` | 是 |
| TS-010 | 右键「在右侧打开」或快捷键向右分屏 | 右键侧栏文档选择「在右侧打开」（或按分屏快捷键 ⌘\） | 主区域拆分为左右两个 pane，中间出现可拖动分屏线 | `src/sidebar.rs:1025; tools/harness/tabs_splits.py:95` | 是 |
| TS-011 | 拖动分屏分隔线调整左右面板宽度 | 分屏后按住中间分屏线向左拖动 150px 释放 | 左侧面板变窄、右侧面板变宽 | `shared-mock/guides/src/zh/08-organize.xml:19; webapp/apps/web/src/shell/dev/e2e.mjs:77` | 是 |
| TS-012 | 双击分屏分隔线恢复左右等宽 | 拖偏分屏线后双击分隔线 | 左右两个分屏面板恢复近似等宽（50% / 50%） | `shared-mock/guides/src/zh/08-organize.xml:19` | 是 |
| TS-013 | 同一文档在左右分屏同时打开并实时同步编辑 | 左右分屏打开同一篇文档，在左屏输入「实时同步测试」 | 右屏无需刷新即实时显示「实时同步测试」 | `tools/harness/tabs_splits.py:95; shared-mock/guides/src/zh/08-organize.xml:19` | 是 |
| TS-014 | 标签页右键「向下分屏」上下分屏 | 右键标签页点击「向下分屏」 | 主区域拆分为上下两个面板 | `src/tabs.rs:1070` | 是 |
| TS-015 | 拖动标签页重排标签顺序 | 打开 2 个标签页，拖动第二个标签到第一个标签左侧释放 | 两个标签页顺序互换 | `tools/harness/tab_overflow.py:99; shared-mock/guides/src/zh/08-organize.xml:19` | 是 |
| TS-016 | 导航历史后退/前进（⌘[ / ⌘]）与上级目录（⌘↑） | 依次打开两篇文档后按 ⌘[ 后退再按 ⌘] 前进 | 按浏览历史在两篇文档间来回切换 | `src/nav_history.rs:87; shared-mock/guides/src/zh/08-organize.xml:15` | 是 |
| TS-017 | 重启/刷新后恢复上次打开的标签页与分屏布局 | 打开 2 个标签页后刷新页面 | 刷新后标签页布局得到恢复 | `tools/harness/restore_place.py:53; shared-mock/guides/src/zh/08-organize.xml:19` | 是 |
| TS-018 | 将标签页拖出窗口生成独立新窗口 | 按住标签页拖到窗口外部释放 | 创建新的原生桌面窗口承载该标签页 | `shared-mock/guides/src/zh/08-organize.xml:19` | 否（浏览器单标签页无法脱离宿主窗口创建原生独立窗口） |

## 版本历史（12 条）

| ID | 标题 | 步骤 | 预期结果（桌面为准） | 桌面依据 | Web 适用 |
|---|---|---|---|---|---|
| VH-001 | 通过文档「…」›「版本历史」打开版本历史抽屉 | 打开文档，点击顶栏「…」-> 选择「版本历史」 | 右侧弹出版本历史抽屉，按天倒序列出快照或提示暂无历史 | `src/docmenu.rs:483; src/history.rs:692; shared-mock/guides/src/zh/09-data.xml:26` | 是 |
| VH-002 | 编辑保存后产生历史快照并在抽屉中可见 | 修改文档正文等待保存，再做第二次保存或手动保存版本，打开版本历史 | 版本历史列表中出现之前的快照条目及时间戳 | `crates/core/src/versions.rs:285; docs/ARCHITECTURE.md:44` | 是 |
| VH-003 | 点击历史快照在原地只读预览历史内容 | 在版本历史抽屉点击一个历史快照 | 主编辑区原地进入只读预览模式展示该版本内容，且不可编辑 | `docs/ARCHITECTURE.md:46; shared-mock/guides/src/zh/09-data.xml:26` | 是 |
| VH-004 | 预览历史版本时支持开启/关闭改动高亮（Diff） | 预览历史版本时切换改动高亮开关 | 新增/修改的块显示差异高亮 | `docs/ARCHITECTURE.md:48; src/history.rs:1` | 是 |
| VH-005 | 预览历史版本按 Esc 或点返回恢复当前可编辑文档 | 处于历史版本预览态时按 Esc | 退出预览，恢复原文档正文、光标与撤销栈 | `docs/ARCHITECTURE.md:46; shared-mock/guides/src/zh/09-data.xml:26` | 是 |
| VH-006 | 一键恢复到选中的历史版本 | 选中历史快照点击「恢复此版本」并确认 | 正文回退到该快照内容，同时将恢复前的正文保留为新快照 | `docs/ARCHITECTURE.md:44; shared-mock/guides/src/zh/09-data.xml:26` | 是 |
| VH-007 | 为历史版本命名（保存具名版本） | 在版本历史抽屉点击「保存当前版本」或给快照命名「初稿完成」 | 快照条目显示自定义名称「初稿完成」 | `crates/core/src/versions.rs:367; crates/core/src/history_ops.rs:297` | 是 |
| VH-008 | 将历史版本「另存为副本」创建新文档 | 在历史快照菜单点击「另存为副本」 | 同级目录新增一篇含该快照内容的独立文档，原文档不变 | `src/history.rs:715; shared-mock/guides/src/zh/09-data.xml:26` | 是 |
| VH-009 | 删除单条历史快照 | 在历史快照菜单点击「删除」 | 该条快照从历史列表中移除 | `src/history.rs:720` | 是 |
| VH-010 | 顶层文件夹「…」›「版本历史」查看文件夹级改动 | 打开顶层文件夹菜单点击「版本历史」 | 列出文件夹级改动记录与涉及文件，支持查看与恢复 | `src/local_folders.rs:375; crates/core/src/history_ops.rs:358` | 是 |
| VH-011 | 版本历史随文档移入回收站并恢复保留 | 产生历史快照后删除文档到回收站，再从回收站恢复 | 恢复后文档原有的历史快照仍然完整 | `crates/core/src/versions.rs:343` | 是 |
| VH-012 | 顶层文件夹版本历史「导出为 Git 仓库」 | 在文件夹版本历史抽屉点击「导出为 Git 仓库」 | 按每次改动生成一个 Git commit 导出到本地目录 | `shared-mock/guides/src/zh/09-data.xml:26` | 否（依赖本地文件系统写入裸/工作区 Git 仓库目录） |

## 回收站（10 条）

| ID | 标题 | 步骤 | 预期结果（桌面为准） | 桌面依据 | Web 适用 |
|---|---|---|---|---|---|
| TR-001 | 打开回收站查看已删除文档列表 | 删除一篇新建文档后，进入设置/侧栏的「回收站」 | 回收站列表中显示刚删除的文档及其删除时间 | `src/trash.rs:245; shared-mock/guides/src/zh/08-organize.xml:20` | 是 |
| TR-002 | 从回收站恢复单个文档回到原目录 | 在回收站右键已删除文档点击「恢复」 | 文档从回收站消失并重新出现在原文件夹中，正文完整 | `src/trash.rs:250; crates/core/src/store.rs:8669` | 是 |
| TR-003 | 原父文件夹已删除时恢复文档落至顶层目录 | 新建文件夹 A 与其中文档 B -> 先删 B 再删 A -> 仅恢复 B | 文档 B 成功恢复到顶层文件夹根目录下 | `crates/core/src/store.rs:8926; shared-mock/guides/src/zh/08-organize.xml:20` | 是 |
| TR-004 | 从回收站彻底删除单个文档（二次确认） | 在回收站右键已删除文档点击「彻底删除」并确认 | 文档从回收站永久移除 | `src/trash.rs:255; shared-mock/guides/src/zh/08-organize.xml:20` | 是 |
| TR-005 | 清空回收站移除全部已删除条目 | 删除两篇文档后进入回收站点击「清空回收站」并确认 | 回收站变为空状态 | `src/trash.rs:245; shared-mock/guides/src/zh/08-organize.xml:20` | 是 |
| TR-006 | 删除整个文件夹后可在回收站恢复文件夹及其子文档 | 新建含文档的子文件夹 -> 删除该文件夹 -> 在回收站恢复 | 文件夹与内部子文档一并恢复 | `crates/core/src/store.rs:8669` | 是 |
| TR-007 | 回收站自动清理保留天数设置（默认 30 天，可自定义 1–30 天） | 在回收站点击自动清理保留天数设置菜单，修改为 7 天 | 保留天数更新为 7 天并持久化 | `src/trash.rs:270-304; shared-mock/guides/src/zh/08-organize.xml:20` | 是 |
| TR-008 | 空回收站显示友好的空状态提示 | 在全新未删除任何文件的库中打开回收站 | 显示「回收站为空」等提示且无报错 | `src/trash.rs:1` | 是 |
| TR-009 | 删除当前正在编辑的文档后视图自动切换不留白屏 | 打开新建文档并在侧栏右键删除它 | 关闭已删文档视图并切到相邻文档或文件夹页，无错误 | `src/app.rs:1; src/sidebar.rs:1145` | 是 |
| TR-010 | 回收站中按关键字筛选已删除条目 | 删除多篇不同名文档后在回收站搜索框筛选 | 仅展示标题匹配的已删除文档 | `src/trash.rs:1` | 是 |

## 设置（26 条）

| ID | 标题 | 步骤 | 预期结果（桌面为准） | 桌面依据 | Web 适用 |
|---|---|---|---|---|---|
| ST-001 | 点击侧栏设置图标或按 ⌘, 打开设置页并返回 | 按 ⌘, 或点击侧栏底部设置按钮，再点返回按钮 | 进入设置页显示分类导航（通用/外观/编辑/快捷键/同步/网络与隐私/关于等），返回回到原页 | `src/app.rs:219; src/settings.rs:777` | 是 |
| ST-002 | 通用 › 界面语言切换（简体中文 <-> English）实时更新文案 | 在「设置 › 通用」切换界面语言为 English，验证菜单/侧栏变英文后再切回简体中文 | 界面所有标签即时刷新为所选语言，刷新后保持 | `src/settings.rs:2115; shared-mock/guides/src/zh/10-personalize.xml:10` | 是 |
| ST-003 | 通用 › 你的资料修改昵称用于评论署名 | 在「设置 › 通用 › 你的资料」修改昵称为「测试作者」，回到文档发一条评论 | 昵称保存成功，新评论署名显示「测试作者」 | `src/profile_ui.rs:39; shared-mock/guides/src/zh/10-personalize.xml:10` | 是 |
| ST-004 | 外观 › 明暗模式切换（跟随系统 / 浅色 / 深色）与 ⌃⌘D 快捷键 | 在「设置 › 外观」依次切换浅色、深色、跟随系统 | 页面根元素主题属性与背景色即时切换为浅色/深色 | `src/settings.rs:2304; src/app.rs:256` | 是 |
| ST-005 | 外观 › 四套内置文档主题切换（Craft / 飞书 / Notion / Obsidian） | 在「设置 › 外观」切换四套内置主题并返回文档检查 | 文档容器样式类（如 .q-look-craft / .q-look-feishu / .q-look-notion / .q-look-obsidian）随主题变化 | `src/settings.rs:2450; shared-mock/guides/src/zh/10-personalize.xml:3` | 是 |
| ST-006 | 外观 › 正文字号（小/标准/大/特大）与实时缩放（⌘+ / ⌘- / ⌘0） | 在「设置 › 外观」切换正文字号，在文档内按 ⌘+、⌘-、⌘0 | 文档正文字号按设定缩放并显示缩放比例徽标，⌘0 归零 | `src/settings.rs:2360; tools/harness/text_zoom.py:70` | 是 |
| ST-007 | 外观 › 行高、段距与默认页面宽度设置 | 在「设置 › 外观」修改行高（紧凑/标准/宽松）、段距与默认页面宽度 | 设置生效并在打开文档时应用对应排版参数 | `src/settings.rs:2380-2410` | 是 |
| ST-008 | 外观 › 文档信息栏开关与标题大小设置 | 在「设置 › 外观」切换「文档信息」开关与标题大小（默认/小/隐藏） | 文档标题下方创建/修改时间栏随之显示或隐藏 | `src/settings.rs:2420; shared-mock/guides/src/zh/08-organize.xml:18` | 是 |
| ST-009 | 外观 › 目录位置设置（左侧 / 右侧 / 关闭） | 在「设置 › 外观」将目录位置依次改为右侧、关闭、左侧 | 文档目录栏按配置显示在左侧、右侧或隐藏 | `src/settings.rs:2435; src/editor/catalogue.rs:1` | 是 |
| ST-010 | 外观 › 界面字体、文档字体、代码字体与界面大小切换 | 在「设置 › 外观」切换界面大小（小/默认/大）与字体选项 | 界面缩放与文档字体设置保存并生效 | `src/settings.rs:2330-2355; tools/harness/doc_fonts.py:146` | 是 |
| ST-011 | 编辑 › Markdown 快捷输入开关关闭后「# 」不再转换 | 在「设置 › 编辑」关闭「Markdown 快捷输入」，回文档空段输入「# 测试」 | 保留纯文本「# 测试」，不再转为一级标题 | `src/settings.rs:2195; crates/core/src/editor/core.rs:5725` | 是 |
| ST-012 | 编辑 › 代码块自动换行与缩进设置（4 空格 / 2 空格 / Tab） | 在「设置 › 编辑」更改代码块自动换行开关与缩进宽度 | 配置持久化并在代码块编辑时生效 | `src/settings.rs:2225; shared-mock/guides/src/zh/10-personalize.xml:10` | 是 |
| ST-013 | 编辑 › 快捷新建默认类型（记住上次 / 文档 / Markdown） | 在「设置 › 编辑」将快捷新建默认类型设为「Markdown」，再按快捷新建 | 新建出 Markdown 文档 | `src/settings.rs:2215; shared-mock/guides/src/zh/05-markdown.xml:2` | 是 |
| ST-014 | 编辑 › 图片默认宽度与默认对齐设置 | 在「设置 › 编辑」修改新图片默认宽度（如 50%）与默认对齐（左对齐/居中） | 设置保存成功 | `src/settings.rs:2245` | 是 |
| ST-015 | 编辑 › 评论栏默认行为（始终打开 / 需要时打开） | 在「设置 › 编辑」切换评论栏行为选项 | 设置保存并影响文档页评论栏初始展开状态 | `src/settings.rs:2255; shared-mock/guides/src/zh/02-writing.xml:80` | 是 |
| ST-016 | 编辑 › 本地版本历史开关与保留数量（1–30）设置 | 在「设置 › 编辑」调整版本保留数量步进器并检查「清除本地版本」按钮 | 保留数量可调且持久化 | `src/settings.rs:2589-2617` | 是 |
| ST-017 | 编辑 › Vim 编辑模式开关（⌘⇧J）与基本 hjkl / i / Esc 操作 | 开启 Vim 模式，在文档按 Esc 进入 NORMAL 模式，按 j/k 移动、i 进入 INSERT | 右下角显示 NORMAL/INSERT 状态标，基本 Vim 移动与插入正常 | `src/editor/vim.rs:17; tools/harness/vim_keys.py:64; shared-mock/guides/src/zh/10-personalize.xml:8` | 是 |
| ST-018 | 快捷键设置页：搜索筛选、分组展示与恢复默认 | 打开「设置 › 快捷键」，在搜索框输入「搜索」或「粗体」 | 实时过滤出匹配的快捷键行，支持录制与恢复默认 | `src/shortcuts.rs:749-809; shared-mock/guides/src/zh/10-personalize.xml:6` | 是 |
| ST-019 | 网络与隐私 › 自动下载网络图片与匿名使用统计开关 | 打开「设置 › 网络与隐私」切换各隐私开关 | 开关可正常切换并持久化 | `src/settings.rs:2163-2181` | 是 |
| ST-020 | 关于页：显示版本号与「导入最新的开始指南」按钮 | 打开「设置 › 关于」，查看版本号并点击「导入最新的开始指南」 | 显示当前版本号；点击导入后在库中新增一份最新的开始指南文件夹 | `src/settings.rs:2635; shared-mock/guides/src/zh/10-personalize.xml:10` | 是 |
| ST-021 | 更新日志页：展示版本历史说明列表 | 打开「设置 › 更新日志」 | 列出可折叠的各版本更新日志 | `src/releases.rs:155; tools/harness/changelog_scroll.py:1` | 是 |
| ST-022 | 通用 › 保持在系统托盘运行与开机自启动 | 在「设置 › 通用」切换系统托盘与开机自启动 | 控制桌面系统托盘驻留和 OS 登录启动项 | `src/settings.rs:2125` | 否（浏览器无系统托盘与开机自启动能力） |
| ST-023 | 快速笔记全局快捷键（⌥Space）与独立快速笔记窗口 | 在任意其他应用按 ⌥Space 唤起快速笔记小窗 | 置顶弹出独立快速笔记窗口 | `src/shortcuts.rs:797; src/settings.rs:2565` | 否（浏览器无法注册系统级全局热键和跨应用悬浮窗） |
| ST-024 | 桌面软件自动检查更新、签名校验与版本回退 | 在「设置 › 关于」检查更新或在更新日志回退上一版安装包 | 下载校验签名安装包并重启更新 | `src/settings.rs:2640; src/releases.rs:160` | 否（Web 端由服务器直接部署新版本，无桌面安装包自更新机制） |
| ST-025 | 网络与隐私 › 系统/HTTP/SOCKS 代理配置 | 在「设置 › 网络与隐私」填写自定义 HTTP/SOCKS 代理地址 | 客户端出站网络请求经由指定代理转发 | `src/cloud/ui/page.rs:595` | 否（浏览器禁止网页代码配置底层系统/SOCKS 代理（桌面版已在 wasm 隐藏）） |
| ST-026 | Agent 设置页：安装本地 quiet CLI 命令到 PATH | 打开「设置 › Agent」点击「安装命令行工具」 | 在 ~/.local/bin 创建 quiet 符号链接 | `src/agent_connect.rs:111; README.md:156` | 否（浏览器无法在宿主操作系统安装本地 CLI 二进制与符号链接） |

## 同步和 E2EE（14 条）

| ID | 标题 | 步骤 | 预期结果（桌面为准） | 桌面依据 | Web 适用 |
|---|---|---|---|---|---|
| SY-001 | 未登录时「设置 › 同步」展示 Quiet 账号与自建服务器入口 | 未登录状态下打开「设置 › 同步」 | 展示登录/云同步说明，提供 Quiet 账号登录与自建服务器入口 | `src/cloud/ui/page.rs:28; src/cloud/ui/own.rs:1` | 是 |
| SY-002 | 未登录时本地 OPFS 文件夹正常编辑并提示仅存于本浏览器 | 未登录状态编辑文档并检查同步状态 | 本地库标记为未登录/仅本地，编辑保存在浏览器 OPFS 中 | `src/cloud/web.rs:1; webapp/packages/backend-web/test/e2e.mjs:41` | 是 |
| SY-003 | 自建服务器连接入口：粘贴配对链接校验格式 | 在「设置 › 同步」切至「自建服务器」，输入无效链接并提交 | 显示明确的链接格式错误提示而不崩溃 | `src/cloud/ui/own.rs:1; README.md:177` | 是 |
| SY-004 | 登录后新建云端文件夹并在多端同步 | 使用测试账号在两个浏览器上下文登录，A 端新建云端文件夹与文档，检查 B 端 | B 端自动拉取该文件夹及文档正文 | `webapp/packages/backend-web/test/e2e.mjs:64-87; src/cloud/runtime.rs:1` | 是（fixme：需要预览站配置有效的 QUIET_TEST_TOKEN 测试登录密钥才能自动化多端云同步） |
| SY-005 | 多端实时同步（Live Feed）：A 端编辑实时推送到 B 端打开的页面 | A/B 两端同时打开同一云文档，A 端输入一段文字 | B 端无需刷新在数秒内收到并合并显示该段文字 | `webapp/packages/backend-web/test/e2e.mjs:89-99; src/cloud/runtime.rs:1` | 是（fixme：需要登录同一云账号的双端同步环境（QUIET_TEST_TOKEN）） |
| SY-006 | 并发编辑同段冲突解决横幅（保留本地 / 用对方的 / 都保留） | 两台设备离线修改同一段落后先后上线同步 | 出现冲突提示横幅与侧栏黄点，提供「保留这台设备的」「用对方的」「都保留」选项 | `src/cloud/ui/conflict.rs:1; src/cloud/ui/page.rs:615` | 是（fixme：需要已登录双端并发同步触发真实冲突） |
| SY-007 | 同步设置 ›「云端空间」查看用量与清理旧历史/回收站 | 登录后进入「设置 › 同步 › 云端空间」 | 展示云端已用空间分布，支持清理旧版本历史与清空云端回收站 | `src/cloud/ui/space.rs:1; shared-mock/guides/src/zh/09-data.xml:26` | 是（fixme：需要已登录云账号） |
| SY-008 | 同步设置 ›「已登录设备」查看与全部退出登录 | 登录后进入「设置 › 同步 › 已登录设备」 | 列出当前账号下所有设备，支持单设备或全部退出 | `src/cloud/ui/page.rs:28; webapp/packages/backend-web/test/e2e.mjs:123` | 是（fixme：需要已登录云账号） |
| SY-009 | 同步设置 ›「导出云端数据」打包下载全部云端笔记 | 登录后进入「设置 › 同步 › 导出你的数据」点击打包下载 | 服务端打包并下载完整云端归档 | `src/cloud/ui/page.rs:90,193` | 是（fixme：需要已登录云账号） |
| SY-010 | E2EE 端到端加密：查看加密状态与恢复码 | 登录后进入「设置 › 同步 › 端到端加密」 | 展示当前设备加密密钥状态与恢复码备份/恢复入口 | `src/cloud/e2ee.rs:1; src/cloud/ui/e2ee.rs:1` | 是（fixme：需要已登录云账号） |
| SY-011 | E2EE 新设备配对：4 位 SAS 验证码确认与 180 秒超时 | 新设备加入已启用 E2EE 的账号，在旧设备核对 4 位数字验证码并允许 | 密钥安全传输给新设备，同步解密恢复正常 | `src/cloud/e2ee.rs:57; src/cloud/ui/e2ee.rs:1` | 是（fixme：需要双端已登录云账号与 E2EE 密钥会话） |
| SY-012 | E2EE 使用恢复码或恢复密码在新设备恢复密钥 | 在新设备输入正确恢复码/恢复密码 | 本地解密成功并拉取云端加密文档 | `src/cloud/e2ee.rs:70; src/cloud/ui/e2ee.rs:1` | 是（fixme：需要已登录云账号与有效恢复码） |
| SY-013 | 侧栏同步状态指示器（同步中旋转 / 离线云斜线 / 需处理黄点） | 观察不同同步状态下的侧栏文件夹图标 | 正常同步完成后静默，离线显示断网云标，冲突/锁定/配额满显示黄色提示点 | `src/cloud/ui/sidebar.rs:1-50` | 是（fixme：需要已登录云同步状态流转） |
| SY-014 | 桌面端「镜像到 Git 仓库」单向推送（带钥匙串令牌） | 在「设置 › 同步」文件夹菜单配置 HTTPS Git 仓库地址与访问令牌 | 每次同步后自动向远程 Git 仓库推送快照（每分钟限流一次） | `src/mirror_settings.rs:1-120; shared-mock/guides/src/zh/09-data.xml:26` | 否（桌面专用功能，依赖系统钥匙串存储 Git Token 且浏览器受 CORS/本地 Git 限制） |

## 登录（8 条）

| ID | 标题 | 步骤 | 预期结果（桌面为准） | 桌面依据 | Web 适用 |
|---|---|---|---|---|---|
| AU-001 | 未登录状态打开登录入口展示 Google / Apple / 邮箱登录方式 | 点击侧栏账号入口或「设置 › 同步」中的登录按钮 | 显示登录界面，包含 Google、Apple 及邮箱验证码登录入口 | `src/cloud/auth.rs:1; src/cloud/ui/email.rs:1; shared-mock/guides/src/zh/09-data.xml:26` | 是 |
| AU-002 | 邮箱登录：输入非法邮箱格式提示校验错误 | 在邮箱登录输入框输入「not-an-email」并点击继续 | 阻止发送并给出邮箱格式错误提示 | `src/cloud/ui/email.rs:1-60` | 是 |
| AU-003 | 邮箱 OTP 6 位验证码登录流程 | 输入真实邮箱获取 6 位验证码，输入第 6 位后自动校验登录 | 自动提交验证并进入已登录状态，侧栏显示账号信息 | `src/cloud/ui/email.rs:1-60` | 是（fixme：需要真实收信邮箱获取动态 6 位 OTP 验证码） |
| AU-004 | Google OAuth 登录流程 | 点击「使用 Google 登录」完成第三方授权回调 | 回调成功并建立登录态 | `src/cloud/auth.rs:1` | 是（fixme：需要真实 Google 账号与 OAuth 交互，无法在无凭证 CI/headless 中自动完成） |
| AU-005 | Apple Sign-In 登录流程 | 点击「使用 Apple 登录」完成第三方授权 | 回调成功并建立登录态 | `src/cloud/auth.rs:1` | 是（fixme：需要真实 Apple ID 与 OAuth 交互） |
| AU-006 | 退出登录清理云会话并提示未同步的本地改动 | 登录后点击账号菜单「退出登录」 | 如有未同步本地文件先警告，确认后退出回到未登录状态 | `src/sidebar.rs:145; src/cloud/web.rs:76` | 是（fixme：需要已登录账号状态） |
| AU-007 | 设置 › 同步 ›「登录方式」绑定额外登录方式与注销账号入口 | 登录后进入「登录方式」子页 | 列出已绑定登录方式，支持新增绑定与注销账号二次确认 | `src/cloud/ui/page.rs:28; src/cloud/ui/email.rs:1` | 是（fixme：需要已登录账号状态） |
| AU-008 | 会话过期后自动停止同步并提示重新登录 | 登录态失效后触发同步 | 收到过期事件后停止重试循环并提示重新登录 | `src/cloud/desktop.rs:95` | 是（fixme：需要模拟真实云端 token 过期响应） |

## 导入导出（16 条）

| ID | 标题 | 步骤 | 预期结果（桌面为准） | 桌面依据 | Web 适用 |
|---|---|---|---|---|---|
| IE-001 | 导出单篇文档为 Markdown（仅文本） | 打开文档，点击「…」›「导出」›「Markdown」（或侧栏右键「下载」›「Markdown」） | 触发 .md 文件下载，内容包含规范 Markdown 标题与正文 | `src/docmenu.rs:554; src/transfer.rs:1; shared-mock/guides/src/zh/09-data.xml:10` | 是 |
| IE-002 | 导出文档为 Markdown（含图片与附件） | 打开含图片的文档，导出 Markdown 选择包含所有内容/资源 | 触发带资源包（zip 或 md+assets）下载 | `shared-mock/guides/src/zh/05-markdown.xml:25; src/transfer.rs:1` | 是 |
| IE-003 | 文档「…」›「复制」›「复制为 Markdown」输出完整 Markdown | 打开「欢迎使用 Quiet」，点击「…」›「复制」›「复制为 Markdown」 | 剪贴板获得整篇文档的 Markdown 源码 | `src/docmenu.rs:450; crates/core/src/markdown.rs:1` | 是 |
| IE-004 | 文件夹「+」›「导入」›「Markdown 文件」导入 .md 文档 | 点击文件夹「+」›「导入」›「Markdown 文件」，通过 file input 上传测试 .md 文件 | 新文档导入成功并自动打开，正文与标题还原 | `src/transfer.rs:34; tools/harness/import_open.py:1` | 是 |
| IE-005 | 导入纯文本（.txt）文件为文档 | 通过导入菜单上传 .txt 文件 | 创建对应标题与段落的文档 | `src/transfer.rs:26; shared-mock/guides/src/zh/09-data.xml:3` | 是 |
| IE-006 | 导入飞书 DocxXML（.xml）文件并保留富文本结构 | 通过导入菜单上传合规的 DocxXML 文件 | 保留标题、列表、高亮块等全部 DocxXML 结构导入 | `src/transfer.rs:40; shared-mock/guides/src/zh/09-data.xml:3` | 是 |
| IE-007 | 导入 CSV 文件新建数据库（从 CSV 新建数据库）并自动推断列类型 | 点击「+」›「导入」›「从 CSV 新建数据库」，上传含姓名/数字/日期的 CSV 文件 | 自动创建数据库，生成对应字段且数值/日期类型推断正确 | `src/transfer.rs:43; crates/core/src/table/csv.rs:226; shared-mock/guides/src/zh/07-data-tables.xml:5` | 是 |
| IE-008 | 数据库导出为带 UTF-8 BOM 的 CSV 文件 | 打开数据库，点击「…」›「导出为 CSV」 | 下载 .csv 文件且包含当前视图的列与记录 | `src/table/menus.rs:376; crates/core/src/table/csv.rs:285` | 是 |
| IE-009 | 画板导出为 SVG 与 .excalidraw 文件 | 打开画板，导出为 SVG 与 .excalidraw | 触发对应格式文件下载，内容非空且格式合法 | `src/docmenu.rs:554; shared-mock/guides/src/zh/06-boards.xml:19` | 是 |
| IE-010 | 文档导出为 PDF（含可选页码） | 打开文档「…」›「导出」›「PDF」 | 生成 A4 PDF 文件 | `src/printing.rs:1; shared-mock/guides/src/zh/09-data.xml:10` | 否（桌面版依赖原生 WKWebView/WebView2 PrintToPdf，浏览器端无独立静默 PDF 引擎） |
| IE-011 | 文档打印（系统打印对话框） | 点击文档「…」›「导出」›「打印」 | 唤起系统打印预览与打印任务 | `src/printing.rs:1; shared-mock/guides/src/zh/09-data.xml:10` | 否（调用原生打印对话框，不适合 Web 端自动化且桌面规矩禁点打印） |
| IE-012 | 文件 › 打开外部 Markdown 文件（⌘O）原位编辑 | 按 ⌘O 选择本机任意 .md 文件 | 在标签页原位打开编辑，修改直接写回原路径 | `src/app.rs:221; shared-mock/guides/src/zh/05-markdown.xml:4` | 否（桌面版已在 wasm 禁用 ⌘O 打开本地单文件（src/app.rs:221）） |
| IE-013 | 从其他应用导入：自动扫描本机 Obsidian / Logseq / Typora / 思源笔记库 | 点击「从其他应用导入…」 | 自动发现本机其他笔记软件的本地库目录并支持原位打开或复制导入 | `src/import_sources.rs:1; shared-mock/guides/src/zh/09-data.xml:5` | 否（浏览器无法扫描用户本机磁盘发现其他桌面应用目录） |
| IE-014 | 导入文件夹（批量导入目录内 Markdown 与图片，跳过隐藏目录与 node_modules） | 选择含多个 .md 与图片及 node_modules 的目录导入 | 递归导入文档与图片，跳过隐藏文件夹与 node_modules | `src/transfer.rs:36; shared-mock/guides/src/zh/09-data.xml:4` | 是（fixme：需要浏览器目录选择器（webkitdirectory / showDirectoryPicker）交互） |
| IE-015 | 导入思源笔记 .sy.zip 导出包（含数据库转换与导入报告） | 上传思源笔记 .sy.zip 压缩包 | 解析文档与数据库并打开导入报告 | `src/siyuan.rs:1; tools/harness/import_open.py:1` | 是（fixme：需要思源 .sy.zip 专用夹具包与导入入口支持） |
| IE-016 | 导入 Obsidian 仓库保留 [[双链]] 与附件路径 | 导入含 [[wikilink]] 的 Obsidian 目录 | 点击双链可跳转目标文档，重命名自动更新双链 | `crates/core/src/markdown.rs:3900; shared-mock/guides/src/zh/05-markdown.xml:7` | 是（fixme：依赖目录导入选择器与多文件仓库夹具） |

## 离线（8 条）

| ID | 标题 | 步骤 | 预期结果（桌面为准） | 桌面依据 | Web 适用 |
|---|---|---|---|---|---|
| OF-001 | 断网状态下在本地 OPFS 库编辑文档自动保存 | 加载完成后将浏览器上下文置为 offline，打开文档输入「离线写下的内容」 | 编辑流畅无报错，不因断网阻断输入或保存 | `webapp/packages/backend-web/test/e2e.mjs:102; src/cloud/web.rs:1` | 是 |
| OF-002 | 断网编辑后刷新（恢复网络或缓存加载）本地 OPFS 修改完整保留 | 断网输入「离线持久化校验」等待保存 -> 恢复网络刷新页面 | 刷新后文档内仍包含「离线持久化校验」 | `webapp/packages/backend-web/test/e2e.mjs:51; src/cloud/web.rs:1` | 是 |
| OF-003 | 断网状态下新建文档、新建文件夹、重命名与删除均可用 | offline 状态下新建文件夹与文档、重命名并删除 | 所有本地库结构操作正常完成 | `src/cloud/web.rs:1; shared-mock/guides/src/zh/01-welcome.xml:2` | 是 |
| OF-004 | 断网状态下全局搜索（⌘J）与文档内查找（⌘F）正常工作 | offline 状态下按 ⌘J 搜索本地文档与按 ⌘F 页内查找 | 搜索结果正常返回，不依赖网络 | `src/search.rs:1; src/editor/find.rs:474` | 是 |
| OF-005 | 断网状态下编辑本地数据库与画板正常持久化 | offline 状态下打开数据库添加一条记录，并打开画板绘制矩形 | SQLite 与画板均在本地 OPFS 正常保存无报错 | `crates/core/src/table/sqlite.rs:985; shared-mock/guides/src/zh/06-boards.xml:12` | 是 |
| OF-006 | 断网状态界面出现离线状态提示并在恢复联网后消失 | 将浏览器上下文置为 offline 并派发 offline 事件，再恢复 online | 断网时显示离线提示/图标，恢复联网后恢复正常状态 | `webapp/packages/backend-web/test/e2e.mjs:103-114; src/cloud/ui/sidebar.rs:44` | 是 |
| OF-007 | 关闭「自动下载网络图片」后外链图片显示占位符而非发网络请求 | 在「设置 › 网络与隐私」关闭「自动下载网络图片」，粘贴外链图片地址 | 显示可点击加载的占位符，不自动下载外链图片 | `src/settings.rs:2167; shared-mock/guides/src/zh/04-media.xml:9` | 是 |
| OF-008 | 登录态断网编辑后恢复联网自动同步到另一端 | 登录态下 B 端断网编辑，恢复联网后检查 A 端 | 断网期间不上传，恢复联网后自动将离线改动同步至 A 端 | `webapp/packages/backend-web/test/e2e.mjs:102-115; src/cloud/desktop.rs:48` | 是（fixme：需要已登录双端云同步环境（QUIET_TEST_TOKEN）） |
