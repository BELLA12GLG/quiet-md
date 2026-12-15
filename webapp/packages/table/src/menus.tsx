// A field's menu (src/table/menus.rs `field_menu`): from its header's chevron or a right click.
import * as React from "react";
import { DropdownMenuItem, DropdownMenuSeparator, Switch } from "@quiet/ui";
import { BinIcon, CopyIcon, EyeIcon, PenLineIcon, PinIcon, SortDownIcon, TextSearchIcon, ListIcon, ColInsertLeftIcon, ColInsertRightIcon, WrapTextIcon } from "@quiet/ui/icons";
import { t } from "@quiet/ui/i18n";
import type { Action, ExecResult, Field, TableInfo, View } from "./types";
import { MenuAt } from "./grid";

export function FieldMenu({ field, table, view, at, primary, index, onClose, exec, setView, onEditField, onPanel }: {
  field: Field; table: TableInfo; view: View; at: { x: number; y: number; end?: boolean }; primary: boolean; index: number;
  onClose: () => void; exec: (a: Action) => ExecResult; setView: (v: View) => void; onEditField: (f: number | null, at?: number) => void;
  onPanel?: (p: "filter") => void;
}) {
  const o = view.opts;
  const frozenHere = o.frozen === index + 1;
  const wraps = !(o.nowrap ?? []).includes(field.id);
  const edit = (f: (o: View["opts"]) => Partial<View["opts"]>) => setView({ ...view, opts: { ...o, ...f(o) } });
  return (
    <MenuAt at={at} onClose={onClose} align={at.end ? "end" : "center"}>
      <DropdownMenuItem icon={<PenLineIcon />} label={t("修改字段/列", "Edit field")} onSelect={() => onEditField(field.id)} />
      <DropdownMenuItem icon={<CopyIcon />} label={t("复制字段/列", "Duplicate field")} onSelect={() => exec({ op: "duplicateField", t: table.id, f: field.id })} />
      <DropdownMenuSeparator />
      {!primary && <DropdownMenuItem icon={<ColInsertLeftIcon />} label={t("向左插入字段/列", "Insert field left")} onSelect={() => onEditField(null, index)} />}
      <DropdownMenuItem icon={<ColInsertRightIcon />} label={t("向右插入字段/列", "Insert field right")} onSelect={() => onEditField(null, index + 1)} />
      <DropdownMenuItem icon={<PinIcon />} label={frozenHere ? t("取消冻结", "Unfreeze") : t("冻结至此字段/列", "Freeze up to this field")} onSelect={() => edit(() => ({ frozen: frozenHere ? 0 : index + 1 }))} />
      <DropdownMenuItem icon={<WrapTextIcon />} onSelect={e => {
        e.preventDefault();
        edit(o => ({ nowrap: wraps ? [...(o.nowrap ?? []), field.id] : (o.nowrap ?? []).filter(x => x !== field.id) }));
      }}>
        <span className="flex-1">{t("自动换行", "Wrap text")}</span><Switch checked={wraps} tabIndex={-1} className="pointer-events-none" />
      </DropdownMenuItem>
      <DropdownMenuSeparator />
      <DropdownMenuItem icon={<SortDownIcon />} label={t("按 A 到 Z 排序", "Sort A → Z")} onSelect={() => edit(() => ({ sorts: [{ field: field.id, desc: false }] }))} />
      <DropdownMenuItem icon={<SortDownIcon className="rotate-180" />} label={t("按 Z 到 A 排序", "Sort Z → A")} onSelect={() => edit(() => ({ sorts: [{ field: field.id, desc: true }] }))} />
      <DropdownMenuItem icon={<TextSearchIcon />} label={t("按此字段筛选", "Filter by this field")} onSelect={() => { edit(o => ({ filter: { ...o.filter, conds: [...o.filter.conds, { field: field.id, op: "contains", value: "", date: "exact" }] } })); onPanel?.("filter") }} />
      <DropdownMenuItem icon={<ListIcon />} label={t("按此字段分组", "Group by this field")} onSelect={() => edit(() => ({ groups: [{ field: field.id, desc: false }] }))} />
      <DropdownMenuSeparator />
      {primary
        ? <DropdownMenuItem variant="destructive" icon={<BinIcon />} disabled label={t("删除字段/列", "Delete field")} description={t("主字段作为记录标题保留", "The primary field is the record's title")} />
        : <>
          <DropdownMenuItem icon={<EyeIcon />} label={t("隐藏字段/列", "Hide field")} onSelect={() => edit(o => ({ hidden: [...o.hidden, field.id] }))} />
          <DropdownMenuItem variant="destructive" icon={<BinIcon />} label={t("删除字段/列", "Delete field")} onSelect={() => exec({ op: "removeFields", t: table.id, ids: [field.id] })} />
        </>}
    </MenuAt>
  );
}
