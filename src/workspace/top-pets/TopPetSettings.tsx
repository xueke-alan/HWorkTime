import Button from "antd/es/button";
import useDevelopmentEnabled from "../../useDevelopmentEnabled";
import Modal from "antd/es/modal";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type MouseEvent,
} from "react";
import Btn from "../../components/Btn";
import Label from "../../components/Label";
import Select, { type SelectHandle } from "../../components/Select";
import { useOutsideDismiss } from "../../components/useOutsideDismiss";
import {
  resolveSidebarModalOrigin,
  sidebarModalMotion,
} from "../sidebar-modal-motion";
import {
  catalog,
  colorLabel,
  defaultCatColor,
  petLabel,
  type PetKind,
} from "./pet-catalog";
import { usePetCopy } from "./pet-copy";
import { spriteSizes } from "./pet-scene";
import {
  addTopPet,
  editTopPet,
  maxTopPets,
  petSizes,
  removeTopPet,
  setTopPetPreferences,
  useTopPets,
  type PetSize,
  type TopPet,
  type TopPetDraft,
} from "./pet-store";
import { loadPetAtlas, paintPetSprite, petSpriteFrame } from "./pet-art";
import { runRanch, useRanch } from "./ranch-store";

const kinds = Object.keys(catalog) as PetKind[];
const defaultPet: TopPetDraft = {
  type: "cat",
  color: defaultCatColor,
  size: "small",
};

interface Editor {
  open: boolean;
  id?: string;
  draft: TopPetDraft;
  trigger: HTMLElement;
  origin?: { x: number; y: number };
}

function PetPreview({
  type,
  color,
  size,
  playing,
}: Pick<TopPetDraft, "type" | "color"> & {
  size?: PetSize;
  playing?: boolean;
}) {
  const preview = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = preview.current;
    if (!canvas || playing === false) return;
    const first = petSpriteFrame(type, color, "idle");
    const image = loadPetAtlas(canvas, first.url);
    if (!image) return;

    let frame: number | undefined;
    let startedAt: number | undefined;
    const tick = (now: number) => {
      startedAt ??= now;
      paintPetSprite(
        canvas,
        petSpriteFrame(type, color, "idle", now - startedAt),
      );
      frame = requestAnimationFrame(tick);
    };
    const start = () => {
      if (!image.naturalWidth) return;
      paintPetSprite(canvas, first);
      if (playing) frame = requestAnimationFrame(tick);
    };
    if (image.complete && image.naturalWidth) start();
    else image.addEventListener("load", start, { once: true });
    return () => {
      image.removeEventListener("load", start);
      if (frame !== undefined) cancelAnimationFrame(frame);
    };
  }, [type, color, playing]);
  const pixels = size && spriteSizes[size];
  return (
    <canvas
      ref={preview}
      width="20"
      height="20"
      style={pixels ? { inlineSize: pixels, blockSize: pixels } : undefined}
      aria-hidden="true"
    />
  );
}

function LegacyTopPetSettings() {
  const { text, language } = usePetCopy();
  const { enabled, pointerThrow, pets } = useTopPets();
  const [editor, setEditor] = useState<Editor>();
  const heading = useRef<HTMLHeadingElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const typeField = useRef<SelectHandle>(null);
  const atLimit = pets.length >= maxTopPets;
  const limitText = text.limit.replace("{limit}", String(maxTopPets));
  const open = editor?.open ?? false;
  const fullWhileAdding = atLimit && editor?.id === undefined;
  const draft = editor?.draft;

  const close = useCallback(() => {
    setEditor((current) =>
      current?.open ? { ...current, open: false } : current,
    );
  }, []);
  useOutsideDismiss(panel, open, false, close);

  useLayoutEffect(() => {
    const settings = heading.current?.closest("#settingsPane");
    const discard = () => setEditor(undefined);
    settings?.addEventListener("settings-tab-leave", discard);
    return () => settings?.removeEventListener("settings-tab-leave", discard);
  }, []);

  useLayoutEffect(() => {
    if (editor?.open && editor.id && !pets.some(({ id }) => id === editor.id))
      close();
  }, [close, editor, pets]);

  function start(event: MouseEvent<HTMLElement>, pet?: TopPet) {
    const { type, color, size } = pet ?? defaultPet;
    setEditor({
      open: true,
      id: pet?.id,
      draft: { type, color, size },
      trigger: event.currentTarget,
      origin: event.detail ? { x: event.pageX, y: event.pageY } : undefined,
    });
  }

  function change(fields: Partial<TopPetDraft>) {
    setEditor((current) =>
      current?.open
        ? { ...current, draft: { ...current.draft, ...fields } }
        : current,
    );
  }

  function remove() {
    if (!editor?.open || !editor.id) return;
    const row = editor.trigger.closest("li");
    const neighbor = row?.nextElementSibling ?? row?.previousElementSibling;
    const trigger =
      neighbor?.querySelector("button") ?? heading.current ?? editor.trigger;
    setEditor({ ...editor, open: false, trigger });
    removeTopPet(editor.id);
  }

  return (
    <>
      <section
        className="top-pet-settings"
        aria-labelledby="topPetSettingsTitle"
      >
        <div className="top-pet-settings-header" data-sidebar-motion-group="">
          <h3 id="topPetSettingsTitle" tabIndex={-1} ref={heading}>
            <svg className="ui-icon" aria-hidden="true">
              <use href="#icon-heart" />
            </svg>
            {text.title}
          </h3>
          <div className="top-pet-header-actions">
            <PetPreferenceButtons
              {...{ enabled, pointerThrow }}
              change={setTopPetPreferences}
            />
            <Button
              id="addTopPet"
              type="text"
              htmlType="button"
              className="hw-button ui-button icon-only"
              aria-label={text.add}
              aria-haspopup="dialog"
              aria-describedby={atLimit ? "topPetLimit" : undefined}
              data-hint-text={text.add}
              disabled={atLimit}
              onClick={(event) => start(event)}
            >
              <svg className="ui-icon" aria-hidden="true">
                <use href="#icon-add" />
              </svg>
            </Button>
          </div>
        </div>
        <ul className="top-pet-roster" aria-label={text.list}>
          {pets.map((pet) => {
            const name = petLabel(pet.type, language);
            const color = colorLabel(pet.color, language);
            const size = text[pet.size];
            const description = `${name} · ${color} · ${size}`;
            return (
              <li key={pet.id} data-sidebar-motion-group="">
                <PetPreview
                  key={`${pet.type}/${pet.color}`}
                  type={pet.type}
                  color={pet.color}
                />
                <span className="top-pet-name" title={name}>
                  {name}
                </span>
                <span className="top-pet-color" title={color}>
                  {color}
                </span>
                <span className="top-pet-size" title={size}>
                  {size}
                </span>
                <Button
                  color="default"
                  variant="filled"
                  size="small"
                  htmlType="button"
                  className="hw-button ui-button icon-only top-pet-edit"
                  aria-label={`${text.edit} ${description}`}
                  aria-haspopup="dialog"
                  data-hint-text={text.edit}
                  onClick={(event) => start(event, pet)}
                >
                  <svg className="ui-icon" aria-hidden="true">
                    <use href="#icon-edit" />
                  </svg>
                </Button>
              </li>
            );
          })}
        </ul>
        {!pets.length && (
          <p className="muted" data-sidebar-motion-group="">
            {text.empty}
          </p>
        )}
        {atLimit && (
          <p
            id="topPetLimit"
            className="muted"
            role="status"
            data-sidebar-motion-group=""
          >
            {limitText}
          </p>
        )}
      </section>
      <Modal
        open={open}
        getContainer={() =>
          heading.current?.closest<HTMLElement>("#sidebarContent") ??
          document.body
        }
        scrollLock={false}
        destroyOnHidden
        rootClassName="sidebar-modal-root"
        className="sidebar-modal top-pet-modal"
        {...sidebarModalMotion}
        mousePosition={resolveSidebarModalOrigin(editor?.origin)}
        modalRender={(content) => (
          <div
            id="topPetDialog"
            className="sidebar-modal-panel"
            ref={panel}
            inert={!open}
          >
            {content}
          </div>
        )}
        title={editor?.id ? text.editTitle : text.add}
        width="100%"
        closable={false}
        focusable={{ focusTriggerAfterClose: false }}
        mask={{ closable: true, blur: false }}
        onCancel={close}
        afterOpenChange={(visible) => {
          if (visible && open) {
            if (
              !panel.current?.contains(document.activeElement) ||
              document.activeElement ===
                panel.current?.querySelector(".ant-modal-container")
            )
              typeField.current?.focus();
          } else if (!visible && editor && !open) {
            const { trigger } = editor;
            if (
              !trigger.closest("[hidden]") &&
              trigger.isConnected &&
              (document.activeElement === document.body ||
                panel.current?.contains(document.activeElement))
            ) {
              (trigger.matches(":disabled") ? heading.current : trigger)?.focus(
                {
                  preventScroll: true,
                },
              );
            }
            setEditor(undefined);
          }
        }}
        footer={
          <div className="sidebar-modal-actions">
            {editor?.id && (
              <Btn
                id="removeTopPet"
                htmlType="button"
                variant="text"
                color="danger"
                size="middle"
                className="sidebar-modal-secondary-action"
                wrap
                onClick={remove}
              >
                {text.remove}
              </Btn>
            )}
            <div className="sidebar-modal-primary-actions">
              <Btn
                htmlType="button"
                type="default"
                size="middle"
                wrap
                onClick={close}
              >
                {text.cancel}
              </Btn>
              <Btn
                htmlType="submit"
                form="topPetForm"
                type="primary"
                size="middle"
                wrap
                disabled={fullWhileAdding}
              >
                {text.save}
              </Btn>
            </div>
          </div>
        }
      >
        {draft && (
          <form
            id="topPetForm"
            className="top-pet-form"
            onSubmit={(event) => {
              event.preventDefault();
              if (!open) return;
              if (editor?.id) editTopPet(editor.id, draft);
              else if (!addTopPet(draft)) return;
              close();
            }}
          >
            <div className="top-pet-editor-preview" aria-hidden="true">
              <PetPreview
                key={`${draft.type}/${draft.color}`}
                type={draft.type}
                color={draft.color}
                size={draft.size}
                playing={open}
              />
            </div>
            <Label
              className="top-pet-role-field"
              title={text.type}
              htmlFor="topPetType"
              labelId="topPetTypeLabel"
            >
              <Select<PetKind>
                id="topPetType"
                aria-labelledby="topPetTypeLabel"
                ref={typeField}
                disabled={!open}
                value={draft.type}
                options={kinds.map((value) => ({
                  value,
                  label: petLabel(value, language),
                }))}
                onChange={(type) => {
                  if (type) change({ type, color: catalog[type].colors[0] });
                }}
              />
            </Label>
            <Label
              title={text.color}
              htmlFor="topPetColor"
              labelId="topPetColorLabel"
            >
              <Select<string>
                id="topPetColor"
                aria-labelledby="topPetColorLabel"
                disabled={!open}
                value={draft.color}
                options={catalog[draft.type].colors.map((value) => ({
                  value,
                  label: colorLabel(value, language),
                }))}
                onChange={(color) => {
                  if (color !== undefined) change({ color });
                }}
              />
            </Label>
            <Label
              title={text.size}
              htmlFor="topPetSize"
              labelId="topPetSizeLabel"
            >
              <Select<PetSize>
                id="topPetSize"
                aria-labelledby="topPetSizeLabel"
                disabled={!open}
                value={draft.size}
                options={petSizes.map((value) => ({
                  value,
                  label: text[value],
                }))}
                onChange={(size) => {
                  if (size) change({ size });
                }}
              />
            </Label>
            {fullWhileAdding && <p role="status">{limitText}</p>}
          </form>
        )}
      </Modal>
    </>
  );
}

function PetPreferenceButtons({
  enabled,
  pointerThrow,
  change,
}: {
  enabled: boolean;
  pointerThrow: boolean;
  change(changes: { enabled?: boolean; pointerThrow?: boolean }): void;
}) {
  const { text } = usePetCopy();
  return (
    <>
      <Button
        id="toggleTopPets"
        type="text"
        htmlType="button"
        className="hw-button ui-button icon-only"
        aria-label={text.show}
        aria-pressed={enabled}
        data-hint-text={text.show}
        onClick={() => change({ enabled: !enabled })}
      >
        <svg className="ui-icon" aria-hidden="true">
          <use href={enabled ? "#icon-show" : "#icon-hide"} />
        </svg>
      </Button>
      <Button
        id="toggleTopPetPointerThrow"
        type="text"
        htmlType="button"
        className="hw-button ui-button icon-only"
        aria-label={text.pointer}
        aria-pressed={pointerThrow}
        data-hint-text={text.pointer}
        onClick={() => change({ pointerThrow: !pointerThrow })}
      >
        <svg className="ui-icon" aria-hidden="true">
          <use href={pointerThrow ? "#icon-sphere" : "#icon-sphere-off"} />
        </svg>
      </Button>
    </>
  );
}

function RanchShortcut() {
  const { text } = usePetCopy();
  const { save, failed } = useRanch();
  return (
    <section
      className="top-pet-settings"
      aria-labelledby="topPetSettingsTitle"
      data-sidebar-motion-group=""
    >
      <div className="top-pet-settings-header">
        <h3 id="topPetSettingsTitle" tabIndex={-1}>
          <svg className="ui-icon" aria-hidden="true">
            <use href="#icon-heart" />
          </svg>
          {text.title}
        </h3>
        <div className="top-pet-header-actions">
          {save && !failed && (
            <PetPreferenceButtons
              enabled={save.enabled}
              pointerThrow={save.pointerThrow}
              change={(changes) =>
                void runRanch({ kind: "preferences", changes })
              }
            />
          )}
          <Button
            id="openZooRanchSettings"
            onClick={() => void WorkTimeApp.ui.openZooRanch?.()}
          >
            {WorkTimeApp.i18n.t("games.zooRanch.open")}
          </Button>
        </div>
      </div>
    </section>
  );
}

export default function TopPetSettings() {
  const development = useDevelopmentEnabled();
  return development ? <RanchShortcut /> : <LegacyTopPetSettings />;
}
