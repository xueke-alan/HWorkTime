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
  const { assets, backgroundActivity } = WorkTimeApp.services;
  const { i18n } = WorkTimeApp;
  if (background) {
    const canWarm = () => {
      if (location.protocol === "file:") return true;
      const { connection } = navigator as Navigator & {
        connection?: { saveData?: boolean; effectiveType?: string };
      };
      return (
        navigator.onLine !== false &&
        !connection?.saveData &&
        !["slow-2g", "2g"].includes(connection?.effectiveType || "")
      );
    };
    if (!canWarm()) return;
    const idle = { signal: background };
    await backgroundActivity.whenIdle(idle);
    await assets.whenIdle(idle);
    await backgroundActivity.whenIdle(idle);
    background.throwIfAborted();
    if (!canWarm()) return;
  }
  const options = { fetchPriority: background ? "low" : "high" } as const;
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
    for (const script of feature.scripts ?? [])
      await assets.script(script, options);
  };
  await Promise.all([
    // A failed module import can persist for this page. Import the view on demand.
    background ? undefined : views[id](),
    scripts(),
    background
      ? i18n.prewarmModule(feature.locale)
      : i18n.loadModule(feature.locale),
    assets
      .style(feature.style, {
        ...options,
        before: feature.styleBefore
          ? document.querySelector('link[rel="stylesheet"]')
          : null,
      })
      .then(styleReady),
  ]);
  background?.throwIfAborted();
  if (feature.runtime)
    await assets.script(feature.runtime, { ...options, validate });
}
