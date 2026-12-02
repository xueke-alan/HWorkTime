"use strict";
(() => {
  const keys = [
    "title",
    "application",
    "download",
    "remove",
    "ready",
    "loading",
    "downloading",
    "failed",
    "unavailable",
    "retry",
  ];
  const labels = {
    "zh-CN": [
      "离线应用",
      "应用",
      "下载离线资源",
      "移除离线资源",
      "应用资源可离线使用",
      "正在检查离线资源…",
      "正在下载并校验资源…",
      "离线资源操作失败，请重试。",
      "请从支持离线的站点打开此功能。",
      "重试",
    ],
    "zh-TW": [
      "離線應用程式",
      "應用程式",
      "下載離線資源",
      "移除離線資源",
      "應用程式資源可離線使用",
      "正在檢查離線資源…",
      "正在下載並驗證資源…",
      "離線資源操作失敗，請重試。",
      "請從支援離線的網站開啟此功能。",
      "重試",
    ],
    "zh-HK": [
      "離線應用程式",
      "應用程式",
      "下載離線資源",
      "移除離線資源",
      "應用程式資源可離線使用",
      "正在檢查離線資源…",
      "正在下載並驗證資源…",
      "離線資源操作失敗，請重試。",
      "請從支援離線的網站開啟此功能。",
      "重試",
    ],
    en: [
      "Offline apps",
      "App",
      "Download for offline use",
      "Remove offline assets",
      "App assets ready for offline use",
      "Checking offline assets…",
      "Downloading and verifying assets…",
      "The offline operation failed. Try again.",
      "Open this feature on a site that supports offline use.",
      "Retry",
    ],
    ja: [
      "オフラインアプリ",
      "アプリ",
      "オフライン用にダウンロード",
      "オフラインデータを削除",
      "アプリデータをオフラインで利用できます",
      "オフラインデータを確認中…",
      "ダウンロードして検証中…",
      "処理に失敗しました。もう一度お試しください。",
      "オフライン対応のサイトで開いてください。",
      "再試行",
    ],
    ko: [
      "오프라인 앱",
      "앱",
      "오프라인용 다운로드",
      "오프라인 리소스 삭제",
      "앱 리소스를 오프라인에서 사용할 수 있습니다",
      "오프라인 리소스를 확인하는 중…",
      "리소스를 다운로드하고 확인하는 중…",
      "오프라인 작업에 실패했습니다. 다시 시도하세요.",
      "오프라인을 지원하는 사이트에서 이 기능을 여세요.",
      "다시 시도",
    ],
  };
  const kitchenNames = [
    "Emoji Kitchen 素材库",
    "Emoji Kitchen 素材庫",
    "Emoji Kitchen 素材庫",
    "Emoji Kitchen artwork",
    "Emoji Kitchen 素材集",
    "Emoji Kitchen 그림 라이브러리",
  ];
  Object.keys(labels).forEach((language, i) => {
    WorkTimeApp.data.locales[language]["offline.emojiKitchen"] =
      kitchenNames[i];
  });
  for (const [language, copy] of Object.entries(labels))
    keys.forEach((key, index) => {
      WorkTimeApp.data.locales[language]["offline." + key] = copy[index];
    });
})();
