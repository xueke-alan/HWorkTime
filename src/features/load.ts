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
} satisfies Record<Feature, () => Promise<void>>;

export async function loadFeature(
  id: Feature,
  {
    styleReady,
    validate,
  }: { styleReady?: () => void; validate?: () => boolean } = {},
) {
  const feature = definitions[id];
  const { assets } = WorkTimeApp.services;
  const options = { fetchPriority: "high" as const };
  const scripts = async () => {
    if (feature.secondary)
      await assets.script("assets/js/ui/secondary-runtime.min.js", options);
    for (const script of feature.scripts ?? [])
      await assets.script(script, options);
  };
  await Promise.all([
    views[id](),
    scripts(),
    WorkTimeApp.i18n.loadModule(feature.locale),
    assets
      .style(feature.style, {
        ...options,
        before: feature.styleBefore
          ? document.querySelector('link[rel="stylesheet"]')
          : null,
      })
      .then(styleReady),
  ]);
  if (feature.runtime)
    await assets.script(feature.runtime, { ...options, validate });
}
