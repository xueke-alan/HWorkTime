"use strict";
/** Personal profile and city picker own their form, independent of schedule drafts. */
WorkTimeApp.ui.secondary.personal = function ({
  core: C,
  element: $,
  model,
  actions,
  escape: esc,
  application,
}) {
  const events = WorkTimeApp.ui.createEventScope();
  const directory = WorkTimeApp.data.weatherCities?.cities || [];
  function resolveCity(value) {
    const text = String(value || "").trim();
    return directory.find((city) =>
      [
        city.id,
        city.name,
        city.label,
        city.name.replace(/市$/, "") + "市",
        WorkTimeApp.data.contentEnglish?.[city.name],
        ...Object.values(WorkTimeApp.data.contentLocales || {}).map(
          (catalog) => catalog[city.name],
        ),
        WorkTimeApp.i18n.city(city.name),
      ].includes(text),
    );
  }
  let cityView = null;
  function syncCity() {
    cityView?.sync(
      directory.map((city) => ({
        value:
          directory.filter((other) => other.name === city.name).length > 1
            ? city.label
            : WorkTimeApp.i18n.city(city.name),
        label: WorkTimeApp.i18n.city(city.name),
        detail: WorkTimeApp.i18n.message(city.office || ""),
      })),
    );
  }
  function closeCities() {
    cityView?.close();
  }

  let dateValidationShown = false;
  function dateValue() {
    return $("employmentDate").value;
  }
  function finishDate() {
    WorkTimeApp.ui.workspaceViews.validateDateValue($("employmentDate"));
    savePersonal({ validate: true });
  }
  function refreshPersonalSettings() {
    WorkTimeApp.ui.workspaceViews.setDateValue(
      $("employmentDate"),
      model.state.personal.employmentDate,
    );
    dateValidationShown = false;
    $("workCity").value = model.state.personal.workCity;
    const selectedCity = resolveCity(model.state.personal.workCity);
    if (selectedCity)
      $("workCity").value = WorkTimeApp.i18n.city(selectedCity.name);
    syncCity();
    closeCities();
    WorkTimeApp.ui.fieldErrors.clear($("personalSettingsError"));
  }
  async function savePersonal({ validate = false, cityOnly = false } = {}) {
    const errorElement = $("personalSettingsError");
    try {
      let employmentDate = dateValue();
      const invalidDate = employmentDate && !C.validDate(employmentDate);
      if (invalidDate) {
        if (validate) throw Error(WorkTimeApp.i18n.t("copy.63fba7648e"));
        if (!cityOnly) {
          if (dateValidationShown)
            WorkTimeApp.ui.fieldErrors.clear(errorElement);
          dateValidationShown = false;
          return;
        }
        employmentDate = model.state.personal.employmentDate;
      }
      const result = await application.savePersonal({
        employmentDate,
        workCity: (() => {
          const value = $("workCity").value.trim();
          const city = resolveCity(value);
          return city ? city.name + "市" : value;
        })(),
      });
      WorkTimeApp.ui.fieldErrors.show(
        errorElement,
        result.persisted
          ? null
          : {
              code: "UNSAVED",
              message: WorkTimeApp.i18n.t("copy.3b3b385082"),
            },
      );
      if (result.persisted && invalidDate && dateValidationShown)
        WorkTimeApp.ui.fieldErrors.show(errorElement, {
          code: "VALIDATION",
          message: WorkTimeApp.i18n.t("copy.63fba7648e"),
        });
      if (!invalidDate || !result.persisted) dateValidationShown = false;
      if (result.changed) actions.render();
      if (!result.persisted)
        actions.saveFeedback(false, WorkTimeApp.i18n.t("copy.656eca0076"));
    } catch (error) {
      dateValidationShown = true;
      WorkTimeApp.ui.fieldErrors.show(errorElement, {
        code: "VALIDATION",
        message: error.userMessage || error.message,
      });
    }
  }
  let bound = false;
  function bind() {
    if (bound) return;
    bound = true;
    cityView = WorkTimeApp.ui.workspaceViews.mountCityField(
      $("workCityField"),
      $("workCity"),
    );
    events.listen($("settingsPane"), "settings-closed", closeCities);
    events.listen(
      $("personalSettingsPane"),
      "personal-settings-close",
      closeCities,
    );
    events.listen(
      $("personalSettingsPane"),
      "personal-settings-open",
      refreshPersonalSettings,
    );
    refreshPersonalSettings();
    events.listen(document, "worktime:languagechange", () => {
      const value = $("workCity").value;
      const city = resolveCity(value);
      if (city) $("workCity").value = WorkTimeApp.i18n.city(city.name);
      syncCity();
    });
    events.listen($("employmentDate"), "blur", finishDate);
    const onPersonalInput = (event) => {
      if (event.target === $("employmentDate")) {
        savePersonal();
      } else if (event.target === $("workCity")) {
        savePersonal({ cityOnly: true });
      }
    };
    events.handler($("personalSettingsForm"), "oninput", onPersonalInput);
    events.handler($("personalSettingsForm"), "onchange", onPersonalInput);
    events.handler($("personalSettingsForm"), "onsubmit", (event) => {
      event.preventDefault();
      finishDate();
    });
  }
  function dispose() {
    events.dispose();
    bound = false;
    cityView?.dispose();
    cityView = null;
  }
  function hasDraft() {
    if ($("settingsPane").hidden) return false;
    const personal = model.state.personal;
    const city = resolveCity(personal.workCity);
    const displayCity = city
      ? WorkTimeApp.i18n.city(city.name)
      : personal.workCity;
    return (
      dateValue() !== personal.employmentDate ||
      $("workCity").value !== displayCity
    );
  }
  return {
    bind,
    dispose,
    hasDraft,
    onSaveRecovered() {
      WorkTimeApp.ui.fieldErrors.saved($("personalSettingsError"));
    },
  };
};
