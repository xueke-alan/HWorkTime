import { useLanguage } from "../ApplicationTheme";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import Button from "antd/es/button";
import Modal from "antd/es/modal";
import {
  resolveSidebarModalOrigin,
  sidebarModalMotion,
} from "./sidebar-modal-motion";
import Select from "../components/Select";
import { usePreference } from "./PreferenceFields";
import { SwitchField } from "./SwitchField";
import ToolbarSegmented from "./ToolbarSegmented";
import type { PetSpecies } from "./pixelpets/cat-live.js";
import { breeds, coats } from "./pixelpets/appearance-names.json";
import { updateSummaryPet, useSummaryPet } from "./pixelpets/summary-pet-state";

const currentOvertimeApplication = () =>
  WorkTimeApp.services.preferences.page.state.overtimeApplicationEnabled !==
  false;

type ServerStatus = Awaited<
  ReturnType<typeof WorkTimeApp.services.sharedFolderTransport.serverStatus>
>;
type CardStatus = ServerStatus | "Checking" | "Setup";

function OnlineWizardStep({
  index,
  current,
  title,
  children,
}: {
  index: number;
  current: number;
  title: string;
  children: ReactNode;
}) {
  const reached = index <= current;
  return (
    <li
      className="online-server-wizard-row"
      aria-current={index === current ? "step" : undefined}
    >
      <div
        className="online-server-wizard-rail"
        data-step-state={
          index < current
            ? "complete"
            : index === current
              ? "active"
              : "upcoming"
        }
      >
        <span className="online-server-wizard-icon" aria-hidden="true">
          {index < current ? "✓" : index + 1}
        </span>
        <span>{title}</span>
      </div>
      <div
        className="online-server-wizard-content"
        data-online-wizard-step={reached ? index : undefined}
        inert={!reached}
      >
        {children}
      </div>
    </li>
  );
}

function OnlineShareGuideWindow({
  kind,
  title,
  children,
}: {
  kind: "explorer" | "properties" | "advanced" | "access" | "run";
  title: string;
  children: ReactNode;
}) {
  return (
    <div
      className={`online-share-guide-window online-share-guide-window--${kind}`}
    >
      <div className="online-share-guide-titlebar">
        {title}
        <span>{kind === "explorer" ? "− □ ×" : "×"}</span>
      </div>
      {children}
    </div>
  );
}

function OnlineShareGuide() {
  const { t } = WorkTimeApp.i18n;
  const runtimeFolder = WorkTimeApp.services.runtimeFolder;
  const folderName = useSyncExternalStore(
    useCallback(
      (onChange: () => void) =>
        runtimeFolder?.subscribe(onChange) ?? (() => {}),
      [runtimeFolder],
    ),
    () => runtimeFolder?.state.name ?? "",
  );
  const label = (key: string) => t(`settings.onlineShareGuide${key}`);
  const exampleAccount = "xwx1234567";
  const properties = (advanced: boolean) => (
    <OnlineShareGuideWindow
      kind="properties"
      title={`server · ${label("Properties")}`}
    >
      <div className="online-share-guide-tabs">
        <span className="online-share-guide-line" />
        <span>{label("SharingTab")}</span>
        <span className="online-share-guide-line" />
        <span className="online-share-guide-line" />
      </div>
      <div className="online-share-guide-properties">
        <div className="online-share-guide-pane">
          <div className="online-share-guide-selected-folder">
            <span className="online-share-guide-folder-icon" />
            <code>server</code>
          </div>
          <span className="online-share-guide-line" />
          {advanced ? (
            <span className="online-share-guide-placeholder" />
          ) : (
            <span className="online-share-guide-highlight">
              {label("Share")}
            </span>
          )}
        </div>
        <div className="online-share-guide-pane">
          <span className="online-share-guide-line" />
          {advanced ? (
            <span className="online-share-guide-highlight">
              {label("AdvancedSharing")}
            </span>
          ) : (
            <span className="online-share-guide-placeholder" />
          )}
        </div>
        <div className="online-share-guide-pane">
          <span className="online-share-guide-line" />
          <span className="online-share-guide-line" />
          <span className="online-share-guide-line" />
        </div>
      </div>
      <div className="online-share-guide-footer">
        <span className="online-share-guide-placeholder" />
        <span className="online-share-guide-placeholder" />
        <span className="online-share-guide-placeholder" />
      </div>
    </OnlineShareGuideWindow>
  );
  const steps = [
    {
      key: "Folder",
      illustration: (
        <div className="online-share-guide-scene online-share-guide-scene--explorer">
          <OnlineShareGuideWindow kind="explorer" title={label("Explorer")}>
            <div className="online-share-guide-address-row">
              <span className="online-share-guide-tools">‹ › ↑</span>
              <span className="online-share-guide-highlight online-share-guide-breadcrumb">
                <span className="online-share-guide-line" />
                <span>›</span>
                {folderName ? (
                  <code title={folderName}>{folderName}</code>
                ) : (
                  <span className="online-share-guide-line" />
                )}
              </span>
              <span className="online-share-guide-placeholder" />
            </div>
            <div className="online-share-guide-explorer-tools">
              {Array.from({ length: 8 }, (_, index) => (
                <span className="online-share-guide-line" key={index} />
              ))}
            </div>
            <div className="online-share-guide-explorer">
              <div className="online-share-guide-tree">
                {Array.from({ length: 13 }, (_, index) => (
                  <span className="online-share-guide-line" key={index} />
                ))}
              </div>
              <div className="online-share-guide-files">
                <div className="online-share-guide-file-head">
                  <span className="online-share-guide-line" />
                  <span className="online-share-guide-line" />
                  <span className="online-share-guide-line" />
                </div>
                {Array.from({ length: 7 }, (_, index) => (
                  <div key={index}>
                    <span className="online-share-guide-folder-icon" />
                    <span className="online-share-guide-line" />
                    <span className="online-share-guide-line" />
                  </div>
                ))}
                <div className="online-share-guide-highlight online-share-guide-selected-folder">
                  <span className="online-share-guide-folder-icon" />
                  <code>server</code>
                </div>
              </div>
              <div className="online-share-guide-preview" />
            </div>
            <div className="online-share-guide-status">
              <span className="online-share-guide-line" />
            </div>
            <div className="online-share-guide-menu">
              <div className="online-share-guide-explorer-tools">
                {Array.from({ length: 4 }, (_, index) => (
                  <span className="online-share-guide-line" key={index} />
                ))}
              </div>
              {Array.from({ length: 10 }, (_, index) =>
                index === 7 ? (
                  <span className="online-share-guide-highlight" key={index}>
                    {label("Properties")}
                  </span>
                ) : (
                  <span className="online-share-guide-line" key={index} />
                ),
              )}
            </div>
          </OnlineShareGuideWindow>
        </div>
      ),
    },
    {
      key: "Enable",
      illustration: (
        <div className="online-share-guide-scene online-share-guide-scene--advanced">
          {properties(true)}
          <OnlineShareGuideWindow
            kind="advanced"
            title={label("AdvancedSharing")}
          >
            <div className="online-share-guide-advanced-body">
              <span className="online-share-guide-highlight online-share-guide-checkbox">
                <span>✓</span>
                {label("ShareThisFolder")}
              </span>
              <div className="online-share-guide-advanced-fields online-share-guide-pane">
                <span>{label("ShareName")}</span>
                <code className="online-share-guide-field">server</code>
                <span className="online-share-guide-placeholder" />
                <span className="online-share-guide-line" />
                <span className="online-share-guide-field online-share-guide-comment" />
                <span className="online-share-guide-placeholder" />
              </div>
              <div className="online-share-guide-footer">
                <span className="online-share-guide-highlight">
                  {label("Confirm")}
                </span>
                <span className="online-share-guide-placeholder" />
                <span className="online-share-guide-placeholder" />
              </div>
            </div>
          </OnlineShareGuideWindow>
        </div>
      ),
    },
    {
      key: "Allow",
      illustration: (
        <div className="online-share-guide-scene online-share-guide-scene--access">
          {properties(false)}
          <OnlineShareGuideWindow kind="access" title={label("NetworkAccess")}>
            <div className="online-share-guide-access-body">
              <div className="online-share-guide-access-intro">
                <span className="online-share-guide-line" />
                <span className="online-share-guide-line" />
              </div>
              <div className="online-share-guide-user-entry">
                <code className="online-share-guide-highlight">
                  {exampleAccount}
                </code>
                <span className="online-share-guide-highlight">
                  {label("Add")}
                </span>
              </div>
              <div className="online-share-guide-permission">
                <div className="online-share-guide-permission-user">
                  <span className="online-share-guide-line" />
                  <code>{exampleAccount}</code>
                </div>
                <div className="online-share-guide-highlight online-share-guide-permission-level">
                  <span>{label("PermissionLevel")}</span>
                  <span>{label("ReadWrite")}</span>
                </div>
              </div>
              <div className="online-share-guide-footer">
                <span className="online-share-guide-highlight">
                  {label("Share")}
                </span>
                <span className="online-share-guide-placeholder" />
              </div>
            </div>
          </OnlineShareGuideWindow>
        </div>
      ),
    },
    {
      key: "Address",
      illustration: (
        <div className="online-share-guide-address-demo">
          <div className="online-share-guide-scene online-share-guide-scene--run">
            <OnlineShareGuideWindow kind="run" title={label("Run")}>
              <div className="online-share-guide-run-help">
                <span className="online-share-guide-line" />
                <div>
                  <span className="online-share-guide-line" />
                  <span className="online-share-guide-line" />
                </div>
              </div>
              <div className="online-share-guide-user-entry">
                <span>{label("RunOpen")}</span>
                <code className="online-share-guide-highlight">cmd</code>
              </div>
              <div className="online-share-guide-footer">
                <span className="online-share-guide-field">
                  {label("Confirm")}
                </span>
                <span className="online-share-guide-placeholder" />
                <span className="online-share-guide-placeholder" />
              </div>
            </OnlineShareGuideWindow>
          </div>
          <div className="online-share-guide-command">
            <div className="online-share-guide-command-line">
              <span>{label("CommandPrompt")}</span>
              <code>&gt; ipconfig</code>
            </div>
            <span className="online-share-guide-highlight">
              {label("IPv4")} <code>10.0.0.20</code>
            </span>
          </div>
        </div>
      ),
    },
  ];

  return (
    <ol className="online-share-guide-steps" tabIndex={0}>
      {steps.map(({ key, illustration }) => (
        <li key={key}>
          <h3>{label(key + "Title")}</h3>
          <p>{label(key + "Help")}</p>
          <div aria-hidden="true">{illustration}</div>
        </li>
      ))}
    </ol>
  );
}

function OnlineServerCard({
  title,
  address,
  directory,
  active,
  revision = 0,
  own = false,
  fallback = "Checking",
  children,
}: {
  title: ReactNode;
  address?: string;
  directory?: FileSystemDirectoryHandle;
  active: boolean;
  revision?: number;
  own?: boolean;
  fallback?: CardStatus;
  children: (status: CardStatus) => ReactNode;
}) {
  const { t } = WorkTimeApp.i18n;
  const [last, setLast] = useState<{
    status: ServerStatus;
    shareName?: string;
  }>();

  useEffect(() => {
    if (!active || !directory) return;
    let current = true;
    let checking = false;
    let readingName = false;
    let timeout: number;
    const folders = WorkTimeApp.services.sharedFolderTransport;
    const applyStatus = (status: ServerStatus) => {
      if (!current) return;
      setLast((previous) =>
        previous?.status === status ? previous : { ...previous, status },
      );
    };
    async function refresh() {
      if (checking || !directory) return;
      checking = true;
      timeout = window.setTimeout(() => applyStatus("Unavailable"), 5000);
      let status: ServerStatus;
      try {
        status = await folders.serverStatus(directory);
        applyStatus(status);
      } finally {
        window.clearTimeout(timeout);
        checking = false;
      }
      if (
        !current ||
        own ||
        readingName ||
        !["Available", "Paused"].includes(status)
      )
        return;
      readingName = true;
      try {
        const shareName = await folders.readServerNickname(directory);
        if (current)
          setLast((previous) =>
            previous && previous.shareName !== shareName
              ? { ...previous, shareName }
              : previous,
          );
      } finally {
        readingName = false;
      }
    }
    void refresh();
    const interval = window.setInterval(refresh, 5000);
    return () => {
      current = false;
      window.clearTimeout(timeout);
      window.clearInterval(interval);
    };
  }, [active, directory, own, revision]);

  const status = last?.status ?? fallback;
  const label = own && status === "Paused" ? "GuestsPaused" : status;
  return (
    <div className="online-server-card">
      <div
        className={`online-server-card-heading${own ? "" : " online-shared-server-heading"}`}
      >
        <div className="online-server-card-title-slot">{title}</div>
        <span
          className="online-server-status"
          data-server-status={status}
          role="status"
        >
          {t("settings.onlineServerStatus" + label)}
        </span>
        {!own && (
          <>
            <div className="online-server-card-details">
              <p className="online-server-share-name">
                {t("settings.onlineServerShareName", {
                  name: last?.shareName || "—",
                })}
              </p>
              {address && (
                <p className="online-server-address">
                  {t("settings.onlineServerTargetAddress", { address })}
                </p>
              )}
            </div>
            <div className="online-server-card-actions">{children(status)}</div>
          </>
        )}
      </div>
      {own && children(status)}
    </div>
  );
}

function SharedOnlineServerCard({
  label,
  address,
  directory,
  active,
  disabled,
  onRename,
  onRemove,
}: {
  label: string;
  address?: string;
  directory: FileSystemDirectoryHandle;
  active: boolean;
  disabled: boolean;
  onRename: (value: string) => Promise<boolean>;
  onRemove: () => void;
}) {
  const { t } = WorkTimeApp.i18n;
  const [draft, setDraft] = useState<string | null>(null);
  const editing = draft !== null;
  const editButton = useRef<HTMLButtonElement>(null);
  const focusNameInput = useCallback((input: HTMLInputElement | null) => {
    input?.focus({ preventScroll: true });
  }, []);
  const editLabel = t("settings.onlineServerEdit");
  const confirmLabel = t("settings.onlineServerConfirm");

  async function confirm() {
    if (disabled || !draft?.trim()) return;
    if (await onRename(draft)) setDraft(null);
  }

  return (
    <OnlineServerCard
      title={
        editing ? (
          <input
            ref={focusNameInput}
            className="online-server-card-title"
            aria-label={t("settings.onlineServerName")}
            value={draft}
            readOnly={disabled}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.nativeEvent.isComposing) return;
              if (event.key === "Enter") {
                event.preventDefault();
                void confirm();
              }
              if (event.key === "Escape" && !disabled) {
                event.stopPropagation();
                setDraft(null);
                editButton.current?.focus({ preventScroll: true });
              }
            }}
          />
        ) : (
          <strong className="online-server-card-title" title={label}>
            {label}
          </strong>
        )
      }
      address={address}
      directory={directory}
      active={active}
    >
      {() => (
        <div className="online-server-card-buttons">
          <Button
            ref={editButton}
            htmlType="button"
            size="small"
            className="online-folder-edit"
            icon={
              <svg className="ui-icon" aria-hidden="true">
                <use href={editing ? "#icon-check" : "#icon-edit"} />
              </svg>
            }
            disabled={disabled || (editing && !draft.trim())}
            onClick={editing ? () => void confirm() : () => setDraft(label)}
          >
            <span
              className="online-folder-edit-label"
              data-alternate-label={editing ? editLabel : confirmLabel}
            >
              <span>{editing ? confirmLabel : editLabel}</span>
            </span>
          </Button>
          <Button
            htmlType="button"
            size="small"
            className="online-folder-remove"
            icon={
              <svg className="ui-icon" aria-hidden="true">
                <use href="#icon-minus" />
              </svg>
            }
            aria-label={t("settings.onlineFolderRemoveLabel", { name: label })}
            disabled={disabled || editing}
            onClick={onRemove}
          >
            {t("settings.onlineFolderRemove")}
          </Button>
        </div>
      )}
    </OnlineServerCard>
  );
}

function OnlineFolderSettings() {
  const { t } = WorkTimeApp.i18n;
  const [lobby, setLobby] = useState<
    Awaited<
      ReturnType<typeof WorkTimeApp.services.sharedFolderTransport.readLobby>
    >
  >({ ownId: null, directories: [] });
  const [ready, setReady] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [removal, setRemoval] = useState<{
    id: string;
    label: string;
    open: boolean;
  }>();
  const [nickname, setNickname] = useState("");
  const [nicknameMessage, setNicknameMessage] = useState("");
  const [shareGuideOpen, setShareGuideOpen] = useState(false);
  const [wizardOpen, setWizardOpen] = useState(false);
  const [step, setStep] = useState(0);
  const [serverName, setServerName] = useState("");
  const [authorized, setAuthorized] =
    useState<
      Awaited<
        ReturnType<
          typeof WorkTimeApp.services.sharedFolderTransport.authorizeServer
        >
      >
    >();
  const [address, setAddress] = useState("");
  const [addressInvalid, setAddressInvalid] = useState(false);
  const [connection, setConnection] = useState<{
    address: string;
    path: string;
  } | null>(null);
  const [dialogMessage, setDialogMessage] = useState("");
  const [copyMessage, setCopyMessage] = useState("");
  const [pickerStart, setPickerStart] =
    useState<FileSystemDirectoryHandle | null>();
  const [hostFailed, setHostFailed] = useState(false);
  const [hostChecking, setHostChecking] = useState(true);
  const [hostRevision, setHostRevision] = useState(0);
  const [visible, setVisible] = useState(false);
  const settingsRef = useRef<HTMLDivElement>(null);
  const pickerRequest = useRef(0);
  const pathInput = useRef<HTMLInputElement>(null);
  const wizardContent = useRef<HTMLOListElement>(null);
  const closeRemoval = useCallback(() => {
    setRemoval((current) =>
      current?.open ? { ...current, open: false } : current,
    );
  }, []);

  useEffect(() => {
    if (!wizardOpen || step === 0) return;
    wizardContent.current
      ?.querySelector(`[data-online-wizard-step="${step}"]`)
      ?.scrollIntoView?.({ block: "nearest" });
  }, [wizardOpen, step]);

  useEffect(() => {
    const settings = settingsRef.current;
    if (!settings) return;
    const updateVisibility = () =>
      setVisible(!document.hidden && !settings.closest("[hidden]"));
    const observer = new window.MutationObserver(updateVisibility);
    for (
      let ancestor = settings.parentElement;
      ancestor;
      ancestor = ancestor.parentElement
    ) {
      observer.observe(ancestor, { attributeFilter: ["hidden"] });
    }
    document.addEventListener("visibilitychange", updateVisibility);
    updateVisibility();
    return () => {
      observer.disconnect();
      document.removeEventListener("visibilitychange", updateVisibility);
    };
  }, []);

  useEffect(() => {
    let mounted = true;
    let firstLoad = true;
    let generation = 0;
    async function load() {
      const id = ++generation;
      const current = () => mounted && id === generation;
      setHostChecking(true);
      try {
        await WorkTimeApp.services.assets.script(
          "assets/js/services/shared-folder-transport.js",
        );
        const folders = WorkTimeApp.services.sharedFolderTransport;

        const saved = await folders.readLobby();
        if (!current()) return;
        setLobby(saved);
        if (firstLoad) setNickname(saved.nickname ?? "");
        firstLoad = false;
        setLoaded(true);
        setReady(folders.supported());
        setMessage(folders.supported() ? "" : "Unsupported");
        try {
          const prepared =
            await WorkTimeApp.services.runtimeFolder?.ensureOnlineServer();
          const updated =
            prepared && !saved.ownId ? await folders.readLobby() : null;
          if (!current()) return;
          if (updated) setLobby(updated);
          setHostFailed(false);
        } catch {
          if (current()) setHostFailed(true);
        }
      } catch {
        if (current()) setMessage("Failed");
      } finally {
        if (current()) setHostChecking(false);
      }
    }
    const pane = document.getElementById("settingsPane");
    const closeDialogs = () => {
      pickerRequest.current++;
      setShareGuideOpen(false);
      setWizardOpen(false);
      closeRemoval();
    };
    pane?.addEventListener("settings-opened", load);
    pane?.addEventListener("settings-tab-leave", closeDialogs);
    const refresh = () => {
      pickerRequest.current++;
      setPickerStart(undefined);
      if (pane && !pane.hidden) void load();
    };
    document.addEventListener("worktime:runtimefolderchange", refresh);
    if (pane && !pane.hidden) void load();
    return () => {
      mounted = false;
      pickerRequest.current++;
      pane?.removeEventListener("settings-opened", load);
      pane?.removeEventListener("settings-tab-leave", closeDialogs);
      document.removeEventListener("worktime:runtimefolderchange", refresh);
    };
  }, [closeRemoval]);

  async function update(
    action: () => ReturnType<
      typeof WorkTimeApp.services.sharedFolderTransport.readLobby
    >,
  ) {
    if (onlineDisabled) return false;
    setBusy(true);
    setMessage("");
    try {
      setLobby(await action());
      return true;
    } catch (failure) {
      if (!(failure instanceof DOMException && failure.name === "AbortError"))
        setMessage("Failed");
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function saveNickname() {
    if (!loaded || busy) return;
    setBusy(true);
    setNicknameMessage("");
    try {
      const saved =
        await WorkTimeApp.services.sharedFolderTransport.saveNickname(nickname);
      setLobby(saved);
      setNickname(saved.nickname ?? "");
      setNicknameMessage(
        saved.nicknamePublishFailed ? "PublishFailed" : "Saved",
      );
    } catch (failure) {
      setNicknameMessage(
        (failure as { code?: string })?.code === "NicknameRequired"
          ? "Invalid"
          : "Failed",
      );
    } finally {
      setBusy(false);
    }
  }

  const own = lobby.directories.find(({ id }) => id === lobby.ownId);
  const others = lobby.directories.filter(({ id }) => id !== lobby.ownId);
  const folders = WorkTimeApp.services.sharedFolderTransport;
  const savedName = loaded ? folders.normalizeNickname(lobby.nickname) : "";
  const nameReady =
    !!savedName && folders.normalizeNickname(nickname) === savedName;
  const onlineDisabled = !ready || !nameReady || busy;
  const dialogContainer = () =>
    settingsRef.current?.closest<HTMLElement>(".editor") ?? document.body;

  async function confirmRemoval() {
    if (!removal?.open || busy) return;
    if (await update(() => folders.removeDirectory(removal.id))) closeRemoval();
  }

  function cancelRemoval() {
    if (busy) return;
    setMessage("");
    closeRemoval();
  }

  function openConnection() {
    if (onlineDisabled) return;
    pickerRequest.current++;
    setAddress("");
    setAddressInvalid(false);
    setConnection(null);
    setAuthorized(undefined);
    setServerName("");
    setPickerStart(undefined);
    setDialogMessage("");
    setCopyMessage("");
    setStep(0);
    setWizardOpen(true);
  }

  function nextStep() {
    if (step === 0) {
      const target = folders.serverAddress(address);
      setAddressInvalid(!target);
      if (!target) return;
      if (target.address !== connection?.address) {
        pickerRequest.current++;
        setAuthorized(undefined);
        setServerName("");
        setPickerStart(undefined);
        setCopyMessage("");
      }
      setConnection(target);
    }
    setDialogMessage("");
    setStep(step + 1);
  }

  function previousStep() {
    setDialogMessage("");
    setStep(step - 1);
  }

  async function copyPath(path: string) {
    const request = pickerRequest.current;
    try {
      await navigator.clipboard.writeText(path);
      if (request !== pickerRequest.current) return;
      setCopyMessage("Copied");
      setStep((current) => (current === 1 ? 2 : current));
    } catch {
      if (request !== pickerRequest.current) return;
      pathInput.current?.focus();
      pathInput.current?.select();
      setCopyMessage("CopyFailed");
    }
  }

  async function authorizeServer(address: string) {
    if (onlineDisabled) return;
    const request = pickerRequest.current;
    setBusy(true);
    setDialogMessage("");
    try {
      let start = pickerStart;
      if (start === undefined) {
        start = await folders
          .prepareServerPicker(address, t("settings.onlineServerGuide"))
          .catch(() => null);
        if (request !== pickerRequest.current) return;
        setPickerStart(start);
        if (!start) {
          setDialogMessage("TempUnavailable");
          return;
        }
        if (navigator.userActivation?.isActive === false) {
          setDialogMessage("PickerReady");
          return;
        }
      }

      const selected = await folders.authorizeServer(
        address,
        start ?? undefined,
      );
      if (request !== pickerRequest.current) return;
      setAuthorized(selected);
      setServerName("");
      setStep(3);
    } catch (failure) {
      if (failure instanceof DOMException && failure.name === "AbortError")
        return;
      setDialogMessage(
        (failure as { code?: string })?.code === "InvalidServer"
          ? "InvalidServer"
          : "AuthorizeFailed",
      );
    } finally {
      setBusy(false);
    }
  }

  async function finishConnection() {
    if (onlineDisabled || !authorized) return;
    setBusy(true);
    setDialogMessage("");
    try {
      setLobby(
        await folders.saveServer(
          authorized,
          serverName.trim() || authorized.label,
        ),
      );
      setWizardOpen(false);
    } catch {
      setDialogMessage("SaveFailed");
    } finally {
      setBusy(false);
    }
  }

  async function updateHost(action: () => Promise<unknown>) {
    if (onlineDisabled) return;
    setBusy(true);
    setHostFailed(false);
    try {
      await action();
      setLobby(await folders.readLobby());
      setHostRevision((value) => value + 1);
    } catch {
      setHostFailed(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      ref={settingsRef}
      className="page-settings-body settings-pane-content"
      role="group"
      aria-label={t("settings.onlineFolder")}
      data-online-name-required={!nameReady || undefined}
    >
      <div className="online-folder-settings" data-sidebar-motion-group="">
        <label htmlFor="onlineNickname">{t("settings.onlineNickname")}</label>
        <div className="online-nickname-row">
          <input
            id="onlineNickname"
            value={nickname}
            required
            autoComplete="off"
            disabled={!loaded || busy}
            aria-invalid={nicknameMessage === "Invalid"}
            aria-describedby="onlineNicknameStatus"
            onChange={(event) => {
              setNickname(event.target.value);
              setNicknameMessage("");
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.nativeEvent.isComposing) {
                event.preventDefault();
                void saveNickname();
              }
            }}
          />
          <Button
            htmlType="button"
            disabled={
              !loaded ||
              busy ||
              (nickname === (lobby.nickname ?? "") &&
                nicknameMessage !== "PublishFailed")
            }
            onClick={() => void saveNickname()}
          >
            {t("settings.onlineNicknameSave")}
          </Button>
        </div>
        <p id="onlineNicknameStatus" className="help" role="status">
          {t(
            nicknameMessage === "PublishFailed"
              ? "settings.onlineServerNicknamePublishFailed"
              : loaded && !nameReady && !nicknameMessage
                ? "settings.onlineServerNameRequired"
                : "settings.onlineNickname" + (nicknameMessage || "Help"),
          )}
        </p>

        <OnlineServerCard
          key={own?.id}
          title={<strong>{t("settings.onlineServerOwn")}</strong>}
          directory={own?.directory}
          active={visible}
          revision={hostRevision}
          own
          fallback={
            hostFailed
              ? "Unavailable"
              : loaded && !own && !hostChecking && !busy
                ? "Setup"
                : "Checking"
          }
        >
          {(status) => (
            <>
              {own ? (
                <div className="online-server-switch">
                  <label
                    id="onlineServerPausedLabel"
                    htmlFor="onlineServerPausedSwitch"
                  >
                    {t("settings.onlineServerPause")}
                  </label>
                  <SwitchField
                    id="onlineServerPaused"
                    labelId="onlineServerPausedLabel"
                    checked={status === "Paused"}
                    disabled={
                      onlineDisabled ||
                      !["Available", "Paused"].includes(status)
                    }
                    onChange={(value) =>
                      void updateHost(() => folders.setOwnPaused(value))
                    }
                  />
                </div>
              ) : (
                status !== "Checking" && (
                  <p className="help" role="status">
                    {t(
                      hostFailed
                        ? "settings.onlineServerHostFailed"
                        : "settings.onlineServerNeedsFolder",
                    )}
                  </p>
                )
              )}
              {hostFailed && (
                <Button
                  htmlType="button"
                  disabled={onlineDisabled}
                  onClick={() =>
                    void updateHost(async () => {
                      await WorkTimeApp.services.runtimeFolder?.ensureOnlineServer(
                        true,
                      );
                    })
                  }
                >
                  {t("settings.onlineServerRetry")}
                </Button>
              )}
            </>
          )}
        </OnlineServerCard>
      </div>

      <div className="online-folder-settings" data-sidebar-motion-group="">
        <hr className="settings-content-divider" />
        <div className="online-folder-actions">
          <Button
            htmlType="button"
            aria-haspopup="dialog"
            onClick={() => setShareGuideOpen(true)}
          >
            {t("settings.onlineShareGuideButton")}
          </Button>
          <Button
            htmlType="button"
            className="online-folder-add"
            icon={
              <svg className="ui-icon" aria-hidden="true">
                <use href="#icon-folder-plus" />
              </svg>
            }
            disabled={onlineDisabled}
            onClick={openConnection}
          >
            {t("settings.onlineServerAddLocation")}
          </Button>
        </div>
        {others.length > 0 && (
          <ul className="online-folder-list">
            {others.map(({ id, label, address, directory }) => (
              <li key={id}>
                <SharedOnlineServerCard
                  label={label}
                  address={address}
                  directory={directory}
                  active={visible}
                  disabled={onlineDisabled}
                  onRename={(name) =>
                    update(() => folders.renameDirectory(id, name))
                  }
                  onRemove={() => {
                    setMessage("");
                    setRemoval({ id, label, open: true });
                  }}
                />
              </li>
            ))}
          </ul>
        )}
        <p id="onlineSharedFolderStatus" className="help" role="status">
          {!removal?.open && message && t("settings.onlineFolder" + message)}
        </p>
      </div>

      <Modal
        open={shareGuideOpen}
        onCancel={() => setShareGuideOpen(false)}
        title={t("settings.onlineShareGuideOpen")}
        getContainer={dialogContainer}
        scrollLock={false}
        rootClassName="sidebar-modal-root"
        className="sidebar-modal online-server-modal online-share-guide-modal"
        width={1060}
        {...sidebarModalMotion}
        mousePosition={resolveSidebarModalOrigin()}
        destroyOnHidden
        footer={
          <div className="sidebar-modal-actions">
            <Button htmlType="button" onClick={() => setShareGuideOpen(false)}>
              {t("copy.6c14bd7f6f")}
            </Button>
          </div>
        }
      >
        <OnlineShareGuide />
      </Modal>

      <Modal
        open={removal?.open ?? false}
        onCancel={cancelRemoval}
        title={
          removal &&
          t("settings.onlineServerRemovePrompt", { name: removal.label })
        }
        getContainer={() =>
          settingsRef.current!.closest<HTMLElement>("#sidebarContent")!
        }
        scrollLock={false}
        rootClassName="sidebar-modal-root"
        className="sidebar-modal"
        width="100%"
        {...sidebarModalMotion}
        mousePosition={resolveSidebarModalOrigin()}
        destroyOnHidden
        closable={false}
        keyboard={!busy}
        mask={{ closable: !busy }}
        footer={
          <div className="sidebar-modal-actions">
            <Button autoFocus disabled={busy} onClick={cancelRemoval}>
              {t("copy.4d0b4688c7")}
            </Button>
            <Button
              type="primary"
              danger
              loading={busy}
              onClick={() => void confirmRemoval()}
            >
              {t("settings.onlineFolderRemove")}
            </Button>
          </div>
        }
      >
        {message && <p role="alert">{t("settings.onlineFolder" + message)}</p>}
      </Modal>

      <Modal
        open={wizardOpen}
        onCancel={() => {
          if (!busy) setWizardOpen(false);
        }}
        title={t("settings.onlineServerAddShared")}
        getContainer={dialogContainer}
        scrollLock={false}
        rootClassName="sidebar-modal-root"
        className="sidebar-modal online-server-modal"
        width={610}
        {...sidebarModalMotion}
        mousePosition={resolveSidebarModalOrigin()}
        destroyOnHidden

        footer={
          <div className="sidebar-modal-actions">
            {step > 0 && (
              <Button disabled={busy} onClick={previousStep}>
                {t("settings.onlineServerBack")}
              </Button>
            )}
            {step < 2 && (
              <Button type="primary" onClick={nextStep}>
                {t("settings.onlineServerNext")}
              </Button>
            )}
            {step === 2 && connection && (
              <Button
                type="primary"
                loading={busy}
                onClick={() => void authorizeServer(connection.address)}
              >
                {t("settings.onlineServerAuthorizeShared")}
              </Button>
            )}
            {step === 3 && (
              <Button
                type="primary"
                loading={busy}
                disabled={!authorized}
                onClick={() => void finishConnection()}
              >
                {t("settings.onlineServerFinish")}
              </Button>
            )}
          </div>
        }
      >
        <ol className="online-server-wizard" ref={wizardContent}>
          <OnlineWizardStep
            index={0}
            current={step}
            title={t("settings.onlineServerAddressStep")}
          >
            <label className="online-server-wizard-field">
              <span>{t("settings.onlineServerAddress")}</span>
              <input
                id="onlineServerAddress"
                value={address}
                placeholder="192.168.1.20"
                autoComplete="off"
                spellCheck={false}
                maxLength={15}
                readOnly={step > 0}
                aria-invalid={addressInvalid}
                aria-describedby={
                  addressInvalid ? "onlineServerAddressError" : undefined
                }
                onChange={(event) => {
                  setAddress(event.target.value);
                  setAddressInvalid(false);
                }}
                onKeyDown={(event) => {
                  if (
                    step === 0 &&
                    event.key === "Enter" &&
                    !event.nativeEvent.isComposing
                  ) {
                    event.preventDefault();
                    nextStep();
                  }
                }}
              />
              {addressInvalid && (
                <span
                  id="onlineServerAddressError"
                  className="online-server-feedback"
                  role="alert"
                >
                  {t("settings.onlineServerInvalidAddress")}
                </span>
              )}
            </label>
          </OnlineWizardStep>
          <OnlineWizardStep
            index={1}
            current={step}
            title={t("settings.onlineServerCopy")}
          >
            <div className="online-server-wizard-field">
              <label htmlFor="onlineServerPath">
                {t("settings.onlineServerPath")}
              </label>
              <div className="online-server-copy-row">
                <input
                  id="onlineServerPath"
                  ref={pathInput}
                  readOnly
                  value={connection?.path ?? ""}
                  spellCheck={false}
                />
                <Button
                  htmlType="button"
                  type="primary"
                  onClick={() => connection && void copyPath(connection.path)}
                >
                  {t("settings.onlineServerCopy")}
                </Button>
              </div>
              <p role="status" className="online-server-feedback">
                {copyMessage && t("settings.onlineServer" + copyMessage)}
              </p>
            </div>
          </OnlineWizardStep>
          <OnlineWizardStep
            index={2}
            current={step}
            title={t("settings.onlineServerAuthorizeStep")}
          >
            <figure className="online-server-illustration">
              <figcaption className="online-server-illustration-titlebar">
                <span
                  className="online-server-illustration-icon"
                  aria-hidden="true"
                />
                {t("settings.onlineServerPickerTitle")}
                <span
                  className="online-server-illustration-window-controls"
                  aria-hidden="true"
                >
                  − ×
                </span>
              </figcaption>
              <div className="online-server-illustration-toolbar">
                <div
                  className="online-server-illustration-navigation"
                  aria-hidden="true"
                >
                  <span />
                  <span />
                  <span />
                </div>
                <code className="online-server-illustration-address">
                  <span
                    className="online-server-illustration-icon"
                    aria-hidden="true"
                  />
                  <span className="online-server-illustration-path">
                    {connection?.path}
                  </span>
                </code>
                <span className="online-server-illustration-note">
                  <b>1</b>
                  {t("settings.onlineServerPickerPaste")}
                </span>
              </div>
              <div
                className="online-server-illustration-body"
                aria-hidden="true"
              >
                <div className="online-server-illustration-tree">
                  <span />
                  <span />
                  <span />
                  <span />
                </div>
                <div className="online-server-illustration-files">
                  <div className="online-server-illustration-columns">
                    <span />
                    <span />
                    <span />
                  </div>
                  {[0, 1, 2].map((row) => (
                    <div className="online-server-illustration-file" key={row}>
                      <span className="online-server-illustration-icon" />
                      <span className="online-server-illustration-filename" />
                      <span />
                    </div>
                  ))}
                </div>
              </div>
              <div className="online-server-illustration-footer">
                <span
                  className="online-server-illustration-folder"
                  aria-hidden="true"
                />
                <div className="online-server-illustration-actions">
                  <span className="online-server-illustration-note">
                    <b>2</b>
                    {t("settings.onlineServerPickerApprove")}
                  </span>
                  <span className="online-server-illustration-confirm">
                    {t("settings.onlineServerPickerConfirm")}
                  </span>
                  <span
                    className="online-server-illustration-cancel"
                    aria-hidden="true"
                  />
                </div>
              </div>
            </figure>
            <p
              role="status"
              className="online-server-feedback online-server-authorized"
            >
              {step === 3 &&
                authorized &&
                (authorized.nickname
                  ? t("settings.onlineServerAuthorizeGrantedNamed", {
                      name: authorized.nickname,
                    })
                  : t("settings.onlineServerAuthorizeGranted"))}
            </p>
          </OnlineWizardStep>
          <OnlineWizardStep
            index={3}
            current={step}
            title={t("settings.onlineServerNoteStep")}
          >
            <label className="online-server-wizard-field">
              <span>{t("settings.onlineServerNote")}</span>
              <input
                id="onlineSharedServerName"
                value={serverName}
                placeholder={authorized?.label}
                disabled={busy}
                onChange={(event) => setServerName(event.target.value)}
              />
            </label>
          </OnlineWizardStep>
        </ol>
        <p
          role="status"
          className="online-server-feedback online-server-wizard-status"
        >
          {dialogMessage && t("settings.onlineServer" + dialogMessage)}
        </p>
      </Modal>
    </div>
  );
}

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
  const { enabled, species, coat, dog } = useSummaryPet();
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
        <Select<PetSpecies | "off">
          id="summaryPetSpecies"
          aria-label={t("pixelpets.species")}
          value={enabled ? species : "off"}
          options={[
            { value: "off", label: t("pixelpets.off") },
            { value: "cat", label: t("pixelpets.cat") },
            { value: "dog", label: t("pixelpets.dog") },
          ]}
          onChange={(value) => {
            if (value === undefined) return;
            updateSummaryPet((pet) =>
              value === "off"
                ? { ...pet, enabled: false }
                : { ...pet, enabled: true, species: value },
            );
          }}
        />
        <Select<string>
          key={appearanceId}
          id={appearanceId}
          aria-label={t(appearanceKey)}
          value={isDog ? dog.breed : coat}
          disabled={!enabled}
          options={(isDog ? breeds : coats).map((name, index) => ({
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
  {
    key: "online",
    panel: "moreOnlineSettings",
    tab: "moreOnlineSettingsTab",
    label: "settings.moreOnline",
    icon: "link",
  },
] as const;

type MoreSettingsTab = (typeof moreTabs)[number]["key"];
const defaultMoreTab: MoreSettingsTab = "general";

function getSelectedMoreTab(): MoreSettingsTab {
  const active = document
    .getElementById("pageDisplaySettingsPane")
    ?.getAttribute("data-active-more-settings-page");
  return moreTabs.find(({ key }) => key === active)?.key ?? defaultMoreTab;
}

export default function PageDisplaySettings() {
  useLanguage();
  const { t } = WorkTimeApp.i18n;
  const [active, setActive] = useState<MoreSettingsTab>(defaultMoreTab);
  useLayoutEffect(() => {
    const pane = document.getElementById("pageDisplaySettingsPane");
    if (!pane) return;
    const sync = () => setActive(getSelectedMoreTab());
    const observer = new window.MutationObserver(sync);
    observer.observe(pane, {
      attributeFilter: ["data-active-more-settings-page"],
    });
    sync();
    return () => observer.disconnect();
  }, []);
  const panels = {
    online: <OnlineFolderSettings />,
    general: <GeneralSettings />,
    pets: (
      <div className="page-settings-body settings-pane-content">
        <SummaryPetSettings title={t("settings.summaryPet")} />
      </div>
    ),
  };
  return (
    <>
      <div className="more-settings-bar" data-sidebar-page-chrome="">
        <ToolbarSegmented<MoreSettingsTab>
          className="more-settings-switcher"
          size="small"
          selectBoundaryOnHomeEnd
          aria-labelledby="settingsPageTabLabel"
          aria-controls={moreTabs.map(({ panel }) => panel).join(" ")}
          value={active}
          getValue={getSelectedMoreTab}
          onChange={(key) => WorkTimeApp.ui.selectPageSettingsTab?.(key)}
          options={moreTabs.map(({ key, tab, label, icon }) => ({
            value: key,
            icon: (
              <svg className="ui-icon" aria-hidden="true">
                <use href={`#icon-${icon}`} />
              </svg>
            ),
            label: <span id={tab}>{t(label)}</span>,
          }))}
        />
      </div>
      {moreTabs.map(({ key, panel, tab }, index) => (
        <section
          key={key}
          id={panel}
          aria-labelledby={tab}
          tabIndex={0}
          className="settings-tab-panel"
          data-more-settings-page={key}
          data-sidebar-page=""
          data-sidebar-order={40 + index}
          hidden={key !== defaultMoreTab}
        >
          {panels[key]}
        </section>
      ))}
    </>
  );
}
