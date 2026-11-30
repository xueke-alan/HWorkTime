import { createRef } from "react";
import Select, { type SelectHandle } from "../components/Select";
import { mountView } from "../mount-view";

export interface CityOption {
  value: string;
  label: string;
  detail: string;
}
export function mountCityField(host: HTMLElement, input: HTMLInputElement) {
  const view = mountView(host, "sidebar");
  const field = createRef<SelectHandle>();
  let options: CityOption[] = [];
  function render() {
    view.render(
      <Select<string, CityOption>
        ref={field}
        id="workCityTrigger"
        aria-labelledby="workCityLabel"
        value={input.value || undefined}
        options={options}
        emptyContent={WorkTimeApp.i18n.t("copy.5dbd015496")}
        renderOption={({ label, detail }) => (
          <div className="sidebar-city-option">
            <span>{label}</span>
            {detail && <small>{detail}</small>}
          </div>
        )}
        onChange={(value) => {
          if (value === undefined) return;
          input.value = value;
          input.dispatchEvent(new Event("input", { bubbles: true }));
          render();
        }}
      />,
    );
  }
  return {
    sync(next: CityOption[]) {
      options = next;
      render();
    },
    close() {
      field.current?.close();
    },
    dispose: view.dispose,
  };
}
