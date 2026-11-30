import Button from "antd/es/button";

const t = (key: string, values?: Record<string, string>) =>
  WorkTimeApp.i18n.t("vocabulary." + key, values);

export interface Gloss {
  en: string;
  zh?: string;
}

export interface WordPart {
  text: string;
  kind: "prefix" | "root" | "suffix";
  lemma?: string;
  gloss?: Gloss;
}

export interface Morphology {
  parts: WordPart[];
  meaning?: Gloss;
}

export interface RelatedGroup {
  id: string;
  root: string;
  words: { id: string; word: string }[];
}

export interface MorphologyDetailsProps {
  morphology?: Morphology;
  related: RelatedGroup[];
  disabled: boolean;
  open: (id: string, group: string) => void;
}

function glossText(gloss: Gloss) {
  return WorkTimeApp.i18n.language.startsWith("zh")
    ? gloss.zh || gloss.en
    : gloss.en;
}

function partLabel(part: WordPart) {
  const spelling = part.lemma || part.text;
  if (part.kind === "prefix") return spelling + "-";
  if (part.kind === "suffix") return "-" + spelling;
  return spelling;
}

export function MorphologyDetails({
  morphology,
  related,
  disabled,
  open,
}: MorphologyDetailsProps) {
  const parts = morphology?.parts;
  const hints = parts?.flatMap((part) =>
    part.gloss
      ? [
          t("morphologyPartHint", {
            part: partLabel(part),
            gloss: glossText(part.gloss),
          }),
        ]
      : [],
  );
  const mnemonic =
    morphology?.meaning &&
    hints &&
    hints.length > 1 &&
    hints.length === parts?.length
      ? t("morphologyMnemonic", {
          parts: new Intl.ListFormat(WorkTimeApp.i18n.language).format(hints),
          meaning: glossText(morphology.meaning),
        })
      : undefined;
  return (
    <section className="vocabulary-detail-section vocabulary-morphology">
      <h4>{t("morphologyMemory")}</h4>
      {parts?.length ? (
        <dl className="vocabulary-morphology-parts">
          {parts.map((part, index) => (
            <div key={index}>
              <dt>
                {part.lemma && <span lang="en">{part.text} →</span>}
                <b lang="en">{partLabel(part)}</b>
                <span>{t(`morphologyRole.${part.kind}`)}</span>
              </dt>
              <dd>
                {part.gloss ? glossText(part.gloss) : t("morphologyNoGloss")}
              </dd>
            </div>
          ))}
        </dl>
      ) : (
        <p className="vocabulary-muted">{t("morphologyUnavailable")}</p>
      )}
      {mnemonic && <p>{mnemonic}</p>}
      {related.map(({ id, root, words }) => (
        <div key={id} className="vocabulary-morphology-related">
          <h5>{t("morphologyRelated", { root })}</h5>
          <ul role="list">
            {words.map(({ id: wordId, word }) => (
              <li key={wordId}>
                <Button
                  type="text"
                  lang="en"
                  data-related-word={wordId}
                  data-root={id}
                  disabled={disabled}
                  onClick={() => open(wordId, id)}
                >
                  {word}
                </Button>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}
