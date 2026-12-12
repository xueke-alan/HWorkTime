import { createElement } from "react";
import { createRoot } from "react-dom/client";
import { BackupConverter } from "./BackupConverter";
import "../styles/foundation.css";

const host = document.getElementById("converter");
if (!host) throw new Error("Missing backup converter container");
const root = createRoot(host);
root.render(createElement(BackupConverter));

window.addEventListener("pagehide", (event) => {
  if (!event.persisted) root.unmount();
});
