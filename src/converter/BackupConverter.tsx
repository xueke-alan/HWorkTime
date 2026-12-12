import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { useLanguage } from "../language-store";

export function BackupConverter() {
  useLanguage();
  const { t, message } = WorkTimeApp.i18n;
  // Keep a potentially large pasted backup in the native control. Copy it
  // into the decoder only on submit, never back through React on each edit.
  const input = useRef<HTMLTextAreaElement>(null);
  const [output, setOutput] = useState("");
  const [status, setStatus] = useState("");
  const [phase, setPhase] = useState<
    "idle" | "reading" | "converting" | "success" | "error"
  >("idle");
  const generation = useRef(0);
  const picker = useRef<HTMLInputElement>(null);
  const [downloads] = useState(() =>
    WorkTimeApp.services.downloads.create({ document, URL, Blob }),
  );
  useEffect(
    () => () => {
      generation.current++;
      downloads.dispose();
    },
    [downloads],
  );

  function invalidate(next: "idle" | "reading" | "converting") {
    setOutput("");
    setStatus("");
    setPhase(next);
    return ++generation.current;
  }
  function fail(text: string) {
    setPhase("error");
    setStatus(text);
  }
  async function select(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (!file) return;
    const request = invalidate("reading");
    if (file.size > WorkTimeApp.services.backup.MAX_BYTES) {
      fail(t("copy.9e4f8963f1"));
      return;
    }
    try {
      const contents = await file.text();
      if (request !== generation.current) return;
      input.current!.value = contents;
      setPhase("idle");
    } catch (error) {
      if (request === generation.current)
        fail(message((error as Error).message));
    }
  }
  async function convert() {
    const request = invalidate("converting");
    try {
      const archive = await WorkTimeApp.services.backup.decode(
        input.current!.value,
        WorkBackupConversion.convert,
      );
      if (request !== generation.current) return;
      setOutput(JSON.stringify(archive, null, 2));
      setStatus(
        t("converter.success", { count: String(archive.modules.length) }),
      );
      setPhase("success");
    } catch (error) {
      if (request === generation.current)
        fail(t("copy.5793742753") + message((error as Error).message));
    }
  }
  const busy = phase === "reading" || phase === "converting";
  return (
    <>
      <header>
        <h1>{t("copy.c55d0fcace")}</h1>
        <p>{t("copy.3433eb0e22")}</p>
      </header>
      <div className="converter-fields">
        <section aria-labelledby="backupLabel">
          <div className="converter-heading">
            <button type="button" onClick={() => picker.current?.click()}>
              {t("copy.0981fe54f0")}
            </button>
            <input
              ref={picker}
              type="file"
              hidden
              accept=".json,.txt,application/json,text/plain"
              onChange={select}
            />
            <label id="backupLabel" htmlFor="backupInput">
              {t("copy.8fe82e067d")}
            </label>
          </div>
          <textarea
            id="backupInput"
            ref={input}
            rows={11}
            autoComplete="off"
            spellCheck={false}
            aria-describedby="status"
            onChange={() => invalidate("idle")}
          />
          <button type="button" id="convert" disabled={busy} onClick={convert}>
            {t("copy.b0b46a9022")}
          </button>
          <p
            id="status"
            aria-live="polite"
            data-ui="status"
            data-phase={phase}
            role="status"
          >
            {busy ? t("secondary.loading") : status}
          </p>
        </section>
        <section aria-labelledby="outputLabel">
          <div className="converter-heading">
            <label id="outputLabel" htmlFor="backupOutput">
              {t("copy.d82ec67b65")}
            </label>
          </div>
          <textarea
            id="backupOutput"
            rows={11}
            readOnly
            aria-busy={phase === "converting"}
            spellCheck={false}
            value={output}
          />
          <button
            type="button"
            id="download"
            disabled={!output}
            onClick={() =>
              downloads.download(
                t("copy.7a6b07d795"),
                output,
                "application/json;charset=utf-8",
              )
            }
          >
            {t("copy.0ac86c668c")}
          </button>
        </section>
      </div>
      <footer>
        {t("copy.75a8a24ac8")}
        <a href="../index.html">{t("copy.5cb9bad7c9")}</a>
        {t("copy.18f4734a91")}
      </footer>
    </>
  );
}
