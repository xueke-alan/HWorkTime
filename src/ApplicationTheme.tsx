import ConfigProvider from "antd/es/config-provider";
import theme from "antd/es/theme";
import zhCN from "antd/es/locale/zh_CN";
import zhHK from "antd/es/locale/zh_HK";
import zhTW from "antd/es/locale/zh_TW";
import en from "antd/es/locale/en_US";
import ja from "antd/es/locale/ja_JP";
import ko from "antd/es/locale/ko_KR";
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

const locales: Record<string, typeof zhCN> = {
  "zh-CN": zhCN,
  "zh-TW": zhTW,
  "zh-HK": zhHK,
  en,
  ja,
  ko,
};

let catalogRevision = 0;
const languageListeners = new Set<() => void>();
function catalogChanged() {
  catalogRevision++;
  for (const listener of languageListeners) listener();
}
function observeLanguage(listener: () => void) {
  if (!languageListeners.size) {
    document.addEventListener("worktime:languagechange", catalogChanged);
    document.addEventListener("worktime:localemodule", catalogChanged);
  }
  languageListeners.add(listener);
  return () => {
    languageListeners.delete(listener);
    if (!languageListeners.size) {
      document.removeEventListener("worktime:languagechange", catalogChanged);
      document.removeEventListener("worktime:localemodule", catalogChanged);
    }
  };
}
export function useLanguage() {
  useSyncExternalStore(
    observeLanguage,
    () => catalogRevision + ":" + WorkTimeApp.i18n.language,
  );
  return WorkTimeApp.i18n.language;
}
interface Palette {
  dark: boolean;
  accent: string;
}
let palette: Palette | undefined;
let observer: MutationObserver | undefined;
const paletteListeners = new Set<() => void>();
function measurePalette() {
  const root = document.documentElement;
  const dark =
    root.classList.contains("dark-mode") ||
    document.body.classList.contains("dark-mode");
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

export function ApplicationTheme({ children }: PropsWithChildren) {
  const language = useLanguage();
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
      locale={locales[language] ?? zhCN}
      theme={tokens}
      wave={{ showEffect: showInsetWave }}
      select={{
        suffixIcon: <CaretDownIcon size="1em" />,
        menuItemSelectedIcon: <CheckIcon size="1em" />,
        clearIcon: <CloseIcon size="1em" />,
        removeIcon: <CloseIcon size="1em" />,
        loadingIcon: <SpinnerIcon size="1em" className="tabler-spinner" />,
      }}
      button={{
        loadingIcon: <SpinnerIcon size="1em" className="tabler-spinner" />,
      }}
      modal={{
        closeIcon: <CloseIcon size="1em" />,
        infoIcon: <InfoIcon size="1em" />,
        successIcon: <CheckIcon size="1em" />,
        errorIcon: <ErrorIcon size="1em" />,
        warningIcon: <WarningIcon size="1em" />,
      }}
      alert={{
        closeIcon: <CloseIcon size="1em" />,
        infoIcon: <InfoIcon size="1em" />,
        successIcon: <CheckIcon size="1em" />,
        errorIcon: <ErrorIcon size="1em" />,
        warningIcon: <WarningIcon size="1em" />,
      }}
      tabs={{
        moreIcon: <MoreIcon size="1em" />,
        addIcon: <PlusIcon size="1em" />,
        removeIcon: <CloseIcon size="1em" />,
      }}
      tag={{ closable: false, closeIcon: <CloseIcon size="1em" /> }}
      spin={{
        indicator: <SpinnerIcon size="1em" className="tabler-spinner" />,
      }}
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
