import Btn from "../components/Btn";
import Button from "antd/es/button";
import { lazy, Suspense, useEffect, useState } from "react";
import { useReload, useRestore } from "../imports/confirmations";

const Confirmations = lazy(() => import("../imports/ImportConfirmations"));
function DeferredDialogs() {
  const backup = useRestore();
  const reload = useReload();
  const visible = backup.visible || !!reload.confirm;
  const [usedConfirmations, keepConfirmations] = useState(false);
  useEffect(() => {
    if (visible) keepConfirmations(true);
  }, [visible]);
  return (
    <Suspense fallback={null}>
      {(usedConfirmations || visible) && <Confirmations />}
    </Suspense>
  );
}

export default function WorkspaceDialogs() {
  return (
    <>
      <dialog
        id="scheduleRangeDialog"
        aria-labelledby="scheduleRangeTitle"
        data-ui="dialog"
      >
        <div className="dialog-head">
          <h2 id="scheduleRangeTitle" data-i18n-text='{"0":"copy.073381b8eb"}'>
            应用作息
          </h2>
          <Button
            htmlType="button"
            data-close="scheduleRangeDialog"
            aria-label="关闭"
            data-i18n-aria-label="copy.6c14bd7f6f"
            className="hw-button ui-button"
          >
            <svg className="ui-icon" aria-hidden="true">
              <use href="#icon-close" />
            </svg>
          </Button>
        </div>
        <form id="scheduleRangeForm">
          <div className="dialog-body">
            <div className="schedule-range-fields">
              <div
                id="scheduleDraftSummary"
                className="schedule-draft-summary"
                aria-label="待应用的作息"
                data-i18n-aria-label="copy.61800cf5a4"
              ></div>
              <div className="field schedule-range-field">
                <label
                  id="scheduleRangeLabel"
                  htmlFor="scheduleRangeTrigger"
                  data-i18n-text='{"0":"copy.4aa9b5b102"}'
                >
                  应用范围
                </label>
                <div id="scheduleRangePicker" className="schedule-range-picker">
                  <select
                    defaultValue="future"
                    id="scheduleRangeChoice"
                    className="schedule-range-native"
                    tabIndex={-1}
                    aria-hidden="true"
                    data-ui="select"
                  >
                    <option
                      value="all"
                      data-i18n-text='{"0":"copy.bf76c37d03"}'
                    >
                      全部日期
                    </option>
                    <option
                      value="future"
                      data-i18n-text='{"0":"copy.15b829106b"}'
                    >
                      从今天起
                    </option>
                    <option
                      value="week"
                      data-i18n-text='{"0":"copy.9266e6b528"}'
                    >
                      今天起7个自然日
                    </option>
                    <option
                      value="month"
                      data-i18n-text='{"0":"copy.516037a809"}'
                    >
                      今天至本月末
                    </option>
                    <option
                      value="custom"
                      data-i18n-text='{"0":"copy.32981249bd"}'
                    >
                      自定义日期范围
                    </option>
                  </select>
                  <Button
                    id="scheduleRangeTrigger"
                    htmlType="button"
                    role="combobox"
                    aria-labelledby="scheduleRangeLabel scheduleRangeValue"
                    aria-haspopup="listbox"
                    aria-expanded="false"
                    aria-controls="scheduleRangeOptions"
                    className="hw-button ui-button"
                  >
                    <span
                      className="button-label"
                      id="scheduleRangeValue"
                      data-i18n-text='{"0":"copy.15b829106b"}'
                    >
                      从今天起
                    </span>
                    <svg
                      className="ui-icon schedule-range-chevron"
                      aria-hidden="true"
                    >
                      <use href="#icon-caret-down" />
                    </svg>
                  </Button>
                  <div
                    id="scheduleRangeOptions"
                    role="listbox"
                    aria-labelledby="scheduleRangeLabel"
                    hidden
                  ></div>
                </div>
              </div>
              <div id="scheduleCustomDates" className="two" hidden>
                <div className="field" data-ui="field">
                  <label
                    htmlFor="scheduleRangeStart"
                    data-i18n-text='{"0":"copy.1f29196891"}'
                  >
                    开始日期
                  </label>
                  <input
                    id="scheduleRangeStart"
                    min="1900-01-01"
                    max="9999-12-31"
                    className="hw-field"
                    type="date"
                  />
                </div>
                <div className="field" data-ui="field">
                  <label
                    htmlFor="scheduleRangeEnd"
                    data-i18n-text='{"0":"copy.f4b9b2b5de"}'
                  >
                    结束日期
                  </label>
                  <input
                    id="scheduleRangeEnd"
                    min="1900-01-01"
                    max="9999-12-31"
                    className="hw-field"
                    type="date"
                  />
                </div>
              </div>
              <label
                id="scheduleNoEndLabel"
                hidden
                data-i18n-text='{"0":"copy.f5cf573859"}'
              >
                <input
                  id="scheduleNoEnd"
                  type="checkbox"
                  className="hw-check"
                />
                持续生效，不设结束日期
              </label>
              <div className="schedule-range-note">
                <p id="scheduleRangeDescription" aria-live="polite"></p>
                <p className="help" data-i18n-text='{"0":"copy.c93512f2d8"}'>
                  范围内覆盖已有作息，范围外保留原安排。不会修改实际打卡及请假时长。
                </p>
              </div>
              <div
                id="scheduleRangeError"
                className="warnings"
                role="alert"
              ></div>
            </div>
            <section
              className="schedule-arrangements"
              aria-labelledby="scheduleListTitle"
            >
              <h3
                id="scheduleListTitle"
                data-i18n-text='{"0":"copy.0c9744ed6a"}'
              >
                作息安排
              </h3>
              <p className="help" data-i18n-text='{"0":"copy.6c8aa183ec"}'>
                选择卡片载入作息，再选择应用范围。基础作息用于未被日期区间覆盖的日期。
              </p>
              <div id="scheduleList"></div>
            </section>
          </div>
          <div className="dialog-foot" data-ui="toolbar">
            <Button
              htmlType="button"
              data-close="scheduleRangeDialog"
              className="hw-button ui-button"
            >
              <span
                className="button-label"
                data-i18n-text='{"0":"copy.4d0b4688c7"}'
              >
                取消
              </span>
            </Button>
            <Button htmlType="submit" className="hw-button ui-button primary">
              <span
                className="button-label"
                data-i18n-text='{"0":"copy.073381b8eb"}'
              >
                应用作息
              </span>
            </Button>
          </div>
        </form>
      </dialog>
      <dialog
        id="scheduleDraftDialog"
        aria-labelledby="scheduleDraftTitle"
        data-ui="dialog"
      >
        <div className="dialog-head">
          <h2 id="scheduleDraftTitle" data-i18n-text='{"0":"copy.c8c0111f42"}'>
            作息尚未应用
          </h2>
        </div>
        <div className="dialog-body">
          <p data-i18n-text='{"0":"copy.6b8331cd87"}'>
            是否先应用当前作息草稿？
          </p>
        </div>
        <div className="dialog-foot" data-ui="toolbar">
          <Button
            id="scheduleDraftContinue"
            htmlType="button"
            className="hw-button ui-button"
          >
            <span
              className="button-label"
              data-i18n-text='{"0":"copy.3a481bc764"}'
            >
              继续编辑
            </span>
          </Button>
          <Button
            id="scheduleDraftDiscard"
            htmlType="button"
            className="hw-button ui-button"
          >
            <span
              className="button-label"
              data-i18n-text='{"0":"copy.b8a81b7a9c"}'
            >
              放弃
            </span>
          </Button>
          <Button
            id="scheduleDraftApply"
            htmlType="button"
            className="hw-button ui-button primary"
          >
            <span
              className="button-label"
              data-i18n-text='{"0":"copy.4562024dde"}'
            >
              应用
            </span>
          </Button>
        </div>
      </dialog>
      <DeferredDialogs />
      <dialog id="oaLinkDialog" data-ui="dialog">
        <div className="dialog-head">
          <h2 data-i18n-text='{"0":"copy.150aff1e54"}'>OA系统链接</h2>
          <Btn
            data-close="oaLinkDialog"
            aria-label="关闭"
            data-i18n-aria-label="copy.6c14bd7f6f"
            className="hw-button ui-button"
            htmlType="button"
            icon={
              <svg className="ui-icon" aria-hidden="true">
                <use href="#icon-close" />
              </svg>
            }
          ></Btn>
        </div>
        <form id="oaLinkForm">
          <div className="dialog-body">
            <div className="field" data-ui="field">
              <label
                htmlFor="oaLinkInput"
                data-i18n-text='{"0":"copy.08678f1c4e"}'
              >
                OA 网页地址
              </label>
              <input
                id="oaLinkInput"
                type="url"
                required
                autoComplete="url"
                placeholder="https://oa.example.com"
                className="hw-field"
              />
            </div>
            <p id="oaLinkError" className="warnings" role="alert"></p>
          </div>
          <div className="dialog-foot" data-ui="toolbar">
            <Btn
              data-close="oaLinkDialog"
              htmlType="button"
              className="hw-button ui-button"
            >
              <span
                className="button-label"
                data-i18n-text='{"0":"copy.4d0b4688c7"}'
              >
                取消
              </span>
            </Btn>
            <Btn htmlType="submit" className="hw-button ui-button primary">
              <span
                className="button-label"
                data-i18n-text='{"0":"copy.4c61b4be42"}'
              >
                保存链接
              </span>
            </Btn>
          </div>
        </form>
      </dialog>
      <dialog id="initializeDialog" data-ui="dialog">
        <div className="dialog-head">
          <h2 data-i18n-text='{"0":"copy.4e07c587e5"}'>初始化存档</h2>
          <Button
            data-close="initializeDialog"
            aria-label="关闭"
            data-i18n-aria-label="copy.6c14bd7f6f"
            className="hw-button ui-button"
            htmlType="button"
          >
            <svg className="ui-icon" aria-hidden="true">
              <use href="#icon-close" />
            </svg>
          </Button>
        </div>
        <div className="dialog-body">
          <p data-i18n-text='{"0":"copy.84340d29f7"}'>
            初始化将放弃损坏的旧存档及当前页面临时修改，清空全部工作记录、导入历史、时间模板、作息安排和个人工作设置，恢复默认工作设置。保留当前页面主题。
          </p>
          <p className="help" data-i18n-text='{"0":"copy.5006e352ed"}'>
            此操作无法撤销。建议先导出原始数据，供后续排查或修复。
          </p>
          <Button
            id="exportBeforeInitialize"
            htmlType="button"
            className="hw-button ui-button"
          >
            <span
              className="button-label"
              data-i18n-text='{"0":"copy.8118ac63b6"}'
            >
              导出原始数据
            </span>
          </Button>
          <p id="initializeError" className="warnings" role="alert"></p>
        </div>
        <div className="dialog-foot" data-ui="toolbar">
          <Button
            data-close="initializeDialog"
            className="hw-button ui-button"
            htmlType="button"
          >
            <span
              className="button-label"
              data-i18n-text='{"0":"copy.4d0b4688c7"}'
            >
              取消
            </span>
          </Button>
          <Button
            id="confirmInitialize"
            htmlType="button"
            className="hw-button ui-button danger"
          >
            <span
              className="button-label"
              data-i18n-text='{"0":"copy.3007b15e73"}'
            >
              放弃旧存档并初始化
            </span>
          </Button>
        </div>
      </dialog>
      <input
        id="backupFile"
        type="file"
        accept=".json,.txt,application/json,text/plain"
        data-ui="input"
      />

      <div
        id="workCityOptions"
        role="listbox"
        aria-label="工作城市选项"
        hidden
        data-i18n-aria-label="copy.87a138fbd1"
      ></div>
    </>
  );
}
