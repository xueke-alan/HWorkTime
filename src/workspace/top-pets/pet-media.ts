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
let started = false;
const atlasReads = new Map<string, Promise<Blob | undefined>>();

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

async function openArchive() {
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
  return async (name: string) => {
    const entry = archive.file(name);
    if (!entry || entry.unsafeOriginalName !== name)
      throw new Error(`Invalid top pet ZIP entry ${name}`);
    return png(name, await entry.async("arraybuffer"));
  };
}

async function download() {
  const unpack = await openArchive();
  const atlases = new Map<string, Blob>();
  await inBatches(catalog.keys(), async (name) => {
    atlases.set(name, await unpack(name));
  });
  return atlases;
}

function deliver(name: string, blob: Blob) {
  const receive = waiting.get(name);
  if (!receive) return;
  (prepared ??= new Map()).set(name, blob);
  waiting.delete(name);
  receive(blob);
}

function readManaged(name: string) {
  let task = atlasReads.get(name);
  if (!task) {
    const local = async () => {
      const blob = await useLocal(false, (store) => store.read(name));
      return blob && png(name, await blob.arrayBuffer());
    };
    const cached = async () => {
      const url = WorkTimeApp.services.assets.url(base + name);
      const response = await fetch(url, {
        cache: "only-if-cached",
        mode: "same-origin",
      });
      return response.ok ? png(name, await response.arrayBuffer()) : undefined;
    };
    task = Promise.any(
      [local(), cached()].map(async (read) => {
        const blob = await read;
        if (!blob) throw Error(`Missing atlas ${name}`);
        return blob;
      }),
    )
      .catch(() => undefined)
      .finally(() => atlasReads.delete(name));
    atlasReads.set(name, task);
  }
  return task;
}

async function prepareManaged() {
  const service = WorkTimeApp.services.resources!;
  const markers = await browserStore();
  const requested = [...waiting.keys()];
  await inBatches(requested, async (name) => {
    const blob = await readManaged(name);
    if (blob) deliver(name, blob);
  });
  const localComplete = await useLocal(false, complete);
  const cachedComplete =
    markers && (await complete(markers).catch(() => false));
  if ((localComplete || cachedComplete) && !waiting.size) return;

  const unpack = await openArchive();
  let savedLocal = true;
  let savedCache = true;
  const remaining = new Set(catalog.keys());
  while (remaining.size) {
    const names = [...new Set([...waiting.keys(), ...remaining])]
      .filter((name) => remaining.has(name))
      .slice(0, 16);
    const processBatch = async () => {
      const entries = await Promise.all(
        names.map(async (name) => {
          const blob = (await readManaged(name)) || (await unpack(name));
          deliver(name, blob);
          remaining.delete(name);
          return [name, blob] as const;
        }),
      );
      const local = await useLocal(true, async (store) => {
        for (const [name, blob] of entries) await store.write(name, blob);
        return true;
      });
      savedLocal &&= Boolean(local);
      savedCache &&= await service.storeAtlases(
        entries.map(([name, blob]) => [base + name, blob]),
        Boolean(local),
      );
    };
    if (navigator.locks)
      await navigator.locks.request("worktime-resource-heavy", processBatch);
    else await processBatch();
  }
  if (savedLocal)
    await useLocal(true, (store) => store.write(marker, new Blob([pack.hash])));
  if (savedCache && (await service.storeAtlases([], savedLocal, pack.file)))
    await markers?.write(marker, new Blob([pack.hash])).catch(() => {});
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
    const load = WorkTimeApp.services.resources?.managed()
      ? prepareManaged
      : prepare;
    const task = locks
      ? locks.request(`worktime-top-pets-${revision}`, load)
      : load();
    pending = Promise.resolve(task)
      .catch(() => {})
      .finally(() => {
        pending = undefined;
      });
  }
  return pending;
}

function startWatching() {
  started = true;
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
    started = false;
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
  const root = document.documentElement;
  if (
    root.dataset.appState === "ready" &&
    !root.classList?.contains("app-loading")
  )
    start();
  else
    document.addEventListener("worktime:resources-ready", start, {
      once: true,
    });
  return () => {
    document.removeEventListener("worktime:resources-ready", start);
    stop?.();
  };
}

export function withTopPetAtlas(url: string, receive: (blob: Blob) => void) {
  const name = url.slice(base.length).split("?")[0];
  const blob = prepared?.get(name);
  if (blob) receive(blob);
  else if (catalog.has(name)) {
    waiting.set(name, receive);
    if (started && WorkTimeApp.services.resources?.managed()) {
      void readManaged(name).then((available) => {
        if (available) deliver(name, available);
        else void prepareTopPetMedia();
      });
    }
  }
}
