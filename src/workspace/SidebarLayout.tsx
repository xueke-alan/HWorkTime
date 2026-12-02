import {
  useLayoutEffect,
  useRef,
  useState,
  type PropsWithChildren,
} from "react";
import { createPortal } from "react-dom";
import { SidebarTheme } from "../sidebar-theme";
import "../styles/sidebar-modal.css";

/** All sidebar modes share these three permanent regions. Mount views in the
 * content slot and send their heading through SidebarHeader; never replace the shell. */
export function SidebarLayout({
  children,
  functions,
}: PropsWithChildren<{ functions: React.ReactNode }>) {
  return (
    <SidebarTheme>
      <aside
        className="panel editor"
        data-ui="panel"
        data-theme-scope="sidebar"
      >
        <header id="sidebarHeader" className="sidebar-header" />
        <div
          id="sidebarContent"
          data-sidebar-region=""
          className="sidebar-content"
        >
          {children}
        </div>
        <footer id="sidebarFunctions" className="sidebar-functions">
          {functions}
        </footer>
      </aside>
    </SidebarTheme>
  );
}

/** The source stays with its mode so existing visibility controllers keep working. */
export function SidebarHeader({
  children,
  className,
}: PropsWithChildren<{ className: string }>) {
  const source = useRef<HTMLSpanElement>(null);
  const heading = useRef<HTMLDivElement>(null);
  const [host, setHost] = useState<HTMLElement | null>(null);
  useLayoutEffect(() => {
    setHost(
      source
        .current!.closest(".editor")!
        .querySelector<HTMLElement>("#sidebarHeader"),
    );
  }, []);
  useLayoutEffect(() => {
    if (!host) return;
    const marker = source.current!;
    const group = heading.current!;
    const update = () => {
      let hidden = false;
      for (let node = marker.parentElement; node; node = node.parentElement) {
        if (node.hidden || getComputedStyle(node).display === "none") {
          hidden = true;
          break;
        }
      }
      if (group.hidden !== hidden) group.hidden = hidden;
    };
    const observer = new MutationObserver(update);
    for (let node = marker.parentElement; node; node = node.parentElement) {
      observer.observe(node, {
        attributes: true,
        attributeFilter: ["hidden", "class", "style"],
      });
    }
    update();
    // Body transitions need the heading ready before starting their entry effects.
    host.addEventListener("worktime:sync-sidebar-headings", update);
    window.addEventListener("resize", update);
    return () => {
      observer.disconnect();
      host.removeEventListener("worktime:sync-sidebar-headings", update);
      window.removeEventListener("resize", update);
    };
  }, [host]);
  return (
    <>
      <span ref={source} hidden data-sidebar-header-source="" />
      {host &&
        createPortal(
          <div
            ref={heading}
            className={className}
            data-sidebar-heading=""
            hidden
          >
            {children}
          </div>,
          host,
        )}
    </>
  );
}
