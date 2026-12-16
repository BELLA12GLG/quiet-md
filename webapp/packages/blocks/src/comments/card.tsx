// A thread's card in the 评论 pane (src/editor/comments.rs `thread_card`, `reply_row`, `draft_card`):
// flat with a 1px edge; under the pointer its tools; picked, lifted (`--shadow-picked`), its quote's
// bar in the comment colour and the 回复 box under its replies.
import { useEffect, useLayoutEffect, useRef, useState, type ComponentType, type KeyboardEvent, type ReactNode } from "react";
import type { Span } from "@quiet/core";
import type { BlockHost, Reply, Thread } from "../host";
import { tr } from "../host";
import { Button, ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuSeparator, ContextMenuTrigger, Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger, Popover, PopoverAnchor, PopoverContent, Tooltip } from "../ui/index";
import { Icon } from "../ui/icon";
import { REACTIONS, execComment, getCommentState, initial, me, plainOf, reactionsOf, sendDraft, setCommentState, spansOf, tint, useCommentState, when } from "./state";

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");
/** The pointer can rest on things (a mouse); on a touch screen what hover shows comes with a tap. */
export const canHover = () => typeof matchMedia !== "undefined" && matchMedia("(hover: hover)").matches;

export function Avatar({ name, size = 28 }: { name: string; size?: number }) {
  return <span className={`qb-comments-avatar qb-comments-av-${tint(name)}`} style={{ width: size, height: size, fontSize: Math.round(size * 0.45) }} aria-hidden>{initial(name)}</span>;
}

/** The quoted words: a short bar (the comment colour while picked) and one line, cut with … */
export function QuoteLine({ text, on, gone, editor }: { text: string; on: boolean; gone?: boolean; editor: BlockHost }) {
  return <div className="qb-comments-quote" data-on={on || undefined}>
    <span className="qb-comments-quote-bar" />
    {gone && <span className="qb-comments-gone">{tr(editor, "原文已删除")}</span>}
    <span className="qb-comments-quote-text" title={text}>{text}</span>
  </div>;
}

/** A reply's words: @ documents in the link colour opening theirs, line breaks kept. */
export function ReplyText({ spans, editor }: { spans: Span[]; editor: BlockHost }) {
  return <div className="qb-comments-text">{spans.map((s, i) => {
    const o = s.marks.inline;
    if (o?.t === "docLink") {
      const title = editor.docTitle?.(o.id) ?? o.title;
      return <a key={i} className="qb-comments-link" href="#" onClick={ev => { ev.preventDefault(); ev.stopPropagation(); editor.openDoc?.(o.id) }}>@{title}</a>;
    }
    // a formula by its source; a web link's words plain, as the desktop's card shows them (`shown_text`)
    if (o?.t === "equation") return <span key={i}>{o.latex}</span>;
    if (o) return null;
    return <span key={i}>{s.text}</span>;
  })}</div>;
}

/** The box a comment or reply is typed in: a line high, growing as it is typed in. Enter sends,
 *  Shift+Enter breaks the line (飞书), an IME's Enter only commits its words. */
export function Box({ value, onChange, placeholder, onSubmit, onEscape, autoFocus, onBlur, onFocus, inputRef }: {
  value: string; onChange(v: string): void; placeholder: string; onSubmit(): void; onEscape?(): void;
  autoFocus?: boolean; onBlur?(): void; onFocus?(): void; inputRef?: (el: HTMLTextAreaElement | null) => void;
}) {
  const ref = useRef<HTMLTextAreaElement | null>(null);
  useLayoutEffect(() => { const t = ref.current; if (t) { t.style.height = "0"; t.style.height = t.scrollHeight + "px" } }, [value]);
  useEffect(() => { const t = ref.current; if (autoFocus && t) { t.focus({ preventScroll: true }); t.setSelectionRange(t.value.length, t.value.length) } }, [autoFocus]);
  const key = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && e.keyCode !== 229) { e.preventDefault(); onSubmit() }
    else if (e.key === "Escape") { e.preventDefault(); onEscape?.() }
    e.stopPropagation();
  };
  return <div className="qb-comments-box" onClick={e => { e.stopPropagation(); ref.current?.focus() }}>
    <textarea ref={el => { ref.current = el; inputRef?.(el) }} rows={1} value={value} placeholder={placeholder} maxLength={20000}
      onChange={e => onChange(e.target.value)} onKeyDown={key} onBlur={onBlur} onFocus={onFocus} />
  </div>;
}

/** 取消 and 发送 (or 确认), at the right under a box. */
export function SendRow({ editor, onCancel, onSend, label }: { editor: BlockHost; onCancel(): void; onSend(): void; label: string }) {
  return <div className="qb-comments-send" onMouseDown={e => e.preventDefault()}>
    <Button variant="outline" size="sm" onClick={e => { e.stopPropagation(); onCancel() }}>{tr(editor, "取消")}</Button>
    <Button variant="primary" size="sm" onClick={e => { e.stopPropagation(); onSend() }}>{label}</Button>
  </div>;
}

/** A small tool of the pane: ghost icon-xs (24 square), its glyph `muted-foreground`; `lit` (your 👍
 *  given) in the comment colour on a pressed ground. */
function Tool({ icon, label, onClick, disabled, lit, turn, tip = true, ...rest }: { icon: string; label: string; onClick?(e: React.MouseEvent): void; disabled?: boolean; lit?: boolean; turn?: boolean; tip?: boolean } & Record<string, unknown>) {
  const b = <Button size="icon-xs" aria-label={label} disabled={disabled} selected={lit} data-lit={lit || undefined} className={cx("qb-comments-tool", turn && "qb-comments-turn")}
    onClick={e => { e.stopPropagation(); onClick?.(e) }} {...rest}><Icon name={icon} size={16} /></Button>;
  return tip && canHover() ? <Tooltip label={label}>{b}</Tooltip> : b;
}

function copy(text: string) { void navigator.clipboard?.writeText(text).catch(() => {}) }

export interface CardProps {
  editor: BlockHost;
  thread: Thread;
  quote: string;
  active: boolean;
  /** In the phone's sheet: tools and the reply box always shown. */
  sheet?: boolean;
  /** ↓ ↑ among the pane's threads (none past the ends). */
  onStep?(down: boolean): void;
  hasNext?: boolean; hasPrev?: boolean;
  onPick(id: string | null, how: "card" | "step"): void;
}

/** One thread's card. */
export function ThreadCard({ editor, thread: t, quote, active, sheet, onStep, hasNext, hasPrev, onPick }: CardProps) {
  const st = useCommentState(editor);
  const hovered = st.hover === t.id;
  const [reply, setReply] = useState("");
  const [editing, setEditing] = useState<{ reply: string; text: string } | null>(null);
  const [menu, setMenu] = useState(false);
  const replyBox = useRef<HTMLTextAreaElement | null>(null);
  const open = active || !!sheet;
  // off its words (another picked, the pane folded) a half-typed reply is dropped, as the desktop's one box is
  // and its box lets go of the caret, so a step to another thread leaves no caret behind
  useEffect(() => { if (!active) { setReply(""); setEditing(null); if (replyBox.current && document.activeElement === replyBox.current) replyBox.current.blur() } }, [active]);
  const many = t.replies.length > 3 && !open;
  const shown = many ? t.replies.slice(0, 1) : t.replies;
  const user = me(editor);
  const first = t.replies[0];

  // picking a card shows its reply box without taking the caret (as Feishu and the desktop): a click into the box does; 回复 and a quote reply focus it themselves
  const pick = () => { if (!active) onPick(t.id, "card") };
  const send = () => {
    if (!reply.trim()) return;
    execComment(editor, { op: "replyComment", id: t.id, author: user, spans: spansOf(reply) });
    setReply("");
  };
  const solve = () => { execComment(editor, { op: "solveComment", id: t.id, by: user }); onPick(null, "card") };
  const remove = () => { execComment(editor, { op: "deleteComment", id: t.id }); if (getCommentState(editor).active === t.id) onPick(null, "card") };
  const link = () => copy(`quietmd://open?doc=${encodeURIComponent(editor.path)}&comment=${t.id}`);
  const quoteReply = (name: string) => { pick(); setReply(`${tr(editor, "回复 ")}${name}：`); requestAnimationFrame(() => replyBox.current?.focus()) };
  const startEdit = (r: Reply) => { if (!active) onPick(t.id, "card"); setEditing({ reply: r.id, text: plainOf(r.spans) }) };
  const sendEdit = () => {
    if (!editing || !editing.text.trim()) return;
    execComment(editor, { op: "editReply", id: t.id, reply: editing.reply, spans: spansOf(editing.text) });
    setEditing(null);
  };

  // the thread's own menu: its ⋯, or a right-click on the card (at the pointer, as every context menu)
  const items = (Item: typeof MenuItem | typeof ContextMenuItem, Sep: ComponentType) => <>
    <Item onClick={() => copy(t.replies.map(r => plainOf(r.spans)).join("\n"))}>{tr(editor, "复制")}</Item>
    <Item onClick={() => quoteReply(first?.author ?? "")}>{tr(editor, "回复")}</Item>
    {first && <Item onClick={() => startEdit(first)}>{tr(editor, "编辑")}</Item>}
    <Item onClick={link}>{tr(editor, "复制链接")}</Item>
    {!t.solved && <Item onClick={solve}>{tr(editor, "解决并隐藏")}</Item>}
    <Sep />
    <Item destructive onClick={remove}>{tr(editor, "删除评论")}</Item>
  </>;

  const tools = (open || hovered || menu) && <div className="qb-comments-tools">
    {onStep && <>
      <Tool icon="chevron-down" label={tr(editor, "下一条")} disabled={!hasNext} onClick={() => onStep(true)} />
      <Tool icon="chevron-down" turn label={tr(editor, "上一条")} disabled={!hasPrev} onClick={() => onStep(false)} />
      <span className="qb-comments-tool-sep" />
    </>}
    <Tool icon="editor/link" label={tr(editor, "复制链接")} onClick={link} />
    {!t.solved && <Tool icon="editor/circle-check" label={tr(editor, "解决并隐藏")} onClick={solve} />}
    <Menu open={menu} onOpenChange={setMenu} modal={false}>
      <MenuTrigger render={<Button size="icon-xs" aria-label={tr(editor, "更多")} className="qb-comments-tool" onClick={e => e.stopPropagation()}><Icon name="ellipsis" size={16} /></Button>} />
      <MenuContent align="end" width="sm" onClick={e => e.stopPropagation()}>{items(MenuItem, MenuSeparator)}</MenuContent>
    </Menu>
  </div>;

  return <ContextMenu>
    <ContextMenuTrigger render={<div className="qb-comments-card" data-active={open || undefined} data-thread={t.id}
        onPointerEnter={e => { if (e.pointerType === "mouse") setCommentState(editor, { hover: t.id }) }}
        onPointerLeave={e => { if (e.pointerType === "mouse" && getCommentState(editor).hover === t.id) setCommentState(editor, { hover: null }) }}
        onMouseDown={e => e.stopPropagation()}
        onClick={() => { if (!window.getSelection()?.toString()) pick() }}>
        <div className="qb-comments-head">
          <QuoteLine editor={editor} text={quote} on={open} gone={!t.anchored && !t.whole} />
          {tools}
        </div>
        {shown.map(r => <ReplyRow key={r.id} editor={editor} thread={t} reply={r} open={open}
          editing={editing?.reply === r.id ? editing.text : null}
          onEditText={text => setEditing({ reply: r.id, text })} onEditCancel={() => setEditing(null)} onEditSend={sendEdit}
          onEdit={() => startEdit(r)} onQuote={() => quoteReply(r.author)} />)}
        {many && <div className="qb-comments-expand" onClick={e => { e.stopPropagation(); pick() }}>{tr(editor, "展开")} {t.replies.length - 1} {tr(editor, "条回复")}</div>}
        {open && !t.solved && <>
          <Box value={reply} onChange={setReply} placeholder={tr(editor, "回复")} onSubmit={send}
            onEscape={() => { (document.activeElement as HTMLElement | null)?.blur(); onPick(null, "card") }} inputRef={el => { replyBox.current = el }} />
          {reply.trim() && <SendRow editor={editor} onCancel={() => setReply("")} onSend={send} label={tr(editor, "发送")} />}
        </>}
      </div>} />
    <ContextMenuContent width="sm">{items(ContextMenuItem, ContextMenuSeparator)}</ContextMenuContent>
  </ContextMenu>;
}

/** One reply: avatar, name, when; its words under them; its 回应; tools (👍, 回复, ⋯) under the pointer. */
export function ReplyRow({ editor, thread: t, reply: r, open, editing, onEditText, onEditCancel, onEditSend, onEdit, onQuote, flat }: {
  editor: BlockHost; thread: Thread; reply: Reply; open: boolean;
  editing?: string | null; onEditText?(s: string): void; onEditCancel?(): void; onEditSend?(): void;
  onEdit?(): void; onQuote?(): void;
  /** 历史评论, 全文评论 at the page's end: no tools but 👍 and ⋯. */
  flat?: boolean;
}) {
  const user = me(editor);
  const [menu, setMenu] = useState(false);
  const [picking, setPicking] = useState(false);
  // opened by the pointer resting on 👍: it goes when the pointer leaves both (a moment to cross the gap)
  const leave = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stay = () => { if (leave.current) clearTimeout(leave.current); leave.current = null };
  const away = (e: React.PointerEvent) => { if (e.pointerType === "mouse") { stay(); leave.current = setTimeout(() => setPicking(false), 250) } };
  const react = (emoji: string) => execComment(editor, { op: "reactComment", id: t.id, reply: r.id, who: user, emoji });
  const liked = r.reactions.some(([e, w]) => e === "👍" && w === user);
  const del = () => {
    const first = t.replies[0]?.id === r.id;
    if (first) execComment(editor, { op: "deleteComment", id: t.id });
    else execComment(editor, { op: "deleteReply", id: t.id, reply: r.id });
  };
  const rs = reactionsOf(r);
  return <div className="qb-comments-reply" data-tools={menu || picking || undefined}>
    <Avatar name={r.author} />
    <div className="qb-comments-reply-main">
      <div className="qb-comments-reply-head">
        <span className="qb-comments-name">{r.author}</span>
        <span className="qb-comments-when">{when(editor, r.at)}{r.edited != null && ` · ${tr(editor, "已编辑")}`}</span>
        <div className="qb-comments-rtools" data-open={open || undefined}>
          <Popover open={picking} onOpenChange={setPicking}>
            <PopoverAnchor render={<Button size="icon-xs" aria-label="👍" selected={liked} data-lit={liked || undefined} className="qb-comments-tool"
                onPointerEnter={e => { if (e.pointerType === "mouse") { stay(); setMenu(false); setPicking(true) } }} onPointerLeave={away}
                onClick={e => { e.stopPropagation(); react("👍") }}><Icon name="editor/thumbs-up" size={16} /></Button>} />
            <PopoverContent className="qb-comments-picker" align="end" onClick={e => e.stopPropagation()} onPointerEnter={stay} onPointerLeave={away} initialFocus={false}>
              {REACTIONS.map(emoji => {
                const mine = r.reactions.some(([e, w]) => e === emoji && w === user);
                return <button key={emoji} type="button" className="qb-comments-pick" data-mine={mine || undefined} onClick={() => { react(emoji); setPicking(false) }}>{emoji}</button>;
              })}
            </PopoverContent>
          </Popover>
          {!flat && onQuote && <Tool icon="quote" label={tr(editor, "回复")} onClick={onQuote} />}
          <Menu open={menu} onOpenChange={setMenu} modal={false}>
            <MenuTrigger render={<Button size="icon-xs" aria-label={tr(editor, "更多")} className="qb-comments-tool" onClick={e => e.stopPropagation()}><Icon name="ellipsis" size={16} /></Button>} />
            <MenuContent align="end" width="sm" onClick={e => e.stopPropagation()}>
              <MenuItem onClick={() => copy(plainOf(r.spans))}>{tr(editor, "复制")}</MenuItem>
              {/* a touch screen has no resting pointer to open the picker from 👍 */}
              {!canHover() && <MenuItem onClick={() => setTimeout(() => setPicking(true), 0)}>{tr(editor, "回应")}</MenuItem>}
              {onEdit && <MenuItem onClick={onEdit}>{tr(editor, "编辑")}</MenuItem>}
              <MenuItem onClick={del}>{tr(editor, "删除")}</MenuItem>
            </MenuContent>
          </Menu>
        </div>
      </div>
      {editing != null
        ? <div className="qb-comments-edit">
            {/* 飞书: Esc doesn't leave an edit; 取消 does */}
            <Box value={editing} onChange={s => onEditText?.(s)} placeholder={tr(editor, "编辑回复")} onSubmit={() => onEditSend?.()} autoFocus />
            <SendRow editor={editor} onCancel={() => onEditCancel?.()} onSend={() => onEditSend?.()} label={tr(editor, "确认")} />
          </div>
        : <ReplyText spans={r.spans} editor={editor} />}
      {rs.length > 0 && <div className="qb-comments-chips">{rs.map(([emoji, who]) => {
        const mine = who.includes(user);
        // yours ringed in the comment colour (GitHub's, Slack's): a click takes it back
        return <button key={emoji} type="button" className="qb-comments-chip" data-mine={mine || undefined} title={who.join("、")}
          onClick={e => { e.stopPropagation(); react(emoji) }}><span>{emoji}</span><span>{who.length > 3 ? who.length : who.join("、")}</span></button>;
      })}</div>}
    </div>
  </div>;
}

/** The card a new comment is written in: its quote, who writes, the box (占位「输入评论」), and 取消 /
 *  发送 once something is typed. Left empty it goes when the focus leaves it; written in, it stays. */
export function DraftCard({ editor, onSent }: { editor: BlockHost; onSent?(id: string | null): void }) {
  const st = useCommentState(editor);
  const d = st.draft;
  const [focused, setFocused] = useState(true);
  if (!d) return null;
  const typing = focused && !st.active;
  const send = () => { const id = sendDraft(editor); if (id !== null || d.page) onSent?.(id) };
  return <div className="qb-comments-card qb-comments-draft" data-active={typing || undefined} data-thread="draft"
    onMouseDown={e => e.stopPropagation()} onClick={() => setCommentState(editor, { active: null })}>
    <div className="qb-comments-head"><QuoteLine editor={editor} text={d.quote} on={typing} /></div>
    <div className="qb-comments-who"><Avatar name={me(editor)} /><span className="qb-comments-name qb-comments-strong">{me(editor)}</span></div>
    <Box value={d.text} onChange={text => setCommentState(editor, { draft: { ...d, text } })} placeholder={tr(editor, "输入评论")} autoFocus
      onSubmit={send}
      // Esc leaves the card as it is, as a click away does (empty, it goes)
      onEscape={() => (document.activeElement as HTMLElement | null)?.blur()}
      onFocus={() => setFocused(true)}
      onBlur={() => { setFocused(false); const now = getCommentState(editor).draft; if (now && !now.text.trim()) setCommentState(editor, { draft: null }) }} />
    {d.text.trim() && <SendRow editor={editor} onCancel={() => setCommentState(editor, { draft: null })} onSend={send} label={tr(editor, "发送")} />}
  </div>;
}
