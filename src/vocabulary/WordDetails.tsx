import Button from "antd/es/button";
import Tabs, { type TabsProps, type TabsRef } from "antd/es/tabs";
import { useRef, useState } from "react";
import { MoreIcon } from "../tabler-icons";

const t = (key: string) => WorkTimeApp.i18n.t("vocabulary." + key);
interface AudioReference {
  offset: number;
  size: number;
  sha256: string;
}
type ExampleAudio = Partial<Record<"uk" | "us", AudioReference>>;
interface Example {
  en: string;
  zh: string;
  audio?: ExampleAudio;
}
interface FormationPart {
  form: string;
  surface: string;
  role: "prefix" | "root" | "base" | "suffix";
  zh?: string;
}
interface Formation {
  parts: FormationPart[];
  sources: Record<string, string[]>;
}
interface LocalDetails {
  senses?: { pos: string; en: string; zh: string; examples: Example[] }[];
  forms?: string[];
  collocations?: string[];
  idioms?: string[];
  phrasalVerbs?: string[];
  family?: string[];
  derived?: string[];
  morphology?: string[];
  wordFormation?: Formation;
  wordFormationReference?: Formation;
}

function WordFormation({
  parts,
  sources,
  reference,
}: Formation & {
  reference: boolean;
}) {
  const sourceNames = Object.keys(sources);
  return (
    <section className="vocabulary-formation">
      {reference && (
        <p className="vocabulary-muted">
          {WorkTimeApp.i18n.t(
            sourceNames.length > 1
              ? "vocabulary.formationGlossPending"
              : "vocabulary.formationReference",
            { sources: sourceNames.join(" · ") },
          )}
        </p>
      )}
      <p className="vocabulary-formation-word" lang="en">
        {parts.map((part, i) => (
          <span data-role={part.role} key={i}>
            {part.surface}
          </span>
        ))}
      </p>
      <dl className="vocabulary-formation-cards">
        {parts.map(({ form, role, zh }, i) => (
          <div data-role={role} key={i}>
            <dt lang="en">
              {role === "suffix" && "-"}
              {form}
              {role === "prefix" && "-"}
            </dt>
            <dd>
              <small>{t("morphologyRole." + role)}</small>
              {zh && <span lang="zh-CN">{zh}</span>}
            </dd>
          </div>
        ))}
      </dl>
      {parts.map(({ form, surface }, i) => {
        const suffix = parts[i + 1];
        if (surface.toLowerCase() === form) return null;
        const dropsE =
          form === surface.toLowerCase() + "e" && suffix?.role === "suffix";
        return (
          <p className="vocabulary-muted" key={i}>
            {WorkTimeApp.i18n.t(
              dropsE
                ? "vocabulary.formationDropE"
                : "vocabulary.formationSpelling",
              {
                form,
                surface,
                suffix: suffix?.form || "",
              },
            )}
          </p>
        );
      })}
    </section>
  );
}
type Speak = (sentence: string, audio: ExampleAudio) => void;
function ExampleSentence({
  example,
  word,
  accent,
  disabled,
  speak,
}: {
  example: Example;
  word: string;
  accent: string;
  disabled: boolean;
  speak?: Speak;
}) {
  const index = example.en.toLowerCase().indexOf(word.toLowerCase());
  const audio = example.audio;
  return (
    <div className="vocabulary-example">
      <p>
        {speak && audio && audio[accent === "uk" ? "uk" : "us"] && (
          <Button
            type="text"
            className="vocabulary-example-play"
            aria-label={t("play") + " · " + example.en}
            disabled={disabled}
            onClick={() => speak(example.en, audio)}
          >
            <svg className="ui-icon" aria-hidden="true">
              <use href="#icon-text-to-speech" />
            </svg>
          </Button>
        )}
        {index < 0 ? (
          example.en
        ) : (
          <>
            {example.en.slice(0, index)}
            <mark>{example.en.slice(index, index + word.length)}</mark>
            {example.en.slice(index + word.length)}
          </>
        )}
      </p>
      <p className="vocabulary-example-translation">{example.zh}</p>
    </div>
  );
}

export interface DetailsProps {
  entry: { id: string; word: string; kind?: "word" | "phrase" };
  local?: LocalDetails;
  accent: string;
  disabled: boolean;
  speak?: Speak;
  selectedTab?: string;
  onSelectTab: (key: string) => void;
}
export function WordDetails({
  entry,
  local,
  accent,
  disabled,
  speak,
  selectedTab,
  onSelectTab,
}: DetailsProps) {
  const tabs = useRef<TabsRef>(null);
  const senses = local?.senses || [];
  const items: NonNullable<TabsProps["items"]> = [];
  if (senses.length) {
    items.push({
      key: "dictionarySenses",
      label: t("dictionarySenses"),
      children: (
        <ol className="vocabulary-dictionary-senses">
          {senses.map(({ en, zh, pos, examples }, index) => (
            <li key={index}>
              {pos && <small>{pos}</small>}
              <p lang="en">{en}</p>
              <p>{zh}</p>
              {examples.map((example, exampleIndex) => (
                <ExampleSentence
                  key={exampleIndex}
                  word={entry.word}
                  {...{ example, accent, disabled, speak }}
                />
              ))}
            </li>
          ))}
        </ol>
      ),
    });
  }
  const verifiedFormation = local?.wordFormation;
  const formation = verifiedFormation ?? local?.wordFormationReference;
  const formationItem = {
    key: "wordFormation",
    label: t("wordFormation"),
    children: formation?.parts.length ? (
      <WordFormation {...formation} reference={!verifiedFormation} />
    ) : (
      <p className="vocabulary-muted">{t("morphologyUnavailable")}</p>
    ),
  };
  if (entry.kind !== "phrase" && formation) items.push(formationItem);
  if (local?.forms?.length) {
    items.push({
      key: "forms",
      label: t("forms"),
      children: local.forms.map((value) => <p key={value}>{value}</p>),
    });
  }
  const collocationGroups = [
    ["dictionaryCollocations", local?.collocations],
    ["dictionaryIdioms", local?.idioms],
    ["dictionaryPhrasalVerbs", local?.phrasalVerbs],
  ] as const;
  const collocationSections = collocationGroups.flatMap(([title, values]) =>
    values?.length
      ? [
          <section key={title} className="vocabulary-collocation-group">
            <h4>{t(title)}</h4>
            <p lang="en">{values.join(" · ")}</p>
          </section>,
        ]
      : [],
  );
  if (collocationSections.length) {
    items.push({
      key: "dictionaryCollocations",
      label: t("dictionaryCollocations"),
      children: collocationSections,
    });
  }
  const fields = [
    ["dictionaryFamily", local?.family],
    ["dictionaryDerived", local?.derived],
    ["morphologyMemory", local?.morphology],
  ] as const;
  for (const [title, values] of fields) {
    if (!values?.length) continue;
    items.push({
      key: title,
      label: t(title),
      children: <p lang="en">{values.join(" · ")}</p>,
    });
  }
  if (entry.kind !== "phrase" && !formation) items.push(formationItem);
  if (!items.length) return null;
  const activeKey =
    items.find(({ key }) => key === selectedTab)?.key ?? items[0].key;
  return (
    <Tabs
      ref={tabs}
      className="vocabulary-detail-tabs"
      classNames={{
        header: "vocabulary-detail-tab-list",
        content: "vocabulary-detail-pane",
        popup: { root: "vocabulary-detail-tabs-popup" },
      }}
      size="small"
      tabPlacement="top"
      tabBarGutter={16}
      destroyOnHidden
      more={{ trigger: ["click"] }}
      moreIcon={
        <MoreIcon
          size="1em"
          role="img"
          aria-hidden={false}
          aria-label={t("more")}
        />
      }
      locale={{ dropdownAriaLabel: t("more") }}
      items={items}
      activeKey={activeKey}
      onChange={(key) => {
        onSelectTab(key);
        const page = tabs.current?.nativeElement?.closest(".vocabulary-page");
        if (page) page.scrollTop = 0;
      }}
    />
  );
}
interface Review {
  at: string;
  grade: number;
  mode: string;
}
export interface History {
  logs: Review[];
  summary: string;
  due: { mode: string; status: string; overdue: boolean }[];
  dateTitle: (at: string) => string;
  dayNumber: (at: string) => number;
}
export function MemoryHistory({
  logs,
  summary,
  due,
  dateTitle,
  dayNumber,
}: History) {
  const [count, setCount] = useState(24);
  const list = useRef<HTMLOListElement>(null);
  const ratings = ["forgotten", "uncertain", "recognized", "easy"];
  const showMode = logs.some((log) => log.mode !== logs[0].mode);
  return (
    <section className="vocabulary-detail-section">
      <h4>{t("memoryHistory")}</h4>
      <div className="vocabulary-memory-history">
        {logs.length ? (
          <>
            <p>{summary}</p>
            <Button
              hidden={count >= logs.length}
              className="vocabulary-memory-earlier"
              onClick={() => {
                setCount(count + 24);
                if (count + 24 >= logs.length) list.current?.focus();
              }}
            >
              {t("memoryHistoryEarlier")}
            </Button>
            <ol
              className="vocabulary-memory-events"
              role="list"
              ref={list}
              tabIndex={-1}
            >
              {logs.slice(-count).map(({ at, grade, mode }, index) => (
                <li
                  key={logs.length - Math.min(count, logs.length) + index}
                  data-rating={ratings[grade - 1]}
                >
                  <time dateTime={at} data-hint-text={dateTitle(at)}>
                    D{dayNumber(at)}
                  </time>{" "}
                  · {t(ratings[grade - 1])}
                  {showMode && " · " + t(mode)}
                </li>
              ))}
            </ol>
          </>
        ) : (
          <p className="vocabulary-muted">{t("memoryHistoryEmpty")}</p>
        )}
        {due.map((item) => (
          <p
            key={item.mode}
            className="vocabulary-muted vocabulary-memory-due"
            data-overdue={item.overdue || undefined}
          >
            {t(item.mode)} · {item.status}
          </p>
        ))}
      </div>
    </section>
  );
}
