"use strict";
/** First-run setup for a new browser profile. */
WorkTimeApp.ui.onboarding = (() => {
  const KEY = "worktime.onboarding.v1";
  const INSTALL_REMINDER_KEY = "worktime.installReminder.dismissed.v1";
  let installReminderDismissed = false;
  let closed = false;
  window.addEventListener(
    "pagehide",
    () => {
      closed = true;
    },
    { once: true },
  );
  const skipInstallReminder = () => {
    try {
      return localStorage.getItem(INSTALL_REMINDER_KEY) === "true";
    } catch {
      return installReminderDismissed;
    }
  };
  const setSkipInstallReminder = (value) => {
    installReminderDismissed = value;
    try {
      if (value) localStorage.setItem(INSTALL_REMINDER_KEY, "true");
      else localStorage.removeItem(INSTALL_REMINDER_KEY);
    } catch {}
  };
  const copy = {
    title: [
      "欢迎使用 HWorkTime",
      "Welcome to HWorkTime",
      "歡迎使用 HWorkTime",
      "HWorkTime へようこそ",
      "HWorkTime에 오신 것을 환영합니다",
    ],
    folderText: [
      "在本机保存备份、导入文件和离线资源。",
      "Store backups, imports, and offline resources on this device.",
      "在本機儲存備份、匯入檔案和離線資源。",
      "バックアップ、取り込んだファイル、オフライン用データを端末に保存します。",
      "백업, 가져온 파일, 오프라인 리소스를 기기에 저장합니다.",
    ],
    folderSelected: [
      "已选择：",
      "Selected: ",
      "已選擇：",
      "選択済み：",
      "선택됨: ",
    ],
    folderRequired: [
      "请选择运行文件夹",
      "Choose a workspace folder to continue",
      "請選擇執行資料夾",
      "作業フォルダーを選択してください",
      "작업 폴더를 선택하세요",
    ],
    choose: [
      "选择文件夹",
      "Choose folder",
      "選擇資料夾",
      "フォルダーを選択",
      "폴더 선택",
    ],
    launch: [
      "快捷启动",
      "Quick launch",
      "快速啟動",
      "クイック起動",
      "빠른 실행",
    ],
    install: [
      "安装应用",
      "Install app",
      "安裝應用程式",
      "アプリをインストール",
      "앱 설치",
    ],
    installText: [
      "从桌面或应用列表快速打开。",
      "Open HWorkTime from your desktop or app list.",
      "從桌面或應用程式清單快速開啟。",
      "デスクトップやアプリ一覧から開けます。",
      "바탕 화면이나 앱 목록에서 빠르게 엽니다.",
    ],
    dontRemindInstall: [
      "不再提示安装",
      "Don’t remind me to install",
      "不再提示安裝",
      "インストールを再案内しない",
      "설치 안내 다시 보지 않기",
    ],
    manual: [
      "在浏览器菜单中安装，或添加到主屏幕。",
      "Use your browser menu to install or add to Home Screen.",
      "在瀏覽器選單中安裝，或加入主畫面。",
      "ブラウザーのメニューからインストールするか、ホーム画面に追加できます。",
      "브라우저 메뉴에서 설치하거나 홈 화면에 추가하세요.",
    ],
    installOnline: [
      "请打开网站的在线地址后安装。",
      "Open the website online to install it.",
      "請從網站網址開啟後安裝。",
      "公開サイトを開いてインストールしてください。",
      "웹사이트를 온라인으로 열어 설치하세요.",
    ],
    clipboard: [
      "剪贴板授权",
      "Clipboard access",
      "剪貼簿授權",
      "クリップボードの許可",
      "클립보드 권한",
    ],
    clipboardText: [
      "从 OA 返回时，自动预览复制的考勤。",
      "Preview copied attendance when you return from OA.",
      "從 OA 返回時，自動預覽複製的出勤紀錄。",
      "OA から戻ると、コピーした勤怠データを自動でプレビューします。",
      "OA에서 돌아오면 복사한 근태 기록을 자동으로 미리 봅니다.",
    ],
    clipboardDenied: [
      "可在网站权限中开启，或手动粘贴。",
      "Enable access in site settings, or paste manually.",
      "可在網站權限中開啟，或手動貼上。",
      "サイトの設定で許可するか、手動で貼り付けてください。",
      "사이트 설정에서 허용하거나 직접 붙여넣으세요.",
    ],
    clipboardRetry: [
      "未能读取，可重试或手动粘贴。",
      "Couldn’t read the clipboard. Try again or paste manually.",
      "未能讀取，可重試或手動貼上。",
      "読み取れませんでした。再試行するか、手動で貼り付けてください。",
      "읽지 못했습니다. 다시 시도하거나 직접 붙여넣으세요.",
    ],
    clipboardUnavailable: [
      "当前页面无法读取，请手动粘贴。",
      "Clipboard access is unavailable here. You can paste manually.",
      "目前頁面無法讀取，請手動貼上。",
      "このページでは読み取れません。手動で貼り付けてください。",
      "이 페이지에서는 읽을 수 없습니다. 직접 붙여넣으세요.",
    ],
    optional: ["可选", "Optional", "可選", "任意", "선택 사항"],
    required: ["必需", "Required", "必須", "必須", "필수"],
    completed: ["已完成", "Complete", "已完成", "完了", "완료"],
    finish: ["开始使用", "Get started", "開始使用", "使い始める", "시작하기"],
  };
  const languages = ["zh-CN", "en", "zh-TW", "ja", "ko"];
  const t = (key) => {
    const language = WorkTimeApp.i18n.language;
    return copy[key][
      Math.max(0, languages.indexOf(language === "zh-HK" ? "zh-TW" : language))
    ];
  };
  const read = () => {
    try {
      return localStorage.getItem(KEY);
    } catch {
      return null;
    }
  };
  const complete = () => {
    try {
      localStorage.setItem(KEY, "done");
    } catch {}
  };
  let permissionsDialog = null;
  let renderOnboarding = null;
  let setupReady = false;
  let clipboardPermission =
    location.protocol !== "file:" &&
    typeof navigator.clipboard?.readText === "function"
      ? "checking"
      : "unavailable";
  let clipboardChecking = false;
  let clipboardOffered = false;
  let clipboardDeferred = false;
  let clipboardPending = false;
  let folderOffered = false;
  let recoveryPending = false;
  let recoveryError = "";
  let watchingRecovery = false;

  const notifyClipboardDenied = () =>
    document.dispatchEvent(new Event("worktime:clipboarddenied"));
  async function checkClipboard() {
    if (
      clipboardPermission !== "checking" ||
      closed ||
      clipboardChecking ||
      document.documentElement.dataset.appState !== "ready" ||
      document.hidden ||
      !document.hasFocus()
    )
      return;
    clipboardChecking = true;
    const state =
      await WorkTimeApp.services.clipboard.readPermission(navigator);
    clipboardChecking = false;
    if (closed) return;
    // A browser can support reading without exposing a permission query.
    clipboardPermission = state || "prompt";
    clipboardOffered = state === "prompt" && !clipboardDeferred;
    if (state === "denied" && !renderOnboarding && !clipboardDeferred)
      notifyClipboardDenied();
    renderOnboarding?.();
    renderPermissions();
  }
  async function authorizeClipboard() {
    if (closed || clipboardPending || recoveryPending) return;
    clipboardPending = true;
    try {
      // Start the browser request in the click gesture and discard its contents.
      const read = navigator.clipboard.readText();
      renderOnboarding?.();
      renderPermissions();
      await read;
      clipboardPermission = "granted";
    } catch {
      clipboardPermission = "retry";
      if (!closed && !renderOnboarding) notifyClipboardDenied();
    } finally {
      clipboardPending = false;
      clipboardOffered = false;
      if (!closed) renderOnboarding?.();
      renderPermissions();
    }
  }
  async function authorizeFolder() {
    const service = WorkTimeApp.services.autoBackupFolder;
    if (recoveryPending || clipboardPending || service.state.busy) return;
    recoveryPending = true;
    recoveryError = "";
    try {
      const result = service.authorize();
      renderPermissions();
      if (await result)
        document.dispatchEvent(new Event("worktime:autobackupretry"));
    } catch (error) {
      recoveryError = error.folderCode || "failed";
    } finally {
      recoveryPending = false;
      renderPermissions();
    }
  }
  function renderPermissions() {
    if (closed || !setupReady || clipboardChecking || renderOnboarding) return;
    const state = WorkTimeApp.services.autoBackupFolder.state;
    folderOffered = Boolean(
      state.name &&
      state.status !== "available" &&
      (state.status === "permission" || folderOffered),
    );
    if (!folderOffered) recoveryError = "";
    if (!folderOffered && !clipboardOffered) {
      permissionsDialog?.close();
      if (permissionsDialog) {
        WorkTimeApp.ui.workspaceViews.dispose(permissionsDialog);
        permissionsDialog.remove();
      }
      permissionsDialog = null;
      return;
    }
    const activeModal = document.querySelector("dialog:modal");
    if (activeModal && activeModal !== permissionsDialog) return;
    if (!permissionsDialog) {
      const dialog = WorkTimeApp.ui.native.createElement("dialog");
      dialog.id = "startupPermissionsDialog";
      dialog.setAttribute("aria-labelledby", "startupPermissionsTitle");
      WorkTimeApp.ui.workspaceViews.StartupPermissions(dialog);
      dialog.querySelector("#startupFolderAuthorize").onclick = authorizeFolder;
      dialog.querySelector("#clipboardPermissionAllow").onclick =
        authorizeClipboard;
      dialog.querySelector("#clipboardPermissionSkip").onclick = () => {
        clipboardOffered = false;
        renderPermissions();
        if (folderOffered)
          dialog.querySelector("#startupFolderAuthorize").focus();
      };
      dialog.addEventListener("cancel", (event) => {
        if (folderOffered || clipboardPending) event.preventDefault();
        else clipboardOffered = false;
      });
      dialog.addEventListener("close", () => {
        if (permissionsDialog !== dialog) return;
        WorkTimeApp.ui.workspaceViews.dispose(dialog);
        dialog.remove();
        permissionsDialog = null;
        clipboardOffered = false;
      });
      permissionsDialog = dialog;
      document.body.append(dialog);
    }
    const $ = (selector) => permissionsDialog.querySelector(selector);
    const t = WorkTimeApp.i18n.t;
    const folderText = WorkTimeApp.ui.runtimeFolderText;
    const folderButton = $("#startupFolderAuthorize");
    const clipboardButton = $("#clipboardPermissionAllow");
    const busy =
      recoveryPending || clipboardPending || (folderOffered && state.busy);
    $("#startupPermissionsTitle").textContent = t("permissions.title");
    $("#startupFolderPermission").hidden = !folderOffered;
    $("#startupClipboardPermission").hidden = !clipboardOffered;
    permissionsDialog.classList.toggle(
      "has-both-permissions",
      folderOffered && clipboardOffered,
    );
    permissionsDialog.setAttribute(
      "closedby",
      folderOffered || busy ? "none" : "closerequest",
    );
    permissionsDialog.setAttribute("aria-busy", String(busy));
    $("#runtimeFolderRecoveryTitle").textContent =
      folderText("restorePermission");
    $("#runtimeFolderRecoveryHelp").textContent =
      folderText("permissionRequired");
    $("[data-recovery-status]").textContent =
      state.name +
      " · " +
      folderText(recoveryError || state.status, { name: state.detail });
    folderButton.textContent = folderText("restorePermission");
    folderButton.disabled = busy || !state.supported;
    $("#clipboardPermissionTitle").textContent = t("clipboard.permissionTitle");
    $("#clipboardPermissionHelp").textContent = t("clipboard.permissionHelp");
    $("#clipboardPermissionSkip").textContent = t("clipboard.permissionSkip");
    $("#clipboardPermissionSkip").disabled = busy;
    clipboardButton.textContent = t("clipboard.permissionAllow");
    clipboardButton.disabled = busy;
    if (!permissionsDialog.open) permissionsDialog.showModal();
    else if (!permissionsDialog.contains(document.activeElement) && !busy)
      (folderOffered ? folderButton : clipboardButton).focus({
        preventScroll: true,
      });
  }
  async function mount() {
    if (closed) return;
    await WorkTimeApp.services.autoBackupFolder.initialize();
    const folderState = WorkTimeApp.services.autoBackupFolder.state;
    if (!watchingRecovery && !closed) {
      watchingRecovery = true;
      const unsubscribe =
        WorkTimeApp.services.autoBackupFolder.subscribe(renderPermissions);
      document.addEventListener("worktime:languagechange", renderPermissions);
      window.addEventListener(
        "pagehide",
        () => {
          unsubscribe();
          document.removeEventListener(
            "worktime:languagechange",
            renderPermissions,
          );
        },
        { once: true },
      );
    }
    // Folder recovery takes priority over first-run setup and install reminders.
    if (
      folderState.name &&
      (folderState.status === "permission" || folderOffered)
    ) {
      setupReady = true;
      renderPermissions();
      return;
    }
    if (closed || document.getElementById("onboardingDialog")) return;
    // Folder setup is mandatory. Installation reminders recur on each visit
    // until the user opts out or the browser reports an installed app.
    if (
      folderState.status === "available" &&
      (skipInstallReminder() || WorkTimeApp.services.pwaInstall.state.installed)
    ) {
      complete();
      setupReady = true;
      renderPermissions();
      return;
    }
    // Established profiles never need these styles. Base dialog styles remain
    // usable if an optional stylesheet fails, so folder setup stays available.
    await WorkTimeApp.services.assets
      .style("assets/css/onboarding.css", { deferDuringCalendar: true })
      .catch(() => {});
    const currentFolder = WorkTimeApp.services.autoBackupFolder.state;
    if (currentFolder.name && currentFolder.status === "permission") {
      setupReady = true;
      renderPermissions();
      return;
    }
    if (
      closed ||
      document.getElementById("onboardingDialog") ||
      ["failed", "initializing"].includes(
        document.documentElement.dataset.appState,
      )
    )
      return;
    if (
      WorkTimeApp.services.autoBackupFolder.state.status === "available" &&
      (skipInstallReminder() || WorkTimeApp.services.pwaInstall.state.installed)
    ) {
      complete();
      setupReady = true;
      renderPermissions();
      return;
    }
    try {
      localStorage.setItem(KEY, "pending");
    } catch {}
    const dialog = WorkTimeApp.ui.native.createElement("dialog");
    dialog.id = "onboardingDialog";
    dialog.className = "onboarding-dialog";
    dialog.setAttribute("aria-labelledby", "onboardingTitle");
    dialog.setAttribute("closedby", "none");
    WorkTimeApp.ui.workspaceViews.OnboardingSteps(dialog);
    document.body.append(dialog);
    const service = WorkTimeApp.services.autoBackupFolder;
    const pwa = WorkTimeApp.services.pwaInstall;
    const folder = dialog.querySelector('[data-onboarding-step="folder"]');
    const install = dialog.querySelector('[data-onboarding-step="install"]');
    const clipboard = dialog.querySelector(
      '[data-onboarding-step="clipboard"]',
    );
    const choose = folder.querySelector(".onboarding-folder-button");
    const error = folder.querySelector("[data-onboarding-error]");
    const next = dialog.querySelector("[data-onboarding-next]");
    const installButton = dialog.querySelector("[data-onboarding-install]");
    const allowClipboard = clipboard.querySelector(
      "[data-onboarding-clipboard]",
    );
    const dismissInstall = dialog.querySelector(
      "[data-onboarding-dismiss-install]",
    );
    dismissInstall.addEventListener("change", () => {
      setSkipInstallReminder(dismissInstall.checked);
    });
    let pending = null;
    let showManualInstall = false;
    const busy = () => Boolean(pending || clipboardPending);
    const folderReady = () => service.state.status === "available";
    const canAuthorizeClipboard = () =>
      clipboardPermission === "prompt" || clipboardPermission === "retry";
    function renderStage(item, title, done, required = false) {
      const current = required && !done;
      item.dataset.state = done ? "complete" : current ? "current" : "optional";
      if (current) item.setAttribute("aria-current", "step");
      else item.removeAttribute("aria-current");
      item.querySelector("[data-stage-title]").textContent = title;
      item.querySelector(".onboarding-stage-status").textContent = t(
        done ? "completed" : current ? "required" : "optional",
      );
    }
    function render() {
      const state = service.state;
      const installState = pwa.state;
      dialog.querySelector("#onboardingTitle").textContent = t("title");
      dialog.setAttribute("aria-busy", String(busy()));
      renderStage(
        folder,
        WorkTimeApp.ui.runtimeFolderText("folderLabel"),
        folderReady(),
        true,
      );
      renderStage(install, t("launch"), installState.installed);
      renderStage(clipboard, t("clipboard"), clipboardPermission === "granted");
      folder.querySelector("[data-onboarding-text]").textContent =
        t("folderText");
      folder.querySelector("[data-onboarding-support]").textContent =
        state.supported ? "" : WorkTimeApp.ui.runtimeFolderText("unsupported");
      choose.textContent =
        pending === "folder"
          ? WorkTimeApp.ui.runtimeFolderText("initializing", {
              name: state.progress || state.name,
            })
          : state.name
            ? t("folderSelected") + state.name
            : t("choose");
      choose.classList.toggle("is-selected", !!state.name);
      choose.disabled = busy() || !state.supported;
      choose.hidden = !state.supported;
      install.querySelector("[data-onboarding-text]").textContent =
        t("installText");
      install.querySelector("[data-onboarding-manual]").textContent =
        showManualInstall &&
        !installState.installable &&
        !installState.installed
          ? t(location.protocol === "file:" ? "installOnline" : "manual")
          : "";
      installButton.textContent = t("install");
      installButton.disabled = busy() || installState.installed;
      installButton.hidden = installState.installed;
      dismissInstall.checked = skipInstallReminder();
      dismissInstall.disabled = busy();
      dismissInstall.closest("label").hidden = installState.installed;
      dialog.querySelector(".onboarding-install-dismiss span").textContent =
        t("dontRemindInstall");
      clipboard.querySelector("[data-onboarding-text]").textContent =
        t("clipboardText");
      allowClipboard.textContent = WorkTimeApp.i18n.t(
        "clipboard.permissionAllow",
      );
      allowClipboard.hidden =
        !canAuthorizeClipboard() && clipboardPermission !== "checking";
      allowClipboard.disabled = busy() || !canAuthorizeClipboard();
      const clipboardStatus = clipboard.querySelector(
        "[data-onboarding-clipboard-status]",
      );
      clipboardStatus.textContent =
        clipboardPermission === "denied"
          ? t("clipboardDenied")
          : clipboardPermission === "unavailable"
            ? t("clipboardUnavailable")
            : clipboardPermission === "retry"
              ? t("clipboardRetry")
              : "";
      next.textContent = t("finish");
      next.disabled = busy() || !folderReady();
      const required = dialog.querySelector("#onboardingFolderRequired");
      required.textContent = t("folderRequired");
      required.hidden = folderReady();
      if (folderReady()) next.removeAttribute("aria-describedby");
      else next.setAttribute("aria-describedby", required.id);
    }
    function finish() {
      if (busy() || !folderReady()) return;
      clipboardDeferred = true;
      clipboardOffered = false;
      complete();
      dialog.close();
    }
    choose.addEventListener("click", async () => {
      if (busy() || choose.disabled) return;
      pending = "folder";
      error.textContent = "";
      render();
      try {
        if (await service.choose()) {
          if (service.state.status !== "available") throw Error("permission");
          document.dispatchEvent(new Event("worktime:autobackupretry"));
        }
      } catch (problem) {
        error.textContent = WorkTimeApp.ui.runtimeFolderText(
          problem.folderCode || "failed",
          { name: service.state.detail || problem.message },
        );
      } finally {
        pending = null;
        render();
        choose.focus({ preventScroll: true });
      }
    });
    installButton.addEventListener("click", async () => {
      if (busy() || pwa.state.installed) return;
      if (!pwa.state.installable) {
        showManualInstall = true;
        render();
        return;
      }
      showManualInstall = false;
      pending = "install";
      try {
        const result = pwa.prompt();
        render();
        await result;
      } finally {
        pending = null;
        render();
        if (!installButton.disabled)
          installButton.focus({ preventScroll: true });
      }
    });
    allowClipboard.addEventListener("click", async () => {
      if (busy() || !canAuthorizeClipboard()) return;
      await authorizeClipboard();
      if (closed) return;
      const focus = allowClipboard.hidden
        ? folderReady()
          ? next
          : choose
        : allowClipboard;
      focus.focus({ preventScroll: true });
    });
    next.addEventListener("click", () => {
      finish();
    });
    const unsubscribeFolder = service.subscribe(render);
    const unsubscribePwa = pwa.subscribe(render);
    document.addEventListener("worktime:languagechange", render);
    // Only the explicit Start button completes setup, including after selection.
    // Keep cancel protection for browsers without closedby support.
    dialog.addEventListener("cancel", (event) => {
      event.preventDefault();
    });
    dialog.addEventListener(
      "close",
      () => {
        renderOnboarding = null;
        unsubscribeFolder();
        unsubscribePwa();
        document.removeEventListener("worktime:languagechange", render);
        WorkTimeApp.ui.workspaceViews.dispose(dialog);
        dialog.remove();
        renderPermissions();
      },
      { once: true },
    );
    renderOnboarding = render;
    render();
    dialog.showModal();
    setupReady = true;
    renderPermissions();
    dialog.querySelector("#onboardingTitle").focus({ preventScroll: true });
  }
  document.addEventListener(
    "worktime:ready",
    () => {
      void checkClipboard();
      void mount();
    },
    { once: true },
  );
  window.addEventListener("focus", checkClipboard);
  document.addEventListener("visibilitychange", checkClipboard);
  document.addEventListener(
    "close",
    (event) => {
      if (event.target !== permissionsDialog) renderPermissions();
    },
    true,
  );
  document.addEventListener("worktime:folderreset", () => {
    try {
      localStorage.setItem(KEY, "pending");
    } catch {}
    void mount();
  });
  document.addEventListener("worktime:installavailable", () => {
    if (skipInstallReminder() || read() !== "done") return;
    try {
      localStorage.setItem(KEY, "pending-install");
    } catch {}
    if (document.documentElement.dataset.appState === "ready") void mount();
  });
  return { mount };
})();
