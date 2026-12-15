// 添加本机文件夹: the folders picked on this computer (File System Access, Chrome and Edge on a
// desktop), kept in IndexedDB so the next visit offers them again; the browser asks for the
// permission again then, with a click (`WebBackend.grant`). Safari and Firefox have no picker:
// the shell shows no entry there (`WebState.canAddFolder`).
const DB = "quiet-folders";
const open = () => new Promise<IDBDatabase>((ok, no) => {
  const r = indexedDB.open(DB, 1);
  r.onupgradeneeded = () => r.result.createObjectStore("folders");
  r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
});
const req = <T>(r: IDBRequest<T>) => new Promise<T>((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });

export interface Kept { key: string; handle: FileSystemDirectoryHandle }

export async function keptFolders(): Promise<Kept[]> {
  const db = await open();
  const s = db.transaction("folders", "readonly").objectStore("folders");
  const keys = (await req(s.getAllKeys())) as string[];
  const out: Kept[] = [];
  for (const key of keys) out.push({ key, handle: (await req(db.transaction("folders", "readonly").objectStore("folders").get(key))) as FileSystemDirectoryHandle });
  db.close();
  return out;
}

/** Kept (the same folder picked again keeps its key); its key. */
export async function keepFolder(h: FileSystemDirectoryHandle): Promise<string> {
  for (const k of await keptFolders()) if (await k.handle.isSameEntry(h)) return k.key;
  const db = await open();
  const key = crypto.randomUUID();
  await req(db.transaction("folders", "readwrite").objectStore("folders").put(h, key));
  db.close();
  return key;
}

export async function forgetFolder(key: string) {
  const db = await open();
  await req(db.transaction("folders", "readwrite").objectStore("folders").delete(key));
  db.close();
}
