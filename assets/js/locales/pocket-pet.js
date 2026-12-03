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
      "安装已获授权的素材 ZIP 后开始游戏。",
      "安裝已獲授權的素材 ZIP 後開始遊戲。",
      "Install an authorized asset ZIP to play.",
      "使用許諾のある素材 ZIP をインストールしてください。",
      "사용 허가를 받은 리소스 ZIP을 설치하세요.",
    ],
    chooseFolder: [
      "选择运行文件夹",
      "選擇執行資料夾",
      "Choose data folder",
      "データフォルダーを選択",
      "데이터 폴더 선택",
    ],
    authorizeFolder: [
      "重新授权文件夹",
      "重新授權資料夾",
      "Restore folder access",
      "フォルダーへのアクセスを再許可",
      "폴더 접근 다시 허용",
    ],
    importPack: [
      "导入素材包",
      "匯入素材包",
      "Import asset ZIP",
      "素材 ZIP を読み込む",
      "리소스 ZIP 가져오기",
    ],
    importingPack: [
      "正在校验并安装素材…",
      "正在驗證並安裝素材…",
      "Verifying and installing assets…",
      "素材を検証してインストール中…",
      "리소스를 확인하고 설치하는 중…",
    ],
    invalidPack: [
      "素材包不完整或版本不符，请选择口袋伙伴 1.15.3 素材 ZIP。",
      "素材包不完整或版本不符，請選擇口袋夥伴 1.15.3 素材 ZIP。",
      "The pack is incomplete or incompatible. Choose the Pocket Companion 1.15.3 asset ZIP.",
      "素材が不足しているか、バージョンが異なります。1.15.3 の素材 ZIP を選択してください。",
      "리소스가 누락되었거나 버전이 다릅니다. 1.15.3 리소스 ZIP을 선택하세요.",
    ],
    missingFiles: [
      "已安装的素材有缺失，请重新导入素材包。",
      "已安裝的素材有缺漏，請重新匯入素材包。",
      "Installed assets are missing. Import the ZIP again.",
      "インストール済みの素材が不足しています。ZIP を再度読み込んでください。",
      "설치된 리소스가 누락되었습니다. ZIP을 다시 가져오세요.",
    ],
    folderFailed: [
      "无法访问运行文件夹，请检查文件夹权限后重试。",
      "無法存取執行資料夾，請檢查資料夾權限後重試。",
      "Could not access the data folder. Check its permissions and try again.",
      "データフォルダーにアクセスできません。権限を確認して再試行してください。",
      "데이터 폴더에 접근할 수 없습니다. 권한을 확인하고 다시 시도하세요.",
    ],
    unsupportedFolder: [
      "此浏览器无法写入本地运行文件夹，请使用支持文件夹授权的浏览器。",
      "此瀏覽器無法寫入本機執行資料夾，請使用支援資料夾授權的瀏覽器。",
      "Use a browser that can grant access to a local data folder.",
      "ローカルフォルダーへのアクセスを許可できるブラウザーをお使いください。",
      "로컬 폴더 접근 권한을 지원하는 브라우저를 사용하세요.",
    ],
    importFailed: [
      "素材未能安装，请检查文件夹权限和可用空间后重试。",
      "素材未能安裝，請檢查資料夾權限和可用空間後重試。",
      "Assets could not be installed. Check folder access and free space, then try again.",
      "素材をインストールできません。権限と空き容量を確認して再試行してください。",
      "리소스를 설치할 수 없습니다. 폴더 권한과 여유 공간을 확인하고 다시 시도하세요.",
    ],
    diskSaveFailed: [
      "进度已保存在浏览器，暂未写入运行文件夹。",
      "進度已儲存在瀏覽器，暫未寫入執行資料夾。",
      "Progress is saved in your browser. The folder copy could not be updated.",
      "進行状況はブラウザーに保存済みです。フォルダーへの保存はできませんでした。",
      "진행 상황은 브라우저에 저장되었습니다. 폴더에 저장하지 못했습니다.",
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
