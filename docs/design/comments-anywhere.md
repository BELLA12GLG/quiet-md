# 评论加在任何元素上

状态：已实现（2026-12-18，分支 `comments-anywhere`，等用户看过界面再合 main）。上一版评论见 [comments.md](comments.md)。

用户反馈：希望表格单元格、图片等文档里的所有元素都能加评论。编辑器的行为照飞书。

## 0. 结论

现在已经能做到的：
- 正文文字（包括单元格里的文字）用标记 `Marks::comments` 当锚点。
- 图片、附件、视频、代码块、画板、数据库块、表格、分割线、倒计时可以整块评论，锚点是 `Block::comments`。

这次补上三种锚点：

| 锚点 | 存在哪 | DocxXML |
|---|---|---|
| **整个单元格**（一个或多个） | `TableCell::comments` | `<td comment-ids="c…">`（`<th>` 同样） |
| **代码块里的一段文字**（Mermaid 显示源码时也算） | 代码文字上的 `Marks::comments`：代码块只能有这一种标记 | `<pre><code>前<span comment-ids="c…">被评论的</span>后</code></pre>` |
| **容器整块**：分栏、栏、引用、高亮块 | `Block::comments`（和图片一样） | 容器标签上的 `comment-ids` |

公式本来就是一个行内对象（`InlineKind::Equation`），可以带文字标记，所以划选到公式就能整体评论。公式源码里的一部分不能单独评论：公式显示成渲染后的样子，划不出其中一段（飞书也一样）。代码块里的一段可以评论。

## 1. 为什么这样存

- **单元格锚点放在 `TableCell` 上**，不放在单元格里的段落上。
  - 增删行列、拖动、合并拆分时，`TableCell` 本身在移动，锚点自然跟着走，不用写位置变换。
  - 单元格内容清空、换成别的块，锚点还在。飞书的单元格评论也是这样。
  - 多选单元格评论：同一个 id 写在每个选中的格子上，一个讨论串有多个 span（和跨段文字评论一样）。
  - 合并单元格：被合并格子的锚点并到左上角的格子。拆分：锚点留在左上角。
- **代码块只能有评论标记**。不变量从「代码块文字没有标记」改成「代码块文字的标记只有 `comments`，没有样式」。打字、粘贴、切换语言、改成别的块时，样式照旧清掉，评论标记保留（`refit` 已经在做同样的事）。
- **旧版本读新文件**：
  - 旧版读代码块时会拼接子元素里的文字（`code_text`），所以 `<span>` 只是锚点丢了，代码一字不少。
  - `<td comment-ids>` 和容器上的 `comment-ids` 是未知属性，会被忽略。
  - 所以这次不需要升 `store::FORMAT`。

## 2. 模型和内核（`fdl_core`）

- `TableCell { …, comments: Vec<String> }`：排好序、去重；被合并盖住的格子没有锚点。
- `comments::Span` 加一个 `cell: Option<(usize, usize)>` 字段：单元格锚点是 `block` = 表格块的 id，`range = None`，`cell = Some((行, 列))`。`spans`、`anchored`、`strip`、`anchor_texts`（单元格的文字，空格子读作「单元格」）都要把它算进去。
- `comments::whole_block` 加上 Grid、Column、Quote、Callout。`marks_text` 不变。
- `Core::comment_targets` 返回的目标改成一个枚举：文字区间、整块、单元格。
  - 选中单元格（`cell_sel`）→ 每个选中的格子各一个单元格目标。现在的做法是标记格子里的文字，空格子就评不了。
  - 选中块（`block_sel`）→ 有整块锚点的块挂整块，其余标记文字；容器挂在容器本身。
  - 文字选区落在代码块里 → 代码的这段文字（不再是整块）；只有光标、没有选中文字时才是整块。
- 合并单元格的 Core 方法把被合并格子的 `comments` 并进左上角的格子。`fresh_ids`（复制、粘贴）去掉单元格锚点。
- **fuzz**：
  - `step` 加三个随机操作：评论随机选中的单元格、代码块里的一段、一个容器。
  - 不变量：正文和单元格上的每个 id 都有对应的讨论串；代码块的标记只有 comments；盖住的格子没有锚点。
  - 跑 `FDL_FUZZ_SEEDS=2000`。
- **DocxXML**：`all-blocks.xml` 加上单元格评论、代码一段评论和引用整块评论三种写法，逐字节原样往返。
- **Markdown**：正文不动，锚点照旧存在边车文件的 TextQuoteSelector 里。
  - `Quote` 加 `cell: Option<[usize; 2]>`（`#[serde(default)]`）：单元格锚点记住「第几块表格的第几行第几列」和格子文字，找回时先按位置，位置不在了再按文字。
  - 代码里的一段就是普通文字引用（代码在 Markdown 里是围栏块，文字原样）。
- **merge3**：`extract` / `apply` 处理单元格和代码区间，和上面边车文件的写法相同。

## 3. 界面（桌面）

- **入口**：
  - 块菜单（手柄）里的「评论」：所有块都有，包括容器。
  - 浮动工具条：选中图片、视频、附件时出现的工具条加评论按钮；选中单元格时的表格工具条加评论按钮。
  - ⌘⌥M（`AddComment`）：对当前选中的任何东西都有效（文字、块、单元格、代码里的一段）。
- **标记**，和文字评论用同一组颜色（`comment_bg` / `comment_bg_active` / `comment_line`）：
  - 图片、视频、附件、画板、数据库块：外面一圈 2px 描边，平时用淡色，讨论串被选中或鼠标停在卡片上时加深。
  - 单元格：底色 `comment_bg`，选中时 `comment_bg_active`。单元格自己设了底色时，评论底色叠在上面。
  - 代码块里的一段：和正文一样的下划线，选中时铺底色；整块评论的代码块保持右侧细竖线。
  - 容器：右侧细竖线，高度和容器一样（和代码块相同）。
- **卡片对齐**：单元格对齐到格子的上边，块对齐到块的上边。点卡片时选中对应的块或格子（`show_comment`），并滚动到可见。
- **原文已删除**：格子或块被删掉以后，讨论串在下一帧失去所有 span，按现在的规则变成「原文已删除」，弹提示条（可以撤销）。

## 4. CLI 和 MCP

```
quiet comment DOC#REF TEXT [--cell R,C | --cells R1,C1:R2,C2]   REF 是表格块；行列从 1 数
quiet comment DOC#REF TEXT --quote PHRASE                          代码块里也可以用 --quote
quiet comments DOC                                                 每条带 anchor：text / block / cell
```

`quiet comments` 的 JSON 给每个讨论串加 `anchors: [{ref, kind: "text"|"block"|"cell", cell?: [r, c], quote}]`。

## 5. 数据库的行、画板里的单个元素（这一轮一起做，2026-12-18 与「数据库」「画板」会话对定）

两者的讨论串都不在文档正文里，只能单独存放。数据怎么存、怎么改，用 `fdl_core` 里同一套 `Thread` 操作：`add_reply`、`edit_reply`、`delete_reply`、`solve`、`react`，存成 JSON 用 `Thread::to_json` / `from_json`（字段和 `<comment>` 一一对应，回复内容存的是 DocxXML 行内格式）。界面用同一个评论卡组件 `comment_card::ThreadCard`（组件库「评论卡」页有实例），文档评论栏的卡片也由同一组部件（`card`、`quote_line`、`input_box`、`send_row`）画出，所以评论在哪种元素上都长得一样。

- **数据库的行**（「数据库」会话做存储和界面，分支 feat/table-comments）：
  - `.sqlite` 加一张表：`_comments (id TEXT PRIMARY KEY, table_id INTEGER, rec_id INTEGER, field_id INTEGER, position INTEGER, thread TEXT)`。
    - `field_id` 为空表示评论整行；有值表示评论这一格，用字段 id 而不是字段名，改名不会丢。
    - 不升 FORMAT：老版本保存时原样保留以下划线开头的其他表，只是看不到评论。
  - 删掉行：讨论串留着，显示「原文已删除」。复制行：评论不跟着复制。删掉字段：那一格的评论退回成整行评论，引用里写上原字段名。
  - 同步：给 `_comments` 按讨论串 id 做三方合并（`comments::merge3`）。
  - 界面：行菜单加「评论」，行详情页底部显示讨论串，有评论的行在行首显示计数。
  - CLI：`quiet table comment DOC ROW TEXT [--field F]`；`quiet comments` 把数据库文件里的讨论串一起列出来（评论模块做）。
- **画板里的单个元素**（「画板」会话做画板内部和界面）：
  - 锚点存在元素的 `customData.quietComments = ["c…"]`，元素移动、编组、撤销时都跟着走，Excalidraw 会原样保留这个字段。
  - 复制、粘贴、复制一份出来的元素，要去掉这个键。元素被删掉：讨论串留着，显示「原文已删除」。
  - 讨论串存在哪：画板嵌在文档里，存在文档的 `<comments>`；单独的 `.excalidraw` 文件，存在旁注文件 `.quiet/comments/<设备>/<id>.json`。
  - 界面：选中元素后的工具条加「评论」，被评论的元素右上角显示一个角标；嵌在文档里时，卡片对齐到画板块。
  - CLI：`quiet comment DOC#REF --element ID`。

## 6. 网页端

网页、iPad、手机用的是同一个根 crate 的编辑器（GPUI），模型、DocxXML 和界面这次都跟着有了。网页端还要补两件事：
- 窄屏的评论面板里，引用文字要显示「单元格 · 第 2 行第 3 列」「图片 · a.png」这样的标签，用 `comments::anchor_label`。
- 网页同步（`quiet_web_sync`）只是原样转发 DocxXML，不用改。

上线后在网页上手测一遍。
