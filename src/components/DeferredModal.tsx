import type { ModalProps } from "antd/es/modal";
import { useLayoutEffect, useRef } from "react";
import { createDeferredModule } from "./deferred-module";
import Btn from "./Btn";

const useModal = createDeferredModule(() => import("./modal-engine"));
type Props = Omit<ModalProps, "onCancel"> & { onCancel?: () => void };

/** A slow or failed chunk must never strand a pending confirmation. */
export function PendingDialog({
  onCancel,
  retry,
}: Pick<Props, "onCancel"> & {
  retry?: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const { t } = WorkTimeApp.i18n;
  const message = t(retry ? "secondary.failed" : "secondary.loading");
  const failed = !!retry;
  useLayoutEffect(() => {
    const node = dialog.current!;
    // Cached loads should not flash an extra dialog or steal focus.
    if (!node.open) {
      if (failed) node.showModal();
      else {
        const timer = setTimeout(() => node.showModal(), 200);
        return () => clearTimeout(timer);
      }
    }
  }, [failed]);
  useLayoutEffect(() => {
    const node = dialog.current!;
    return () => node.close();
  }, []);
  return (
    <dialog ref={dialog} aria-label={message} onCancel={onCancel}>
      <div className="dialog-body" role={retry ? "alert" : "status"}>
        {message}
      </div>
      <div className="dialog-foot">
        <Btn htmlType="button" onClick={onCancel}>
          {t("copy.4d0b4688c7")}
        </Btn>
        {retry && (
          <Btn type="primary" htmlType="button" onClick={retry}>
            {t("copy.e2d53a6d3a")}
          </Btn>
        )}
      </div>
    </dialog>
  );
}

/** Keep the engine mounted after first use so it owns its exit animation,
 * focus restoration and afterOpenChange callbacks, including rapid reversals. */
export default function DeferredModal(props: Props) {
  const { module, retry } = useModal(!!props.open);
  if (module) return <module.default {...props} />;
  return props.open ? (
    <PendingDialog onCancel={props.onCancel} retry={retry} />
  ) : null;
}
