"use strict";
/** A proposed directory is kept separate until the explicit commit succeeds. */
WorkTimeApp.ui.showRuntimeFolderChange = (() => {
  let dialog;
  return async () => {
    if (dialog?.open) return;
    await WorkTimeApp.services.assets.style("assets/css/runtime-folder.css");
    if (dialog?.open) return;
    if (dialog) {
      WorkTimeApp.ui.workspaceViews.dispose(dialog);
      dialog.remove();
    }
    const runtime = WorkTimeApp.services.runtimeFolder;
    const text = WorkTimeApp.ui.runtimeFolderText;
    dialog = WorkTimeApp.ui.native.createElement("dialog");
    const view = dialog;
    view.id = "runtimeFolderChange";
    view.setAttribute("aria-labelledby", "runtimeFolderChangeTitle");
    view.setAttribute("closedby", "none");
    WorkTimeApp.ui.workspaceViews.FolderChange(view);
    const find = (name) => view.querySelector(`[data-${name}]`);
    let selection = null,
      pending = false,
      selecting = false,
      abort = null,
      last = null,
      error = null,
      done = false,
      invalid = "";
    let repair = null;
    function hide(name, value) {
      find(name).hidden = value;
      find(name).classList.toggle("hidden", value);
    }
    function bytes(value) {
      const unit =
        value > 0
          ? Math.min(3, Math.floor(Math.log(value) / Math.log(1024)))
          : 0;
      return `${new Intl.NumberFormat(WorkTimeApp.i18n.language, { maximumFractionDigits: 1 }).format(value / 1024 ** unit)} ${["B", "KB", "MB", "GB"][unit]}`;
    }
    function render() {
      hide("locations", !!repair);
      hide("repair-location", !repair);
      const repairButton = find("repair");
      repairButton.textContent = text("repairFolder");
      hide("repair", !!repair || done || pending);
      repairButton.disabled =
        !runtime.state.canRepair || selecting || runtime.state.busy;
      if (repair) return renderRepair();
      view.setAttribute("aria-busy", String(pending || selecting));
      hide("repair-details", true);
      find("current-label").textContent = text("currentFolderTitle");
      find("target-label").textContent = text("newFolderTitle");
      find("current").textContent = done
        ? selection.source.name
        : runtime.state.name;
      find("target").textContent =
        selection?.selected.name || text("folderNotSelected");
      view.classList.toggle("has-selection", !!selection);
      view.dataset.state = done
        ? "done"
        : error || invalid
          ? "error"
          : pending
            ? "pending"
            : "ready";
      view.querySelector("h2").textContent = text("changeFolder");
      find("select-label").textContent = text("selectNewFolder");
      find("migrate-label").textContent = text("migrateFiles");
      find("help").textContent = text(
        find("migrate").checked ? "migrateHelp" : "switchHelp",
      );
      find("select").disabled =
        pending || selecting || done || runtime.state.busy;
      find("migrate").disabled = pending || selecting || done;
      find("submit").textContent = text("confirmFolder");
      hide("submit", done || pending);
      find("submit").disabled =
        !selection || !!invalid || pending || selecting || runtime.state.busy;
      hide("back", true);
      hide("repair-close", true);
      find("close").textContent = text(done ? "finished" : "changeCancel");
      hide("close", pending);
      find("close").disabled = pending || selecting;
      find("abort").textContent = text("cancelMigration");
      hide("abort", !pending);
      find("abort").disabled =
        last?.phase === "saving" || !!abort?.signal.aborted;
      find("authorize").textContent = text("restorePermission");
      hide("authorize", error?.folderCode !== "sourcePermission");
      find("authorize").parentElement.classList.toggle(
        "hidden",
        error?.folderCode !== "sourcePermission",
      );
      find("authorize").disabled = pending || selecting;
      const bar = find("progress");
      find("progress-track").removeAttribute("data-animated");
      hide("progress-track", !pending);
      bar.setAttribute("aria-label", text("migrateFiles"));
      if (last?.phase === "copying")
        bar.value = last.totalBytes
          ? Math.min(1, last.processedBytes / last.totalBytes)
          : 1;
      else bar.removeAttribute("value");
      let message = invalid ? text(invalid) : "";
      find("percent").textContent =
        pending && last?.phase === "copying"
          ? `${Math.floor(bar.value * 100)}%`
          : "";
      find("stats").textContent =
        pending && last?.phase === "copying"
          ? `${last.completed + last.skipped} / ${last.total} · ${bytes(last.processedBytes)} / ${bytes(last.totalBytes)}`
          : "";
      find("path").textContent = pending ? last?.current || "" : "";
      if (error) {
        const code =
          error.name === "AbortError"
            ? "cancelled"
            : error.folderCode ||
              (error.name === "NotAllowedError"
                ? "permission"
                : "migrationFailed");
        message =
          text(code) +
          (error.path ? " · " + error.path : "") +
          " " +
          text("migrationRetained");
        if (error.cleanupFailed) message += " " + text("cleanupFailed");
      } else if (done) message = text("migrationDone", last);
      else if (pending && last) {
        message = text("migration" + last.phase);
      }
      find("status").textContent = message;
      hide("feedback", !message && !pending);
    }
    function renderRepair() {
      const { phase, report, preview, result, error: issue, name } = repair;
      const busy = phase === "scanning" || phase === "applying";
      const permission =
        issue === "permission" || result?.stopped === "permission";
      view.setAttribute("aria-busy", String(busy));
      view.dataset.state = busy
        ? "pending"
        : issue || result?.stopped || result?.issues.length
          ? "error"
          : result
            ? "done"
            : "ready";
      view.querySelector("h2").textContent = text("repairFolder");
      find("repair-location").textContent =
        `${text("currentFolderTitle")} · ${name}`;
      find("back").textContent = text("repairBack");
      hide("back", false);
      find("repair-close").textContent = text("repairClose");
      hide("repair-close", false);
      hide("close", true);
      hide("abort", true);
      find("authorize").textContent = text("restorePermission");
      hide("authorize", !permission || busy);
      find("authorize").parentElement.classList.toggle(
        "hidden",
        !permission || busy,
      );
      find("authorize").disabled = busy || runtime.state.busy;
      const confirm = phase === "preview" && !!preview.paths.length;
      const retry =
        !busy &&
        !permission &&
        !!(
          issue ||
          result?.cancelled ||
          result?.stopped ||
          result?.issues.length ||
          preview?.issues.some(
            (item) => item.code === "repairManifestUnavailable",
          )
        );
      find("submit").textContent = text(
        confirm ? "repairStart" : "repairRescan",
      );
      hide("submit", !confirm && !retry);
      find("submit").disabled = busy || runtime.state.busy;
      const progress = find("progress");
      const track = find("progress-track");
      const scanFinished = phase === "preview";
      const showProgress = busy || scanFinished;
      progress.setAttribute("aria-label", text("repairFolder"));
      track.setAttribute("data-animated", "");
      hide("progress-track", !showProgress);
      if (scanFinished) progress.value = 1;
      else if (report?.total) progress.value = report.completed / report.total;
      else progress.removeAttribute("value");
      track.style.setProperty(
        "--folder-repair-progress",
        String(progress.value),
      );
      find("percent").textContent =
        showProgress && progress.hasAttribute("value")
          ? `${Math.floor(progress.value * 100)}%`
          : "";
      find("stats").textContent =
        report?.total && showProgress
          ? `${report.completed} / ${report.total}`
          : "";
      const problems = result?.issues || preview?.issues || [];
      find("path").textContent = scanFinished
        ? text(
            problems.some((item) => item.code === "repairManifestUnavailable")
              ? "repairScanPartial"
              : "repairScanComplete",
          )
        : busy
          ? report?.current || ""
          : "";
      const summary =
        issue ||
        result?.stopped ||
        (busy
          ? report?.phase || "repairScanning"
          : result
            ? result.cancelled
              ? "repairCancelled"
              : "repairDone"
            : confirm
              ? "repairPreview"
              : problems.length
                ? "repairManualOnly"
                : "repairHealthy");
      find("status").textContent = text(
        summary === "sourceChanged" ? "repairRootChanged" : summary,
        {
          count: result?.repaired.length ?? preview?.paths.length ?? 0,
          bytes: bytes(preview?.bytes || 0),
        },
      );
      hide("feedback", false);
      const details = find("repair-details");
      details.replaceChildren();
      if (!busy) {
        function add(code, path) {
          const row = document.createElement("li");
          row.textContent = text(code) + " · ";
          const label = document.createElement("span");
          label.className = "folder-repair-path";
          label.textContent = path;
          row.append(label);
          details.append(row);
        }
        for (const path of result?.repaired || []) add("repairRepaired", path);
        if (phase === "preview")
          for (const { kind, path } of preview.paths)
            add(
              kind === "directory"
                ? "repairCreateDirectory"
                : "repairReplaceCache",
              path,
            );
        for (const { code, path } of problems) add(code, path);
      }
      hide("repair-details", !details.childElementCount);
    }
    function focusRepair() {
      const control = ["authorize", "submit", "back"]
        .map(find)
        .find((button) => !button.hidden && !button.disabled);
      (control || find("status")).focus({ preventScroll: true });
    }
    async function scanRepair(authorize = false) {
      if (runtime.state.busy) return;
      const operation = (repair = {
        phase: "scanning",
        name: runtime.state.name,
        abort: new AbortController(),
      });
      const signal = operation.abort.signal;
      const report = (value) => {
        if (repair !== operation) return;
        operation.report = value;
        render();
      };
      try {
        if (authorize) {
          const permission = runtime.authorizeRepair();
          render();
          await permission;
        }
        signal.throwIfAborted();
        const task = runtime.scanRepair({ signal, progress: report });
        render();
        find("status").focus({ preventScroll: true });
        operation.preview = await task;
        operation.phase = "preview";
      } catch (error) {
        operation.phase = "result";
        operation.error = repairIssue(error, signal);
      } finally {
        if (repair === operation) {
          render();
          focusRepair();
        }
      }
    }
    function repairIssue(error, signal) {
      return signal.aborted
        ? "repairScanCancelled"
        : error.folderCode ||
            (error.name === "NotAllowedError" ? "permission" : "repairFailed");
    }
    async function runRepair() {
      const operation = repair;
      operation.abort = new AbortController();
      operation.phase = "applying";
      operation.report = { phase: "repairApplying" };
      const signal = operation.abort.signal;
      try {
        const task = runtime.repairFolder(operation.preview, {
          signal,
          progress(value) {
            if (repair !== operation) return;
            operation.report = value;
            render();
          },
        });
        render();
        find("status").focus({ preventScroll: true });
        operation.result = await task;
      } catch (error) {
        operation.error = repairIssue(error, signal);
      } finally {
        operation.phase = "result";
        if (repair === operation) {
          render();
          focusRepair();
        }
      }
    }
    function leaveRepair() {
      const operation = repair;
      repair = null;
      operation?.abort.abort();
    }
    function goBack() {
      if (!repair) return;
      leaveRepair();
      render();
      const target = find("repair");
      (target.disabled ? view.querySelector("h2") : target).focus({
        preventScroll: true,
      });
    }
    function closeDialog() {
      if (pending || selecting) return;
      dispose();
      view.close();
    }
    find("repair").onclick = () => scanRepair();
    find("select").onclick = async () => {
      selecting = true;
      error = null;
      try {
        const task = runtime.pickReplacement();
        render();
        const next = await task;
        if (next) {
          selection = next;
          invalid = (await next.source.isSameEntry(next.selected))
            ? "sameFolder"
            : (await next.source.resolve(next.selected)) !== null ||
                (await next.selected.resolve(next.source)) !== null
              ? "nestedFolder"
              : "";
        }
      } catch (value) {
        error = value;
      } finally {
        selecting = false;
        render();
      }
    };
    find("authorize").onclick = async () => {
      if (repair) return scanRepair(true);
      selecting = true;
      try {
        const task = selection.source.requestPermission({ mode: "readwrite" });
        render();
        if ((await task) === "granted") error = null;
      } catch (value) {
        error = value;
      } finally {
        selecting = false;
        render();
      }
    };
    find("migrate").onchange = render;
    find("abort").onclick = () => {
      abort?.abort();
      render();
    };
    find("back").onclick = goBack;
    find("repair-close").onclick = closeDialog;
    find("close").onclick = closeDialog;
    view.addEventListener("cancel", (event) => {
      event.preventDefault();
      if (repair) goBack();
      else closeDialog();
    });
    find("submit").onclick = async () => {
      if (repair)
        return repair.phase === "preview" && repair.preview.paths.length
          ? runRepair()
          : scanRepair();
      if (!selection || invalid || pending || runtime.state.busy) return;
      pending = true;
      error = null;
      last = null;
      abort = new AbortController();
      render();
      try {
        last = await runtime.changeFolder(selection, {
          migrate: find("migrate").checked,
          signal: abort.signal,
          progress: (value) => {
            last = value;
            render();
          },
        });
        done = true;
        document.dispatchEvent(new Event("worktime:autobackupretry"));
      } catch (value) {
        error = value;
      } finally {
        pending = false;
        render();
        if (done) find("close").focus();
      }
    };
    const unsubscribe = runtime.subscribe(render);
    document.addEventListener("worktime:languagechange", render);
    function dispose() {
      unsubscribe();
      document.removeEventListener("worktime:languagechange", render);
      leaveRepair();
    }
    view.addEventListener("close", dispose, { once: true });
    document.body.append(view);
    render();
    view.showModal();
  };
})();
