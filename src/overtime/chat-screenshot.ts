import type { OcrResultItem } from "@paddleocr/paddleocr-js";

const date = String.raw`(?:\d{4}\s*[-/.]\s*\d{1,2}\s*[-/.]\s*\d{1,2}|\d{4}\s*年\s*\d{1,2}\s*月\s*\d{1,2}\s*日)`;
const time = String.raw`(?:[01]?\d|2[0-3])\s*:\s*[0-5]\d(?:\s*:\s*[0-5]\d)?`;
const timestamp = String.raw`(?:${date}\s*T?\s*${time})`;
const nameLabel = String.raw`姓名\s*:\s*`;
const employeeLabel = String.raw`工[号號]\s*:\s*`;
const nameValue = String.raw`[\p{Script=Han}]{2,4}`;
const employeeValue = String.raw`[a-z]{0,3}\d{4,12}`;
const name = `(?:${nameLabel})?${nameValue}`;
const employee = `(?:${employeeLabel})?${employeeValue}`;
const separator = String.raw`[\s()[\],|·-]*`;
const identity = String.raw`${name}${separator}${employee}`;
const sender = `(?:${identity}\\)?|${nameLabel}${nameValue}|${employeeLabel}${employeeValue})`;
const dateLine = new RegExp(`^${timestamp}$`, "i");
const nameLine = new RegExp(`^${name}$`, "u");
const employeeLine = new RegExp(`^${employee}$`, "i");
const identityLine = new RegExp(`^${identity}\\)?$`, "iu");
const headerLine = new RegExp(
  `^(?:${sender}${separator}${timestamp}|${timestamp}${separator}${sender})$`,
  "iu",
);
const replies = new Set([
  "好",
  "好的",
  "嗯",
  "嗯嗯",
  "ok",
  "收到",
  "了解",
  "明白",
  "知道了",
]);

function lineKind(text: string) {
  if (headerLine.test(text)) return "header";
  if (dateLine.test(text)) return "time";
  if (identityLine.test(text)) return "identity";
  if (replies.has(text.replace(/^[\s\p{P}]+|[\s\p{P}]+$/gu, "").toLowerCase()))
    return "reply";
  if (nameLine.test(text)) return "name";
  if (employeeLine.test(text)) return "employee";
  return "body";
}

function readLine({ text, poly }: Pick<OcrResultItem, "text" | "poly">) {
  const trimmed = text.trim();
  const normalized = trimmed.normalize("NFKC");
  const bounds = poly.length
    ? {
        left: Math.min(...poly.map(([x]) => x)),
        right: Math.max(...poly.map(([x]) => x)),
        top: Math.min(...poly.map(([, y]) => y)),
        bottom: Math.max(...poly.map(([, y]) => y)),
      }
    : null;
  const box =
    bounds && bounds.bottom > bounds.top && bounds.right > bounds.left
      ? bounds
      : null;
  return {
    text: trimmed,
    box,
    kind: lineKind(normalized),
    labeled: /^(?:姓名|工[号號])\s*:/.test(normalized),
  };
}

type Line = ReturnType<typeof readLine>;
type Box = NonNullable<Line["box"]>;
const centerY = (box: Box) => (box.top + box.bottom) / 2;
const lineHeight = (a: Box, b: Box) =>
  Math.min(a.bottom - a.top, b.bottom - b.top);
const sameRow = (a: Box, b: Box) =>
  Math.abs(centerY(a) - centerY(b)) <= lineHeight(a, b) * 0.45;

function linesTouch(a: Box, b: Box, sameRowGap: number, wrapGap: number) {
  const height = lineHeight(a, b);
  if (sameRow(a, b))
    return (
      Math.max(a.left, b.left) - Math.min(a.right, b.right) <=
      height * sameRowGap
    );
  const aligned =
    Math.min(Math.abs(a.left - b.left), Math.abs(a.right - b.right)) <=
    height * 0.65;
  const gap = Math.max(a.top, b.top) - Math.min(a.bottom, b.bottom);
  return aligned && gap <= height * wrapGap;
}

function nearbyIdentity(lines: Line[], index: number, step: number) {
  const nearby: Line[] = [];
  let previous = lines[index];
  for (let offset = 1; offset <= 2; offset++) {
    const next = lines[index + offset * step];
    if (
      !next?.box ||
      !previous.box ||
      !linesTouch(previous.box, next.box, 1.75, 0.8)
    )
      break;
    if (
      next.kind !== "identity" &&
      next.kind !== "name" &&
      next.kind !== "employee"
    )
      break;
    nearby.push(next);
    previous = next;
  }
  return nearby;
}

function senderParts(lines: Line[], index: number) {
  const before = nearbyIdentity(lines, index, -1);
  const after = nearbyIdentity(lines, index, 1);
  // Form the shortest matching group immediately next to the timestamp.
  for (const group of [before, after, [before[0], after[0]]]) {
    const [first, second] = group;
    if (!first) continue;
    if (first.kind === "identity") return [first];
    if (second && first.kind !== second.kind && second.kind !== "identity")
      return [first, second];
  }
  const labeled = [before[0], after[0]].find((line) => line?.labeled);
  return labeled ? [labeled] : [];
}

export function filterChatScreenshot(
  items: readonly Pick<OcrResultItem, "text" | "poly">[],
) {
  const lines = items.map(readLine).filter(({ text }) => text);
  // PaddleOCR returns top-to-bottom order. Align boxes on the same visual row left-to-right.
  for (let start = 0; start < lines.length;) {
    let end = start + 1;
    const first = lines[start].box;
    while (first && lines[end]?.box && sameRow(first, lines[end].box!)) end++;
    if (end > start + 1) {
      const row = lines
        .slice(start, end)
        .sort((a, b) => a.box!.left - b.box!.left);
      lines.splice(start, row.length, ...row);
    }
    start = end;
  }

  const removed = new Set(lines.filter(({ kind }) => kind === "header"));
  lines.forEach((line, index) => {
    if (line.kind !== "time") return;
    const identity = senderParts(lines, index);
    if (identity.length === 0) return;
    removed.add(line);
    identity.forEach((part) => removed.add(part));
  });

  const headerLines = new Set(removed);
  lines.forEach((line, index) => {
    if (
      headerLines.has(line) ||
      !line.box ||
      (line.kind !== "reply" && !(line.kind === "time" && headerLines.size))
    )
      return;
    const attachedToText = [lines[index - 1], lines[index + 1]].some(
      (neighbor) =>
        neighbor?.box &&
        !headerLines.has(neighbor) &&
        neighbor.kind !== "reply" &&
        linesTouch(line.box!, neighbor.box, 1.25, 0.55),
    );
    if (!attachedToText) removed.add(line);
  });

  // Text coordinates only approximate bubble boundaries. Keep separate messages
  // when a header intervenes, geometry is missing, or spacing/alignment changes.
  const bubbles: string[] = [];
  let previous: Line | undefined;
  for (const line of lines) {
    if (removed.has(line)) {
      previous = undefined;
      continue;
    }
    const a = previous?.box;
    const b = line.box;
    const touching =
      a &&
      b &&
      Math.max(a.bottom - a.top, b.bottom - b.top) <= lineHeight(a, b) * 1.5 &&
      linesTouch(a, b, 1.25, 0.6);
    if (touching) {
      const last = bubbles.length - 1;
      // Preserve word boundaries in Latin text, while Chinese wraps join directly.
      const space =
        /[a-z0-9]$/i.test(bubbles[last]) && /^[a-z0-9]/i.test(line.text);
      bubbles[last] += (space ? " " : "") + line.text.replace(/[\r\n]+/g, "");
    } else {
      bubbles.push(line.text.replace(/[\r\n]+/g, ""));
    }
    previous = line;
  }
  return {
    text: bubbles.join("\n"),
    filtered: removed.size > 0,
  };
}
