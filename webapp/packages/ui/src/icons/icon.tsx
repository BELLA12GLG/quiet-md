import { forwardRef, memo, type SVGProps } from "react";

export interface IconProps extends Omit<SVGProps<SVGSVGElement>, "ref"> {
  /** Width and height in px: 16 in buttons and menus (`[&_svg]:size-4`), as the desktop draws them. */
  size?: number | string;
  /** A label read out; without one the icon is decorative (`aria-hidden`). */
  title?: string;
}
export type IconComponent = ReturnType<typeof icon>;

/** One icon: its own viewBox and root attributes, drawn in `currentColor`. */
export function icon(name: string, viewBox: string, root: Record<string, string>, inner: string) {
  const C = memo(forwardRef<SVGSVGElement, IconProps>(function Icon({ size = 16, title, className, ...rest }, ref) {
    return (
      <svg ref={ref} xmlns="http://www.w3.org/2000/svg" viewBox={viewBox} width={size} height={size} data-icon={name}
        className={className ? `shrink-0 ${className}` : "shrink-0"} aria-hidden={title ? undefined : true} role={title ? "img" : undefined}
        aria-label={title} focusable="false" {...root} {...rest} dangerouslySetInnerHTML={{ __html: inner }} />
    );
  }));
  C.displayName = `Icon(${name})`;
  return C;
}
