type NoticeMetadata = {
  title: string;
  createdAt: string | null;
};

/** Keep controller-owned descriptions in a native notice. */
export function mountNotice(
  host: HTMLElement,
  body: HTMLElement,
  tone: "info" | "warning" | "error",
) {
  const document = host.ownerDocument;
  const icon = document.createElement("span");
  icon.className = "notification-icon";
  icon.setAttribute("aria-hidden", "true");
  icon.innerHTML =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/>' +
    (tone === "info"
      ? '<path d="M8 12l3 3 5-6"/>'
      : '<path d="M12 7v6m0 4h.01"/>') +
    "</svg>";
  const content = document.createElement("div");
  content.className = "notification-content";
  const header = document.createElement("div");
  header.className = "notification-heading";
  const title = document.createElement("h3");
  title.className = "notification-title";
  const time = document.createElement("time");
  time.className = "notification-time";
  header.append(title, time);
  content.append(header, body);
  host.replaceChildren(icon, content);
  return {
    update(metadata: NoticeMetadata) {
      if (title.textContent !== metadata.title)
        title.textContent = metadata.title;
      const date = metadata.createdAt;
      const label = date
        ? new Intl.DateTimeFormat(WorkTimeApp.i18n.locale, {
            year: "numeric",
            month: "2-digit",
            day: "2-digit",
            hour: "2-digit",
            minute: "2-digit",
            second: "2-digit",
            hourCycle: "h23",
          }).format(new Date(date))
        : "";
      if (time.textContent !== label) time.textContent = label;
      time.dateTime = date || "";
    },
    dispose() {
      host.replaceChildren(body);
    },
  };
}
