import { type CSSProperties, type ReactNode } from "react";
import "./label.css";

export interface LabelProps {
  title: ReactNode;
  description?: ReactNode;
  children: ReactNode;
  htmlFor?: string;
  labelId?: string;
  descriptionId?: string;
  className?: string;
  style?: CSSProperties;
}

/** Associate controls explicitly using htmlFor, labelId and descriptionId. */
export default function Label({
  title,
  description,
  children,
  htmlFor,
  labelId,
  descriptionId,
  className,
  style,
}: LabelProps) {
  const hasDescription =
    description !== undefined &&
    description !== null &&
    typeof description !== "boolean" &&
    description !== "";

  return (
    <div
      className={["hw-label", className].filter(Boolean).join(" ")}
      style={style}
    >
      <label className="hw-label-title" id={labelId} htmlFor={htmlFor}>
        {title}
      </label>
      <div className="hw-label-content">{children}</div>
      {hasDescription && (
        <p className="hw-label-description" id={descriptionId}>
          {description}
        </p>
      )}
    </div>
  );
}
