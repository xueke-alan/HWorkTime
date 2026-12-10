export type LevelKey = string | number;
export type PickerSize = "compact" | "standard" | "comfortable" | "large";
export interface PickerAppearance {
  categoryColumns: 1 | 2;
  levelColumns: 3 | 5;
  size: PickerSize;
}
export interface LevelCategory {
  id: LevelKey;
  label: string;
  description?: string;
  summary?: string;
  groupId?: string;
  order?: number;
  progress?: { completed: number; total: number };
  controlId?: string;
  run?: PickerAction["run"];
}
export interface LevelCategoryGroup {
  id: string;
  label?: string;
  separatorAfter?: boolean;
}
export interface LevelEntry {
  id: LevelKey;
  categoryId?: LevelKey;
  sectionId?: string;
  number: number;
  title?: string;
  description?: string;
  label?: string;
  completed?: boolean;
  hasDraft?: boolean;
  locked?: boolean;
  stars?: number;
  bestTime?: { text: string; label: string };
  previewKey?: string;
}
export interface PickerAction {
  id: string;
  label: string;
  disabled?: boolean;
  pressed?: boolean;
  description?: string;
  detail?: string;
  mark?: string;
  decorate?(host: HTMLElement): void;
  run(source: HTMLElement, valid: () => boolean): void | Promise<void>;
}
interface PickerFieldBase {
  id: string;
  label: string;
  description?: string;
  controlAttribute?: `data-${string}`;
}
export type PickerField = PickerFieldBase &
  (
    | {
        kind?: "choice" | "select" | "toggle";
        value: LevelKey;
        options: {
          id?: string;
          value: LevelKey;
          label: string;
          description?: string;
        }[];
        onChange(value: LevelKey): void;
      }
    | { kind: "checkbox"; value: boolean; onChange(value: boolean): void }
  );
export interface PickerSection {
  id: string;
  title?: string;
  description?: string;
  kind?: "levels" | "settings";
  cardKind?: "standard" | "preview";
  actions?: PickerAction[];
  actionLabel?: string;
  fields?: PickerField[];
  content?: HTMLElement;
  details?: { id: string; title: string; paragraphs: string[] }[];
  link?: { label: string; href: string };
}
export interface PickerData {
  appearance?: Partial<PickerAppearance>;
  title?: string;
  categories?: LevelCategory[];
  categoryGroups?: LevelCategoryGroup[];
  selectedCategoryId?: LevelKey;
  currentLevelId?: LevelKey | null;
  levels?: LevelEntry[];
  sections?: PickerSection[];
  actions?: PickerAction[];
  cardKind?: "standard" | "preview";
  maxStars?: number;
  notice?: string;
  introduction?: string;
  returnLabel?: string;
  canInteract?(): boolean;
  emptyText?: string;
  onCategoryChange?(id: LevelKey): void;
  onSelectLevel?(
    id: LevelKey,
    source: HTMLElement,
    valid: () => boolean,
  ): void | Promise<void>;
  onReturn?: (() => void) | null;
  mountPreview?: (
    canvas: HTMLCanvasElement,
    key: string,
    valid: () => boolean,
  ) => void | (() => void) | Promise<void | (() => void)>;
}
export interface PickerOptions extends PickerData {
  container: HTMLElement;
  signal: AbortSignal;
  id: string;
  visible?: boolean;
}

export interface GameSetupOptions extends PickerOptions {
  actionAttribute?: `data-${string}`;
  returnControlId?: string;
}
