The shadcn/ui components @quiet/ui is built on, exactly as `npx shadcn@4.24.1 add` writes them for
style `base-vega` (Base UI 1.9). Not compiled: they are what src/components/ is compared with (see
../README.md, 对照表). Refresh: `npx shadcn@latest init -t vite -b base -p vega` in an empty folder,
`add` the same names, copy src/components/ui/*.tsx here, and read the diff.
