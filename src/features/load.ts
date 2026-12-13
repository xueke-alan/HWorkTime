import manifest from "./manifest.json";

type Feature = keyof typeof manifest;
type Definition = {
  locale: string;
  style: string;
  runtime?: string;
  secondary?: boolean;
  scripts?: string[];
  styleBefore?: boolean;
};
const definitions: Record<Feature, Definition> = manifest;
const views = {
  music: async () =>
    (await import("../media/music-entry")).registerMusicViews(),
  reader: async () =>
    (await import("../media/reader-entry")).registerReaderViews(),
  typing: async () => {
    WorkTimeApp.ui.mountTyping = (await import("../typing/mount")).mountTyping;
  },
  vocabulary: async () =>
    (await import("../vocabulary/entry")).registerVocabularyViews(),
  "game-menu": async () => {
    const { renderGameMenu, mountGameToolbar } = await import("../games/menu");
    Object.assign(WorkTimeApp.ui, { renderGameMenu, mountGameToolbar });
  },
  "game-session": async () =>
    (await import("../games/session-views")).registerSessionViews(),
  "zoo-ranch": async () =>
    (await import("../games/zoo-ranch/entry")).registerZooRanchViews(),
} satisfies Record<Feature, () => Promise<void>>;
const viewTasks = new Map<Feature, Promise<void>>();

function loadView(id: Feature) {
  let task = viewTasks.get(id);
  if (!task) {
    task = views[id]().catch((error) => {
      viewTasks.delete(id);
      throw error;
    });
    viewTasks.set(id, task);
  }
  return task;
}

/** A source checkout gets its styles from the classic module graph.
 * The published build uses Vite's manifest for both script loaders. */
export function fileViewStyles(
  id: Feature | "settings" | "agenda" | "agenda-editor",
) {
  const local = WorkTimeApp.ui.fileStyles?.[id];
  if (local && !document.querySelector('meta[name="workspace-module"]'))
    return local;
  if (location.protocol !== "file:") return [];
  return (
    document
      .querySelector<HTMLMetaElement>(`meta[name="file-style-${id}"]`)
      ?.content.split(" ") ?? []
  );
}

export async function loadFeature(
  id: Feature,
  {
    background,
    styleReady,
    validate,
  }: {
    background?: AbortSignal;
    styleReady?: () => void;
    validate?: () => boolean;
  } = {},
) {
  const feature = definitions[id];
  const { assets } = WorkTimeApp.services;
  const { i18n } = WorkTimeApp;
  background?.throwIfAborted();
  const options = { fetchPriority: background ? "low" : "high" } as const;
  const fileStyles = fileViewStyles(id);
  const scripts = async () => {
    if (feature.secondary)
      await assets.script("assets/js/ui/secondary-runtime.min.js", {
        ...options,
        // A classic script can fire load even when execution stopped early.
        // Evict incomplete game helpers so the launch retry can load them again.
        validate:
          id === "game-session"
            ? () =>
                [
                  "createCompletionHistory",
                  "createCelebration",
                  "createPauseCover",
                  "createRestartPrompt",
                ].every(
                  (name) =>
                    typeof Reflect.get(WorkTimeApp.games, name) === "function",
                )
            : undefined,
      });
    for (const script of feature.scripts ?? []) {
      background?.throwIfAborted();
      await assets.script(script, options);
    }
  };
  const resources = [
    loadView(id),
    scripts(),
    background
      ? i18n.prewarmModule(feature.locale)
      : i18n.loadModule(feature.locale),
    Promise.all([
      assets.style(feature.style, {
        ...options,
        before: feature.styleBefore
          ? document.querySelector('link[rel="stylesheet"]')
          : null,
      }),
      ...fileStyles.map((file) => assets.style(file, options)),
    ]).then(styleReady),
  ];
  if (background) {
    const results = await Promise.allSettled(resources);
    const failed = results.find((result) => result.status === "rejected");
    if (failed) throw failed.reason;
  } else await Promise.all(resources);
  background?.throwIfAborted();
  if (!feature.runtime) return;
  // These scripts construct their workspace and read user state immediately.
  if (background && (id === "music" || id === "typing"))
    await assets.prefetch(feature.runtime, false, { signal: background });
  else await assets.script(feature.runtime, { ...options, validate });
}
