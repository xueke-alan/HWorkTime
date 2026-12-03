"use strict";
(() => {
  // Columns: simplified Chinese, traditional Chinese, English, Japanese, Korean.
  const labels = {
    shortcut: [
      "口袋宝贝",
      "口袋寶貝",
      "Pocket Pet",
      "ポケットペット",
      "포켓 펫",
    ],
    name: [
      "口袋伙伴",
      "口袋夥伴",
      "Pocket Companion",
      "ポケットのともだち",
      "포켓 친구",
    ],
    description: [
      "从宠物蛋开始，探索学校、游戏中心和冒险地点",
      "從寵物蛋開始，探索學校、遊戲中心和冒險地點",
      "Raise a pet and explore school, arcade games and adventures",
      "たまごから育てて、学校やゲームセンター、冒険へ",
      "알에서 키워 학교와 오락실을 방문하고 모험을 떠나세요",
    ],
    back: ["返回列表", "返回列表", "Back to games", "一覧に戻る", "목록으로"],
    retry: ["重试", "重試", "Retry", "再試行", "다시 시도"],
    pin: [
      "固定到功能标签",
      "固定到功能標籤",
      "Pin to tabs",
      "タブに固定",
      "탭에 고정",
    ],
    unpin: [
      "取消固定快捷入口",
      "取消固定快捷入口",
      "Unpin from tabs",
      "タブの固定を解除",
      "탭 고정 해제",
    ],
    returnToGames: [
      "返回游戏列表",
      "返回遊戲列表",
      "Back to games",
      "ゲーム一覧に戻る",
      "게임 목록으로 돌아가기",
    ],
    loading: [
      "正在打开口袋伙伴…",
      "正在開啟口袋夥伴…",
      "Opening Pocket Companion…",
      "ポケットのともだちを起動中…",
      "포켓 친구를 여는 중…",
    ],
    unavailable: [
      "原版美术和音效正在等待授权，游戏暂未开放。",
      "原版美術和音效正在等待授權，遊戲暫未開放。",
      "The game is unavailable while artwork and audio permissions are pending.",
      "イラストと音声の使用許諾を確認中のため、現在は遊べません。",
      "그림과 음향의 사용 허가를 기다리고 있어 아직 플레이할 수 없습니다.",
    ],
    loadError: [
      "游戏文件未能加载：{file}",
      "遊戲檔案未能載入：{file}",
      "Could not load game file: {file}",
      "ゲームファイルを読み込めませんでした：{file}",
      "게임 파일을 불러오지 못했습니다: {file}",
    ],
    invalidSave: [
      "存档格式异常，已保留原始进度。",
      "存檔格式異常，已保留原始進度。",
      "The save could not be read. Your original progress was kept.",
      "セーブデータを読み込めませんでした。元のデータは保持されています。",
      "저장 데이터를 읽을 수 없습니다. 기존 진행 상황은 보존했습니다.",
    ],
    saveConflict: [
      "存档已由其他窗口更新，请重新打开游戏。",
      "存檔已由其他視窗更新，請重新開啟遊戲。",
      "Another window updated your save. Reopen the game to continue.",
      "別のウィンドウでセーブデータが更新されました。ゲームを開き直してください。",
      "다른 창에서 저장 데이터를 업데이트했습니다. 게임을 다시 열어 주세요.",
    ],
    saveFailed: [
      "游戏进度无法保存。",
      "遊戲進度無法儲存。",
      "Could not save your progress.",
      "進行状況を保存できませんでした。",
      "진행 상황을 저장하지 못했습니다.",
    ],
  };
  for (const [language, index] of Object.entries({
    "zh-CN": 0,
    "zh-TW": 1,
    "zh-HK": 1,
    en: 2,
    ja: 3,
    ko: 4,
  })) {
    for (const [key, values] of Object.entries(labels))
      WorkTimeApp.data.locales[language]["games.pocketPet." + key] =
        values[index];
  }
})();
