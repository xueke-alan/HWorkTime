import { useLanguage } from "../ApplicationTheme";
import Select from "../components/Select";
import { usePreference } from "./PreferenceFields";
import { SwitchField } from "./SwitchField";
import {
  DOG_PATTERNS,
  PATTERNS,
  type PetSpecies,
} from "./pixelpets/cat-live.js";
import { updateSummaryPet, useSummaryPet } from "./pixelpets/summary-pet-state";
import TopPetSettings from "./top-pets/TopPetSettings";

const currentOvertimeApplication = () =>
  WorkTimeApp.services.preferences.page.state.overtimeApplicationEnabled !==
  false;

function GeneralSettings() {
  useLanguage();
  const { t } = WorkTimeApp.i18n;
  const application = usePreference(
    "overtimeApplicationEnabled",
    currentOvertimeApplication,
    WorkTimeApp.services.preferences.page.saveOvertimeApplicationEnabled,
  );
  return (
    <div className="page-settings-body settings-pane-content">
      <div data-sidebar-motion-group="">
        <div className="page-setting-switch">
          <label
            id="overtimeApplicationEnabledLabel"
            htmlFor="overtimeApplicationEnabledSwitch"
          >
            {t("settings.overtimeApplicationEnabled")}
          </label>
          <SwitchField
            id="overtimeApplicationEnabled"
            labelId="overtimeApplicationEnabledLabel"
            checked={application.value}
            disabled={application.busy}
            onChange={(value) => void application.save(value)}
          />
        </div>
        <p className="warnings" role="status">
          {application.failed && t("copy.121c73541e")}
        </p>
      </div>
    </div>
  );
}

function SummaryPetSettings({ title }: { title: string }) {
  const { t } = WorkTimeApp.i18n;
  const { species, coat, dog } = useSummaryPet();
  const isDog = species === "dog";
  const appearanceId = isDog ? "summaryDogBreed" : "summaryCatCoat";
  const appearanceKey = isDog ? "pixelpets.breed" : "pixelpets.coat";

  return (
    <section
      className="summary-pet-preferences"
      aria-labelledby="summaryPetSettingsTitle"
      data-sidebar-motion-group=""
    >
      <h3 id="summaryPetSettingsTitle">{title}</h3>
      <div className="summary-pet-pickers">
        <Select<PetSpecies>
          id="summaryPetSpecies"
          aria-label={t("pixelpets.species")}
          value={species}
          options={[
            { value: "cat", label: t("pixelpets.cat") },
            { value: "dog", label: t("pixelpets.dog") },
          ]}
          onChange={(value) => {
            if (value) updateSummaryPet((pet) => ({ ...pet, species: value }));
          }}
        />
        <Select<string>
          key={appearanceId}
          id={appearanceId}
          aria-label={t(appearanceKey)}
          value={isDog ? dog.breed : coat}
          options={(isDog ? DOG_PATTERNS : PATTERNS).map(({ name }, index) => ({
            value: name,
            label: t(`${appearanceKey}.${index}`),
          }))}
          onChange={(value) => {
            if (value !== undefined)
              updateSummaryPet((pet) =>
                isDog
                  ? { ...pet, dog: { ...pet.dog, breed: value } }
                  : { ...pet, coat: value },
              );
          }}
        />
      </div>
    </section>
  );
}

const moreTabs = [
  {
    key: "general",
    panel: "moreGeneralSettings",
    tab: "moreGeneralSettingsTab",
    label: "settings.moreGeneral",
    icon: "settings",
  },
  {
    key: "pets",
    panel: "morePetSettings",
    tab: "morePetSettingsTab",
    label: "settings.pets",
    icon: "heart",
  },
] as const;

export default function PageDisplaySettings() {
  useLanguage();
  const { t } = WorkTimeApp.i18n;
  return (
    <>
      <div
        className="more-settings-tabs"
        role="tablist"
        aria-labelledby="settingsPageTabLabel"
        data-more-settings-tabs=""
      >
        {moreTabs.map(({ key, panel, tab, label, icon }, index) => (
          <button
            key={key}
            type="button"
            id={tab}
            role="tab"
            aria-controls={panel}
            aria-selected={index === 0}
            tabIndex={index === 0 ? 0 : -1}
            data-more-settings-tab={key}
          >
            <svg className="ui-icon" aria-hidden="true">
              <use href={`#icon-${icon}`} />
            </svg>
            {t(label)}
          </button>
        ))}
      </div>
      {moreTabs.map(({ key, panel, tab }, index) => (
        <section
          key={key}
          id={panel}
          role="tabpanel"
          aria-labelledby={tab}
          tabIndex={0}
          className="settings-tab-panel"
          data-sidebar-page=""
          data-sidebar-order={40 + index}
          hidden={index !== 0}
        >
          {key === "general" ? (
            <GeneralSettings />
          ) : (
            <div className="page-settings-body settings-pane-content">
              <SummaryPetSettings title={t("settings.summaryPet")} />
              <hr
                className="settings-content-divider"
                data-sidebar-motion-group=""
              />
              <TopPetSettings />
            </div>
          )}
        </section>
      ))}
    </>
  );
}
