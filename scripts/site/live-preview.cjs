"use strict";
const fs = require("node:fs");
const path = require("node:path");

const workspaceAsset = /\.(?:js|css)$/;
const previewArchive = (root) => path.join(root, ".cache/preview-workspace");
const previousPreviewSite = (root) =>
  path.resolve(root, ".cache/preview-previous-site");

// Open preview pages keep their original import graph after _site is rebuilt.
// Keep its immutable modules outside the deployable site, including lazy views.
function archivePreviewWorkspace(site, archive) {
  const workspace = path.join(site, "workspace");
  if (!fs.existsSync(workspace)) return;
  function copy(directory, relative = "") {
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      const name = path.join(relative, entry.name);
      const source = path.join(directory, entry.name);
      if (entry.isDirectory()) copy(source, name);
      else if (entry.isFile() && workspaceAsset.test(name)) {
        const target = path.join(archive, name);
        if (fs.existsSync(target)) continue;
        fs.mkdirSync(path.dirname(target), { recursive: true });
        fs.copyFileSync(source, target);
      }
    }
  }
  copy(workspace);
}

function livePreview() {
  return {
    name: "hworktime-live-preview",
    configurePreviewServer(server) {
      const root = server.config.root;
      const site = path.resolve(root, server.config.build.outDir);
      const archive = previewArchive(root);
      const previous = previousPreviewSite(root);
      archivePreviewWorkspace(site, archive);
      const base = server.config.base;
      const worker = `
        self.addEventListener("install", (event) => {
          event.waitUntil(self.skipWaiting());
        });
        self.addEventListener("activate", (event) => {
          event.waitUntil(self.clients.claim());
        });
      `;
      server.middlewares.use((request, response, next) => {
        if (!["GET", "HEAD"].includes(request.method)) return next();
        let pathname;
        try {
          pathname = decodeURIComponent(
            new URL(request.url, "http://preview").pathname,
          );
        } catch {
          return next();
        }
        const send = (type, data) => {
          response.setHeader("Content-Type", type);
          response.setHeader("Cache-Control", "no-store");
          response.end(request.method === "HEAD" ? undefined : data);
        };
        // Replace an offline worker installed at the preview URL. Preview always
        // reads from the server, while retaining the version-query contract.
        if (pathname === base + "service-worker.js")
          return send("text/javascript; charset=utf-8", worker);
        if (pathname === base + ".worktime-installed-version") {
          // Report the last complete build while a newer one is in progress.
          for (const directory of [site, previous]) {
            try {
              return send(
                "application/json; charset=utf-8",
                fs.readFileSync(
                  path.join(directory, ".worktime-installed-version"),
                ),
              );
            } catch (error) {
              if (error.code !== "ENOENT") throw error;
            }
          }
          response.statusCode = 404;
          return send("application/json; charset=utf-8", "{}");
        }
        // Read script/style bytes synchronously with the directory lookup. The
        // static middleware opens them later and can otherwise race a rebuild.
        // The previous complete site also covers the brief directory swap.
        if (pathname.startsWith(base) && /\.(?:m?js|css)$/.test(pathname)) {
          const relative = pathname.slice(base.length);
          for (const directory of [site, previous]) {
            const file = path.resolve(directory, relative);
            if (!file.startsWith(path.resolve(directory) + path.sep)) continue;
            try {
              return send(
                file.endsWith(".css")
                  ? "text/css; charset=utf-8"
                  : "text/javascript; charset=utf-8",
                fs.readFileSync(file),
              );
            } catch (error) {
              if (!["ENOENT", "ENOTDIR"].includes(error.code)) throw error;
            }
          }
        }
        const prefix = base + "workspace/";
        if (!pathname.startsWith(prefix) || !workspaceAsset.test(pathname))
          return next();
        const relative = pathname.slice(prefix.length);
        const file = path.resolve(archive, relative);
        if (!file.startsWith(path.resolve(archive) + path.sep)) return next();
        if (
          fs.existsSync(path.join(site, "workspace", relative)) ||
          !fs.existsSync(file)
        )
          return next();
        send(
          file.endsWith(".css")
            ? "text/css; charset=utf-8"
            : "text/javascript; charset=utf-8",
          fs.readFileSync(file),
        );
      });
    },
  };
}

module.exports = {
  archivePreviewWorkspace,
  previewArchive,
  previousPreviewSite,
  livePreview,
};
