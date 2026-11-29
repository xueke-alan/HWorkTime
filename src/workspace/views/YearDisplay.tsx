import { useEffect, useState } from "react";
import { useLanguage } from "../../ApplicationTheme";
import { CalendarIcon, FireIcon } from "../../tabler-icons";
import ToolbarSegmented from "../ToolbarSegmented";

type YearMode = "heatmap" | "calendar";

export default function YearDisplay({
  getValue,
  onChange,
  ...props
}: {
  getValue: () => YearMode;
  disabled: boolean;
  onChange: (mode: YearMode) => void | Promise<unknown>;
}) {
  // These events publish business state; interaction and pending paint belong
  // exclusively to ToolbarSegmented, including rapid reverse requests.
  const [value, setValue] = useState(getValue);
  useEffect(() => {
    const sync = () => setValue(getValue());
    for (const name of ["worktime:yearviewselect", "worktime:yearviewchange"])
      document.addEventListener(name, sync);
    sync();
    return () => {
      for (const name of ["worktime:yearviewselect", "worktime:yearviewchange"])
        document.removeEventListener(name, sync);
    };
  }, [getValue]);
  useLanguage();
  const { t } = WorkTimeApp.i18n;
  return (
    <ToolbarSegmented<YearMode>
      {...props}
      value={value}
      getValue={getValue}
      onChange={onChange}
      aria-label={t("calendarHint.yearView")}
      aria-controls="yearCalendar"
      options={[
        {
          value: "heatmap",
          icon: <FireIcon size="1em" />,
          label: t("yearView.heatmap"),
        },
        {
          value: "calendar",
          icon: <CalendarIcon size="1em" />,
          label: t("yearView.calendar"),
        },
      ]}
    />
  );
}
