import { pack, pets } from "./sprite-catalog.json";

const base = "assets/images/top-pets/";
const revision = pack.hash.slice(0, 16);
const marker = ".complete";
const catalog = new Map(
  Object.values(pets).flatMap(({ variants }) =>
    Object.values(variants).map(({ url }) => {
      const [name, hash] = url.slice(base.length).split("?v=");
      return [name, hash] as const;
    }),
  ),
);

interface AtlasStore {
  read(name: string): Promise<Blob | undefined>;
  write(name: string, blob: Blob): Promise<void>;
  clearMarker(): Promise<unknown>;
}

const waiting = new Map<string, (blob: Blob) => void>();
let prepared: Map<string, Blob> | undefined;
let pending: Promise<void> | undefined;

function missing(error: unknown) {
  if (!(error instanceof DOMException) || error.name !== "NotFoundError")
    throw error;
  return undefined;
}

async function sha256(bytes: ArrayBuffer) {
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(hash), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
}

async function png(name: string, bytes: ArrayBuffer) {
  if ((await sha256(bytes)).slice(0, 16) !== catalog.get(name))
    throw new Error(`Invalid top pet atlas ${name}`);
  return new Blob([bytes], { type: "image/png" });
}

async function inBatches<T>(
  items: Iterable<T>,
  action: (item: T) => Promise<unknown>,
) {
  const list = Array.from(items);
  for (let offset = 0; offset < list.length; offset += 16) {
    const results = await Promise.allSettled(
      list.slice(offset, offset + 16).map(action),
    );
    const failure = results.find((result) => result.status === "rejected");
    if (failure) throw failure.reason;
  }
}

async function localStore(
  root: FileSystemDirectoryHandle,
  create: boolean,
): Promise<AtlasStore> {
  let folder = root;
  for (const name of ["assets", "top-pets", revision])
    folder = await folder.getDirectoryHandle(name, { create });
  const dirs = new Map<string, Promise<FileSystemDirectoryHandle>>();
  async function file(name: string) {
    const [kind, image] = name.split("/");
    if (!image) return folder.getFileHandle(kind, { create });
    let dir = dirs.get(kind);
    if (!dir) {
      dir = folder.getDirectoryHandle(kind, { create });
      dirs.set(kind, dir);
    }
    return (await dir).getFileHandle(image, { create });
  }
  return {
    async read(name) {
      const handle = await file(name).catch(missing);
      return handle?.getFile();
    },
    async write(name, blob) {
      const writable = await (await file(name)).createWritable();
      try {
        await writable.write(blob);
        await writable.close();
      } catch (error) {
        await writable.abort().catch(() => {});
        throw error;
      }
    },
    clearMarker: () => folder.removeEntry(marker).catch(missing),
  };
}

function useLocal<T>(
  create: boolean,
  action: (store: AtlasStore) => Promise<T>,
) {
  return WorkTimeApp.services.runtimeFolder
    ?.withLocalFiles(async (root) => action(await localStore(root, create)))
    .catch(() => undefined);
}

async function browserStore(): Promise<AtlasStore | undefined> {
  const cache = await globalThis.caches
    ?.open(`worktime-top-pets-${revision}`)
    .catch(() => undefined);
  if (!cache) return;
  const root = WorkTimeApp.services.assets.url(base);
  const key = (name: string) => new URL(name, root).href;
  return {
    async read(name) {
      return (await cache.match(key(name)))?.blob();
    },
    write: (name, blob) => cache.put(key(name), new Response(blob)),
    clearMarker: () => cache.delete(key(marker)),
  };
}

async function complete(store: AtlasStore) {
  return (await (await store.read(marker))?.text()) === pack.hash;
}

async function readAtlases(store: AtlasStore) {
  if (!(await complete(store))) return;
  const atlases = new Map<string, Blob>();
  try {
    await inBatches(catalog.keys(), async (name) => {
      const blob = await store.read(name);
      if (!blob) throw new Error(`Missing top pet atlas ${name}`);
      atlases.set(name, await png(name, await blob.arrayBuffer()));
    });
    return atlases;
  } catch {
    await store.clearMarker().catch(() => {});
  }
}

async function writeAtlases(store: AtlasStore, atlases: Map<string, Blob>) {
  await store.clearMarker();
  await inBatches(atlases, ([name, blob]) => store.write(name, blob));
  await store.write(marker, new Blob([pack.hash]));
}

async function download() {
  const response = await fetch(WorkTimeApp.services.assets.url(pack.file), {
    cache: "no-store",
    mode: "same-origin",
  });
  if (response.status !== 200) throw new Error("Top pet ZIP unavailable");
  const blob = await response.blob();
  if (blob.size !== pack.size) throw new Error("Invalid top pet ZIP size");
  const bytes = await blob.arrayBuffer();
  if ((await sha256(bytes)) !== pack.hash)
    throw new Error("Invalid top pet ZIP hash");
  const { default: Zip } = await import("./pet-zip");
  const archive = await Zip.loadAsync(bytes);
  if (Object.keys(archive.files).length !== catalog.size)
    throw new Error("Unexpected top pet ZIP contents");
  const atlases = new Map<string, Blob>();
  await inBatches(catalog.keys(), async (name) => {
    const entry = archive.file(name);
    if (!entry || entry.unsafeOriginalName !== name)
      throw new Error(`Invalid top pet ZIP entry ${name}`);
    atlases.set(name, await png(name, await entry.async("arraybuffer")));
  });
  return atlases;
}

async function prepare() {
  const local = await useLocal(false, readAtlases);
  const browser = await browserStore();
  const cached =
    !local && browser && (await readAtlases(browser).catch(() => undefined));
  const atlases = local || cached || prepared || (await download());
  prepared = atlases;
  for (const [name, receive] of waiting) receive(atlases.get(name)!);
  waiting.clear();

  await Promise.allSettled([
    !local && useLocal(true, (store) => writeAtlases(store, atlases)),
    !cached &&
      browser &&
      (async () => {
        if (local && (await complete(browser).catch(() => false))) return;
        await writeAtlases(browser, atlases);
      })(),
  ]);
}

export function prepareTopPetMedia() {
  if (!pending) {
    const locks = navigator.locks;
    const task = locks
      ? locks.request(`worktime-top-pets-${revision}`, prepare)
      : prepare();
    pending = Promise.resolve(task)
      .catch(() => {})
      .finally(() => {
        pending = undefined;
      });
  }
  return pending;
}

function startWatching() {
  const runtime = WorkTimeApp.services.runtimeFolder;
  let watching = true;
  const refresh = () => {
    if (pending) {
      void pending.then(() => {
        if (watching) return prepareTopPetMedia();
      });
    } else void prepareTopPetMedia();
  };
  const currentRevision = () => {
    const state = runtime?.state;
    return state?.status === "available" && !state.busy
      ? state.revision
      : undefined;
  };
  let revision = currentRevision();
  const unsubscribe = runtime?.subscribe(() => {
    const next = currentRevision();
    if (next === undefined || next === revision) return;
    revision = next;
    refresh();
  });
  window.addEventListener("online", refresh);
  void prepareTopPetMedia();
  return () => {
    watching = false;
    unsubscribe?.();
    window.removeEventListener("online", refresh);
  };
}

export function watchTopPetMedia() {
  if (!/^https?:$/.test(window.location.protocol)) return;
  let stop: (() => void) | undefined;
  const start = () => {
    stop = startWatching();
  };
  if (document.documentElement.dataset.appState === "ready") start();
  else document.addEventListener("worktime:ready", start, { once: true });
  return () => {
    document.removeEventListener("worktime:ready", start);
    stop?.();
  };
}

export function withTopPetAtlas(url: string, receive: (blob: Blob) => void) {
  const name = url.slice(base.length).split("?")[0];
  const blob = prepared?.get(name);
  if (blob) receive(blob);
  else if (catalog.has(name)) waiting.set(name, receive);
}
