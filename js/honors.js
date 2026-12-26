/**
 * 強心法 之 強攻十二篇 — 榮譽狀（9:16 IG Story）與專屬個人榮譽徽章（1:1）高清渲染引擎
 * 內嵌老師手繪「欣賞你 WELL DONE」印記，支援香港時區連勝打卡（Streak）、防刷分進步幅度計算及離線下載／分享
 */
(function (global) {
  'use strict';

  const QXF = (global.QXF = global.QXF || {});

  // ---- 香港時區（UTC+8 / Asia/Hong_Kong）日期輔助 ----
  function getHkDateStr(input) {
    const d = input ? new Date(input) : new Date();
    if (Number.isNaN(d.getTime())) return '';
    try {
      const fmt = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Hong_Kong',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit'
      });
      return fmt.format(d); // YYYY-MM-DD
    } catch (e) {
      const utcMs = d.getTime() + d.getTimezoneOffset() * 60000;
      const hk = new Date(utcMs + 8 * 3600000);
      const y = hk.getFullYear();
      const m = String(hk.getMonth() + 1).padStart(2, '0');
      const day = String(hk.getDate()).padStart(2, '0');
      return `${y}-${m}-${day}`;
    }
  }

  function addDaysToDateStr(dateStr, deltaDays) {
    const parts = String(dateStr || '').split('-').map(Number);
    if (parts.length !== 3) return '';
    const dt = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2] + deltaDays));
    const y = dt.getUTCFullYear();
    const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
    const d = String(dt.getUTCDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function getHkWeekStartStr(input) {
    const todayStr = getHkDateStr(input);
    const parts = todayStr.split('-').map(Number);
    const dt = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
    const dow = dt.getUTCDay(); // 0=Sun, 1=Mon, ...
    const diffToMon = dow === 0 ? -6 : 1 - dow;
    return addDaysToDateStr(todayStr, diffToMon);
  }

  // ---- 計算香港時區連續打卡（Streak） ----
  function computeStreak(records) {
    const daySet = new Set();
    (records || []).forEach((r) => {
      const ds = getHkDateStr(r.timestamp);
      if (ds) daySet.add(ds);
    });
    const days = Array.from(daySet).sort();
    if (!days.length) {
      return { currentStreak: 0, bestStreak: 0, activeDays: 0, activeToday: false, lastActiveDay: '' };
    }

    let bestStreak = 1;
    let run = 1;
    for (let i = 1; i < days.length; i++) {
      if (addDaysToDateStr(days[i - 1], 1) === days[i]) {
        run += 1;
        if (run > bestStreak) bestStreak = run;
      } else {
        run = 1;
      }
    }

    const todayHk = getHkDateStr();
    const yesterdayHk = addDaysToDateStr(todayHk, -1);
    const activeToday = daySet.has(todayHk);
    let anchor = activeToday ? todayHk : daySet.has(yesterdayHk) ? yesterdayHk : '';
    let currentStreak = 0;
    while (anchor && daySet.has(anchor)) {
      currentStreak += 1;
      anchor = addDaysToDateStr(anchor, -1);
    }

    return {
      currentStreak,
      bestStreak,
      activeDays: days.length,
      activeToday,
      lastActiveDay: days[days.length - 1]
    };
  }

  // ---- 防刷分「進步幅度」計算（同篇 >= 2 場有效作答，且首次基準 >= 20%）----
  function computeImprovement(records) {
    const passageNames = {
      yueyang: '《岳陽樓記》',
      lunyu: '《論仁、論孝、論君子》',
      quanxue: '《勸學》（節錄）',
      xiaoyao: '《逍遙遊》（節錄）',
      lianpo: '《廉頗藺相如列傳》',
      chushi: '《出師表》',
      shishuo: '《師說》',
      xishan: '《始得西山宴遊記》',
      liuguo: '《六國論》',
      tangshi: '《唐詩三首》',
      cisan: '《詞三首》',
      yuwo: '《魚我所欲也》',
      cross: '跨篇 DSE 綜合大考'
    };
    const valid = (records || [])
      .filter((r) => r && r.passageId && r.passageId !== 'blitz' && r.passageId !== 'daily' && r.modeId !== 'blitz-60' && Number(r.maxScore || 0) > 0)
      .slice()
      .sort((a, b) => String(a.timestamp || '').localeCompare(String(b.timestamp || '')));

    const byPassage = new Map();
    valid.forEach((r) => {
      const pid = r.passageId;
      if (!byPassage.has(pid)) byPassage.set(pid, []);
      byPassage.get(pid).push(r);
    });

    let best = {
      hasImprovement: false,
      bestDelta: 0,
      baselineAcc: 0,
      bestAcc: 0,
      passageId: '',
      passageTitle: '',
      attemptsOnPassage: 0
    };

    byPassage.forEach((list, pid) => {
      if (list.length < 2) return;
      // 尋找首場有效基準（準確率 >= 20%，避免故意交白卷 0% 刷 +100%）
      const baseIdx = list.findIndex((r) => Number(r.accuracy || 0) >= 20);
      if (baseIdx === -1 || baseIdx >= list.length - 1) return;
      const baseAcc = Number(list[baseIdx].accuracy || 0);
      let maxLater = baseAcc;
      for (let i = baseIdx + 1; i < list.length; i++) {
        const acc = Number(list[i].accuracy || 0);
        if (acc > maxLater) maxLater = acc;
      }
      const delta = maxLater - baseAcc;
      if (delta > best.bestDelta) {
        best = {
          hasImprovement: delta > 0,
          bestDelta: delta,
          baselineAcc: baseAcc,
          bestAcc: maxLater,
          passageId: pid,
          passageTitle: list[0].passageTitle || passageNames[pid] || pid,
          attemptsOnPassage: list.length
        };
      }
    });

    return best;
  }

  // ---- 三大類榮譽徽章（共 18 枚，涵蓋實力、毅力態度、趣味彩蛋）----
  const BADGES = [
    // 一、實力成就類（6 枚）
    {
      id: 'master_yy',
      category: '實力成就',
      icon: '🏯',
      name: '洞庭霸主',
      desc: '《岳陽樓記》任何練習取得 85% 或以上',
      color: '#3730a3',
      check: (m) => m.bestByPassage.yueyang >= 85
    },
    {
      id: 'master_ly',
      category: '實力成就',
      icon: '📜',
      name: '儒門高徒',
      desc: '《論仁、論孝、論君子》任何練習取得 85% 或以上',
      color: '#047857',
      check: (m) => m.bestByPassage.lunyu >= 85
    },
    {
      id: 'master_lp',
      category: '實力成就',
      icon: '🛡️',
      name: '將相和璧',
      desc: '《廉頗藺相如列傳》任何練習取得 85% 或以上',
      color: '#b91c1c',
      check: (m) => m.bestByPassage.lianpo >= 85
    },
    {
      id: 'dual_conquer',
      category: '實力成就',
      icon: '⚔️',
      name: '雙篇制霸',
      desc: '任何兩篇已開放篇章均曾取得 80% 或以上',
      color: '#6d28d9',
      check: (m) => m.passed80Count >= 2
    },
    {
      id: 'tri_conquer',
      category: '實力成就',
      icon: '👑',
      name: '三篇稱雄',
      desc: '《岳陽樓記》、《論仁論孝》及《廉頗藺相如列傳》均取得 80% 或以上',
      color: '#b45309',
      check: (m) => m.passed80Count >= 3
    },
    {
      id: 'cross_ace',
      category: '實力成就',
      icon: '🏆',
      name: '跨篇奪星',
      desc: '「跨篇 DSE 綜合大考」或綜合小測驗取得 80% 或以上',
      color: '#9a3412',
      check: (m) => m.bestExamAcc >= 80
    },

    // 二、毅力態度類（6 枚 — 特別嘉許肯堅持、有進步的同學）
    {
      id: 'first_win',
      category: '毅力態度',
      icon: '🚀',
      name: '初試啼聲',
      desc: '完成首場練習或競技場挑戰，踏出奪星第一步',
      color: '#0f766e',
      check: (m) => m.attempts >= 1
    },
    {
      id: 'streak_3',
      category: '毅力態度',
      icon: '🔥',
      name: '拾薪為燭',
      desc: '連續打卡溫習達 3 天或以上（香港時間）',
      color: '#c2410c',
      check: (m) => m.bestStreak >= 3
    },
    {
      id: 'streak_7',
      category: '毅力態度',
      icon: '🏮',
      name: '鐵杵磨針',
      desc: '連續打卡溫習達 7 天或以上，恆心可嘉',
      color: '#991b1b',
      check: (m) => m.bestStreak >= 7
    },
    {
      id: 'diligent_5',
      category: '毅力態度',
      icon: '📚',
      name: '勤學典範',
      desc: '累計完成 5 場或以上練習／挑戰',
      color: '#1d4ed8',
      check: (m) => m.attempts >= 5
    },
    {
      id: 'never_give_up',
      category: '毅力態度',
      icon: '📈',
      name: '屢敗屢戰',
      desc: '同一篇章再次挑戰，並較首次有效成績有所進步',
      color: '#0369a1',
      check: (m) => m.improvement.hasImprovement
    },
    {
      id: 'mistake_clear',
      category: '毅力態度',
      icon: '🎯',
      name: '百錯歸零',
      desc: '於「錯題重溫冊」成功重做並消滅全部錯題',
      color: '#059669',
      check: (m) => Boolean(m.clearedMistakesAll)
    },

    // 三、趣味彩蛋類（6 枚）
    {
      id: 'perfect_score',
      category: '趣味彩蛋',
      icon: '💯',
      name: '滿分神筆',
      desc: '任何練習或模擬測試取得 100% 滿分',
      color: '#be123c',
      check: (m) => m.bestPct >= 100
    },
    {
      id: 'combo_5',
      category: '趣味彩蛋',
      icon: '☄️',
      name: '無雙連擊',
      desc: '單場達成 5 題連續答對火焰 Combo',
      color: '#ea580c',
      check: (m) => m.bestCombo >= 5
    },
    {
      id: 'blitz_6',
      category: '趣味彩蛋',
      icon: '⚡',
      name: '極速強攻',
      desc: '「60 秒極速強攻賽」單局答對 6 題或以上',
      color: '#4338ca',
      check: (m) => m.bestBlitzScore >= 6
    },
    {
      id: 'blitz_10',
      category: '趣味彩蛋',
      icon: '🌩️',
      name: '閃電十連',
      desc: '「60 秒極速強攻賽」單局答對 10 題或以上',
      color: '#7c3aed',
      check: (m) => m.bestBlitzScore >= 10
    },
    {
      id: 'match_perfect',
      category: '趣味彩蛋',
      icon: '🧩',
      name: '詞海無雙',
      desc: '詞義配對遊戲取得 100% 滿分零失誤',
      color: '#0d9488',
      check: (m) => m.hasMatchPerfect
    },
    {
      id: 'essay_master',
      category: '趣味彩蛋',
      icon: '✍️',
      name: '評鑒大師',
      desc: '長答評鑒模式取得 75%（上品）或以上',
      color: '#9333ea',
      check: (m) => m.hasEssayMaster
    }
  ];

  // ---- 6 款高中玄靛鎏金「榮譽狀」（9:16 1080×1920）----
  const CERTIFICATES = [
    {
      id: 'bronze',
      tier: '青銅級',
      icon: '🥉',
      title: '勤學青銅狀',
      subtitle: '千里之行，始於足下',
      requirement: '累積 150 積分 或 完成 2 次練習',
      praise: '踏出強攻十二篇第一步，態度認真值得嘉許！繼續加油，龍門在望！',
      palette: { bg1: '#231710', bg2: '#5c3820', accent: '#f0b878', badgeBg: '#7c4a26' },
      check: (m) => m.xp >= 150 || m.attempts >= 2
    },
    {
      id: 'silver',
      tier: '白銀級',
      icon: '🥈',
      title: '精進白銀狀',
      subtitle: '溫故知新，日就月將',
      requirement: '累積 500 積分 或 完成 5 次練習',
      praise: '溫習持之以恆，對指定篇章詞解與文意漸見純熟，認真態度令人眼前一亮！',
      palette: { bg1: '#142038', bg2: '#2d466b', accent: '#e2e8f0', badgeBg: '#475569' },
      check: (m) => m.xp >= 500 || m.attempts >= 5
    },
    {
      id: 'gold',
      tier: '黃金級',
      icon: '🥇',
      title: '卓越黃金狀',
      subtitle: '學海無涯，功不唐捐',
      requirement: '累積 1,200 積分 或 達成 2 篇 80% 以上',
      praise: '表現卓越出眾，文言語譯與篇章分析皆見真章，實乃班中 DSE 奪星楷模！',
      palette: { bg1: '#181430', bg2: '#5a3d0c', accent: '#f5c842', badgeBg: '#b45309' },
      check: (m) => m.xp >= 1200 || m.passed80Count >= 2
    },
    {
      id: 'champion',
      tier: '狀元級',
      icon: '👑',
      title: '強心狀元令',
      subtitle: '經史貫通，獨佔鰲頭',
      requirement: '累積 2,500 積分 或 三篇 80% 以上且 60 秒賽答對 8 題',
      praise: '博學篤志，貫通指定文言精髓，傲視群雄！老師以你為榮，DSE 定必金榜題名！',
      palette: { bg1: '#280a12', bg2: '#7f1d1d', accent: '#fde047', badgeBg: '#b91c1c' },
      check: (m) => m.xp >= 2500 || (m.passed80Count >= 3 && m.bestBlitzScore >= 8)
    },
    {
      id: 'blitz_star',
      tier: '極速特別狀',
      icon: '⚡',
      title: '60 秒極速達人狀',
      subtitle: '眼明手快，胸有成竹',
      requirement: '完成至少 1 次「60 秒極速強攻賽」',
      praise: '限時 60 秒內靈活應戰、思維敏捷，跨篇文言反應飛快，真係好犀利！',
      palette: { bg1: '#0c1228', bg2: '#2e2a7a', accent: '#38bdf8', badgeBg: '#4338ca' },
      check: (m) => m.blitzAttempts >= 1
    },
    {
      id: 'perseverance',
      tier: '恆心特別狀',
      icon: '🔥',
      title: '恆心進步特別狀',
      subtitle: '鍥而不捨，金石可鏤',
      requirement: '連續打卡達 3 天 或 單篇有效進步達 +20% 以上',
      praise: '貴在堅持與自我突破！每天點滴累積、越戰越勇，這份毅力比任何分數更珍貴！',
      palette: { bg1: '#112622', bg2: '#0f5e53', accent: '#6ee7b7', badgeBg: '#047857' },
      check: (m) => m.bestStreak >= 3 || m.improvement.bestDelta >= 20
    }
  ];

  function computeMetrics(studentRecords, opts) {
    const recs = Array.isArray(studentRecords) ? studentRecords : [];
    const options = opts || {};
    const xp = recs.reduce((acc, r) => acc + Number(r.pointsEarned || r.score * 10 || 0), 0);
    const bestByPassage = { yueyang: 0, lunyu: 0, quanxue: 0, xiaoyao: 0, lianpo: 0, chushi: 0, shishuo: 0, xishan: 0, liuguo: 0, tangshi: 0, cisan: 0, yuwo: 0 };
    let bestPct = 0;
    let bestCombo = 0;
    let bestBlitzScore = 0;
    let blitzAttempts = 0;
    let bestExamAcc = 0;
    let hasMatchPerfect = false;
    let hasEssayMaster = false;

    recs.forEach((r) => {
      const acc = Number(r.accuracy || 0);
      if (Number(r.maxScore || 0) > 0 && acc > bestPct) bestPct = acc;
      if (Number(r.maxStreak || 0) > bestCombo) bestCombo = Number(r.maxStreak || 0);
      if (r.passageId && Object.prototype.hasOwnProperty.call(bestByPassage, r.passageId)) {
        if (acc > bestByPassage[r.passageId]) bestByPassage[r.passageId] = acc;
      }
      if (r.modeId === 'blitz-60') {
        blitzAttempts += 1;
        if (Number(r.score || 0) > bestBlitzScore) bestBlitzScore = Number(r.score || 0);
      }
      if (r.modeId === 'cross-exam' || r.modeId === 'comprehensive') {
        if (acc > bestExamAcc) bestExamAcc = acc;
      }
      if (r.modeId === 'vocab-match' && acc >= 100) hasMatchPerfect = true;
      if (r.modeId === 'long-answer' && acc >= 75) hasEssayMaster = true;
    });

    const passed80Count = Object.values(bestByPassage).filter((v) => v >= 80).length;
    const streakInfo = computeStreak(recs);
    const improvement = computeImprovement(recs);

    return {
      xp,
      attempts: recs.length,
      bestPct,
      bestCombo,
      bestBlitzScore,
      blitzAttempts,
      bestExamAcc,
      hasMatchPerfect,
      hasEssayMaster,
      bestByPassage,
      passed80Count,
      currentStreak: streakInfo.currentStreak,
      bestStreak: streakInfo.bestStreak,
      activeDays: streakInfo.activeDays,
      activeToday: streakInfo.activeToday,
      improvement,
      clearedMistakesAll: Boolean(options.clearedMistakesAll)
    };
  }

  function evaluateHonors(studentRecords, opts) {
    const metrics = computeMetrics(studentRecords, opts);
    const badges = BADGES.map((b) => Object.assign({}, b, { unlocked: Boolean(b.check(metrics)) }));
    const certificates = CERTIFICATES.map((c) => Object.assign({}, c, { unlocked: Boolean(c.check(metrics)) }));
    return {
      metrics,
      badges,
      unlockedBadges: badges.filter((b) => b.unlocked),
      certificates,
      unlockedCertificates: certificates.filter((c) => c.unlocked)
    };
  }

  function getBadgeById(id) {
    return BADGES.find((b) => b.id === id) || null;
  }

  // ---- Canvas 共用繪圖輔助 ----
  let _cachedSealImg = null;
  function loadTeacherSealImage() {
    return new Promise((resolve) => {
      if (_cachedSealImg && _cachedSealImg.complete) return resolve(_cachedSealImg);
      if (!global.TEACHER_SEAL_DATA_URL) return resolve(null);
      const img = new Image();
      img.onload = () => {
        _cachedSealImg = img;
        resolve(img);
      };
      img.onerror = () => resolve(null);
      img.src = global.TEACHER_SEAL_DATA_URL;
    });
  }

  function roundRectPath(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function drawWrappedText(ctx, text, x, y, maxWidth, lineHeight) {
    const chars = String(text || '').split('');
    let line = '';
    let curY = y;
    for (let i = 0; i < chars.length; i++) {
      const testLine = line + chars[i];
      if (ctx.measureText(testLine).width > maxWidth && line.length > 0) {
        ctx.fillText(line, x, curY);
        line = chars[i];
        curY += lineHeight;
      } else {
        line = testLine;
      }
    }
    if (line) {
      ctx.fillText(line, x, curY);
      curY += lineHeight;
    }
    return curY;
  }

  function drawPreviewRibbon(ctx, W, text) {
    ctx.save();
    ctx.translate(W - 140, 96);
    ctx.rotate(0.28);
    ctx.fillStyle = 'rgba(245, 200, 66, 0.92)';
    roundRectPath(ctx, -120, -24, 240, 48, 12);
    ctx.fill();
    ctx.fillStyle = '#0c1228';
    ctx.font = '900 24px "Noto Sans TC", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(text || '樣式預覽', 0, 9);
    ctx.restore();
  }

  // ---- 渲染 9:16 高清榮譽狀（1080 × 1920）----
  async function renderCertificateCanvas(canvas, opts) {
    const W = 1080;
    const H = 1920;
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');
    const cert = opts.cert;
    const p = cert.palette;

    // 背景漸層
    const grad = ctx.createLinearGradient(0, 0, W, H);
    grad.addColorStop(0, p.bg1);
    grad.addColorStop(0.55, p.bg2);
    grad.addColorStop(1, p.bg1);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    // 殿堂星光光暈
    const glow = ctx.createRadialGradient(W / 2, 470, 36, W / 2, 470, 560);
    glow.addColorStop(0, 'rgba(245, 200, 66, 0.22)');
    glow.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, H);

    // 雙重鎏金邊框
    ctx.strokeStyle = p.accent;
    ctx.lineWidth = 8;
    roundRectPath(ctx, 48, 56, W - 96, H - 112, 36);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(255,255,255,0.34)';
    ctx.lineWidth = 3;
    roundRectPath(ctx, 68, 76, W - 136, H - 152, 26);
    ctx.stroke();

    // 頂部標題膠囊
    ctx.fillStyle = 'rgba(255,255,255,0.14)';
    roundRectPath(ctx, 210, 124, 660, 68, 34);
    ctx.fill();
    ctx.fillStyle = p.accent;
    ctx.font = '700 30px "Noto Sans TC", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('強心法 之 強攻十二篇 ・ HKDSE 奪星殿', W / 2, 170);

    // 主標題：榮譽狀
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 84px "Noto Serif TC", "Noto Sans TC", serif';
    ctx.fillText('榮  譽  狀', W / 2, 294);

    // 中央大圓徽章
    ctx.fillStyle = 'rgba(255,255,255,0.13)';
    ctx.beginPath();
    ctx.arc(W / 2, 430, 92, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = p.accent;
    ctx.lineWidth = 6;
    ctx.stroke();
    ctx.font = '88px "Segoe UI Emoji", "Apple Color Emoji", sans-serif';
    ctx.fillText(cert.icon, W / 2, 462);

    // 榮譽等級名稱與副題
    ctx.fillStyle = p.accent;
    ctx.font = '900 64px "Noto Serif TC", "Noto Sans TC", serif';
    ctx.fillText(cert.title, W / 2, 600);

    ctx.fillStyle = 'rgba(255,255,255,0.90)';
    ctx.font = '600 32px "Noto Sans TC", sans-serif';
    ctx.fillText(`「${cert.subtitle}」`, W / 2, 656);

    // 宣紙主卡區
    ctx.fillStyle = '#fdfbf6';
    roundRectPath(ctx, 102, 706, W - 204, 1044, 32);
    ctx.fill();
    ctx.strokeStyle = p.accent;
    ctx.lineWidth = 4;
    ctx.stroke();

    // 茲嘉許 + 學生名稱
    ctx.fillStyle = '#64748b';
    ctx.font = '600 30px "Noto Sans TC", sans-serif';
    ctx.fillText('茲嘉許', W / 2, 780);

    ctx.fillStyle = '#0c1228';
    ctx.font = '900 62px "Noto Serif TC", "Noto Sans TC", serif';
    ctx.fillText(opts.displayName || '奪星挑戰者', W / 2, 862);

    if (opts.classLabel) {
      ctx.fillStyle = '#312e81';
      ctx.font = '700 30px "Noto Sans TC", sans-serif';
      ctx.fillText(opts.classLabel, W / 2, 912);
    }

    // 分隔線
    ctx.strokeStyle = '#e5dfd1';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(176, 948);
    ctx.lineTo(W - 176, 948);
    ctx.stroke();

    // 三欄戰績卡
    const m = opts.metrics || {};
    let statItems;
    if (cert.id === 'blitz_star') {
      statItems = [
        { label: '60秒最高答對', val: `${m.bestBlitzScore || 0} 題` },
        { label: '功名總積分', val: `${m.xp || 0}` },
        { label: '已獲徽章', val: `${opts.unlockedBadgeCount || 0}/${BADGES.length}` }
      ];
    } else if (cert.id === 'perseverance') {
      statItems = [
        { label: '最長連續打卡', val: `${m.bestStreak || 0} 天` },
        { label: '最大單篇進步', val: `+${(m.improvement && m.improvement.bestDelta) || 0}%` },
        { label: '累計場次', val: `${m.attempts || 0} 場` }
      ];
    } else {
      statItems = [
        { label: '功名總積分', val: `${m.xp || 0}` },
        { label: '最高準確率', val: `${m.bestPct || 0}%` },
        { label: '已獲徽章', val: `${opts.unlockedBadgeCount || 0}/${BADGES.length}` }
      ];
    }

    const boxW = 252;
    const gap = 22;
    const startX = (W - (boxW * 3 + gap * 2)) / 2;
    statItems.forEach((st, idx) => {
      const bx = startX + idx * (boxW + gap);
      ctx.fillStyle = '#f4efe4';
      roundRectPath(ctx, bx, 980, boxW, 134, 18);
      ctx.fill();
      ctx.fillStyle = '#64748b';
      ctx.font = '600 24px "Noto Sans TC", sans-serif';
      ctx.fillText(st.label, bx + boxW / 2, 1024);
      ctx.fillStyle = '#b91c1c';
      ctx.font = '900 40px "Noto Sans TC", sans-serif';
      ctx.fillText(st.val, bx + boxW / 2, 1086);
    });

    // 老師評語
    ctx.fillStyle = '#1e293b';
    ctx.font = '600 31px "Noto Sans TC", sans-serif';
    ctx.textAlign = 'center';
    drawWrappedText(ctx, cert.praise, W / 2, 1182, 760, 48);

    // 老師手繪頭像印記區（欣賞你 WELL DONE）
    const sealImg = await loadTeacherSealImage();
    const imgSize = 316;
    const imgX = W / 2 - imgSize / 2;
    const imgY = 1326;

    ctx.save();
    ctx.fillStyle = '#ffffff';
    ctx.shadowColor = 'rgba(12,18,40,0.14)';
    ctx.shadowBlur = 18;
    roundRectPath(ctx, imgX - 14, imgY - 14, imgSize + 28, imgSize + 28, 28);
    ctx.fill();
    ctx.restore();

    ctx.strokeStyle = '#e5dcc8';
    ctx.lineWidth = 3;
    roundRectPath(ctx, imgX - 14, imgY - 14, imgSize + 28, imgSize + 28, 28);
    ctx.stroke();

    if (sealImg) {
      ctx.save();
      roundRectPath(ctx, imgX, imgY, imgSize, imgSize, 20);
      ctx.clip();
      ctx.drawImage(sealImg, imgX, imgY, imgSize, imgSize);
      ctx.restore();
    }

    // 右側傳統朱紅方印
    ctx.save();
    ctx.translate(imgX + imgSize + 40, imgY + imgSize - 58);
    ctx.rotate(-0.14);
    ctx.strokeStyle = '#b91c1c';
    ctx.fillStyle = 'rgba(185, 28, 28, 0.08)';
    ctx.lineWidth = 5;
    roundRectPath(ctx, -56, -56, 112, 112, 12);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#b91c1c';
    ctx.font = '900 30px "Noto Serif TC", serif';
    ctx.textAlign = 'center';
    ctx.fillText('師批', 0, -10);
    ctx.fillText('認證', 0, 32);
    ctx.restore();

    // 頒發日期與署名
    ctx.fillStyle = '#64748b';
    ctx.font = '600 26px "Noto Sans TC", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`頒發日期：${opts.dateStr || getHkDateStr()}　｜　Y K Cho 老師認證`, W / 2, 1712);

    // 底部 IG 標籤
    ctx.fillStyle = 'rgba(255,255,255,0.88)';
    ctx.font = '700 28px "Noto Sans TC", sans-serif';
    ctx.fillText('#強心法   #強攻十二篇   #HKDSE中文奪星', W / 2, 1818);

    if (opts.previewTag) {
      drawPreviewRibbon(ctx, W, opts.previewTag);
    }
  }

  // ---- 渲染 1:1 專屬個人榮譽徽章卡（1080 × 1080）----
  async function renderBadgeCardCanvas(canvas, opts) {
    const W = 1080;
    const H = 1080;
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');
    const b = opts.badge;

    // 玄靛鎏金背景
    const grad = ctx.createLinearGradient(0, 0, W, H);
    grad.addColorStop(0, '#0c1228');
    grad.addColorStop(0.55, '#1a2456');
    grad.addColorStop(1, '#111936');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    // 光暈
    const glow = ctx.createRadialGradient(W / 2, 330, 30, W / 2, 330, 360);
    glow.addColorStop(0, 'rgba(245, 200, 66, 0.24)');
    glow.addColorStop(1, 'rgba(245, 200, 66, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, H);

    // 外金框
    ctx.strokeStyle = '#f5c842';
    ctx.lineWidth = 8;
    roundRectPath(ctx, 42, 42, W - 84, H - 84, 34);
    ctx.stroke();

    ctx.fillStyle = '#f5c842';
    ctx.font = '700 30px "Noto Sans TC", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`強心法 之 強攻十二篇 ・ ${b.category}徽章`, W / 2, 124);

    // 中央發光大圓章
    ctx.fillStyle = b.color || '#3730a3';
    ctx.beginPath();
    ctx.arc(W / 2, 334, 140, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#fde68a';
    ctx.lineWidth = 10;
    ctx.stroke();

    ctx.font = '128px "Segoe UI Emoji", "Apple Color Emoji", sans-serif';
    ctx.fillText(b.icon, W / 2, 380);

    // 徽章名稱與條件
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 70px "Noto Serif TC", "Noto Sans TC", serif';
    ctx.fillText(`【${b.name}】`, W / 2, 570);

    ctx.fillStyle = '#e2e8f0';
    ctx.font = '600 33px "Noto Sans TC", sans-serif';
    drawWrappedText(ctx, b.desc, W / 2, 636, 820, 48);

    // 底部個人宣紙銘牌與老師手繪印記
    ctx.fillStyle = '#fdfbf6';
    roundRectPath(ctx, 92, 750, W - 184, 224, 26);
    ctx.fill();

    ctx.textAlign = 'left';
    ctx.fillStyle = '#0c1228';
    ctx.font = '900 42px "Noto Serif TC", "Noto Sans TC", serif';
    ctx.fillText(opts.displayName || '奪星挑戰者', 132, 826, 616);

    ctx.fillStyle = '#475569';
    ctx.font = '600 24px "Noto Sans TC", sans-serif';
    ctx.fillText(`${opts.classLabel ? opts.classLabel + ' ｜ ' : ''}已收集 ${opts.unlockedCount || 0} / ${BADGES.length} 枚徽章`, 132, 882, 616);

    ctx.fillStyle = '#b91c1c';
    ctx.font = '700 24px "Noto Sans TC", sans-serif';
    ctx.fillText('#強心法  #強攻十二篇  ｜ Y K Cho 老師認證', 132, 932, 616);

    const sealImg = await loadTeacherSealImage();
    if (sealImg) {
      const s = 172;
      const sx = W - 92 - s - 22;
      const sy = 776;
      ctx.save();
      roundRectPath(ctx, sx, sy, s, s, 18);
      ctx.clip();
      ctx.drawImage(sealImg, sx, sy, s, s);
      ctx.restore();
    }

    if (opts.previewTag) {
      drawPreviewRibbon(ctx, W, opts.previewTag);
    }
  }

  async function downloadOrShareCanvas(canvas, filename, shareTitle) {
    return new Promise((resolve) => {
      canvas.toBlob(async (blob) => {
        if (!blob) return resolve('error');
        const file = new File([blob], filename, { type: 'image/png' });
        if (navigator.canShare && navigator.canShare({ files: [file] })) {
          try {
            await navigator.share({
              title: shareTitle || '強心法之強攻十二篇榮譽認證',
              text: '我在「強心法 之 強攻十二篇」解鎖新榮譽！',
              files: [file]
            });
            return resolve('shared');
          } catch (err) {
            if (err && err.name === 'AbortError') return resolve('cancelled');
          }
        }
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        setTimeout(() => {
          URL.revokeObjectURL(url);
          a.remove();
        }, 400);
        resolve('downloaded');
      }, 'image/png');
    });
  }

  QXF.Honors = {
    BADGES,
    CERTIFICATES,
    getHkDateStr,
    getHkWeekStartStr,
    computeStreak,
    computeImprovement,
    computeMetrics,
    evaluateHonors,
    getBadgeById,
    renderCertificateCanvas,
    renderBadgeCardCanvas,
    downloadOrShareCanvas
  };
})(window);
