(function (global) {
  'use strict';

  const QXF = (global.QXF = global.QXF || {});

  QXF.CONFIG = {
    APP_NAME: '強心法 之 強攻十二篇',
    APP_SUBTITLE: 'HKDSE 中國語文科卷一甲部指定篇章互動溫習系統',
    DEFAULT_SYNC_ENDPOINT: 'https://script.google.com/macros/s/AKfycbwMmUSwnlv_FPSzJjh2CZcOi8EWyP25cf2VPxdLNXl1AyUNqyvIbEkWQbb_M4bgp0hGYw/exec', // 已連接 Google Drive 龍虎榜與成績庫試算表
    DEFAULT_YEARS: ['2026-2027', '2025-2026', '2027-2028'],
    DEFAULT_CLASSES: [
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
      { id: 'quanxue', order: 3, title: '《勸學》（節錄）', author: '荀子', dynasty: '戰國', active: false, badge: '建構中' },
      { id: 'xiaoyao', order: 4, title: '《逍遙遊》（節錄）', author: '莊子', dynasty: '戰國', active: false, badge: '建構中' },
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
      { id: 'chushi', order: 6, title: '《出師表》', author: '諸葛亮', dynasty: '三國蜀漢', active: false, badge: '建構中' },
      { id: 'shishuo', order: 7, title: '《師說》', author: '韓愈', dynasty: '唐', active: false, badge: '建構中' },
      { id: 'xishan', order: 8, title: '《始得西山宴遊記》', author: '柳宗元', dynasty: '唐', active: false, badge: '建構中' },
      { id: 'liuguo', order: 9, title: '《六國論》', author: '蘇洵', dynasty: '北宋', active: false, badge: '建構中' },
      { id: 'tangshi', order: 10, title: '《唐詩三首》', author: '王維・李白・杜甫', dynasty: '唐', active: false, badge: '建構中' },
      { id: 'cisan', order: 11, title: '《詞三首》', author: '蘇軾・李清照・辛棄疾', dynasty: '宋', active: false, badge: '建構中' },
      { id: 'yuwo', order: 12, title: '《魚我所欲也》', author: '孟子', dynasty: '戰國', active: false, badge: '建構中' }
    ],
    SEED_STUDENTS: [
      { id: 'stu-1', year: '2026-2027', className: '4T', classNo: '1', fullName: '陳子軒', email: '202312345@hm.edu.hk' },
      { id: 'stu-2', year: '2026-2027', className: '4T', classNo: '2', fullName: '林詠詩', email: '202323456@hm.edu.hk' },
      { id: 'stu-3', year: '2026-2027', className: '4T', classNo: '3', fullName: '黃家樂', email: '202334567@hm.edu.hk' },
      { id: 'stu-4', year: '2026-2027', className: '5A', classNo: '8', fullName: '張嘉欣', email: '202245678@hm.edu.hk' },
      { id: 'stu-5', year: '2026-2027', className: '6A', classNo: '12', fullName: '李俊傑', email: '202156789@hm.edu.hk' }
    ],
    SEED_TEACHERS: [
      { id: 'tch-1', name: '張老師（科組教師）', email: 'cheung.chi@school.edu.hk', createdAt: '2026-09-01' },
      { id: 'tch-2', name: '李老師（中文科）', email: 'lee.chi@school.edu.hk', createdAt: '2026-09-01' }
    ],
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
