import Btn from "../components/Btn";
import Button from "antd/es/button";
import { createDeferredModule } from "../components/deferred-module";
import { PendingDialog } from "../components/DeferredModal";
import { confirmations, useReload, useRestore } from "../imports/confirmations";

export const loadImportConfirmations = () =>
  import("../imports/ImportConfirmations");
const useConfirmations = createDeferredModule(loadImportConfirmations);
function DeferredDialogs() {
  const backup = useRestore();
  const reload = useReload();
  const visible = backup.visible || !!reload.confirm;
  const { module, retry } = useConfirmations(visible);
  if (module) return <module.default />;
  if (!visible) return null;
  return (
    <PendingDialog
      retry={retry}
      onCancel={() => {
        if (backup.visible) confirmations.close(confirmations.restore);
        else confirmations.reload.confirm = null;
      }}
    />
  );
}

export default function WorkspaceDialogs() {
  return (
    <>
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
      <dialog id="oaLinkDialog" aria-labelledby="oaLinkTitle" data-ui="dialog">
        <div className="dialog-head">
          <h2 id="oaLinkTitle" data-i18n-text='{"0":"copy.150aff1e54"}'>
            OA系统链接
          </h2>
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
                aria-describedby="oaLinkError"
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
      <dialog
        id="initializeDialog"
        aria-labelledby="initializeTitle"
        aria-describedby="initializeDescription initializeWarning"
        data-ui="dialog"
      >
        <div className="dialog-head">
          <h2 id="initializeTitle" data-i18n-text='{"0":"copy.4e07c587e5"}'>
            初始化存档
          </h2>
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
          <p
            id="initializeDescription"
            data-i18n-text='{"0":"copy.84340d29f7"}'
          >
            初始化将放弃损坏的旧存档及当前页面临时修改，清空全部工作记录、导入历史、时间模板、作息安排和个人工作设置，恢复默认工作设置。保留当前页面主题。
          </p>
          <p
            id="initializeWarning"
            className="help"
            data-i18n-text='{"0":"copy.5006e352ed"}'
          >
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
    </>
  );
}
