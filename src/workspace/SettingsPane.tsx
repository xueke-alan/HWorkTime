import DateInput from "../components/DateInput";
import Label from "../components/Label";
import SettingsSwitcher from "./SettingsTabs";
import WorkScheduleSettings from "./WorkScheduleSettings";
import { SidebarHeader } from "./SidebarLayout";
import Button from "antd/es/button";
import PreferenceFields from "./PreferenceFields";
import PageDisplaySettings from "./PageDisplaySettings";
import "../styles/settings-pane.css";
export default function SettingsPane() {
  return (
    <>
      <section
        id="settingsPane"
        data-sidebar-region=""
        className="page-settings-pane"
        hidden
        aria-labelledby="pageSettingsTitle"
      >
        <SidebarHeader className="editor-mode-header page-settings-header">
          <h2 id="pageSettingsTitle" data-i18n-text='{"0":"copy.165118b1d4"}'>
            我的设置
          </h2>
        </SidebarHeader>
        <div className="settings-tabs settings-tab-commands" hidden>
          <Button
            id="settingsGeneralTab"
            htmlType="button"
            aria-controls="pageSettingsPane"
            aria-selected="false"
            tabIndex={-1}
            data-i18n-text='{"0":"settings.general"}'
            className="hw-button settings-tab"
            data-settings-command=""
          >
            基础
          </Button>
          <Button
            id="settingsWorkTab"
            htmlType="button"
            aria-controls="settingsDialog"
            aria-selected="false"
            tabIndex={-1}
            data-i18n-text='{"0":"settings.work"}'
            className="hw-button settings-tab"
            data-settings-command=""
          >
            工时
          </Button>
          <Button
            id="settingsPersonalTab"
            htmlType="button"
            aria-controls="personalSettingsPane"
            aria-selected="false"
            tabIndex={-1}
            data-i18n-text='{"0":"settings.personal"}'
            className="hw-button settings-tab"
            data-settings-command=""
          >
            个人
          </Button>
          <Button
            id="settingsPageTab"
            htmlType="button"
            aria-controls="pageDisplaySettingsPane"
            aria-selected="false"
            tabIndex={-1}
            data-i18n-text='{"0":"settings.page"}'
            className="hw-button settings-tab"
            data-settings-command=""
          >
            更多
          </Button>
        </div>
        <SettingsSwitcher />
        <section
          id="pageSettingsPane"
          data-sidebar-order="10"
          data-sidebar-page=""
          className="settings-tab-panel"
          tabIndex={0}
          hidden
          aria-labelledby="settingsGeneralTabLabel"
        >
          <div className="page-settings-body settings-pane-content">
            <PreferenceFields />
            <hr
              className="settings-content-divider"
              data-sidebar-motion-group=""
            />
            <div className="auto-backup-settings" data-sidebar-motion-group="">
              <div className="field auto-backup-folder" id="autoBackupFolder">
                <label
                  id="autoBackupFolderLabel"
                  htmlFor="autoBackupFolderChoose"
                  data-i18n-text='{"0":"runtimeFolder.folderLabel"}'
                >
                  运行文件夹
                </label>
                <div
                  className="auto-backup-folder-control"
                  role="group"
                  aria-labelledby="autoBackupFolderLabel"
                >
                  <Button
                    id="autoBackupFolderChoose"
                    htmlType="button"
                    className="auto-backup-folder-action"
                    aria-describedby="autoBackupFolderStatus"
                    disabled
                  >
                    <span
                      className="auto-backup-folder-name"
                      data-i18n-text='{"0":"runtimeFolder.label"}'
                    >
                      选择运行文件夹
                    </span>
                  </Button>
                </div>
                <p
                  id="autoBackupFolderStatus"
                  className="help"
                  role="status"
                  hidden
                />
                <div className="row" hidden>
                  <Button
                    id="autoBackupFolderRetry"
                    htmlType="button"
                    aria-describedby="autoBackupFolderStatus"
                  />
                </div>
              </div>
              <label
                id="appInstallLabel"
                className="label"
                htmlFor="appInstallButton"
              />
              <Button
                id="appInstallButton"
                htmlType="button"
                icon={
                  <svg className="ui-icon" aria-hidden="true">
                    <use href="#icon-install-desktop" />
                  </svg>
                }
              />
            </div>
          </div>
        </section>
        <section
          id="settingsDialog"
          data-sidebar-order="20"
          data-sidebar-page=""
          className="settings-tab-panel"
          tabIndex={0}
          hidden
          aria-labelledby="settingsWorkTabLabel"
        >
          <WorkScheduleSettings />
        </section>
        <section
          id="personalSettingsPane"
          data-sidebar-order="30"
          data-sidebar-page=""
          className="settings-tab-panel"
          tabIndex={0}
          hidden
          aria-labelledby="settingsPersonalTabLabel"
        >
          <div className="page-settings-body settings-pane-content">
            <form
              id="personalSettingsForm"
              aria-label="个人信息"
              data-i18n-aria-label="copy.c241ef1b93"
            >
              <div className="settings-field-row" data-sidebar-motion-group="">
                <Label
                  htmlFor="employmentDate"
                  labelId="employmentDateLabel"
                  descriptionId="employmentDateDescription"
                  title={
                    <span data-i18n-text='{"0":"copy.9bf4a979d8"}'>
                      入职日期
                    </span>
                  }
                  description={
                    <span
                      id="personalSettingsError"
                      className="warnings"
                      role="alert"
                    />
                  }
                >
                  <DateInput
                    id="employmentDate"
                    aria-labelledby="employmentDateLabel"
                    aria-describedby="employmentDateDescription"
                    min="1900-01-01"
                    max="9999-12-31"
                    placeholder="YYYY-MM-DD"
                  />
                </Label>
                <Label
                  htmlFor="workCityTrigger"
                  labelId="workCityLabel"
                  title={
                    <span data-i18n-text='{"0":"copy.acb666728b"}'>
                      工作城市
                    </span>
                  }
                >
                  <input id="workCity" type="hidden" />
                  <div id="workCityField" />
                </Label>
              </div>
            </form>
          </div>
        </section>
        <section
          id="pageDisplaySettingsPane"
          className="settings-tab-panel"
          hidden
          aria-labelledby="settingsPageTabLabel"
        >
          <PageDisplaySettings />
        </section>
      </section>
    </>
  );
}
