// 子页面列表 (src/editor/subpages.rs) and blocks this client keeps but can't show (render.rs `Raw`).
import type { BlockProps } from "../host";
import { tr } from "../host";
import { Icon } from "../ui/icon";

/** 16px page glyph, or the page's emoji icon. */
const PageIcon = ({ emoji }: { emoji: string | null }) => emoji ? <span className="qb-misc-sp-emoji">{emoji}</span> : <Icon name="doc" size={16} />;

/** The page's name as a small header, then one row per child page in a crisp box (hairline, radius 5);
 *  a row opens its page. The list comes from the library (`editor.subPages`). */
export function SubPageList({ editor, selected }: BlockProps) {
  const pages = editor.subPages?.() ?? [];
  const title = editor.session.title().map(s => s.text).join("").trim() || tr(editor, "未命名文档");
  return (
    <div className="qb-misc-sp" contentEditable={false}>
      <div className="qb-misc-sp-header"><span className="qb-misc-sp-page"><span className="qb-misc-sp-page-icon"><PageIcon emoji={editor.session.icon()} /></span><span className="qb-misc-sp-page-title">{title}</span></span></div>
      <div className="qb-misc-sp-box" data-selected={selected || undefined}>
        {pages.length === 0
          ? <div className="qb-misc-sp-empty">{tr(editor, "此文件夹中没有其他文档")}</div>
          : pages.map(p => (
            <div key={p.id} role="link" tabIndex={0} className="qb-misc-sp-row" onClick={() => editor.openDoc?.(p.id)} onKeyDown={e => { if (e.key === "Enter") editor.openDoc?.(p.id) }}>
              <span className="qb-misc-sp-icon"><PageIcon emoji={p.icon ?? editor.docIcon?.(p.id) ?? null} /></span>
              <span className="qb-misc-sp-title">{p.title.trim() || tr(editor, "未命名文档")}</span>
            </div>
          ))}
      </div>
    </div>
  );
}

/** An element this client keeps as written but can't edit (a sheet, a bookmark, an OKR…): its tag and
 *  the desktop's note; the text it holds, when any, under it. */
export function RawBlock({ block, editor, selected }: BlockProps) {
  const k = block.kind as { t: "raw"; tag: string; summary?: string };
  const summary = (k.summary ?? "").trim();
  return (
    <div className="qb-misc-raw" contentEditable={false} data-selected={selected || undefined}>
      <div>{tr(editor, "<{tag}> 本地版暂不支持编辑，已原样保留").replace("{tag}", k.tag)}</div>
      {summary && <div className="qb-misc-raw-summary">{summary}</div>}
    </div>
  );
}
