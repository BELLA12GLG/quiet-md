// shadcn's Calendar on react-day-picker (src/design/calendar.rs): the month centred between two
// outline arrows (28), weekday heads in `muted-foreground`, days 32 rounded as buttons; the picked
// day on `primary`, today on `accent`, other months' days muted. Six weeks always (`fixedWeeks`) so a
// popover holding it keeps its height; weeks start on Sunday unless `weekStartsOn={1}`.
import * as React from "react";
import { DayPicker, getDefaultClassNames, type DayButton } from "react-day-picker";
import { cn } from "../lib/utils";
import { buttonVariants } from "./button";
import ChevronLeft from "../icons/shell/chevron-left";
import ChevronRight from "../icons/shell/chevron-right";

export function Calendar({ className, classNames, showOutsideDays = true, fixedWeeks = true, components, ...props }: React.ComponentProps<typeof DayPicker>) {
  const d = getDefaultClassNames();
  return (
    <DayPicker data-slot="calendar" showOutsideDays={showOutsideDays} fixedWeeks={fixedWeeks}
      className={cn("group/calendar bg-transparent p-3 [--cell-size:--spacing(8)]", className)}
      classNames={{
        root: cn("w-fit", d.root),
        months: cn("relative flex flex-col gap-4 md:flex-row", d.months),
        month: cn("flex w-full flex-col gap-4", d.month),
        nav: cn("absolute inset-x-0 top-0 flex w-full items-center justify-between gap-1", d.nav),
        button_previous: cn(buttonVariants({ variant: "outline", size: "icon-tool" }), "size-7 select-none aria-disabled:opacity-50", d.button_previous),
        button_next: cn(buttonVariants({ variant: "outline", size: "icon-tool" }), "size-7 select-none aria-disabled:opacity-50", d.button_next),
        month_caption: cn("flex h-7 w-full items-center justify-center px-7", d.month_caption),
        caption_label: cn("text-sm select-none", d.caption_label),
        month_grid: "w-full border-collapse",
        weekdays: cn("flex", d.weekdays),
        weekday: cn("flex-1 rounded-md text-[0.8rem] font-normal text-muted-foreground select-none", d.weekday),
        week: cn("mt-2 flex w-full", d.week),
        day: cn("group/day relative aspect-square h-full w-full p-0 text-center select-none", d.day),
        today: cn("rounded-md bg-accent text-accent-foreground data-[selected=true]:rounded-none", d.today),
        outside: cn("text-muted-foreground aria-selected:text-muted-foreground", d.outside),
        disabled: cn("text-muted-foreground opacity-50", d.disabled),
        hidden: cn("invisible", d.hidden),
        range_start: cn("rounded-l-md bg-accent", d.range_start),
        range_middle: cn("rounded-none", d.range_middle),
        range_end: cn("rounded-r-md bg-accent", d.range_end),
        ...classNames,
      }}
      components={{
        Chevron: ({ orientation, className: c }) => orientation === "left" ? <ChevronLeft className={cn("size-4", c)} /> : <ChevronRight className={cn("size-4", c)} />,
        DayButton: CalendarDayButton,
        ...components,
      }}
      {...props} />
  );
}

function CalendarDayButton({ className, day, modifiers, ...props }: React.ComponentProps<typeof DayButton>) {
  const ref = React.useRef<HTMLButtonElement>(null);
  React.useEffect(() => { if (modifiers.focused) ref.current?.focus() }, [modifiers.focused]);
  return (
    <button ref={ref} type="button" data-day={day.date.toLocaleDateString()}
      data-selected-single={modifiers.selected && !modifiers.range_start && !modifiers.range_end && !modifiers.range_middle}
      data-range-start={modifiers.range_start} data-range-end={modifiers.range_end} data-range-middle={modifiers.range_middle}
      className={cn(buttonVariants({ variant: "ghost", size: "icon-sm" }), "flex aspect-square size-auto w-full min-w-(--cell-size) flex-col gap-1 leading-none font-normal hover:bg-accent",
        "data-[selected-single=true]:bg-primary data-[selected-single=true]:text-primary-foreground data-[range-start=true]:bg-primary data-[range-start=true]:text-primary-foreground data-[range-end=true]:bg-primary data-[range-end=true]:text-primary-foreground data-[range-middle=true]:bg-accent data-[range-middle=true]:text-accent-foreground",
        "group-data-[focused=true]/day:relative group-data-[focused=true]/day:z-10 group-data-[focused=true]/day:ring-[3px] group-data-[focused=true]/day:ring-focus-ring", className)} {...props} />
  );
}
