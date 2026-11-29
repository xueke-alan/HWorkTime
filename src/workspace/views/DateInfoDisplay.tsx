import { useLanguage } from "../../ApplicationTheme";
import ToolbarSegmented from "../ToolbarSegmented";

type DateInfoMode = "festivals" | "history" | "almanac";

export default function DateInfoDisplay({
  showAlmanac,
  ...props
}: {
  showAlmanac: boolean;
  value: DateInfoMode;
  getValue: () => DateInfoMode;
  onChange: (value: DateInfoMode) => void | Promise<unknown>;
}) {
  useLanguage();
  const { t } = WorkTimeApp.i18n;
  return (
    <ToolbarSegmented<DateInfoMode>
      {...props}
      id="dateContextView"
      className="date-context-segmented"
      size="small"
      aria-label={t("copy.15245b56da")}
      aria-controls="dateInfoPanel"
      options={[
        { value: "festivals", label: t("copy.860caf9fd7") },
        { value: "history", label: t("copy.be78b20585") },
        ...(showAlmanac
          ? [{ value: "almanac" as const, label: t("copy.e393811f90") }]
          : []),
      ]}
    />
  );
}
