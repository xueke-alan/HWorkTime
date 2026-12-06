import { useLanguage } from "../../ApplicationTheme";

const en = {
  move: "Jump to the other side",
  manage: "Manage top pets",
};
const zh = {
  move: "跳到另一栏",
  manage: "管理顶部宠物",
};
const traditional = {
  move: "跳到另一欄",
  manage: "管理頂部寵物",
};
const ja = {
  move: "反対側にジャンプ",
  manage: "ペットを管理",
};
const ko = {
  move: "반대편으로 점프",
  manage: "상단 반려동물 관리",
};

export function usePetCopy() {
  const language = useLanguage();
  const copies: Record<string, typeof en> = {
    en,
    "zh-CN": zh,
    "zh-TW": traditional,
    "zh-HK": traditional,
    ja,
    ko,
  };
  return { text: copies[language] ?? en, language };
}
