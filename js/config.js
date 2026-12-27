(function (global) {
  'use strict';

  const QXF = (global.QXF = global.QXF || {});

  QXF.CONFIG = {
    APP_NAME: '強心法 之 強攻十二篇',
    APP_SUBTITLE: 'HKDSE 中國語文科卷一甲部指定篇章互動溫習系統',
    DEFAULT_SYNC_ENDPOINT: 'https://script.google.com/macros/s/AKfycbwMmUSwnlv_FPSzJjh2CZcOi8EWyP25cf2VPxdLNXl1AyUNqyvIbEkWQbb_M4bgp0hGYw/exec', // 已連接 Google Drive 龍虎榜與成績庫試算表
    DEFAULT_YEARS: ['2026-2027', '2025-2026', '2027-2028'],
    DEFAULT_CLASSES: [
      'VIP',
      '4H', '4M', '4S', '4T', '5H', '5M', '5S', '5T', '6H', '6M', '6S', '6T',
      'WSC4A', 'WSC4B', 'WSC4C', 'WSC4D',
      'WSC5A', 'WSC5B', 'WSC5C', 'WSC5D',
      'WSC6A', 'WSC6B', 'WSC6C', 'WSC6D',
      'QOS6C'
    ],
    PASSAGES: [
      {
        id: 'yueyang',
        order: 1,
        title: '《岳陽樓記》',
        author: '范仲淹',
        dynasty: '北宋',
        active: true,
        badge: '已開放練習',
        summary: '以「不以物喜，不以己悲」及「先天下之憂而憂，後天下之樂而樂」為核心，結合敘事、寫景、抒情與議論。'
      },
      {
        id: 'lunyu',
        order: 2,
        title: '《論仁、論孝、論君子》',
        author: '《論語》',
        dynasty: '春秋',
        active: true,
        badge: '已開放練習',
        summary: '語錄體經典，涵蓋仁德修養、孝道「無違」與「幾諫」之理，以及君子與小人之對比。'
      },
      {
        id: 'quanxue',
        order: 3,
        title: '《勸學》（節錄）',
        author: '荀子',
        dynasty: '戰國',
        active: true,
        badge: '已開放練習',
        summary: '荀子開篇立論「學不可以已」，透過青藍冰水、輮木為輪、假輿馬舟楫、騏驥駑馬與螾蟹對比等博喻，闡述學習的意義、善假於物的作用及累積、不舍、專一的態度。'
      },
      {
        id: 'xiaoyao',
        order: 4,
        title: '《逍遙遊》（節錄）',
        author: '莊子',
        dynasty: '戰國',
        active: true,
        badge: '已開放練習',
        summary: '藉惠施與莊子圍繞「大瓠」「不龜手之藥」及「大樗」「狸狌」「斄牛」的兩段對話，由「善於用大」昇華至「無用之用」，闡明打破世俗成見、保身全性以達精神逍遙。'
      },
      {
        id: 'lianpo',
        order: 5,
        title: '《廉頗藺相如列傳》（節錄）',
        author: '司馬遷',
        dynasty: '西漢',
        active: true,
        badge: '已開放練習',
        summary: '節錄自司馬遷《史記》，透過完璧歸趙、澠池之會、負荊請罪三事，刻畫藺相如智勇雙全與「先國家之急而後私讎」的忠臣風範，以及廉頗勇於改過的美德。'
      },
      {
        id: 'chushi',
        order: 6,
        title: '《出師表》',
        author: '諸葛亮',
        dynasty: '三國蜀漢',
        active: true,
        badge: '已開放練習',
        summary: '諸葛亮北伐前夕上呈後主之奏表，前半「說之以理」條陳廣開言路、嚴明賞罰、親賢遠佞三策並託付宮營賢臣，後半「動之以情」追懷三顧草廬與臨崩託孤，情理兼備。'
      },
      {
        id: 'shishuo',
        order: 7,
        title: '《師說》',
        author: '韓愈',
        dynasty: '唐',
        active: true,
        badge: '已開放練習',
        summary: '韓愈針砭中唐士大夫恥學於師之弊，提出「古之學者必有師」、「道之所存，師之所存也」及「聞道有先後，術業有專攻」的進步師道觀。'
      },
      {
        id: 'xishan',
        order: 8,
        title: '《始得西山宴遊記》',
        author: '柳宗元',
        dynasty: '唐',
        active: true,
        badge: '已開放練習',
        summary: '「永州八記」首篇，緊扣「始得」二字，由貶謫「恒惴慄」至登西山俯瞰數州、自喻「不與培塿為類」，終達「心凝形釋，與萬化冥合」之境。'
      },
      {
        id: 'liuguo',
        order: 9,
        title: '《六國論》',
        author: '蘇洵',
        dynasty: '北宋',
        active: true,
        badge: '已開放練習',
        summary: '蘇洵開門見山立論「六國破滅，弊在賂秦」，分論「賂秦而力虧」與「不賂者以賂者喪」，以「抱薪救火」設喻，末段借古諷今，警誡北宋勿重蹈妥協破亡覆轍。'
      },
      {
        id: 'tangshi',
        order: 10,
        title: '《唐詩三首》',
        author: '王維・李白・杜甫',
        dynasty: '唐',
        active: true,
        badge: '已開放練習',
        summary: '選錄盛唐三大巨擘代表作：王維五律《山居秋暝》以動襯靜、反用典故寄託歸隱之志；李白五古《月下獨酌》（其一）幻出三人、悲喜跌宕並以忘情超脫；杜甫七律《登樓》氣象恢宏、雙重用典抒憂國傷時與懷才不遇。'
      },
      {
        id: 'cisan',
        order: 11,
        title: '《詞三首》',
        author: '蘇軾・李清照・辛棄疾',
        dynasty: '宋',
        active: true,
        badge: '已開放練習',
        summary: '薈萃宋詞豪放與婉約巔峰：蘇軾《念奴嬌・赤壁懷古》以周瑜反襯自傷終歸曠達灑脫；李清照《聲聲慢・秋情》以七組疊字與悲秋意象傾訴國破家亡深愁；辛棄疾《青玉案・元夕》以元宵繁華反襯燈火闌珊處孤高「那人」寄託耿介抱負。'
      },
      {
        id: 'yuwo',
        order: 12,
        title: '《魚我所欲也》',
        author: '孟子',
        dynasty: '戰國',
        active: true,
        badge: '已開放練習',
        summary: '節錄自《孟子・告子上》，以「魚與熊掌不可得兼」設喻，正反論證「舍生而取義」乃人人本具之羞惡「本心」，並對比簞食豆羹與萬鍾厚祿，痛斥見利忘義、失其本心。'
      }
    ],
    // 子篇拆分設定（《論仁論孝論君子》、《唐詩三首》、《詞三首》均已開放，支援按分則／分首獨立組卷）
    PASSAGE_SUBTOPICS: {
      lunyu: [
        { id: 'lunyu:ren', subKey: 'ren', label: '《論仁》', icon: '🌿', groupTitle: '《論仁、論孝、論君子》' },
        { id: 'lunyu:xiao', subKey: 'xiao', label: '《論孝》', icon: '🏡', groupTitle: '《論仁、論孝、論君子》' },
        { id: 'lunyu:junzi', subKey: 'junzi', label: '《論君子》', icon: '⚖️', groupTitle: '《論仁、論孝、論君子》' }
      ],
      tangshi: [
        { id: 'tangshi:shanju', subKey: 'shanju', label: '《山居秋暝》（王維）', icon: '🏔️', groupTitle: '《唐詩三首》' },
        { id: 'tangshi:yuexia', subKey: 'yuexia', label: '《月下獨酌》（李白）', icon: '🌙', groupTitle: '《唐詩三首》' },
        { id: 'tangshi:denglou', subKey: 'denglou', label: '《登樓》（杜甫）', icon: '🏯', groupTitle: '《唐詩三首》' }
      ],
      cisan: [
        { id: 'cisan:niannujiao', subKey: 'niannujiao', label: '《念奴嬌・赤壁懷古》（蘇軾）', icon: '🌊', groupTitle: '《詞三首》' },
        { id: 'cisan:shengshengman', subKey: 'shengshengman', label: '《聲聲慢・秋情》（李清照）', icon: '🍂', groupTitle: '《詞三首》' },
        { id: 'cisan:qingyuan', subKey: 'qingyuan', label: '《青玉案・元夕》（辛棄疾）', icon: '🏮', groupTitle: '《詞三首》' }
      ]
    },
    // 學生「自訂 DSE 限時模擬卷」四段時限與積分獎賞設定（時間越長、題量越豐、達標重賞越高）
    CUSTOM_MOCK_TIERS: [
      { minutes: 15, label: '輕量快測', totalQ: 8,  subjQ: 0, longQ: 0, multiplier: 1.15, bonusXp: 0,  minAcc: 65, desc: '8 題客觀快測（詞解・句譯・選擇・三項判斷）' },
      { minutes: 20, label: '標準小測', totalQ: 12, subjQ: 2, longQ: 0, multiplier: 1.30, bonusXp: 0,  minAcc: 65, desc: '12 題多元實戰（客觀題 ＋ 原文摘錄／短答）' },
      { minutes: 30, label: '深造操卷', totalQ: 18, subjQ: 4, longQ: 0, multiplier: 1.50, bonusXp: 30, minAcc: 65, desc: '18 題全面操練（涵蓋詞解・句譯・判斷・短答／填表）' },
      { minutes: 45, label: 'DSE 實戰大操卷', totalQ: 25, subjQ: 5, longQ: 1, multiplier: 1.80, bonusXp: 80, minAcc: 65, desc: '25 題完整模擬（全題型覆蓋含歷屆真題＋長答評鑒）' }
    ],
    // 前端零洩漏：不存放任何學生姓名、電郵、老師電郵或管理員密碼
    SEED_STUDENTS: [],
    SEED_TEACHERS: [],
    SEED_RECORDS: [],
    // 科舉功名段位晉升系統（以登榜與過關為榮）
    RANKS: [
      { id: 'shusheng',   minXp: 0,    title: '青衿書生',   icon: '🌱', color: '#0d9488', desc: '初入十二篇奪星殿堂，蓄勢待發！' },
      { id: 'tongsheng',  minXp: 180,  title: '登堂童生',   icon: '📜', color: '#0284c7', desc: '已掌握文言字詞基礎，漸入佳境！' },
      { id: 'xiucai',     minXp: 450,  title: '文苑秀才',   icon: '🖋️', color: '#2563eb', desc: '詞解句譯得心應手，表現亮眼！' },
      { id: 'juren',      minXp: 900,  title: '金榜舉人',   icon: '🏮', color: '#7c3aed', desc: '篇章分析透徹，成為班中強者！' },
      { id: 'gongshi',    minXp: 1500, title: '龍門貢士',   icon: '🎖️', color: '#b45309', desc: '融會貫通，實力直逼 DSE 奪星！' },
      { id: 'jinshi',     minXp: 2300, title: '殿試進士',   icon: '⚔️', color: '#dc2626', desc: '過關斬將勢不可擋，名震級際！' },
      { id: 'bangyan',    minXp: 3300, title: '十二篇榜眼', icon: '🥈', color: '#9333ea', desc: '傲視群雄，距離狀元寶座一步之遙！' },
      { id: 'zhuangyuan', minXp: 4500, title: 'DSE 強心狀元', icon: '👑', color: '#d97706', desc: '登峰造極！十二篇文言所向披靡！' }
    ],
    // 榮譽成就勳章（共 14 枚可收集金色勳章）
    BADGES: [
      { id: 'first_win',     icon: '🚀', name: '初試啼聲', desc: '完成首場練習或競技場挑戰' },
      { id: 'master_yy',     icon: '🏯', name: '洞庭霸主', desc: '《岳陽樓記》任何練習取得 85% 或以上' },
      { id: 'master_ly',     icon: '📜', name: '儒門高徒', desc: '《論仁、論孝、論君子》任何練習取得 85% 或以上' },
      { id: 'master_lp',     icon: '🛡️', name: '將相和璧', desc: '《廉頗藺相如列傳》任何練習取得 85% 或以上' },
      { id: 'dual_conquer',  icon: '⚔️', name: '雙篇制霸', desc: '任何兩篇已開放篇章均曾取得 80% 或以上' },
      { id: 'tri_conquer',   icon: '👑', name: '三篇稱雄', desc: '《岳陽樓記》、《論仁論孝》及《廉頗藺相如列傳》均取得 80% 或以上' },
      { id: 'perfect_score', icon: '💯', name: '滿分神筆', desc: '任何練習或模擬測試取得 100% 滿分' },
      { id: 'combo_5',       icon: '🔥', name: '無雙連擊', desc: '單場達成 5 題連續答對火焰 Combo' },
      { id: 'blitz_6',       icon: '⚡', name: '極速強攻', desc: '「60 秒極速強攻賽」單局答對 6 題或以上' },
      { id: 'blitz_10',      icon: '🌩️', name: '閃電十連', desc: '「60 秒極速強攻賽」單局答對 10 題或以上' },
      { id: 'cross_ace',     icon: '🏆', name: '跨篇奪星', desc: '「跨篇 DSE 綜合大考」取得 80% 或以上' },
      { id: 'match_perfect', icon: '🧩', name: '詞海無雙', desc: '詞義配對遊戲取得 100% 滿分零失誤' },
      { id: 'essay_master',  icon: '✍️', name: '評鑒大師', desc: '長答評鑒模式取得 75%（上品）或以上' },
      { id: 'diligent_5',    icon: '📚', name: '勤學典範', desc: '累計完成 5 場或以上練習／挑戰' }
    ]
  };
})(window);
