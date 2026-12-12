export {};
interface EmojiKitchenPicture {
  id: string;
  url: string;
}
interface EmojiKitchenDescription extends EmojiKitchenPicture {
  category: string;
  family: string;
  shape: string;
  emoji: [string, string];
}
interface Preferences {
  pageTheme?: string;
  weatherDays?: number;
  overtimeApplicationEnabled?: boolean;
  language?: string;
}
interface OnlineFolderLobby {
  ownId: string | null;
  directories: Array<{
    id: string;
    label: string;
    address?: string;
    nickname?: string;
    directory: FileSystemDirectoryHandle;
  }>;
  nickname?: string;
  nicknamePublishFailed?: boolean;
}
type PageSettingsTab = "online" | "general" | "pets";
interface AuthorizedOnlineServer {
  address: string;
  directory: FileSystemDirectoryHandle;
  nickname: string;
  label: string;
}
interface SaveResult {
  persisted: boolean;
  pending?: boolean;
  preferenceNames?: string[];
}
declare global {
  const WorkBackupConversion: { convert: (input: unknown) => unknown };
  const WorkTimeApp: {
    isDevelopmentEnabled(): boolean;
    games: {
      list(): import("./games/menu").MenuEntry[];
      createIcon(icon: string): Element;
      createLevelPicker: typeof import("./games/level-picker/mount").createLevelPicker;
      createGameSetup: typeof import("./games/level-picker/mount").createGameSetup;
      levelRanges: typeof import("./games/level-picker/model").makeRanges;
    };
    ui: {
      sidebarRowMotion: {
        timing: {
          distance: number;
          headingDistance: number;
          leave: number;
          enter: number;
          easing: string;
        };
        staggerDelay(index: number, count: number): number;
        paintedPose(style: CSSStyleDeclaration): {
          opacity: string;
          translate: string;
        };
      };
      animationCompat?: {
        animate(
          element: HTMLElement,
          frames: Keyframe[],
          options: KeyframeAnimationOptions & { duration: number },
          startTime?: number | null,
        ): { finished: Promise<void>; cancel(): void };
        animateHeld(
          element: HTMLElement,
          frames: Keyframe[],
          options: KeyframeAnimationOptions & { duration: number },
          startTime?: number | null,
        ): { finished: Promise<void>; cancel(): void };
      };
      revealSidebarRows?: (
        elements: HTMLElement[],
      ) => { finished: Promise<void>; cancel(): void } | null;
      numbers: {
        set(
          element: HTMLElement,
          value: string,
          options: {
            animateInitial: boolean;
            animateWhole: boolean;
            animateWholeOnLengthChange: boolean;
            retainIntegerWidth?: boolean;
            clockParts?: boolean;
            motion?: boolean;
          },
        ): void;
        settle(element: HTMLElement): void;
      };
      overtimeApplication: typeof import("./overtime/state").overtimeApplication;
      loadAnalysisView: typeof import("./analysis/load").loadAnalysisView;
      rightSidebarMotion?: {
        run(
          page: string,
          commit: (handoff: { instant: boolean }) => void,
          options?: {
            instant?: boolean;
            ready?:
              | PromiseLike<unknown>
              | ((leaveDuration: number) => PromiseLike<unknown> | void);
            valid?: () => boolean;
            waitForEnter?: boolean;
            scope?: HTMLElement;
          },
        ): Promise<boolean>;
      };
      selectSettingsTab?: (id: string) => void | Promise<boolean>;
      selectPageSettingsTab?: (tab: PageSettingsTab) => void | Promise<boolean>;
      openPageSettingsTab?: (
        moreTab?: PageSettingsTab,
        onOpen?: () => void,
      ) => void | Promise<boolean>;
      openZooRanch?: () => Promise<void>;
      mountZooRanch?: typeof import("./games/zoo-ranch/entry").mountZooRanch;
      selectWorkspaceView?: (
        view: import("./workspace/WorkspaceMenubar").WorkspaceView,
      ) => Promise<void>;
      mountAeroplaneControls: typeof import("./games/AeroplaneControls").mountAeroplaneControls;
      mountUnoDialog: typeof import("./games/UnoDialog").mountUnoDialog;
      mountSessionCover: typeof import("./games/SessionCover").mountSessionCover;
      mountPauseContent: typeof import("./games/Results").mountPauseContent;
      mountRestartContent: typeof import("./games/Results").mountRestartContent;
      mountGameResult: typeof import("./games/Results").mountGameResult;
      mountHanziSearchRating: typeof import("./games/Results").mountHanziSearchRating;
      mountBrushResult: typeof import("./games/Results").mountBrushResult;
      createGameHelp: typeof import("./games/Help").createGameHelp;
      mountReplayHistory: typeof import("./games/ReplayHistory").mountReplayHistory;
      calendarCells: typeof import("./workspace/CalendarGrid").calendarCells;
      renderYearCalendar: typeof import("./workspace/YearCalendar").renderYearCalendar;
      loadYearView: typeof import("./workspace/YearCalendarSlot").loadYearView;
      mountTimetable: typeof import("./agenda/Timetable").mountTimetable;
      loadAgendaView: () => Promise<void>;
      loadSettingsView: typeof import("./workspace/SettingsPaneSlot").loadSettingsView;
      loadImportConfirmations: typeof import("./workspace/WorkspaceDialogs").loadImportConfirmations;
      loadSummaryPet: typeof import("./workspace/pixelpets/SummaryPetSlot").loadSummaryPet;
      loadTopPets: typeof import("./workspace/top-pets/TopPetsSlot").loadTopPets;
      mountMusicLibrary: typeof import("./media/MusicLibrary").mountMusicLibrary;
      loadFeature: typeof import("./features/load").loadFeature;
      fileStyles?: Record<string, string[]>;
      fileWorkspace?: {
        mountWorkspace: typeof import("./workspace-entry").mountWorkspace;
        loadAgenda: () => Promise<typeof import("./agenda/mount")>;
      };
      renderWorkspaceTabs: typeof import("./workspace/tabs").renderWorkspaceTabs;
      workspaceViews: typeof import("./workspace/views").workspaceViews;
      native: typeof import("./dom");
      mountGameToolbar: typeof import("./games/menu").mountGameToolbar;
      mountMusicTransport: typeof import("./media/mount").mountMusicTransport;
      importRecords: typeof import("./imports/records").records;
      holdImportRecords: typeof import("./imports/records").holdImportRecords;
      mountReaderToolbar: typeof import("./media/reader-entry").mountReaderToolbar;
      createMediaSelectGroup: typeof import("./media/selects").createMediaSelectGroup;
      createRestartPrompt: typeof import("./games/restart").createRestartPrompt;

      mountMusicToolbar: typeof import("./media/mount").mountMusicToolbar;
      confirmations: typeof import("./imports/confirmations").confirmations;
      renderAnalysisMetrics: typeof import("./analysis/metrics").renderAnalysisMetrics;
      afterAnalysisRender: typeof import("./analysis/metrics").afterAnalysisRender;
      renderAnalysisSidebar: typeof import("./analysis/sidebar").renderAnalysisSidebar;
      renderAnalysisHover: typeof import("./analysis/hover").renderAnalysisHover;
      positionAnalysisHover: typeof import("./analysis/hover").positionAnalysisHover;
      mountVocabularyPage: typeof import("./vocabulary/Pages").mountVocabularyPage;
      mountVocabularyNavigation: typeof import("./vocabulary/mount").mountVocabularyNavigation;
      createSelect: typeof import("./workspace/select").createWorkspaceSelect;
      mountFooterApps: typeof import("./workspace/footer-apps").mountFooterApps;
      mountToolDirectory: typeof import("./tools/mount").mountToolDirectory;
      mountTyping: typeof import("./typing/mount").mountTyping;
      renderGameMenu: typeof import("./games/menu").renderGameMenu;
    };
    data: {
      locales: Record<string, Record<string, string>>;
      controlLocales?: Record<
        string,
        typeof import("antd/es/locale/zh_CN").default
      >;
      trophyRive?: Record<string, string>;
    };
    domain: {
      preferences: { themes: { id: string; name: string; color: string }[] };
    };
    services: {
      clipboard: {
        readPermission(navigator: Navigator): Promise<PermissionState | null>;
      };
      resources?: {
        managed(): boolean;
        readAtlas?(path: string): Promise<Blob | undefined>;
        storeAtlases(
          entries: [string, Blob][],
          local: boolean,
          complete?: string,
        ): Promise<boolean>;
      };
      appBridge: ReturnType<
        typeof import("./workspace/app-bridge").createAppBridge
      >;
      emojiKitchen: {
        get(id: string): EmojiKitchenPicture;
        describe(id: string): Promise<EmojiKitchenDescription>;
        starterOnly(): Promise<boolean>;
        sampleLookalikes(options?: {
          random?: () => number;
        }): Promise<EmojiKitchenDescription[]>;
        sample(
          count: number,
          options?: {
            category?: string;
            exclude?: Iterable<string>;
            distinctFamily?: boolean;
            distinctShape?: boolean;
            starter?: boolean;
            random?: () => number;
          },
        ): Promise<{ items: EmojiKitchenDescription[]; complete: boolean }>;
      };
      assets: {
        url(path: string): string;
        whenIdle(options?: { signal?: AbortSignal }): Promise<void>;
        prefetch(
          path: string,
          style?: boolean,
          options?: { signal?: AbortSignal },
        ): Promise<void>;
        script(
          path: string,
          options?: {
            fetchPriority?: "high" | "low";
            validate?: () => boolean;
          },
        ): Promise<void>;
        style(
          path: string,
          options?: { fetchPriority?: "high" | "low"; before?: Element | null },
        ): Promise<void>;
      };
      backgroundActivity: {
        whenIdle(options?: { signal?: AbortSignal }): Promise<void>;
      };
      runtimeFolder?: {
        withLocalFiles<T>(
          action: (root: FileSystemDirectoryHandle) => Promise<T>,
        ): Promise<T | null>;
        ensureOnlineServer(retry?: boolean): Promise<OnlineFolderLobby | null>;
        readonly state: {
          name: string;
          status: string;
          busy: boolean;
          revision: number;
        };
        subscribe(listener: () => void): () => void;
      };
      sharedFolderTransport: {
        supported(): boolean;
        normalizeNickname(value?: string): string;
        readLobby(): Promise<OnlineFolderLobby>;
        saveNickname(value: string): Promise<OnlineFolderLobby>;
        serverAddress(value: string): { address: string; path: string } | null;
        serverStatus(
          directory: FileSystemDirectoryHandle,
        ): Promise<"Available" | "Paused" | "Permission" | "Unavailable">;
        readServerNickname(
          directory: FileSystemDirectoryHandle,
        ): Promise<string>;
        prepareServerPicker(
          address: string,
          instructions: string,
        ): Promise<FileSystemDirectoryHandle | null>;
        authorizeServer(
          address: string,
          startIn?: FileSystemDirectoryHandle,
        ): Promise<AuthorizedOnlineServer>;
        saveServer(
          server: AuthorizedOnlineServer,
          name: string,
        ): Promise<OnlineFolderLobby>;
        renameDirectory(id: string, name: string): Promise<OnlineFolderLobby>;
        ownPaused(): Promise<boolean | null>;
        setOwnPaused(paused: boolean): Promise<boolean>;
        removeDirectory(id: string): Promise<OnlineFolderLobby>;
      };
      gameArchive: {
        achievements(id: string): {
          tier: string;
          target: number;
          requirementKey: string;
          unlocked: boolean;
          earnedAt?: number;
        }[];
      };
      ranchBackup?: typeof import("./workspace/top-pets/ranch-store").ranchBackup;
      loadRanchBackup: typeof import("./workspace/top-pets/TopPetsSlot").loadRanchBackup;
      backup: {
        MAX_BYTES: number;
        decode(
          input: string,
          convert: (input: unknown) => unknown,
        ): Promise<{ modules: unknown[] }>;
      };
      downloads: {
        create(deps: {
          document: Document;
          URL: typeof URL;
          Blob: typeof Blob;
        }): {
          download(name: string, content: string, type: string): void;
          dispose(): void;
        };
      };

      preferences: {
        page: {
          state: Preferences;
          saveLanguage(locale: string): Promise<SaveResult>;
          saveTheme(theme: string): Promise<SaveResult>;
          saveWeatherDays(days: number): Promise<SaveResult>;
          saveOvertimeApplicationEnabled(enabled: boolean): Promise<SaveResult>;
          subscribe(
            callback: (state: Preferences, result: SaveResult) => void,
          ): () => void;
        };
      };
    };
    i18n: {
      loadModule(group: string): Promise<void>;
      prewarmModule(group: string): Promise<void>;
      setTranslator(
        fn: (key: string, values: Record<string, string | number>) => string,
      ): void;
      message(value: string): string;
      number(value: number): string;
      apply(root?: ParentNode): void;
      languages: { id: string; name: string }[];
      preference: string;
      language: string;
      readonly locale: string;
      t(key: string, values?: Record<string, string | number>): string;
    };
  };
}
