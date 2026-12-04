import Button from "antd/es/button";
export interface TemplateItem {
  id: string;
  name: string;
  start: string;
  end: string;
  nextDay: boolean;
}

export function TimeTemplateEditToggle({ batch = false }: { batch?: boolean }) {
  return (
    <Button
      id={batch ? "batchEditTimeTemplates" : "editTimeTemplates"}
      type="text"
      htmlType="button"
      aria-controls={batch ? "batchTimeTemplateList" : "timeTemplateList"}
      aria-pressed={false}
      aria-label="编辑模板"
      data-hint-text="编辑模板"
      data-i18n-aria-label="settings.editTemplate"
      data-i18n-hint-text="settings.editTemplate"
      className="hw-button ui-button icon-only"
    >
      <svg className="ui-icon" aria-hidden="true">
        <use href="#icon-edit" />
      </svg>
    </Button>
  );
}

export default function TimeTemplates({
  items,
  batch,
  nextDay,
}: {
  items: TemplateItem[];
  batch: boolean;
  nextDay: string;
}) {
  return items.map((item) => (
    <div key={item.id} className="time-template-chip">
      <Button
        htmlType="button"
        data-ui="button"
        data-batch-template={batch ? item.id : undefined}
        data-template-fill={batch ? undefined : item.id}
        data-hint-text={
          item.name +
          " · " +
          item.start +
          "–" +
          item.end +
          (item.nextDay ? nextDay : "")
        }
        className="hw-button ui-button template-fill"
      >
        <span className="button-label">{item.name}</span>
      </Button>
    </div>
  ));
}
