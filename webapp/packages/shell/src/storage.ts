// Whether this browser keeps what is written here (OPFS, where the browser backend keeps the library). Some
// private windows and older engines have none: the backend then runs on memory alone, and a reload or a
// closed tab loses the edits. Asked once, by writing a probe file where the backend keeps its own.
let kept: Promise<boolean> | null = null;

export function canKeep(): Promise<boolean> {
  return (kept ??= (async () => {
    try {
      const root = await navigator.storage.getDirectory();
      const dir = await root.getDirectoryHandle("quiet", { create: true });
      await dir.getFileHandle(".keep-probe", { create: true });
      await dir.removeEntry(".keep-probe");
      return true;
    } catch { return false; }
  })());
}
