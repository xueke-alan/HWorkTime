import type { SVGProps } from "react";

function spriteIcon(id: string, transform?: string) {
  return function TablerIcon({
    size = 24,
    ...props
  }: SVGProps<SVGSVGElement> & { size?: string | number }) {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
        focusable="false"
        aria-hidden="true"
        {...props}
      >
        <use href={id} transform={transform} />
      </svg>
    );
  };
}

export const CheckIcon = spriteIcon("#icon-check");
export const ChecksIcon = spriteIcon("#icon-checks");
export const AdjustmentsPlusIcon = spriteIcon("#icon-adjustments-plus");
export const SettingsCheckIcon = spriteIcon("#icon-settings-check");
export const ClockEditIcon = spriteIcon("#icon-clock-edit");
export const SpinnerIcon = spriteIcon("#icon-progress-activity");
export const PinnedIcon = spriteIcon("#icon-pinned");
export const PinnedFilledIcon = spriteIcon("#icon-pinned-filled");
export const TrophyIcon = spriteIcon("#icon-trophy");
export const ArrowCircleUpRightIcon = spriteIcon("#icon-arrow-circle-up-right");
export const ArrowCounterClockwiseIcon = spriteIcon("#icon-restart-alt");
export const ArrowLeftIcon = spriteIcon("#icon-arrow-back");
export const ArrowBarToUpIcon = spriteIcon("#icon-arrow-bar-to-up");
export const BookIcon = spriteIcon("#icon-book-5");
export const BookOpenIcon = spriteIcon("#icon-menu-book");
export const BooksIcon = spriteIcon("#icon-library-books");
export const CalendarCheckIcon = spriteIcon("#icon-today");
export const CalendarTimeIcon = spriteIcon("#icon-calendar-time");
export const CalendarDotsIcon = spriteIcon("#icon-event-note");
export const CalendarGridIcon = spriteIcon("#icon-calendar-view-month");
export const ColumnsIcon = spriteIcon("#icon-view-week");
export const CalendarIcon = spriteIcon("#icon-calendar");
export const MirroredCalendarRepeatIcon = spriteIcon(
  "#icon-calendar-repeat",
  "translate(24 0) scale(-1 1)",
);
export const CaretDownIcon = spriteIcon("#icon-caret-down");
export const CaretLeftIcon = spriteIcon("#icon-chevron-left");
export const CaretRightIcon = spriteIcon("#icon-chevron-right");
export const ChartBarIcon = spriteIcon("#icon-bar-chart");
export const ChartLineUpIcon = spriteIcon("#icon-calendar-analysis");
export const CirclesRelationIcon = spriteIcon("#icon-circles-relation");
export const FloppyDiskIcon = spriteIcon("#icon-restore");
export const FireIcon = spriteIcon("#icon-local-fire-department");
export const FolderIcon = spriteIcon("#icon-folder");
export const GearSixIcon = spriteIcon("#icon-settings");
export const HeartIcon = spriteIcon("#icon-heart");
export const HorizontalRuleIcon = spriteIcon("#icon-horizontal-rule");
export const HourglassMediumIcon = spriteIcon("#icon-hourglass-pause");
export const LineVerticalIcon = spriteIcon("#icon-line-vertical");
export const DeviceDesktopDownIcon = spriteIcon("#icon-device-desktop-down");
export const ListDetailsIcon = spriteIcon("#icon-list-details");
export const MagnifyingGlassIcon = spriteIcon("#icon-search");
export const MapPinSimpleAreaIcon = spriteIcon("#icon-map-pin-simple-area");
export const MoodAnnoyedIcon = spriteIcon("#icon-mood-annoyed");
export const MoodEmptyIcon = spriteIcon("#icon-mood-empty");
export const MoodHappyIcon = spriteIcon("#icon-mood-happy");
export const PauseIcon = spriteIcon("#icon-pause");
export const PencilPlusIcon = spriteIcon("#icon-pencil-plus");
export const DatabaseDownIcon = spriteIcon("#icon-database-down");
export const PlayIcon = spriteIcon("#icon-play-arrow");
export const PlusCircleIcon = spriteIcon("#icon-plus-circle");
export const QuestionIcon = spriteIcon("#icon-help");
export const RadioButtonIcon = spriteIcon("#icon-adjust");
export const RepeatIcon = spriteIcon("#icon-repeat");
export const SaladIcon = spriteIcon("#icon-salad");
export const ShuffleIcon = spriteIcon("#icon-shuffle");
export const SidebarSimpleIcon = spriteIcon("#icon-right-panel-close");
export const SkipBackIcon = spriteIcon("#icon-skip-previous");
export const SkipForwardIcon = spriteIcon("#icon-skip-next");
export const SpeakerHighIcon = spriteIcon("#icon-text-to-speech");
export const StackIcon = spriteIcon("#icon-stacks");
export const TrashIcon = spriteIcon("#icon-delete-outline");

export const CloseIcon = spriteIcon("#icon-close");
export const InfoIcon = spriteIcon("#icon-info");
export const InnerShadowLeftIcon = spriteIcon("#icon-inner-shadow-left");
export const ErrorIcon = spriteIcon("#icon-error");
export const WarningIcon = spriteIcon("#icon-warning");
export const MoreIcon = spriteIcon("#icon-more-horiz");
export const PlusIcon = spriteIcon("#icon-add");
