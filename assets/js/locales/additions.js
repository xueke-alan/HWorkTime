"use strict";
(() => {
  const messages = {
    NameRequired: [
      "填写后使用联机功能",
      "填寫後使用連線功能",
      "Enter a name to use online features",
      "名前を入力してオンライン機能を使う",
      "이름을 입력하면 온라인 기능을 사용할 수 있습니다",
    ],
    AddLocation: [
      "添加共享位置",
      "新增網路共享位置",
      "Add network share location",
      "ネットワーク共有の場所を追加",
      "네트워크 공유 위치 추가",
    ],
    AddShared: [
      "添加他人的网络共享",
      "添加他人的網路共享",
      "Add a network share",
      "他のユーザーの共有を追加",
      "다른 사용자의 네트워크 공유 추가",
    ],
    AuthorizeStep: [
      "授权访问",
      "授權存取",
      "Grant access",
      "アクセス許可",
      "접근 허용",
    ],
    AuthorizeGranted: [
      "已获得授权",
      "已取得授權",
      "Access granted",
      "アクセス許可済み",
      "접근 허용됨",
    ],
    AuthorizeGrantedNamed: [
      "已获得授权：{name}",
      "已取得授權：{name}",
      "Access granted: {name}",
      "アクセス許可済み：{name}",
      "접근 허용됨: {name}",
    ],
    AuthorizeShared: [
      "授权访问该网络共享",
      "授權存取此網路共享",
      "Grant access to the share",
      "ネットワーク共有へのアクセスを許可",
      "네트워크 공유 접근 허용",
    ],
    Back: ["上一步", "上一步", "Back", "戻る", "이전"],
    Next: ["下一步", "下一步", "Next", "次へ", "다음"],
    Finish: ["完成", "完成", "Finish", "完了", "완료"],
    NoteStep: ["备注", "備註", "Note", "メモ", "메모"],
    Note: [
      "可选：为该网络共享位置备注",
      "選填：為此網路共享位置加上備註",
      "Optional: Add a note for this network share",
      "任意：このネットワーク共有にメモを追加",
      "선택 사항: 이 네트워크 공유 위치에 메모 추가",
    ],
    Name: [
      "为网络共享命名",
      "為網路共享命名",
      "Name the share",
      "共有の名前を設定",
      "공유 이름 지정",
    ],
    ShareName: [
      "共享名称：{name}",
      "共享名稱：{name}",
      "Share name: {name}",
      "共有名：{name}",
      "공유 이름: {name}",
    ],
    TargetAddress: [
      "IP地址：{address}",
      "IP 位址：{address}",
      "IP address: {address}",
      "IPアドレス：{address}",
      "IP 주소: {address}",
    ],
    Edit: ["编辑", "編輯", "Edit", "編集", "편집"],
    Confirm: ["确认", "確認", "Confirm", "確定", "확인"],
    RemovePrompt: [
      "确认移除「{name}」？",
      "確認移除「{name}」？",
      "Remove “{name}”?",
      "「{name}」を削除しますか？",
      "‘{name}’을(를) 제거할까요?",
    ],
    Path: [
      "网络路径",
      "網路路徑",
      "Network path",
      "ネットワークパス",
      "네트워크 경로",
    ],
    SaveFailed: [
      "无法保存网络共享，请重试。",
      "無法儲存網路共享，請重試。",
      "Could not save the network share. Try again.",
      "共有を保存できませんでした。再試行してください。",
      "네트워크 공유를 저장할 수 없습니다. 다시 시도하세요.",
    ],
    NicknamePublishFailed: [
      "昵称已保存，但无法更新共享中的名称。请重试。",
      "暱稱已儲存，但無法更新共享中的名稱。請重試。",
      "Nickname saved. The shared name could not be updated. Try again.",
      "ニックネームは保存されました。共有名の更新は再試行してください。",
      "닉네임을 저장했습니다. 공유 이름을 업데이트하려면 다시 시도하세요.",
    ],
    Connect: [
      "连接 {address}",
      "連線至 {address}",
      "Connect to {address}",
      "{address} に接続",
      "{address}에 연결",
    ],
    PickerReady: [
      "temp 已准备好，再点一次连接即可打开选择器。",
      "temp 已準備好，再點一次連線即可開啟選擇器。",
      "temp is ready. Click Connect again to open the picker.",
      "temp の準備ができました。もう一度接続を押してください。",
      "temp가 준비되었습니다. 연결을 다시 눌러 선택기를 여세요.",
    ],
    TempUnavailable: [
      "无法写入运行目录的 temp。再点一次连接即可手动选择共享文件夹。",
      "無法寫入執行目錄的 temp。再點一次連線即可手動選擇共享資料夾。",
      "Could not write to the runtime temp folder. Click Connect again to select the shared folder manually.",
      "実行フォルダーの temp に書き込めません。もう一度接続を押して共有フォルダーを選択してください。",
      "실행 폴더의 temp에 쓸 수 없습니다. 연결을 다시 눌러 공유 폴더를 직접 선택하세요.",
    ],
    StatusChecking: ["检查中", "檢查中", "Checking", "確認中", "확인 중"],
    StatusAvailable: ["可用", "可用", "Available", "利用可能", "사용 가능"],
    StatusPaused: ["已暂停", "已暫停", "Paused", "一時停止中", "일시 중지됨"],
    StatusGuestsPaused: [
      "暂停访问",
      "暫停存取",
      "Access paused",
      "アクセスを一時停止中",
      "접근 일시 중지",
    ],
    StatusPermission: [
      "需重新授权",
      "需重新授權",
      "Access required",
      "再許可が必要",
      "접근 권한 필요",
    ],
    StatusUnavailable: [
      "暂不可用",
      "暫不可用",
      "Unavailable",
      "利用不可",
      "사용 불가",
    ],
    StatusSetup: [
      "待设置",
      "待設定",
      "Setup needed",
      "設定が必要",
      "설정 필요",
    ],
    Own: [
      "我的网络共享",
      "我的網路共享",
      "My network share",
      "自分のネットワーク共有",
      "내 네트워크 공유",
    ],
    Pause: [
      "暂停访客",
      "暫停訪客",
      "Pause guests",
      "ゲストを一時停止",
      "게스트 일시 중지",
    ],
    HostFailed: [
      "无法准备本机服务器，请确认运行目录可读写。",
      "無法準備本機伺服器，請確認執行目錄可讀寫。",
      "Could not prepare this server. Check write access to the runtime folder.",
      "サーバーを準備できません。実行フォルダーの書き込み権限を確認してください。",
      "서버를 준비할 수 없습니다. 실행 폴더의 쓰기 권한을 확인하세요.",
    ],
    NeedsFolder: [
      "授权运行目录后会自动准备服务器。",
      "授權執行目錄後會自動準備伺服器。",
      "Grant access to the runtime folder to prepare your server.",
      "実行フォルダーを許可するとサーバーが準備されます。",
      "실행 폴더 접근을 허용하면 서버가 준비됩니다.",
    ],
    Retry: ["重试", "重試", "Retry", "再試行", "다시 시도"],
    AddressStep: [
      "IPv4地址",
      "IPv4 位址",
      "IPv4 address",
      "IPv4 アドレス",
      "IPv4 주소",
    ],
    Address: [
      "共享文件夹IPv4地址",
      "共享資料夾 IPv4 位址",
      "Shared folder IPv4 address",
      "共有フォルダーの IPv4 アドレス",
      "공유 폴더 IPv4 주소",
    ],
    Add: [
      "添加服务器",
      "新增伺服器",
      "Add server",
      "サーバーを追加",
      "서버 추가",
    ],
    InvalidAddress: [
      "请输入四段 IPv4 地址，例如 192.168.1.20。",
      "請輸入四段 IPv4 位址，例如 192.168.1.20。",
      "Enter a four-part IPv4 address such as 192.168.1.20.",
      "192.168.1.20 のような IPv4 アドレスを入力してください。",
      "192.168.1.20처럼 네 부분으로 된 IPv4 주소를 입력하세요.",
    ],
    Dialog: [
      "连接共享服务器",
      "連線至共享伺服器",
      "Connect to a shared server",
      "共有サーバーに接続",
      "공유 서버에 연결",
    ],
    Copy: ["复制路径", "複製路徑", "Copy path", "パスをコピー", "경로 복사"],
    Authorize: [
      "授权文件夹",
      "授權資料夾",
      "Grant folder access",
      "フォルダーを許可",
      "폴더 접근 허용",
    ],
    Guide: [
      "复制路径并打开授权窗口。将路径粘贴到地址栏，按 Enter 后点击「选择文件夹」。",
      "複製路徑並開啟授權視窗。將路徑貼到位址列，按 Enter 後點選「選擇資料夾」。",
      "Copy the path and open the folder picker. Paste the path into the address bar, press Enter, then click Select Folder.",
      "パスをコピーしてフォルダー選択を開きます。アドレスバーに貼り付けて Enter を押し、フォルダーを選択してください。",
      "경로를 복사하고 폴더 선택 창을 여세요. 주소 표시줄에 붙여넣고 Enter를 누른 다음 폴더를 선택하세요.",
    ],
    PickerTitle: [
      "文件夹选择器示意",
      "資料夾選擇器示意",
      "Folder picker guide",
      "フォルダー選択画面の例",
      "폴더 선택 창 예시",
    ],
    PickerAddress: [
      "在地址栏粘贴路径",
      "在位址列貼上路徑",
      "Paste into the address bar",
      "アドレスバーに貼り付け",
      "주소 표시줄에 붙여넣기",
    ],
    PickerPaste: [
      "粘贴地址并回车",
      "貼上位址並按 Enter",
      "Paste the address and press Enter",
      "アドレスを貼り付けて Enter",
      "주소를 붙여넣고 Enter",
    ],
    PickerApprove: [
      "点击确认授权",
      "點擊確認授權",
      "Confirm folder access",
      "クリックしてアクセスを許可",
      "클릭하여 접근 허용",
    ],
    PickerConfirm: [
      "选择文件夹",
      "選擇資料夾",
      "Select Folder",
      "フォルダーの選択",
      "폴더 선택",
    ],
    Copied: [
      "路径已复制。",
      "路徑已複製。",
      "Path copied.",
      "パスをコピーしました。",
      "경로를 복사했습니다.",
    ],
    CopyFailed: [
      "请手动复制已选中的路径。",
      "請手動複製已選取的路徑。",
      "Copy the selected path manually.",
      "選択されているパスを手動でコピーしてください。",
      "선택된 경로를 직접 복사하세요.",
    ],
    InvalidServer: [
      "找不到联机目录结构，请选择对方共享的 server 文件夹。",
      "找不到連線目錄結構，請選擇對方共享的 server 資料夾。",
      "Server folders were not found. Select the shared server folder.",
      "対戦用フォルダーが見つかりません。共有の server フォルダーを選択してください。",
      "서버 구조를 찾을 수 없습니다. 공유된 server 폴더를 선택하세요.",
    ],
    AuthorizeFailed: [
      "无法授权此文件夹，请检查共享权限后重试。",
      "無法授權此資料夾，請檢查共享權限後重試。",
      "Could not grant access. Check sharing permissions and try again.",
      "フォルダーを許可できません。共有権限を確認して再試行してください。",
      "폴더 접근을 허용할 수 없습니다. 공유 권한을 확인한 뒤 다시 시도하세요.",
    ],
  };
  const shareGuide = {
    Button: [
      "共享教程",
      "共享教學",
      "Sharing guide",
      "共有ガイド",
      "공유 안내",
    ],
    Open: [
      "开启我的共享",
      "開啟我的共享",
      "Set up my share",
      "自分の共有を設定",
      "내 공유 설정",
    ],
    FolderTitle: [
      "找到 server 文件夹",
      "找到 server 資料夾",
      "Find the server folder",
      "server フォルダーを探す",
      "server 폴더 찾기",
    ],
    FolderHelp: [
      "在资源管理器的地址栏打开你实际使用的 HWorkTime 运行目录。右键单击 server 文件夹，再点「属性」。",
      "在檔案總管的位址列開啟你實際使用的 HWorkTime 執行目錄。以滑鼠右鍵按一下 server 資料夾，再選取「內容」。",
      "Open your HWorkTime runtime folder from the File Explorer address bar. Right-click the server folder and choose Properties.",
      "エクスプローラーのアドレスバーで、使用中の HWorkTime 実行フォルダーを開きます。server フォルダーを右クリックし、［プロパティ］を選びます。",
      "파일 탐색기의 주소 표시줄에서 사용 중인 HWorkTime 실행 폴더를 엽니다. server 폴더를 마우스 오른쪽 버튼으로 클릭하고 ‘속성’을 선택합니다.",
    ],
    Explorer: [
      "文件资源管理器",
      "檔案總管",
      "File Explorer",
      "エクスプローラー",
      "파일 탐색기",
    ],
    Properties: ["属性", "內容", "Properties", "プロパティ", "속성"],
    EnableTitle: [
      "开启高级共享",
      "開啟進階共用",
      "Turn on advanced sharing",
      "詳細な共有を有効にする",
      "고급 공유 켜기",
    ],
    EnableHelp: [
      "在「共享」选项卡点「高级共享」，勾选「共享此文件夹」，保留共享名 server，再点「确定」。",
      "在「共用」索引標籤選取「進階共用」，勾選「共用此資料夾」，保留共用名稱 server，再按「確定」。",
      "On the Sharing tab, select Advanced Sharing and check Share this folder. Keep the share name server and select OK.",
      "［共有］タブで［詳細な共有］を開き、［このフォルダーを共有する］にチェックを入れます。共有名を server のままにして［OK］を選びます。",
      "‘공유’ 탭에서 ‘고급 공유’를 열고 ‘선택한 폴더 공유’를 선택합니다. 공유 이름은 server로 두고 ‘확인’을 누릅니다.",
    ],
    SharingTab: ["共享", "共用", "Sharing", "共有", "공유"],
    AdvancedSharing: [
      "高级共享",
      "進階共用",
      "Advanced Sharing",
      "詳細な共有",
      "고급 공유",
    ],
    ShareThisFolder: [
      "共享此文件夹",
      "共用此資料夾",
      "Share this folder",
      "このフォルダーを共有する",
      "선택한 폴더 공유",
    ],
    ShareName: ["共享名", "共用名稱", "Share name", "共有名", "공유 이름"],
    Confirm: ["确定", "確定", "OK", "OK", "확인"],
    AllowTitle: [
      "给指定用户授权",
      "授權給指定使用者",
      "Grant access to a user",
      "ユーザーにアクセスを許可する",
      "사용자에게 액세스 권한 부여",
    ],
    AllowHelp: [
      "回到属性窗口，点「共享」。输入要授权的 Windows 用户名，点「添加」，把该用户的权限级别设为「读取/写入」，最后点「共享」。",
      "回到內容視窗，按「共用」。輸入要授權的 Windows 使用者名稱，按「新增」，將該使用者的權限等級設為「讀取/寫入」，最後按「共用」。",
      "Back in Properties, select Share. Enter the Windows username and select Add. Set that user's Permission Level to Read/Write, then select Share.",
      "プロパティに戻り、［共有］を選びます。許可する Windows ユーザー名を入力して［追加］を選びます。そのユーザーのアクセス許可のレベルを［読み取り/書き込み］に設定し、［共有］を選びます。",
      "속성 창으로 돌아가 ‘공유’를 선택합니다. 권한을 줄 Windows 사용자 이름을 입력하고 ‘추가’를 누릅니다. 해당 사용자의 사용 권한 수준을 ‘읽기/쓰기’로 설정한 뒤 ‘공유’를 누릅니다.",
    ],
    Share: ["共享", "共用", "Share", "共有", "공유"],
    NetworkAccess: [
      "网络访问",
      "網路存取",
      "Network access",
      "ネットワーク アクセス",
      "네트워크 액세스",
    ],
    Add: ["添加", "新增", "Add", "追加", "추가"],
    PermissionLevel: [
      "权限级别",
      "權限等級",
      "Permission Level",
      "アクセス許可のレベル",
      "사용 권한 수준",
    ],
    ReadWrite: [
      "读取/写入",
      "讀取/寫入",
      "Read/Write",
      "読み取り/書き込み",
      "읽기/쓰기",
    ],
    AddressTitle: [
      "把 IPv4 地址告诉对方",
      "把 IPv4 位址告訴對方",
      "Send your IPv4 address",
      "相手に IPv4 アドレスを伝える",
      "상대에게 IPv4 주소 보내기",
    ],
    AddressHelp: [
      "按 Win + R，输入 cmd 并按回车。在命令提示符运行 ipconfig，找到当前联网网卡的「IPv4 地址」，把它发给第三步添加的用户即可。",
      "按 Win + R，輸入 cmd 並按 Enter。在命令提示字元執行 ipconfig，找到目前連線網路介面卡的「IPv4 位址」，將它傳給第三步新增的使用者即可。",
      "Press Win + R, type cmd, and press Enter. Run ipconfig in Command Prompt and send the IPv4 address of your active network adapter to the user you added in step 3.",
      "Win + R を押し、cmd と入力して Enter キーを押します。コマンド プロンプトで ipconfig を実行し、接続中のネットワーク アダプターの IPv4 アドレスを手順 3 で追加したユーザーに伝えます。",
      "Win + R을 누르고 cmd를 입력한 뒤 Enter를 누릅니다. 명령 프롬프트에서 ipconfig를 실행하고, 현재 연결된 네트워크 어댑터의 IPv4 주소를 3단계에서 추가한 사용자에게 보냅니다.",
    ],
    Run: ["运行", "執行", "Run", "ファイル名を指定して実行", "실행"],
    RunOpen: ["打开", "開啟", "Open", "名前", "열기"],
    CommandPrompt: [
      "命令提示符",
      "命令提示字元",
      "Command Prompt",
      "コマンド プロンプト",
      "명령 프롬프트",
    ],
    IPv4: [
      "IPv4 地址",
      "IPv4 位址",
      "IPv4 Address",
      "IPv4 アドレス",
      "IPv4 주소",
    ],
  };
  for (const [locale, index] of Object.entries({
    "zh-CN": 0,
    "zh-TW": 1,
    "zh-HK": 1,
    en: 2,
    ja: 3,
    ko: 4,
  })) {
    for (const [key, labels] of Object.entries(messages))
      WorkTimeApp.data.locales[locale]["settings.onlineServer" + key] =
        labels[index];
    for (const [key, labels] of Object.entries(shareGuide))
      WorkTimeApp.data.locales[locale]["settings.onlineShareGuide" + key] =
        labels[index];
  }
})();
(() => {
  const keys = [
    "check",
    "checking",
    "preparing",
    "current",
    "reloading",
    "blocked",
    "offline",
    "failed",
    "local",
    "unsupported",
    "updateFailed",
  ];
  const labels = {
    "zh-CN": [
      "检查更新",
      "正在检查更新…",
      "正在准备新版资源，等待下载和校验完成…",
      "已是最新版本",
      "即将刷新页面，更新至 {version}…",
      "新版 {version} 已就绪。请保存改动或结束当前操作后，点击重试。",
      "当前离线。请联网后重试。",
      "无法检查更新，请重试。",
      "请打开站点地址检查更新。",
      "请在支持应用更新的浏览器中打开本站。",
      "更新未完成，请点击重试。",
    ],
    "zh-TW": [
      "檢查更新",
      "正在檢查更新…",
      "正在準備新版資源，等待下載和驗證完成…",
      "已是最新版本",
      "即將重新載入頁面，更新至 {version}…",
      "新版 {version} 已就緒。請儲存變更或結束目前的操作後，點擊重試。",
      "目前離線。請連線後再試。",
      "無法檢查更新，請再試一次。",
      "請開啟網站網址以檢查更新。",
      "請使用支援應用程式更新的瀏覽器開啟本站。",
      "更新未完成，請點擊重試。",
    ],
    "zh-HK": [
      "檢查更新",
      "正在檢查更新…",
      "正在準備新版資源，等待下載和驗證完成…",
      "已是最新版本",
      "即將重新載入頁面，更新至 {version}…",
      "新版 {version} 已就緒。請儲存變更或結束目前的操作後，點擊重試。",
      "目前離線。請連線後再試。",
      "無法檢查更新，請再試一次。",
      "請開啟網站網址以檢查更新。",
      "請使用支援應用程式更新的瀏覽器開啟本站。",
      "更新未完成，請點擊重試。",
    ],
    en: [
      "Check for updates",
      "Checking for updates…",
      "Preparing the update while the app files are downloaded and verified…",
      "You're up to date",
      "Reloading the page to update to {version}…",
      "Version {version} is ready. Save your changes or finish what you're doing, then click to retry.",
      "You're offline. Reconnect and try again.",
      "Couldn't check for updates. Try again.",
      "Open the website to check for updates.",
      "Open this site in a browser that supports app updates.",
      "The update couldn't finish. Click to retry.",
    ],
    ja: [
      "更新を確認",
      "更新を確認中…",
      "アプリのファイルをダウンロードして検証しています…",
      "最新バージョンです",
      "ページを再読み込みして {version} に更新します…",
      "{version} に更新できます。変更を保存するか、操作を終了してから再試行してください。",
      "オフラインです。接続してから再試行してください。",
      "更新を確認できませんでした。再試行してください。",
      "ウェブサイトを開いて更新を確認してください。",
      "アプリの更新に対応したブラウザーでこのサイトを開いてください。",
      "更新が完了しませんでした。クリックして再試行してください。",
    ],
    ko: [
      "업데이트 확인",
      "업데이트 확인 중…",
      "업데이트 파일을 다운로드하고 확인하는 중입니다…",
      "최신 버전입니다",
      "페이지를 새로고침하여 {version}(으)로 업데이트합니다…",
      "{version} 버전이 준비되었습니다. 변경 사항을 저장하거나 작업을 마친 뒤 다시 시도하세요.",
      "오프라인 상태입니다. 연결한 뒤 다시 시도하세요.",
      "업데이트를 확인할 수 없습니다. 다시 시도하세요.",
      "웹사이트를 열어 업데이트를 확인하세요.",
      "앱 업데이트를 지원하는 브라우저에서 이 사이트를 여세요.",
      "업데이트를 완료하지 못했습니다. 클릭하여 다시 시도하세요.",
    ],
  };
  const shortLabels = {
    "zh-CN": [
      "正在检查更新",
      "正在准备更新",
      "已是最新版本",
      "正在更新页面",
      "有新版待更新",
      "当前离线",
      "检查失败",
      "请打开站点",
      "暂不支持更新",
      "更新失败",
    ],
    "zh-TW": [
      "正在檢查更新",
      "正在準備更新",
      "已是最新版本",
      "正在更新頁面",
      "有新版待更新",
      "目前離線",
      "檢查失敗",
      "請開啟網站",
      "暫不支援更新",
      "更新失敗",
    ],
    "zh-HK": [
      "正在檢查更新",
      "正在準備更新",
      "已是最新版本",
      "正在更新頁面",
      "有新版待更新",
      "目前離線",
      "檢查失敗",
      "請開啟網站",
      "暫不支援更新",
      "更新失敗",
    ],
    en: [
      "Checking…",
      "Preparing…",
      "Up to date",
      "Updating…",
      "Update ready",
      "Offline",
      "Check failed",
      "Open the site",
      "Unavailable",
      "Update failed",
    ],
    ja: [
      "更新を確認中…",
      "更新を準備中…",
      "最新版です",
      "更新中…",
      "新バージョンあり",
      "オフライン",
      "確認できません",
      "サイトを開く",
      "更新に未対応",
      "更新に失敗",
    ],
    ko: [
      "업데이트 확인 중",
      "업데이트 준비 중",
      "최신 버전",
      "업데이트 중…",
      "새 버전 있음",
      "오프라인",
      "확인 실패",
      "사이트 열기",
      "업데이트 미지원",
      "업데이트 실패",
    ],
  };
  for (const [language, copy] of Object.entries(labels))
    keys.forEach((key, index) => {
      const catalog = WorkTimeApp.data.locales[language];
      catalog["siteUpdate." + key] = copy[index];
      if (index > 0)
        catalog["siteUpdate.short." + key] = shortLabels[language][index - 1];
    });
})();
for (const [language, label] of Object.entries({
  "zh-CN": "缩小奖杯",
  "zh-TW": "縮小獎盃",
  "zh-HK": "縮小獎盃",
  en: "Minimize trophy",
  ja: "トロフィーを縮小",
  ko: "트로피 축소",
}))
  WorkTimeApp.data.locales[language]["games.achievements.minimize"] = label;
// Menu introductions use two short lines; full rules remain in each game catalog.
(() => {
  const introductions = {
    2048: [
      "滑动合并相同数字\n尝试合成 2048 方块",
      "滑動合併相同數字\n嘗試合成 2048 方塊",
      "Slide and merge numbers\nTry to reach 2048",
      "同じ数字を合体\n2048のタイルを目指す",
      "같은 숫자를 밀어 합치기\n2048 타일 만들기",
    ],
    "twenty-four": [
      "用四张牌进行四则运算\n算出结果为 24 的算式",
      "用四張牌進行四則運算\n算出結果為 24 的算式",
      "Use all four cards\nMake 24 with +, −, ×, ÷",
      "四枚の数字を全て使う\n四則演算で24を作る",
      "카드 네 장을 모두 사용\n사칙연산으로 24 만들기",
    ],
    "gem-match": [
      "交换相邻的宝石\n连成三个或更多即可消除",
      "交換相鄰的寶石\n連成三個或更多即可消除",
      "Swap neighboring gems\nMatch three or more",
      "隣り合う宝石を交換\n三つ以上並べて消す",
      "이웃한 보석을 바꾸기\n셋 이상 연결해 제거",
    ],
    watermelon: [
      "投放水果，碰撞合成\n将相同水果合成大西瓜",
      "投放水果，碰撞合成\n將相同水果合成大西瓜",
      "Drop and merge fruit\nCombine up to a melon",
      "果物を落として合体\n同じ果物でスイカへ",
      "과일을 떨어뜨려 합치기\n같은 과일로 수박 만들기",
    ],
    minesweeper: [
      "根据数字判断地雷位置\n翻开所有安全格子",
      "根據數字判斷地雷位置\n翻開所有安全格子",
      "Use numbers to find mines\nReveal every safe square",
      "数字から地雷を推理\n安全なマスを全て開く",
      "숫자로 지뢰 위치 추리\n안전한 칸 모두 열기",
    ],
    snake: [
      "控制小蛇移动并吃食物\n避开墙壁和自己的身体",
      "控制小蛇移動並吃食物\n避開牆壁和自己的身體",
      "Steer the snake to food\nAvoid walls and your tail",
      "ヘビを動かして餌を取る\n壁や自分の体を避ける",
      "뱀을 움직여 먹이 먹기\n벽과 자기 몸 피하기",
    ],
    tetris: [
      "移动、旋转下落的方块\n填满一整行即可消除",
      "移動、旋轉下落的方塊\n填滿一整行即可消除",
      "Move and rotate blocks\nFill rows to clear them",
      "落ちるブロックを動かす\n横一列を埋めて消す",
      "내려오는 블록 이동·회전\n한 줄을 채워 없애기",
    ],
    sudoku: [
      "在空格中填入 1 至 9\n每行、列、宫内不能重复",
      "在空格中填入 1 至 9\n每行、列、宮內不能重複",
      "Fill squares with 1–9\nNo repeats: row/col/box",
      "空欄に1から9を入れる\n行・列・枠で重複なし",
      "빈칸에 1부터 9 채우기\n행·열·구역 내 중복 금지",
    ],
    nonogram: [
      "按行列数字提示涂格\n还原隐藏的像素图案",
      "按行列數字提示塗格\n還原隱藏的像素圖案",
      "Fill squares using clues\nReveal the pixel picture",
      "縦横の数字を見て塗る\n隠れた絵を完成させる",
      "행과 열의 숫자로 칠하기\n숨겨진 픽셀 그림 완성",
    ],
    jump: [
      "按住蓄力，松开跳跃\n落在下一个平台上得分",
      "按住蓄力，鬆開跳躍\n落在下一個平台上得分",
      "Hold, then release to jump\nLand on the next platform",
      "長押しして離すと跳ぶ\n次の足場に着地して得点",
      "꾹 눌렀다 떼어 점프\n다음 발판에 착지해 득점",
    ],
    "ball-sort": [
      "将同色彩球移到一瓶\n整理所有瓶子即可过关",
      "將同色彩球移到一瓶\n整理所有瓶子即可過關",
      "Move balls between tubes\nSort each tube by color",
      "同じ色の球を一つの瓶へ\n全ての瓶を色分けする",
      "공을 병 사이로 옮기기\n병마다 같은 색 모으기",
    ],
    "screw-sort": [
      "拆下螺丝，按颜色收集\n清除所有板件即可过关",
      "拆下螺絲，按顏色收集\n清除所有板件即可過關",
      "Remove and sort screws\nClear every panel",
      "ネジを外して色別に収集\n全ての板を取り除く",
      "나사를 풀어 색별로 수집\n모든 판을 제거해 클리어",
    ],
    "bubble-shooter": [
      "瞄准并发射彩色泡泡\n连接三个同色泡泡消除",
      "瞄準並發射彩色泡泡\n連接三個同色泡泡消除",
      "Aim and shoot bubbles\nMatch three of one color",
      "狙って泡を発射する\n同じ色を三つつなぐ",
      "조준해 색 방울 발사\n같은 색 셋을 연결해 제거",
    ],
    zuma: [
      "发射彩球，消除同色珠链\n别让珠链到达终点",
      "發射彩球，消除同色珠鏈\n別讓珠鏈到達終點",
      "Shoot and match colors\nClear before the exit",
      "玉を撃ち同じ色を消す\n玉の列を終点に入れない",
      "구슬을 쏴 같은 색 제거\n구슬이 끝에 닿기 전 제거",
    ],
    sokoban: [
      "推动箱子到指定位置\n箱子只能推，不能拉",
      "推動箱子到指定位置\n箱子只能推，不能拉",
      "Push crates onto targets\nYou can push, never pull",
      "箱を目標の位置へ押す\n引くことはできません",
      "상자를 밀어 목표 지점에\n밀 수만 있고 당기기 불가",
    ],
    link: [
      "连接两个相同图案\n连线最多转弯两次",
      "連接兩個相同圖案\n連線最多轉彎兩次",
      "Connect matching pairs\nUse at most two turns",
      "同じ絵柄を線で結ぶ\n曲がれるのは二回まで",
      "같은 그림 두 개 연결\n선은 두 번까지 꺾기",
    ],
    memory: [
      "翻开卡片，记住图案\n找出所有相同的配对",
      "翻開卡片，記住圖案\n找出所有相同的配對",
      "Flip cards, remember them\nFind every matching pair",
      "カードをめくって覚える\n同じ絵柄のペアを探す",
      "카드를 뒤집어 그림 기억\n같은 그림 짝 모두 찾기",
    ],
    "spider-solitaire": [
      "按点数从大到小接牌\n整理同花色完整序列",
      "按點數從大到小接牌\n整理同花色完整序列",
      "Stack cards in rank order\nComplete runs by suit",
      "数字の大きい順に重ねる\n同じマークで一組にする",
      "큰 수부터 순서대로 쌓기\n같은 무늬로 한 줄 완성",
    ],
    garden: [
      "点击图案，三张相同消除\n托盘放满前清空棋盘",
      "點擊圖案，三張相同消除\n托盤放滿前清空棋盤",
      "Pick three matching tiles\nClear before the tray fills",
      "同じ絵柄を三枚集める\nトレーが埋まる前に消す",
      "같은 그림 세 장 모으기\n트레이가 차기 전 모두 제거",
    ],
    tank: [
      "驾驶坦克，消灭敌军\n保护基地不被击毁",
      "駕駛坦克，消滅敵軍\n保護基地不被擊毀",
      "Drive and destroy tanks\nProtect your home base",
      "戦車を動かして敵を倒す\n基地を破壊から守る",
      "탱크를 조종해 적 격파\n기지가 파괴되지 않게 방어",
    ],
    xiangqi: [
      "按中国象棋规则行棋\n将死对方的将或帅",
      "按中國象棋規則行棋\n將死對方的將或帥",
      "Play by Xiangqi rules\nCheckmate the general",
      "中国象棋のルールで対局\n相手の将を詰ます",
      "중국 샹치 규칙으로 대국\n상대 장수를 외통수로",
    ],
    chess: [
      "按国际象棋规则行棋\n将死对方的国王",
      "按國際象棋規則行棋\n將死對方的國王",
      "Play by chess rules\nCheckmate the king",
      "チェスのルールで対局\n相手のキングを詰ます",
      "체스 규칙으로 대국\n상대 킹을 체크메이트",
    ],
    gomoku: [
      "双方轮流落下黑白棋子\n率先连成五子即可获胜",
      "雙方輪流落下黑白棋子\n率先連成五子即可獲勝",
      "Take turns placing stones\nBe first to line up five",
      "交互に石を置いて対局\n先に五つ並べると勝ち",
      "번갈아 흑백 돌 놓기\n먼저 다섯 돌을 한 줄로",
    ],
    go: [
      "落子围地，提取无气棋子\n按所选规则计算胜负",
      "落子圍地，提取無氣棋子\n按所選規則計算勝負",
      "Surround space and stones\nWin under the chosen rules",
      "石を置き地を囲んで取る\n選んだルールで勝敗判定",
      "돌을 놓아 집 짓고 포획\n선택한 규칙으로 승부 계산",
    ],
    draughts: [
      "沿斜线行棋，跳吃对手\n按所选规则争取获胜",
      "沿斜線行棋，跳吃對手\n按所選規則爭取獲勝",
      "Move diagonally and jump\nCapture opposing pieces",
      "斜めに進んで相手を取る\n選んだルールで対局",
      "대각선 이동으로 뛰어잡기\n선택한 규칙으로 대국",
    ],
    "chinese-checkers": [
      "移动或连续跳过棋子\n率先将棋子移到对面",
      "移動或連續跳過棋子\n率先將棋子移到對面",
      "Move or hop over pieces\nReach the opposite camp",
      "駒を動かし連続で跳ぶ\n先に全てを対岸へ運ぶ",
      "이동하거나 연속 뛰기\n먼저 말을 반대 진영으로",
    ],
    junqi: [
      "布置军棋，按等级吃子\n夺取对方军旗即可获胜",
      "佈置軍棋，按等級吃子\n奪取對方軍旗即可獲勝",
      "Deploy and capture pieces\nCapture the enemy flag",
      "軍棋を配置し階級で取る\n相手の軍旗を取ると勝ち",
      "군기 배치 후 계급별 포획\n상대 군기를 잡으면 승리",
    ],
    reversi: [
      "夹住对方棋子并翻色\n结束时棋子多的一方获胜",
      "夾住對方棋子並翻色\n結束時棋子多的一方獲勝",
      "Flank and flip rival discs\nFinish with more discs",
      "挟んだ相手の石を返す\n最後に石の多い方が勝ち",
      "상대 돌을 사이에 끼워 반전\n끝날 때 돌이 많으면 승리",
    ],
    "connect-four": [
      "轮流向棋盘落下棋子\n先连成四子的一方获胜",
      "輪流向棋盤落下棋子\n先連成四子的一方獲勝",
      "Take turns dropping discs\nBe first to connect four",
      "交互に駒を落として対局\n先に四つ並べると勝ち",
      "번갈아 말을 떨어뜨리기\n먼저 넷을 연결하면 승리",
    ],
    battleship: [
      "部署舰船，猜测敌舰位置\n先击沉对方全部舰船",
      "部署艦船，猜測敵艦位置\n先擊沉對方全部艦船",
      "Place ships, guess targets\nSink the opposing fleet",
      "船を配置して敵艦を探す\n先に相手の全艦を沈める",
      "함선 배치 후 적 위치 추리\n상대 함대를 먼저 격침",
    ],
    "sliding-puzzle": [
      "利用空格移动数字方块\n将所有数字按顺序排列",
      "利用空格移動數字方塊\n將所有數字按順序排列",
      "Slide tiles into the gap\nPut the numbers in order",
      "空欄を使いタイルを動かす\n全ての数字を順に並べる",
      "빈칸으로 숫자 타일 이동\n모든 숫자를 순서대로 정렬",
    ],
    klotski: [
      "滑动棋子，腾出通道\n将曹操移到下方出口",
      "滑動棋子，騰出通道\n將曹操移到下方出口",
      "Slide blocks to clear a path\nMove Cao Cao to the exit",
      "駒を滑らせて道を空ける\n曹操を下の出口へ運ぶ",
      "블록을 밀어 길 만들기\n조조를 아래 출구로 이동",
    ],
    "lights-out": [
      "点击灯格，切换相邻灯光\n将所有灯光熄灭即可过关",
      "點擊燈格，切換相鄰燈光\n將所有燈光熄滅即可過關",
      "Tap to toggle nearby lights\nTurn every light off",
      "押すと自分と隣が切替\n全ての灯りを消す",
      "칸을 누르면 이웃도 반전\n모든 불을 끄면 클리어",
    ],
    jungle: [
      "按兽棋规则移动和吃子\n进入对方兽穴即可获胜",
      "按獸棋規則移動和吃子\n進入對方獸穴即可獲勝",
      "Move and capture animals\nEnter the opposing den",
      "動物の駒を動かして取る\n相手の巣穴に入ると勝ち",
      "동물 말을 이동하고 포획\n상대 소굴에 들어가면 승리",
    ],
    "ultimate-ttt": [
      "在九个小棋盘上轮流落子\n落子位置决定下个棋盘",
      "在九個小棋盤上輪流落子\n落子位置決定下個棋盤",
      "Play across nine boards\nYour move sets their board",
      "九つの小盤で三目並べ\n置く場所が次の盤を決める",
      "아홉 작은 판에서 삼목\n둔 위치가 다음 판을 결정",
    ],
    "dots-and-boxes": [
      "轮流在相邻点之间连线\n围成方格多的一方获胜",
      "輪流在相鄰點之間連線\n圍成方格多的一方獲勝",
      "Take turns joining dots\nClose more boxes to win",
      "隣り合う点を交互に結ぶ\n囲んだ四角の数で勝負",
      "번갈아 이웃한 점 잇기\n네모를 더 많이 만들면 승리",
    ],
    quoridor: [
      "移动棋子或放置挡板\n率先到达对面的底线",
      "移動棋子或放置擋板\n率先到達對面的底線",
      "Move a pawn or place walls\nReach the opposite side",
      "駒を動かすか壁を置く\n先に対岸の端へ着く",
      "말을 이동하거나 벽 놓기\n먼저 반대쪽 끝에 도착",
    ],
    uno: [
      "按相同颜色或数字出牌\n剩一张牌时喊 UNO",
      "按相同顏色或數字出牌\n剩一張牌時喊 UNO",
      "Match colors or numbers\nCall UNO with one card left",
      "同じ色か数字の札を出す\n残り一枚でUNOを宣言",
      "같은 색이나 숫자 내기\n한 장 남으면 UNO 외치기",
    ],
    paodekuai: [
      "按牌型轮流出牌压制对手\n率先出完手牌即可获胜",
      "按牌型輪流出牌壓制對手\n率先出完手牌即可獲勝",
      "Play a higher combination\nEmpty your hand first",
      "同じ形の強い札で応じる\n先に手札をなくすと勝ち",
      "같은 족보의 높은 패 내기\n먼저 손패를 모두 내면 승리",
    ],
    doudizhu: [
      "地主与两名农民对抗\n率先出完手牌的一方获胜",
      "地主與兩名農民對抗\n率先出完手牌的一方獲勝",
      "Landlord vs. two farmers\nEmpty a hand to win",
      "地主一人と農民二人で対戦\n先に手札をなくした側が勝ち",
      "지주 한 명과 농민 둘 대결\n먼저 손패를 비운 편이 승리",
    ],
    rummikub: [
      "将数字牌组成同数组或顺子\n率先出完手牌即可获胜",
      "將數字牌組成同數組或順子\n率先出完手牌即可獲勝",
      "Build number sets or runs\nPlay all your tiles to win",
      "同じ数字や連番を組む\n先に手牌を出し切る",
      "같은 숫자나 연속 수 조합\n먼저 타일을 모두 내면 승리",
    ],
    aeroplane: [
      "掷骰子，按点数移动飞机\n率先将全部飞机送回终点",
      "擲骰子，按點數移動飛機\n率先將全部飛機送回終點",
      "Roll dice to move planes\nBring all planes home first",
      "サイコロの数だけ飛行\n全機を先にゴールへ運ぶ",
      "주사위 수만큼 비행기 이동\n모든 비행기를 먼저 결승점에",
    ],
    breakout: [
      "移动挡板接住弹球\n击碎砖块并避免漏球",
      "移動擋板接住彈球\n擊碎磚塊並避免漏球",
      "Move the paddle to bounce\nBreak bricks, keep the ball",
      "板を動かして球を返す\n落とさずブロックを壊す",
      "막대를 움직여 공 받기\n공을 놓치지 않고 벽돌 깨기",
    ],
    billiards: [
      "调整方向和力度击球\n按所选玩法将球打入袋",
      "調整方向和力度擊球\n按所選玩法將球打入袋",
      "Set your aim and power\nPocket balls by the rules",
      "方向と強さを決めて突く\nルールに従い球を入れる",
      "방향과 세기를 정해 치기\n규칙에 맞춰 공을 포켓에",
    ],
  };
  const languages = ["zh-CN", "zh-TW", "zh-HK", "en", "ja", "ko"];
  for (const [id, values] of Object.entries(introductions)) {
    languages.forEach((language, index) => {
      const column = index < 2 ? index : index - 1;
      WorkTimeApp.data.locales[language][`games.menu.intro.game-${id}`] =
        values[column];
    });
  }
})();
(() => {
  const rows = {
    "zh-CN": [
      "正在准备 OCR…",
      "OCR 模型下载中…",
      "OCR 模型加载中…",
      "已完成文本识别",
    ],
    "zh-TW": [
      "正在準備 OCR…",
      "OCR 模型下載中…",
      "OCR 模型載入中…",
      "已完成文字辨識",
    ],
    "zh-HK": [
      "正在準備 OCR…",
      "OCR 模型下載中…",
      "OCR 模型載入中…",
      "已完成文字辨識",
    ],
    en: [
      "Preparing OCR…",
      "Downloading OCR models…",
      "Loading OCR models…",
      "Text recognition complete",
    ],
    ja: [
      "OCR を準備中…",
      "OCR モデルをダウンロード中…",
      "OCR モデルを読み込み中…",
      "文字認識が完了しました",
    ],
    ko: [
      "OCR 준비 중…",
      "OCR 모델 다운로드 중…",
      "OCR 모델 로딩 중…",
      "텍스트 인식 완료",
    ],
  };
  for (const [language, values] of Object.entries(rows)) {
    WorkTimeApp.data.locales[language]["overtime.ocrPreparing"] = values[0];
    WorkTimeApp.data.locales[language]["overtime.ocrDownloading"] = values[1];
    WorkTimeApp.data.locales[language]["overtime.ocrLoading"] = values[2];
    WorkTimeApp.data.locales[language]["overtime.ocrReady"] = values[3];
  }
})();
for (const [language, labels] of Object.entries({
  "zh-CN": ["暂未获得", "{date}获得", "已获得（日期未知）"],
  "zh-TW": ["暫未獲得", "{date}獲得", "已獲得（日期未知）"],
  "zh-HK": ["暫未獲得", "{date}獲得", "已獲得（日期未知）"],
  en: ["not earned yet", "earned {date}", "earned (date unknown)"],
  ja: ["未獲得", "{date}獲得", "獲得済み（日付不明）"],
  ko: ["미획득", "{date} 획득", "획득 (날짜 불명)"],
})) {
  ["notEarned", "earnedOn", "earnedUnknown"].forEach((key, index) => {
    WorkTimeApp.data.locales[language]["games.achievements." + key] =
      labels[index];
  });
}
// Compact conditions for the inline trophy detail; full requirements remain accessible.
(() => {
  const keys = [
    "mine.trophyBronze",
    "mine.trophySilver",
    "mine.trophyGold",
    "sokoban.trophyBronze",
    "sokoban.trophySilver",
    "sokoban.trophyGold",
    "sudoku.trophyBronze",
    "sudoku.trophySilver",
    "sudoku.trophyGold",
    "jungle.trophyBronze",
    "jungle.trophySilver",
    "jungle.trophyGold",
  ];
  const labels = {
    "zh-CN": [
      "高级扫雷不中断 · ≤300秒",
      "高级扫雷不中断 · ≤180秒",
      "高级扫雷不中断 · ≤120秒",
      "20关 · 3～7档合计≥5关",
      "60关 · 4～7档各≥5关",
      "100关 · 5～7档各≥10关",
      "无提示 · 困难以上1题",
      "无提示 · 每类5题或困难1题",
      "无提示 · 每类15题或困难3题",
      "击败简单 AI",
      "击败普通 AI",
      "击败困难 AI",
    ],
    "zh-TW": [
      "高級踩地雷不中斷 · ≤300秒",
      "高級踩地雷不中斷 · ≤180秒",
      "高級踩地雷不中斷 · ≤120秒",
      "20關 · 3～7級合計≥5關",
      "60關 · 4～7級各≥5關",
      "100關 · 5～7級各≥10關",
      "無提示 · 困難以上1題",
      "無提示 · 每類5題或困難1題",
      "無提示 · 每類15題或困難3題",
      "擊敗簡單 AI",
      "擊敗普通 AI",
      "擊敗困難 AI",
    ],
    "zh-HK": [
      "高級踩地雷不中斷 · ≤300秒",
      "高級踩地雷不中斷 · ≤180秒",
      "高級踩地雷不中斷 · ≤120秒",
      "20關 · 3～7級合計≥5關",
      "60關 · 4～7級各≥5關",
      "100關 · 5～7級各≥10關",
      "無提示 · 困難以上1題",
      "無提示 · 每類5題或困難1題",
      "無提示 · 每類15題或困難3題",
      "擊敗簡單 AI",
      "擊敗普通 AI",
      "擊敗困難 AI",
    ],
    en: [
      "Expert · uninterrupted · ≤300s",
      "Expert · uninterrupted · ≤180s",
      "Expert · uninterrupted · ≤120s",
      "20 levels · ≥5 in tiers 3–7",
      "60 levels · ≥5 per tier 4–7",
      "100 levels · ≥10 per tier 5–7",
      "No hints · 1 Hard+",
      "No hints · 5 or 1 Hard+ per category",
      "No hints · 15 or 3 Hard+ per category",
      "Beat easy AI",
      "Beat normal AI",
      "Beat hard AI",
    ],
    ja: [
      "上級・中断なし・300秒以内",
      "上級・中断なし・180秒以内",
      "上級・中断なし・120秒以内",
      "20面・難易度3～7で計5面以上",
      "60面・難易度4～7で各5面以上",
      "100面・難易度5～7で各10面以上",
      "ヒントなし・難しい以上1問",
      "ヒントなし・各分類5問か難しい以上1問",
      "ヒントなし・各分類15問か難しい以上3問",
      "かんたん AI に勝利",
      "ふつう AI に勝利",
      "むずかしい AI に勝利",
    ],
    ko: [
      "고급 · 중단 없이 · 300초 이내",
      "고급 · 중단 없이 · 180초 이내",
      "고급 · 중단 없이 · 120초 이내",
      "20단계 · 난도 3~7 합계 5개 이상",
      "60단계 · 난도 4~7 각각 5개 이상",
      "100단계 · 난도 5~7 각각 10개 이상",
      "힌트 없이 · 어려움 이상 1문제",
      "힌트 없이 · 분류별 5개 또는 어려움 1개",
      "힌트 없이 · 분류별 15개 또는 어려움 3개",
      "쉬움 AI에 승리",
      "보통 AI에 승리",
      "어려움 AI에 승리",
    ],
  };
  for (const [language, values] of Object.entries(labels)) {
    keys.forEach((key, index) => {
      WorkTimeApp.data.locales[language]["games." + key + ".short"] =
        values[index];
      if (key.startsWith("jungle."))
        WorkTimeApp.data.locales[language][
          "games." + key.replace("jungle.", "uttt.") + ".short"
        ] = values[index];
    });
  }
})();
// Timed trophies require an uninterrupted Expert game; old bests cannot prove eligibility.
for (const [language, labels] of Object.entries({
  "zh-CN": [
    "连续完成高级扫雷，用时不超过 {seconds} 秒。暂停、切出或读档后本局不计奖杯；高等级奖杯会补齐低等级。",
    "本局已中断，不参与奖杯判定；通关成绩仍正常记录。",
  ],
  "zh-TW": [
    "連續完成高級踩地雷，用時不超過 {seconds} 秒。暫停、切出或讀檔後本局不計獎盃；高等級獎盃會補齊低等級。",
    "本局已中斷，不參與獎盃判定；通關成績仍正常記錄。",
  ],
  "zh-HK": [
    "連續完成高級踩地雷，用時不超過 {seconds} 秒。暫停、切出或讀檔後本局不計獎盃；高等級獎盃會補齊低等級。",
    "本局已中斷，不參與獎盃判定；通關成績仍正常記錄。",
  ],
  en: [
    "Complete Expert in at most {seconds} seconds without interruption. Pausing, leaving the game or loading a save disqualifies the round. Higher trophies include lower tiers.",
    "This round was interrupted and cannot earn trophies. Completion records still count.",
  ],
  ja: [
    "上級を中断せずに{seconds}秒以内でクリア。ポーズ、ゲームからの移動、セーブの読み込み後は対象外。上位の獲得時は下位のトロフィーも獲得します。",
    "このラウンドは中断したためトロフィーの対象外です。クリア記録は保存されます。",
  ],
  ko: [
    "중단 없이 고급을 {seconds}초 이내에 완료하세요. 일시 정지, 게임 이탈 또는 저장 불러오기 후에는 획득할 수 없습니다. 상위 트로피는 하위 단계도 포함합니다.",
    "중단된 게임은 트로피를 획득할 수 없습니다. 완료 기록은 정상적으로 저장됩니다.",
  ],
})) {
  for (const [index, tier] of ["Bronze", "Silver", "Gold"].entries())
    WorkTimeApp.data.locales[language]["games.mine.trophy" + tier] =
      labels[0].replace("{seconds}", String([300, 180, 120][index]));
  WorkTimeApp.data.locales[language]["games.mine.trophyExcluded"] = labels[1];
}
(() => {
  const keys = [
    "clearMonth",
    "clearMonthTitle",
    "clearMonthDescription",
    "clearMonthConfirm",
    "clearMonthDone",
  ];
  const labels = {
    "zh-CN": [
      "重置全月",
      "清空全部手录数据？",
      "将清空当月手录的上下班时间、次日标记和草稿。",
      "确认清空",
      "{month} 的手动工时已清空",
    ],
    "zh-TW": [
      "清空全部",
      "清空全部手動輸入資料？",
      "將清空當月手動輸入的上下班時間、次日標記和草稿。",
      "確認清空",
      "{month} 的手動工時已清空",
    ],
    "zh-HK": [
      "清空全部",
      "清空全部手動輸入資料？",
      "將清空當月手動輸入的上下班時間、翌日標記和草稿。",
      "確認清空",
      "{month} 的手動工時已清空",
    ],
    en: [
      "Clear all",
      "Clear all manual entries?",
      "This will clear the selected month’s manual clock times, next-day flags and drafts.",
      "Confirm clear",
      "Manual hours for {month} cleared",
    ],
    ja: [
      "すべて消去",
      "手入力データをすべて消去しますか？",
      "対象月の手入力の出退勤時刻、翌日フラグ、下書きを消去します。",
      "消去する",
      "{month} の手入力の勤務時間を消去しました",
    ],
    ko: [
      "모두 지우기",
      "수동 입력 데이터를 모두 지울까요?",
      "선택한 달에 수동으로 입력한 출퇴근 시간, 다음 날 표시 및 초안을 지웁니다.",
      "지우기 확인",
      "{month}의 수동 근무 시간을 지웠습니다",
    ],
  };
  for (const [language, values] of Object.entries(labels))
    keys.forEach((key, index) => {
      WorkTimeApp.data.locales[language]["editor." + key] = values[index];
    });
})();
for (const [language, label] of Object.entries({
  "zh-CN": "打卡时间",
  "zh-TW": "打卡時間",
  "zh-HK": "打卡時間",
  en: "Punch times",
  ja: "出退勤時刻",
  ko: "출퇴근 시간",
}))
  WorkTimeApp.data.locales[language]["editor.punchTimes"] = label;
for (const [language, labels] of Object.entries({
  "zh-CN": ["导入数据", "手动录入", "暂无导入数据", "无数据"],
  "zh-TW": ["匯入資料", "手動輸入", "暫無匯入資料", "無資料"],
  "zh-HK": ["匯入資料", "手動輸入", "暫無匯入資料", "無資料"],
  en: ["Imported data", "Manual entry", "No imported data", "No data"],
  ja: ["インポートデータ", "手入力", "インポートデータなし", "データなし"],
  ko: ["가져온 데이터", "수동 입력", "가져온 데이터 없음", "데이터 없음"],
})) {
  ["importedData", "manualData", "noImportedData", "noData"].forEach(
    (key, index) => {
      WorkTimeApp.data.locales[language]["editor." + key] = labels[index];
    },
  );
}
// Storage notices keep the cause and next step in two short lines.
(() => {
  const keys = [
    "multipleWindows",
    "unavailable",
    "full",
    "slow",
    "readFailed",
    "corrupt",
    "unsupported",
    "externalUpdate",
    "saveFailed",
    "recoveryFailed",
  ];
  const labels = {
    "zh-CN": [
      "其他窗口正在编辑，保存已暂停。\n请关闭其他 HWorkTime 页面。",
      "浏览器存储不可用，请检查权限。\n重新打开前请先备份当前修改。",
      "存储空间不足，修改尚未保存。\n请先备份，再释放空间。",
      "保存超时，修改尚未保存。\n请先备份，稍后重试。",
      "无法读取数据，请先备份修改。\n再重新打开页面。",
      "数据无法读取，当前为临时数据。\n请从备份菜单恢复。",
      "数据版本较新，请先更新应用。",
      "其他页面已更新数据。\n请备份本页修改后重新打开。",
      "修改尚未保存。\n请先备份并检查存储权限。",
      "暂时无法恢复保存。\n请备份当前修改后重新打开。",
    ],
    "zh-TW": [
      "其他視窗正在編輯，儲存已暫停。\n請關閉其他 HWorkTime 頁面。",
      "瀏覽器儲存無法使用，請檢查權限。\n重新開啟前請先備份修改。",
      "儲存空間不足，修改尚未儲存。\n請先備份，再釋放空間。",
      "儲存逾時，修改尚未儲存。\n請先備份，稍後再試。",
      "無法讀取資料，請先備份修改。\n再重新開啟頁面。",
      "資料無法讀取，目前為暫存資料。\n請從備份選單還原。",
      "資料版本較新，請先更新應用程式。",
      "其他頁面已更新資料。\n請備份本頁修改後重新開啟。",
      "修改尚未儲存。\n請先備份並檢查儲存權限。",
      "暫時無法恢復儲存。\n請備份目前修改後重新開啟。",
    ],
    "zh-HK": [
      "其他視窗正在編輯，儲存已暫停。\n請關閉其他 HWorkTime 頁面。",
      "瀏覽器儲存無法使用，請檢查權限。\n重新開啟前請先備份修改。",
      "儲存空間不足，修改尚未儲存。\n請先備份，再釋放空間。",
      "儲存逾時，修改尚未儲存。\n請先備份，稍後再試。",
      "無法讀取資料，請先備份修改。\n再重新開啟頁面。",
      "資料無法讀取，目前為暫存資料。\n請從備份選單還原。",
      "資料版本較新，請先更新應用程式。",
      "其他頁面已更新資料。\n請備份本頁修改後重新開啟。",
      "修改尚未儲存。\n請先備份並檢查儲存權限。",
      "暫時無法恢復儲存。\n請備份目前修改後重新開啟。",
    ],
    en: [
      "Saving paused: another window is editing.\nClose other HWorkTime pages.",
      "Storage unavailable. Check permissions.\nBack up changes before reopening.",
      "Storage full. Changes are not saved.\nBack up, then free up space.",
      "Saving timed out. Changes are not saved.\nBack up and try again later.",
      "Saved data could not be read.\nBack up changes before reopening.",
      "Showing temporary data.\nRestore a copy from the backup menu.",
      "Newer data version. Update HWorkTime.",
      "Another page saved newer data.\nBack up this window, then reopen.",
      "Changes are not saved.\nBack up and check storage permissions.",
      "Saving could not resume.\nBack up changes, then reopen.",
    ],
    ja: [
      "別のウィンドウが編集中のため保存を停止中です。\n他の HWorkTime ページを閉じてください。",
      "保存領域にアクセスできません。権限を確認し、\n開き直す前に変更をバックアップしてください。",
      "空き容量不足のため未保存です。\nバックアップ後に空き容量を確保してください。",
      "保存がタイムアウトし、変更は未保存です。\nバックアップ後に再度お試しください。",
      "保存データを読み込めません。\n変更をバックアップして開き直してください。",
      "一時データを表示しています。\nバックアップメニューから復元してください。",
      "新しい形式のデータです。アプリを更新してください。",
      "別のページで新しいデータが保存されました。\n変更をバックアップして開き直してください。",
      "変更は未保存です。\nバックアップし、保存権限を確認してください。",
      "保存を再開できません。\n変更をバックアップして開き直してください。",
    ],
    ko: [
      "다른 창에서 편집 중이라 저장을 중지했습니다.\n다른 HWorkTime 페이지를 닫아 주세요.",
      "저장소에 접근할 수 없습니다. 권한을 확인하세요.\n다시 열기 전에 변경 내용을 백업하세요.",
      "저장 공간이 부족해 저장되지 않았습니다.\n백업한 다음 여유 공간을 확보하세요.",
      "저장 시간이 초과되어 저장되지 않았습니다.\n백업한 다음 나중에 다시 시도하세요.",
      "저장된 데이터를 읽을 수 없습니다.\n변경 내용을 백업한 다음 다시 여세요.",
      "임시 데이터를 표시하고 있습니다.\n백업 메뉴에서 사본을 복원하세요.",
      "최신 버전의 데이터입니다. 앱을 업데이트하세요.",
      "다른 페이지에서 새 데이터를 저장했습니다.\n현재 변경 내용을 백업한 다음 다시 여세요.",
      "변경 내용이 저장되지 않았습니다.\n백업한 다음 저장 권한을 확인하세요.",
      "저장을 재개할 수 없습니다.\n변경 내용을 백업한 다음 다시 여세요.",
    ],
  };
  for (const [language, values] of Object.entries(labels))
    keys.forEach((key, index) => {
      WorkTimeApp.data.locales[language]["storageNotice." + key] =
        values[index];
    });
})();
// Persistent notification headings; descriptions retain their existing copy.
(() => {
  const keys = [
    "storageTitle",
    "timeTitle",
    "oaTitle",
    "setupTitle",
    "yearTitle",
    "feedbackTitle",
    "errorTitle",
    "warningTitle",
    "summary",
    "errors",
    "warnings",
    "notices",
  ];
  const labels = {
    "zh-CN": [
      "存储异常",
      "打卡时间异常",
      "导入待更新",
      "作息待完善",
      "节假日提示",
      "操作通知",
      "操作未完成",
      "操作提醒",
      "通知统计",
      "错误",
      "警告",
      "通知",
    ],
    "zh-TW": [
      "儲存異常",
      "打卡時間異常",
      "匯入待更新",
      "作息待完善",
      "假日提示",
      "操作通知",
      "操作未完成",
      "操作提醒",
      "通知統計",
      "錯誤",
      "警告",
      "通知",
    ],
    "zh-HK": [
      "儲存異常",
      "打卡時間異常",
      "匯入待更新",
      "作息待完善",
      "假期提示",
      "操作通知",
      "操作未完成",
      "操作提醒",
      "通知統計",
      "錯誤",
      "警告",
      "通知",
    ],
    en: [
      "Storage issue",
      "Check attendance times",
      "Update OA data",
      "Complete schedule settings",
      "Holiday data notice",
      "Activity update",
      "Action incomplete",
      "Action reminder",
      "Notification counts",
      "Errors",
      "Warnings",
      "Notices",
    ],
    ja: [
      "保存に関する問題",
      "打刻時刻の異常",
      "OA データの更新が必要です",
      "勤務設定を完了してください",
      "祝日データのお知らせ",
      "操作のお知らせ",
      "操作が完了しませんでした",
      "操作の注意事項",
      "通知の件数",
      "エラー",
      "警告",
      "通知",
    ],
    ko: [
      "저장 문제",
      "출퇴근 시간 이상",
      "OA 데이터 업데이트 필요",
      "근무 설정을 완료해 주세요",
      "공휴일 데이터 안내",
      "작업 알림",
      "작업 미완료",
      "작업 주의 사항",
      "알림 개수",
      "오류",
      "경고",
      "알림",
    ],
  };
  for (const [language, values] of Object.entries(labels))
    keys.forEach((key, index) => {
      WorkTimeApp.data.locales[language]["notifications." + key] =
        values[index];
    });
})();
for (const [language, [all, noMatches, clearNonErrors]] of Object.entries({
  "zh-CN": ["全部", "暂无此类通知", "清除非错误通知"],
  "zh-TW": ["全部", "暫無此類通知", "清除非錯誤通知"],
  "zh-HK": ["全部", "暫無此類通知", "清除非錯誤通知"],
  en: [
    "All",
    "No notifications in this category",
    "Clear non-error notifications",
  ],
  ja: ["すべて", "この種類の通知はありません", "エラー以外の通知を削除"],
  ko: ["전체", "이 유형의 알림이 없습니다", "오류 이외의 알림 삭제"],
})) {
  WorkTimeApp.data.locales[language]["notifications.all"] = all;
  WorkTimeApp.data.locales[language]["notifications.noMatches"] = noMatches;
  WorkTimeApp.data.locales[language]["notifications.clearNonErrors"] =
    clearNonErrors;
}
// The notification empty state shares the countdown's calm, centered treatment.
for (const [language, label] of Object.entries({
  "zh-CN": "一切正常",
  "zh-TW": "一切正常",
  "zh-HK": "一切正常",
  en: "All clear",
  ja: "すべて正常です",
  ko: "모두 정상이에요",
})) {
  WorkTimeApp.data.locales[language]["notifications.allClear"] = label;
}
// Small calendar celebrations use the same event data in cards and tooltips.
(() => {
  const keys = [
    "winter-solstice",
    "winter-solsticeNote",
    "autumn-tea",
    "autumn-teaNote",
    "holiday-eve",
    "holiday-eveShort",
    "holiday-eveVacation",
    "holiday-eveNote",
    "holiday-eveAtLeastNote",
    "holiday-eveLeave",
    "milestone",
    "milestoneNote",
  ];
  const labels = {
    "zh-CN": [
      "冬至",
      "记得吃饺子",
      "秋天第一杯奶茶",
      "立秋，来杯奶茶",
      "长假前夕",
      "小长假前夕",
      "度假前夕",
      "明天开始，休息 {days} 天",
      "明天开始，至少休息 {days} 天",
      "含请假 {leaveDays} 天",
      "入职第 {count} 天",
      "自然日累计，含入职当天",
    ],
    "zh-TW": [
      "冬至",
      "記得吃餃子",
      "秋天第一杯奶茶",
      "立秋，來杯奶茶",
      "長假前夕",
      "小長假前夕",
      "度假前夕",
      "明天開始，休息 {days} 天",
      "明天開始，至少休息 {days} 天",
      "含請假 {leaveDays} 天",
      "到職第 {count} 天",
      "按日曆天數計，含到職當天",
    ],
    "zh-HK": [
      "冬至",
      "記得吃餃子",
      "秋天第一杯奶茶",
      "立秋，來杯奶茶",
      "長假前夕",
      "小長假前夕",
      "度假前夕",
      "明天開始，休息 {days} 天",
      "明天開始，至少休息 {days} 天",
      "含請假 {leaveDays} 天",
      "入職第 {count} 天",
      "按日曆天數計，含入職當天",
    ],
    en: [
      "Winter solstice",
      "Time for dumplings",
      "Autumn's first milk tea",
      "Start of Autumn · Tea time",
      "Before a long break",
      "Before a short break",
      "Before a vacation",
      "A {days}-day break starts tomorrow",
      "At least {days} days off from tomorrow",
      "Includes {leaveDays} leave days",
      "Day {count} since joining",
      "Calendar days · First day included",
    ],
    ja: [
      "冬至",
      "餃子をどうぞ",
      "秋の最初のミルクティー",
      "立秋にミルクティーを",
      "大型連休の前日",
      "短い連休の前日",
      "バカンス前日",
      "明日から{days}連休",
      "明日から{days}日以上の連休",
      "休暇{leaveDays}日を含む",
      "入社から {count} 日目",
      "入社日を含む暦日で集計",
    ],
    ko: [
      "동지",
      "만두를 즐겨 보세요",
      "가을 첫 밀크티",
      "입추에는 밀크티 한 잔",
      "긴 연휴 전날",
      "짧은 연휴 전날",
      "휴가 전날",
      "내일부터 {days}일 연휴",
      "내일부터 {days}일 이상 연휴",
      "휴가 {leaveDays}일 포함",
      "입사 {count}일째",
      "입사일 포함, 달력 일수 기준",
    ],
  };
  for (const [language, values] of Object.entries(labels))
    keys.forEach((key, index) => {
      WorkTimeApp.data.locales[language]["calendarMarker." + key] =
        values[index];
    });
})();
for (const [language, label] of Object.entries({
  "zh-CN": "跨日衔接",
  "zh-TW": "跨日銜接",
  "zh-HK": "跨日銜接",
  en: "Overnight continuation",
  ja: "日付をまたぐ継続",
  ko: "자정을 넘겨 이어짐",
})) {
  WorkTimeApp.data.locales[language]["analysis.midnightContinuation"] = label;
}
// Overtime application fields and recoverable errors.
for (const [language, label] of Object.entries({
  "zh-CN": "申报表",
  "zh-TW": "申報表",
  "zh-HK": "申報表",
  en: "Form",
  ja: "申請書",
  ko: "신청서",
})) {
  WorkTimeApp.data.locales[language]["overtime.form"] = label;
}
(() => {
  const keys = [
    "title",
    "projectGroup",
    "name",
    "employeeId",
    "overtimeDate",
    "officeLocation",
    "overtimePeriod",
    "start",
    "end",
    "endNextDay",
    "expectedHours",
    "overtimeContent",
    "projectName",
    "overtimeDays",
    "averageHours",
    "requirementScreenshot",
    "nameShort",
    "employeeIdShort",
    "employeeTab",
    "projectTab",
    "fieldComplete",
    "fieldIncomplete",
    "overtimeDateLabel",
    "overtimePeriodShort",
    "officeLocationShort",
    "expectedHoursLabel",
    "overtimeContentShort",
    "projectNameShort",
    "averageHoursLabel",
    "imageOr",
    "pasteImage",
    "chooseImage",
    "previewImage",
    "removeImage",
    "exit",
    "loadTemplate",
    "replaceTemplate",
    "download",
    "storageWarning",
    "requiredField",
    "requiredStart",
    "requiredEnd",
    "requiredScreenshot",
    "invalidPeriod",
    "invalidHours",
    "templateRequired",
    "templateParseError",
    "templateExtension",
    "templateTooLarge",
    "templateReadFailed",
    "templateParserUnavailable",
    "templateArchive",
    "templateEncryptedOrLegacy",
    "invalidTemplate",
    "unknownPlaceholder",
    "screenshotCell",
    "missingScreenshot",
    "invalidImage",
    "exportFailed",
    "close",
    "ocrFill",
    "ocrWorking",
    "ocrRetry",
    "ocrFailed",
    "ocrEmpty",
    "ocrFiltered",
    "ocrNeedsSite",
  ];
  const rows = {
    "zh-CN": [
      "申报加班",
      "项目组",
      "员工姓名",
      "员工工号",
      "延长服务日期",
      "延长服务地点",
      "延长服务时间段",
      "开始",
      "结束",
      "次日结束",
      "预计延长服务时长（小时）",
      "延长服务原因",
      "收益PDU/项目名称",
      "累计延长服务天数（当月第几天加班）",
      "平均延长服务时长（截至周四，小时）",
      "指令性截图",
      "姓名",
      "工号",
      "姓名",
      "项目",
      "已填写",
      "未填写",
      "加班日期 {date}",
      "加班时间段",
      "地点",
      " - 预计{hours}h",
      "延长服务原因",
      "项目名称",
      "平均工时",
      "或者",
      "粘贴截图",
      "选择图片",
      "预览截图",
      "删除截图",
      "退出",
      "载入模板",
      "更换模板",
      "下载申请表",
      "部分本地缓存无法读取或保存，当前页面仍可填写和下载；下次可能需要重新输入或载入模板。",
      "请填写{field}",
      "请填写开始时间",
      "请填写结束时间",
      "请添加截图",
      "请填写有效的日期和起止时间，开始和结束时间不能相同。",
      "请输入有效的平均工时数字。",
      "请先载入 Excel 模板。",
      "模板解析错误 · {reason}",
      "文件后缀须为 .xlsx",
      "模板超过 20 MB",
      "无法读取所选文件",
      "无法加载解析组件",
      "无法解压工作簿",
      "文件已加密或使用旧版格式",
      "工作簿结构不完整或不受支持",
      "未知占位符 {placeholder}",
      "截图占位符须独占可见单元格或合并区域",
      "缺少 {{requirementScreenshot}}",
      "无法读取图片，请选择不超过 20 MB 的 PNG、JPEG 或 WebP 图片。",
      "申请表生成失败，请检查模板后重试。",
      "关闭申报加班",
      "将截图文字填入原因",
      "正在识别截图文字",
      "重新识别截图文字",
      "截图识别失败，可点击右侧按钮重试。",
      "截图中未识别到文字。",
      "未筛出可填入的正文。",
      "请通过站点打开加班申报以识别截图。",
    ],
    en: [
      "Apply for overtime",
      "Project team",
      "Employee name",
      "Employee ID",
      "Extended service date",
      "Extended service location",
      "Extended service time window",
      "Start",
      "End",
      "End the next day",
      "Expected extended service duration (hours)",
      "Reason for extended service",
      "Benefiting PDU / project name",
      "Extended service day of the month",
      "Average extended service duration through Thursday (hours)",
      "Screenshot",
      "Name",
      "ID",
      "Name",
      "Project",
      "Complete",
      "Incomplete",
      "Overtime date {date}",
      "Overtime period",
      "Location",
      " - Est. {hours}h",
      "Reason",
      "Project name",
      "Average hours",
      "or",
      "Paste screenshot",
      "Choose image",
      "Preview screenshot",
      "Delete screenshot",
      "Exit",
      "Load template",
      "Replace template",
      "Download form",
      "Some local data could not be read or saved. You can still fill in and download this form; you may need to enter values or load a template again next time.",
      "Please fill in {field}.",
      "Please enter the start time.",
      "Please enter the end time.",
      "Please add a screenshot.",
      "Enter a valid date and distinct start and end times.",
      "Enter a valid number for average hours.",
      "Load an Excel template first.",
      "Template parsing error · {reason}",
      "Expected a .xlsx file",
      "Template exceeds 20 MB",
      "Could not read the selected file",
      "Could not load the template parser",
      "Could not unpack the workbook",
      "Encrypted or legacy Excel format",
      "Incomplete or unsupported workbook structure",
      "Unknown placeholder {placeholder}",
      "Screenshot placeholder must occupy its own visible cell or merged area",
      "Missing {{requirementScreenshot}}",
      "Could not read the image. Choose a PNG, JPEG or WebP image up to 20 MB.",
      "Could not generate the form. Check the template and retry.",
      "Close overtime application",
      "Fill reason with screenshot text",
      "Recognizing screenshot text",
      "Retry text recognition",
      "Could not recognize the screenshot. Use the button to retry.",
      "No text was found in the screenshot.",
      "No message text remained after filtering.",
      "Open the site to recognize text from screenshots.",
    ],
    "zh-TW": [
      "申報加班",
      "專案組",
      "員工姓名",
      "員工編號",
      "延長服務日期",
      "延長服務地點",
      "延長服務時段",
      "開始",
      "結束",
      "隔日結束",
      "預計延長服務時數（小時）",
      "延長服務原因",
      "受益 PDU／專案名稱",
      "累計延長服務天數（當月第幾天加班）",
      "平均延長服務時數（截至週四，小時）",
      "指令性截圖",
      "姓名",
      "編號",
      "姓名",
      "專案",
      "已填寫",
      "未填寫",
      "加班日期 {date}",
      "加班時段",
      "地點",
      " - 預計{hours}h",
      "延長服務原因",
      "專案名稱",
      "平均工時",
      "或者",
      "貼上截圖",
      "選擇圖片",
      "預覽截圖",
      "刪除截圖",
      "離開",
      "載入範本",
      "更換範本",
      "下載申請表",
      "部分本機快取無法讀取或儲存，目前仍可填寫和下載；下次可能需要重新輸入或載入範本。",
      "請填寫{field}",
      "請填寫開始時間",
      "請填寫結束時間",
      "請加入截圖",
      "請填寫有效的日期與起訖時間，開始和結束時間不可相同。",
      "請輸入有效的平均工時數字。",
      "請先載入 Excel 範本。",
      "範本解析錯誤 · {reason}",
      "副檔名須為 .xlsx",
      "範本超過 20 MB",
      "無法讀取所選檔案",
      "無法載入解析元件",
      "無法解壓縮活頁簿",
      "檔案已加密或使用舊版格式",
      "活頁簿結構不完整或不受支援",
      "未知的預留位置 {placeholder}",
      "截圖預留位置須獨佔可見儲存格或合併區域",
      "缺少 {{requirementScreenshot}}",
      "無法讀取圖片，請選擇不超過 20 MB 的 PNG、JPEG 或 WebP 圖片。",
      "申請表產生失敗，請檢查範本後重試。",
      "關閉申報加班",
      "將截圖文字填入原因",
      "正在辨識截圖文字",
      "重新辨識截圖文字",
      "無法辨識截圖，請點選右側按鈕再試一次。",
      "截圖中未辨識到文字。",
      "未篩出可填入的正文。",
      "請透過網站開啟加班申報以辨識截圖。",
    ],
    "zh-HK": [
      "申報加班",
      "項目組",
      "員工姓名",
      "員工編號",
      "延長服務日期",
      "延長服務地點",
      "延長服務時段",
      "開始",
      "結束",
      "翌日結束",
      "預計延長服務時數（小時）",
      "延長服務原因",
      "受益 PDU／項目名稱",
      "累計延長服務天數（當月第幾天加班）",
      "平均延長服務時數（截至周四，小時）",
      "指令性截圖",
      "姓名",
      "編號",
      "姓名",
      "項目",
      "已填寫",
      "未填寫",
      "加班日期 {date}",
      "加班時段",
      "地點",
      " - 預計{hours}h",
      "延長服務原因",
      "項目名稱",
      "平均工時",
      "或者",
      "貼上截圖",
      "選擇圖片",
      "預覽截圖",
      "刪除截圖",
      "退出",
      "載入範本",
      "更換範本",
      "下載申請表",
      "部分本機快取無法讀取或儲存，目前仍可填寫和下載；下次可能需要重新輸入或載入範本。",
      "請填寫{field}",
      "請填寫開始時間",
      "請填寫結束時間",
      "請加入截圖",
      "請填寫有效的日期及起止時間，開始和結束時間不可相同。",
      "請輸入有效的平均工時數字。",
      "請先載入 Excel 範本。",
      "範本解析錯誤 · {reason}",
      "副檔名須為 .xlsx",
      "範本超過 20 MB",
      "無法讀取所選檔案",
      "無法載入解析元件",
      "無法解壓縮活頁簿",
      "檔案已加密或使用舊版格式",
      "活頁簿結構不完整或不受支援",
      "未知佔位符 {placeholder}",
      "截圖佔位符須獨佔可見儲存格或合併區域",
      "缺少 {{requirementScreenshot}}",
      "無法讀取圖片，請選擇不超過 20 MB 的 PNG、JPEG 或 WebP 圖片。",
      "申請表產生失敗，請檢查範本後重試。",
      "關閉申報加班",
      "將截圖文字填入原因",
      "正在辨識截圖文字",
      "重新辨識截圖文字",
      "截圖辨識失敗，請按右側按鈕重試。",
      "截圖中未辨識到文字。",
      "未篩出可填入的正文。",
      "請透過網站開啟加班申報以辨識截圖。",
    ],
    ja: [
      "残業申請",
      "プロジェクト班",
      "社員氏名",
      "社員番号",
      "残業日",
      "残業場所",
      "残業時間帯",
      "開始",
      "終了",
      "翌日終了",
      "残業予定時間（時間）",
      "残業理由",
      "対象 PDU／プロジェクト名",
      "当月の累計残業日数",
      "木曜日までの平均残業時間（時間）",
      "スクリーンショット",
      "氏名",
      "社員番号",
      "氏名",
      "プロジェクト",
      "入力済み",
      "未入力",
      "残業日 {date}",
      "残業時間帯",
      "場所",
      " - 予定{hours}h",
      "理由",
      "プロジェクト名",
      "平均時間",
      "または",
      "スクリーンショットを貼り付け",
      "画像を選択",
      "スクリーンショットを表示",
      "スクリーンショットを削除",
      "閉じる",
      "テンプレート読込",
      "テンプレートを変更",
      "申請書をダウンロード",
      "一部のローカルデータを読み取りまたは保存できませんでした。入力とダウンロードは可能ですが、次回は再入力やテンプレートの再読込が必要になる場合があります。",
      "{field}を入力してください。",
      "開始時刻を入力してください。",
      "終了時刻を入力してください。",
      "スクリーンショットを追加してください。",
      "有効な日付と、異なる開始・終了時刻を入力してください。",
      "平均時間に有効な数値を入力してください。",
      "先に Excel テンプレートを読み込んでください。",
      "テンプレートの解析エラー · {reason}",
      "拡張子が .xlsx ではありません",
      "テンプレートが 20 MB を超えています",
      "選択したファイルを読み取れません",
      "解析機能を読み込めません",
      "ブックを展開できません",
      "暗号化または旧形式のファイルです",
      "ブックの構造が不完全か未対応です",
      "不明なプレースホルダー {placeholder}",
      "画像用プレースホルダーが表示セルまたは結合領域を単独で占めていません",
      "{{requirementScreenshot}} がありません",
      "画像を読み込めません。20 MB以下の PNG・JPEG・WebP を選択してください。",
      "申請書を生成できませんでした。テンプレートを確認して再試行してください。",
      "残業申請を閉じる",
      "スクリーンショットの文字を理由欄に入力",
      "スクリーンショットの文字を認識中",
      "文字認識をやり直す",
      "文字認識に失敗しました。右のボタンで再試行できます。",
      "スクリーンショットに文字が見つかりませんでした。",
      "絞り込み後に入力できる本文がありませんでした。",
      "サイトで残業申請を開くと文字認識を使用できます。",
    ],
    ko: [
      "초과 근무 신청",
      "프로젝트팀",
      "직원 이름",
      "사번",
      "초과 근무 날짜",
      "초과 근무 장소",
      "초과 근무 시간대",
      "시작",
      "종료",
      "다음 날 종료",
      "예상 초과 근무 시간(시간)",
      "초과 근무 사유",
      "수혜 PDU/프로젝트명",
      "이번 달 누적 초과 근무 일수",
      "목요일까지의 평균 초과 근무 시간(시간)",
      "스크린샷",
      "이름",
      "사번",
      "이름",
      "프로젝트",
      "입력 완료",
      "미입력",
      "초과 근무일 {date}",
      "초과 근무 시간대",
      "장소",
      " - 예상 {hours}h",
      "사유",
      "프로젝트명",
      "평균 근무 시간",
      "또는",
      "스크린샷 붙여넣기",
      "이미지 선택",
      "스크린샷 미리보기",
      "스크린샷 삭제",
      "나가기",
      "템플릿 불러오기",
      "템플릿 교체",
      "신청서 다운로드",
      "일부 로컬 데이터를 읽거나 저장하지 못했습니다. 입력과 다운로드는 가능하지만 다음에 다시 입력하거나 템플릿을 불러와야 할 수 있습니다.",
      "{field} 항목을 입력하세요.",
      "시작 시간을 입력하세요.",
      "종료 시간을 입력하세요.",
      "스크린샷을 추가하세요.",
      "올바른 날짜와 서로 다른 시작 및 종료 시간을 입력하세요.",
      "평균 시간에 올바른 숫자를 입력하세요.",
      "먼저 Excel 템플릿을 불러오세요.",
      "템플릿 분석 오류 · {reason}",
      "파일 확장자가 .xlsx가 아닙니다",
      "템플릿이 20 MB를 초과합니다",
      "선택한 파일을 읽을 수 없습니다",
      "템플릿 분석 기능을 불러올 수 없습니다",
      "통합 문서의 압축을 풀 수 없습니다",
      "암호화되었거나 이전 Excel 형식입니다",
      "통합 문서 구조가 불완전하거나 지원되지 않습니다",
      "알 수 없는 자리표시자 {placeholder}",
      "이미지 자리표시자가 표시되는 셀이나 병합 영역을 단독으로 차지하지 않습니다",
      "{{requirementScreenshot}}이 없습니다",
      "이미지를 읽을 수 없습니다. 20 MB 이하의 PNG, JPEG 또는 WebP 이미지를 선택하세요.",
      "신청서를 생성하지 못했습니다. 템플릿을 확인하고 다시 시도하세요.",
      "초과 근무 신청 닫기",
      "스크린샷 텍스트를 사유에 입력",
      "스크린샷 텍스트 인식 중",
      "텍스트 인식 다시 시도",
      "텍스트 인식에 실패했습니다. 오른쪽 버튼으로 다시 시도하세요.",
      "스크린샷에서 텍스트를 찾지 못했습니다.",
      "필터링 후 입력할 본문이 없습니다.",
      "사이트에서 초과 근무 신청을 열어 텍스트를 인식하세요.",
    ],
  };
  for (const [language, values] of Object.entries(rows))
    keys.forEach((key, index) => {
      WorkTimeApp.data.locales[language]["overtime." + key] = values[index];
    });
})();
(() => {
  const rows = {
    "zh-CN": [
      "分类",
      "按月合并",
      "已按月合并为 {months} 次导入，共 {dates} 个有效日期",
      "已按月份分类",
      "合并保存失败，原记录已保留，请重试",
      "知道了",
    ],
    en: [
      "Classify",
      "Merge by month",
      "Merged into {months} monthly imports with {dates} valid dates.",
      "Already classified by month.",
      "Could not save the merge. Original records were kept. Please retry.",
      "OK",
    ],
    "zh-TW": [
      "分類",
      "按月合併",
      "已按月合併為 {months} 次匯入，共 {dates} 個有效日期",
      "已按月份分類",
      "合併儲存失敗，原記錄已保留，請重試",
      "知道了",
    ],
    "zh-HK": [
      "分類",
      "按月合併",
      "已按月合併為 {months} 次匯入，共 {dates} 個有效日期",
      "已按月份分類",
      "合併儲存失敗，原記錄已保留，請重試",
      "知道了",
    ],
    ko: [
      "분류",
      "월별 병합",
      "월별 가져오기 {months}개, 유효 날짜 {dates}개로 병합했습니다.",
      "이미 월별로 분류되어 있습니다.",
      "병합 결과를 저장하지 못했습니다. 원본 기록은 유지됩니다. 다시 시도하세요.",
      "확인",
    ],
    ja: [
      "分類",
      "月別に統合",
      "月別の取込{months}件、有効な日付{dates}日分に統合しました。",
      "すでに月別に分類されています。",
      "統合結果を保存できませんでした。元の記録は保持されています。再試行してください。",
      "OK",
    ],
  };
  for (const [
    language,
    [merge, mergeByMonth, success, unchanged, failed, acknowledge],
  ] of Object.entries(rows))
    Object.assign(WorkTimeApp.data.locales[language], {
      "import.merge": merge,
      "import.mergeByMonth": mergeByMonth,
      "import.mergeSuccess": success,
      "import.mergeUnchanged": unchanged,
      "import.mergeFailed": failed,
      "import.acknowledge": acknowledge,
    });
})();
(() => {
  const rows = {
    "zh-CN": [
      "按月合并导入记录？\n重复日期保留最新记录。",
      "确认合并",
      "导入记录已删除。",
    ],
    "zh-TW": [
      "按月合併匯入記錄？\n重複日期保留最新記錄。",
      "確認合併",
      "匯入記錄已刪除。",
    ],
    "zh-HK": [
      "按月合併匯入記錄？\n重複日期保留最新記錄。",
      "確認合併",
      "匯入記錄已刪除。",
    ],
    en: [
      "Merge imports by month?\nKeep the latest record for duplicate dates.",
      "Confirm merge",
      "Import deleted.",
    ],
    ja: [
      "取込を月別に統合しますか？\n重複する日付は最新の記録を残します。",
      "統合を確認",
      "取込を削除しました。",
    ],
    ko: [
      "가져오기 기록을 월별로 병합할까요?\n중복 날짜는 최신 기록을 유지합니다.",
      "병합 확인",
      "가져오기 기록을 삭제했습니다.",
    ],
  };
  for (const [language, [prompt, confirm, deleted]] of Object.entries(rows))
    Object.assign(WorkTimeApp.data.locales[language], {
      "import.mergePrompt": prompt,
      "import.confirmMerge": confirm,
      "import.deleteSuccess": deleted,
    });
})();
(() => {
  const rows = {
    "zh-CN": ["导入历史读取失败，请重试。", "暂无导入历史"],
    "zh-TW": ["匯入歷史讀取失敗，請重試。", "暫無匯入歷史"],
    "zh-HK": ["匯入歷史讀取失敗，請重試。", "暫無匯入歷史"],
    en: ["Could not load import history. Please retry.", "No import history"],
    ja: [
      "取込履歴を読み込めませんでした。再試行してください。",
      "取込履歴はありません",
    ],
    ko: [
      "가져오기 기록을 불러오지 못했습니다. 다시 시도하세요.",
      "가져오기 기록이 없습니다",
    ],
  };
  for (const [language, [failed, empty]] of Object.entries(rows))
    Object.assign(WorkTimeApp.data.locales[language], {
      "import.historyLoadFailed": failed,
      "import.historyEmpty": empty,
    });
})();
(() => {
  const labels = {
    "zh-CN": "工作日记录：{recorded}/{count}",
    "zh-TW": "工作日記錄：{recorded}/{count}",
    "zh-HK": "工作日記錄：{recorded}/{count}",
    en: "Workday records: {recorded}/{count}",
    ja: "営業日の記録：{recorded}/{count}",
    ko: "근무일 기록: {recorded}/{count}",
  };
  for (const [language, label] of Object.entries(labels))
    WorkTimeApp.data.locales[language]["import.monthWorkdays"] = label;
})();
(() => {
  const labels = {
    "zh-CN": "导入时间：{time}",
    "zh-TW": "匯入時間：{time}",
    "zh-HK": "匯入時間：{time}",
    en: "Imported at: {time}",
    ja: "取込日時：{time}",
    ko: "가져온 시간: {time}",
  };
  for (const [language, label] of Object.entries(labels))
    WorkTimeApp.data.locales[language]["import.importedAt"] = label;
})();
(() => {
  const labels = {
    "zh-CN": ["经典黑", "樱花粉"],
    "zh-TW": ["經典黑", "櫻花粉"],
    "zh-HK": ["經典黑", "櫻花粉"],
    en: ["Classic black", "Cherry blossom pink"],
    ja: ["クラシックブラック", "桜ピンク"],
    ko: ["클래식 블랙", "벚꽃 핑크"],
  };
  for (const [language, [black, pink]] of Object.entries(labels))
    Object.assign(WorkTimeApp.data.locales[language], {
      "theme.black": black,
      "theme.pink": pink,
    });
})();
(() => {
  const labels = {
    "zh-CN": "等下班",
    "zh-TW": "等下班",
    "zh-HK": "等下班",
    en: "Awaiting clock-out",
    ja: "退勤待ち",
    ko: "퇴근 대기",
  };
  for (const [language, label] of Object.entries(labels))
    WorkTimeApp.data.locales[language]["status.waitingForEnd"] = label;
})();
(() => {
  const labels = {
    "zh-CN": ["疑似旷工", "考勤异常"],
    "zh-TW": ["疑似曠工", "出勤異常"],
    "zh-HK": ["疑似曠工", "考勤異常"],
    en: ["Possible unexcused absence", "Attendance issue"],
    ja: ["無断欠勤の疑い", "打刻不備"],
    ko: ["무단결근 의심", "출퇴근 기록 이상"],
  };
  for (const [language, [suspectedLeave, missingPunch]] of Object.entries(
    labels,
  ))
    Object.assign(WorkTimeApp.data.locales[language], {
      "status.suspectedLeave": suspectedLeave,
      "status.missingPunch": missingPunch,
    });
})();
(() => {
  const labels = {
    "zh-CN": "自动朗读",
    en: "Automatic reading",
    "zh-TW": "自動朗讀",
    "zh-HK": "自動朗讀",
    ja: "自動読み上げ",
    ko: "자동 읽기",
  };
  for (const [language, label] of Object.entries(labels))
    WorkTimeApp.data.locales[language]["vocabulary.autoRead"] = label;
})();
(() => {
  const labels = {
    "zh-CN": "距离放假还有 {days} 个工作日",
    "zh-TW": "距離放假還有 {days} 個工作日",
    "zh-HK": "距離放假還有 {days} 個工作天",
    en: "Workdays until the break: {days}",
    ja: "休みまでの出勤日数はあと {days} 日",
    ko: "휴가까지 남은 근무일 {days}일",
  };
  for (const [locale, label] of Object.entries(labels))
    WorkTimeApp.data.locales[locale]["calendar.holidayCountdown"] = label;
})();
(() => {
  const catalogs = {
    "zh-CN": ["申报加班时长", "参考 {date} 的日均加班工时"],
    "zh-TW": ["申報加班時長", "參考 {date} 的日均加班工時"],
    "zh-HK": ["申報加班時長", "參考 {date} 的日均加班工時"],
    en: ["Declared overtime", "Average daily overtime as of {date}"],
    ja: ["申告用の残業時間", "{date} 時点の平均残業時間"],
    ko: ["신고용 초과 근무 시간", "{date} 기준 일평균 초과 근무 시간"],
  };
  for (const [locale, [label, reference]] of Object.entries(catalogs)) {
    WorkTimeApp.data.locales[locale]["calendar.plannedHours"] = label;
    WorkTimeApp.data.locales[locale]["calendar.plannedHoursReference"] =
      reference;
  }
})();

(() => {
  const messages = {
    "zh-CN": "补充请假",
    "zh-TW": "補充請假",
    "zh-HK": "補充請假",
    en: "Add past leave",
    ja: "過去の休暇を追加",
    ko: "지난 휴가 추가",
  };
  for (const [locale, message] of Object.entries(messages))
    WorkTimeApp.data.locales[locale]["editor.supplementLeave"] = message;
})();

(() => {
  const messages = {
    "zh-CN": "已自动填入剪切板记录",
    "zh-TW": "已自動填入剪貼簿記錄",
    "zh-HK": "已自動填入剪貼簿記錄",
    en: "Clipboard records filled automatically",
    ja: "クリップボードの記録を自動入力しました",
    ko: "클립보드 기록을 자동으로 입력했습니다",
  };
  for (const [locale, message] of Object.entries(messages))
    WorkTimeApp.data.locales[locale]["import.clipboardAutofilled"] = message;
})();

(() => {
  const keys = [
    "matchHeading",
    "matchEmpty",
    "matchRecord",
    "victory",
    "defeat",
    "local",
    "sideVictory",
    "xSide",
    "oSide",
  ];
  const catalogs = {
    "zh-CN": [
      "对局记录",
      "暂无对局记录",
      "对局记录-{date}-{detail}-{result}",
      "胜利",
      "失败",
      "人人对战",
      "{side}胜利",
      "X方",
      "O方",
    ],
    "zh-TW": [
      "對局記錄",
      "暫無對局記錄",
      "對局記錄-{date}-{detail}-{result}",
      "勝利",
      "失敗",
      "雙人對戰",
      "{side}勝利",
      "X方",
      "O方",
    ],
    "zh-HK": [
      "對局記錄",
      "暫無對局記錄",
      "對局記錄-{date}-{detail}-{result}",
      "勝利",
      "失敗",
      "雙人對戰",
      "{side}勝利",
      "X方",
      "O方",
    ],
    en: [
      "Match history",
      "No completed matches",
      "Match-{date}-{detail}-{result}",
      "Victory",
      "Defeat",
      "Local multiplayer",
      "{side} wins",
      "X",
      "O",
    ],
    ja: [
      "対局履歴",
      "対局履歴はありません",
      "対局記録-{date}-{detail}-{result}",
      "勝利",
      "敗北",
      "二人対戦",
      "{side}の勝利",
      "X側",
      "O側",
    ],
    ko: [
      "대국 기록",
      "완료된 대국이 없습니다",
      "대국 기록-{date}-{detail}-{result}",
      "승리",
      "패배",
      "2인 대전",
      "{side} 승리",
      "X 측",
      "O 측",
    ],
  };
  for (const [language, values] of Object.entries(catalogs))
    keys.forEach((key, index) => {
      WorkTimeApp.data.locales[language]["games.history." + key] =
        values[index];
    });
})();

(() => {
  const keys = [
    "heading",
    "empty",
    "record",
    "replay",
    "play",
    "pause",
    "previous",
    "next",
    "exit",
  ];
  const catalogs = {
    "zh-CN": [
      "通关记录",
      "暂无通关记录",
      "通关记录-{steps}步-{date}",
      "回放",
      "播放",
      "暂停",
      "上一步",
      "下一步",
      "退出回放",
    ],
    "zh-TW": [
      "通關記錄",
      "暫無通關記錄",
      "通關記錄-{steps}步-{date}",
      "重播",
      "播放",
      "暫停",
      "上一步",
      "下一步",
      "退出重播",
    ],
    "zh-HK": [
      "通關記錄",
      "暫無通關記錄",
      "通關記錄-{steps}步-{date}",
      "重播",
      "播放",
      "暫停",
      "上一步",
      "下一步",
      "退出重播",
    ],
    en: [
      "Completion history",
      "No completions yet",
      "Completed-{steps} moves-{date}",
      "Replay",
      "Play",
      "Pause",
      "Previous",
      "Next",
      "Exit replay",
    ],
    ja: [
      "クリア履歴",
      "クリア履歴はありません",
      "クリア記録-{steps}手-{date}",
      "リプレイ",
      "再生",
      "一時停止",
      "前の手",
      "次の手",
      "リプレイ終了",
    ],
    ko: [
      "완료 기록",
      "완료 기록이 없습니다",
      "완료 기록-{steps}수-{date}",
      "다시 보기",
      "재생",
      "일시 정지",
      "이전 수",
      "다음 수",
      "다시 보기 종료",
    ],
  };
  for (const [language, values] of Object.entries(catalogs))
    keys.forEach((key, index) => {
      WorkTimeApp.data.locales[language]["games.history." + key] =
        values[index];
    });
})();
for (const [language, label] of Object.entries({
  "zh-CN":
    "未获得剪贴板权限，请在浏览器的网站设置中允许访问，或手动粘贴 OA 信息。",
  "zh-TW":
    "尚未取得剪貼簿權限，請在瀏覽器的網站設定中允許存取，或手動貼上 OA 資訊。",
  "zh-HK":
    "尚未取得剪貼簿權限，請在瀏覽器的網站設定中允許存取，或手動貼上 OA 資訊。",
  en: "Clipboard access was not granted. Allow it in your browser's site settings, or paste OA information manually.",
  ja: "クリップボードへのアクセスが許可されていません。ブラウザーのサイト設定で許可するか、OA 情報を手動で貼り付けてください。",
  ko: "클립보드 접근 권한이 없습니다. 브라우저 사이트 설정에서 허용하거나 OA 정보를 직접 붙여넣으세요.",
}))
  WorkTimeApp.data.locales[language]["clipboard.permissionRequired"] = label;
for (const [language, labels] of Object.entries({
  "zh-CN": [
    "多干多错、少干少错\n不干不错、不错不错",
    "不清楚、不了解、不知道、不是我\n上班直接睡、下班直接走",
    "上班三要素\n把电冲绿、把尿喝白、把事办黄",
    "大事办不成\n小事办成大事",
    "宝刀先钝 快马先死\n良木先伐 能者多劳",
  ],
  "zh-TW": [
    "多幹多錯、少幹少錯\n不幹不錯、不錯不錯",
    "不清楚、不瞭解、不知道、不是我\n上班直接睡、下班直接走",
    "上班三要素\n把電衝綠、把尿喝白、把事辦黃",
    "大事辦不成\n小事辦成大事",
    "寶刀先鈍 快馬先死\n良木先伐 能者多勞",
  ],
  "zh-HK": [
    "多幹多錯、少幹少錯\n不幹不錯、不錯不錯",
    "不清楚、不了解、不知道、不是我\n上班直接睡、下班直接走",
    "上班三要素\n把電衝綠、把尿喝白、把事辦黃",
    "大事辦不成\n小事辦成大事",
    "寶刀先鈍 快馬先死\n良木先伐 能者多勞",
  ],
  en: [
    "Do more, err more. Do less, err less.\nDo nothing, make no mistakes. All good!",
    "Not sure. No idea. Don't know. Wasn't me.\nClock in, sleep. Clock out, leave.",
    "Three essentials of work\nCharge till green, drink till clear, mess things up.",
    "Big tasks go nowhere.\nSmall tasks become big problems.",
    "Fine blades dull first, fast horses die first.\nGood trees are felled first, capable hands get more work.",
  ],
  ja: [
    "働くほどミス、減らせばミスも減る\n手を出さなければミスもなし、よしよし",
    "不明、理解不能、知らない、私じゃない\n出勤したら寝る、退勤したら帰る",
    "仕事の三要素\n充電は緑まで、水分は尿が透明になるまで、仕事は台無しに",
    "大仕事は片付かず\n小仕事は大ごとに",
    "名刀は先に鈍り、駿馬は先に死ぬ\n良木は先に伐られ、できる人ほど仕事が増える",
  ],
  ko: [
    "많이 하면 실수도 많고, 적게 하면 실수도 적다\n안 하면 실수도 없다, 좋아 좋아",
    "불분명, 이해 못 함, 모름, 나 아님\n출근하면 자고, 퇴근하면 간다",
    "직장 생활의 세 가지 요소\n배터리는 초록까지, 물은 소변이 맑아질 때까지, 일은 망칠 때까지",
    "큰일은 못 끝내고\n작은 일은 큰일로 만든다",
    "명검은 먼저 무뎌지고, 빠른 말은 먼저 죽는다\n좋은 나무가 먼저 베이고, 유능한 사람은 더 많은 일을 맡는다",
  ],
}))
  labels.forEach((label, index) => {
    WorkTimeApp.data.locales[language][
      index === 0 ? "games.idleMotto" : "games.idleMotto" + (index + 1)
    ] = label;
  });
for (const [language, labels] of Object.entries({
  "zh-CN": ["正在加载，请稍候…", "加载失败，请重试。"],
  "zh-TW": ["正在載入，請稍候…", "載入失敗，請重試。"],
  "zh-HK": ["正在載入，請稍候…", "載入失敗，請重試。"],
  en: ["Loading, please wait…", "Loading failed. Please retry."],
  ja: ["読み込み中です…", "読み込めませんでした。再試行してください。"],
  ko: ["불러오는 중입니다…", "불러오지 못했습니다. 다시 시도하세요."],
})) {
  WorkTimeApp.data.locales[language]["secondary.loading"] = labels[0];
  WorkTimeApp.data.locales[language]["secondary.failed"] = labels[1];
}
for (const [language, labels] of Object.entries({
  "zh-CN": ["可选", "进行中", "已通关", "未解锁", "选择关卡", "关闭"],
  "zh-TW": ["可選", "進行中", "已通關", "未解鎖", "選擇關卡", "關閉"],
  "zh-HK": ["可選", "進行中", "已通關", "未解鎖", "選擇關卡", "關閉"],
  en: [
    "Available",
    "In progress",
    "Completed",
    "Locked",
    "Choose stage",
    "Close",
  ],
  ja: ["選択可能", "進行中", "クリア済み", "未解放", "ステージ選択", "閉じる"],
  ko: ["선택 가능", "진행 중", "완료", "잠김", "스테이지 선택", "닫기"],
})) {
  const keys = ["available", "draft", "complete", "locked", "choose", "close"];
  keys.forEach((key, index) => {
    WorkTimeApp.data.locales[language]["games.levelStatus." + key] =
      labels[index];
  });
}
for (const [language, labels] of Object.entries({
  "zh-CN": ["仅显示工作日（包含加班和计划加班）", "本周没有工作日"],
  "zh-TW": ["僅顯示工作日（包含加班和計劃加班）", "本週沒有工作日"],
  "zh-HK": ["僅顯示工作日（包含加班和計劃加班）", "本週沒有工作日"],
  en: [
    "Show working days only (including overtime and planned overtime)",
    "No working days this week",
  ],
  ja: ["勤務日のみ表示（残業・予定残業を含む）", "今週は勤務日がありません"],
  ko: [
    "근무일만 표시 (초과 근무 및 예정 초과 근무 포함)",
    "이번 주에 근무일이 없습니다",
  ],
})) {
  WorkTimeApp.data.locales[language]["agenda.workdaysOnly"] = labels[0];
  WorkTimeApp.data.locales[language]["agenda.noWorkdays"] = labels[1];
}
for (const [language, label] of Object.entries({
  "zh-CN": "休息",
  "zh-TW": "休息",
  "zh-HK": "休息",
  en: "Break",
  ja: "休憩",
  ko: "휴식",
}))
  WorkTimeApp.data.locales[language]["agenda.timetableBreak"] = label;
for (const [language, labels] of Object.entries({
  "zh-CN": [
    "{month}月{day}日{hour}h{minute}m已备份",
    "已发起备份下载，但备份时间未保存。",
  ],
  "zh-TW": [
    "{month}月{day}日{hour}h{minute}m已備份",
    "已發起備份下載，但備份時間未儲存。",
  ],
  "zh-HK": [
    "{month}月{day}日{hour}h{minute}m已備份",
    "已發起備份下載，但備份時間未儲存。",
  ],
  en: [
    "Backed up on {month}/{day} at {hour}h{minute}m",
    "Backup download requested, but its time was not saved.",
  ],
  ja: [
    "{month}月{day}日{hour}h{minute}mにバックアップ済み",
    "バックアップのダウンロードを要求しましたが、時刻を保存できませんでした。",
  ],
  ko: [
    "{month}월 {day}일 {hour}h{minute}m 백업 완료",
    "백업 다운로드를 요청했지만 시간을 저장하지 못했습니다.",
  ],
})) {
  ["savedDate", "timeFailed"].forEach((key, index) => {
    WorkTimeApp.data.locales[language]["autoBackup." + key] = labels[index];
  });
}

for (const [language, labels] of Object.entries({
  "zh-CN": [
    "自动备份",
    "关闭",
    "每天",
    "每 3 天",
    "每周",
    "启用后，下次打开网页时首次下载；以后按北京时间，在间隔到期后首次打开时下载完整备份。下载位置由浏览器决定，网页只能确认已发起下载。",
    "自动备份设置未保存，请重新选择以重试。",
    "已发起备份下载，但日期未保存，下次打开可能再次下载。",
  ],
  "zh-TW": [
    "自動備份",
    "關閉",
    "每天",
    "每 3 天",
    "每週",
    "啟用後，下次開啟網頁時首次下載；之後按北京時間，在間隔到期後首次開啟時下載完整備份。下載位置由瀏覽器決定，網頁只能確認已發起下載。",
    "自動備份設定未儲存，請重新選擇以重試。",
    "已發起備份下載，但日期未儲存，下次開啟可能再次下載。",
  ],
  "zh-HK": [
    "自動備份",
    "關閉",
    "每天",
    "每 3 天",
    "每週",
    "啟用後，下次開啟網頁時首次下載；之後按北京時間，在間隔到期後首次開啟時下載完整備份。下載位置由瀏覽器決定，網頁只能確認已發起下載。",
    "自動備份設定未儲存，請重新選擇以重試。",
    "已發起備份下載，但日期未儲存，下次開啟可能再次下載。",
  ],
  en: [
    "Auto backup",
    "Off",
    "Daily",
    "Every 3 days",
    "Weekly",
    "The first full backup downloads the next time you open the page. Later backups download when you first open it after the interval, using Beijing time. Your browser controls the save location; the page can only confirm that a download was requested.",
    "Automatic backup settings were not saved. Select again to retry.",
    "Backup download requested, but its date was not saved. Opening the page again may download another copy.",
  ],
  ja: [
    "自動バックアップ",
    "オフ",
    "毎日",
    "3 日ごと",
    "毎週",
    "有効にすると、次にページを開いた際に完全バックアップをダウンロードします。以降は北京時間で指定の間隔が経過した後、最初に開いた際に実行します。保存先はブラウザーが決定し、ページではダウンロード要求の送信のみ確認できます。",
    "自動バックアップ設定を保存できませんでした。もう一度選択してください。",
    "ダウンロードを要求しましたが、日付を保存できませんでした。次回もダウンロードされる可能性があります。",
  ],
  ko: [
    "자동 백업",
    "끄기",
    "매일",
    "3일마다",
    "매주",
    "설정 후 다음에 페이지를 열 때 전체 백업을 다운로드합니다. 이후 베이징 시간을 기준으로 설정한 간격이 지난 뒤 처음 열 때 실행합니다. 저장 위치는 브라우저가 결정하며, 페이지에서는 다운로드 요청 여부만 확인할 수 있습니다.",
    "자동 백업 설정을 저장하지 못했습니다. 다시 선택해 주세요.",
    "백업 다운로드를 요청했지만 날짜를 저장하지 못했습니다. 다음에 페이지를 열면 다시 다운로드할 수 있습니다.",
  ],
})) {
  [
    "label",
    "option0",
    "option1",
    "option3",
    "option7",
    "help",
    "saveFailed",
    "dateFailed",
  ].forEach((key, index) => {
    WorkTimeApp.data.locales[language]["autoBackup." + key] = labels[index];
  });
}

for (const [language, label] of Object.entries({
  "zh-CN": "作息",
  "zh-TW": "作息",
  "zh-HK": "作息",
  en: "Routine",
  ja: "勤務",
  ko: "근무",
}))
  WorkTimeApp.data.locales[language]["analysis.sidebarShortTitle"] = label;

// Linked routine sidebar; observations describe the filtered records, not health.
for (const [language, labels] of Object.entries({
  "zh-CN": [
    "作息解读",
    "本月观察",
    "关注日期",
    "{value} 分钟",
    "上班时间相差 {start}\n下班时间相差 {end}。",
    "仅有一天记录，暂不足以比较作息差异。",
    "暂无完整工作日记录。",
    "20:00 后下班主要集中在{period}。",
    "月初",
    "月中",
    "月末",
    "20:00 后下班共 {count} 天。",
    "补充完整记录后，这里会显示月度观察。",
    "工作日",
    "有效工时",
    "较平均下班",
    "未来手录计划",
    "不纳入已发生统计",
    "已扣除休息时段",
    "暂无可查看的完整记录",
    "已纳入",
    "未纳入",
    "比较范围：{current} ↔ {previous}",
  ],
  "zh-TW": [
    "作息解讀",
    "本月觀察",
    "關注日期",
    "{value} 分鐘",
    "上班時間相差 {start}\n下班時間相差 {end}。",
    "僅有一天紀錄，暫不足以比較作息差異。",
    "暫無完整工作日紀錄。",
    "20:00 後下班主要集中在{period}。",
    "月初",
    "月中",
    "月末",
    "20:00 後下班共 {count} 天。",
    "補充完整紀錄後，這裡會顯示月度觀察。",
    "工作日",
    "有效工時",
    "較平均下班",
    "未來手動計畫",
    "不納入已發生統計",
    "已扣除休息時段",
    "暫無可查看的完整紀錄",
    "已納入",
    "未納入",
    "比較範圍：{current} ↔ {previous}",
  ],
  "zh-HK": [
    "作息解讀",
    "本月觀察",
    "關注日期",
    "{value} 分鐘",
    "上班時間相差 {start}\n下班時間相差 {end}。",
    "僅有一天記錄，暫不足以比較作息差異。",
    "暫無完整工作日記錄。",
    "20:00 後下班主要集中在{period}。",
    "月初",
    "月中",
    "月末",
    "20:00 後下班共 {count} 天。",
    "補充完整記錄後，這裡會顯示月度觀察。",
    "工作日",
    "有效工時",
    "較平均下班",
    "未來手動計劃",
    "不納入已發生統計",
    "已扣除休息時段",
    "暫無可查看的完整記錄",
    "已納入",
    "未納入",
    "比較範圍：{current} ↔ {previous}",
  ],
  en: [
    "Routine insights",
    "This month",
    "Focus",
    "{value} min",
    "Arrivals span {start}\nDepartures span {end}.",
    "One record is not enough to compare routines.",
    "No complete workday records.",
    "Departures after 20:00 occur mainly {period}.",
    "early in the month",
    "mid-month",
    "late in the month",
    "{count} days ended after 20:00.",
    "Complete records will reveal monthly patterns.",
    "Workdays",
    "Effective hours",
    "Vs. avg. end",
    "Future manual plan",
    "Excluded from observed totals",
    "Breaks deducted",
    "No complete records to inspect",
    "Included",
    "Excluded",
    "Compare: {current} ↔ {previous}",
  ],
  ja: [
    "勤務リズム",
    "今月の傾向",
    "注目日",
    "{value} 分",
    "出勤時刻の幅は {start}\n退勤時刻の幅は {end}。",
    "1日分のみのため、時刻の差は比較できません。",
    "完全な勤務日記録がありません。",
    "20:00 より後の退勤は{period}に集中しています。",
    "上旬",
    "中旬",
    "下旬",
    "20:00 より後の退勤は {count} 日。",
    "完全な記録を追加すると月の傾向を表示します。",
    "勤務日",
    "実働時間",
    "勤務日の平均退勤との差",
    "今後の手入力予定",
    "実績集計から除外",
    "休憩時間を控除済み",
    "確認できる完全な記録はありません",
    "含む",
    "含まない",
    "比較範囲：{current} ↔ {previous}",
  ],
  ko: [
    "근무 패턴",
    "이번 달",
    "주요 날짜",
    "{value}분",
    "출근 시각 차이 {start}\n퇴근 시각 차이 {end}.",
    "기록이 하루뿐이라 패턴을 비교하기 어렵습니다.",
    "완전한 근무일 기록이 없습니다.",
    "20:00 이후 퇴근은 {period}에 집중됩니다.",
    "월초",
    "월중",
    "월말",
    "20:00 이후 퇴근 {count}일.",
    "완전한 기록을 추가하면 월별 패턴을 표시합니다.",
    "근무일",
    "실근무 시간",
    "근무일 평균 퇴근 대비",
    "향후 수동 입력 계획",
    "실적 집계 제외",
    "휴식 시간 차감",
    "조회할 완전한 기록이 없습니다",
    "포함",
    "제외",
    "비교 범위: {current} ↔ {previous}",
  ],
})) {
  [
    "sidebarTitle",
    "sidebarObservation",
    "sidebarFocus",
    "sidebarMinutes",
    "sidebarSpread",
    "sidebarOneRecord",
    "sidebarNoWorkdays",
    "sidebarLateCluster",
    "sidebarPeriod0",
    "sidebarPeriod1",
    "sidebarPeriod2",
    "sidebarLateCount",
    "sidebarRecordsHint",
    "sidebarWorkday",
    "sidebarEffective",
    "sidebarDepartureDelta",
    "sidebarPlanned",
    "sidebarExcluded",
    "sidebarBreaksDeducted",
    "sidebarNoFocus",
    "sidebarIncluded",
    "sidebarNotIncluded",
    "sidebarComparisonRange",
  ].forEach((key, index) => {
    WorkTimeApp.data.locales[language]["analysis." + key] = labels[index];
  });
}
for (const [language, labels] of Object.entries({
  "zh-CN": ["上班时间差", "下班时间差", "推迟 {value}", "提前 {value}"],
  "zh-TW": ["上班時間差", "下班時間差", "推遲 {value}", "提前 {value}"],
  "zh-HK": ["上班時間差", "下班時間差", "推遲 {value}", "提前 {value}"],
  en: ["Start spread", "End spread", "{value} later", "{value} earlier"],
  ja: ["出勤時刻の幅", "退勤時刻の幅", "{value} 遅い", "{value} 早い"],
  ko: ["출근 시각 차이", "퇴근 시각 차이", "{value} 늦음", "{value} 빠름"],
})) {
  [
    "sidebarArrivalSpread",
    "sidebarDepartureSpread",
    "sidebarLater",
    "sidebarEarlier",
  ].forEach((key, index) => {
    WorkTimeApp.data.locales[language]["analysis." + key] = labels[index];
  });
}
for (const [language, labels] of Object.entries({
  "zh-CN": [
    "本月工作日最晚下班记录。",
    "本月工作日最早下班记录。",
    "休息日有加班记录。",
    "本月最近一条工作日记录。",
    "当前唯一可供分析的完整记录。",
    "查看当天作息，与本月平均对照。",
    "未来日期的计划记录。",
  ],
  "zh-TW": [
    "本月工作日最晚下班紀錄。",
    "本月工作日最早下班紀錄。",
    "休息日有加班紀錄。",
    "本月最近一筆工作日紀錄。",
    "目前唯一可供分析的完整紀錄。",
    "檢視當天作息，與本月平均對照。",
    "未來日期的計畫紀錄。",
  ],
  "zh-HK": [
    "本月工作日最晚下班記錄。",
    "本月工作日最早下班記錄。",
    "休息日有加班記錄。",
    "本月最近一筆工作日記錄。",
    "目前唯一可供分析的完整記錄。",
    "查看當天作息，與本月平均對照。",
    "未來日期的計劃記錄。",
  ],
  en: [
    "Latest workday departure this month.",
    "Earliest workday departure this month.",
    "Overtime recorded on a rest day.",
    "Most recent workday record this month.",
    "The only complete record available.",
    "Compare this day's routine with the monthly average.",
    "A planned record for a future date.",
  ],
  ja: [
    "今月の勤務日で最も遅い退勤の記録です。",
    "今月の勤務日で最も早い退勤の記録です。",
    "休日出勤の記録があります。",
    "今月の最新の勤務日記録です。",
    "分析できる唯一の完全な記録です。",
    "当日の勤務を今月の平均と比較します。",
    "今後の日付の予定記録です。",
  ],
  ko: [
    "이번 달 근무일 중 가장 늦은 퇴근 기록입니다.",
    "이번 달 근무일 중 가장 이른 퇴근 기록입니다.",
    "휴일에 초과근무 기록이 있습니다.",
    "이번 달 가장 최근의 근무일 기록입니다.",
    "분석 가능한 유일한 완전한 기록입니다.",
    "이날의 근무 패턴을 월평균과 비교합니다.",
    "향후 날짜의 예정 기록입니다.",
  ],
})) {
  [
    "focusReasonLatest",
    "focusReasonEarliest",
    "focusReasonRest",
    "focusReasonRecent",
    "focusReasonOnly",
    "focusReasonSelected",
    "focusReasonPlanned",
  ].forEach((key, index) => {
    WorkTimeApp.data.locales[language]["analysis." + key] = labels[index];
  });
}
for (const [language, labels] of Object.entries({
  "zh-CN": [
    "跨日加班，累计加班 {value}。",
    "记录中加班最多，累计 {value}。",
    "上下班时间和平时差别较大。",
    "当日加班 {overtime}，有效工时 {hours}。",
    "上班时间和平时差别较大。",
    "下班时间和平时差别较大。",
  ],
  "zh-TW": [
    "跨日加班，累計加班 {value}。",
    "紀錄中加班最多，累計 {value}。",
    "上下班時間和平時差別較大。",
    "當日加班 {overtime}，有效工時 {hours}。",
    "上班時間和平時差別較大。",
    "下班時間和平時差別較大。",
  ],
  "zh-HK": [
    "跨日加班，累計加班 {value}。",
    "記錄中加班最多，累計 {value}。",
    "上下班時間和平時差別較大。",
    "當日加班 {overtime}，有效工時 {hours}。",
    "上班時間和平時差別較大。",
    "下班時間和平時差別較大。",
  ],
  en: [
    "Overnight work with {value} of overtime.",
    "Most overtime in the records: {value}.",
    "Arrival and departure times were quite different from usual.",
    "Overtime: {overtime}; effective hours: {hours}.",
    "Arrival time was quite different from usual.",
    "Departure time was quite different from usual.",
  ],
  ja: [
    "日をまたぐ勤務で、残業は {value} です。",
    "記録の中で最も長い残業：{value}。",
    "出勤と退勤の時刻が、普段と大きく異なります。",
    "当日の残業は {overtime}、実働時間は {hours} です。",
    "出勤時刻が、普段と大きく異なります。",
    "退勤時刻が、普段と大きく異なります。",
  ],
  ko: [
    "다음 날까지 근무했으며 초과근무는 {value}입니다.",
    "기록 중 가장 긴 초과근무: {value}.",
    "출근과 퇴근 시각이 평소와 크게 달랐습니다.",
    "당일 초과근무 {overtime}, 실근무 시간 {hours}.",
    "출근 시각이 평소와 크게 달랐습니다.",
    "퇴근 시각이 평소와 크게 달랐습니다.",
  ],
})) {
  [
    "focusReasonOvernight",
    "focusReasonOvertime",
    "focusReasonRoutine",
    "focusReasonWorkload",
    "focusReasonRoutineStart",
    "focusReasonRoutineEnd",
  ].forEach((key, index) => {
    WorkTimeApp.data.locales[language]["analysis." + key] = labels[index];
  });
}
for (const [language, label] of Object.entries({
  "zh-CN": "连续上班第 {days} 天。",
  "zh-TW": "連續上班第 {days} 天。",
  "zh-HK": "連續上班第 {days} 天。",
  en: "Day {days} of consecutive work.",
  ja: "連続勤務 {days} 日目です。",
  ko: "연속 근무 {days}일째입니다.",
}))
  WorkTimeApp.data.locales[language]["analysis.focusReasonConsecutive"] = label;
for (const [language, label] of Object.entries({
  "zh-CN": "拖动右端调整结束日期",
  "zh-TW": "拖曳右端調整結束日期",
  "zh-HK": "拖曳右端調整結束日期",
  en: "Drag the right edge to change the end date",
  ja: "右端をドラッグして終了日を変更",
  ko: "오른쪽 끝을 드래그하여 종료 날짜 변경",
}))
  WorkTimeApp.data.locales[language]["agenda.resizeEnd"] = label;
for (const [language, label] of Object.entries({
  "zh-CN": "完成",
  "zh-TW": "完成",
  "zh-HK": "完成",
  en: "Done",
  ja: "完了",
  ko: "완료",
}))
  WorkTimeApp.data.locales[language]["agenda.pickerDone"] = label;
for (const [language, labels] of Object.entries({
  "zh-CN": ["日期与时间", "同日结束"],
  "zh-TW": ["日期與時間", "同日結束"],
  "zh-HK": ["日期與時間", "同日結束"],
  en: ["Date & time", "Same day"],
  ja: ["日付と時刻", "同日に終了"],
  ko: ["날짜 및 시간", "같은 날 종료"],
})) {
  ["dateTime", "sameDay"].forEach((key, index) => {
    WorkTimeApp.data.locales[language]["agenda." + key] = labels[index];
  });
}
for (const [language, inputMode] of Object.entries({
  "zh-CN": "切换输入模式",
  "zh-TW": "切換輸入模式",
  "zh-HK": "切換輸入模式",
  en: "Switch input mode",
  ja: "入力モードの切り替え",
  ko: "입력 모드 전환",
})) {
  WorkTimeApp.data.locales[language]["batch.inputMode"] = inputMode;
}
for (const [language, labels] of Object.entries({
  "zh-CN": ["工时差值", "工时差值"],
  "zh-TW": ["工時差值", "工時差值"],
  "zh-HK": ["工時差值", "工時差值"],
  en: ["Hours balance", "Hours balance"],
  ja: ["勤務時間差", "勤務時間差"],
  ko: ["근무 시간 차이", "근무 시간 차이"],
})) {
  WorkTimeApp.data.locales[language]["summary.hoursBalance"] = labels[0];
  WorkTimeApp.data.locales[language]["summary.hoursSurplus"] = labels[0];
  WorkTimeApp.data.locales[language]["summary.hoursOwed"] = labels[1];
}
for (const [language, values] of Object.entries({
  "zh-CN": [
    "新的最佳纪录！",
    "已探索 {opened} / {total} 个安全格",
    "右键或长按插旗 · 点击数字快速展开",
    "周围旗数需与数字一致；确认旗帜正确后再展开。",
  ],
  "zh-TW": [
    "新的最佳紀錄！",
    "已探索 {opened} / {total} 個安全格",
    "右鍵或長按插旗 · 點選數字快速展開",
    "周圍旗數需與數字一致；確認旗幟正確後再展開。",
  ],
  "zh-HK": [
    "新的最佳紀錄！",
    "已探索 {opened} / {total} 個安全格",
    "右鍵或長按插旗 · 按數字快速展開",
    "周圍旗數需與數字一致；確認旗幟正確後再展開。",
  ],
  en: [
    "A new personal best!",
    "Explored {opened} / {total} safe squares",
    "Right-click or hold to flag · Click numbers to expand",
    "Match the number with surrounding flags. Check the flags before opening neighbors.",
  ],
  ja: [
    "最速記録を更新！",
    "安全なマス {opened} / {total}",
    "右クリック・長押しで旗 · 数字を押して一括開放",
    "周囲の旗を数字と一致させ、旗が正しいか確認してから開きましょう。",
  ],
  ko: [
    "새로운 최고 기록!",
    "안전한 칸 {opened} / {total}개 탐색",
    "오른쪽 클릭·길게 눌러 깃발 · 숫자를 눌러 펼치기",
    "주변 깃발 수를 숫자와 맞추고 깃발이 올바른지 확인하세요.",
  ],
})) {
  ["newRecord", "progress", "quickHint", "chordHint"].forEach((name, index) => {
    WorkTimeApp.data.locales[language]["games.mine." + name] = values[index];
  });
}
for (const [language, labels] of Object.entries({
  "zh-CN": ["最佳时间", "通关次数"],
  "zh-TW": ["最佳時間", "通關次數"],
  "zh-HK": ["最佳時間", "通關次數"],
  en: ["Best time", "Wins"],
  ja: ["最速記録", "クリア回数"],
  ko: ["최고 기록", "승리 횟수"],
})) {
  WorkTimeApp.data.locales[language]["games.mine.bestLabel"] = labels[0];
  WorkTimeApp.data.locales[language]["games.mine.winsLabel"] = labels[1];
}
for (const [language, values] of Object.entries({
  "zh-CN": ["玩法", "返回游戏"],
  "zh-TW": ["玩法", "返回遊戲"],
  "zh-HK": ["玩法", "返回遊戲"],
  en: ["How to play", "Back to game"],
  ja: ["遊び方", "ゲームに戻る"],
  ko: ["게임 방법", "게임으로 돌아가기"],
})) {
  WorkTimeApp.data.locales[language]["games.help"] = values[0];
  WorkTimeApp.data.locales[language]["games.backToGame"] = values[1];
}
// Minesweeper shares the shell, but owns its save, rules and messages.
(() => {
  const keys = [
    "name",
    "description",
    "subtitle",
    "remaining",
    "time",
    "difficulty",
    "easy",
    "medium",
    "hard",
    "mode",
    "reveal",
    "flag",
    "pause",
    "resume",
    "restart",
    "confirmTitle",
    "confirmHint",
    "cancel",
    "confirm",
    "paused",
    "pauseHint",
    "again",
    "won",
    "lost",
    "wonHint",
    "lostHint",
    "best",
    "wins",
    "hint",
    "ready",
    "playing",
    "flagHint",
    "saveFailed",
    "board",
    "cell",
    "wrong",
    "mine",
    "flagged",
    "number",
    "empty",
    "covered",
  ];
  const messages = {
    "zh-CN": [
      "扫雷",
      "一格一步，享受推理 · 首击安全与自动续局",
      "一格一步，从容推理",
      "剩余雷数",
      "用时",
      "难度",
      "初级",
      "中级",
      "高级",
      "操作模式",
      "开格",
      "插旗",
      "暂停",
      "继续",
      "新局",
      "开始新的探索？",
      "当前棋局将被替换，最佳时间与通关纪录会保留。",
      "取消",
      "开始新局",
      "已暂停",
      "棋盘已遮住，计时已停止。准备好后继续。",
      "再来一局",
      "排雷完成！",
      "踩到地雷了",
      "用时 {time}，这次通关已记入纪录。",
      "用时 {time}。看看雷区与错误旗帜，再试一次。",
      "最佳时间 {time}",
      "已通关 {count} 次",
      "鼠标左键开格，右键或长按插旗。数字周围旗数足够时，点击数字快捷开格。方向键移动，Enter 开格，F 插旗。",
      "任意开一格开始：首格及周围一圈安全。",
      "根据数字推理；错误插旗后的快捷开格可能触雷。",
      "插旗模式：点击格子放置或移除旗帜。",
      "无法保存进度，你仍可继续游玩。",
      "扫雷棋盘，{rows} 行 {columns} 列",
      "第 {row} 行，第 {column} 列，{value}",
      "错误旗帜",
      "地雷",
      "已插旗",
      "周围 {count} 颗雷",
      "空白",
      "未打开",
    ],
    "zh-TW": [
      "踩地雷",
      "一格一步，享受推理 · 首次安全與自動續玩",
      "一格一步，從容推理",
      "剩餘地雷",
      "時間",
      "難度",
      "初級",
      "中級",
      "高級",
      "操作模式",
      "開格",
      "插旗",
      "暫停",
      "繼續",
      "新局",
      "開始新的探索？",
      "目前棋局將被取代，最佳時間與通關紀錄會保留。",
      "取消",
      "開始新局",
      "已暫停",
      "棋盤已遮住，計時已停止。準備好後繼續。",
      "再玩一次",
      "排雷完成！",
      "踩到地雷了",
      "用時 {time}，這次通關已記入紀錄。",
      "用時 {time}。看看雷區與錯誤旗幟，再試一次。",
      "最佳時間 {time}",
      "已通關 {count} 次",
      "滑鼠左鍵開格，右鍵或長按插旗。數字周圍旗數足夠時，點選數字快速開格。方向鍵移動，Enter 開格，F 插旗。",
      "任意開一格開始：首格及周圍一圈安全。",
      "根據數字推理；錯誤插旗後快速開格可能觸雷。",
      "插旗模式：點選格子放置或移除旗幟。",
      "無法儲存進度，你仍可繼續遊玩。",
      "踩地雷棋盤，{rows} 列 {columns} 欄",
      "第 {row} 列，第 {column} 欄，{value}",
      "錯誤旗幟",
      "地雷",
      "已插旗",
      "周圍 {count} 顆地雷",
      "空白",
      "未開啟",
    ],
    "zh-HK": [
      "踩地雷",
      "一格一步，享受推理 · 首次安全與自動續玩",
      "一格一步，從容推理",
      "剩餘地雷",
      "時間",
      "難度",
      "初級",
      "中級",
      "高級",
      "操作模式",
      "開格",
      "插旗",
      "暫停",
      "繼續",
      "新局",
      "開始新的探索？",
      "目前棋局將被取代，最佳時間與通關紀錄會保留。",
      "取消",
      "開始新局",
      "已暫停",
      "棋盤已遮住，計時已停止。準備好後繼續。",
      "再玩一次",
      "排雷完成！",
      "踩到地雷了",
      "用時 {time}，這次通關已記入紀錄。",
      "用時 {time}。看看雷區與錯誤旗幟，再試一次。",
      "最佳時間 {time}",
      "已通關 {count} 次",
      "滑鼠左鍵開格，右鍵或長按插旗。數字周圍旗數足夠時，按一下數字快速開格。方向鍵移動，Enter 開格，F 插旗。",
      "任意開一格開始：首格及周圍一圈安全。",
      "根據數字推理；錯誤插旗後快速開格可能觸雷。",
      "插旗模式：按一下格子放置或移除旗幟。",
      "無法儲存進度，你仍可繼續遊玩。",
      "踩地雷棋盤，{rows} 行 {columns} 欄",
      "第 {row} 行，第 {column} 欄，{value}",
      "錯誤旗幟",
      "地雷",
      "已插旗",
      "周圍 {count} 顆地雷",
      "空白",
      "未開啟",
    ],
    en: [
      "Mines",
      "One square at a time · Safe first move and autosave",
      "One square at a time",
      "Mines left",
      "Time",
      "Difficulty",
      "Beginner",
      "Intermediate",
      "Expert",
      "Input mode",
      "Reveal",
      "Flag",
      "Pause",
      "Resume",
      "New game",
      "Start a new exploration?",
      "This replaces your board. Best times and wins are kept.",
      "Cancel",
      "Start new game",
      "Paused",
      "The board is hidden and the clock is stopped. Resume when ready.",
      "Play again",
      "All clear!",
      "You hit a mine",
      "Completed in {time}. Your win has been recorded.",
      "Time: {time}. Review the mines and incorrect flags, then try again.",
      "Best time {time}",
      "Wins {count}",
      "Left-click to reveal; right-click or hold to flag. Click a revealed number to open neighbors when enough flags surround it. Arrow keys move, Enter reveals, F flags.",
      "Open any square: the first square and its neighbors are safe.",
      "Follow the numbers. Opening neighbors with incorrect flags can hit a mine.",
      "Flag mode: tap a square to place or remove a flag.",
      "Progress could not be saved. You can still keep playing.",
      "Minesweeper board, {rows} rows and {columns} columns",
      "Row {row}, column {column}, {value}",
      "Incorrect flag",
      "Mine",
      "Flagged",
      "{count} adjacent mines",
      "Empty",
      "Covered",
    ],
    ja: [
      "マインスイーパー",
      "一マスずつ推理 · 初手安全・自動保存",
      "一マスずつ、じっくり推理",
      "残りの地雷",
      "時間",
      "難易度",
      "初級",
      "中級",
      "上級",
      "操作モード",
      "開く",
      "旗",
      "一時停止",
      "再開",
      "新規",
      "新しい探索を始めますか？",
      "現在の盤面は置き換わります。最速記録とクリア回数は残ります。",
      "キャンセル",
      "新しく始める",
      "一時停止中",
      "盤面を隠し、時計を停止しました。準備ができたら再開してください。",
      "もう一度",
      "地雷除去完了！",
      "地雷を踏みました",
      "{time} でクリア。記録を保存しました。",
      "時間：{time}。地雷と間違った旗を確認して再挑戦しましょう。",
      "最速 {time}",
      "クリア {count} 回",
      "左クリックで開き、右クリックか長押しで旗を立てます。周囲の旗が数字と一致したら数字をクリックして一括で開きます。矢印で移動、Enter で開く、F で旗。",
      "好きなマスから開始。初手とその周囲は安全です。",
      "数字を手がかりに推理しましょう。旗が間違っていると一括開放で地雷を踏むことがあります。",
      "旗モード：マスをタップして旗を立てる・外す。",
      "進行状況を保存できません。ゲームは続けられます。",
      "マインスイーパー、{rows} 行 {columns} 列",
      "{row} 行 {column} 列、{value}",
      "間違った旗",
      "地雷",
      "旗あり",
      "周囲に地雷 {count} 個",
      "空白",
      "未開放",
    ],
    ko: [
      "지뢰찾기",
      "한 칸씩 추리하기 · 첫 클릭 안전 및 자동 저장",
      "한 칸씩, 차분하게 추리하기",
      "남은 지뢰",
      "시간",
      "난이도",
      "초급",
      "중급",
      "고급",
      "조작 모드",
      "열기",
      "깃발",
      "일시 정지",
      "계속",
      "새 게임",
      "새로운 탐색을 시작할까요?",
      "현재 보드는 교체되며 최고 기록과 승리 횟수는 유지됩니다.",
      "취소",
      "새로 시작",
      "일시 정지됨",
      "보드를 가리고 시간을 멈췄어요. 준비되면 계속하세요.",
      "다시 하기",
      "지뢰 제거 완료!",
      "지뢰를 밟았어요",
      "{time} 만에 완료했어요. 승리 기록을 저장했어요.",
      "소요 시간 {time}. 지뢰와 잘못된 깃발을 확인한 후 다시 도전하세요.",
      "최고 기록 {time}",
      "승리 {count}회",
      "왼쪽 클릭으로 열고, 오른쪽 클릭이나 길게 누르면 깃발을 놓아요. 주변 깃발 수가 숫자와 같으면 숫자를 클릭해 한 번에 열어요. 방향키로 이동, Enter로 열기, F로 깃발.",
      "아무 칸이나 열어 시작하세요. 첫 칸과 주변은 안전해요.",
      "숫자를 보고 추리하세요. 깃발이 틀리면 주변을 열 때 지뢰를 밟을 수 있어요.",
      "깃발 모드: 칸을 눌러 깃발을 놓거나 제거하세요.",
      "진행 상황을 저장할 수 없어요. 게임은 계속할 수 있어요.",
      "지뢰찾기 보드, {rows}행 {columns}열",
      "{row}행 {column}열, {value}",
      "잘못된 깃발",
      "지뢰",
      "깃발 있음",
      "주변 지뢰 {count}개",
      "빈칸",
      "열지 않은 칸",
    ],
  };
  for (const [language, values] of Object.entries(messages)) {
    if (values.length !== keys.length)
      throw Error("Invalid minesweeper translations: " + language);
    keys.forEach((key, index) => {
      WorkTimeApp.data.locales[language]["games.mine." + key] = values[index];
    });
  }
})();
// 2048 keeps its save and controls separate from the timesheet.
(() => {
  const messages = {
    "zh-CN": [
      "AI 演绎",
      "算法演绎中 · 不计入个人记录",
      "AI 演绎结束 · 不计入个人记录",
      "算法最高分",
      "开始算法演绎",
      "从新棋局开始，保留个人进度和最高分。",
    ],
    en: [
      "AI demo",
      "Algorithm demo running · Personal record unchanged",
      "AI demo complete · Personal record unchanged",
      "Algorithm best",
      "Start algorithm demo",
      "The demo starts a new game. Your progress and best score are saved.",
    ],
    "zh-TW": [
      "AI 演繹",
      "演算法演繹中 · 不計入個人紀錄",
      "AI 演繹結束 · 不計入個人紀錄",
      "演算法最高分",
      "開始演算法演繹",
      "從新棋局開始，保留個人進度與最高分。",
    ],
    "zh-HK": [
      "AI 演繹",
      "演算法演繹中 · 不計入個人紀錄",
      "AI 演繹結束 · 不計入個人紀錄",
      "演算法最高分",
      "開始演算法演繹",
      "從新棋局開始，保留個人進度與最高分。",
    ],
    ja: [
      "AI デモ",
      "アルゴリズムデモ実行中 · 個人記録には含まれません",
      "AI デモ終了 · 個人記録には含まれません",
      "アルゴリズム最高得点",
      "アルゴリズムデモを開始",
      "新しい盤面でデモを開始します。進行状況と自己ベストは保存されます。",
    ],
    ko: [
      "AI 시연",
      "알고리즘 시연 중 · 개인 기록에 포함되지 않아요",
      "AI 시연 종료 · 개인 기록에 포함되지 않아요",
      "알고리즘 최고 점수",
      "알고리즘 시연 시작",
      "새 게임에서 시연을 시작해요. 진행 상황과 최고 점수는 유지돼요.",
    ],
  };
  for (const [locale, values] of Object.entries(messages)) {
    [
      "ai",
      "aiRunning",
      "aiFinished",
      "aiBest",
      "aiStart",
      "aiConfirmHint",
    ].forEach((key, index) => {
      WorkTimeApp.data.locales[locale]["games.puzzle." + key] = values[index];
    });
  }
})();
(() => {
  const keys = [
    "score",
    "best",
    "time",
    "hint",
    "undo",
    "restart",
    "cancel",
    "confirm",
    "confirmTitle",
    "confirmHint",
    "board",
    "empty",
    "won",
    "lost",
    "wonHint",
    "lostHint",
    "resume",
    "continue",
    "up",
    "left",
    "down",
    "right",
    "playing",
    "saveFailed",
  ];
  const rows = {
    "zh-CN": [
      "得分",
      "最高分",
      "本局用时",
      "用方向键、WASD 或滑动合并相同数字，向 2048 挑战。",
      "撤销",
      "重新开始",
      "取消",
      "开始新局",
      "开始新局",
      "当前棋局会被替换，最高分将保留",
      "2048 棋盘",
      "空格",
      "达成 2048！",
      "游戏结束",
      "做得好！你可以继续合并，挑战更大的数字。",
      "没有可移动的方块了。试试撤销，或开始新局。",
      "继续",
      "继续挑战",
      "向上",
      "向左",
      "向下",
      "向右",
      "合并相同数字",
      "无法保存进度。你仍可继续游玩。",
    ],
    en: [
      "Score",
      "Best",
      "Time",
      "Use arrow keys, WASD or swipe to merge matching tiles and reach 2048.",
      "Undo",
      "Restart",
      "Cancel",
      "New game",
      "Start a new game",
      "This replaces your board and keeps your best score",
      "2048 board",
      "Empty",
      "You reached 2048!",
      "Game over",
      "Well done! Keep merging to reach even higher tiles.",
      "No moves left. Undo your last move or start a new game.",
      "Resume",
      "Keep playing",
      "Move up",
      "Move left",
      "Move down",
      "Move right",
      "Merge matching tiles",
      "Progress could not be saved. You can still keep playing.",
    ],
    "zh-TW": [
      "得分",
      "最高分",
      "本局用時",
      "使用方向鍵、WASD 或滑動合併相同數字，挑戰 2048。",
      "復原",
      "重新開始",
      "取消",
      "開始新局",
      "開始新局",
      "目前棋局將被取代，最高分會保留",
      "2048 棋盤",
      "空格",
      "達成 2048！",
      "遊戲結束",
      "做得好！你可以繼續合併，挑戰更大的數字。",
      "沒有可移動的方塊了。試試復原，或開始新局。",
      "繼續",
      "繼續挑戰",
      "向上",
      "向左",
      "向下",
      "向右",
      "合併相同數字",
      "無法儲存進度。你仍可繼續遊玩。",
    ],
    "zh-HK": [
      "得分",
      "最高分",
      "本局用時",
      "使用方向鍵、WASD 或滑動合併相同數字，挑戰 2048。",
      "復原",
      "重新開始",
      "取消",
      "開始新局",
      "開始新局",
      "目前棋局將被取代，最高分會保留",
      "2048 棋盤",
      "空格",
      "達成 2048！",
      "遊戲結束",
      "做得好！你可以繼續合併，挑戰更大的數字。",
      "沒有可移動的方塊了。試試復原，或開始新局。",
      "繼續",
      "繼續挑戰",
      "向上",
      "向左",
      "向下",
      "向右",
      "合併相同數字",
      "無法儲存進度。你仍可繼續遊玩。",
    ],
    ja: [
      "スコア",
      "ベスト",
      "経過時間",
      "矢印キー、WASD またはスワイプで同じ数字を合体させ、2048 を目指しましょう。",
      "元に戻す",
      "やり直す",
      "キャンセル",
      "新しいゲーム",
      "新しいゲームを始めますか",
      "現在の盤面は置き換わり、ベストスコアは残ります",
      "2048 の盤面",
      "空きマス",
      "2048 達成！",
      "ゲームオーバー",
      "おめでとう！さらに大きな数字を目指して続けられます。",
      "動かせるタイルがありません。一手戻すか、新しいゲームを始めてください。",
      "再開する",
      "続ける",
      "上へ移動",
      "左へ移動",
      "下へ移動",
      "右へ移動",
      "同じ数字を合体",
      "進行状況を保存できません。ゲームは続けられます。",
    ],
    ko: [
      "점수",
      "최고 점수",
      "경과 시간",
      "방향키, WASD 또는 스와이프로 같은 숫자를 합쳐 2048에 도전하세요.",
      "되돌리기",
      "다시 시작",
      "취소",
      "새 게임",
      "새 게임을 시작할까요",
      "현재 보드는 교체되며 최고 점수는 유지됩니다",
      "2048 보드",
      "빈칸",
      "2048 달성!",
      "게임 종료",
      "축하해요! 계속 합쳐 더 큰 숫자에 도전할 수 있어요.",
      "더 이상 움직일 수 없어요. 한 수 되돌리거나 새 게임을 시작하세요.",
      "계속",
      "계속하기",
      "위로 이동",
      "왼쪽으로 이동",
      "아래로 이동",
      "오른쪽으로 이동",
      "같은 숫자 합치기",
      "진행 상황을 저장할 수 없어요. 게임은 계속할 수 있어요.",
    ],
  };
  const descriptions = {
    "zh-CN": "合并数字，挑战 2048 · 自动保存进度",
    en: "Merge tiles and reach 2048 · Progress saved automatically",
    "zh-TW": "合併數字，挑戰 2048 · 自動儲存進度",
    "zh-HK": "合併數字，挑戰 2048 · 自動儲存進度",
    ja: "数字を合体させて 2048 へ · 進行状況は自動保存",
    ko: "숫자를 합쳐 2048에 도전 · 진행 상황 자동 저장",
  };
  for (const [locale, values] of Object.entries(rows)) {
    const catalog = WorkTimeApp.data.locales[locale];
    catalog["games.puzzleName"] = "2048";
    catalog["games.puzzleDescription"] = descriptions[locale];
    keys.forEach((key, index) => {
      catalog["games.puzzle." + key] = values[index];
    });
  }
})();
for (const [language, text] of Object.entries({
  "zh-CN": "暂无数据",
  "zh-TW": "暫無資料",
  "zh-HK": "暫無資料",
  en: "No data",
  ja: "データなし",
  ko: "데이터 없음",
}))
  WorkTimeApp.data.locales[language]["analysis.emptyChart"] = text;
(() => {
  const messages = {
    "zh-CN": [
      "每日上下班",
      "每日上下班双轨图，共用日期横轴，各有独立的时间纵轴，两轨时间均从上往下由早到晚。同一天的上下班点由完整竖线连接，不连接不同日期；两轨之间不画刻度和网格，菱形表示晚于21:00下班。顶部卡片显示上下班的最早、最晚和算术平均时间。",
    ],
    "zh-TW": [
      "每日上下班",
      "每日上下班雙軌圖，共用日期橫軸，各有獨立的時間縱軸，兩軌時間均從上往下由早到晚。同一天的上下班點由完整直線連接，不連接不同日期；兩軌之間不畫刻度和網格，菱形表示晚於21:00下班。頂部卡片顯示上下班的最早、最晚和算術平均時間。",
    ],
    "zh-HK": [
      "每日上下班",
      "每日上下班雙軌圖，共用日期橫軸，各有獨立的時間縱軸，兩軌時間均從上往下由早到晚。同一天的上下班點由完整直線連接，不連接不同日期；兩軌之間不畫刻度和網格，菱形表示晚於21:00下班。頂部卡片顯示上下班的最早、最晚和算術平均時間。",
    ],
    en: [
      "Daily arrival and departure",
      "Two clock-time tracks share a date axis and use separate time scales, both increasing from top to bottom. Each continuous vertical line joins arrival and departure on the same date, never across dates. The gap between tracks has no ticks or grid. Diamonds mark departures after 21:00. Top cards show earliest, latest and arithmetic mean arrival and departure times.",
    ],
    ja: [
      "毎日の出退勤",
      "日付軸を共有する出退勤の2つの時刻軸は、どちらも上から下へ早い時刻から遅い時刻の順に表示します。同日の出退勤点を1本の直線で結び、異なる日付は結びません。軸の間に目盛りやグリッドは表示しません。ひし形は21:00より後の退勤です。上部カードには最も早い・遅い出退勤時刻と算術平均を表示します。",
    ],
    ko: [
      "일별 출퇴근",
      "두 출퇴근 시간 축은 날짜 축을 공유하며 각각 위에서 아래로 이른 시간부터 늦은 시간 순으로 표시합니다. 같은 날짜의 출퇴근 점을 하나의 연속 수직선으로 연결하며 다른 날짜는 연결하지 않습니다. 두 축 사이에는 눈금과 격자를 그리지 않습니다. 마름모는 21:00 이후 퇴근을 나타냅니다. 상단 카드에는 가장 이른 출퇴근 시간, 가장 늦은 시간과 산술 평균을 표시합니다.",
    ],
  };
  for (const [language, values] of Object.entries(messages)) {
    WorkTimeApp.data.locales[language]["analysis.dailyChart"] = values[0];
    WorkTimeApp.data.locales[language]["analysis.dailyDescription"] = values[1];
  }
})();
// Game shell and catalog labels are shared by the sidebar and expanded menu.
(() => {
  const keys = [
    "tab",
    "menu",
    "exit",
    "empty",
    "search",
    "noMatches",
    "demoName",
    "demoDescription",
    "demoHint",
    "failed",
  ];
  const messages = {
    "zh-CN": [
      "游戏",
      "游戏菜单",
      "退出游戏",
      "暂无游戏",
      "搜索游戏",
      "没有找到匹配的游戏",
      "容器演示",
      "预览游戏空间与切换效果",
      "游戏空间已就绪。你可以返回游戏菜单，或退出并继续工作记录。",
      "游戏启动失败，请返回菜单重试。",
    ],
    en: [
      "Games",
      "Game menu",
      "Exit games",
      "No games yet",
      "Search games",
      "No matching games",
      "Container demo",
      "Preview the game space and transitions",
      "Your game space is ready. Return to the game menu or exit to continue your work records.",
      "The game could not start. Return to the menu and try again.",
    ],
    "zh-TW": [
      "遊戲",
      "遊戲選單",
      "離開遊戲",
      "暫無遊戲",
      "搜尋遊戲",
      "找不到符合的遊戲",
      "容器示範",
      "預覽遊戲空間與切換效果",
      "遊戲空間已就緒。你可以返回遊戲選單，或離開並繼續工作記錄。",
      "遊戲啟動失敗，請返回選單重試。",
    ],
    "zh-HK": [
      "遊戲",
      "遊戲選單",
      "離開遊戲",
      "暫無遊戲",
      "搜尋遊戲",
      "找不到符合的遊戲",
      "容器示範",
      "預覽遊戲空間與切換效果",
      "遊戲空間已就緒。你可以返回遊戲選單，或離開並繼續工作記錄。",
      "遊戲啟動失敗，請返回選單重試。",
    ],
    ja: [
      "ゲーム",
      "ゲームメニュー",
      "終了",
      "ゲームはまだありません",
      "ゲームを検索",
      "一致するゲームがありません",
      "コンテナデモ",
      "ゲーム領域と切り替え効果を確認",
      "ゲーム領域の準備ができました。ゲームメニューに戻るか、終了して勤務記録を続けられます。",
      "ゲームを開始できませんでした。メニューに戻って再試行してください。",
    ],
    ko: [
      "게임",
      "게임 메뉴",
      "게임 종료",
      "아직 게임이 없습니다",
      "게임 검색",
      "일치하는 게임이 없습니다",
      "컨테이너 데모",
      "게임 공간과 전환 효과 미리 보기",
      "게임 공간이 준비되었습니다. 게임 메뉴로 돌아가거나 종료하여 근무 기록을 계속할 수 있습니다.",
      "게임을 시작하지 못했습니다. 메뉴로 돌아가 다시 시도하세요.",
    ],
  };
  for (const [language, values] of Object.entries(messages))
    keys.forEach((key, index) => {
      WorkTimeApp.data.locales[language]["games." + key] = values[index];
    });
})();
// Linked routine trends and the full-month overtime rhythm.
for (const [language, text] of Object.entries({
  "zh-CN": "休息日加班",
  "zh-TW": "休息日加班",
  "zh-HK": "休息日加班",
  en: "Rest-day overtime",
  ja: "休日出勤",
  ko: "휴일 초과근무",
}))
  WorkTimeApp.data.locales[language]["analysis.restOvertime"] = text;

(() => {
  const keys = [
    "trend",
    "observed",
    "schedule",
    "lateMark",
    "distribution",
    "medianLabel",
    "lateBadge",
    "trendHint",
    "overtime",
    "workedOvertime",
    "recorded",
    "missing",
    "future",
    "longestRange",
    "dualDescription",
  ];
  const messages = {
    "zh-CN": [
      "作息趋势",
      "系统记录",
      "班次基准",
      "21:00 后",
      "加班分布",
      "中位 {time}",
      "21:00 后下班 · {count}",
      "悬停日期，或聚焦数据点后用方向键浏览，查看上下班与加班详情",
      "加班",
      "加班",
      "无加班",
      "无记录",
      "未来日期",
      "最长 {count} · {range}",
      "上下班双轨时间趋势，共用日期横轴，各有独立的时间纵轴；缺失日期断线，菱形表示晚于21:00下班。中位数显示在各轨标题旁。",
    ],
    "zh-TW": [
      "作息趨勢",
      "系統紀錄",
      "班次基準",
      "21:00 後",
      "加班分布",
      "中位 {time}",
      "21:00 後下班 · {count}",
      "懸停日期，或聚焦資料點後用方向鍵瀏覽，查看上下班與加班詳情",
      "加班",
      "加班",
      "已記錄 · 無加班",
      "無納入紀錄",
      "未來日期",
      "最長 {count} · {range}",
      "上下班雙軌時間趨勢，共用日期橫軸，各有獨立的時間縱軸；缺失日期斷線，菱形表示晚於21:00下班。中位數顯示在各軌標題旁。",
    ],
    "zh-HK": [
      "作息趨勢",
      "系統記錄",
      "班次基準",
      "21:00 後",
      "加班分布",
      "中位 {time}",
      "21:00 後下班 · {count}",
      "懸停日期，或聚焦資料點後用方向鍵瀏覽，查看上下班與加班詳情",
      "加班",
      "加班",
      "已記錄 · 無加班",
      "無納入記錄",
      "未來日期",
      "最長 {count} · {range}",
      "上下班雙軌時間趨勢，共用日期橫軸，各有獨立的時間縱軸；缺失日期斷線，菱形表示晚於21:00下班。中位數顯示在各軌標題旁。",
    ],
    en: [
      "Routine trends",
      "System records",
      "Scheduled",
      "After 21:00",
      "Overtime rhythm",
      "Median {time}",
      "After 21:00 · {count}",
      "Hover a date, or focus a point and use arrow keys, to explore arrival, departure and overtime",
      "Overtime",
      "Overtime",
      "Recorded · no overtime",
      "No included record",
      "Upcoming",
      "Longest {count} · {range}",
      "Arrival and departure trends share a date axis and have separate clock-time scales. Missing dates break the lines. Diamonds mark departures after 21:00. Each track header shows its median.",
    ],
    ja: [
      "勤務時刻の推移",
      "システム記録",
      "所定時刻",
      "21:00 より後",
      "残業の分布",
      "中央値 {time}",
      "21:00 より後の退勤 · {count}",
      "日付にポインターを合わせるか、点にフォーカスして矢印キーで移動すると出退勤と残業の詳細を表示します",
      "残業",
      "残業",
      "記録あり · 残業なし",
      "対象記録なし",
      "未来の日付",
      "最長 {count} · {range}",
      "出勤と退勤の推移は日付軸を共有し、時刻軸はそれぞれ独立しています。記録のない日付で線は途切れます。ひし形は21:00より後の退勤を示します。各見出しに中央値を表示します。",
    ],
    ko: [
      "출퇴근 추이",
      "시스템 기록",
      "정규 시간",
      "21:00 이후",
      "초과근무 분포",
      "중앙값 {time}",
      "21:00 이후 퇴근 · {count}",
      "날짜에 마우스를 올리거나 점에 초점을 맞춘 뒤 방향키로 출퇴근 및 초과근무 세부 정보를 확인하세요",
      "초과근무",
      "초과근무",
      "기록 있음 · 초과근무 없음",
      "집계 기록 없음",
      "미래 날짜",
      "최장 {count} · {range}",
      "출근과 퇴근 추이는 날짜 축을 공유하며 각각 별도의 시간 축을 사용합니다. 기록이 없는 날짜에서는 선이 끊깁니다. 마름모는21:00이후 퇴근을 나타냅니다. 각 제목 옆에 중앙값을 표시합니다.",
    ],
  };
  for (const [language, values] of Object.entries(messages))
    keys.forEach((key, index) => {
      WorkTimeApp.data.locales[language]["analysis." + key] = values[index];
    });
})();
// Monthly analysis labels are shared by the offline and published entrypoints.
for (const [language, value] of Object.entries({
  "zh-CN": "返回月历",
  "zh-TW": "返回月曆",
  "zh-HK": "返回月曆",
  en: "Back to calendar",
  ja: "月間カレンダーに戻る",
  ko: "월간 달력으로 돌아가기",
}))
  WorkTimeApp.data.locales[language]["analysis.calendar"] = value;
(() => {
  const keys = [
    "title",
    "toggle",
    "manual",
    "chart",
    "arrival",
    "departure",
    "streak",
    "naturalDays",
    "footer",
    "earliest",
    "latest",
    "overtimeDays",
    "longest",
    "nextDay",
    "days",
    "allDates",
    "baseline",
    "chartDescription",
    "start",
    "end",
    "coverage",
    "ratio",
    "empty",
    "emptyOA",
    "medianStart",
    "medianEnd",
    "late",
    "median",
    "noOvertime",
    "baselineLegend",
  ];
  const messages = {
    "zh-CN": [
      "本月作息",
      "分析",
      "包含手录数据",
      "每日上下班时间",
      "● 上班",
      "■ 下班",
      "连续加班",
      "按连续自然日统计",
      "仅统计截至今天的完整记录，不含未来日期",
      "最早上班",
      "最晚下班",
      "加班 / 记录",
      "最长连续加班",
      "次日",
      "{count} 天",
      "查看全部 {count} 个日期",
      "下班基准",
      "每日上下班时间范围；横轴为日期，纵轴为时间，圆点表示上班，方块表示下班",
      "上班",
      "下班",
      "{count} 天完整记录 · 其中 {manual} 天含手录数据",
      "占记录天数 {value}",
      "暂无符合条件的完整上下班记录",
      "暂无完整 OA 记录，可开启“包含手录数据”查看已填写记录",
      "典型上班时间",
      "典型下班时间",
      "21:00 后下班",
      "典型时间采用中位数",
      "暂无加班记录",
      "虚线：当天班次下班基准 · 浅色区域：21:00 后",
    ],
    "zh-TW": [
      "本月作息",
      "分析",
      "包含手動資料",
      "每日上下班時間",
      "● 上班",
      "■ 下班",
      "連續加班",
      "按連續日曆日統計",
      "僅統計截至今天的完整紀錄，不含未來日期",
      "最早上班",
      "最晚下班",
      "加班 / 紀錄",
      "最長連續加班",
      "次日",
      "{count} 天",
      "查看全部 {count} 個日期",
      "下班基準",
      "每日上下班時間範圍；橫軸為日期，縱軸為時間，圓點表示上班，方塊表示下班",
      "上班",
      "下班",
      "{count} 天完整紀錄 · 其中 {manual} 天含手動資料",
      "占紀錄天數 {value}",
      "暫無符合條件的完整上下班紀錄",
      "暫無完整 OA 紀錄，可開啟「包含手動資料」查看已填寫紀錄",
      "典型上班時間",
      "典型下班時間",
      "21:00 後下班",
      "典型時間採用中位數",
      "暫無加班紀錄",
      "虛線：當天班次下班基準 · 淺色區域：21:00 後",
    ],
    "zh-HK": [
      "本月作息",
      "分析",
      "包含手動資料",
      "每日上下班時間",
      "● 上班",
      "■ 下班",
      "連續加班",
      "按連續日曆日統計",
      "僅統計截至今天的完整記錄，不含未來日期",
      "最早上班",
      "最晚下班",
      "加班 / 記錄",
      "最長連續加班",
      "次日",
      "{count} 天",
      "查看全部 {count} 個日期",
      "下班基準",
      "每日上下班時間範圍；橫軸為日期，縱軸為時間，圓點表示上班，方塊表示下班",
      "上班",
      "下班",
      "{count} 天完整記錄 · 其中 {manual} 天含手動資料",
      "佔記錄天數 {value}",
      "暫無符合條件的完整上下班記錄",
      "暫無完整 OA 記錄，可開啟「包含手動資料」查看已填寫記錄",
      "典型上班時間",
      "典型下班時間",
      "21:00 後下班",
      "典型時間採用中位數",
      "暫無加班記錄",
      "虛線：當天班次下班基準 · 淺色區域：21:00 後",
    ],
    en: [
      "Monthly routine",
      "Routine analysis",
      "Include manual entries",
      "Daily arrival and departure",
      "● Arrival",
      "■ Departure",
      "Overtime streak",
      "Consecutive calendar days",
      "Complete records through today; future dates excluded",
      "Earliest arrival",
      "Latest departure",
      "Overtime days / recorded days",
      "Longest overtime streak",
      "Next day",
      "{count} days",
      "Show all {count} dates",
      "Scheduled departure",
      "Daily arrival and departure ranges; dates on the horizontal axis, times on the vertical axis; circles indicate arrival and squares departure",
      "Arrival",
      "Departure",
      "{count} complete days · {manual} include manual entries",
      "{value} of recorded days",
      "No eligible complete arrival and departure records",
      "No complete OA records. Enable manual entries to include filled records.",
      "Typical arrival time",
      "Typical departure time",
      "Departure after 21:00",
      "Typical times use the median",
      "No overtime records",
      "Dashed: scheduled departure for each day · Shaded: after 21:00",
    ],
    ja: [
      "今月の勤務傾向",
      "勤務分析",
      "手入力を含める",
      "毎日の出退勤時刻",
      "● 出勤",
      "■ 退勤",
      "連続残業",
      "暦日の連続で集計",
      "本日までの完全な記録のみ。未来の日付は除外",
      "最も早い出勤",
      "最も遅い退勤",
      "残業日数 / 記録日数",
      "最長連続残業",
      "翌日",
      "{count} 日",
      "全 {count} 日を表示",
      "所定退勤時刻",
      "毎日の出退勤範囲。横軸は日付、縦軸は時刻。丸は出勤、四角は退勤",
      "出勤",
      "退勤",
      "完全な記録 {count} 日 · 手入力を含む {manual} 日",
      "記録日数の {value}",
      "対象となる完全な出退勤記録はありません",
      "完全な OA 記録がありません。手入力を有効にすると入力済みの記録を表示します。",
      "通常の出勤時刻",
      "通常の退勤時刻",
      "21:00 より後の退勤",
      "通常の時刻は中央値を使用",
      "残業記録はありません",
      "破線：各日の所定退勤時刻 · 網掛け：21:00 より後",
    ],
    ko: [
      "이번 달 근무 패턴",
      "근무 분석",
      "수동 입력 포함",
      "일별 출퇴근 시간",
      "● 출근",
      "■ 퇴근",
      "연속 초과근무",
      "연속 달력 날짜 기준",
      "오늘까지의 완전한 기록만 집계하며 미래 날짜 제외",
      "가장 이른 출근",
      "가장 늦은 퇴근",
      "초과근무일 / 기록일",
      "최장 연속 초과근무",
      "다음 날",
      "{count}일",
      "날짜 {count}개 모두 보기",
      "정규 퇴근 시간",
      "일별 출퇴근 범위. 가로축은 날짜, 세로축은 시간. 원은 출근, 사각형은 퇴근",
      "출근",
      "퇴근",
      "완전한 기록 {count}일 · 수동 입력 포함 {manual}일",
      "기록일의 {value}",
      "조건에 맞는 완전한 출퇴근 기록이 없습니다",
      "완전한 OA 기록이 없습니다. 수동 입력을 활성화하면 입력된 기록을 볼 수 있습니다.",
      "일반적인 출근 시간",
      "일반적인 퇴근 시간",
      "21:00 이후 퇴근",
      "일반적인 시간은 중앙값 사용",
      "초과근무 기록이 없습니다",
      "점선: 일별 정규 퇴근 시간 · 음영: 21:00 이후",
    ],
  };
  for (const [language, values] of Object.entries(messages))
    keys.forEach((key, index) => {
      WorkTimeApp.data.locales[language]["analysis." + key] = values[index];
    });
})();

(() => {
  const messages = {
    "zh-CN": [
      "确认",
      "预览中，确认后保存",
      "重置 {count} 天",
      "全部重置 {count} 天",
      "填写 {count} 天",
      "批量修改已保存。",
      "保存失败，当前输入已保留，请重试。",
    ],
    "zh-TW": [
      "確認",
      "預覽中，確認後儲存",
      "重設 {count} 天",
      "全部重設 {count} 天",
      "填寫 {count} 天",
      "批次修改已儲存。",
      "儲存失敗，目前輸入已保留，請重試。",
    ],
    "zh-HK": [
      "確認",
      "預覽中，確認後儲存",
      "重設 {count} 天",
      "全部重設 {count} 天",
      "填寫 {count} 天",
      "批次修改已儲存。",
      "儲存失敗，目前輸入已保留，請重試。",
    ],
    en: [
      "Confirm",
      "Preview · confirm to save",
      "Reset {count} days",
      "Reset all {count} days",
      "Fill {count} days",
      "Batch changes saved.",
      "Save failed. Your entries are still here. Please try again.",
    ],
    ja: [
      "確定",
      "プレビュー中・確定して保存",
      "{count} 日をリセット",
      "全 {count} 日をリセット",
      "{count} 日を入力",
      "一括変更を保存しました。",
      "保存できませんでした。入力内容は保持されています。もう一度お試しください。",
    ],
    ko: [
      "확인",
      "미리 보기 · 확인 후 저장",
      "{count}일 초기화",
      "전체 {count}일 초기화",
      "{count}일 입력",
      "일괄 변경 사항이 저장되었습니다.",
      "저장하지 못했습니다. 입력 내용은 유지됩니다. 다시 시도해 주세요.",
    ],
  };
  const keys = [
    "confirm",
    "preview",
    "resetCount",
    "resetAllCount",
    "fillCount",
    "saved",
    "saveFailed",
  ];
  for (const [locale, values] of Object.entries(messages))
    keys.forEach((key, index) => {
      WorkTimeApp.data.locales[locale]["batch." + key] = values[index];
    });
})();
// Batch actions share a compact row; their existing title/ARIA keeps full scope.
(() => {
  for (const [language, [label, selected]] of Object.entries({
    "zh-CN": ["全部重置", "重置所选"],
    "zh-TW": ["全部重設", "重設所選"],
    "zh-HK": ["全部重設", "重設所選"],
    en: ["Reset all", "Reset"],
    ko: ["전체 초기화", "초기화"],
    ja: ["リセット", "リセット"],
  })) {
    WorkTimeApp.data.locales[language]["short.batchReset"] = label;
    WorkTimeApp.data.locales[language]["short.batchResetSelected"] = selected;
  }
})();
(() => {
  const labels = {
    "zh-CN": ["天气", "{days} 天", "不显示"],
    "zh-TW": ["天氣", "{days} 天", "不顯示"],
    "zh-HK": ["天氣", "{days} 天", "不顯示"],
    en: ["Weather", "{days} days", "Hidden"],
    ko: ["날씨", "{days} 일", "표시 안 함"],
    ja: ["天気", "{days} 日", "非表示"],
  };
  for (const [locale, [label, days, off]] of Object.entries(labels))
    Object.assign(WorkTimeApp.data.locales[locale], {
      "weather.settings.label": label,
      "weather.settings.days": days,
      "weather.settings.off": off,
    });
})();
(() => {
  const rows = {
    "zh-CN": ["所需加班总工时", "可用工时"],
    "zh-TW": ["所需加班總工時", "可用工時"],
    "zh-HK": ["所需加班總工時", "可用工時"],
    en: ["Total OT needed", "Available"],
    ko: ["필요한 총 초과근무 시간", "가능 시간"],
    ja: ["必要な総残業時間", "余裕時間"],
  };
  for (const [language, [needed, available]] of Object.entries(rows))
    Object.assign(WorkTimeApp.data.locales[language], {
      "summary.totalOvertimeNeeded": needed,
      "short.available": available,
      "short.target.remaining": "{label} · {count} d",
    });
})();
(() => {
  for (const [locale, value] of Object.entries({
    "zh-CN": "当日加班",
    "zh-TW": "當日加班",
    "zh-HK": "當日加班",
    en: "Daily overtime",
    ko: "일일 초과근무",
    ja: "当日の残業時間",
  }))
    WorkTimeApp.data.locales[locale]["preview.dailyOvertime"] = value;
})();
/** Short forms for fixed-width panels; full wording stays in titles/ARIA. */
(() => {
  const keys = [
    "short.brand",
    "short.target",
    "short.workOT",
    "short.restOT",
    "short.monthOT",
    "short.averageFormula",
    "short.balanceFormula",
    "short.restOvertimeDays",
    "short.preview.hours",
    "short.preview.ot",
    "short.preview.attendance",
    "summary.leaveHours",
    "summary.workOvertimeRequirement",
  ];
  const rows = {
    "zh-CN": [
      "工时记录",
      "日均加班目标",
      "工作日加班",
      "休息日加班",
      "当月计划加班天数",
      "工作日加班 ÷ 出勤",
      "工作日加班 − 目标 × 出勤",
      "休息日加班：{count} d",
      "工时",
      "加班",
      "出勤",
      "请假时长",
      "工作日加班要求",
    ],
    "zh-TW": [
      "工時記錄",
      "日均加班目標",
      "工作日加班",
      "休息日加班",
      "當月計劃加班天數",
      "工作日加班 ÷ 出勤",
      "工作日加班 − 目標 × 出勤",
      "休息日加班：{count} d",
      "工時",
      "加班",
      "出勤",
      "請假時長",
      "工作日加班要求",
    ],
    "zh-HK": [
      "工時記錄",
      "日均加班目標",
      "工作日加班",
      "休息日加班",
      "當月計劃加班天數",
      "工作日加班 ÷ 出勤",
      "工作日加班 − 目標 × 出勤",
      "休息日加班：{count} d",
      "工時",
      "加班",
      "出勤",
      "請假時長",
      "工作日加班要求",
    ],
    en: [
      "Timesheet",
      "Daily OT target",
      "Weekday OT",
      "Rest-day OT",
      "Planned OT days this month",
      "OT ÷ days",
      "OT − goal × days",
      "Rest-day OT: {count} d",
      "Hours",
      "OT",
      "Attendance",
      "Leave hours",
      "Required weekday OT",
    ],
    ko: [
      "근무 기록",
      "일평균 초과근무 목표",
      "평일 초과",
      "휴일 초과",
      "이번 달 초과근무 예정 일수",
      "평일 초과 ÷ 출근일수",
      "평일 초과 − 목표 × 출근일수",
      "휴일 초과근무: {count} d",
      "근무",
      "초과",
      "출근",
      "휴가 시간",
      "평일 초과근무 목표",
    ],
    ja: [
      "勤務記録",
      "日平均残業目標",
      "平日残業",
      "休日残業",
      "今月の残業予定日数",
      "平日残業 ÷ 出勤日数",
      "平日残業 − 目標 × 出勤日数",
      "休日残業：{count} d",
      "勤務",
      "残業",
      "出勤",
      "休暇時間",
      "平日残業の必要時間",
    ],
  };
  for (const [locale, values] of Object.entries(rows))
    Object.assign(
      WorkTimeApp.data.locales[locale],
      Object.fromEntries(keys.map((key, index) => [key, values[index]])),
    );
})();
/** Compact summary labels retain their full wording in hints and ARIA. */
(() => {
  for (const [locale, catalog] of Object.entries(WorkTimeApp.data.locales)) {
    const labels =
      locale === "en"
        ? ["OT goal", "Balance", "Total", "Planned OT"]
        : [
            catalog["short.target"],
            catalog["summary.hoursBalance"],
            catalog["copy.016315b388"],
            catalog["short.monthOT"],
          ];
    [
      "short.targetHeading",
      "short.hoursBalance",
      "short.totalHours",
      "short.plannedOT",
    ].forEach((key, index) => {
      catalog[key] = labels[index];
    });
  }
})();
/** Complete contextual messages shared by the new presentation paths. */
(() => {
  const keys = [
    "summary.remaining",
    "history.english",
    "history.chinese",
    "history.languageNote",
    "date.tabs",
    "calendar.kind.work",
    "calendar.kind.off",
    "calendar.kind.makeup",
    "calendar.kind.extra",
    "unit.hour",
    "unit.hourPerDay",
    "history.bce",
    "editor.timeIssue",
    "schedule.description",
    "backup.tooLarge",
  ];
  const rows = {
    "zh-CN": [
      "{label} · 剩余 {days}",
      "英文维基百科",
      "中文维基百科",
      "历史事件正文为英语。",
      "历史与节日",
      "工作日",
      "休息日",
      "调休日",
      "奋斗日",
      "h",
      "h/d",
      "公元前{year}年",
      "时间异常：下班 {end} 早于上班 {start}，不计入工时。",
      "{start}–{end} · {breaks}",
      "备份超过 {size} MB 大小限制。",
    ],
    en: [
      "{label} · {days} left",
      "English Wikipedia",
      "Chinese Wikipedia",
      "Historical event text is in English.",
      "History and festivals",
      "Work",
      "Off",
      "Makeup",
      "Extra",
      "h",
      "h/d",
      "{year} BCE",
      "Time issue: clock-out {end} is before clock-in {start}. Excluded from work hours.",
      "{start}–{end} · {breaks}",
      "Backup exceeds the {size} MB size limit.",
    ],
    "zh-TW": [
      "{label} · 剩餘 {days}",
      "英文維基百科",
      "中文維基百科",
      "歷史事件內文為英語。",
      "歷史與節日",
      "工作日",
      "休息日",
      "補班日",
      "額外工作日",
      "h",
      "h/d",
      "西元前{year}年",
      "時間異常：下班 {end} 早於上班 {start}，不計入工時。",
      "{start}–{end} · {breaks}",
      "備份超過 {size} MB 大小限制。",
    ],
    "zh-HK": [
      "{label} · 剩餘 {days}",
      "英文維基百科",
      "中文維基百科",
      "歷史事件內文為英語。",
      "歷史與節日",
      "工作日",
      "休息日",
      "補班日",
      "額外工作日",
      "h",
      "h/d",
      "公元前{year}年",
      "時間異常：下班 {end} 早於上班 {start}，不計入工時。",
      "{start}–{end} · {breaks}",
      "備份超過 {size} MB 大小限制。",
    ],
    ko: [
      "{label} · {days} 남음",
      "영어 위키백과",
      "중국어 위키백과",
      "역사 사건의 본문은 영어로 제공됩니다.",
      "역사 및 기념일",
      "근무",
      "휴무",
      "대체근무",
      "추가근무",
      "시간",
      "시간/일",
      "기원전 {year}년",
      "시간 오류: 퇴근 {end}이 출근 {start}보다 빠릅니다. 근무 시간에서 제외됩니다.",
      "{start}–{end} · {breaks}",
      "백업이 {size} MB 제한을 초과합니다.",
    ],
    ja: [
      "{label} · 残り{days}",
      "英語版ウィキペディア",
      "中国語版ウィキペディア",
      "歴史上の出来事の本文は英語です。",
      "歴史と祝祭日",
      "勤務",
      "休み",
      "振替勤務",
      "追加勤務",
      "時間",
      "時間/日",
      "紀元前{year}年",
      "時刻の問題：退勤{end}が出勤{start}より前です。労働時間には含めません。",
      "{start}–{end} · {breaks}",
      "バックアップが{size} MBの上限を超えています。",
    ],
  };
  for (const [locale, values] of Object.entries(rows))
    Object.assign(
      WorkTimeApp.data.locales[locale],
      Object.fromEntries(keys.map((key, index) => [key, values[index]])),
    );
})();

(() => {
  const rows = {
    "zh-CN": [
      "删除这次导入？\n涉及 {affected} 个日期。",
      "共 {imports} 条记录 · {dates} 个有效日期",
      "未解析到任何考勤数据",
      "重复考勤已合并，保留最新一次导入",
    ],
    en: [
      "Delete this import?\n{affected} dates affected.",
      "{imports} records · {dates} valid dates",
      "No attendance data found",
      "Duplicate attendance records merged. The latest import was kept.",
    ],
    "zh-TW": [
      "刪除這次匯入？\n涉及 {affected} 個日期。",
      "共 {imports} 條記錄 · {dates} 個有效日期",
      "未解析到任何考勤資料",
      "重複出勤記錄已合併，保留最新一次匯入",
    ],
    "zh-HK": [
      "刪除這次匯入？\n涉及 {affected} 個日期。",
      "共 {imports} 條記錄 · {dates} 個有效日期",
      "未解析到任何考勤資料",
      "重複考勤記錄已合併，保留最新一次匯入",
    ],
    ko: [
      "이 가져오기를 삭제할까요?\n{affected}개 날짜에 영향을 줍니다.",
      "기록 {imports}개 · 유효 날짜 {dates}개",
      "근태 데이터를 찾지 못했습니다",
      "중복 근태 기록을 합쳐 가장 최근에 가져온 기록을 남겼습니다.",
    ],
    ja: [
      "この取込を削除しますか？\n{affected}日分が対象です。",
      "記録{imports}件・有効な日付{dates}日分",
      "解析できる勤怠データがありません",
      "重複する勤怠記録をまとめ、最新の取込を残しました。",
    ],
  };
  for (const [
    language,
    [confirmation, totals, noAttendanceData, duplicateBatch],
  ] of Object.entries(rows))
    Object.assign(WorkTimeApp.data.locales[language], {
      "import.deleteSummary": confirmation,
      "import.historyTotals": totals,
      "import.noAttendanceData": noAttendanceData,
      "import.duplicateBatch": duplicateBatch,
    });
})();

(() => {
  const rows = {
    "zh-CN": ["共 {count} 条记录", "{count} 个有效日期"],
    "zh-TW": ["共 {count} 條記錄", "{count} 個有效日期"],
    "zh-HK": ["共 {count} 條記錄", "{count} 個有效日期"],
    en: ["{count} records", "{count} valid dates"],
    ja: ["記録{count}件", "有効な日付{count}日分"],
    ko: ["기록 {count}개", "유효 날짜 {count}개"],
  };
  for (const [language, [records, dates]] of Object.entries(rows))
    Object.assign(WorkTimeApp.data.locales[language], {
      "import.historyRecords": records,
      "import.historyDates": dates,
    });
})();

(() => {
  const rows = {
    "zh-CN": [
      "刷新页面？",
      "刷新",
      "刷新会丢失未导入的考勤文本和其他未保存的修改。",
    ],
    "zh-TW": [
      "重新整理頁面？",
      "重新整理",
      "重新整理會遺失未匯入的考勤文字和其他未儲存的變更。",
    ],
    "zh-HK": [
      "重新載入頁面？",
      "重新載入",
      "重新載入會遺失未匯入的考勤文字和其他未儲存的變更。",
    ],
    en: [
      "Reload this page?",
      "Reload",
      "Reloading will discard unimported attendance text and other unsaved changes.",
    ],
    ko: [
      "페이지를 새로고침할까요?",
      "새로고침",
      "새로고침하면 가져오지 않은 근태 텍스트와 저장하지 않은 변경사항이 사라집니다.",
    ],
    ja: [
      "ページを再読み込みしますか？",
      "再読み込み",
      "再読み込みすると、取り込んでいない勤怠テキストと未保存の変更が失われます。",
    ],
  };
  for (const [language, [title, confirm, warning]] of Object.entries(rows))
    Object.assign(WorkTimeApp.data.locales[language], {
      "import.reloadTitle": title,
      "import.reloadConfirm": confirm,
      "import.reloadDraftWarning": warning,
    });
})();

// Compact headings and supporting copy for the structured source tooltip.
(() => {
  const rows = {
    "zh-CN": ["导入优先", "手录优先", "缺失时间由手录补齐"],
    "zh-TW": ["匯入優先", "手動記錄優先", "缺少時間由手動記錄補齊"],
    "zh-HK": ["匯入優先", "手動記錄優先", "缺少時間由手動記錄補齊"],
    en: [
      "OA first",
      "Manual first",
      "Missing times are filled from manual entries",
    ],
    ja: ["OA 優先", "手入力優先", "不足時刻は手入力で補完"],
    ko: ["OA 우선", "수동 우선", "누락 시간은 수동 기록으로 보완"],
  };
  for (const [language, [oaTitle, manualTitle, oaNote]] of Object.entries(rows))
    Object.assign(WorkTimeApp.data.locales[language], {
      "source.oaTitle": oaTitle,
      "source.manualTitle": manualTitle,
      "source.oaNote": oaNote,
    });
})();

// Per-card source preference and field-level OA completion.
(() => {
  const rows = {
    "zh-CN": [
      "导入优先，缺失时间由手录补齐",
      "仅使用手录数据",
      "点击切换为手录优先",
      "点击切换为导入优先",
      "上班时间由手录补齐",
      "下班时间由手录补齐",
    ],
    "zh-TW": [
      "匯入優先，缺少時間由手動記錄補齊",
      "僅使用手動記錄",
      "點擊切換為手動優先",
      "點擊切換為匯入優先",
      "上班時間由手動記錄補齊",
      "下班時間由手動記錄補齊",
    ],
    "zh-HK": [
      "匯入優先，缺少時間由手動記錄補齊",
      "僅使用手動記錄",
      "點擊切換為手動優先",
      "點擊切換為匯入優先",
      "上班時間由手動記錄補齊",
      "下班時間由手動記錄補齊",
    ],
    en: [
      "OA first; missing times filled from manual entries",
      "Manual entries only",
      "Click to use manual entries only",
      "Click to prefer OA",
      "Start filled from manual entry",
      "End filled from manual entry",
    ],
    ja: [
      "OA 優先、不足時刻は手入力で補完",
      "手入力のみ使用",
      "クリックして手入力優先に切替",
      "クリックして OA 優先に切替",
      "出勤時刻を手入力で補完",
      "退勤時刻を手入力で補完",
    ],
    ko: [
      "OA 우선, 누락 시간은 수동 기록으로 보완",
      "수동 기록만 사용",
      "클릭하여 수동 우선으로 전환",
      "클릭하여 OA 우선으로 전환",
      "출근 시간을 수동 기록으로 보완",
      "퇴근 시간을 수동 기록으로 보완",
    ],
  };
  for (const [language, values] of Object.entries(rows))
    [
      "oa",
      "manual",
      "switchManual",
      "switchOA",
      "filledStart",
      "filledEnd",
    ].forEach((key, index) => {
      WorkTimeApp.data.locales[language]["source." + key] = values[index];
    });
})();

for (const [language, text] of Object.entries({
  "zh-CN": "含手录数据",
  "zh-TW": "含手動資料",
  "zh-HK": "含手動資料",
  en: "Includes manual entries",
  ja: "手入力を含む",
  ko: "수동 입력 포함",
}))
  WorkTimeApp.data.locales[language]["analysis.manualRecord"] = text;

for (const [language, values] of Object.entries({
  "zh-CN": ["手录数据", "节假日加班"],
  "zh-TW": ["手動資料", "節假日加班"],
  "zh-HK": ["手動資料", "節假日加班"],
  en: ["Manual entry", "Public-holiday overtime"],
  ja: ["手入力", "祝日出勤"],
  ko: ["수동 입력", "공휴일 초과근무"],
}))
  ["manualTag", "holidayOvertime"].forEach((key, index) => {
    WorkTimeApp.data.locales[language]["analysis." + key] = values[index];
  });

(() => {
  const keys = [
    "latestStart",
    "earliestEnd",
    "averageStart",
    "averageEnd",
    "average",
  ];
  const labels = {
    "zh-CN": [
      "最晚上班",
      "最早下班",
      "平均上班时间",
      "平均下班时间",
      "算术平均",
    ],
    "zh-TW": [
      "最晚上班",
      "最早下班",
      "平均上班時間",
      "平均下班時間",
      "算術平均",
    ],
    "zh-HK": [
      "最晚上班",
      "最早下班",
      "平均上班時間",
      "平均下班時間",
      "算術平均",
    ],
    en: [
      "Latest arrival",
      "Earliest departure",
      "Average arrival time",
      "Average departure time",
      "Arithmetic mean",
    ],
    ja: [
      "最も遅い出勤",
      "最も早い退勤",
      "平均出勤時刻",
      "平均退勤時刻",
      "算術平均",
    ],
    ko: [
      "가장 늦은 출근",
      "가장 이른 퇴근",
      "평균 출근 시간",
      "평균 퇴근 시간",
      "산술 평균",
    ],
  };
  for (const [language, values] of Object.entries(labels))
    keys.forEach((key, index) => {
      WorkTimeApp.data.locales[language]["analysis." + key] = values[index];
    });
})();
for (const [language, label] of Object.entries({
  "zh-CN": "开始游戏",
  "zh-TW": "開始遊戲",
  "zh-HK": "開始遊戲",
  en: "Play game",
  ja: "ゲームを開始",
  ko: "게임 시작",
})) {
  WorkTimeApp.data.locales[language]["games.play"] = label;
}
(() => {
  const keys = [
    "title",
    "empty",
    "unavailable",
    "saved",
    "best",
    "wins",
    "completed",
  ];
  const messages = {
    "zh-CN": [
      "进度",
      "暂无记录",
      "无法读取",
      "有已保存进度",
      "最高分 {n}",
      "获胜 {n} 局",
      "已完成 {n} 关",
    ],
    "zh-TW": [
      "進度",
      "暫無紀錄",
      "無法讀取",
      "有已儲存進度",
      "最高分 {n}",
      "獲勝 {n} 局",
      "已完成 {n} 關",
    ],
    "zh-HK": [
      "進度",
      "暫無紀錄",
      "無法讀取",
      "有已儲存進度",
      "最高分 {n}",
      "獲勝 {n} 局",
      "已完成 {n} 關",
    ],
    en: [
      "Progress",
      "No record yet",
      "Unavailable",
      "Saved progress",
      "Best score {n}",
      "Wins {n}",
      "Completed {n}",
    ],
    ja: [
      "進捗",
      "記録なし",
      "読み込み不可",
      "保存済みの進捗あり",
      "最高スコア {n}",
      "勝利数 {n}",
      "クリア数 {n}",
    ],
    ko: [
      "진행 상황",
      "기록 없음",
      "읽을 수 없음",
      "저장된 진행 상황 있음",
      "최고 점수 {n}",
      "승리 {n}회",
      "완료 {n}개",
    ],
  };
  for (const [language, values] of Object.entries(messages))
    keys.forEach((key, index) => {
      WorkTimeApp.data.locales[language]["games.progress." + key] =
        values[index];
    });
})();
(() => {
  const keys = [
    "achievements.label",
    "achievements.bronze",
    "achievements.silver",
    "achievements.gold",
    "achievements.locked",
    "achievements.unlocked",
    "achievements.justUnlocked",
    "achievements.notAvailable",
    "puzzle.trophy",
  ];
  const messages = {
    "zh-CN": [
      "游戏成就",
      "铜杯",
      "银杯",
      "金杯",
      "未解锁",
      "已解锁",
      "已解锁{trophy}",
      "暂未接入奖杯系统",
      "在手动对局中达到 {tile} 方块",
    ],
    "zh-TW": [
      "遊戲成就",
      "銅盃",
      "銀盃",
      "金盃",
      "未解鎖",
      "已解鎖",
      "已解鎖{trophy}",
      "暫未接入獎盃系統",
      "在手動對局中達到 {tile} 方塊",
    ],
    "zh-HK": [
      "遊戲成就",
      "銅杯",
      "銀杯",
      "金杯",
      "未解鎖",
      "已解鎖",
      "已解鎖{trophy}",
      "暫未接入獎杯系統",
      "在手動對局中達到 {tile} 方塊",
    ],
    en: [
      "Game achievements",
      "Bronze trophy",
      "Silver trophy",
      "Gold trophy",
      "Locked",
      "Unlocked",
      "{trophy} unlocked",
      "No achievements available yet",
      "Reach a {tile} tile in a manual game",
    ],
    ja: [
      "ゲームの実績",
      "銅のトロフィー",
      "銀のトロフィー",
      "金のトロフィー",
      "未解除",
      "解除済み",
      "{trophy}を獲得",
      "実績機能は未対応です",
      "手動プレイで {tile} のタイルに到達する",
    ],
    ko: [
      "게임 업적",
      "동 트로피",
      "은 트로피",
      "금 트로피",
      "잠김",
      "해제됨",
      "{trophy} 획득",
      "아직 업적을 지원하지 않습니다",
      "직접 플레이하여 {tile} 타일에 도달하기",
    ],
  };
  for (const [language, values] of Object.entries(messages))
    keys.forEach((key, index) => {
      WorkTimeApp.data.locales[language]["games." + key] = values[index];
    });
})();
(() => {
  const keys = [
    "localInvalid",
    "changed",
    "recovery",
    "storageError",
    "gameOnly",
  ];
  const messages = {
    "zh-CN": [
      "本机游戏存档损坏，已停止操作，原始数据未删除。",
      "读取备份期间游戏存档已变化，请重试。",
      "游戏存档恢复尚未完成，请释放存储空间后重新打开页面。",
      "无法读取或保存游戏存档，请检查浏览器存储权限。",
      "游戏专用存档已停止支持。",
    ],
    "zh-TW": [
      "本機遊戲存檔已損毀，操作已停止，原始資料仍保留。",
      "讀取備份時遊戲存檔已變更，請再試一次。",
      "遊戲存檔尚未完成復原，請釋放儲存空間後重新開啟頁面。",
      "無法讀取或儲存遊戲存檔，請檢查瀏覽器儲存權限。",
      "遊戲專用存檔已停止支援。",
    ],
    "zh-HK": [
      "本機遊戲存檔已損壞，操作已停止，原始資料仍保留。",
      "讀取備份期間遊戲存檔已變更，請重試。",
      "遊戲存檔尚未完成復原，請釋放儲存空間後重新開啟頁面。",
      "無法讀取或儲存遊戲存檔，請檢查瀏覽器儲存權限。",
      "遊戲專用存檔已停止支援。",
    ],
    en: [
      "Local game saves are damaged. The original data is still there.",
      "Game saves changed while preparing the backup. Please try again.",
      "Game save recovery is incomplete. Free up storage space and reopen the page.",
      "Game saves could not be read or written. Check your browser storage permissions.",
      "Game-only backups are no longer supported.",
    ],
    ja: [
      "ローカルのゲームセーブデータが破損しています。元のデータは残っています。",
      "バックアップの準備中にゲームセーブデータが更新されました。もう一度お試しください。",
      "ゲームセーブデータの復元が完了していません。空き容量を確保してページを開き直してください。",
      "ゲームセーブデータを読み書きできません。ブラウザーのストレージ権限を確認してください。",
      "ゲーム専用バックアップのサポートは終了しました。",
    ],
    ko: [
      "기기의 게임 저장 데이터가 손상되었습니다. 원본 데이터는 보존되어 있습니다.",
      "백업을 준비하는 동안 게임 저장 데이터가 변경되었습니다. 다시 시도해 주세요.",
      "게임 저장 데이터 복구가 완료되지 않았습니다. 저장 공간을 확보한 후 페이지를 다시 열어 주세요.",
      "게임 저장 데이터를 읽거나 저장할 수 없습니다. 브라우저 저장소 권한을 확인해 주세요.",
      "게임 전용 백업 지원이 종료되었습니다.",
    ],
  };
  for (const [language, values] of Object.entries(messages))
    keys.forEach((key, index) => {
      WorkTimeApp.data.locales[language]["gameArchive." + key] = values[index];
    });
})();
for (const [language, labels] of Object.entries({
  "zh-CN": [
    "完整备份（含游戏存档）：点击复制，按住两秒下载",
    "同时包含 {count} 个游戏存档，恢复将替换此浏览器中的全部游戏存档。",
    "此备份仅恢复工作数据，游戏存档保持不变。",
    "不支持此完整备份版本。",
  ],
  "zh-TW": [
    "完整備份（含遊戲存檔）：點擊複製，按住兩秒下載",
    "同時包含 {count} 個遊戲存檔，還原將取代此瀏覽器中的全部遊戲存檔。",
    "此備份僅還原工作資料，遊戲存檔保持不變。",
    "不支援此完整備份版本。",
  ],
  "zh-HK": [
    "完整備份（含遊戲存檔）：點擊複製，按住兩秒下載",
    "同時包含 {count} 個遊戲存檔，還原將取代此瀏覽器中的全部遊戲存檔。",
    "此備份僅還原工作資料，遊戲存檔保持不變。",
    "不支援此完整備份版本。",
  ],
  en: [
    "Full backup including game saves: click to copy, hold for two seconds to download",
    "Also includes {count} game saves. Restoring replaces all game saves in this browser.",
    "This backup restores work data only. Game saves remain unchanged.",
    "This full backup version is not supported.",
  ],
  ja: [
    "ゲームのセーブを含む完全バックアップ：クリックでコピー、2秒長押しでダウンロード",
    "ゲームのセーブ {count} 件も含まれます。復元すると、このブラウザーのすべてのゲームセーブが置き換わります。",
    "このバックアップは勤務データのみを復元します。ゲームのセーブは変更されません。",
    "この完全バックアップのバージョンには対応していません。",
  ],
  ko: [
    "게임 저장을 포함한 전체 백업: 클릭하여 복사, 2초간 눌러 다운로드",
    "게임 저장 {count}개도 포함됩니다. 복원하면 이 브라우저의 모든 게임 저장이 교체됩니다.",
    "이 백업은 근무 데이터만 복원합니다. 게임 저장은 변경되지 않습니다.",
    "지원하지 않는 전체 백업 버전입니다.",
  ],
})) {
  const locale = WorkTimeApp.data.locales[language];
  locale["copy.17860d9b22"] = labels[0];
  locale["copy.f958aadb8e"] = labels[0];
  locale["backup.includesGames"] = labels[1];
  locale["backup.workOnly"] = labels[2];
  locale["backup.unsupported"] = labels[3];
}
for (const [language, labels] of Object.entries({
  "zh-CN": [
    "恢复将用备份中的牧场进度覆盖本机进度。",
    "本机牧场进度会保留。",
    "备份中的牧场存档无效或版本不受支持。",
  ],
  "zh-TW": [
    "還原會以備份中的牧場進度覆蓋本機進度。",
    "本機牧場進度會保留。",
    "備份中的牧場存檔無效或版本不受支援。",
  ],
  "zh-HK": [
    "還原會以備份中的牧場進度覆蓋本機進度。",
    "本機牧場進度會保留。",
    "備份中的牧場存檔無效或版本不受支援。",
  ],
  en: [
    "Restoring replaces this device's ranch progress with the backup.",
    "Ranch progress on this device will be kept.",
    "The backup contains an invalid or unsupported ranch save.",
  ],
  ja: [
    "復元すると、この端末の牧場の進行状況がバックアップの内容で上書きされます。",
    "この端末の牧場の進行状況は保持されます。",
    "バックアップ内の牧場セーブデータが無効か、非対応のバージョンです。",
  ],
  ko: [
    "복원하면 이 기기의 목장 진행 상황이 백업 내용으로 바뀝니다.",
    "이 기기의 목장 진행 상황은 유지됩니다.",
    "백업의 목장 저장 데이터가 올바르지 않거나 지원되지 않는 버전입니다.",
  ],
})) {
  const locale = WorkTimeApp.data.locales[language];
  locale["backup.ranchIncluded"] = labels[0];
  locale["backup.ranchPreserved"] = labels[1];
  locale["backup.ranchInvalid"] = labels[2];
}
// Personal agenda labels.
for (const [language, labels] of Object.entries({
  "zh-CN": [
    "工时",
    "日程",
    "新增日程",
    "标题",
    "日期",
    "全天",
    "开始时间",
    "结束时间（可选）",
    "备注",
    "取消编辑",
    "保存",
    "编辑日程",
    "当天暂无日程",
    "标记完成",
    "撤销完成",
    "删除日程",
    "还有 {count} 条",
    "本月共 {count} 条日程",
    "日程概览",
    "今日待办",
    "近期安排",
    "逾期未完成",
    "暂无事项",
    "放弃未保存的日程修改？",
    "删除“{title}”？此操作无法撤销。",
    "有未保存修改，切换日期或模式会保留草稿。",
    "请填写有效标题和日期；定时日程需填写开始时间，结束时间须晚于开始时间。",
    "保存失败，修改仍保留，请重试或检查存储状态。",
    "日程已保存。",
    "将恢复 {count} 条日程并替换现有日程；不含日程的旧备份会清空现有日程。",
  ],
  en: [
    "Work time",
    "Agenda",
    "New event",
    "Title",
    "Date",
    "All day",
    "Start time",
    "End time (optional)",
    "Notes",
    "Cancel edit",
    "Save",
    "Edit event",
    "No events on this date",
    "Mark complete",
    "Undo completion",
    "Delete event",
    "{count} more",
    "{count} events this month",
    "Agenda overview",
    "Today’s tasks",
    "Upcoming",
    "Overdue",
    "No items",
    "Discard unsaved event changes?",
    "Delete “{title}”? This cannot be undone.",
    "Unsaved changes. Switching dates or modes keeps this draft.",
    "Enter a valid title and date. Timed events need a start; the end must be later than the start.",
    "Save failed. Changes are kept; retry or check storage status.",
    "Event saved.",
    "Restore {count} events and replace existing events. Older backups without events will clear the current agenda.",
  ],
  "zh-TW": [
    "工時",
    "行程",
    "新增行程",
    "標題",
    "日期",
    "全天",
    "開始時間",
    "結束時間（選填）",
    "備註",
    "取消編輯",
    "儲存",
    "編輯行程",
    "當天尚無行程",
    "標記完成",
    "取消完成",
    "刪除行程",
    "還有 {count} 筆",
    "本月共 {count} 筆行程",
    "行程總覽",
    "今日待辦",
    "近期安排",
    "逾期未完成",
    "尚無事項",
    "捨棄尚未儲存的行程變更？",
    "刪除「{title}」？此操作無法復原。",
    "尚有未儲存變更，切換日期或模式會保留草稿。",
    "請填寫有效標題及日期；定時行程需填寫開始時間，結束時間須晚於開始時間。",
    "儲存失敗，變更仍保留，請重試或檢查儲存狀態。",
    "行程已儲存。",
    "將還原 {count} 筆行程並取代現有行程；不含行程的舊備份會清空現有行程。",
  ],
  "zh-HK": [
    "工時",
    "日程",
    "新增日程",
    "標題",
    "日期",
    "全日",
    "開始時間",
    "結束時間（選填）",
    "備註",
    "取消編輯",
    "儲存",
    "編輯日程",
    "當日暫無日程",
    "標記完成",
    "取消完成",
    "刪除日程",
    "還有 {count} 項",
    "本月共 {count} 項日程",
    "日程概覽",
    "今日待辦",
    "近期安排",
    "逾期未完成",
    "暫無事項",
    "放棄未儲存的日程修改？",
    "刪除「{title}」？此操作無法還原。",
    "有未儲存修改，切換日期或模式會保留草稿。",
    "請填寫有效標題及日期；定時日程需填寫開始時間，結束時間須遲於開始時間。",
    "儲存失敗，修改仍保留，請重試或檢查儲存狀態。",
    "日程已儲存。",
    "將還原 {count} 項日程並取代現有日程；不含日程的舊備份會清空現有日程。",
  ],
  ja: [
    "勤務時間",
    "予定",
    "予定を追加",
    "タイトル",
    "日付",
    "終日",
    "開始時刻",
    "終了時刻（任意）",
    "メモ",
    "編集を取り消す",
    "保存",
    "予定を編集",
    "この日の予定はありません",
    "完了にする",
    "完了を取り消す",
    "予定を削除",
    "他 {count} 件",
    "今月の予定：{count} 件",
    "予定の概要",
    "今日のタスク",
    "今後の予定",
    "期限切れ",
    "項目はありません",
    "未保存の予定の変更を破棄しますか？",
    "「{title}」を削除しますか？元に戻せません。",
    "未保存の変更があります。日付やモードを切り替えても下書きは保持されます。",
    "有効なタイトルと日付を入力してください。時刻指定の予定には開始時刻が必要です。終了は開始より後にしてください。",
    "保存できませんでした。変更は保持されています。再試行するか保存状態を確認してください。",
    "予定を保存しました。",
    "{count} 件の予定で既存の予定を置き換えます。予定を含まない古いバックアップでは現在の予定が削除されます。",
  ],
  ko: [
    "근무 시간",
    "일정",
    "일정 추가",
    "제목",
    "날짜",
    "종일",
    "시작 시간",
    "종료 시간 (선택)",
    "메모",
    "편집 취소",
    "저장",
    "일정 편집",
    "이 날짜에 일정이 없습니다",
    "완료 표시",
    "완료 취소",
    "일정 삭제",
    "{count}개 더 보기",
    "이번 달 일정 {count}개",
    "일정 개요",
    "오늘 할 일",
    "다가오는 일정",
    "기한 경과",
    "항목 없음",
    "저장하지 않은 일정 변경 사항을 버릴까요?",
    "“{title}” 일정을 삭제할까요? 되돌릴 수 없습니다.",
    "저장하지 않은 변경 사항이 있습니다. 날짜나 모드를 전환해도 초안은 유지됩니다.",
    "유효한 제목과 날짜를 입력하세요. 시간 지정 일정에는 시작 시간이 필요하며 종료 시간은 시작 시간보다 늦어야 합니다.",
    "저장하지 못했습니다. 변경 사항은 유지됩니다. 다시 시도하거나 저장 상태를 확인하세요.",
    "일정을 저장했습니다.",
    "일정 {count}개를 복원하여 기존 일정을 대체합니다. 일정이 없는 이전 백업을 복원하면 현재 일정이 삭제됩니다.",
  ],
})) {
  const keys = [
    "attendance",
    "agenda",
    "new",
    "title",
    "date",
    "allDay",
    "start",
    "end",
    "note",
    "cancel",
    "save",
    "edit",
    "empty",
    "complete",
    "undoComplete",
    "delete",
    "more",
    "monthCount",
    "overview",
    "today",
    "upcoming",
    "overdue",
    "none",
    "discard",
    "confirmDelete",
    "draft",
    "invalid",
    "saveFailed",
    "saved",
    "restore",
  ];
  keys.forEach((key, index) => {
    WorkTimeApp.data.locales[language]["agenda." + key] = labels[index];
  });
}

for (const [language, labels] of Object.entries({
  "zh-CN": [
    "周视图",
    "月视图",
    "上一周",
    "下一周",
    "{start} — {end} · 共 {count} 条日程",
    "日历视图",
  ],
  "zh-TW": [
    "週檢視",
    "月檢視",
    "上一週",
    "下一週",
    "{start} — {end} · 共 {count} 筆行程",
    "日曆檢視",
  ],
  "zh-HK": [
    "週檢視",
    "月檢視",
    "上一週",
    "下一週",
    "{start} — {end} · 共 {count} 項日程",
    "日曆檢視",
  ],
  en: [
    "Week",
    "Month",
    "Previous week",
    "Next week",
    "{start} — {end} · {count} events",
    "Calendar view",
  ],
  ja: [
    "週表示",
    "月表示",
    "前の週",
    "次の週",
    "{start} — {end} · 予定 {count} 件",
    "カレンダー表示",
  ],
  ko: [
    "주 보기",
    "월 보기",
    "이전 주",
    "다음 주",
    "{start} — {end} · 일정 {count}개",
    "달력 보기",
  ],
})) {
  const keys = [
    "weekView",
    "monthView",
    "prevWeek",
    "nextWeek",
    "weekCount",
    "view",
  ];
  keys.forEach((key, index) => {
    WorkTimeApp.data.locales[language]["agenda." + key] = labels[index];
  });
}

for (const [language, label] of Object.entries({
  "zh-CN": "返回本周",
  "zh-TW": "返回本週",
  "zh-HK": "返回本週",
  en: "Return to this week",
  ja: "今週に戻る",
  ko: "이번 주로 돌아가기",
})) {
  WorkTimeApp.data.locales[language]["agenda.todayWeek"] = label;
}

for (const [language, labels] of Object.entries({
  "zh-CN": ["双周视图", "切换为{view}"],
  "zh-TW": ["雙週檢視", "切換為{view}"],
  "zh-HK": ["雙週檢視", "切換為{view}"],
  en: ["Two weeks", "Switch to {view}"],
  ja: ["2週表示", "{view}に切り替え"],
  ko: ["2주 보기", "{view}(으)로 전환"],
})) {
  WorkTimeApp.data.locales[language]["agenda.fortnightView"] = labels[0];
  WorkTimeApp.data.locales[language]["agenda.switchView"] = labels[1];
}

for (const [language, label] of Object.entries({
  "zh-CN": "三周视图",
  "zh-TW": "三週檢視",
  "zh-HK": "三週檢視",
  en: "Three weeks",
  ja: "3週表示",
  ko: "3주 보기",
})) {
  WorkTimeApp.data.locales[language]["agenda.threeWeekView"] = label;
}

for (const [language, labels] of Object.entries({
  "zh-CN": ["单周", "双周", "三周"],
  "zh-TW": ["單週", "雙週", "三週"],
  "zh-HK": ["單週", "雙週", "三週"],
  en: ["1 week", "2 weeks", "3 weeks"],
  ja: ["1週", "2週", "3週"],
  ko: ["1주", "2주", "3주"],
})) {
  ["oneWeek", "twoWeeks", "threeWeeks"].forEach((key, i) => {
    WorkTimeApp.data.locales[language]["agenda." + key] = labels[i];
  });
}

for (const [language, label] of Object.entries({
  "zh-CN": "日程记录",
  "zh-TW": "日程記錄",
  "zh-HK": "日程記錄",
  en: "Schedule records",
  ja: "スケジュール記録",
  ko: "일정 기록",
})) {
  WorkTimeApp.data.locales[language]["agenda.brand"] = label;
}

for (const [language, labels] of Object.entries({
  "zh-CN": ["其他待办", "其他日期暂无待办"],
  "zh-TW": ["其他待辦", "其他日期暫無待辦"],
  "zh-HK": ["其他待辦", "其他日期暫無待辦"],
  en: ["Other pending events", "No pending events on other dates"],
  ja: ["他の日の未完了の予定", "他の日に未完了の予定はありません"],
  ko: ["다른 날짜의 할 일", "다른 날짜에 미완료 일정이 없습니다"],
})) {
  WorkTimeApp.data.locales[language]["agenda.otherPending"] = labels[0];
  WorkTimeApp.data.locales[language]["agenda.otherPendingEmpty"] = labels[1];
}

for (const [language, labels] of Object.entries({
  "zh-CN": [
    "备忘录",
    "记下灵感、提醒或临时事项…",
    "自动保存",
    "保存中…",
    "重试保存",
  ],
  "zh-TW": [
    "備忘錄",
    "記下靈感、提醒或臨時事項…",
    "自動儲存",
    "儲存中…",
    "重試儲存",
  ],
  "zh-HK": [
    "備忘錄",
    "記下靈感、提醒或臨時事項…",
    "自動儲存",
    "儲存中…",
    "重試儲存",
  ],
  en: [
    "Memo",
    "Capture ideas, reminders or quick notes…",
    "Auto-save",
    "Saving…",
    "Retry saving",
  ],
  ja: [
    "メモ",
    "アイデアやリマインダーを書き留める…",
    "自動保存",
    "保存中…",
    "再保存",
  ],
  ko: [
    "메모",
    "아이디어나 기억할 내용을 적어 보세요…",
    "자동 저장",
    "저장 중…",
    "다시 저장",
  ],
})) {
  ["memo", "memoHint", "memoAutoSave", "memoSaving", "memoRetry"].forEach(
    (key, index) => {
      WorkTimeApp.data.locales[language]["agenda." + key] = labels[index];
    },
  );
}

for (const [language, label] of Object.entries({
  "zh-CN": "备忘录 {count} 字（将替换当前备忘录，0 字表示清空）。",
  "zh-TW": "備忘錄 {count} 字（將取代目前備忘錄，0 字表示清空）。",
  "zh-HK": "備忘錄 {count} 字（將取代目前備忘錄，0 字表示清空）。",
  en: "Memo: {count} characters (replaces the current memo; 0 clears it).",
  ja: "メモ：{count} 文字（現在のメモを置換。0 文字の場合は削除）。",
  ko: "메모: {count}자 (현재 메모를 대체하며 0자이면 비워집니다).",
})) {
  WorkTimeApp.data.locales[language]["agenda.memoRestore"] = label;
}

for (const [language, labels] of Object.entries({
  "zh-CN": ["待完成", "已完成"],
  "zh-TW": ["待完成", "已完成"],
  "zh-HK": ["待完成", "已完成"],
  en: ["Pending", "Completed"],
  ja: ["未完了", "完了"],
  ko: ["미완료", "완료"],
})) {
  WorkTimeApp.data.locales[language]["agenda.statusPending"] = labels[0];
  WorkTimeApp.data.locales[language]["agenda.statusCompleted"] = labels[1];
}

for (const [language, labels] of Object.entries({
  "zh-CN": ["跨天", "结束日期"],
  "zh-TW": ["跨日", "結束日期"],
  "zh-HK": ["跨日", "結束日期"],
  en: ["Multiple days", "End date"],
  ja: ["複数日", "終了日"],
  ko: ["여러 날", "종료 날짜"],
})) {
  WorkTimeApp.data.locales[language]["agenda.multiDay"] = labels[0];
  WorkTimeApp.data.locales[language]["agenda.endDate"] = labels[1];
}

for (const [language, labels] of Object.entries({
  "zh-CN": ["开始日期", "结束时间"],
  "zh-TW": ["開始日期", "結束時間"],
  "zh-HK": ["開始日期", "結束時間"],
  en: ["Start date", "End time"],
  ja: ["開始日", "終了時刻"],
  ko: ["시작 날짜", "종료 시간"],
})) {
  WorkTimeApp.data.locales[language]["agenda.startDate"] = labels[0];
  WorkTimeApp.data.locales[language]["agenda.endRequired"] = labels[1];
}

for (const [language, labels] of Object.entries({
  "zh-CN": [
    "请先保存或取消右栏的日程修改，再拖动。",
    "日程已更新或删除，请重新拖动。",
    "无法移动到此位置",
  ],
  "zh-TW": [
    "請先儲存或取消右欄的行程修改，再拖曳。",
    "行程已更新或刪除，請重新拖曳。",
    "無法移動到此位置",
  ],
  "zh-HK": [
    "請先儲存或取消右欄的日程修改，再拖曳。",
    "日程已更新或刪除，請重新拖曳。",
    "無法移動到此位置",
  ],
  en: [
    "Save or cancel the event edits before dragging.",
    "This event changed or was deleted. Drag it again.",
    "Cannot move here",
  ],
  ja: [
    "右欄の予定の変更を保存またはキャンセルしてからドラッグしてください。",
    "予定が変更または削除されました。再度ドラッグしてください。",
    "ここには移動できません",
  ],
  ko: [
    "오른쪽 일정 수정을 저장하거나 취소한 후 드래그하세요.",
    "일정이 변경되었거나 삭제되었습니다. 다시 드래그하세요.",
    "여기로 이동할 수 없습니다",
  ],
})) {
  ["dragDraft", "dragChanged", "dragInvalid"].forEach((key, index) => {
    WorkTimeApp.data.locales[language]["agenda." + key] = labels[index];
  });
}

for (const [language, labels] of Object.entries({
  "zh-CN": ["选择日程日期", "今天", "关闭"],
  "zh-TW": ["選擇行程日期", "今天", "關閉"],
  "zh-HK": ["選擇日程日期", "今天", "關閉"],
  en: ["Choose event date", "Today", "Close"],
  ja: ["予定の日付を選択", "今日", "閉じる"],
  ko: ["일정 날짜 선택", "오늘", "닫기"],
})) {
  ["chooseDate", "pickerToday", "pickerClose"].forEach((key, index) => {
    WorkTimeApp.data.locales[language]["agenda." + key] = labels[index];
  });
}

// Agenda workspace navigation and global overview.
for (const [language, labels] of Object.entries({
  "zh-CN": [
    "返回清单",
    "返回当天日程",
    "概览／备忘",
    "日历视图",
    "待办概览",
    "暂无待办",
    "展开全部 {count} 项",
    "收起",
  ],
  "zh-TW": [
    "返回清單",
    "返回當天行程",
    "概覽／備忘",
    "日曆檢視",
    "待辦概覽",
    "暫無待辦",
    "展開全部 {count} 項",
    "收起",
  ],
  "zh-HK": [
    "返回清單",
    "返回當天日程",
    "概覽／備忘",
    "日曆檢視",
    "待辦概覽",
    "暫無待辦",
    "展開全部 {count} 項",
    "收起",
  ],
  en: [
    "Back to list",
    "Back to day",
    "Overview / memo",
    "Calendar view",
    "Pending overview",
    "No pending events",
    "Show all {count}",
    "Show less",
  ],
  ja: [
    "一覧に戻る",
    "当日の予定に戻る",
    "概要／メモ",
    "カレンダー表示",
    "未完了の予定",
    "未完了の予定はありません",
    "全 {count} 件を表示",
    "折りたたむ",
  ],
  ko: [
    "목록으로",
    "당일 일정으로",
    "개요 / 메모",
    "달력 보기",
    "할 일 개요",
    "미완료 일정이 없습니다",
    "전체 {count}개 보기",
    "접기",
  ],
})) {
  [
    "backToList",
    "backToDay",
    "overviewMemo",
    "viewChoice",
    "pendingOverview",
    "pendingEmpty",
    "showAll",
    "showLess",
  ].forEach((key, index) => {
    WorkTimeApp.data.locales[language]["agenda." + key] = labels[index];
  });
}

for (const [language, [expand, collapse]] of Object.entries({
  "zh-CN": ["展开抽屉", "收起抽屉"],
  "zh-TW": ["展開抽屜", "收起抽屜"],
  "zh-HK": ["展開抽屜", "收起抽屜"],
  en: ["Open drawer", "Close drawer"],
  ja: ["パネルを開く", "パネルを閉じる"],
  ko: ["서랍 열기", "서랍 닫기"],
})) {
  WorkTimeApp.data.locales[language]["agenda.expandDrawer"] = expand;
  WorkTimeApp.data.locales[language]["agenda.collapseDrawer"] = collapse;
}

// Date range selection instructions, shared by pointer and keyboard interaction.
for (const [language, labels] of Object.entries({
  "zh-CN": [
    "选择开始日期，再选择结束日期",
    "请选择结束日期",
    "正在修改开始日期",
    "正在修改结束日期",
  ],
  "zh-TW": [
    "選擇開始日期，再選擇結束日期",
    "請選擇結束日期",
    "正在修改開始日期",
    "正在修改結束日期",
  ],
  "zh-HK": [
    "選擇開始日期，再選擇結束日期",
    "請選擇結束日期",
    "正在修改開始日期",
    "正在修改結束日期",
  ],
  en: [
    "Choose a start date, then an end date",
    "Choose an end date",
    "Editing start date",
    "Editing end date",
  ],
  ja: [
    "開始日、終了日の順に選択",
    "終了日を選択してください",
    "開始日を編集中",
    "終了日を編集中",
  ],
  ko: [
    "시작일을 선택한 다음 종료일을 선택하세요",
    "종료일을 선택하세요",
    "시작일 수정 중",
    "종료일 수정 중",
  ],
})) {
  [
    "selectRangeStart",
    "selectRangeEnd",
    "editRangeStart",
    "editRangeEnd",
  ].forEach((key, index) => {
    WorkTimeApp.data.locales[language]["agenda." + key] = labels[index];
  });
}

for (const [language, labels] of Object.entries({
  "zh-CN": ["全部", "待办", "新增"],
  "zh-TW": ["全部", "待辦", "新增"],
  "zh-HK": ["全部", "待辦", "新增"],
  en: ["All", "Open", "Add"],
  ja: ["すべて", "未完了", "追加"],
  ko: ["전체", "미완료", "추가"],
})) {
  ["filterAll", "filterOpen", "addShort"].forEach((key, index) => {
    WorkTimeApp.data.locales[language]["agenda." + key] = labels[index];
  });
}

for (const [language, labels] of Object.entries({
  "zh-CN": ["状态", "切换状态", "进行中", "已取消"],
  "zh-TW": ["狀態", "切換狀態", "進行中", "已取消"],
  "zh-HK": ["狀態", "切換狀態", "進行中", "已取消"],
  en: ["Status", "Change status", "In progress", "Cancelled"],
  ja: ["状態", "状態を変更", "進行中", "キャンセル済み"],
  ko: ["상태", "상태 변경", "진행 중", "취소됨"],
})) {
  ["status", "changeStatus", "statusInProgress", "statusCancelled"].forEach(
    (key, index) => {
      WorkTimeApp.data.locales[language]["agenda." + key] = labels[index];
    },
  );
}

for (const [language, labels] of Object.entries({
  "zh-CN": ["日程标题", "添加备注、链接或待办细节…", "保存修改", "创建日程"],
  "zh-TW": ["日程標題", "新增備註、連結或待辦細節…", "儲存修改", "建立日程"],
  "zh-HK": ["日程標題", "新增備註、連結或待辦細節…", "儲存修改", "建立日程"],
  en: [
    "Event title",
    "Add notes, links or details…",
    "Save changes",
    "Create event",
  ],
  ja: [
    "予定のタイトル",
    "メモやリンク、詳細を追加…",
    "変更を保存",
    "予定を作成",
  ],
  ko: [
    "일정 제목",
    "메모, 링크 또는 세부 정보 추가…",
    "변경 저장",
    "일정 만들기",
  ],
})) {
  ["titlePlaceholder", "notePlaceholder", "saveChanges", "createItem"].forEach(
    (key, index) => {
      WorkTimeApp.data.locales[language]["agenda." + key] = labels[index];
    },
  );
}

for (const [language, label] of Object.entries({
  "zh-CN": "尚未保存",
  "zh-TW": "尚未儲存",
  "zh-HK": "尚未儲存",
  en: "Unsaved changes",
  ja: "未保存の変更",
  ko: "저장하지 않은 변경 사항",
}))
  WorkTimeApp.data.locales[language]["agenda.unsavedChanges"] = label;

for (const [language, labels] of Object.entries({
  "zh-CN": [
    "{count} 项日程",
    "{count} 项日程",
    "更多操作",
    "已删除「{title}」",
    "撤销",
  ],
  "zh-TW": [
    "{count} 項日程",
    "{count} 項日程",
    "更多操作",
    "已刪除「{title}」",
    "復原",
  ],
  "zh-HK": [
    "{count} 項日程",
    "{count} 項日程",
    "更多操作",
    "已刪除「{title}」",
    "復原",
  ],
  en: [
    "{count} event",
    "{count} events",
    "More actions",
    "Deleted “{title}”",
    "Undo",
  ],
  ja: [
    "{count} 件の予定",
    "{count} 件の予定",
    "その他の操作",
    "「{title}」を削除しました",
    "元に戻す",
  ],
  ko: [
    "일정 {count}개",
    "일정 {count}개",
    "추가 작업",
    "‘{title}’ 삭제됨",
    "실행 취소",
  ],
})) {
  [
    "oneEvent",
    "eventCount",
    "moreActions",
    "deletedEvent",
    "undoDelete",
  ].forEach((key, index) => {
    WorkTimeApp.data.locales[language]["agenda." + key] = labels[index];
  });
}

// Grouped monthly routine summaries; all values share the same record filter.
for (const [language, labels] of Object.entries({
  "zh-CN": [
    "最早",
    "最晚",
    "平均",
    "最早",
    "最晚",
    "平均",
    "19:00 后",
    "20:00 后",
    "21:00 后",
    "加班 / 记录",
    "最长连续",
    "工作日合计",
    "加班日均",
    "单日最长",
    "休息日合计",
    "平均下班",
    "加班占比",
    "累计加班",
  ],
  "zh-TW": [
    "最早",
    "最晚",
    "平均",
    "最早",
    "最晚",
    "平均",
    "19:00 後",
    "20:00 後",
    "21:00 後",
    "加班 / 紀錄",
    "最長連續",
    "工作日合計",
    "加班日均",
    "單日最長",
    "休息日合計",
    "平均下班",
    "加班占比",
    "累計加班",
  ],
  "zh-HK": [
    "最早",
    "最晚",
    "平均",
    "最早",
    "最晚",
    "平均",
    "19:00 後",
    "20:00 後",
    "21:00 後",
    "加班 / 記錄",
    "最長連續",
    "工作日合計",
    "加班日均",
    "單日最長",
    "休息日合計",
    "平均下班",
    "加班佔比",
    "累計加班",
  ],
  en: [
    "Earliest",
    "Latest",
    "Avg.",
    "Earliest",
    "Latest",
    "Avg.",
    "After 19:00",
    "After 20:00",
    "After 21:00",
    "OT / days",
    "Streak",
    "Workday OT",
    "Avg. / OT day",
    "Max. OT",
    "Rest-day OT",
    "Avg. end",
    "OT share",
    "Total OT",
  ],
  ja: [
    "最早",
    "最遅",
    "平均",
    "最早",
    "最遅",
    "平均",
    "19:00 後",
    "20:00 後",
    "21:00 後",
    "残業 / 記録",
    "最長連続",
    "勤務日合計",
    "残業日平均",
    "1日最長",
    "休日合計",
    "平均退勤",
    "残業日率",
    "残業合計",
  ],
  ko: [
    "가장 이른",
    "가장 늦은",
    "평균",
    "가장 이른",
    "가장 늦은",
    "평균",
    "19:00 이후",
    "20:00 이후",
    "21:00 이후",
    "연장 / 기록",
    "최장 연속",
    "근무일 합계",
    "연장일 평균",
    "하루 최장",
    "휴일 합계",
    "평균 퇴근",
    "연장일 비율",
    "연장 합계",
  ],
})) {
  [
    "earliest",
    "latestStart",
    "averageStart",
    "earliestEnd",
    "latest",
    "averageEnd",
    "late1140",
    "late1200",
    "late1260",
    "overtimeDays",
    "longest",
    "totalOvertime",
    "averageOvertime",
    "maximumOvertime",
    "restOvertimeTotal",
    "endChange",
    "ratioChange",
    "totalChange",
  ].forEach((key, index) => {
    WorkTimeApp.data.locales[language]["analysis.compact." + key] =
      labels[index];
  });
}
for (const [language, labels] of Object.entries({
  "zh-CN": [
    "上班",
    "下班",
    "下班分布",
    "加班",
    "较上月变化",
    "19:00 后",
    "20:00 后",
    "21:00 后",
    "工作日累计加班",
    "每个加班日平均",
    "单日最长加班",
    "休息日累计加班",
    "平均下班变化",
    "加班占比变化",
    "累计加班变化",
    "无变化",
    "+{value} min",
    "−{value} min",
    "+{value}%",
    "−{value}%",
    "+{value}",
    "−{value}",
    "{start}—{end} · {count} 条有效工作日记录",
  ],
  "zh-TW": [
    "上班",
    "下班",
    "下班分布",
    "加班",
    "較上月變化",
    "19:00 後",
    "20:00 後",
    "21:00 後",
    "工作日累計加班",
    "每個加班日平均",
    "單日最長加班",
    "休息日累計加班",
    "平均下班變化",
    "加班占比變化",
    "累計加班變化",
    "無變化",
    "+{value} min",
    "−{value} min",
    "+{value}%",
    "−{value}%",
    "+{value}",
    "−{value}",
    "{start}—{end} · {count} 筆有效工作日紀錄",
  ],
  "zh-HK": [
    "上班",
    "下班",
    "下班分布",
    "加班",
    "較上月變化",
    "19:00 後",
    "20:00 後",
    "21:00 後",
    "工作日累計加班",
    "每個加班日平均",
    "單日最長加班",
    "休息日累計加班",
    "平均下班變化",
    "加班佔比變化",
    "累計加班變化",
    "無變化",
    "+{value} min",
    "−{value} min",
    "+{value}%",
    "−{value}%",
    "+{value}",
    "−{value}",
    "{start}—{end} · {count} 筆有效工作日紀錄",
  ],
  en: [
    "Arrival",
    "Departure",
    "Departure distribution",
    "Overtime",
    "Change from last month",
    "After 19:00",
    "After 20:00",
    "After 21:00",
    "Workday overtime",
    "Per overtime day",
    "Longest overtime",
    "Rest-day overtime",
    "Average departure",
    "Overtime share",
    "Total overtime",
    "No change",
    "+{value} min",
    "−{value} min",
    "+{value}%",
    "−{value}%",
    "+{value}",
    "−{value}",
    "{start}–{end} · {count} valid workday records",
  ],
  ja: [
    "出勤",
    "退勤",
    "退勤時間帯",
    "残業",
    "前月との差",
    "19:00 より後",
    "20:00 より後",
    "21:00 より後",
    "勤務日の残業合計",
    "残業日あたり平均",
    "1日の最長残業",
    "休日の残業合計",
    "平均退勤時刻の差",
    "残業日割合の差",
    "残業合計の差",
    "変化なし",
    "+{value} min",
    "−{value} min",
    "+{value}%",
    "−{value}%",
    "+{value}",
    "−{value}",
    "{start}～{end} · 有効な勤務日記録 {count} 件",
  ],
  ko: [
    "출근",
    "퇴근",
    "퇴근 시간 분포",
    "초과 근무",
    "지난달 대비",
    "19:00 이후",
    "20:00 이후",
    "21:00 이후",
    "근무일 초과 근무 합계",
    "초과 근무일 평균",
    "하루 최장 초과 근무",
    "휴일 초과 근무 합계",
    "평균 퇴근 변화",
    "초과 근무 비율 변화",
    "초과 근무 합계 변화",
    "변화 없음",
    "+{value} min",
    "−{value} min",
    "+{value}%",
    "−{value}%",
    "+{value}",
    "−{value}",
    "{start}–{end} · 유효 근무일 기록 {count}건",
  ],
})) {
  [
    "groupArrival",
    "groupDeparture",
    "groupLate",
    "groupOvertime",
    "groupComparison",
    "late1140",
    "late1200",
    "late1260",
    "totalOvertime",
    "averageOvertime",
    "maximumOvertime",
    "restOvertimeTotal",
    "endChange",
    "ratioChange",
    "totalChange",
    "unchanged",
    "later",
    "earlier",
    "morePoints",
    "fewerPoints",
    "moreHours",
    "fewerHours",
    "comparisonPeriod",
  ].forEach((key, index) => {
    WorkTimeApp.data.locales[language]["analysis." + key] = labels[index];
  });
}

for (const [language, labels] of Object.entries({
  "zh-CN": [
    "{start}–{end}",
    "工作日下班时间：{start}（含）至 {end}（不含）",
    "{start} 后",
    "工作日下班时间：{start} 及以后，包含跨午夜下班",
    "{end}前",
    "工作日下班时间早于 {end}",
  ],
  "zh-TW": [
    "{start}–{end}",
    "工作日下班時間：{start}（含）至 {end}（不含）",
    "{start} 後",
    "工作日下班時間：{start} 及以後，包含跨午夜下班",
    "{end}前",
    "工作日下班時間早於 {end}",
  ],
  "zh-HK": [
    "{start}–{end}",
    "工作日下班時間：{start}（含）至 {end}（不含）",
    "{start} 後",
    "工作日下班時間：{start} 及以後，包括跨午夜下班",
    "{end}前",
    "工作日下班時間早於 {end}",
  ],
  en: [
    "{start}–{end}",
    "Recorded workday departures from {start} (inclusive) to {end} (exclusive)",
    "{start}+",
    "Recorded workday departures at or after {start}, including after midnight",
    "Before {end}",
    "Recorded workday departures before {end}",
  ],
  ja: [
    "{start}–{end}",
    "勤務日の退勤時間：{start} 以上、{end} 未満",
    "{start} 以降",
    "勤務日の退勤時間：{start} 以降。日付をまたぐ退勤を含みます",
    "{end} より前",
    "勤務日の退勤時間：{end} 未満",
  ],
  ko: [
    "{start}–{end}",
    "근무일 퇴근 시간: {start} 이상, {end} 미만",
    "{start} 이후",
    "근무일 퇴근 시간: {start} 이상, 자정 이후 퇴근 포함",
    "{end} 이전",
    "근무일 퇴근 시간: {end} 미만",
  ],
})) {
  [
    "departureRange",
    "departureRangeHint",
    "departureAfter",
    "departureAfterHint",
    "departureBefore",
    "departureBeforeHint",
  ].forEach((key, index) => {
    WorkTimeApp.data.locales[language]["analysis." + key] = labels[index];
  });
}

for (const [language, labels] of Object.entries({
  "zh-CN": [
    "日均加班",
    "每个已记录工作日的平均加班时长变化",
    "21点后占比",
    "21:00 后下班的工作日占比变化",
  ],
  "zh-TW": [
    "日均加班",
    "每個已記錄工作日的平均加班時長變化",
    "21點後占比",
    "21:00 後下班的工作日占比變化",
  ],
  "zh-HK": [
    "日均加班",
    "每個已記錄工作日的平均加班時長變化",
    "21點後佔比",
    "21:00 後下班的工作日佔比變化",
  ],
  en: [
    "Daily overtime",
    "Change in average overtime per recorded workday",
    "After 21:00",
    "Change in the share of recorded workdays ending after 21:00",
  ],
  ja: [
    "日平均残業",
    "記録のある勤務日あたりの平均残業時間の差",
    "21時以降の割合",
    "21:00 より後に退勤した勤務日の割合の差",
  ],
  ko: [
    "일평균 초과 근무",
    "기록된 근무일당 평균 초과 근무 시간 변화",
    "21시 이후 비율",
    "21:00 이후 퇴근한 근무일 비율 변화",
  ],
})) {
  [
    "compact.dailyOvertimeChange",
    "dailyOvertimeChange",
    "compact.lateRatioChange",
    "lateRatioChange",
  ].forEach((key, index) => {
    WorkTimeApp.data.locales[language]["analysis." + key] = labels[index];
  });
}

for (const [language, label] of Object.entries({
  "zh-CN": "正在准备备份…",
  "zh-TW": "正在準備備份…",
  "zh-HK": "正在準備備份…",
  en: "Preparing backup…",
  ja: "バックアップを準備中…",
  ko: "백업 준비 중…",
}))
  WorkTimeApp.data.locales[language]["backup.preparing"] = label;

for (const [language, labels] of Object.entries({
  "zh-CN": ["基础", "工时", "个人", "更多"],
  "zh-TW": ["基礎", "工時", "個人", "更多"],
  "zh-HK": ["基礎", "工時", "個人", "更多"],
  en: ["Basics", "Work hours", "Personal", "More"],
  ja: ["基本", "勤務時間", "個人", "その他"],
  ko: ["기본", "근무 시간", "개인", "더 보기"],
})) {
  WorkTimeApp.data.locales[language]["settings.general"] = labels[0];
  WorkTimeApp.data.locales[language]["settings.work"] = labels[1];
  WorkTimeApp.data.locales[language]["settings.personal"] = labels[2];
  WorkTimeApp.data.locales[language]["settings.page"] = labels[3];
}

for (const [language, labels] of Object.entries({
  "zh-CN": ["运行文件夹", "选择运行文件夹"],
  "zh-TW": ["執行資料夾", "選擇執行資料夾"],
  "zh-HK": ["執行資料夾", "選擇執行資料夾"],
  en: ["Workspace folder", "Choose a workspace folder"],
  ja: ["作業フォルダー", "作業フォルダーを選択"],
  ko: ["작업 폴더", "작업 폴더 선택"],
})) {
  WorkTimeApp.data.locales[language]["runtimeFolder.folderLabel"] = labels[0];
  WorkTimeApp.data.locales[language]["runtimeFolder.label"] = labels[1];
}

for (const [language, labels] of Object.entries({
  "zh-CN": ["通用", "宠物", "左下角宠物", "网络"],
  "zh-TW": ["一般", "寵物", "左下角寵物", "網路"],
  "zh-HK": ["一般", "寵物", "左下角寵物", "網絡"],
  en: ["General", "Pets", "Bottom-left pet", "Network"],
  ja: ["一般", "ペット", "左下のペット", "ネットワーク"],
  ko: ["일반", "반려동물", "왼쪽 아래 반려동물", "네트워크"],
})) {
  const locale = WorkTimeApp.data.locales[language];
  locale["settings.moreGeneral"] = labels[0];
  locale["settings.pets"] = labels[1];
  locale["settings.summaryPet"] = labels[2];
  locale["settings.moreOnline"] = labels[3];
}

for (const [language, labels] of Object.entries({
  "zh-CN": [
    "联机共享目录",
    "选择共享目录",
    "更换共享目录",
    "尚未设置共享目录。",
    "无法设置共享目录，请重试。",
    "当前浏览器不支持共享目录授权。",
    "我的目录",
    "其他目录",
    "添加其他目录",
    "移除",
    "移除 {name}",
  ],
  "zh-TW": [
    "連線共享目錄",
    "選擇共享目錄",
    "更換共享目錄",
    "尚未設定共享目錄。",
    "無法設定共享目錄，請重試。",
    "目前的瀏覽器不支援共享目錄授權。",
    "我的目錄",
    "其他目錄",
    "新增其他目錄",
    "移除",
    "移除 {name}",
  ],
  "zh-HK": [
    "連線共享目錄",
    "選擇共享目錄",
    "更換共享目錄",
    "尚未設定共享目錄。",
    "無法設定共享目錄，請重試。",
    "目前的瀏覽器不支援共享目錄授權。",
    "我的目錄",
    "其他目錄",
    "新增其他目錄",
    "移除",
    "移除 {name}",
  ],
  en: [
    "Multiplayer shared folder",
    "Select shared folder",
    "Change shared folder",
    "No shared folder selected.",
    "Could not set the shared folder. Try again.",
    "This browser does not support shared folder access.",
    "My folder",
    "Other folders",
    "Add other folder",
    "Remove",
    "Remove {name}",
  ],
  ja: [
    "対戦用共有フォルダー",
    "共有フォルダーを選ぶ",
    "共有フォルダーを変更",
    "共有フォルダーが未設定です。",
    "共有フォルダーを設定できませんでした。もう一度お試しください。",
    "このブラウザーは共有フォルダーへのアクセスをサポートしていません。",
    "自分のフォルダー",
    "ほかのフォルダー",
    "ほかのフォルダーを追加",
    "削除",
    "{name} を削除",
  ],
  ko: [
    "멀티플레이 공유 폴더",
    "공유 폴더 선택",
    "공유 폴더 변경",
    "공유 폴더가 설정되지 않았습니다.",
    "공유 폴더를 설정하지 못했습니다. 다시 시도하세요.",
    "이 브라우저는 공유 폴더 접근을 지원하지 않습니다.",
    "내 폴더",
    "다른 폴더",
    "다른 폴더 추가",
    "제거",
    "{name} 제거",
  ],
})) {
  const fields = [
    "",
    "Choose",
    "Change",
    "Unset",
    "Failed",
    "Unsupported",
    "Own",
    "Other",
    "Add",
    "Remove",
    "RemoveLabel",
  ];
  fields.forEach((suffix, index) => {
    WorkTimeApp.data.locales[language]["settings.onlineFolder" + suffix] =
      labels[index];
  });
}

for (const [language, labels] of Object.entries({
  "zh-CN": [
    "我的网络名称",
    "保存",
    "填写 1–24 个字符，同一房间内的昵称必须不同。",
    "请输入 1–24 个有效字符。",
    "昵称已保存。",
    "无法保存昵称，请重试。",
  ],
  "zh-TW": [
    "我的網絡名稱",
    "儲存",
    "填寫 1–24 個字元，同一房間內的暱稱必須不同。",
    "請輸入 1–24 個有效字元。",
    "暱稱已儲存。",
    "無法儲存暱稱，請重試。",
  ],
  "zh-HK": [
    "我的網絡名稱",
    "儲存",
    "填寫 1–24 個字元，同一房間內的暱稱必須不同。",
    "請輸入 1–24 個有效字元。",
    "暱稱已儲存。",
    "無法儲存暱稱，請重試。",
  ],
  en: [
    "My online name",
    "Save",
    "Use 1–24 characters. Nicknames must be unique in each room.",
    "Enter 1–24 valid characters.",
    "Nickname saved.",
    "Could not save the nickname. Try again.",
  ],
  ja: [
    "自分のオンライン名",
    "保存",
    "1〜24文字。同じルーム内では別々の名前を使用してください。",
    "有効な文字を1〜24文字入力してください。",
    "ニックネームを保存しました。",
    "保存できませんでした。もう一度お試しください。",
  ],
  ko: [
    "내 온라인 이름",
    "저장",
    "1~24자로 입력하세요. 같은 방에서는 서로 다른 닉네임을 사용해야 합니다.",
    "유효한 문자 1~24자를 입력하세요.",
    "닉네임을 저장했습니다.",
    "닉네임을 저장하지 못했습니다. 다시 시도하세요.",
  ],
})) {
  ["", "Save", "Help", "Invalid", "Saved", "Failed"].forEach(
    (suffix, index) => {
      WorkTimeApp.data.locales[language]["settings.onlineNickname" + suffix] =
        labels[index];
    },
  );
}

for (const [language, label] of Object.entries({
  "zh-CN": "导入备份文件",
  "zh-TW": "匯入備份檔案",
  "zh-HK": "匯入備份檔案",
  en: "Import backup file",
  ja: "バックアップファイルをインポート",
  ko: "백업 파일 가져오기",
})) {
  WorkTimeApp.data.locales[language]["backup.importFile"] = label;
}

for (const [language, labels] of Object.entries({
  "zh-CN": ["年视图", "当月", "今日", "导入备份", "设置", "关闭设置", "今年"],
  "zh-TW": ["年檢視", "當月", "今日", "匯入備份", "設定", "關閉設定", "今年"],
  "zh-HK": ["年視圖", "當月", "今日", "匯入備份", "設定", "關閉設定", "今年"],
  en: [
    "Year view",
    "This month",
    "Today",
    "Import backup",
    "Settings",
    "Close settings",
    "This year",
  ],
  ja: [
    "年表示",
    "今月",
    "今日",
    "バックアップの読み込み",
    "設定",
    "設定を閉じる",
    "今年",
  ],
  ko: [
    "연간 보기",
    "이번 달",
    "오늘",
    "백업 가져오기",
    "설정",
    "설정 닫기",
    "올해",
  ],
})) {
  [
    "yearView",
    "thisMonth",
    "today",
    "importBackup",
    "settings",
    "closeSettings",
    "thisYear",
  ].forEach((key, index) => {
    WorkTimeApp.data.locales[language]["calendarHint." + key] = labels[index];
  });
}

for (const [language, labels] of Object.entries({
  "zh-CN": [
    "切换到热力图",
    "切换到普通日历",
    "休",
    "班",
    "休",
    "班",
    "热力图模式",
    "普通日历模式",
    "热力图",
    "年历",
  ],
  "zh-TW": [
    "切換到熱力圖",
    "切換到普通日曆",
    "休",
    "班",
    "休",
    "班",
    "熱力圖模式",
    "普通日曆模式",
    "熱力圖",
    "年曆",
  ],
  "zh-HK": [
    "切換到熱力圖",
    "切換到普通日曆",
    "休",
    "班",
    "休",
    "班",
    "熱力圖模式",
    "普通日曆模式",
    "熱力圖",
    "年曆",
  ],
  en: [
    "Switch to heatmap",
    "Switch to calendar",
    "O",
    "W",
    "Off",
    "Work",
    "Heatmap mode",
    "Calendar mode",
    "Heatmap",
    "Calendar",
  ],
  ja: [
    "ヒートマップに切り替え",
    "カレンダーに切り替え",
    "休",
    "出",
    "休",
    "出",
    "ヒートマップモード",
    "カレンダーモード",
    "ヒートマップ",
    "年暦",
  ],
  ko: [
    "히트맵으로 전환",
    "달력으로 전환",
    "휴",
    "근",
    "휴",
    "근",
    "히트맵 모드",
    "달력 모드",
    "히트맵",
    "연간 달력",
  ],
})) {
  WorkTimeApp.data.locales[language]["yearView.toHeatmap"] = labels[0];
  WorkTimeApp.data.locales[language]["yearView.toCalendar"] = labels[1];
  WorkTimeApp.data.locales[language]["yearView.restBadge"] = labels[2];
  WorkTimeApp.data.locales[language]["yearView.workBadge"] = labels[3];
  WorkTimeApp.data.locales[language]["yearView.restLabel"] = labels[4];
  WorkTimeApp.data.locales[language]["yearView.workLabel"] = labels[5];
  WorkTimeApp.data.locales[language]["yearView.heatmapMode"] = labels[6];
  WorkTimeApp.data.locales[language]["yearView.calendarMode"] = labels[7];
  WorkTimeApp.data.locales[language]["yearView.heatmap"] = labels[8];
  WorkTimeApp.data.locales[language]["yearView.calendar"] = labels[9];
}
for (const [language, labels] of Object.entries({
  "zh-CN": ["年度数据分析", "总加班时长", "完整记录天数"],
  "zh-TW": ["年度數據分析", "總加班時數", "完整記錄天數"],
  "zh-HK": ["年度數據分析", "總加班時數", "完整記錄日數"],
  en: ["Annual analysis", "Total overtime", "Complete record days"],
  ja: ["年間データ分析", "年間残業時間", "記録完了日数"],
  ko: ["연간 데이터 분석", "총 초과 근무 시간", "기록 완료 일수"],
})) {
  WorkTimeApp.data.locales[language]["yearView.analysisTitle"] = labels[0];
  WorkTimeApp.data.locales[language]["yearView.totalOvertime"] = labels[1];
  WorkTimeApp.data.locales[language]["yearView.completeDays"] = labels[2];
}
for (const [language, labels] of Object.entries({
  "zh-CN": [
    "全年平均加班",
    "请假天数",
    "周末加班",
    "节假日加班",
    "按各日标准工时折算请假天数，半天计 0.5 天，包含无打卡记录的全天请假。",
    "有正加班记录的休息日天数，含周末、节假日及手动休息日；节假日期间的周末只计入节假日加班。",
  ],
  "zh-TW": [
    "全年平均加班",
    "請假天數",
    "週末加班",
    "節假日加班",
    "按各日標準工時折算請假天數，半天計 0.5 天，包含無打卡記錄的全天請假。",
    "有正加班記錄的休息日天數，含週末、節假日及手動休息日；節假日期間的週末只計入節假日加班。",
  ],
  "zh-HK": [
    "全年平均加班",
    "請假日數",
    "週末加班",
    "公眾假期加班",
    "按各日標準工時折算請假日數，半天計 0.5 天，包含無打卡記錄的全日請假。",
    "有正加班記錄的休息日日數，含週末、公眾假期及手動休息日；假期期間的週末只計入假期加班。",
  ],
  en: [
    "Annual average overtime",
    "Leave days",
    "Weekend overtime",
    "Holiday overtime",
    "Leave days are prorated by each day's standard hours; half a day is 0.5. Full-day leave without clock records is included.",
    "Rest days with positive overtime, including weekends, holidays and custom rest days. Weekends within published holidays count only as holiday overtime.",
  ],
  ja: [
    "年間平均残業",
    "休暇日数",
    "週末の残業",
    "祝休日の残業",
    "各日の所定労働時間で休暇日数を換算し、半日は0.5日とします。打刻のない全日休暇も含みます。",
    "週末、祝休日、手動設定の休日で残業時間が正の日数。公表済みの祝休日期間内の週末は祝休日の残業にのみ計上します。",
  ],
  ko: [
    "연간 평균 초과 근무",
    "휴가 일수",
    "주말 초과 근무",
    "공휴일 초과 근무",
    "각 날짜의 표준 근무 시간으로 휴가 일수를 환산하며 반차는 0.5일입니다. 출퇴근 기록이 없는 종일 휴가도 포함합니다.",
    "주말, 공휴일 및 수동 지정 휴일 중 초과 근무가 양수인 일수입니다. 공표된 공휴일 기간의 주말은 공휴일 초과 근무에만 포함합니다.",
  ],
})) {
  [
    "annualAverage",
    "leaveDays",
    "weekendOvertime",
    "holidayOvertime",
    "leaveDaysHint",
    "restDaysHint",
  ].forEach((key, index) => {
    WorkTimeApp.data.locales[language]["yearView." + key] = labels[index];
  });
}
for (const [language, labels] of Object.entries({
  "zh-CN": [
    "净加班差额",
    "日均工时",
    "加班天数",
    "工作日加班天数",
    "休息日加班天数",
    "单日最高加班",
    "工作日加班差额 ÷ 折算出勤天数，不含休息日加班。",
    "工作日加班差额与休息日加班之和；负值表示净工时不足。",
    "总工时 ÷ 完整记录天数，包含工作日和休息日。",
    "完整记录中加班时长大于 0 的天数，不与工时不足的日期抵消。",
    "按所选年份的完整记录汇总，含手动补全与预估；负加班值表示工时差额。",
  ],
  "zh-TW": [
    "淨加班差額",
    "日均工時",
    "加班天數",
    "工作日加班天數",
    "休息日加班天數",
    "單日最高加班",
    "工作日加班差額 ÷ 折算出勤天數，不含休息日加班。",
    "工作日加班差額與休息日加班之和；負值表示淨工時不足。",
    "總工時 ÷ 完整記錄天數，包含工作日和休息日。",
    "完整記錄中加班時數大於 0 的天數，不與工時不足的日期抵銷。",
    "按所選年份的完整記錄彙總，含手動補全與預估；負加班值表示工時差額。",
  ],
  "zh-HK": [
    "淨加班差額",
    "日均工時",
    "加班日數",
    "工作日加班日數",
    "休息日加班日數",
    "單日最高加班",
    "工作日加班差額 ÷ 折算出勤日數，不含休息日加班。",
    "工作日加班差額與休息日加班之和；負值表示淨工時不足。",
    "總工時 ÷ 完整記錄日數，包含工作日和休息日。",
    "完整記錄中加班時數大於 0 的日數，不與工時不足的日期抵銷。",
    "按所選年份的完整記錄彙總，含手動補全與預估；負加班值表示工時差額。",
  ],
  en: [
    "Net overtime",
    "Hours per record day",
    "Overtime days",
    "Weekday overtime days",
    "Rest-day overtime days",
    "Peak daily overtime",
    "Workday overtime balance divided by equivalent attendance days; excludes rest-day overtime.",
    "Workday overtime balance plus rest-day overtime; negative values indicate a net shortfall.",
    "Total hours divided by complete record days, including workdays and rest days.",
    "Complete record days with positive overtime; shortfalls on other days do not offset this count.",
    "Complete records in the selected year, including manual fills and estimates. Negative overtime indicates a shortfall.",
  ],
  ja: [
    "残業時間の差引",
    "記録日平均工数",
    "残業日数",
    "勤務日の残業日数",
    "休日の残業日数",
    "1日の最大残業",
    "勤務日の残業差額 ÷ 換算出勤日数。休日の残業は含みません。",
    "勤務日の残業差額と休日の残業の合計。負の値は労働時間の不足を示します。",
    "総工数 ÷ 完全な記録の日数。勤務日と休日を含みます。",
    "完全な記録で残業時間が正の日数。他の日の不足時間とは相殺しません。",
    "選択年の完全な記録を集計。手動補完と推定を含み、負の残業値は労働時間の不足を示します。",
  ],
  ko: [
    "순 초과 근무",
    "기록일 평균 근무",
    "초과 근무 일수",
    "근무일 초과 근무 일수",
    "휴일 초과 근무 일수",
    "하루 최대 초과 근무",
    "근무일 초과 근무 차이 ÷ 환산 출근 일수. 휴일 초과 근무는 제외합니다.",
    "근무일 초과 근무 차이와 휴일 초과 근무의 합계. 음수는 순 근무 시간 부족을 뜻합니다.",
    "총 근무 시간 ÷ 완전한 기록 일수. 근무일과 휴일을 포함합니다.",
    "완전한 기록 중 초과 근무 시간이 양수인 일수. 다른 날의 부족 시간과 상계하지 않습니다.",
    "선택한 연도의 완전한 기록을 집계하며 수동 보완과 추정을 포함합니다. 음수는 근무 시간 부족을 뜻합니다.",
  ],
})) {
  const keys = [
    "netOvertime",
    "dailyHours",
    "overtimeDays",
    "workOvertimeDays",
    "restOvertimeDays",
    "maximumOvertime",
    "averageHint",
    "netHint",
    "dailyHoursHint",
    "overtimeDaysHint",
    "reportScope",
  ];
  keys.forEach((key, index) => {
    WorkTimeApp.data.locales[language]["yearView." + key] = labels[index];
  });
}
for (const [language, label] of Object.entries({
  "zh-CN": "闰",
  "zh-TW": "閏",
  "zh-HK": "閏",
  en: "Leap ",
  ja: "閏",
  ko: "윤",
})) {
  WorkTimeApp.data.locales[language]["yearView.leapMonth"] = label;
}

for (const [language, label] of Object.entries({
  "zh-CN": "暂停",
  "zh-TW": "暫停",
  "zh-HK": "暫停",
  en: "Paused",
  ja: "一時停止",
  ko: "일시 정지",
}))
  WorkTimeApp.data.locales[language]["games.pauseOverlay"] = label;

for (const [language, label] of Object.entries({
  "zh-CN": "返回日历",
  "zh-TW": "返回日曆",
  "zh-HK": "返回日曆",
  en: "Return to calendar",
  ja: "カレンダーに戻る",
  ko: "달력으로 돌아가기",
}))
  WorkTimeApp.data.locales[language]["workspace.returnCalendar"] = label;

for (const [language, label] of Object.entries({
  "zh-CN": "返回游戏",
  "zh-TW": "返回遊戲",
  "zh-HK": "返回遊戲",
  en: "Return to game",
  ja: "ゲームに戻る",
  ko: "게임으로 돌아가기",
}))
  WorkTimeApp.data.locales[language]["games.levelStatus.returnGame"] = label;

for (const [language, labels] of Object.entries({
  "zh-CN": ["取消", "新游戏"],
  "zh-TW": ["取消", "新遊戲"],
  "zh-HK": ["取消", "新遊戲"],
  en: ["Cancel", "New game"],
  ja: ["キャンセル", "新しいゲーム"],
  ko: ["취소", "새 게임"],
})) {
  WorkTimeApp.data.locales[language]["games.restartCancel"] = labels[0];
  WorkTimeApp.data.locales[language]["games.restartNew"] = labels[1];
}

// Batch selection, mutually exclusive fill modes, and independent clearing.
for (const [key, values] of Object.entries({
  method: ["模式", "模式", "模式", "Mode", "モード", "모드"],
  direct: [
    "打卡时间",
    "打卡時間",
    "打卡時間",
    "Clock times",
    "打刻時刻",
    "출퇴근 시간",
  ],
  overtime: [
    "加班时长",
    "加班時長",
    "加班時長",
    "Overtime",
    "残業時間",
    "초과 근무 시간",
  ],
  nextDay: [
    "次日下班",
    "次日下班",
    "翌日下班",
    "Ends next day",
    "翌日退勤",
    "다음 날 퇴근",
  ],
  dailyOvertime: [
    "每天加班 / 小时",
    "每天加班 / 小時",
    "每日加班 / 小時",
    "Daily overtime / hours",
    "1日の残業 / 時間",
    "하루 초과 근무 / 시간",
  ],
  selected: [
    "已选 {count} 天",
    "已選 {count} 天",
    "已選 {count} 天",
    "{count} days selected",
    "{count}日を選択",
    "{count}일 선택됨",
  ],
  averageOvertime: [
    "累计平均加班",
    "累計平均加班",
    "累計平均加班",
    "Average overtime",
    "累計平均残業",
    "누적 평균 초과 근무",
  ],
  chooseCutoff: [
    "选择一个目标日期\n使当日平均加班工时正确对齐已知数据",
    "選擇一個目標日期\n使當日平均加班工時正確對齊已知資料",
    "選擇一個目標日期\n使當日平均加班工時正確對齊已知數據",
    "Choose a target date so the average overtime as of that date matches the known value.",
    "その日までの平均残業時間が既知の値と一致するように、対象日を選択してください。",
    "해당 날짜까지의 평균 초과 근무 시간이 알려진 값과 일치하도록 목표 날짜를 선택하세요.",
  ],
  cutoffMarker: [
    "截止日",
    "截止日",
    "截止日",
    "Cutoff date",
    "締め日",
    "기준일",
  ],
  fillStart: [
    "补全上班时间",
    "補全上班時間",
    "補全上班時間",
    "Fill missing start time",
    "未入力の出勤時刻を補完",
    "누락된 출근 시간 채우기",
  ],
  pendingMarker: [
    "待补填",
    "待補填",
    "待補填",
    "To fill",
    "補完予定",
    "채울 날짜",
  ],
  averagePendingCount: [
    "待补 {count} 天",
    "待補 {count} 天",
    "待補 {count} 天",
    "{count} days to fill",
    "補完予定 {count}日",
    "채울 날짜 {count}일",
  ],
  needAverage: [
    "请输入已知的累计平均加班时长。",
    "請輸入已知的累計平均加班時長。",
    "請輸入已知的累計平均加班時長。",
    "Enter the known average overtime in hours.",
    "既知の累計平均残業時間を入力してください。",
    "알고 있는 누적 평균 초과 근무 시간을 입력하세요.",
  ],
  averageUnreachable: [
    "按现有打卡和排班无法达到这个平均值。请检查记录或调整输入值。",
    "按現有打卡和排班無法達到這個平均值。請檢查記錄或調整輸入值。",
    "按現有打卡和排班無法達到這個平均值。請檢查記錄或調整輸入值。",
    "This average is unreachable with the existing punches and schedules. Check the records or adjust the value.",
    "現在の打刻と勤務設定ではこの平均値に届きません。記録または入力値を見直してください。",
    "기존 출퇴근 기록과 근무 일정으로는 이 평균값에 도달할 수 없습니다. 기록이나 입력값을 확인하세요.",
  ],
  averageResult: [
    "补齐后预计累计平均加班 {average}",
    "補齊後預計累計平均加班 {average}",
    "補齊後預計累計平均加班 {average}",
    "Estimated average overtime after filling: {average}",
    "補完後の平均残業見込み {average}",
    "채운 후 예상 평균 초과 근무 {average}",
  ],
  saveDays: [
    "保存 {count} 天",
    "儲存 {count} 天",
    "儲存 {count} 天",
    "Save {count} days",
    "{count}日を保存",
    "{count}일 저장",
  ],
  chooseDates: [
    "点击选择日期，或按住拖动鼠标选取多天",
    "點選日期，或按住滑鼠拖曳以選取多天",
    "點擊選擇日期，或按住滑鼠拖動以選取多天",
    "Click a date or click and drag to select multiple days.",
    "日付をクリックするか、ドラッグして複数の日付を選択できます。",
    "날짜를 클릭하거나 마우스로 드래그해 여러 날짜를 선택하세요.",
  ],
  needStart: [
    "请填写有效的上班时间",
    "請填寫有效的上班時間",
    "請填寫有效的上班時間",
    "Enter a valid start time.",
    "有効な出勤時刻を入力してください。",
    "올바른 출근 시간을 입력하세요.",
  ],
  needEnd: [
    "请填写有效的下班时间",
    "請填寫有效的下班時間",
    "請填寫有效的下班時間",
    "Enter a valid end time.",
    "有効な退勤時刻を入力してください。",
    "올바른 퇴근 시간을 입력하세요.",
  ],
  needHours: [
    "请填写有效的每天加班小时数（0–24，以 0.5 小时递增）",
    "請填寫有效的每天加班小時數（0–24，以 0.5 小時遞增）",
    "請填寫有效的每日加班小時數（0–24，以 0.5 小時遞增）",
    "Enter daily overtime (0–24 hours, in 0.5-hour steps).",
    "1日の残業を入力してください（0～24時間、0.5時間単位）。",
    "하루 초과 근무 시간을 입력하세요(0–24시간, 0.5시간 단위).",
  ],
  mixedSchedules: [
    "所选日期作息不同，请按作息分批选择，或改用直接填时间",
    "所選日期作息不同，請按作息分批選擇，或改用直接填時間",
    "所選日期作息不同，請按作息分批選擇，或改用直接填時間",
    "Schedules differ. Select dates with the same schedule or enter times directly.",
    "勤務設定が異なります。同じ設定の日を選ぶか、時刻を直接入力してください。",
    "근무 일정이 다릅니다. 같은 일정의 날짜를 선택하거나 시간을 직접 입력하세요.",
  ],
  invalidRange: [
    "下班早于上班，跨午夜请开启“次日下班”",
    "下班早於上班，跨午夜請開啟「次日下班」",
    "下班早於上班，跨午夜請開啟「翌日下班」",
    "End precedes start. Enable next-day ending for overnight work.",
    "退勤が出勤より早いため、日をまたぐ場合は翌日退勤を有効にしてください。",
    "퇴근이 출근보다 빠릅니다. 자정을 넘기면 다음 날 퇴근을 켜세요.",
  ],
  calculated: [
    "下班时间：{time}",
    "下班時間：{time}",
    "下班時間：{time}",
    "End time: {time}",
    "退勤時刻：{time}",
    "퇴근 시간: {time}",
  ],
  summary: [
    "待保存 {count} 天 · {time}\n新增 {added} 天 · 补全 {completed} 天 · 替换完整工时 {replaced} 天",
    "待儲存 {count} 天 · {time}\n新增 {added} 天 · 補全 {completed} 天 · 取代完整工時 {replaced} 天",
    "待儲存 {count} 天 · {time}\n新增 {added} 天 · 補全 {completed} 天 · 取代完整工時 {replaced} 天",
    "Ready to save {count} days · {time}\nNew {added} · Completed {completed} · Replaced {replaced}",
    "保存予定 {count}日 · {time}\n新規 {added}日 · 補完 {completed}日 · 完全な記録の置換 {replaced}日",
    "저장할 {count}일 · {time}\n신규 {added}일 · 보완 {completed}일 · 완전한 기록 교체 {replaced}일",
  ],
  manualHelp: [
    "预览中，保存后更新手动记录；导入优先时仍按现有规则合并显示。",
    "預覽中，儲存後更新手動記錄；匯入優先時仍按現有規則合併顯示。",
    "預覽中，儲存後更新手動記錄；匯入優先時仍按現有規則合併顯示。",
    "Preview only. Saving updates manual records; OA priority and merging still apply.",
    "プレビューです。保存で手動記録を更新します。OA優先と統合規則は維持されます。",
    "미리보기입니다. 저장 시 수동 기록을 갱신하며 OA 우선순위와 병합 규칙은 유지됩니다.",
  ],
  clearData: [
    "清除已填数据…",
    "清除已填資料…",
    "清除已填資料…",
    "Clear entered data…",
    "入力済みデータを消去…",
    "입력한 데이터 지우기…",
  ],
  wholeMonth: [
    "本月全部日期",
    "本月全部日期",
    "本月全部日期",
    "All dates this month",
    "今月のすべての日付",
    "이번 달 전체 날짜",
  ],
  clearHelp: [
    "清除手动工时、草稿、备注、日期类型和手动来源优先设置；保留 OA、请假时长、计划加班及模板。",
    "清除手動工時、草稿、備註、日期類型和手動來源優先設定；保留 OA、請假時長、計劃加班及範本。",
    "清除手動工時、草稿、備註、日期類型和手動來源優先設定；保留 OA、請假時長、計劃加班及範本。",
    "Removes manual times, drafts, notes, date types and manual source priority. Keeps OA, leave duration, planned overtime and templates.",
    "手動時刻、下書き、メモ、日付種別、手動ソース優先設定を消去します。OA、休暇時間、予定残業、テンプレートは保持します。",
    "수동 시간, 초안, 메모, 날짜 유형, 수동 출처 우선순위를 지웁니다. OA, 휴가 시간, 예정 초과 근무, 템플릿은 유지합니다.",
  ],
  clearSummary: [
    "{month} · 将清除 {count} 天已填数据",
    "{month} · 將清除 {count} 天已填資料",
    "{month} · 將清除 {count} 天已填資料",
    "{month} · Will clear {count} days",
    "{month} · {count}日分を消去します",
    "{month} · {count}일의 데이터를 지웁니다",
  ],
  confirmClear: [
    "确认清除 {count} 天",
    "確認清除 {count} 天",
    "確認清除 {count} 天",
    "Clear {count} days",
    "{count}日分を消去",
    "{count}일 지우기",
  ],
})) {
  ["zh-CN", "zh-TW", "zh-HK", "en", "ja", "ko"].forEach((language, index) => {
    WorkTimeApp.data.locales[language]["batch." + key] = values[index];
  });
}

for (const [key, values] of Object.entries({
  clearShort: ["清除", "清除", "清除", "Clear", "消去", "지우기"],
  switchDirect: [
    "切换为直接填时间",
    "切換為直接填時間",
    "切換為直接填時間",
    "Switch to entering times",
    "時刻の直接入力に切り替え",
    "시간 직접 입력으로 전환",
  ],
  switchOvertime: [
    "切换为按加班时长",
    "切換為按加班時長",
    "切換為按加班時長",
    "Switch to overtime duration",
    "残業時間からの入力に切り替え",
    "초과 근무 시간 입력으로 전환",
  ],
})) {
  ["zh-CN", "zh-TW", "zh-HK", "en", "ja", "ko"].forEach((language, index) => {
    WorkTimeApp.data.locales[language]["batch." + key] = values[index];
  });
}

for (const [key, values] of Object.entries({
  submitContinue: [
    "提交并继续",
    "提交並繼續",
    "提交並繼續",
    "Submit and continue",
    "保存して続ける",
    "저장 후 계속",
  ],
  submitExit: [
    "提交并退出",
    "提交並退出",
    "提交並退出",
    "Submit and exit",
    "保存して終了",
    "저장 후 종료",
  ],
  countadded: ["新增", "新增", "新增", "New", "追加", "신규"],
  countcompleted: ["补全", "補全", "補全", "Completed", "補完", "보완"],
  countreplaced: ["覆盖", "覆蓋", "覆蓋", "Overwritten", "上書き", "덮어쓰기"],
  previewNote: [
    "保存后生效，导入优先规则不变。",
    "儲存後生效，匯入優先規則不變。",
    "儲存後生效，匯入優先規則不變。",
    "Preview only · OA priority unchanged.",
    "保存後に反映。OA優先は維持。",
    "저장 후 반영 · OA 우선순위 유지.",
  ],
})) {
  ["zh-CN", "zh-TW", "zh-HK", "en", "ja", "ko"].forEach((language, index) => {
    WorkTimeApp.data.locales[language]["batch." + key] = values[index];
  });
}

for (const [language, values] of Object.entries({
  "zh-CN": [
    "剪贴板授权",
    "允许读取剪贴板，可在从 OA 返回后自动预览复制的考勤信息。",
    "稍后",
    "允许读取",
    "年度报告",
  ],
  "zh-TW": [
    "剪貼簿授權",
    "允許讀取剪貼簿，可在從 OA 返回後自動預覽複製的考勤資訊。",
    "稍後",
    "允許讀取",
    "年度報告",
  ],
  "zh-HK": [
    "剪貼簿授權",
    "允許讀取剪貼簿，可在從 OA 返回後自動預覽複製的考勤資訊。",
    "稍後",
    "允許讀取",
    "年度報告",
  ],
  en: [
    "Clipboard access",
    "Allow clipboard access to preview copied attendance records when you return from OA.",
    "Later",
    "Allow access",
    "Annual report",
  ],
  ja: [
    "クリップボードのアクセス許可",
    "許可すると、OA から戻ったときにコピーした勤怠情報をプレビューできます。",
    "後で",
    "許可する",
    "年次レポート",
  ],
  ko: [
    "클립보드 접근 권한",
    "허용하면 OA에서 돌아올 때 복사한 근태 정보를 미리 볼 수 있습니다.",
    "나중에",
    "접근 허용",
    "연간 보고서",
  ],
})) {
  const keys = [
    "clipboard.permissionTitle",
    "clipboard.permissionHelp",
    "clipboard.permissionSkip",
    "clipboard.permissionAllow",
    "yearView.report",
  ];
  keys.forEach((key, index) => {
    WorkTimeApp.data.locales[language][key] = values[index];
  });
}

["zh-CN", "zh-TW", "zh-HK", "en", "ja", "ko"].forEach((language, index) => {
  WorkTimeApp.data.locales[language]["permissions.title"] = [
    "启动授权",
    "啟動授權",
    "啟動授權",
    "Startup permissions",
    "起動時のアクセス許可",
    "시작 권한",
  ][index];
});

// Tool chooser copy is available before optional feature runtimes load.
(() => {
  const rows = [
    ["title", "工具", "Tools", "工具", "ツール", "도구"],
    [
      "back",
      "返回工具",
      "Back to tools",
      "返回工具",
      "ツールに戻る",
      "도구로 돌아가기",
    ],
    ["reader", "电子书", "E-books", "電子書", "電子書籍", "전자책"],
    [
      "typing",
      "打字练习",
      "Typing practice",
      "打字練習",
      "タイピング練習",
      "타자 연습",
    ],
    [
      "vocabulary",
      "摸摸背单词",
      "Vocabulary review",
      "摸摸背單詞",
      "単語復習",
      "단어 복습",
    ],
    [
      "readerDescription",
      "阅读空间",
      "Read books",
      "閱讀空間",
      "読書",
      "독서 공간",
    ],
    [
      "typingDescription",
      "键位练习",
      "Build typing skills",
      "鍵位練習",
      "キー練習",
      "키 입력 연습",
    ],
    [
      "vocabularyDescription",
      "巩固记忆",
      "Remember words",
      "鞏固記憶",
      "記憶の定着",
      "단어 암기",
    ],
  ];
  for (const [key, zh, en, tw, ja, ko] of rows)
    for (const [language, text] of Object.entries({
      "zh-CN": zh,
      en,
      "zh-TW": tw,
      "zh-HK": tw,
      ja,
      ko,
    }))
      WorkTimeApp.data.locales[language]["tools." + key] = text;
})();
(() => {
  const rows = {};
  const languages = ["zh-CN", "en", "zh-TW", "zh-HK", "ja", "ko"];
  for (const [key, values] of Object.entries(rows))
    languages.forEach((language, i) => {
      WorkTimeApp.data.locales[language][key] = values[i];
    });
})();

(() => {
  const messages = {
    "zh-CN": ["退出演绎", "将恢复演绎前的棋盘。"],
    "zh-TW": ["退出演繹", "會恢復演繹前的棋盤。"],
    "zh-HK": ["退出演繹", "會恢復演繹前的棋盤。"],
    en: ["Stop demo", "Your previous board will be restored."],
    ja: ["デモを終了", "デモ開始前の盤面に戻ります。"],
    ko: ["시연 종료", "시연을 시작하기 전 보드로 돌아가요."],
  };
  for (const [locale, values] of Object.entries(messages)) {
    ["aiStop", "aiStopHint"].forEach((key, index) => {
      WorkTimeApp.data.locales[locale]["games.puzzle." + key] = values[index];
    });
  }
})();

// Structured calendar marker details share labels across supported languages.
for (const [language, labels] of Object.entries({
  "zh-CN": ["日期", "原定日期", "提前 {days} 天"],
  "zh-TW": ["日期", "原定日期", "提前 {days} 天"],
  "zh-HK": ["日期", "原定日期", "提前 {days} 天"],
  en: ["Date", "Scheduled date", "Paid {days} days early"],
  ja: ["日付", "当初の予定日", "{days}日前倒し"],
  ko: ["날짜", "예정일", "{days}일 조기 지급"],
})) {
  ["date", "scheduled", "advance"].forEach((key, index) => {
    WorkTimeApp.data.locales[language]["calendarMarker." + key] = labels[index];
  });
}

// Compact legend text keeps the full status wording available in hints.
for (const [language, catalog] of Object.entries(WorkTimeApp.data.locales)) {
  for (const [key, label] of Object.entries({
    manualRecord: "Manual data",
    workedOvertime: "Overtime",
    restOvertime: "Rest-day OT",
    streak: "OT streak",
    recorded: "No overtime",
    missing: "No record",
    future: "Upcoming",
  })) {
    catalog["analysis.legend." + key] =
      language === "en" ? label : catalog["analysis." + key];
  }
}

for (const [language, labels] of Object.entries({
  "zh-CN": [
    "今日 {date} 排班时间",
    "上下班时间段",
    "休息时段",
    "无休息时段",
    "修改排班时间",
    "确认",
    "仅该日",
    "该日起7日",
    "该日起所有",
    "休息时间 一",
    "休息时间 二",
    "编辑",
    "已选目标日期",
    "编辑模式",
    "编辑工时排班时间",
    "工作时长",
  ],
  "zh-TW": [
    "今日 {date} 排班時間",
    "上下班時段",
    "休息時段",
    "無休息時段",
    "修改排班時間",
    "確認",
    "僅該日",
    "該日起7日",
    "該日起所有",
    "休息時間 一",
    "休息時間 二",
    "編輯",
    "已選目標日期",
    "編輯模式",
    "編輯工時排班時間",
    "工作時數",
  ],
  "zh-HK": [
    "今日 {date} 排班時間",
    "上下班時段",
    "休息時段",
    "無休息時段",
    "修改排班時間",
    "確認",
    "僅該日",
    "該日起7日",
    "該日起所有",
    "休息時間 一",
    "休息時間 二",
    "編輯",
    "已選目標日期",
    "編輯模式",
    "編輯工時排班時間",
    "工作時數",
  ],
  en: [
    "Today’s schedule ({date})",
    "Work hours",
    "Breaks",
    "No breaks",
    "Edit schedule",
    "Confirm",
    "This day only",
    "7 days from this day",
    "From this day onward",
    "Break one",
    "Break two",
    "Edit",
    "Selected target date",
    "Edit mode",
    "Edit work schedule",
    "Work duration",
  ],
  ja: [
    "{date}（今日）の勤務時間",
    "出退勤時刻",
    "休憩時間",
    "休憩なし",
    "勤務時間を変更",
    "確定",
    "この日のみ",
    "この日から7日間",
    "この日以降すべて",
    "休憩時間 1",
    "休憩時間 2",
    "編集",
    "選択した対象日",
    "編集モード",
    "勤務スケジュールを編集",
    "実働時間",
  ],
  ko: [
    "오늘 {date} 근무 일정",
    "출퇴근 시간",
    "휴식 시간",
    "휴식 시간 없음",
    "근무 일정 수정",
    "확인",
    "이 날짜만",
    "이 날짜부터 7일간",
    "이 날짜부터 모두",
    "휴식 시간 1",
    "휴식 시간 2",
    "편집",
    "선택한 대상 날짜",
    "편집 모드",
    "근무 시간표 편집",
    "근무 시간",
  ],
})) {
  [
    "currentSchedule",
    "workHours",
    "breakHours",
    "noBreakHours",
    "editSchedule",
    "confirmSchedule",
    "scheduleDay",
    "scheduleWeek",
    "scheduleFuture",
    "breakOne",
    "breakTwo",
    "edit",
    "scheduleTargetDate",
    "scheduleEditMode",
    "editWorkScheduleTitle",
    "workDuration",
  ].forEach((key, index) => {
    WorkTimeApp.data.locales[language]["settings." + key] = labels[index];
  });
}

for (const [language, title] of Object.entries({
  "zh-CN": "编辑打卡模板",
  "zh-TW": "編輯打卡模板",
  "zh-HK": "編輯打卡模板",
  en: "Edit time templates",
  ja: "時刻テンプレートを編集",
  ko: "시간 템플릿 편집",
})) {
  WorkTimeApp.data.locales[language]["editor.editTimeTemplates"] = title;
}

// Shared level picker messages follow the game locale module.
for (const [language, labels] of Object.entries({
  "zh-CN": ["暂无可选关卡", "操作未完成，请重试。", "当前关卡"],
  "zh-TW": ["暫無可選關卡", "操作未完成，請重試。", "目前關卡"],
  "zh-HK": ["暫無可選關卡", "操作未完成，請重試。", "目前關卡"],
  en: [
    "No levels available",
    "The action could not be completed. Try again.",
    "Current level",
  ],
  ja: [
    "選べるステージがありません",
    "操作を完了できませんでした。もう一度お試しください。",
    "現在のステージ",
  ],
  ko: [
    "선택할 스테이지가 없습니다",
    "작업을 완료하지 못했습니다. 다시 시도해 주세요.",
    "현재 스테이지",
  ],
})) {
  ["empty", "error", "current"].forEach((key, index) => {
    WorkTimeApp.data.locales[language]["games.levelPicker." + key] =
      labels[index];
  });
}

for (const [language, [labels, coats]] of Object.entries({
  "zh-CN": [
    [
      "像素猫",
      "猫咪毛色",
      "点击抚摸，拖动换位置。按住或按 Shift+Enter 投喂小鱼干。",
      "点击抚摸，拖动换位置。按住或按 Shift+Enter 丢网球。",
    ],
    [
      "橘色虎斑",
      "银灰虎斑",
      "棕色虎斑",
      "暹罗",
      "黑白猫",
      "黑色",
      "灰色",
      "白色",
      "奶油色",
      "玳瑁",
      "三花",
      "石板灰",
      "巧克力色",
      "俄罗斯蓝猫",
    ],
  ],
  "zh-TW": [
    [
      "像素貓",
      "貓咪毛色",
      "點擊撫摸，拖曳換位置。按住或按 Shift+Enter 餵小魚乾。",
      "點擊撫摸，拖曳換位置。按住或按 Shift+Enter 丟網球。",
    ],
    [
      "橘色虎斑",
      "銀灰虎斑",
      "棕色虎斑",
      "暹羅",
      "黑白貓",
      "黑色",
      "灰色",
      "白色",
      "奶油色",
      "玳瑁",
      "三花",
      "石板灰",
      "巧克力色",
      "俄羅斯藍貓",
    ],
  ],
  "zh-HK": [
    [
      "像素貓",
      "貓咪毛色",
      "點擊撫摸，拖曳換位置。按住或按 Shift+Enter 餵小魚乾。",
      "點擊撫摸，拖曳換位置。按住或按 Shift+Enter 拋網球。",
    ],
    [
      "橘色虎斑",
      "銀灰虎斑",
      "棕色虎斑",
      "暹羅",
      "黑白貓",
      "黑色",
      "灰色",
      "白色",
      "忌廉色",
      "玳瑁",
      "三花",
      "石板灰",
      "朱古力色",
      "俄羅斯藍貓",
    ],
  ],
  en: [
    [
      "Pixel cat",
      "Cat coat",
      "Click to pet or drag to move. Press and hold or press Shift+Enter to give a fish.",
      "Click to pet or drag to move. Press and hold or press Shift+Enter to throw a ball.",
    ],
    [
      "Orange Tabby",
      "Mackerel Tabby",
      "Brown Tabby",
      "Siamese",
      "Tuxedo",
      "Black",
      "Gray",
      "White",
      "Cream",
      "Tortoiseshell",
      "Calico",
      "Slate",
      "Chocolate",
      "Russian Blue",
    ],
  ],
  ja: [
    [
      "ドット絵の猫",
      "猫の毛色",
      "クリックでなでる、ドラッグで移動。長押しまたは Shift+Enter で魚をあげます。",
      "クリックでなでる、ドラッグで移動。長押しまたは Shift+Enter でボールを投げます。",
    ],
    [
      "茶トラ",
      "サバトラ",
      "キジトラ",
      "シャム",
      "白黒",
      "黒",
      "灰色",
      "白",
      "クリーム",
      "サビ",
      "三毛",
      "スレート",
      "チョコレート",
      "ロシアンブルー",
    ],
  ],
  ko: [
    [
      "픽셀 고양이",
      "고양이 털 색깔",
      "클릭해서 쓰다듬고 드래그해서 옮깁니다. 길게 누르거나 Shift+Enter를 눌러 생선을 줍니다.",
      "클릭해서 쓰다듬고 드래그해서 옮깁니다. 길게 누르거나 Shift+Enter를 눌러 공을 던집니다.",
    ],
    [
      "주황 줄무늬",
      "은회색 줄무늬",
      "갈색 줄무늬",
      "샴",
      "턱시도",
      "검정",
      "회색",
      "흰색",
      "크림색",
      "카오스",
      "삼색",
      "슬레이트",
      "초콜릿색",
      "러시안 블루",
    ],
  ],
})) {
  const locale = WorkTimeApp.data.locales[language];
  ["cat", "coat", "catGestures", "dogGestures"].forEach((key, index) => {
    locale["pixelpets." + key] = labels[index];
  });
  coats.forEach((label, index) => {
    locale["pixelpets.coat." + index] = label;
  });
}

for (const [language, labels] of Object.entries({
  "zh-CN": ["放下小鱼干", "宠物", "小狗", "关闭"],
  "zh-TW": ["放下小魚乾", "寵物", "小狗", "關閉"],
  "zh-HK": ["放下小魚乾", "寵物", "小狗", "關閉"],
  en: ["Place the fish", "Pet", "Dog", "Off"],
  ja: ["魚を置く", "ペット", "子犬", "オフ"],
  ko: ["생선 내려놓기", "반려동물", "강아지", "끄기"],
})) {
  const locale = WorkTimeApp.data.locales[language];
  ["drop", "species", "dog", "off"].forEach((key, index) => {
    locale["pixelpets." + key] = labels[index];
  });
}

// Dog breeds are listed in PixelPets v0.3.0 order.
for (const [language, [label, ...breeds]] of Object.entries({
  "zh-CN": [
    "品种",
    "金毛寻回犬",
    "柴犬",
    "柯基",
    "比格犬",
    "西伯利亚哈士奇",
    "斑点犬",
    "德国牧羊犬",
    "边境牧羊犬",
    "腊肠犬",
    "巴哥犬",
    "黑色拉布拉多",
    "贵宾犬",
    "澳大利亚牧羊犬",
    "吉娃娃",
  ],
  "zh-TW": [
    "品種",
    "黃金獵犬",
    "柴犬",
    "柯基",
    "米格魯",
    "西伯利亞哈士奇",
    "大麥町",
    "德國牧羊犬",
    "邊境牧羊犬",
    "臘腸犬",
    "巴哥犬",
    "黑色拉布拉多",
    "貴賓犬",
    "澳洲牧羊犬",
    "吉娃娃",
  ],
  "zh-HK": [
    "品種",
    "金毛尋回犬",
    "柴犬",
    "哥基",
    "比高犬",
    "西伯利亞雪橇犬",
    "斑點狗",
    "德國牧羊犬",
    "邊境牧羊犬",
    "臘腸犬",
    "巴哥犬",
    "黑色拉布拉多",
    "貴婦狗",
    "澳洲牧羊犬",
    "芝娃娃",
  ],
  en: [
    "Breed",
    "Golden Retriever",
    "Shiba Inu",
    "Corgi",
    "Beagle",
    "Siberian Husky",
    "Dalmatian",
    "German Shepherd",
    "Border Collie",
    "Dachshund",
    "Pug",
    "Black Lab",
    "Poodle",
    "Australian Shepherd",
    "Chihuahua",
  ],
  ja: [
    "犬種",
    "ゴールデン・レトリーバー",
    "柴犬",
    "コーギー",
    "ビーグル",
    "シベリアン・ハスキー",
    "ダルメシアン",
    "ジャーマン・シェパード",
    "ボーダー・コリー",
    "ダックスフント",
    "パグ",
    "黒のラブラドール",
    "プードル",
    "オーストラリアン・シェパード",
    "チワワ",
  ],
  ko: [
    "견종",
    "골든 리트리버",
    "시바견",
    "코기",
    "비글",
    "시베리안 허스키",
    "달마시안",
    "저먼 셰퍼드",
    "보더 콜리",
    "닥스훈트",
    "퍼그",
    "검은색 래브라도",
    "푸들",
    "오스트레일리안 셰퍼드",
    "치와와",
  ],
})) {
  const locale = WorkTimeApp.data.locales[language];
  locale["pixelpets.breed"] = label;
  breeds.forEach((breed, index) => {
    locale["pixelpets.breed." + index] = breed;
  });
}

// Shared level-picker layout controls and pane headings.
for (const [language, labels] of Object.entries({
  "zh-CN": [
    "显示",
    "分类布局",
    "单列",
    "双列",
    "卡片尺寸",
    "小尺寸",
    "标准",
    "大尺寸",
    "章节分类",
    "选择一个分类",
    "关卡列表",
    "{count} 个关卡",
    "配置后开始游戏",
    "游玩中",
  ],
  "zh-TW": [
    "顯示",
    "分類版面",
    "單欄",
    "雙欄",
    "卡片尺寸",
    "小尺寸",
    "標準",
    "大尺寸",
    "章節分類",
    "選擇一個分類",
    "關卡清單",
    "{count} 個關卡",
    "設定後開始遊戲",
    "遊玩中",
  ],
  "zh-HK": [
    "顯示",
    "分類版面",
    "單欄",
    "雙欄",
    "卡片尺寸",
    "小尺寸",
    "標準",
    "大尺寸",
    "章節分類",
    "選擇一個分類",
    "關卡清單",
    "{count} 個關卡",
    "設定後開始遊戲",
    "遊玩中",
  ],
  en: [
    "Display",
    "Category layout",
    "One column",
    "Two columns",
    "Card size",
    "Small",
    "Standard",
    "Large",
    "Categories",
    "Choose a category",
    "Levels",
    "{count} levels",
    "Set up your game",
    "Playing",
  ],
  ja: [
    "表示",
    "カテゴリ配置",
    "1列",
    "2列",
    "カードサイズ",
    "小",
    "標準",
    "大",
    "カテゴリ",
    "カテゴリを選択",
    "ステージ",
    "{count} ステージ",
    "設定してゲームを開始",
    "プレイ中",
  ],
  ko: [
    "보기",
    "분류 배치",
    "한 열",
    "두 열",
    "카드 크기",
    "작게",
    "기본",
    "크게",
    "분류",
    "분류를 선택하세요",
    "스테이지",
    "{count}개 스테이지",
    "설정 후 시작하세요",
    "플레이 중",
  ],
})) {
  [
    "display",
    "categoryLayout",
    "singleColumn",
    "doubleColumn",
    "cardSize",
    "compact",
    "standard",
    "comfortable",
    "categories",
    "categoryHint",
    "levels",
    "levelCount",
    "settingsHint",
    "playing",
  ].forEach((key, index) => {
    WorkTimeApp.data.locales[language]["games.levelPicker." + key] =
      labels[index];
  });
}

// Agenda recurrence, organization, search and bulk actions.
for (const [key, cn, tw, en, ja, ko] of [
  ["category", "分类", "分類", "Category", "カテゴリ", "분류"],
  [
    "color",
    "分类颜色",
    "分類顏色",
    "Category color",
    "カテゴリの色",
    "분류 색상",
  ],
  ["noCategory", "未分类", "未分類", "Uncategorized", "未分類", "미분류"],
  ["priority", "优先级", "優先級", "Priority", "優先度", "우선순위"],
  ["normal", "普通", "普通", "Normal", "通常", "보통"],
  ["urgent", "紧急", "緊急", "Urgent", "緊急", "긴급"],
  ["high", "高", "高", "High", "高", "높음"],
  ["low", "低", "低", "Low", "低", "낮음"],
  ["catWork", "工作", "工作", "Work", "仕事", "업무"],
  ["catMeeting", "会议", "會議", "Meetings", "会議", "회의"],
  ["catStudy", "学习", "學習", "Study", "学習", "학습"],
  ["catLife", "生活", "生活", "Personal", "生活", "일상"],
  ["catImportant", "重要事项", "重要事項", "Important", "重要", "중요"],
  ["catOther", "其他", "其他", "Other", "その他", "기타"],
  ["repeat", "重复", "重複", "Repeat", "繰り返し", "반복"],
  ["once", "不重复", "不重複", "Does not repeat", "繰り返さない", "반복 안 함"],
  ["daily", "每天", "每天", "Daily", "毎日", "매일"],
  ["workday", "工作日", "工作日", "Workdays", "勤務日", "근무일"],
  ["weekly", "每周", "每週", "Weekly", "毎週", "매주"],
  [
    "monthly",
    "每月同一天",
    "每月同一天",
    "Monthly by date",
    "毎月同じ日",
    "매월 같은 날짜",
  ],
  [
    "ordinal",
    "每月第几个星期几",
    "每月第幾個星期幾",
    "Monthly by weekday",
    "毎月の指定曜日",
    "매월 특정 요일",
  ],
  ["yearly", "每年", "每年", "Yearly", "毎年", "매년"],
  ["interval", "间隔周期", "間隔週期", "Interval", "間隔", "간격"],
  ["ending", "结束方式", "結束方式", "Ends", "終了条件", "종료 조건"],
  [
    "times",
    "重复次数（含首次）",
    "重複次數（含首次）",
    "Total occurrences",
    "回数（初回含む）",
    "총 횟수",
  ],
  [
    "until",
    "截止日期（含当天）",
    "截止日期（含當天）",
    "Through date",
    "終了日（当日含む）",
    "종료일 포함",
  ],
  ["nth", "第几次", "第幾次", "Occurrence", "第何週", "순서"],
  ["weekdayChoice", "星期", "星期", "Weekday", "曜日", "요일"],
  [
    "scope",
    "修改范围",
    "修改範圍",
    "Apply changes to",
    "変更範囲",
    "변경 범위",
  ],
  ["one", "仅本次", "僅本次", "This event", "今回のみ", "이번만"],
  [
    "future",
    "本次及以后",
    "本次及以後",
    "This and following",
    "今回以降",
    "이번 및 이후",
  ],
  [
    "seriesAll",
    "全部日程",
    "全部日程",
    "Entire series",
    "すべての回",
    "전체 반복 일정",
  ],
  [
    "repeatHint",
    "从开始日期起，跳过不符合规则的日期，最多 2000 次。",
    "從開始日期起，跳過不符合規則的日期，最多 2000 次。",
    "Starts on the first matching date. Up to 2,000 events.",
    "開始日以降の該当日から最大 2,000 回。",
    "시작일부터 조건에 맞는 날짜에 최대 2,000회 반복합니다.",
  ],
  [
    "invalidRepeat",
    "请检查重复规则、日期和次数，需生成 1 至 2000 项。",
    "請檢查重複規則、日期和次數，需產生 1 至 2000 項。",
    "Check the rule and dates. Use 1–2,000 occurrences.",
    "繰り返しの条件と日付を確認してください（1～2,000 回）。",
    "반복 규칙과 날짜를 확인하세요 (1~2,000회).",
  ],
  [
    "replaceRepeat",
    "将重新排期，移除 {count} 条多余日程，继续吗？",
    "將重新排期，移除 {count} 條多餘日程，繼續嗎？",
    "Rescheduling will remove {count} extra events. Continue?",
    "再設定により {count} 件が削除されます。続けますか？",
    "다시 설정하면 초과 일정 {count}개가 삭제됩니다. 계속할까요?",
  ],
  ["search", "搜索", "搜尋", "Search", "検索", "검색"],
  ["filters", "筛选", "篩選", "Filters", "絞り込み", "필터"],
  [
    "backToSearch",
    "返回搜索",
    "返回搜尋",
    "Back to search",
    "検索に戻る",
    "검색으로 돌아가기",
  ],
  [
    "searchHint",
    "搜索所有日程的标题或备注",
    "搜尋所有日程的標題或備註",
    "Search all titles and notes",
    "全予定のタイトル・メモを検索",
    "모든 제목 및 메모 검색",
  ],
  ["from", "开始日期", "開始日期", "From", "開始日", "시작일"],
  ["to", "结束日期", "結束日期", "To", "終了日", "종료일"],
  [
    "invalidRange",
    "结束日期不能早于开始日期",
    "結束日期不能早於開始日期",
    "End date must follow start date",
    "終了日は開始日以降にしてください",
    "종료일은 시작일 이후여야 합니다",
  ],
  [
    "resetFilters",
    "重置筛选",
    "重設篩選",
    "Reset filters",
    "条件をリセット",
    "필터 초기화",
  ],
  [
    "noMatches",
    "没有匹配的日程",
    "沒有符合的日程",
    "No matching events",
    "該当する予定はありません",
    "일치하는 일정 없음",
  ],
  ["multi", "多选", "多選", "Select", "複数選択", "다중 선택"],
  ["selectAll", "全选", "全選", "Select all", "すべて選択", "전체 선택"],
  ["deselect", "取消全选", "取消全選", "Deselect all", "選択解除", "전체 해제"],
  [
    "selectedCount",
    "已选 {count} 项",
    "已選 {count} 項",
    "{count} selected",
    "{count} 件選択中",
    "{count}개 선택됨",
  ],
  ["move", "移动到", "移動到", "Move to", "移動先", "이동 날짜"],
  ["apply", "应用", "套用", "Apply", "適用", "적용"],
  ["duplicate", "复制日程", "複製日程", "Duplicate", "複製", "복사"],
  [
    "moveToday",
    "移至今天",
    "移至今天",
    "Move to today",
    "今日に移動",
    "오늘로 이동",
  ],
  [
    "tomorrow",
    "推迟到明天",
    "延至明天",
    "Move to tomorrow",
    "明日に移動",
    "내일로 이동",
  ],
  [
    "nextWorkday",
    "下一个工作日",
    "下一個工作日",
    "Next workday",
    "次の勤務日",
    "다음 근무일",
  ],
  [
    "setCategory",
    "修改分类",
    "修改分類",
    "Change category",
    "カテゴリを変更",
    "분류 변경",
  ],
  [
    "setPriority",
    "修改优先级",
    "修改優先級",
    "Change priority",
    "優先度を変更",
    "우선순위 변경",
  ],
  [
    "deleteMany",
    "确定删除选中的 {count} 条日程吗？",
    "確定刪除選取的 {count} 條日程嗎？",
    "Delete {count} selected events?",
    "選択した {count} 件を削除しますか？",
    "선택한 일정 {count}개를 삭제할까요?",
  ],
  [
    "deletedMany",
    "已删除 {count} 条日程",
    "已刪除 {count} 條日程",
    "Deleted {count} events",
    "{count} 件を削除しました",
    "일정 {count}개 삭제됨",
  ],
  ["moreResults", "显示更多", "顯示更多", "Show more", "さらに表示", "더 보기"],
  [
    "recolor",
    "同步更新该分类的颜色",
    "同步更新該分類的顏色",
    "Update this color across the category",
    "このカテゴリの色を一括更新",
    "분류 전체 색상 변경",
  ],
]) {
  for (const [language, label] of Object.entries({
    "zh-CN": cn,
    "zh-TW": tw,
    "zh-HK": tw,
    en,
    ja,
    ko,
  }))
    WorkTimeApp.data.locales[language]["agenda." + key] = label;
}

for (const [key, [cn, tw, en, ja, ko]] of Object.entries({
  rooms: ["房间列表", "房間清單", "Rooms", "ルーム一覧", "방 목록"],
  refresh: ["刷新", "重新整理", "Refresh", "更新", "새로고침"],
  empty: [
    "暂无等待或进行中的房间",
    "暫無等候或進行中的房間",
    "No waiting or active rooms",
    "待機中・対戦中のルームはありません",
    "대기 중이거나 진행 중인 방이 없습니다",
  ],
  roomHost: [
    "房主 {host} · {count}/{total} 人",
    "房主 {host} · {count}/{total} 人",
    "Host {host} · {count}/{total} players",
    "ホスト {host} · {count}/{total} 人",
    "방장 {host} · {count}/{total}명",
  ],
  unavailable: ["不可加入", "無法加入", "Unavailable", "参加不可", "참가 불가"],
  players: [
    "玩家 · {count}/{total}",
    "玩家 · {count}/{total}",
    "Players · {count}/{total}",
    "プレイヤー · {count}/{total}",
    "플레이어 · {count}/{total}",
  ],
  emptySeat: [
    "等待加入",
    "等待加入",
    "Waiting for player",
    "参加待ち",
    "참가 대기",
  ],
  host: ["房主", "房主", "Host", "ホスト", "방장"],
  guest: ["玩家", "玩家", "Player", "プレイヤー", "플레이어"],
  kick: ["移出", "移出", "Remove", "退出させる", "내보내기"],
  kickPlayer: [
    "移出玩家 {name}",
    "移出玩家 {name}",
    "Remove player {name}",
    "{name} を退出させる",
    "{name} 내보내기",
  ],
  kicked: [
    "你已被房主移出房间。",
    "你已被房主移出房間。",
    "The host removed you from the room.",
    "ホストにより退出させられました。",
    "방장이 내보냈습니다.",
  ],
  start: ["开始游戏", "開始遊戲", "Start game", "ゲーム開始", "게임 시작"],
  waitingHost: [
    "等待房主开始游戏。",
    "等待房主開始遊戲。",
    "Waiting for the host to start.",
    "ホストの開始を待っています。",
    "방장이 시작하기를 기다리는 중입니다.",
  ],
  waitingHostAction: [
    "玩家到齐后即可开始游戏。",
    "玩家到齊後即可開始遊戲。",
    "Start when all players have joined.",
    "全員が参加すると開始できます。",
    "모든 플레이어가 참가하면 시작하세요.",
  ],
})) {
  for (const [language, text] of Object.entries({
    "zh-CN": cn,
    "zh-TW": tw,
    "zh-HK": tw,
    en,
    ja,
    ko,
  }))
    WorkTimeApp.data.locales[language]["games.onlineLobby." + key] = text;
}

for (const [locale, text] of Object.entries({
  "zh-CN": "可在拉密联机历史对局中单独导出历史。",
  en: "Export Rummikub history separately from the online match history screen.",
  "zh-TW": "可在拉密連線歷史對局中單獨匯出歷史。",
  "zh-HK": "可在拉密連線歷史對局中單獨匯出歷史。",
  ko: "라미 온라인 대전 기록 화면에서 기록을 별도로 내보낼 수 있습니다.",
  ja: "ラミーのオンライン対戦履歴画面から履歴のみをエクスポートできます。",
}))
  WorkTimeApp.data.locales[locale]["backup.rummikubHistoryTooLarge"] = text;

for (const [locale, [included, preserved]] of Object.entries({
  "zh-CN": [
    "包含 {count} 场拉密历史对局，将与现有历史合并。",
    "此备份不含拉密历史对局，现有历史将保留。",
  ],
  en: [
    "Includes {count} Rummikub matches to merge into existing history.",
    "This backup has no Rummikub match history. Existing history will be preserved.",
  ],
  "zh-TW": [
    "包含 {count} 場拉密歷史對局，將與現有歷史合併。",
    "此備份不含拉密歷史對局，現有歷史將保留。",
  ],
  "zh-HK": [
    "包含 {count} 場拉密歷史對局，將與現有歷史合併。",
    "此備份不含拉密歷史對局，現有歷史將保留。",
  ],
  ko: [
    "기존 기록에 병합할 라미 대전 {count}개가 포함되어 있습니다.",
    "이 백업에는 라미 대전 기록이 없습니다. 기존 기록은 유지됩니다.",
  ],
  ja: [
    "既存の履歴に統合するラミーの対戦 {count} 件が含まれます。",
    "このバックアップにはラミーの対戦履歴がありません。既存の履歴は保持されます。",
  ],
})) {
  WorkTimeApp.data.locales[locale]["backup.rummikubHistoryIncluded"] = included;
  WorkTimeApp.data.locales[locale]["backup.rummikubHistoryPreserved"] =
    preserved;
}
