import { useLayoutEffect, useState } from "react";
import { useLanguage } from "../ApplicationTheme";
import ToolbarSegmented from "./ToolbarSegmented";

const items = [
  { key: "settingsGeneralTab", label: "settings.general" },
  { key: "settingsWorkTab", label: "settings.work" },
  { key: "settingsPersonalTab", label: "settings.personal" },
  { key: "settingsPageTab", label: "settings.page" },
] as const;

type Setting = (typeof items)[number]["key"];

function getSelectedSetting(): Setting {
  const selected = document.querySelector(
    '.settings-tab-commands [aria-selected="true"]',
  );
  return items.find(({ key }) => key === selected?.id)?.key ?? items[0].key;
}

export default function SettingsSwitcher() {
  useLanguage();
  const [active, setActive] = useState<Setting>(items[0].key);
  const [locked, setLocked] = useState(false);
  useLayoutEffect(() => {
    const commands = document.querySelector(".settings-tab-commands")!;
    const sync = () => {
      setActive(getSelectedSetting());
      setLocked(
        commands.querySelector<HTMLButtonElement>("#settingsGeneralTab")
          ?.disabled ?? false,
      );
    };
    const observer = new MutationObserver(sync);
    observer.observe(commands, {
      subtree: true,
      attributes: true,
      attributeFilter: ["aria-selected", "disabled"],
    });
    sync();
    return () => observer.disconnect();
  }, []);
  return (
    <div className="settings-option-bar" data-sidebar-region-chrome="">
      <ToolbarSegmented<Setting>
        className="settings-option-switcher"
        aria-labelledby="pageSettingsTitle"
        aria-controls="pageSettingsPane settingsDialog personalSettingsPane pageDisplaySettingsPane"
        value={active}
        getValue={getSelectedSetting}
        options={items.map(({ key, label }) => ({
          value: key,
          disabled: locked && key !== "settingsWorkTab",
          label: (
            <span id={`${key}Label`} data-settings-tab={key}>
              {WorkTimeApp.i18n.t(label)}
            </span>
          ),
        }))}
        onChange={(id) => WorkTimeApp.ui.selectSettingsTab?.(id)}
      />
    </div>
  );
}
