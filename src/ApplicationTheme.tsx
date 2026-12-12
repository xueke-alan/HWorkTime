import ConfigProvider from "antd/es/config-provider";
import theme from "antd/es/theme";
import zhCN from "antd/es/locale/zh_CN";
import en from "antd/es/locale/en_US";
import {
  useLayoutEffect,
  useMemo,
  useSyncExternalStore,
  type PropsWithChildren,
} from "react";
import {
  CaretDownIcon,
  CheckIcon,
  CloseIcon,
  ErrorIcon,
  InfoIcon,
  MoreIcon,
  PlusIcon,
  SpinnerIcon,
  WarningIcon,
} from "./tabler-icons";
import { showInsetWave } from "./inset-wave";
import { observeLanguage } from "./language-store";
export { useLanguage } from "./language-store";
import "./styles/tokens.css";

// Pixel radii for Ant Design and custom UI.
const borderRadius = 8;
const buttonRadius = 5;

const lightDangerButton = {
  colorError: "#ae5966",
  colorErrorHover: "#a95262",
  colorErrorActive: "#a14d5d",
  colorErrorBg: "#fffbfc",
  colorErrorBgFilledHover: "#fff9fa",
  colorErrorBgActive: "#fef8f9",
  colorErrorOutline: "#ae596626",
  dangerColor: "#ffffff",
};

const darkDangerButton = {
  colorError: "#d18b92",
  colorErrorHover: "#db98a0",
  colorErrorActive: "#c87d85",
  colorErrorBg: "#2c2024",
  colorErrorBgFilledHover: "#312327",
  colorErrorBgActive: "#34252a",
  colorErrorOutline: "#d18b9226",
  dangerColor: "#241719",
};

interface Palette {
  dark: boolean;
  accent: string;
}
let palette: Palette | undefined;
let observer: MutationObserver | undefined;
const paletteListeners = new Set<() => void>();
function measurePalette(records?: MutationRecord[]) {
  const root = document.documentElement;
  const dark =
    root.classList.contains("dark-mode") ||
    document.body.classList.contains("dark-mode");
  // Drag state and page transitions also toggle body classes. The accent is
  // controlled by data-theme or inline overrides, so these need no style read.
  if (
    palette?.dark === dark &&
    records?.every((record) => record.attributeName === "class")
  )
    return;
  const accent = getComputedStyle(document.body)
    .getPropertyValue("--ui-accent")
    .trim();
  if (palette && dark === palette.dark && accent === palette.accent) return;
  palette = { dark, accent };
  for (const listener of paletteListeners) listener();
}
function readPalette(): Palette {
  if (!palette) measurePalette();
  return palette!;
}
function observePalette(listener: () => void) {
  if (!observer) {
    observer = new MutationObserver(measurePalette);
    for (const element of [document.documentElement, document.body])
      observer.observe(element, {
        attributes: true,
        attributeFilter: ["class", "style", "data-theme"],
      });
    measurePalette();
  }
  paletteListeners.add(listener);
  return () => {
    paletteListeners.delete(listener);
    if (!paletteListeners.size) {
      observer?.disconnect();
      observer = undefined;
      palette = undefined;
    }
  };
}
function DocumentThemeTokens() {
  const { token } = theme.useToken();
  const radius = `${token.borderRadius}px`;
  useLayoutEffect(() => {
    // Native controls and portals live across several React roots.
    const style = document.documentElement.style;
    if (style.getPropertyValue("--ui-radius") !== radius)
      style.setProperty("--ui-radius", radius);
    const buttonRadiusValue = `${buttonRadius}px`;
    if (style.getPropertyValue("--ui-button-radius") !== buttonRadiusValue)
      style.setProperty("--ui-button-radius", buttonRadiusValue);
  }, [radius]);
  return null;
}

const feedbackIcons = {
  closeIcon: <CloseIcon size="1em" />,
  infoIcon: <InfoIcon size="1em" />,
  successIcon: <CheckIcon size="1em" />,
  errorIcon: <ErrorIcon size="1em" />,
  warningIcon: <WarningIcon size="1em" />,
};
const loadingIcon = <SpinnerIcon size="1em" className="tabler-spinner" />;
// Stable across independent React roots and parent re-renders. Only the
// language itself changes Ant's locale, not individual lazy message catalogs.
const controls = {
  wave: { showEffect: showInsetWave },
  select: {
    suffixIcon: <CaretDownIcon size="1em" />,
    menuItemSelectedIcon: <CheckIcon size="1em" />,
    clearIcon: <CloseIcon size="1em" />,
    removeIcon: <CloseIcon size="1em" />,
    loadingIcon,
  },
  button: { loadingIcon },
  modal: feedbackIcons,
  alert: feedbackIcons,
  tabs: {
    moreIcon: <MoreIcon size="1em" />,
    addIcon: <PlusIcon size="1em" />,
    removeIcon: <CloseIcon size="1em" />,
  },
  tag: { closable: false, closeIcon: <CloseIcon size="1em" /> },
  spin: { indicator: loadingIcon },
};
// ConfigProvider already includes English. Other regional control strings
// arrive with the matching app catalog, including a late initial download.
function readControlLocale() {
  const language = WorkTimeApp.i18n.language;
  return language === "en"
    ? en
    : (WorkTimeApp.data?.controlLocales?.[language] ?? zhCN);
}

export function ApplicationTheme({ children }: PropsWithChildren) {
  const locale = useSyncExternalStore(observeLanguage, readControlLocale);
  const { dark, accent } = useSyncExternalStore(observePalette, readPalette);
  const tokens = useMemo(
    () => ({
      algorithm: [
        dark ? theme.darkAlgorithm : theme.defaultAlgorithm,
        theme.compactAlgorithm,
      ],
      token: {
        ...(accent && { colorPrimary: accent }),
        fontFamily: "var(--font-ui-medium)",
        fontSize: 14,
        borderRadius,
        borderRadiusXS: borderRadius,
        borderRadiusSM: borderRadius,
        borderRadiusLG: borderRadius,
        borderRadiusOuter: borderRadius,
        focusOutline: false,
        controlOutlineWidth: 0,
        motion: true,
      },
      components: {
        Button: {
          ...(dark ? darkDangerButton : lightDangerButton),
          borderRadius: buttonRadius,
          borderRadiusSM: buttonRadius,
          borderRadiusLG: buttonRadius,
        },
        Segmented: {
          borderRadius: buttonRadius,
          borderRadiusXS: buttonRadius,
          borderRadiusSM: buttonRadius,
          borderRadiusLG: buttonRadius,
        },
      },
    }),
    [dark, accent],
  );
  return (
    <ConfigProvider
      locale={locale}
      theme={tokens}
      {...controls}
      getPopupContainer={popupContainer}
    >
      <DocumentThemeTokens />
      {children}
    </ConfigProvider>
  );
}

function popupContainer(trigger?: HTMLElement) {
  return (
    trigger?.closest<HTMLElement>("dialog[open], [popover]") ?? document.body
  );
}
