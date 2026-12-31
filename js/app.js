(function (global) {
  'use strict';

  const QXF = (global.QXF = global.QXF || {});

  const MODE_META = [
    { id: 'vocab-mc', group: '一、詞解', title: '詞解（選擇模式）', desc: '四選一精選字詞語譯，快手搶分兼連勝火焰加乘。', icon: '🎯' },
    { id: 'vocab-fill', group: '一、詞解', title: '詞解（填充模式）', desc: '輸入重點文言字詞語譯，附拆題步驟提示與即時批改。', icon: '✍️' },
    { id: 'vocab-match', group: '一、詞解', title: '詞義配對遊戲', desc: '限時左右配對文言詞句與語譯，零失誤奪「詞海無雙」勳章。', icon: '🧩' },
    { id: 'trans-mc', group: '二、句譯', title: '句譯（選擇模式）', desc: '辨別關鍵字詞陷阱，選出最貼切通順的白話語譯。', icon: '🔍' },
    { id: 'trans-fill', group: '二、句譯', title: '句譯（填充模式）', desc: '模擬 DSE 關鍵字扣分制，逐點批改句子語譯。', icon: '📝' },
    { id: 'analysis-mc', group: '三、內容分析或整理', title: '內容分析（選擇模式）', desc: '涵蓋 DSE 三項判斷（正確/錯誤/無從判斷）、複選及修辭題。', icon: '⚖️' },
    { id: 'analysis-fill', group: '三、內容分析或整理', title: '內容分析（填充模式）', desc: '原文摘錄（錯漏增字扣分）及核心寫作手法填充。', icon: '📖' },
    { id: 'analysis-table', group: '三、內容分析或整理', title: '內容整理（填表模式）', desc: 'DSE 必考對比表格題，逐格作答並逐格批改。', icon: '📊' },
    { id: 'short-answer', group: '三、內容分析或整理', title: '內容分析（短答模式）', desc: '2–4 分 DSE 文本分析問答，每輪隨機精選 4 題，附拆題提示與分點得分核對。', icon: '💡' },
    { id: 'long-answer', group: '三、內容分析或整理', title: '綜合分析與評鑑（長答模式）', desc: '4–6 分 DSE 文本論證、比較與評鑑長答，每輪隨機精選 3 題，上品可解鎖「評鑒大師」勳章。', icon: '🏆' },
    { id: 'comprehensive', group: '四、實戰挑戰', title: '本篇綜合小測驗', desc: '混合詞解、句譯、三項判斷、摘錄與短答，計時登榜！', icon: '🔥' }
  ];

  // 大池抽小量預設每局題數（0 表示全份出題；高頻客觀題庫存較大時每局精選，並優先抽錯題與未做過新題）
  const SMART_DRAW_LIMITS = {
    'vocab-mc': 8,
    'vocab-fill': 8,
    'vocab-match': 2,
    'trans-mc': 6,
    'trans-fill': 4,
    'analysis-mc': 6,
    'analysis-fill': 6,
    'analysis-table': 2,
    'short-answer': 4,
    'long-answer': 3,
    'comprehensive': 0
  };

  const state = {
    view: 'home',
    historyStack: [],
    user: null,
    selectedPassageId: null,
    hubTab: 'lessons', // lessons | leaderboard | badges | history
    lbScope: 'all', // all | class | exam | blitz | yueyang | lunyu
    quiz: null,
    blitz: null,
    studyTab: 'text', // text | flashcards | content-cards | qa-guide | glossary | diagram
    flippedCards: new Set(),
    fcFilter: 'all', // all | unmastered
    contentFcCat: 'ALL',
    qaKindFilter: 'all', // all | short | long
    qaOpenState: {},
    adminTab: 'analytics',
    teacherTab: 'records',
    teacherLbScope: 'all',
    teacherLbClass: 'ALL',
    bankPassageId: 'yueyang',
    bankModeId: 'ALL',
    bankShowAnswers: true,
    bankPastOnly: false,
    bankRevealedAns: new Set(),
    bankRevealedHint: new Set(),
    bankLoadingPid: '',
    teacherStudentPreview: false,
    asnSelectedId: '',
    asnFilterClass: 'ALL',
    asnFilterStatus: 'ALL',
    asnDraftTargetType: 'class',
    asnDraftStuClassFilter: 'ALL',
    asnDraftUnits: ['yueyang'],
    asnShowCreateForm: false,
    customMock: {
      selectedUnits: ['yueyang'],
      durationMin: 20,
      style: 'mixed', // mixed | objective
      preferPast: true
    },
    honorsFilters: {
      className: 'ALL',
      studentId: 'ALL',
      certId: 'ALL',
      status: 'ALL',
      keyword: ''
    },
    filters: {
      className: 'ALL',
      studentId: 'ALL',
      passageId: 'ALL',
      keyword: ''
    }
  };

  let timerInterval = null;
  let blitzLockTimeout = null;
  let lookupDebounceTimer = null;

  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function renderPastPaperBadge(item) {
    if (!item || !item.pastPaper) return '';
    const refTitle = item.pastPaperRef ? `（${item.pastPaperRef}）` : '';
    return `<span class="badge-dse-past" title="香港中學文憑考試歷屆真題${escapeHtml(refTitle)}">🏛️ 歷屆試題 ${escapeHtml(item.pastPaper)}</span>`;
  }

  function getPassagePastPaperQuestions(passage) {
    if (!passage || !passage.questions) return [];
    const seenIds = new Set();
    const out = [];
    MODE_META.forEach((m) => {
      const list = passage.questions[m.id] || [];
      list.forEach((q) => {
        if (!q || !q.pastPaper) return;
        // 專屬「歷屆 DSE 真題特訓」保留原汁原味考題，跳過由同題改編而成的選擇版以避免同一字詞重覆出現
        if (q.pastPaperRef && String(q.pastPaperRef).includes('改編選擇')) return;
        if (q.id && seenIds.has(q.id)) return;
        if (q.id) seenIds.add(q.id);
        out.push(Object.assign({}, q, { _modeId: m.id, _passageId: passage.id, _passageTitle: passage.title }));
      });
    });
    // 按年份由新至舊排列（如 2026 → 2024 → ... → 2018）
    return out.sort((a, b) => String(b.pastPaper || '').localeCompare(String(a.pastPaper || '')));
  }

  function formatDuration(sec) {
    const s = Math.max(0, Number(sec || 0));
    const m = Math.floor(s / 60);
    const rem = s % 60;
    return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
  }

  function toast(msg) {
    const container = document.getElementById('toastContainer');
    const el = document.createElement('div');
    el.className = 'toast';
    el.textContent = msg;
    container.appendChild(el);
    setTimeout(() => el.remove(), 3200);
  }

  function openModal(title, bodyHtml) {
    document.getElementById('modalTitle').textContent = title;
    document.getElementById('modalBody').innerHTML = bodyHtml;
    document.getElementById('modalBackdrop').classList.remove('hidden');
  }

  function closeModal() {
    document.getElementById('modalBackdrop').classList.add('hidden');
  }

  // ---- 過關金箔彩帶慶祝動畫 ----
  function launchConfetti() {
    const canvas = document.getElementById('confettiCanvas');
    if (!canvas) return;
    canvas.classList.remove('hidden');
    const ctx = canvas.getContext('2d');
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    const colors = ['#f5c842', '#d97706', '#4338ca', '#10b981', '#e11d48', '#fde68a'];
    const particles = Array.from({ length: 95 }, () => ({
      x: Math.random() * canvas.width,
      y: -20 - Math.random() * 140,
      w: 7 + Math.random() * 6,
      h: 4 + Math.random() * 5,
      vx: (Math.random() - 0.5) * 4.2,
      vy: 3.2 + Math.random() * 4.2,
      rot: Math.random() * Math.PI * 2,
      vrot: (Math.random() - 0.5) * 0.22,
      color: colors[Math.floor(Math.random() * colors.length)]
    }));
    let frames = 0;
    function tick() {
      frames += 1;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      particles.forEach((p) => {
        p.x += p.vx;
        p.y += p.vy;
        p.rot += p.vrot;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        ctx.restore();
      });
      if (frames < 115) {
        requestAnimationFrame(tick);
      } else {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        canvas.classList.add('hidden');
      }
    }
    requestAnimationFrame(tick);
  }

  function stopTimers() {
    if (timerInterval) {
      clearInterval(timerInterval);
      timerInterval = null;
    }
    if (blitzLockTimeout) {
      clearTimeout(blitzLockTimeout);
      blitzLockTimeout = null;
    }
    if (QXF.Recite && QXF.Recite.stopVoice) {
      QXF.Recite.stopVoice();
    }
  }

  function navigate(view, pushHistory = true) {
    stopTimers();
    if (pushHistory && state.view && state.view !== view) {
      state.historyStack.push(state.view);
    }
    state.view = view;
    render();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function goBack() {
    stopTimers();
    const prev = state.historyStack.pop();
    if (prev) {
      state.view = prev;
      render();
    } else {
      navigate('home', false);
    }
  }

  function updateTopbar() {
    const topbar = document.getElementById('topbar');
    const backBtn = document.getElementById('btnNavBack');
    const homeBtn = document.getElementById('btnNavHome');
    const rankPill = document.getElementById('userRankPill');
    const userPill = document.getElementById('userBadgePill');
    const syncBtn = document.getElementById('btnTopSync');

    if (state.view === 'home') {
      topbar.classList.add('hidden');
      return;
    }
    topbar.classList.remove('hidden');
    backBtn.classList.remove('hidden');
    homeBtn.classList.remove('hidden');

    if (QXF.Storage.getSettings().syncEndpoint) {
      syncBtn.classList.remove('hidden');
      syncBtn.title = state.user && (state.user.role === 'admin' || state.user.role === 'teacher')
        ? '立即刷新最新學生名單、登入狀況與成績數據'
        : '重新整理最新去識別化金榜';
    } else {
      syncBtn.classList.add('hidden');
    }

    if (state.user) {
      userPill.classList.remove('hidden');
      if (state.user.role === 'student') {
        const myKey = QXF.Storage.getStudentKey(state.user);
        const eqId = QXF.Storage.getEquippedBadgeId(myKey);
        const eqBadge = eqId && QXF.Honors ? QXF.Honors.getBadgeById(eqId) : null;
        const eqTag = eqBadge ? `【${eqBadge.icon}${eqBadge.name}】` : '';
        const isVip = QXF.Storage.isVipClass && QXF.Storage.isVipClass(state.user.className);
        userPill.textContent = `${isVip ? '🌟' : '🎓'} ${state.user.className}(${state.user.classNo}) ${state.user.fullName}${eqTag}`;
        const recs = QXF.Storage.getStudentRecords(state.user);
        const xp = recs.reduce((s, r) => s + Number(r.pointsEarned || 0), 0);
        const rankInfo = QXF.Storage.getRankInfo(xp);
        rankPill.textContent = `${rankInfo.current.icon} ${rankInfo.current.title}`;
        rankPill.classList.remove('hidden');
      } else if (state.user.role === 'guest') {
        userPill.textContent = '🧭 訪客';
        rankPill.classList.add('hidden');
      } else if (state.user.role === 'guest_student') {
        userPill.textContent = '🎟️ 體驗學生（全站版）';
        rankPill.classList.add('hidden');
      } else if (state.user.role === 'guest_teacher') {
        userPill.textContent = state.teacherStudentPreview ? '🎭 友校老師（學生視角）' : '🏫 友校老師（體驗版）';
        rankPill.classList.add('hidden');
      } else if (state.user.role === 'admin') {
        userPill.textContent = state.teacherStudentPreview ? '🎭 超級管理員（學生試玩）' : '👑 超級管理員 Y K Cho';
        rankPill.classList.add('hidden');
      } else if (state.user.role === 'teacher') {
        userPill.textContent = state.teacherStudentPreview ? `🎭 ${state.user.name || '老師'}（學生試玩）` : `👩‍🏫 ${state.user.name || '一般老師'}`;
        rankPill.classList.add('hidden');
      }
    } else {
      userPill.classList.add('hidden');
      rankPill.classList.add('hidden');
    }
  }

  function getSelectableExamUnits() {
    const activePassages = (QXF.CONFIG.PASSAGES || []).filter((p) => p.active);
    const subMap = QXF.CONFIG.PASSAGE_SUBTOPICS || {};
    const units = [];
    activePassages.forEach((p) => {
      if (Array.isArray(subMap[p.id]) && subMap[p.id].length) {
        subMap[p.id].forEach((sub) => {
          units.push({
            unitId: sub.id,
            passageId: p.id,
            subKey: sub.subKey,
            label: sub.label,
            icon: sub.icon || '📜',
            parentTitle: sub.groupTitle || p.title,
            isSubtopic: true
          });
        });
      } else {
        const icon = p.id === 'yueyang' ? '🏯' : p.id === 'quanxue' ? '📘' : p.id === 'xiaoyao' ? '🕊️' : p.id === 'lianpo' ? '🛡️' : p.id === 'chushi' ? '⚔️' : p.id === 'shishuo' ? '🎓' : p.id === 'xishan' ? '⛰️' : p.id === 'liuguo' ? '🏛️' : p.id === 'tangshi' ? '🏔️' : p.id === 'cisan' ? '🌊' : p.id === 'yuwo' ? '🐟' : '📖';
        units.push({
          unitId: p.id,
          passageId: p.id,
          subKey: '',
          label: p.title,
          icon,
          parentTitle: p.author || '',
          isSubtopic: false
        });
      }
    });
    return units;
  }

  function getQuestionSubtopics(passageId, q) {
    if (!q) return [];
    if (q.subtopic) return Array.isArray(q.subtopic) ? q.subtopic : [String(q.subtopic)];
    const subText = [
      q.prompt || '',
      q.modelAnswer || '',
      q.explanation || '',
      q.learningPoint || '',
      Array.isArray(q.options) ? q.options.join(' ') : '',
      Array.isArray(q.subItems) ? q.subItems.map((it) => it.text || '').join(' ') : '',
      Array.isArray(q.pairs) ? q.pairs.map((p) => `${p.left || ''} ${p.right || ''}`).join(' ') : ''
    ].join(' ');

    if (passageId === 'lunyu') {
      const cleanText = subText.replace(/《?論仁[、,，\s]*論孝[、,，\s]*論君子》?/g, '');
      const hits = [];
      const renRe = /《論仁》|論仁篇|論仁字詞|不仁者|久處約|久「處」約|長處樂|仁者安仁|知者利仁|富與貴|貧與賤|去仁|惡乎成名|終食之間|造次|顛沛|志士仁人|求生以害仁|殺身以成仁|顏淵|克己復禮|天下歸仁|非禮勿視|回雖不敏|請事斯語|為仁由己/;
      const xiaoRe = /《論孝》|論孝章|論孝篇|論孝字詞|孟懿子|孟孫|樊遲|無違|生事之以禮|生，事之以禮|死葬之以禮|祭之以禮|子游|能養|能「養」|犬馬|不敬|幾諫|見志不從|又敬不違|勞而不怨|父母之年|一則以喜|一則以懼|孝者|事父母|善事父母|不違|問孝|關於「孝」/;
      const junziRe = /《論君子》|論君子篇|論君子字詞|「論君子」|君子不重|主忠信|無友不如己|勿憚改|勿「憚」改|坦蕩蕩|長戚戚|司馬牛|不憂不懼|內省不疚|斯謂之君子|成人之美|不成人之惡|恥其言|義以為質|義以為「質」|禮以行之|孫以出之|信以成之|君子病無能|君子「病」無能|不病人之不己知|求諸己|求諸人|君子和小人|君子與小人/;
      if (renRe.test(cleanText)) hits.push('ren');
      if (xiaoRe.test(cleanText)) hits.push('xiao');
      if (junziRe.test(cleanText)) hits.push('junzi');
      return hits;
    }
    if (passageId === 'tangshi') {
      const hits = [];
      if (/山居秋暝|王維|空山新雨|明月松間|竹喧歸浣女/.test(subText)) hits.push('shanju');
      if (/月下獨酌|李白|花間一壺酒|舉杯邀明月|永結無情遊/.test(subText)) hits.push('yuexia');
      if (/登樓|杜甫|花近高樓|錦江春色|北極朝廷|日暮聊為梁甫吟/.test(subText)) hits.push('denglou');
      return hits;
    }
    if (passageId === 'cisan') {
      const hits = [];
      if (/念奴嬌|赤壁懷古|蘇軾|大江東去|周瑜|公瑾|一尊還酹江月/.test(subText)) hits.push('niannujiao');
      if (/聲聲慢|李清照|尋尋覓覓|乍暖還寒|乍煖還寒|梧桐更兼細雨/.test(subText)) hits.push('shengshengman');
      if (/青玉案|元夕|辛棄疾|東風夜放花千樹|眾裏尋他千百度|燈火闌珊/.test(subText)) hits.push('qingyuan');
      return hits;
    }
    return [];
  }

  function startQuizTimer() {
    stopTimers();
    timerInterval = setInterval(() => {
      if (!state.quiz || state.quiz.finished) return;
      state.quiz.elapsedSec = Math.floor((Date.now() - state.quiz.startedAt) / 1000);
      const el = document.getElementById('quizTimerDisplay');
      if (state.quiz.timeLimitSec > 0) {
        const remain = Math.max(0, state.quiz.timeLimitSec - state.quiz.elapsedSec);
        state.quiz.timeRemainingSec = remain;
        if (el) {
          el.textContent = `⏳ 剩餘 ${formatDuration(remain)}`;
          el.classList.toggle('timer-urgent-pill', remain <= 120);
        }
        if (remain <= 0) {
          finishQuizSession(true);
        }
      } else if (el) {
        el.textContent = `⏱ ${formatDuration(state.quiz.elapsedSec)}`;
      }
    }, 1000);
  }

  function getPassageQuestionCount(passageId) {
    const p = QXF.DATA[passageId];
    if (!p || !p.questions) return 0;
    return Object.values(p.questions).reduce((sum, arr) => sum + (Array.isArray(arr) ? arr.length : 0), 0);
  }

  // =========================================================================
  // 主渲染路由
  // =========================================================================
  function render() {
    updateTopbar();
    const root = document.getElementById('appRoot');
    switch (state.view) {
      case 'home': renderHome(root); break;
      case 'student-login': renderStudentLogin(root); break;
      case 'guest-pass-login': renderGuestPassLogin(root); break;
      case 'guest-teacher-hub': renderGuestTeacherHub(root); break;
      case 'teacher-role': renderTeacherRole(root); break;
      case 'passage-select': renderStudentHub(root); break;
      case 'custom-mock-setup': renderCustomMockSetup(root); break;
      case 'passage-hub': renderPassageHub(root); break;
      case 'study-tool': renderStudyTool(root); break;
      case 'recite-hub':
        if (QXF.Recite) QXF.Recite.renderHub(root, state.selectedPassageId, getReciteHelpers());
        break;
      case 'recite-play':
        if (QXF.Recite) QXF.Recite.renderPlay(root, getReciteHelpers());
        break;
      case 'quiz': renderQuiz(root); break;
      case 'blitz': renderBlitz(root); break;
      case 'quiz-summary': renderQuizSummary(root); break;
      case 'general-teacher': renderGeneralTeacher(root); break;
      case 'super-admin': renderSuperAdmin(root); break;
      default: renderHome(root);
    }
  }

  function getReciteHelpers() {
    return {
      navigate,
      toast,
      getUser: () => state.user,
      showSummary: (quizObj) => {
        state.quiz = quizObj;
        const acc = (quizObj.summaryStats && quizObj.summaryStats.accuracy) || 0;
        const nb = (quizObj.summaryStats && quizObj.summaryStats.newBadges) || [];
        const nc = (quizObj.summaryStats && quizObj.summaryStats.newCerts) || [];
        const lu = quizObj.summaryStats && quizObj.summaryStats.leveledUp;
        if (acc >= 80 || nb.length > 0 || nc.length > 0 || lu) launchConfetti();
        navigate('quiz-summary', false);
      }
    };
  }

  // =========================================================================
  // 第一層：玄靛鎏金首頁殿堂（仿「強攻初一中史上考」雙主卡＋底部老師管理後台排位）
  // =========================================================================
  function renderHome(root) {
    const activePassages = (QXF.CONFIG.PASSAGES || []).filter((p) => p.active);
    const APP_VERSION = 'ver 37';
    root.innerHTML = `
      <div class="home-wrap">
        <section class="home-hero">
          <div class="crest-large crest-img-wrap"><img src="icons/crest-kui-gold.png?v=37" alt="魁" class="crest-kui-img" /></div>
          <div class="home-kicker">⚔️ HKDSE 中國語文科卷一甲部 ・ 龍門金榜奪星殿</div>
          <h1 class="home-title">強心法 <span class="accent">之</span> 強攻十二篇</h1>
          <p class="home-creator">創建者：Y K Cho <span style="opacity:0.78;font-weight:600;margin-left:6px;">・ ${APP_VERSION}</span></p>

          <div class="home-intro">
            <p>🎯 <strong>設計宗旨：</strong>專為香港高中同學打造的十二篇全齊跨平台溫習殿堂！內設<strong>「六合一精讀溫習工具箱」</strong>（文白對照、文章結構圖、互動字詞及內容翻卡、短長答三層溫習指引），並緊貼 2018–2026 年 HKDSE 考評局擬題模式，結合<strong>詞解、句譯、三項判斷、填表、短長答實戰、原文背誦默寫（單字拼句・逐格默）、自訂限時模擬卷</strong>及<strong>60 秒極速強攻賽</strong>，溫習與操練一應俱全。</p>
            <p>👑 <strong>使用方法：</strong>先點擊下方「學生登入」或「訪客試玩」進入殿堂；每完成挑戰即可累積功名積分、衝擊<strong>龍門金榜</strong>、解鎖 6 款師批認證<strong>個人榮譽狀</strong>及 ${(QXF.Honors ? QXF.Honors.BADGES : QXF.CONFIG.BADGES).length} 枚<strong>專屬個人榮譽徽章</strong>！</p>
          </div>

          <div class="role-grid-two">
            <button type="button" class="role-card-lg student" id="btnRoleStudent">
              <span class="role-icon">🎓</span>
              <span class="role-name">學生登入</span>
              <span class="role-hint">選班別與學號（私隱遮罩保護）＋輸入專屬數字密碼<br/>解鎖全部 ${activePassages.length} 篇完整題庫・背誦默寫・領榮譽狀・爭龍門金榜</span>
              <span class="role-cta-pill student">進入奪星殿堂 ➔</span>
            </button>

            <button type="button" class="role-card-lg guest" id="btnRoleGuest">
              <span class="role-icon">🧭</span>
              <span class="role-name">訪客試玩</span>
              <span class="role-hint">免填個人資料・一鍵立即體驗<br/>任試已開放 ${activePassages.length} 篇精選題、背默示範、60 秒快答與榮譽狀預覽（不入榜）</span>
              <span class="role-cta-pill guest">立即免費體驗 ➔</span>
            </button>
          </div>

          <div class="home-teacher-footer" style="display:flex;justify-content:center;align-items:center;gap:12px;flex-wrap:wrap;">
            <button type="button" class="btn-teacher-pill" id="btnRoleGuestPass" style="border-color:rgba(245,200,66,0.65);color:#fde68a;">
              🎟️ VIP 體驗通行碼登入
            </button>
            <button type="button" class="btn-teacher-pill" id="btnRoleTeacher">
              🔒 老師管理後台
            </button>
          </div>
        </section>
      </div>
    `;

    document.getElementById('btnRoleStudent').onclick = () => navigate('student-login');
    document.getElementById('btnRoleGuestPass').onclick = () => navigate('guest-pass-login');
    document.getElementById('btnRoleTeacher').onclick = () => navigate('teacher-role');
    document.getElementById('btnRoleGuest').onclick = () => {
      QXF.Storage.clearSession();
      state.teacherStudentPreview = false;
      state.user = {
        role: 'guest',
        id: 'guest-local',
        fullName: '訪客',
        year: '-',
        className: '訪客',
        classNo: '-'
      };
      state.hubTab = 'lessons';
      toast('歡迎訪客！你可自由體驗精選示範題、60 秒極速賽，並預覽各款榮譽狀及個人徽章設計。');
      QXF.Storage.fetchPublicLeaderboards().then(() => { if (state.view === 'passage-select') render(); });
      navigate('passage-select');
    };
  }

  // =========================================================================
  // 第二層（限時體驗通行碼）：自動識別「學生體驗碼」或「友校老師體驗碼」
  // =========================================================================
  function renderGuestPassLogin(root) {
    root.innerHTML = `
      <div class="card" style="max-width:580px;margin:10px auto 0;border-top:5px solid var(--gold);">
        <span class="badge badge-gold mb-1">🎟️ 限時體驗通行碼專區（親友子女／友校老師）</span>
        <h2 class="text-serif" style="margin:6px 0 6px;color:var(--indigo-900);">輸入體驗通行碼，解鎖全套十二篇體驗</h2>
        <p class="text-muted" style="margin-top:0;font-size:0.9rem;">
          系統會按由管理員（Y K Cho）提供的通行碼自動識別體驗身份，全程不寫入校內成績紀錄，亦完全隔離本校師生私隱資料：
        </p>
        <div class="grid-2 mb-3" style="gap:10px;">
          <div class="card-subtle" style="padding:12px;">
            <strong style="color:var(--indigo-900);">🎓 學生體驗碼</strong>
            <div class="text-muted mt-1" style="font-size:0.82rem;">完整試用全套 12 篇高配題庫、六合一精讀翻卡、背默、自訂限時模擬卷及 60 秒極速賽（不計分・不入本校金榜）。</div>
          </div>
          <div class="card-subtle" style="padding:12px;">
            <strong style="color:var(--indigo-900);">🏫 友校老師體驗碼</strong>
            <div class="text-muted mt-1" style="font-size:0.82rem;">專供友校同工觀摩：開放「📚 全套 12 篇題庫總覽與答案（含 A／H 鍵）」及「🎭 學生視角全站體驗」（零本校學生資料）。</div>
          </div>
        </div>

        <div class="form-group">
          <label class="form-label" for="guestPassCodeInput">請輸入體驗通行碼（不分大小寫）</label>
          <input class="input" id="guestPassCodeInput" type="text" autocomplete="off" placeholder="例如：FRIEND2026 或 SHARE2026" style="font-size:1.05rem;letter-spacing:1px;text-transform:uppercase;" />
        </div>
        <div id="guestPassMsg" class="mt-2"></div>

        <div class="flex-between mt-3">
          <button type="button" class="btn btn-outline" id="btnGuestPassBack">← 返回首頁</button>
          <button type="button" class="btn btn-gold" id="btnGuestPassSubmit">🎟️ 驗證並進入全站體驗 ➔</button>
        </div>
      </div>
    `;

    const inputEl = document.getElementById('guestPassCodeInput');
    const msgEl = document.getElementById('guestPassMsg');
    const submitBtn = document.getElementById('btnGuestPassSubmit');

    document.getElementById('btnGuestPassBack').onclick = () => navigate('home', false);

    const doLogin = async () => {
      const code = (inputEl.value || '').trim();
      if (!code) {
        msgEl.innerHTML = `<div class="feedback-card low">請輸入由管理員提供的體驗通行碼。</div>`;
        return;
      }
      submitBtn.disabled = true;
      submitBtn.textContent = '⏳ 正在驗證通行碼……';
      msgEl.innerHTML = '';
      const res = await QXF.Storage.guestPassLogin(code);
      submitBtn.disabled = false;
      submitBtn.textContent = '🎟️ 驗證並進入全站體驗 ➔';

      if (!res || !res.ok) {
        msgEl.innerHTML = `<div class="feedback-card low">⚠️ ${escapeHtml((res && res.error) || '體驗通行碼驗證失敗。')}</div>`;
        return;
      }

      state.user = res.user;
      state.teacherStudentPreview = false;
      if (res.user.role === 'guest_teacher') {
        state.bankPassageId = state.bankPassageId || 'yueyang';
        state.bankModeId = 'ALL';
        state.bankPastOnly = false;
        toast('🏫 歡迎友校老師！您已進入唯讀觀摩專區（全套 12 篇題庫＋學生視角體驗）。');
        navigate('guest-teacher-hub');
      } else {
        state.hubTab = 'lessons';
        toast('🎟️ 體驗通行碼驗證成功！已解鎖全套 12 篇完整題庫與精讀（不寫入雲端紀錄）。');
        navigate('passage-select');
      }
    };

    submitBtn.onclick = doLogin;
    inputEl.onkeydown = (e) => { if (e.key === 'Enter') doLogin(); };
    setTimeout(() => inputEl.focus(), 60);
  }

  // =========================================================================
  // 第三層（友校老師體驗專區）：全套 12 篇題庫總覽＋一鍵學生視角體驗（零本校學生私隱）
  // =========================================================================
  function renderGuestTeacherHub(root) {
    const user = state.user || { role: 'guest_teacher', name: '友校老師（體驗版）', expiresDate: '' };
    root.innerHTML = `
      <div class="card mb-3" style="border-top:5px solid #0284c7;">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px;flex-wrap:wrap;">
          <div style="min-width:240px;flex:1;">
            <div class="flex-gap mb-1" style="gap:6px;">
              <span class="badge badge-indigo">🏫 友校老師體驗專區（唯讀觀摩版）</span>
              ${user.expiresDate ? `<span class="badge badge-gold">⏳ 通行碼有效期至：${escapeHtml(user.expiresDate)}</span>` : `<span class="badge badge-jade">✨ 通行碼生效中</span>`}
            </div>
            <h2 class="text-serif" style="margin:6px 0 4px;color:var(--indigo-900);">歡迎友校同工蒞臨觀摩！</h2>
            <p class="text-muted" style="margin:0;">
              您可檢視全部 <strong>12 篇高配題庫與參考答案</strong>（含課堂提問 <strong>A／H</strong> 鍵及六合一精讀寶典），亦可一鍵切換至 <strong>「學生視角全站體驗」</strong> 試玩所有闖關、背默與限時模擬卷。為保障本校私隱，學生名單、成績紀錄與實名金榜均已自動隔離。
            </p>
          </div>
          <div style="display:flex;flex-direction:column;align-items:flex-end;gap:6px;flex-shrink:0;">
            <button type="button" class="btn btn-gold" id="btnGuestTeacherPreviewStudent" style="white-space:nowrap;font-weight:800;">🎭 學生視角全站體驗（不計分）➔</button>
          </div>
        </div>

        <div class="mt-3">
          ${renderTeacherBankPaneHtml()}
        </div>
      </div>
    `;

    const prevBtn = document.getElementById('btnGuestTeacherPreviewStudent');
    if (prevBtn) {
      prevBtn.onclick = () => {
        state.teacherStudentPreview = true;
        state.hubTab = 'lessons';
        toast('🎭 已切換至「學生視角全站體驗」（全套 12 篇開放・不計分・不入榜）。');
        navigate('passage-select');
      };
    }
    bindTeacherBankEvents(root, () => renderGuestTeacherHub(root));
  }

  // =========================================================================
  // 第二層（學生）：後端查遮罩名（如 XX心）+ 後端三校密碼驗證（10 分鐘 10 次頻率限制）+ 6 小時 Token 載入題庫
  // =========================================================================
  function renderStudentLogin(root) {
    const meta = QXF.Storage.getPublicMeta();
    const years = (meta && meta.years && meta.years.length) ? meta.years : QXF.CONFIG.DEFAULT_YEARS;
    const classes = (meta && meta.classes && meta.classes.length) ? meta.classes : QXF.CONFIG.DEFAULT_CLASSES;

    root.innerHTML = `
      <div class="card" style="max-width:600px;margin:10px auto 0;">
        <span class="badge badge-jade mb-1">🔒 學生身份安全核實（第二層）</span>
        <h2 class="text-serif" style="margin:6px 0 4px;color:var(--indigo-900);">同學你好！請登入奪星殿堂</h2>
        <p class="text-muted" style="margin-top:0;">點選就讀年份、班別並輸入學號（班號），系統僅顯示遮罩姓名保障私隱；通過後端密碼驗證後即獲 6 小時專屬通行證並載入完整題庫（自動識別本校 5 位／WSC 6 位／QOS 4 位數字密碼）。</p>

        <div class="tabs" style="margin-top:14px;">
          <button type="button" class="tab-btn active" id="tabLoginClass">以年份・班別・學號登入</button>
          <button type="button" class="tab-btn" id="tabLoginEmail">以學生電郵登入</button>
        </div>

        <div id="paneLoginClass">
          <div class="grid-3" style="gap:10px;">
            <div class="form-group">
              <label class="form-label" for="stuYear">就讀年份</label>
              <select class="select" id="stuYear">
                ${years.map((y) => `<option value="${escapeHtml(y)}">${escapeHtml(y)}</option>`).join('')}
              </select>
            </div>
            <div class="form-group">
              <label class="form-label" for="stuClass">班別</label>
              <select class="select" id="stuClass">
                ${classes.map((c) => `<option value="${escapeHtml(c)}" ${c === '4T' ? 'selected' : ''}>${c === 'VIP' ? '🌟 VIP' : escapeHtml(c)}</option>`).join('')}
              </select>
            </div>
            <div class="form-group">
              <label class="form-label" for="stuNo">學號（班號）</label>
              <input class="input" id="stuNo" type="number" min="1" max="50" placeholder="例如：1" />
            </div>
          </div>

          <div class="card-subtle" id="stuLookupBox" style="margin:8px 0 14px;">
            <span class="text-muted">請輸入學號（班號），系統將向後端查詢你的遮罩姓名（如 XX心）以供核對……</span>
          </div>

          <div id="stuPinWrap" class="hidden" style="margin-bottom:14px;">
            <label class="form-label" id="stuPinLabel" for="stuPinInput">請輸入 5 位數字密碼 *</label>
            <div style="display:grid;grid-template-columns:minmax(140px,190px) 1fr;gap:10px;align-items:center;margin-top:6px;">
              <input class="input" id="stuPinInput" type="password" inputmode="numeric" maxlength="5" autocomplete="off" placeholder="5 位數字密碼" style="letter-spacing:0.2em;font-weight:800;text-align:center;" />
              <div id="stuPinHint" style="font-size:0.84rem;color:var(--ink-secondary);background:#fffbeb;border:1.5px solid #fcd34d;border-radius:10px;padding:8px 10px;line-height:1.45;">
                💡 <strong>密碼提示：</strong>為學校電郵中「入學年份」後的 <strong>5 位數字</strong>（例如：<code>s202312345@hm……</code>，密碼即為 <strong>12345</strong>）。
              </div>
            </div>
            <div id="stuPinError" style="color:var(--cinnabar);font-size:0.85rem;margin-top:6px;font-weight:700;"></div>
          </div>

          <button type="button" class="btn btn-gold" id="btnStudentConfirm" style="width:100%;font-size:1rem;" disabled>🚀 驗證密碼並載入完整題庫 ➔</button>

          <div class="card-subtle mt-3" style="font-size:0.84rem;">
            <strong>🔒 私隱保護說明：</strong> 登入前只顯示遮罩姓名，密碼核對全程於安全後端執行（10 分鐘內最多嘗試 10 次），絕不在瀏覽器存放同學名單。
          </div>
        </div>

        <div id="paneLoginEmail" class="hidden">
          <div class="form-group">
            <label class="form-label" for="stuEmailInput">學生學校電郵</label>
            <input class="input" id="stuEmailInput" type="email" placeholder="例如：s202312345@hm…… / s231234@wsc....... / s20211234@qos......." />
          </div>
          <div class="form-group">
            <label class="form-label" id="stuEmailPinLabel" for="stuEmailPinInput">專屬數字密碼（本校 5 位／WSC 6 位／QOS 4 位）</label>
            <div style="display:grid;grid-template-columns:minmax(140px,190px) 1fr;gap:10px;align-items:center;">
              <input class="input" id="stuEmailPinInput" type="password" inputmode="numeric" maxlength="6" autocomplete="off" placeholder="輸入數字密碼" style="letter-spacing:0.2em;font-weight:800;text-align:center;" />
              <div id="stuEmailPinHint" style="font-size:0.84rem;color:var(--ink-secondary);background:#fffbeb;border:1.5px solid #fcd34d;border-radius:10px;padding:8px 10px;line-height:1.45;">
                💡 <strong>密碼提示：</strong>本校同學為入學年份後 <strong>5 位數字</strong>（如 <code>12345</code>）；<strong>WSC 同學</strong>為 <code>@</code> 前全部 <strong>6 位數字</strong>（如 <code>s231234@wsc.......</code> → <strong>231234</strong>）；<strong>QOS 同學</strong>為入學年份後 <strong>4 位數字</strong>（如 <code>s20211234@qos.......</code> → <strong>1234</strong>）。
              </div>
            </div>
            <div id="stuEmailPinError" style="color:var(--cinnabar);font-size:0.85rem;margin-top:6px;font-weight:700;"></div>
          </div>
          <button type="button" class="btn btn-gold" id="btnStudentEmailLogin" style="width:100%;">驗證密碼並載入完整題庫</button>
        </div>
      </div>
    `;

    const tabClass = document.getElementById('tabLoginClass');
    const tabEmail = document.getElementById('tabLoginEmail');
    const paneClass = document.getElementById('paneLoginClass');
    const paneEmail = document.getElementById('paneLoginEmail');

    tabClass.onclick = () => {
      tabClass.classList.add('active'); tabEmail.classList.remove('active');
      paneClass.classList.remove('hidden'); paneEmail.classList.add('hidden');
    };
    tabEmail.onclick = () => {
      tabEmail.classList.add('active'); tabClass.classList.remove('active');
      paneEmail.classList.remove('hidden'); paneClass.classList.add('hidden');
    };

    const yearEl = document.getElementById('stuYear');
    const classEl = document.getElementById('stuClass');
    const noEl = document.getElementById('stuNo');
    const lookupBox = document.getElementById('stuLookupBox');
    const pinWrap = document.getElementById('stuPinWrap');
    const pinLabel = document.getElementById('stuPinLabel');
    const pinInput = document.getElementById('stuPinInput');
    const pinHint = document.getElementById('stuPinHint');
    const pinError = document.getElementById('stuPinError');
    const confirmBtn = document.getElementById('btnStudentConfirm');
    let lookupSeq = 0;
    let foundRemote = false;
    let currentPinMaxLen = 5;

    function applyPinUiByScheme(scheme) {
      if (scheme === 'wsc') {
        currentPinMaxLen = 6;
        pinInput.maxLength = 6;
        pinInput.placeholder = '6 位數字密碼';
        pinLabel.textContent = '請輸入 6 位數字密碼（WSC 學生）*';
        pinHint.innerHTML = '💡 <strong>WSC 學生密碼提示：</strong>為學校電郵 <code>@</code> 前的<strong>全部 6 位數字</strong>（例如：<code>s231234@wsc.......</code>，密碼即為 <strong>231234</strong>）。';
      } else if (scheme === 'qos') {
        currentPinMaxLen = 4;
        pinInput.maxLength = 4;
        pinInput.placeholder = '4 位數字密碼';
        pinLabel.textContent = '請輸入 4 位數字密碼（QOS 學生）*';
        pinHint.innerHTML = '💡 <strong>QOS 學生密碼提示：</strong>為學校電郵中「入學年份」後的 <strong>4 位數字</strong>（例如：<code>s20211234@qos.......</code>，密碼即為 <strong>1234</strong>）。';
      } else {
        currentPinMaxLen = 5;
        pinInput.maxLength = 5;
        pinInput.placeholder = '5 位數字密碼';
        pinLabel.textContent = '請輸入 5 位數字密碼 *';
        pinHint.innerHTML = '💡 <strong>密碼提示：</strong>為學校電郵中「入學年份」後的 <strong>5 位數字</strong>（例如：<code>s202312345@hm……</code>，密碼即為 <strong>12345</strong>）。';
      }
      pinInput.value = pinInput.value.replace(/\D/g, '').slice(0, currentPinMaxLen);
    }

    function checkMatch() {
      const noVal = noEl.value.trim();
      pinError.textContent = '';
      applyPinUiByScheme(QXF.Storage.getStudentPinScheme(classEl.value));
      if (lookupDebounceTimer) clearTimeout(lookupDebounceTimer);
      if (!noVal) {
        foundRemote = false;
        lookupBox.innerHTML = `<span class="text-muted">請輸入學號（班號），系統將向後端查詢你的遮罩姓名（如 XX心）以供核對……</span>`;
        pinWrap.classList.add('hidden');
        pinInput.value = '';
        confirmBtn.disabled = true;
        return;
      }
      lookupBox.innerHTML = `<span class="text-muted">🔍 正在向安全後端核對班別及學號……</span>`;
      const mySeq = ++lookupSeq;
      lookupDebounceTimer = setTimeout(async () => {
        const res = await QXF.Storage.lookupStudentRemote(yearEl.value, classEl.value, noVal);
        if (mySeq !== lookupSeq) return;
        if (res && res.ok && res.found) {
          foundRemote = true;
          applyPinUiByScheme(res.pinScheme || QXF.Storage.getStudentPinScheme(classEl.value));
          lookupBox.innerHTML = `
            <div style="color:#065f46;font-weight:800;font-size:1.02rem;">
              🔒 遮罩姓名核對：<strong>${escapeHtml(res.maskedName)}</strong> 同學（${escapeHtml(yearEl.value)} ${escapeHtml(classEl.value)} 班 ${escapeHtml(noVal)} 號）
            </div>
          `;
          pinWrap.classList.remove('hidden');
          confirmBtn.disabled = false;
        } else if (res && res.ok && !res.found) {
          foundRemote = false;
          lookupBox.innerHTML = `
            <div style="color:var(--cinnabar);font-weight:700;">
              ⚠️ 未在名單找到「${escapeHtml(yearEl.value)} ${escapeHtml(classEl.value)} 班 ${escapeHtml(noVal)} 號」，請核對資料或通知老師登記。
            </div>
          `;
          pinWrap.classList.add('hidden');
          pinInput.value = '';
          confirmBtn.disabled = true;
        } else {
          foundRemote = false;
          lookupBox.innerHTML = `
            <div style="color:var(--cinnabar);font-weight:700;">
              ⚠️ ${escapeHtml((res && res.error) || '暫時未能連接安全後端，請稍後再試。')}
            </div>
          `;
          pinWrap.classList.add('hidden');
          confirmBtn.disabled = true;
        }
      }, 260);
    }

    async function submitClassLogin() {
      if (!foundRemote) return;
      const pinVal = pinInput.value.trim();
      if (pinVal.length !== currentPinMaxLen) {
        pinError.textContent = `❌ 請輸入 ${currentPinMaxLen} 位數字密碼。`;
        pinInput.focus();
        return;
      }
      confirmBtn.disabled = true;
      confirmBtn.textContent = '🔐 正在驗證密碼並載入完整題庫……';
      pinError.textContent = '';
      const res = await QXF.Storage.studentLogin(yearEl.value, classEl.value, noEl.value.trim(), pinVal);
      if (!res.ok) {
        confirmBtn.disabled = false;
        confirmBtn.textContent = '🚀 驗證密碼並載入完整題庫 ➔';
        pinError.textContent = '❌ ' + (res.error || '密碼驗證失敗。');
        toast(res.error || '密碼驗證失敗。');
        pinInput.focus();
        return;
      }
      state.user = res.user;
      state.hubTab = 'lessons';
      if (res.bankLoaded) {
        toast(`✅ 驗證成功！歡迎回到奪星殿堂，${res.user.fullName}同學！（完整題庫已安全載入）`);
      } else {
        toast(`歡迎回來，${res.user.fullName}同學！（${res.bankError || '暫以示範題庫運作'}）`);
      }
      navigate('passage-select');
    }

    yearEl.onchange = checkMatch;
    classEl.onchange = checkMatch;
    noEl.oninput = checkMatch;
    pinInput.oninput = () => {
      pinInput.value = pinInput.value.replace(/\D/g, '').slice(0, currentPinMaxLen);
      pinError.textContent = '';
    };
    pinInput.onkeydown = (e) => { if (e.key === 'Enter') submitClassLogin(); };
    confirmBtn.onclick = submitClassLogin;

    const emailInp = document.getElementById('stuEmailInput');
    const emailPinInp = document.getElementById('stuEmailPinInput');
    const emailPinLbl = document.getElementById('stuEmailPinLabel');
    const emailPinHint = document.getElementById('stuEmailPinHint');
    const emailPinErr = document.getElementById('stuEmailPinError');
    const emailLoginBtn = document.getElementById('btnStudentEmailLogin');
    let emailPinMaxLen = 6;
    const updateEmailPinHint = () => {
      const val = emailInp.value.trim();
      emailPinErr.textContent = '';
      if (!val) {
        emailPinMaxLen = 6;
        emailPinInp.maxLength = 6;
        emailPinLbl.textContent = '專屬數字密碼（本校 5 位／WSC 6 位／QOS 4 位）';
        emailPinHint.innerHTML = '💡 <strong>密碼提示：</strong>本校同學為入學年份後 <strong>5 位數字</strong>（如 <code>12345</code>）；<strong>WSC 同學</strong>為 <code>@</code> 前全部 <strong>6 位數字</strong>（如 <code>s231234@wsc.......</code> → <strong>231234</strong>）；<strong>QOS 同學</strong>為入學年份後 <strong>4 位數字</strong>（如 <code>s20211234@qos.......</code> → <strong>1234</strong>）。';
      } else {
        const scheme = QXF.Storage.getStudentPinScheme('', val);
        if (scheme === 'wsc') {
          emailPinMaxLen = 6;
          emailPinInp.maxLength = 6;
          emailPinInp.placeholder = '6 位數字密碼';
          emailPinLbl.textContent = '請輸入 6 位數字密碼（WSC 學生）';
          emailPinHint.innerHTML = '💡 <strong>WSC 學生密碼提示：</strong>請輸入電郵 <code>@</code> 前的<strong>全部 6 位數字</strong>（例如 <code>s231234@wsc.......</code> → <strong>231234</strong>）。';
        } else if (scheme === 'qos') {
          emailPinMaxLen = 4;
          emailPinInp.maxLength = 4;
          emailPinInp.placeholder = '4 位數字密碼';
          emailPinLbl.textContent = '請輸入 4 位數字密碼（QOS 學生）';
          emailPinHint.innerHTML = '💡 <strong>QOS 學生密碼提示：</strong>請輸入電郵中「入學年份」後的 <strong>4 位數字</strong>（例如 <code>s20211234@qos.......</code> → <strong>1234</strong>）。';
        } else {
          emailPinMaxLen = 5;
          emailPinInp.maxLength = 5;
          emailPinInp.placeholder = '5 位數字密碼';
          emailPinLbl.textContent = '請輸入 5 位數字密碼';
          emailPinHint.innerHTML = '💡 <strong>密碼提示：</strong>電郵中「入學年份」後的 <strong>5 位數字</strong>（如 <code>s202312345@hm……</code> → <strong>12345</strong>）。';
        }
      }
      emailPinInp.value = emailPinInp.value.replace(/\D/g, '').slice(0, emailPinMaxLen);
    };
    emailInp.oninput = updateEmailPinHint;
    emailPinInp.oninput = () => {
      emailPinInp.value = emailPinInp.value.replace(/\D/g, '').slice(0, emailPinMaxLen);
      emailPinErr.textContent = '';
    };

    emailLoginBtn.onclick = async () => {
      const em = emailInp.value.trim();
      const pinVal = emailPinInp.value.trim();
      if (!em || !em.includes('@')) { emailPinErr.textContent = '❌ 請輸入有效的學校電郵。'; return; }
      emailLoginBtn.disabled = true;
      emailLoginBtn.textContent = '🔐 正在驗證並載入完整題庫……';
      const res = await QXF.Storage.studentEmailLogin(em, pinVal);
      if (!res.ok) {
        emailLoginBtn.disabled = false;
        emailLoginBtn.textContent = '驗證密碼並載入完整題庫';
        emailPinErr.textContent = '❌ ' + (res.error || '驗證失敗。');
        toast(res.error || '驗證失敗。');
        return;
      }
      state.user = res.user;
      state.hubTab = 'lessons';
      toast(`✅ 驗證成功！歡迎回來，${res.user.fullName}同學！`);
      navigate('passage-select');
    };
  }

  // =========================================================================
  // 第二層（老師）：超級管理員（強制後端密碼）vs 一般老師（後端驗證電郵，零公開電郵）
  // =========================================================================
  function renderTeacherRole(root) {
    root.innerHTML = `
      <div class="card" style="max-width:740px;margin:10px auto 0;">
        <span class="badge badge-indigo mb-1">🔒 老師安全專區（第二層）</span>
        <h2 class="text-serif" style="margin:6px 0 8px;color:var(--indigo-900);">請選擇老師權限類別並完成驗證</h2>
        <p class="text-muted">為保障師生私隱，所有老師電郵與超級管理員密碼均存於安全雲端後端，前端零明文展示；通過驗證後將獲發 6 小時專屬管理通行證。</p>

        <div class="grid-2 mt-3">
          <div class="card-subtle" style="border:2px solid var(--gold);display:flex;flex-direction:column;justify-content:space-between;">
            <div>
              <h3 class="text-serif" style="margin:0 0 6px;color:var(--indigo-900);">👑 超級管理員</h3>
              <p class="text-muted" style="margin:0 0 12px;">
                完整權限：檢視全級成績及真實姓名、一鍵清除不當暱稱、審查及刪除「⚠️ 疑異常」紀錄、管理學生與老師名單及匯出報告。
              </p>
              <div class="form-group">
                <label class="form-label" for="adminPinInput">超級管理員密碼（強制後端驗證）*</label>
                <input class="input" id="adminPinInput" type="password" autocomplete="off" placeholder="請輸入超級管理員密碼" />
              </div>
            </div>
            <button type="button" class="btn btn-gold" id="btnEnterSuperAdmin">🔐 驗證並進入超級管理後台 ➔</button>
          </div>

          <div class="card-subtle" style="border:2px solid var(--indigo);display:flex;flex-direction:column;justify-content:space-between;">
            <div>
              <h3 class="text-serif" style="margin:0 0 6px;color:var(--indigo-900);">📘 一般老師（Viewer 權限）</h3>
              <p class="text-muted" style="margin:0 0 12px;">
                於超級管理員事先登記後，準確輸入已登記之學校電郵並輸入管理員提供之密碼完成雙重驗證，即可檢視學生真實姓名與表現、題庫答案及管理紀錄。
              </p>
              <div class="form-group">
                <label class="form-label" for="genTeacherEmail">已登記之老師電郵 *</label>
                <input class="input" id="genTeacherEmail" type="email" autocomplete="off" placeholder="請輸入已登記之老師電郵" />
                <div id="genTeacherEmailStatus" class="text-muted" style="font-size:0.84rem;margin-top:6px;min-height:1.2em;"></div>
              </div>
              <div class="form-group hidden" id="genTeacherPinBox">
                <div id="genTeacherPinPrompt" style="background:#eff6ff;border:1.5px solid #93c5fd;color:#1e40af;border-radius:10px;padding:8px 11px;font-size:0.88rem;font-weight:700;margin-bottom:8px;">
                  🔐 提示：請輸入由管理員提供的密碼
                </div>
                <label class="form-label" for="genTeacherPin">一般老師登入密碼（強制後端驗證）*</label>
                <input class="input" id="genTeacherPin" type="password" inputmode="numeric" autocomplete="off" placeholder="請輸入由管理員提供的密碼" />
              </div>
              <div id="genTeacherError" style="color:#b91c1c;font-size:0.85rem;font-weight:600;margin-bottom:8px;min-height:1.1em;"></div>
            </div>
            <button type="button" class="btn btn-primary" id="btnEnterGeneralTeacher">🔍 核對老師電郵 ➔</button>
          </div>
        </div>
      </div>
    `;

    const adminPinEl = document.getElementById('adminPinInput');
    const btnAdmin = document.getElementById('btnEnterSuperAdmin');
    const doAdminLogin = async () => {
      const pin = (adminPinEl.value || '').trim();
      if (!pin) { toast('請輸入超級管理員密碼！'); adminPinEl.focus(); return; }
      btnAdmin.disabled = true;
      btnAdmin.textContent = '🔐 後端驗證中……';
      const res = await QXF.Storage.adminLogin(pin);
      if (!res.ok) {
        btnAdmin.disabled = false;
        btnAdmin.textContent = '🔐 驗證並進入超級管理後台 ➔';
        toast(res.error || '超級管理員密碼不正確。');
        adminPinEl.focus();
        return;
      }
      state.user = res.user;
      toast('✅ 超級管理員驗證成功！');
      navigate('super-admin');
    };
    btnAdmin.onclick = doAdminLogin;
    adminPinEl.onkeydown = (e) => { if (e.key === 'Enter') doAdminLogin(); };

    const tchEmailEl = document.getElementById('genTeacherEmail');
    const tchEmailStatusEl = document.getElementById('genTeacherEmailStatus');
    const tchPinBoxEl = document.getElementById('genTeacherPinBox');
    const tchPinPromptEl = document.getElementById('genTeacherPinPrompt');
    const tchPinEl = document.getElementById('genTeacherPin');
    const tchErrEl = document.getElementById('genTeacherError');
    const btnTch = document.getElementById('btnEnterGeneralTeacher');

    let verifiedTeacherEmail = '';
    let lookupTimer = null;
    let lookupSeq = 0;

    const resetTeacherPinStep = () => {
      verifiedTeacherEmail = '';
      tchPinBoxEl.classList.add('hidden');
      tchPinEl.value = '';
      btnTch.textContent = '🔍 核對老師電郵 ➔';
    };

    const isLikelyEmail = (val) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(val);

    const verifyTeacherEmail = async (focusPinOnSuccess) => {
      const email = (tchEmailEl.value || '').trim().toLowerCase();
      tchErrEl.textContent = '';
      if (!email || !email.includes('@')) {
        if (focusPinOnSuccess) {
          tchErrEl.textContent = '❌ 請輸入有效的已登記老師電郵。';
          tchEmailEl.focus();
        }
        return false;
      }
      if (verifiedTeacherEmail && verifiedTeacherEmail === email) {
        if (focusPinOnSuccess) tchPinEl.focus();
        return true;
      }
      const seq = ++lookupSeq;
      tchEmailStatusEl.style.color = 'var(--ink-secondary)';
      tchEmailStatusEl.textContent = '🔎 正在核對老師電郵……';
      if (focusPinOnSuccess) {
        btnTch.disabled = true;
        btnTch.textContent = '🔎 核對老師電郵中……';
      }
      const res = await QXF.Storage.lookupTeacherRemote(email);
      if (seq !== lookupSeq) return false;
      if (focusPinOnSuccess) btnTch.disabled = false;

      if (res && res.authExpired) {
        resetTeacherPinStep();
        tchEmailStatusEl.textContent = '';
        tchErrEl.textContent = '⚠️ 雲端後端（Apps Script）尚未更新至 v13（老師密碼驗證版），請超級管理員先部署新版 Code.gs。';
        return false;
      }
      if (!res || !res.ok) {
        resetTeacherPinStep();
        tchEmailStatusEl.textContent = '';
        tchErrEl.textContent = '❌ ' + ((res && res.error) || '無法核對老師電郵，請稍後再試。');
        return false;
      }
      if (!res.found) {
        resetTeacherPinStep();
        tchEmailStatusEl.textContent = '';
        tchErrEl.textContent = '❌ 未找到此老師登記資料，請核對電郵或先請超級管理員登記。';
        return false;
      }

      verifiedTeacherEmail = email;
      const hintText = (res.promptHint && String(res.promptHint).trim()) || '提示：請輸入由管理員提供的密碼';
      tchEmailStatusEl.style.color = '#15803d';
      tchEmailStatusEl.textContent = '✅ 已核對老師電郵';
      tchPinPromptEl.textContent = '🔐 ' + hintText;
      tchPinBoxEl.classList.remove('hidden');
      btnTch.textContent = '🔐 驗證密碼並以一般老師進入 ➔';
      if (focusPinOnSuccess) tchPinEl.focus();
      return true;
    };

    tchEmailEl.oninput = () => {
      const val = (tchEmailEl.value || '').trim().toLowerCase();
      tchErrEl.textContent = '';
      if (val !== verifiedTeacherEmail) {
        resetTeacherPinStep();
        tchEmailStatusEl.textContent = '';
      }
      if (lookupTimer) clearTimeout(lookupTimer);
      if (isLikelyEmail(val)) {
        lookupTimer = setTimeout(() => { verifyTeacherEmail(false); }, 450);
      }
    };

    tchEmailEl.onblur = () => {
      const val = (tchEmailEl.value || '').trim().toLowerCase();
      if (lookupTimer) { clearTimeout(lookupTimer); lookupTimer = null; }
      if (isLikelyEmail(val) && val !== verifiedTeacherEmail) {
        verifyTeacherEmail(false);
      }
    };

    tchPinEl.oninput = () => { tchErrEl.textContent = ''; };

    const doTeacherLogin = async () => {
      const email = (tchEmailEl.value || '').trim().toLowerCase();
      tchErrEl.textContent = '';
      if (!email || !email.includes('@')) {
        tchErrEl.textContent = '❌ 請輸入有效的已登記老師電郵。';
        tchEmailEl.focus();
        return;
      }
      if (verifiedTeacherEmail !== email) {
        await verifyTeacherEmail(true);
        return;
      }
      const pin = (tchPinEl.value || '').trim();
      if (!pin) {
        tchErrEl.textContent = '提示：請輸入由管理員提供的密碼';
        tchPinEl.focus();
        return;
      }
      btnTch.disabled = true;
      btnTch.textContent = '🔐 後端雙重驗證中……';
      const res = await QXF.Storage.teacherLogin(email, pin);
      if (!res.ok) {
        btnTch.disabled = false;
        btnTch.textContent = '🔐 驗證密碼並以一般老師進入 ➔';
        tchErrEl.textContent = '❌ ' + (res.error || '電郵或密碼不正確。');
        toast(res.error || '電郵或密碼不正確。');
        tchPinEl.focus();
        return;
      }
      state.user = res.user;
      toast(`✅ 驗證成功！歡迎，${res.user.name}！`);
      navigate('general-teacher');
    };
    btnTch.onclick = doTeacherLogin;
    tchEmailEl.onkeydown = (e) => { if (e.key === 'Enter') doTeacherLogin(); };
    tchPinEl.onkeydown = (e) => { if (e.key === 'Enter') doTeacherLogin(); };
  }

  // =========================================================================
  // 第二層（學生／訪客大廳）：功名段位橫幅 + 三大競技場 + 十二篇 + 多維金榜 + 榮譽狀＆徽章殿堂 + 錯題重溫冊
  // =========================================================================
  function renderStudentHub(root) {
    const user = state.user || { role: 'guest', fullName: '訪客' };
    const isRealStudent = user.role === 'student';
    const isDemoGuest = user.role === 'guest';
    const isPassStudent = user.role === 'guest_student';
    const isTeacherPreview = user.role === 'admin' || user.role === 'teacher' || user.role === 'guest_teacher';
    const isUnrecorded = !isRealStudent;
    const hasFullBank = !isDemoGuest && QXF.Storage.isTokenValid();
    const isVipStudent = isRealStudent && QXF.Storage.isVipClass && QXF.Storage.isVipClass(user.className);
    const settings = QXF.Storage.getSettings();
    const myRecords = isUnrecorded ? [] : QXF.Storage.getStudentRecords(user);
    const lbAll = QXF.Storage.getLeaderboard('all');
    const myKey = isUnrecorded ? '' : QXF.Storage.getStudentKey(user);
    const myAnonId = isUnrecorded ? '' : (user.anonId || '');
    const myRankIdx = (!isVipStudent && myAnonId) ? lbAll.findIndex((x) => x.anonId === myAnonId) : -1;
    const blitzTodayCount = isUnrecorded ? 0 : QXF.Storage.getBlitzTodayCount();
    const myXp = myRecords.reduce((s, r) => s + Number(r.pointsEarned || 0), 0);
    const rankInfo = QXF.Storage.getRankInfo(myXp);
    const honorsData = QXF.Honors
      ? QXF.Honors.evaluateHonors(myRecords, { clearedMistakesAll: myKey ? QXF.Storage.hasClearedAllMistakes(myKey) : false })
      : { metrics: { xp: myXp, currentStreak: 0, bestStreak: 0, improvement: { bestDelta: 0 } }, badges: [], unlockedBadges: [], certificates: [], unlockedCertificates: [] };
    const myBadges = honorsData.badges;
    const unlockedCount = honorsData.unlockedBadges.length;
    const unlockedCertCount = honorsData.unlockedCertificates.length;
    const equippedBadgeId = myKey ? QXF.Storage.getEquippedBadgeId(myKey) : '';
    const equippedBadge = equippedBadgeId ? myBadges.find((b) => b.id === equippedBadgeId && b.unlocked) || null : null;
    const myMistakes = QXF.Storage.getMistakes(user);
    const dailyDone = QXF.Storage.hasCompletedDailyToday(user);
    const todayHk = QXF.Honors ? QXF.Honors.getHkDateStr() : new Date().toISOString().slice(0, 10);
    const myAssignments = isUnrecorded
      ? []
      : QXF.Storage.getMyAssignments().filter((a) => a.status !== 'closed' || myRecords.some((r) => r.assignmentId === a.id));

    const bestAccFor = (pid) => {
      const sub = myRecords.filter((r) => r.passageId === pid);
      return sub.length ? Math.max(...sub.map((r) => Number(r.accuracy || 0))) : null;
    };

    const renderStudentAssignmentsBannerHtml = () => {
      if (isUnrecorded || !myAssignments.length) return '';
      const toDaysDiff = (dueStr) => {
        if (!dueStr) return 999;
        const t0 = new Date(todayHk + 'T00:00:00+08:00').getTime();
        const t1 = new Date(dueStr + 'T00:00:00+08:00').getTime();
        return Math.round((t1 - t0) / 86400000);
      };
      return `
        <section class="card mb-3 asn-student-box">
          <div class="flex-between mb-2">
            <div>
              <span class="badge badge-crimson">📌 老師指派限期測驗</span>
              <h3 class="text-serif" style="margin:5px 0 2px;color:var(--indigo-900);font-size:1.18rem;">你的專屬限期測驗任務（共 ${myAssignments.length} 項）</h3>
            </div>
            <button type="button" class="btn btn-outline btn-sm" id="btnRefreshMyAsns">🔄 重新整理任務</button>
          </div>
          <div class="asn-stu-grid">
            ${myAssignments.map((asn) => {
              const tries = myRecords.filter((r) => r.assignmentId === asn.id).sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp));
              const done = tries.length > 0;
              const bestRec = done ? tries.reduce((b, r) => (Number(r.score || 0) > Number(b.score || 0) ? r : b), tries[0]) : null;
              const chosenRec = done ? (asn.scoringRule === 'first' ? tries[0] : bestRec) : null;
              const daysLeft = toDaysDiff(asn.dueDate);
              const isClosed = asn.status === 'closed';
              const reachedCap = asn.maxAttempts > 0 && tries.length >= asn.maxAttempts;
              const duePill = isClosed
                ? `<span class="badge badge-muted">🔒 已停止收卷</span>`
                : daysLeft < 0
                  ? `<span class="badge badge-crimson">⏰ 已逾期 ${Math.abs(daysLeft)} 天</span>`
                  : daysLeft === 0
                    ? `<span class="badge badge-crimson">⚡ 今日截止</span>`
                    : `<span class="badge badge-gold">🔥 尚餘 ${daysLeft} 天（${escapeHtml(asn.dueDate)} 截止）</span>`;
              return `
                <article class="asn-stu-card ${done ? 'is-done' : ''}">
                  <div>
                    <div class="flex-between mb-1" style="gap:6px;">
                      <span class="badge ${done ? 'badge-jade' : 'badge-indigo'}">${done ? `✅ 已完成（${tries.length} 次）` : '⏳ 尚未完成'}</span>
                      ${duePill}
                    </div>
                    <h4 class="text-serif" style="margin:4px 0;color:var(--indigo-900);font-size:1.05rem;">${escapeHtml(asn.title)}</h4>
                    <div class="text-muted" style="font-size:0.82rem;">
                      範圍：${escapeHtml(asn.passageTitle)} ・ ${escapeHtml(asn.modeTitle)}（${asn.questionCount > 0 ? `${asn.questionCount} 題` : '全部題目'}${asn.timeLimitMin > 0 ? `・⏱️ 限時 ${asn.timeLimitMin} 分鐘` : ''}）${asn.pastOnly ? '・🏛️ 歷屆真題' : ''}<br />
                      派發老師：${escapeHtml(asn.createdBy || '老師')} ｜ ${asn.drawMode === 'random' ? '🎲 隨機抽題' : '🔒 全班同卷'} ｜ ${asn.maxAttempts > 0 ? `限考 ${asn.maxAttempts} 次` : '不限次數'}（${asn.scoringRule === 'first' ? '採計首考分' : '採計最高分'}）
                    </div>
                    ${done && chosenRec ? `
                      <div class="mt-2" style="font-size:0.86rem;color:#065f46;font-weight:700;">
                        📊 已記錄成績：${chosenRec.score} / ${chosenRec.maxScore} 分（準確率 ${chosenRec.accuracy}%）
                      </div>
                    ` : ''}
                  </div>
                  <div class="mt-2">
                    ${isClosed
                      ? `<button type="button" class="btn btn-outline btn-sm" style="width:100%;" disabled>🔒 本次測驗已結束收卷</button>`
                      : reachedCap
                        ? `<button type="button" class="btn btn-outline btn-sm" style="width:100%;" disabled>✅ 已交卷（已達 ${asn.maxAttempts} 次上限）</button>`
                        : `<button type="button" class="btn ${done ? 'btn-outline' : 'btn-primary'} btn-sm btn-start-asn" data-asn-id="${escapeHtml(asn.id)}" style="width:100%;">${done ? '🔄 再考一次（刷新最高分）' : '📝 立即開始老師指派測驗 ➔'}</button>`
                    }
                  </div>
                </article>
              `;
            }).join('')}
          </div>
        </section>
      `;
    };

    let tabBody = '';

    if (state.hubTab === 'lessons') {
      const passages = QXF.CONFIG.PASSAGES.filter((p) => p.active || settings.showLockedPassages);
      tabBody = `
        ${renderStudentAssignmentsBannerHtml()}
        <div class="arena-grid">
          <div class="arena-card exam">
            <div>
              <h2>🏆 跨篇 DSE 綜合大考</h2>
              <p>隨機跨篇抽取已開放 ${(QXF.CONFIG.PASSAGES || []).filter((p) => p.active).length} 篇指定篇章 10 題（含歷屆 DSE 跨篇真題・詞解・句譯・三項判斷・摘錄・短答），全面洗牌實戰！</p>
              <div class="arena-pill-row">
                <span class="arena-pill">📝 跨篇 10 題</span>
                <span class="arena-pill">👑 1.25× 功名積分</span>
                <span class="arena-pill">🏅 可奪「跨篇奪星」</span>
              </div>
            </div>
            <button type="button" class="btn btn-gold" id="btnStartCrossExam">立即挑戰跨篇 DSE 大考 ➔</button>
          </div>

          <div class="arena-card blitz">
            <div>
              <h2>⚡ 60 秒極速強攻賽</h2>
              <p>高燃快節奏街機挑戰！設有<strong>護榜防盲撳機制</strong>：0.8 秒讀題鎖、答錯鎖 2.5 秒並扣 3 秒、三面軍令（錯 3 題收兵），準確率 ≥ 70% 且答對 ≥ 3 題即計分入榜！</p>
              <div class="arena-pill-row">
                <span class="arena-pill">⏱️ 60 秒・🚩 三面軍令</span>
                <span class="arena-pill">🛡️ ≥70% 且 ≥3 題入榜</span>
                <span class="arena-pill">📅 ${isTeacherPreview ? '教師全站試玩（不計分）' : isPassStudent ? '體驗通行碼試玩（不計分）' : isDemoGuest ? '訪客精選試玩' : `今日戰功場次 ${Math.min(blitzTodayCount, 3)} / 3`}</span>
              </div>
            </div>
            <button type="button" class="btn btn-primary" id="btnStartBlitz" style="background:#0c1228;color:#f5c842;">⚡ 馬上開打 60 秒極速賽 ➔</button>
          </div>

          <div class="arena-card daily">
            <div>
              <h2>🎯 今日強心 5 題</h2>
              <p>每日限定跨篇快閃任務！花 2 分鐘完成今日精選 5 題，首勝額外領取 <strong>+50 打卡積分</strong>並延續<strong>連續打卡 Streak</strong>！</p>
              <div class="arena-pill-row">
                <span class="arena-pill">📅 ${escapeHtml(todayHk)}</span>
                <span class="arena-pill">${dailyDone ? '✅ 今日已打卡領獎' : '🎁 首勝 +50 XP'}</span>
              </div>
            </div>
            <button type="button" class="btn btn-gold" id="btnStartDaily">${dailyDone ? '🔄 重溫今日 5 題' : '🎯 領取今日強心任務 ➔'}</button>
          </div>
        </div>

        <section class="custom-mock-banner mb-3">
          <div class="flex-between" style="gap:14px;">
            <div>
              <div class="flex-gap mb-1" style="gap:6px;">
                <span class="badge badge-gold">⏱️ 自訂操卷新功能</span>
                <span class="badge-dse-past">🔥 最高 1.8× 重賞積分</span>
              </div>
              <h3 class="text-serif" style="margin:4px 0;color:#fff;font-size:1.22rem;">⏱️ 自訂 DSE 限時模擬卷（自由組卷・計時重賞）</h3>
              <p style="margin:0;color:rgba(255,255,255,0.88);font-size:0.86rem;">
                自由挑選 <strong>1 至多篇</strong>指定篇章（<strong>《論仁／論孝／論君子》及《唐詩三首》、《詞三首》均已獨立分首拆分可單選／複選</strong>），自設 <strong>15／20／30／45 分鐘</strong>實戰倒數時限；時限越長、題量越豐，達標（≥65%）即獲高達 <strong>1.8× 倍率 ＋ 80 XP 完卷重賞</strong>！
              </p>
            </div>
            <button type="button" class="btn btn-gold" id="btnOpenCustomMock" style="white-space:nowrap;">⏱️ 立即自訂組卷 ➔</button>
          </div>
        </section>

        <h3 class="text-serif mb-2" style="color:var(--indigo-900);font-size:1.18rem;">📚 HKDSE 十二篇指定文言篇章（先看精讀翻卡，再闖關奪榮譽狀）</h3>
        <div class="grid-3">
          ${passages.slice().sort((a, b) => Number(Boolean(b.active)) - Number(Boolean(a.active)) || a.order - b.order).map((p) => {
            const qCount = p.active ? getPassageQuestionCount(p.id) : 0;
            const best = p.active ? bestAccFor(p.id) : null;
            const icon = p.id === 'yueyang' ? '🏯' : p.id === 'lunyu' ? '📜' : p.id === 'quanxue' ? '📘' : p.id === 'xiaoyao' ? '🕊️' : p.id === 'lianpo' ? '🛡️' : p.id === 'chushi' ? '⚔️' : p.id === 'shishuo' ? '🎓' : p.id === 'xishan' ? '⛰️' : p.id === 'liuguo' ? '🏛️' : p.id === 'tangshi' ? '🏔️' : p.id === 'cisan' ? '🌊' : p.id === 'yuwo' ? '🐟' : '🔒';
            const topColor = p.id === 'yueyang' ? '#4338ca' : p.id === 'lunyu' ? '#059669' : p.id === 'quanxue' ? '#d97706' : p.id === 'xiaoyao' ? '#0284c7' : p.id === 'lianpo' ? '#b91c1c' : p.id === 'chushi' ? '#b45309' : p.id === 'shishuo' ? '#7c3aed' : p.id === 'xishan' ? '#0f766e' : p.id === 'liuguo' ? '#991b1b' : p.id === 'tangshi' ? '#15803d' : p.id === 'cisan' ? '#be185d' : p.id === 'yuwo' ? '#0d9488' : '#94a3b8';
            return `
              <article class="passage-card ${p.active ? 'active' : 'locked'}" style="${p.active ? `border-top-color:${topColor};` : ''}">
                <div>
                  <div class="flex-between mb-1">
                    <span class="badge ${p.active ? 'badge-indigo' : 'badge-muted'}">第 ${p.order} 篇・${escapeHtml(p.dynasty)}</span>
                    <span style="font-size:1.45rem;">${icon}</span>
                  </div>
                  <h3 class="passage-title">${escapeHtml(p.title)}</h3>
                  <div class="text-muted" style="font-size:0.84rem;margin:2px 0 8px;">作者／出處：${escapeHtml(p.author)}</div>
                  ${p.summary ? `<p style="font-size:0.86rem;color:var(--ink-secondary);margin:0;">${escapeHtml(p.summary)}</p>` : `<p class="text-muted" style="font-size:0.84rem;margin:0;">篇章題庫與互動遊戲正在建構中，敬請期待。</p>`}
                </div>
                <div>
                  ${p.active ? `
                    <div class="passage-best-bar mb-2">
                      <span>${hasFullBank && !QXF.Storage.isPassageFullLoaded(p.id) ? '📝 完整題庫（點選即載）' : `📝 題庫：${qCount} 題`}</span>
                      <span style="color:${best !== null && best >= 85 ? 'var(--jade)' : 'var(--indigo-700)'};">
                        ${isUnrecorded ? (hasFullBank ? '全站試玩（不計分）' : '精選示範') : best !== null ? `最高紀錄：${best}% ${best >= 85 ? '🏅' : ''}` : '尚未挑戰'}
                      </span>
                    </div>
                    <div class="grid-3" style="gap:6px;">
                      <button type="button" class="btn btn-outline btn-sm open-study-btn" data-id="${escapeHtml(p.id)}" style="padding:7px 6px;font-size:0.82rem;">📖 精讀</button>
                      <button type="button" class="btn btn-gold btn-sm open-recite-btn" data-id="${escapeHtml(p.id)}" style="padding:7px 6px;font-size:0.82rem;">✍️ 背默</button>
                      <button type="button" class="btn btn-primary btn-sm open-passage-btn" data-id="${escapeHtml(p.id)}" style="padding:7px 6px;font-size:0.82rem;">🎮 闖關</button>
                    </div>
                  ` : `<button type="button" class="btn btn-outline btn-sm" style="width:100%;" disabled>建構中</button>`}
                </div>
              </article>
            `;
          }).join('')}
        </div>
      `;
    } else if (state.hubTab === 'leaderboard') {
      tabBody = renderLeaderboardTabHtml(user, myAnonId, isUnrecorded);
    } else if (state.hubTab === 'badges') {
      tabBody = renderHonorsHallHtml(user, myKey, honorsData, equippedBadgeId, isUnrecorded);
    } else if (state.hubTab === 'mistakes') {
      tabBody = renderMistakesTabHtml(myMistakes, isUnrecorded);
    } else {
      tabBody = `
        <div class="card">
          <h3 class="text-serif mb-2" style="margin-top:0;color:var(--indigo-900);font-size:1.22rem;">📊 我的戰績與溫習紀錄（共 ${myRecords.length} 場）</h3>
          ${myRecords.length === 0 ? `<p class="text-muted" style="text-align:center;padding:24px 0;">尚未有挑戰紀錄，立即開打「60 秒極速強攻賽」或挑選篇章闖關吧！</p>` : `
            <div class="table-wrap">
              <table class="data-table">
                <thead><tr><th>時間</th><th>篇章／項目</th><th>模式</th><th>得分</th><th>準確率</th><th>最高連勝</th><th>用時</th><th>積分</th></tr></thead>
                <tbody>
                  ${myRecords.map((r) => `
                    <tr>
                      <td>${escapeHtml(new Date(r.timestamp).toLocaleString('zh-HK'))}</td>
                      <td><strong>${escapeHtml(r.passageTitle)}</strong></td>
                      <td>${escapeHtml(r.modeTitle)}</td>
                      <td><strong>${r.score} / ${r.maxScore}</strong></td>
                      <td>${r.accuracy}%</td>
                      <td>${r.maxStreak ? `🔥 ${r.maxStreak}` : '-'}</td>
                      <td>${formatDuration(r.durationSec)}</td>
                      <td style="color:var(--gold);font-weight:800;">+${r.pointsEarned || 0}</td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            </div>
          `}
        </div>
      `;
    }

    root.innerHTML = `
      ${isTeacherPreview ? `
        <div class="hint-panel mb-3" style="background:linear-gradient(135deg,#fffbeb,#fef3c7);border-color:#d97706;">
          <div class="flex-between" style="gap:12px;">
            <div>
              🎭 <strong>${user.role === 'guest_teacher' ? '友校老師 — 學生視角全站體驗模式' : '教師學生視角全站體驗模式'}</strong>：
              現正以完整學生介面試玩全部 <strong>12 篇高配題庫</strong>（六合一精讀、11 大題型、背默、自訂模擬卷及 60 秒極速賽），<strong>不寫入成績紀錄、不計分、不發獎勵，亦不影響任何學生金榜數據！</strong>
            </div>
            <button type="button" class="btn btn-primary btn-sm" id="btnExitStudentPreview" style="white-space:nowrap;">
              ← 返回${user.role === 'guest_teacher' ? '友校老師專區' : '老師管理後台'}
            </button>
          </div>
        </div>
      ` : isPassStudent ? `
        <div class="hint-panel mb-3" style="background:linear-gradient(135deg,#eef2ff,#e0f2fe);border-color:#0284c7;">
          🎟️ <strong>學生體驗通行碼模式（全套 12 篇完整開放）</strong>：你已解鎖全部 12 篇高配題庫、六合一精讀翻卡、背默及自訂限時模擬卷${user.expiresDate ? `（通行碼有效期至 <strong>${escapeHtml(user.expiresDate)}</strong>）` : ''}！本體驗模式<strong>不寫入雲端成績紀錄、不入本校龍門金榜</strong>；錯題重溫冊暫存於本裝置瀏覽器中。
        </div>
      ` : isDemoGuest ? `
        <div class="hint-panel mb-3">
          🧭 <strong>訪客試玩模式（精選示範題）</strong>：你可自由試玩全部 ${(QXF.CONFIG.PASSAGES || []).filter((p) => p.active).length} 篇指定篇章精選示範題、60 秒極速賽，並可預覽全部 6 款師批榮譽狀及 ${myBadges.length} 枚專屬個人徽章設計！<strong>以本校學生帳號或「🎟️ 體驗通行碼」登入即可解鎖全套 12 篇過千題完整題庫！</strong>
        </div>
      ` : `
        <div class="rank-banner">
          <div class="rank-identity">
            <div class="rank-emblem">${equippedBadge ? equippedBadge.icon : rankInfo.current.icon}</div>
            <div style="flex:1;min-width:0;">
              <div class="rank-title-row">
                <span class="rank-name-big">${escapeHtml(user.fullName)}</span>
                <span class="rank-badge-gold">${rankInfo.current.icon} ${escapeHtml(rankInfo.current.title)}</span>
                ${equippedBadge ? `<span class="equipped-tag">${equippedBadge.icon} ${escapeHtml(equippedBadge.name)}</span>` : ''}
                <span class="badge" style="background:rgba(255,255,255,0.14);color:#e2e8f0;">${isVipStudent ? '🌟 ' : ''}${escapeHtml(user.className)} (${escapeHtml(user.classNo)}號)</span>
              </div>
              <div class="rank-desc-line">${escapeHtml(rankInfo.current.desc)}</div>
              <div class="xp-bar-wrap"><div class="xp-bar-fill" style="width:${rankInfo.progressPct}%;"></div></div>
              <div class="xp-meta-row">
                <span>功名積分：${myXp} XP</span>
                <span>${rankInfo.next ? `距晉升「${rankInfo.next.title}」尚差 ${Math.max(0, rankInfo.next.minXp - myXp)} 分` : '👑 已登頂 DSE 強心狀元最高段位！'}</span>
              </div>
            </div>
          </div>

          <div class="rank-mini-stats">
            <div class="rank-mini-box">
              <div class="val">${isVipStudent ? '🌟 VIP' : (myRankIdx >= 0 ? `#${myRankIdx + 1}` : '--')}</div>
              <div class="lbl">${isVipStudent ? '專屬帳號' : '金榜名次'}</div>
            </div>
            <div class="rank-mini-box">
              <div class="val">🔥 ${honorsData.metrics.currentStreak || 0}天</div>
              <div class="lbl">連續打卡</div>
            </div>
            <div class="rank-mini-box">
              <div class="val">${unlockedCount}/${myBadges.length}</div>
              <div class="lbl">榮譽徽章</div>
            </div>
            <div class="rank-mini-box">
              <div class="val">${unlockedCertCount}/${honorsData.certificates.length}</div>
              <div class="lbl">榮譽狀</div>
            </div>
          </div>
        </div>
        ${isVipStudent ? `
          <div class="hint-panel mb-3" style="font-size:0.86rem;background:#fefce8;border-color:#eab308;">
            🌟 <strong>VIP 班專屬長期溫習帳號</strong>：你的全部學習紀錄、錯題重溫冊、科舉段位、個人榮譽狀及專屬徽章均已完整雲端保存！為保持校內榜單公平，VIP 班預設不列入本校龍門金榜及班際爭霸排名。
          </div>
        ` : ''}
      `}

      <div class="tabs">
        <button type="button" class="tab-btn ${state.hubTab === 'lessons' ? 'active' : ''}" data-htab="lessons">📖 篇章溫習與競技場</button>
        <button type="button" class="tab-btn ${state.hubTab === 'leaderboard' ? 'active' : ''}" data-htab="leaderboard">🏆 龍門金榜＆爭霸</button>
        <button type="button" class="tab-btn ${state.hubTab === 'badges' ? 'active' : ''}" data-htab="badges">🏅 榮譽狀＆專屬徽章 (${unlockedCount}/${myBadges.length})</button>
        <button type="button" class="tab-btn ${state.hubTab === 'mistakes' ? 'active' : ''}" data-htab="mistakes">📕 錯題重溫冊${myMistakes.length ? ` (${myMistakes.length})` : ''}</button>
        ${!isUnrecorded ? `<button type="button" class="tab-btn ${state.hubTab === 'history' ? 'active' : ''}" data-htab="history">📊 我的戰績</button>` : ''}
      </div>

      ${tabBody}
    `;

    const exitPrevBtn = document.getElementById('btnExitStudentPreview');
    if (exitPrevBtn) {
      exitPrevBtn.onclick = () => {
        state.teacherStudentPreview = false;
        navigate(user.role === 'admin' ? 'super-admin' : user.role === 'teacher' ? 'general-teacher' : 'guest-teacher-hub');
      };
    }

    root.querySelectorAll('[data-htab]').forEach((btn) => {
      btn.onclick = () => { state.hubTab = btn.dataset.htab; renderStudentHub(root); };
    });

    const withAllPassages = async (btnEl, fn) => {
      if (hasFullBank) {
        const oldText = btnEl ? btnEl.textContent : '';
        if (btnEl) { btnEl.disabled = true; btnEl.textContent = '⏳ 載入跨篇題庫…'; }
        const res = await QXF.Storage.ensureAllActivePassagesLoaded();
        if (btnEl) { btnEl.disabled = false; btnEl.textContent = oldText; }
        if (!res || !res.ok) { toast((res && res.error) || '無法載入跨篇題庫，請重試。'); return; }
      }
      fn();
    };

    const withSinglePassage = async (pid, btnEl, fn) => {
      if (hasFullBank && !QXF.Storage.isPassageFullLoaded(pid)) {
        const oldText = btnEl ? btnEl.textContent : '';
        if (btnEl) { btnEl.disabled = true; btnEl.textContent = '⏳ 載入中…'; }
        const res = await QXF.Storage.ensurePassageLoaded(pid);
        if (btnEl) { btnEl.disabled = false; btnEl.textContent = oldText; }
        if (!res || !res.ok) { toast((res && res.error) || '無法載入此篇題庫，請重試。'); return; }
      } else if (QXF.applyStudyEnrich) {
        QXF.applyStudyEnrich();
      }
      fn();
    };

    const crossBtn = document.getElementById('btnStartCrossExam');
    if (crossBtn) crossBtn.onclick = () => withAllPassages(crossBtn, () => startCrossExam());
    const blitzBtn = document.getElementById('btnStartBlitz');
    if (blitzBtn) blitzBtn.onclick = () => withAllPassages(blitzBtn, () => startBlitzChallenge());
    const dailyBtn = document.getElementById('btnStartDaily');
    if (dailyBtn) dailyBtn.onclick = () => withAllPassages(dailyBtn, () => startDailyChallenge());
    const customMockBtn = document.getElementById('btnOpenCustomMock');
    if (customMockBtn) customMockBtn.onclick = () => navigate('custom-mock-setup');

    const refAsnBtn = document.getElementById('btnRefreshMyAsns');
    if (refAsnBtn) {
      refAsnBtn.onclick = async () => {
        refAsnBtn.disabled = true;
        refAsnBtn.textContent = '⏳ 更新中…';
        await QXF.Storage.refreshMyAssignments();
        renderStudentHub(root);
        toast('✅ 已更新最新老師指派測驗！');
      };
    }
    root.querySelectorAll('.btn-start-asn').forEach((btn) => {
      btn.onclick = () => {
        const asn = QXF.Storage.getMyAssignments().find((a) => a.id === btn.dataset.asnId);
        if (!asn) { toast('找不到此測驗任務，請重新整理。'); return; }
        const basePids = Array.isArray(asn.unitIds) && asn.unitIds.length
          ? Array.from(new Set(asn.unitIds.map((u) => String(u).split(':')[0]).filter(Boolean)))
          : (asn.passageId === 'cross' ? [] : [asn.passageId]);
        if (asn.passageId === 'cross' || basePids.length !== 1) {
          withAllPassages(btn, () => startAssignmentQuiz(asn));
        } else {
          withSinglePassage(basePids[0], btn, () => startAssignmentQuiz(asn));
        }
      };
    });

    root.querySelectorAll('.open-passage-btn').forEach((btn) => {
      btn.onclick = () => withSinglePassage(btn.dataset.id, btn, () => {
        state.selectedPassageId = btn.dataset.id;
        navigate('passage-hub');
      });
    });
    root.querySelectorAll('.open-study-btn').forEach((btn) => {
      btn.onclick = () => withSinglePassage(btn.dataset.id, btn, () => {
        state.selectedPassageId = btn.dataset.id;
        state.studyTab = 'text';
        state.flippedCards = new Set();
        state.fcFilter = 'all';
        state.contentFcCat = 'ALL';
        state.qaKindFilter = 'all';
        navigate('study-tool');
      });
    });
    root.querySelectorAll('.open-recite-btn').forEach((btn) => {
      btn.onclick = () => withSinglePassage(btn.dataset.id, btn, () => {
        state.selectedPassageId = btn.dataset.id;
        navigate('recite-hub');
      });
    });
    root.querySelectorAll('.lb-scope-btn').forEach((btn) => {
      btn.onclick = () => { state.lbScope = btn.dataset.scope; renderStudentHub(root); };
    });

    // ---- 排行榜公開暱稱設定事件（學生自訂／修改，寫入 Google Sheet「暱稱」欄） ----
    const lbNickInp = document.getElementById('lbNickInput');
    const lbNickBtn = document.getElementById('btnSaveLbNick');
    if (lbNickBtn && lbNickInp && !isGuest) {
      const saveLbNick = async () => {
        const val = lbNickInp.value.trim().slice(0, 16);
        lbNickBtn.disabled = true;
        lbNickBtn.textContent = '儲存中…';
        const res = await QXF.Storage.updateStudentNickname(val);
        if (res && res.ok) {
          state.user.nickname = res.nickname || '';
          toast(res.nickname
            ? `🔒 已更新排行榜公開暱稱為「${res.nickname}」（僅顯示暱稱與班別，保障私隱）！`
            : `🔒 已清除自訂暱稱，排行榜將顯示遮罩名「${res.displayName}」！`);
          renderStudentHub(root);
        } else {
          lbNickBtn.disabled = false;
          lbNickBtn.textContent = '💾 儲存公開暱稱';
          toast((res && res.error) || '更新暱稱失敗，請重試。');
        }
      };
      lbNickBtn.onclick = saveLbNick;
      lbNickInp.onkeydown = (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); saveLbNick(); } };
    }

    // ---- 榮譽狀＆專屬徽章殿堂事件 ----
    const nickKey = myKey || 'guest';
    const nickInput = document.getElementById('certNickInput');
    const saveNickBtn = document.getElementById('btnSaveCertNick');
    const hideClassNoChk = document.getElementById('chkHideClassNo');

    const persistCertNick = (showFeedback) => {
      if (!nickInput) return;
      const val = nickInput.value.trim().slice(0, 20);
      nickInput.value = val;
      QXF.Storage.setCertNickname(nickKey, val);
      if (hideClassNoChk && !isGuest) {
        QXF.Storage.setCertHideClassNo(nickKey, hideClassNoChk.checked);
      }
      if (showFeedback) {
        if (val) {
          toast(`🔒 已儲存 IG 分享名稱「${val}」，預覽及下載榮譽狀／徽章卡時將顯示此名稱！`);
        } else {
          toast(isGuest ? '✨ 已重設為預設示範名稱（4T 示範同學）！' : '✨ 已重設為預設顯示真名！');
        }
      }
    };

    if (saveNickBtn) {
      saveNickBtn.onclick = () => persistCertNick(true);
    }
    if (nickInput) {
      nickInput.onkeydown = (ev) => {
        if (ev.key === 'Enter') {
          ev.preventDefault();
          persistCertNick(true);
        }
      };
    }
    if (hideClassNoChk && !isGuest) {
      hideClassNoChk.onchange = () => {
        QXF.Storage.setCertHideClassNo(nickKey, hideClassNoChk.checked);
        toast(hideClassNoChk.checked ? '🙈 下載圖片將隱藏學號，保障私隱！' : '🪪 下載圖片將顯示完整班別及學號。');
      };
    }

    const getShareDisplayName = () => {
      const inp = document.getElementById('certNickInput');
      const v = inp ? inp.value.trim() : QXF.Storage.getCertNickname(nickKey);
      if (v) return v;
      return isGuest ? '4T 示範同學' : (user.fullName || '奪星挑戰者');
    };

    const getShareClassLabel = () => {
      if (isGuest) return '2026-2027 4T 班（預覽樣本）';
      const chk = document.getElementById('chkHideClassNo');
      const hideNo = chk ? chk.checked : QXF.Storage.getCertHideClassNo(nickKey);
      if (hideNo || !user.classNo) {
        return `${user.year} ${user.className} 班`;
      }
      return `${user.year} ${user.className} 班（${user.classNo}號）`;
    };

    root.querySelectorAll('.btn-open-cert').forEach((btn) => {
      btn.onclick = async () => {
        if (!QXF.Honors) return;
        const cert = honorsData.certificates.find((c) => c.id === btn.dataset.cid);
        if (!cert) return;
        const canDownload = !isGuest && cert.unlocked;
        const displayName = getShareDisplayName();
        const classLabel = getShareClassLabel();
        openModal(
          `${cert.icon} ${canDownload ? '專屬榮譽狀' : '預覽設計'}：${cert.title}（9:16）`,
          `
            <canvas id="modalCertCanvas" class="cert-preview-canvas"></canvas>
            <div class="hint-panel mb-2" style="font-size:0.85rem;">
              ${canDownload
                ? '🎉 <strong>恭喜已解鎖此榮譽狀！</strong>點擊下方按鈕即可儲存高清 PNG（1080×1920），直接收藏或分享至 IG Story 打卡！'
                : isGuest
                  ? `👁️ <strong>訪客樣式預覽：</strong>以本校學生身份登入並達成「<strong>${escapeHtml(cert.requirement)}</strong>」，即可生成刻有你姓名與真實戰績的高清榮譽狀！`
                  : `🔒 <strong>尚未解鎖預覽：</strong>達成「<strong>${escapeHtml(cert.requirement)}</strong>」即可解鎖下載此張專屬榮譽狀！`}
            </div>
            <div class="flex-between">
              <button type="button" class="btn btn-outline btn-sm" id="btnCloseCertModal">關閉</button>
              ${canDownload ? `<button type="button" class="btn btn-gold btn-sm" id="btnDownloadCert">📥 下載／分享 IG Story 榮譽狀</button>` : ''}
            </div>
          `
        );
        document.getElementById('btnCloseCertModal').onclick = () => closeModal();
        const cv = document.getElementById('modalCertCanvas');
        if (cv) {
          const sampleMetrics = { xp: 1580, bestPct: 95, bestBlitzScore: 11, bestStreak: 7, attempts: 9, improvement: { bestDelta: 35 } };
          await QXF.Honors.renderCertificateCanvas(cv, {
            cert,
            displayName,
            classLabel,
            metrics: isGuest ? sampleMetrics : honorsData.metrics,
            unlockedBadgeCount: isGuest ? 10 : unlockedCount,
            dateStr: todayHk,
            previewTag: canDownload ? '' : (isGuest ? '訪客預覽' : '未解鎖預覽')
          });
        }
        const dlBtn = document.getElementById('btnDownloadCert');
        if (dlBtn) {
          dlBtn.onclick = async () => {
            const res = await QXF.Honors.downloadOrShareCanvas(
              cv,
              `強攻十二篇_${cert.title}_${displayName}.png`,
              `強心法之強攻十二篇｜${cert.title}`
            );
            if (res === 'downloaded') toast('📥 榮譽狀已下載！歡迎收藏或分享到 IG Story！');
            else if (res === 'shared') toast('🎉 已開啟分享選單！');
          };
        }
      };
    });

    root.querySelectorAll('.btn-open-badge').forEach((btn) => {
      btn.onclick = async () => {
        if (!QXF.Honors) return;
        const badge = honorsData.badges.find((b) => b.id === btn.dataset.bid);
        if (!badge) return;
        const canDownload = !isGuest && badge.unlocked;
        const displayName = getShareDisplayName();
        const classLabel = getShareClassLabel();
        openModal(
          `${badge.icon} ${canDownload ? '專屬個人榮譽徽章卡' : '徽章設計預覽'}：【${badge.name}】`,
          `
            <canvas id="modalBadgeCanvas" class="badge-preview-canvas"></canvas>
            <div class="hint-panel mb-2" style="font-size:0.85rem;">
              ${canDownload
                ? '🎉 <strong>恭喜解鎖此專屬徽章！</strong>高清 1:1 徽章卡（1080×1080）附有 Y K Cho 老師手繪「欣賞你 WELL DONE」印記，歡迎下載保存或分享！'
                : isGuest
                  ? `👁️ <strong>訪客樣式預覽：</strong>達成條件「<strong>${escapeHtml(badge.desc)}</strong>」即可解鎖此專屬個人徽章並設為金榜招牌配戴！`
                  : `🔒 <strong>尚未解鎖預覽：</strong>達成條件「<strong>${escapeHtml(badge.desc)}</strong>」即可解鎖下載及配戴上榜！`}
            </div>
            <div class="flex-between">
              <button type="button" class="btn btn-outline btn-sm" id="btnCloseBadgeModal">關閉</button>
              ${canDownload ? `<button type="button" class="btn btn-gold btn-sm" id="btnDownloadBadge">📥 下載／分享 1:1 專屬徽章卡</button>` : ''}
            </div>
          `
        );
        document.getElementById('btnCloseBadgeModal').onclick = () => closeModal();
        const cv = document.getElementById('modalBadgeCanvas');
        if (cv) {
          await QXF.Honors.renderBadgeCardCanvas(cv, {
            badge,
            displayName,
            classLabel,
            unlockedCount: isGuest ? 10 : unlockedCount,
            previewTag: canDownload ? '' : (isGuest ? '訪客預覽' : '未解鎖預覽')
          });
        }
        const dlBtn = document.getElementById('btnDownloadBadge');
        if (dlBtn) {
          dlBtn.onclick = async () => {
            const res = await QXF.Honors.downloadOrShareCanvas(
              cv,
              `強攻十二篇_徽章_${badge.name}_${displayName}.png`,
              `強心法之強攻十二篇｜解鎖【${badge.name}】徽章`
            );
            if (res === 'downloaded') toast('📥 專屬徽章卡已下載！');
            else if (res === 'shared') toast('🎉 已開啟分享選單！');
          };
        }
      };
    });

    root.querySelectorAll('.btn-equip-badge').forEach((btn) => {
      btn.onclick = () => {
        if (!myKey) return;
        const bid = btn.dataset.bid;
        if (equippedBadgeId === bid) {
          QXF.Storage.setEquippedBadgeId(myKey, '');
          toast('已取消配戴招牌徽章。');
        } else {
          QXF.Storage.setEquippedBadgeId(myKey, bid);
          const b = QXF.Honors.getBadgeById(bid);
          toast(`✨ 已配戴【${b ? b.icon + ' ' + b.name : bid}】，將即時展示於龍門金榜及頂部導覽列！`);
        }
        updateTopbar();
        renderStudentHub(root);
      };
    });

    // ---- 錯題重溫冊事件 ----
    const reviewAllBtn = document.getElementById('btnReviewAllMistakes');
    if (reviewAllBtn) reviewAllBtn.onclick = () => withAllPassages(reviewAllBtn, () => startMistakeReview(null));
    root.querySelectorAll('.btn-review-passage-mistakes').forEach((btn) => {
      btn.onclick = () => withSinglePassage(btn.dataset.pid, btn, () => startMistakeReview(btn.dataset.pid));
    });
  }

  function renderHonorsHallHtml(user, myKey, honorsData, equippedBadgeId, isGuest) {
    const nickKey = myKey || 'guest';
    const savedNick = QXF.Storage.getCertNickname(nickKey);
    const hideClassNo = isGuest ? true : QXF.Storage.getCertHideClassNo(nickKey);
    const certs = honorsData.certificates || [];
    const badges = honorsData.badges || [];
    const sealUrl = global.TEACHER_SEAL_DATA_URL || '';
    const categories = [
      { key: '實力成就', icon: '🏆', subtitle: '考驗篇章掌握與高分實力' },
      { key: '毅力態度', icon: '🔥', subtitle: '表揚每日堅持、反覆進步與消滅錯題的學習態度' },
      { key: '趣味彩蛋', icon: '🎯', subtitle: '挑戰極速快攻、滿分神筆與連勝火焰 Combo' }
    ];

    return `
      <div class="honors-top-bar">
        <div class="flex-gap" style="flex:1;min-width:240px;">
          ${sealUrl ? `<img src="${sealUrl}" alt="老師手繪欣賞你印記" class="seal-mini-thumb" />` : ''}
          <div>
            <div style="font-size:1.18rem;font-weight:900;color:#f5c842;font-family:var(--font-serif);">📜 榮譽狀＆專屬個人榮譽徽章殿堂</div>
            <div style="font-size:0.84rem;color:#cbd5e1;margin-top:3px;">
              每張榮譽狀與 1:1 個人徽章卡均附 Y K Cho 老師手繪「欣賞你 WELL DONE」認證印記；${isGuest ? '訪客亦可即時點擊「👁️ 預覽設計」欣賞全套樣式並試改分享名稱！' : '隨時可預覽全部設計，解鎖後即可高清下載或分享至 IG Story！'}
            </div>
          </div>
        </div>
      </div>

      <div class="privacy-nick-card mb-3">
        <label for="certNickInput" class="privacy-nick-title">
          🔒 <strong>IG 分享名稱設定（保障私隱）</strong>：可自由輸入暱稱、英文名或「班別＋姓氏」，下載圖片時將顯示此名稱。
        </label>
        <div class="privacy-nick-row">
          <input
            id="certNickInput"
            class="input privacy-nick-input"
            maxlength="20"
            placeholder="${isGuest ? '4T 示範同學（可自由輸入暱稱試看）' : '留空顯示真名，或輸入暱稱、英文名、班別＋姓氏'}"
            value="${escapeHtml(savedNick)}"
          />
          <button type="button" class="btn-save-nick" id="btnSaveCertNick">儲存名稱</button>
        </div>
        ${!isGuest ? `
          <label class="privacy-hide-no-label">
            <input type="checkbox" id="chkHideClassNo" ${hideClassNo ? 'checked' : ''} />
            <span>🙈 圖片隱藏學號（只顯示「${escapeHtml(user.year)} ${escapeHtml(user.className)} 班」，不顯示「${escapeHtml(user.classNo)}號」，進一步保障私隱）</span>
          </label>
        ` : `
          <div class="privacy-nick-note">💡 訪客模式亦可輸入任意名稱並按「儲存名稱」，立即於下方榮譽狀與徽章設計預覽中查看效果！</div>
        `}
      </div>

      <div class="card mb-3">
        <div class="flex-between mb-2">
          <div>
            <h3 class="text-serif" style="margin:0;color:var(--indigo-900);font-size:1.22rem;">📜 專屬個人榮譽狀（6 款 9:16 IG Story 高清設計）</h3>
            <p class="text-muted" style="margin:4px 0 0;">達成里程碑即可領取師批認證榮譽狀；未解鎖或訪客亦可隨時點擊「👁️ 預覽設計」查看！</p>
          </div>
          <span class="badge badge-gold">已解鎖 ${honorsData.unlockedCertificates.length} / ${certs.length} 款</span>
        </div>

        <div class="cert-grid">
          ${certs.map((c) => {
            const p = c.palette;
            const unlocked = !isGuest && c.unlocked;
            return `
              <div class="cert-card ${unlocked ? '' : 'locked'}" style="background:linear-gradient(145deg, ${p.bg1}, ${p.bg2});">
                <div>
                  <div class="flex-between">
                    <span class="cert-tier-pill">${c.icon} ${escapeHtml(c.tier)}</span>
                    <span class="badge" style="background:${unlocked ? '#f5c842' : 'rgba(255,255,255,0.18)'};color:${unlocked ? '#0c1228' : '#e2e8f0'};">
                      ${unlocked ? '✅ 已解鎖' : isGuest ? '👁️ 可預覽' : '🔒 未解鎖'}
                    </span>
                  </div>
                  <div class="cert-title">${escapeHtml(c.title)}</div>
                  <div class="cert-sub">「${escapeHtml(c.subtitle)}」</div>
                </div>
                <div>
                  <div class="cert-req mb-2">🎯 條件：${escapeHtml(c.requirement)}</div>
                  <button type="button" class="btn ${unlocked ? 'btn-gold' : 'btn-outline'} btn-sm btn-open-cert" data-cid="${escapeHtml(c.id)}" style="width:100%;${unlocked ? '' : 'background:rgba(255,255,255,0.92);color:#0c1228;'}">
                    ${unlocked ? '🏆 查看並下載／分享榮譽狀' : '👁️ 預覽榮譽狀設計'}
                  </button>
                </div>
              </div>
            `;
          }).join('')}
        </div>
      </div>

      <div class="card">
        <div class="flex-between mb-1">
          <div>
            <h3 class="text-serif" style="margin:0;color:var(--indigo-900);font-size:1.22rem;">🏅 專屬個人榮譽徽章牆（共 ${badges.length} 枚・三大類別）</h3>
            <p class="text-muted" style="margin:4px 0 0;">每枚徽章皆可點擊預覽／生成 1:1 專屬個人徽章卡；解鎖後更可按「✨ 配戴上榜」展示於龍門金榜姓名旁！</p>
          </div>
          <span class="badge badge-indigo">已收集 ${honorsData.unlockedBadges.length} / ${badges.length} 枚</span>
        </div>

        ${categories.map((cat) => {
          const catBadges = badges.filter((b) => b.category === cat.key);
          const catUnlocked = catBadges.filter((b) => !isGuest && b.unlocked).length;
          return `
            <div class="badge-cat-header">
              <div>
                <h4>${cat.icon} ${escapeHtml(cat.key)}徽章（${catUnlocked} / ${catBadges.length}）</h4>
                <div class="text-muted" style="font-size:0.8rem;">${escapeHtml(cat.subtitle)}</div>
              </div>
            </div>
            <div class="badge-grid">
              ${catBadges.map((b) => {
                const unlocked = !isGuest && b.unlocked;
                const isEquipped = unlocked && equippedBadgeId === b.id;
                return `
                  <div class="badge-card ${unlocked ? 'unlocked' : 'locked'} ${isEquipped ? 'equipped' : ''}">
                    <div class="badge-icon" style="${unlocked ? `box-shadow:0 0 0 3px ${b.color || '#f5c842'}33;` : ''}">${b.icon}</div>
                    <div class="badge-name">${escapeHtml(b.name)}</div>
                    <div class="badge-desc">${escapeHtml(b.desc)}</div>
                    <div class="mt-2">
                      ${isEquipped
                        ? `<span class="equipped-tag">✨ 金榜配戴中</span>`
                        : `<span class="badge ${unlocked ? 'badge-gold' : 'badge-muted'}">${unlocked ? '✅ 已解鎖' : isGuest ? '👁️ 可預覽' : '🔒 未解鎖'}</span>`}
                    </div>
                    <div class="badge-actions-row">
                      <button type="button" class="btn ${unlocked ? 'btn-gold' : 'btn-outline'} btn-sm btn-open-badge" data-bid="${escapeHtml(b.id)}">
                        ${unlocked ? '🎨 生成 1:1 專屬徽章卡' : '👁️ 預覽徽章設計'}
                      </button>
                      ${unlocked ? `
                        <button type="button" class="btn ${isEquipped ? 'btn-outline' : 'btn-primary'} btn-sm btn-equip-badge" data-bid="${escapeHtml(b.id)}">
                          ${isEquipped ? '取消配戴' : '✨ 設為金榜招牌配戴'}
                        </button>
                      ` : ''}
                    </div>
                  </div>
                `;
              }).join('')}
            </div>
          `;
        }).join('')}
      </div>
    `;
  }

  function renderMistakesTabHtml(mistakes, isGuest) {
    const byPassage = new Map();
    mistakes.forEach((m) => {
      if (!byPassage.has(m.passageId)) {
        byPassage.set(m.passageId, { passageId: m.passageId, passageTitle: m.passageTitle || m.passageId, items: [] });
      }
      byPassage.get(m.passageId).items.push(m);
    });
    const groups = Array.from(byPassage.values());

    return `
      <div class="card">
        <div class="flex-between mb-3">
          <div>
            <h3 class="text-serif" style="margin:0;color:var(--indigo-900);font-size:1.25rem;">📕 個人錯題重溫冊（弱點掃描・一鍵消滅）</h3>
            <p class="text-muted" style="margin:4px 0 0;">系統會自動收錄你在詞解、句譯、三項判斷及極速賽中曾失分的題目；只要重做答對滿分，該題便即時「消滅」，全清更可解鎖 <strong>【🎯 百錯歸零】</strong> 榮譽徽章！</p>
          </div>
          ${mistakes.length > 0 ? `<button type="button" class="btn btn-gold" id="btnReviewAllMistakes">⚔️ 一鍵消滅全部錯題（${mistakes.length} 題）</button>` : ''}
        </div>

        ${isGuest ? `<div class="hint-panel mb-2">🧭 訪客模式的錯題重溫冊暫存於本裝置瀏覽器中；登入本校學生帳號即可永久累積並解鎖「百錯歸零」徽章。</div>` : ''}

        ${mistakes.length === 0 ? `
          <div class="card-subtle" style="text-align:center;padding:32px 18px;">
            <div style="font-size:2.4rem;">🎯✨</div>
            <h4 class="text-serif" style="margin:8px 0 4px;color:var(--indigo-900);">目前沒有待重溫錯題！</h4>
            <p class="text-muted" style="margin:0;">太棒了！繼續挑戰各篇練習或 60 秒極速賽，日後如有失分題目會自動幫你收錄在此處供考前補底。</p>
          </div>
        ` : `
          ${groups.length > 1 ? `
            <div class="flex-gap mb-3">
              ${groups.map((g) => `
                <button type="button" class="btn btn-outline btn-sm btn-review-passage-mistakes" data-pid="${escapeHtml(g.passageId)}">
                  🎯 只攻克 ${escapeHtml(g.passageTitle)}（${g.items.length} 題）
                </button>
              `).join('')}
            </div>
          ` : ''}

          <div>
            ${mistakes.map((m) => `
              <div class="mistake-card">
                <div class="flex-between">
                  <div class="flex-gap">
                    <span class="badge badge-indigo">${escapeHtml(m.passageTitle)}</span>
                    <span class="badge badge-muted">${escapeHtml(m.modeTitle || m.modeId)}</span>
                    ${renderPastPaperBadge(m)}
                  </div>
                  <span class="badge badge-crimson">曾錯 ${m.wrongCount || 1} 次</span>
                </div>
                <div class="mistake-prompt">${escapeHtml(m.prompt)}</div>
                <div class="text-muted" style="font-size:0.82rem;">
                  上次作答：${escapeHtml(String(m.lastStudentDisplay || '（未答對）').slice(0, 80))}
                </div>
              </div>
            `).join('')}
          </div>
        `}
      </div>
    `;
  }

  function renderLeaderboardTabHtml(user, myAnonId, isGuest) {
    const scopeBtns = `
      <div class="flex-gap">
        <button type="button" class="btn btn-sm ${state.lbScope === 'all' ? 'btn-gold' : 'btn-outline'} lb-scope-btn" data-scope="all">👑 個人總榜</button>
        <button type="button" class="btn btn-sm ${state.lbScope === 'weekly' ? 'btn-gold' : 'btn-outline'} lb-scope-btn" data-scope="weekly">📅 本週新星榜</button>
        <button type="button" class="btn btn-sm ${state.lbScope === 'improvement' ? 'btn-gold' : 'btn-outline'} lb-scope-btn" data-scope="improvement">📈 進步之星榜</button>
        <button type="button" class="btn btn-sm ${state.lbScope === 'streak' ? 'btn-gold' : 'btn-outline'} lb-scope-btn" data-scope="streak">🔥 連續打卡榜</button>
        <button type="button" class="btn btn-sm ${state.lbScope === 'class' ? 'btn-gold' : 'btn-outline'} lb-scope-btn" data-scope="class">⚔️ 班際爭霸</button>
        <button type="button" class="btn btn-sm ${state.lbScope === 'blitz' ? 'btn-gold' : 'btn-outline'} lb-scope-btn" data-scope="blitz">⚡ 60秒極速榜</button>
        <button type="button" class="btn btn-sm ${state.lbScope === 'exam' ? 'btn-gold' : 'btn-outline'} lb-scope-btn" data-scope="exam">🏆 跨篇大考榜</button>
        <button type="button" class="btn btn-sm ${state.lbScope === 'yueyang' ? 'btn-gold' : 'btn-outline'} lb-scope-btn" data-scope="yueyang">🏯 岳陽樓記</button>
        <button type="button" class="btn btn-sm ${state.lbScope === 'lunyu' ? 'btn-gold' : 'btn-outline'} lb-scope-btn" data-scope="lunyu">📜 論仁論孝</button>
        <button type="button" class="btn btn-sm ${state.lbScope === 'quanxue' ? 'btn-gold' : 'btn-outline'} lb-scope-btn" data-scope="quanxue">📘 勸學</button>
        <button type="button" class="btn btn-sm ${state.lbScope === 'xiaoyao' ? 'btn-gold' : 'btn-outline'} lb-scope-btn" data-scope="xiaoyao">🕊️ 逍遙遊</button>
        <button type="button" class="btn btn-sm ${state.lbScope === 'lianpo' ? 'btn-gold' : 'btn-outline'} lb-scope-btn" data-scope="lianpo">🛡️ 廉頗藺相如</button>
        <button type="button" class="btn btn-sm ${state.lbScope === 'chushi' ? 'btn-gold' : 'btn-outline'} lb-scope-btn" data-scope="chushi">⚔️ 出師表</button>
        <button type="button" class="btn btn-sm ${state.lbScope === 'shishuo' ? 'btn-gold' : 'btn-outline'} lb-scope-btn" data-scope="shishuo">🎓 師說</button>
        <button type="button" class="btn btn-sm ${state.lbScope === 'xishan' ? 'btn-gold' : 'btn-outline'} lb-scope-btn" data-scope="xishan">⛰️ 始得西山</button>
        <button type="button" class="btn btn-sm ${state.lbScope === 'liuguo' ? 'btn-gold' : 'btn-outline'} lb-scope-btn" data-scope="liuguo">🏛️ 六國論</button>
        <button type="button" class="btn btn-sm ${state.lbScope === 'tangshi' ? 'btn-gold' : 'btn-outline'} lb-scope-btn" data-scope="tangshi">🏔️ 唐詩三首</button>
        <button type="button" class="btn btn-sm ${state.lbScope === 'cisan' ? 'btn-gold' : 'btn-outline'} lb-scope-btn" data-scope="cisan">🌊 詞三首</button>
        <button type="button" class="btn btn-sm ${state.lbScope === 'yuwo' ? 'btn-gold' : 'btn-outline'} lb-scope-btn" data-scope="yuwo">🐟 魚我所欲也</button>
      </div>
    `;

    const isVipUser = user && user.role === 'student' && QXF.Storage.isVipClass && QXF.Storage.isVipClass(user.className);
    const nickEditorHtml = (!isGuest && !isVipUser) ? `
      <div class="lb-nick-bar mb-3">
        <div class="lb-nick-head">
          🔒 <strong>排行榜私隱保護（去識別化顯示）</strong>：金榜只公開自訂暱稱（未設定者顯示遮罩名如 <code>${escapeHtml(user.maskedName || 'XX心')}</code>）與班別，絕不公開真實全名、學號及電郵。
        </div>
        <div class="privacy-nick-row mt-1">
          <input id="lbNickInput" class="input privacy-nick-input" maxlength="16" placeholder="輸入你的金榜專屬暱稱（留空則顯示遮罩名）" value="${escapeHtml(user.nickname || '')}" />
          <button type="button" class="btn-save-nick" id="btnSaveLbNick">💾 儲存公開暱稱</button>
        </div>
      </div>
    ` : `
      <div class="lb-nick-bar mb-3">
        <div class="lb-nick-head">
          🔒 <strong>私隱保護金榜</strong>：為保障同學私隱，排行榜僅顯示學生自訂暱稱或遮罩名（如 <code>XX心</code>）及班別，不公開真實姓名與電郵。
        </div>
      </div>
    `;

    if (state.lbScope === 'improvement') {
      const impList = QXF.Storage.getImprovementLeaderboard();
      return `
        <div class="card">
          ${nickEditorHtml}
          <div class="flex-between mb-3">
            <div>
              <h3 class="text-serif" style="margin:0;color:var(--indigo-900);font-size:1.25rem;">📈 進步之星榜（超越昨天的自己！）</h3>
              <p class="text-muted" style="margin:4px 0 0;">表揚同一篇章反覆溫習並顯著提升的同學！（首場有效作答須達 20% 或以上，並於同篇至少完成 2 場挑戰。）</p>
            </div>
            ${scopeBtns}
          </div>

          ${impList.length === 0 ? `<p class="text-muted" style="text-align:center;padding:28px 0;">暫時未有同學達成同篇進步紀錄！快重溫一篇曾做過的篇章，只要分數比第一次更高即刻登上「進步之星榜」！📈</p>` : impList.map((row, i) => {
            const medal = i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : `#${i + 1}`;
            const isMe = Boolean(myAnonId && row.anonId === myAnonId);
            return `
              <div class="rank-row ${isMe ? 'is-me' : ''}">
                <div class="rank-medal">${medal}</div>
                <div class="rank-info">
                  <div class="rank-name">
                    ${escapeHtml(row.displayName)}
                    <span class="badge badge-gold">${row.rankIcon} ${escapeHtml(row.rankTitle)}</span>
                    ${isMe ? `<span class="badge badge-indigo">我</span>` : ''}
                  </div>
                  <div class="rank-sub">${escapeHtml(row.className)} 班 ・ 突破篇章：<strong>${escapeHtml(row.passageTitle)}</strong>（由 ${row.baselineAcc}% ➔ <strong>${row.bestAcc}%</strong>，共戰 ${row.attemptsOnPassage} 場）</div>
                </div>
                <div><span class="imp-delta-pill">📈 +${row.delta}%</span></div>
              </div>
            `;
          }).join('')}
        </div>
      `;
    }

    if (state.lbScope === 'streak') {
      const stList = QXF.Storage.getStreakLeaderboard();
      return `
        <div class="card">
          ${nickEditorHtml}
          <div class="flex-between mb-3">
            <div>
              <h3 class="text-serif" style="margin:0;color:var(--indigo-900);font-size:1.25rem;">🔥 連續打卡榜（Streak・香港時間）</h3>
              <p class="text-muted" style="margin:4px 0 0;">每天花 2 分鐘完成「🎯 今日強心 5 題」或任何一場練習即可延續打卡火焰，累積 3 天即解鎖【🔥 拾薪為燭】及「恆心進步特別狀」！</p>
            </div>
            ${scopeBtns}
          </div>

          ${stList.length === 0 ? `<p class="text-muted" style="text-align:center;padding:28px 0;">打卡榜虛位以待！今天就來完成首場溫習，點亮你的第一把打卡火焰！🔥</p>` : stList.map((row, i) => {
            const medal = i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : `#${i + 1}`;
            const isMe = Boolean(myAnonId && row.anonId === myAnonId);
            return `
              <div class="rank-row ${isMe ? 'is-me' : ''}">
                <div class="rank-medal">${medal}</div>
                <div class="rank-info">
                  <div class="rank-name">
                    ${escapeHtml(row.displayName)}
                    <span class="badge ${row.activeToday ? 'badge-jade' : 'badge-muted'}">${row.activeToday ? '✅ 今日已打卡' : '⏳ 今日待打卡'}</span>
                    ${isMe ? `<span class="badge badge-indigo">我</span>` : ''}
                  </div>
                  <div class="rank-sub">${escapeHtml(row.className)} 班 ・ 🏅 歷史最長連勝：<strong>${row.bestStreak} 天</strong> ・ 累計溫習 ${row.activeDays} 天 ・ ${row.rankIcon} ${escapeHtml(row.rankTitle)}</div>
                </div>
                <div><span class="streak-fire-pill">🔥 ${row.currentStreak} 天</span></div>
              </div>
            `;
          }).join('')}
        </div>
      `;
    }

    if (state.lbScope === 'class') {
      const classList = QXF.Storage.getClassLeaderboard();
      const maxClassXp = classList.length ? Math.max(1, classList[0].totalXp) : 1;
      return `
        <div class="card">
          ${nickEditorHtml}
          <div class="flex-between mb-3">
            <div>
              <h3 class="text-serif" style="margin:0;color:var(--indigo-900);font-size:1.25rem;">⚔️ 班際龍虎爭霸榜（為班爭光！）</h3>
              <p class="text-muted" style="margin:4px 0 0;">全班同學累積的每一分功名積分都會注入班級總戰力，哪一班稱霸高中級？</p>
            </div>
            ${scopeBtns}
          </div>

          ${classList.length === 0 ? `<p class="text-muted" style="text-align:center;padding:28px 0;">暫時未有班級上榜，快為你所屬班別打響頭炮！🚀</p>` : classList.map((c, idx) => {
            const medal = idx === 0 ? '🥇 霸主' : idx === 1 ? '🥈 亞軍' : idx === 2 ? '🥉 季軍' : `#${idx + 1}`;
            const barW = Math.max(8, Math.round((c.totalXp / maxClassXp) * 100));
            return `
              <div class="class-war-card">
                <div class="class-war-head">
                  <span style="font-size:1.08rem;color:var(--indigo-950);">${medal} ｜ ${escapeHtml(c.className)} 班</span>
                  <span style="font-size:1.12rem;color:var(--gold);">${c.totalXp} 總戰力分</span>
                </div>
                <div class="class-war-track"><div class="class-war-fill" style="width:${barW}%;"></div></div>
                <div class="flex-between text-muted mt-2" style="font-size:0.83rem;">
                  <span>👥 參戰人數：<strong>${c.activeStudents} 人</strong> ｜ 完成 ${c.attempts} 場 ｜ 平均準確率 ${c.avgAccuracy}%</span>
                  <span>👑 本班領袖：<strong>${escapeHtml(c.topStudent.name)}</strong>（${c.topStudent.xp} 分）</span>
                </div>
              </div>
            `;
          }).join('')}
        </div>
      `;
    }

    const list = QXF.Storage.getLeaderboard(state.lbScope);
    const top3 = list.slice(0, 3);
    const scoreDisplay = (row) => {
      if (state.lbScope === 'blitz') return `${row.bestBlitzScore} 題（🔥${row.bestStreak}連）`;
      if (state.lbScope === 'exam') return `最高 ${row.bestExamAcc}%`;
      return `${row.totalPoints} 分`;
    };
    const isWeekly = state.lbScope === 'weekly';
    const weekStart = QXF.Storage.getLeaderboardWeekStart();

    return `
      <div class="card">
        ${nickEditorHtml}
        <div class="flex-between mb-2">
          <div>
            <h3 class="text-serif" style="margin:0;color:var(--indigo-900);font-size:1.25rem;">${isWeekly ? `📅 本週新星榜（由 ${escapeHtml(weekStart)} 起計）` : '🏆 龍門金榜（以登榜為榮）'}</h3>
            <p class="text-muted" style="margin:4px 0 0;">${isWeekly ? '每星期一香港時間 00:00 自動重新計分，每週皆有機會衝上三甲奪冠！' : '高準確率、火焰連勝 Combo、60 秒極速賽（需達 70% 且 ≥3 題）與跨篇大考皆可搶佔三甲獎台！'}</p>
          </div>
          ${scopeBtns}
        </div>

        ${list.length === 0 ? `<p class="text-muted" style="text-align:center;padding:28px 0;">${isWeekly ? '本週新星榜尚未開張！立即完成一場挑戰，成為本週首位題名強者！📅' : '金榜虛位以待！馬上完成首場練習或 60 秒極速賽，成為首位題名狀元的強者！👑'}</p>` : `
          <div class="podium-grid">
            ${top3.map((r, idx) => {
              const cls = idx === 0 ? 'gold' : idx === 1 ? 'silver' : 'bronze';
              const medal = idx === 0 ? '🥇 狀元位' : idx === 1 ? '🥈 榜眼位' : '🥉 探花位';
              return `
                <div class="podium-card ${cls}">
                  <div class="podium-medal">${medal}</div>
                  <div class="podium-name">${escapeHtml(r.displayName)}</div>
                  <div class="podium-meta">${escapeHtml(r.className)} 班 ・ ${r.rankIcon} ${escapeHtml(r.rankTitle)}</div>
                  <div class="podium-score">${scoreDisplay(r)}</div>
                  <div class="podium-meta">完成 ${r.attempts} 場 ・ 均準 ${r.avgAcc}%</div>
                </div>
              `;
            }).join('')}
          </div>

          <div>
            ${list.map((row, i) => {
              const medal = i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : `#${i + 1}`;
              const isMe = Boolean(myAnonId && row.anonId === myAnonId);
              return `
                <div class="rank-row ${isMe ? 'is-me' : ''}">
                  <div class="rank-medal">${medal}</div>
                  <div class="rank-info">
                    <div class="rank-name">
                      ${escapeHtml(row.displayName)}
                      <span class="badge badge-gold">${row.rankIcon} ${escapeHtml(row.rankTitle)}</span>
                      ${isMe ? `<span class="badge badge-indigo">我</span>` : ''}
                    </div>
                    <div class="rank-sub">${escapeHtml(row.className)} 班 ・ 完成 ${row.attempts} 場 ・ 平均準確率 ${row.avgAcc}%${row.currentStreak ? ` ・ 🔥 連打 ${row.currentStreak} 天` : ''}</div>
                  </div>
                  <div class="rank-xp">${scoreDisplay(row)}</div>
                </div>
              `;
            }).join('')}
          </div>
        `}
      </div>
    `;
  }

  // =========================================================================
  // 第三層（學生）：單篇練習模式選擇（支援「智慧精選抽題」vs「全部題目」）
  // =========================================================================
  function renderPassageHub(root) {
    const passage = QXF.DATA[state.selectedPassageId];
    if (!passage) { navigate('passage-select', false); return; }
    const groups = ['一、詞解', '二、句譯', '三、內容分析或整理', '四、實戰挑戰'];
    const drawMode = QXF.Storage.getQuizDrawMode();
    const pastPaperList = getPassagePastPaperQuestions(passage);

    root.innerHTML = `
      <div class="card mb-3" style="border-top:5px solid var(--indigo);">
        <div class="flex-between">
          <div>
            <span class="badge badge-indigo">第三層・闖關模式選擇</span>
            <h2 class="text-serif" style="margin:6px 0 4px;color:var(--indigo-900);font-size:1.55rem;">${escapeHtml(passage.title)}（${escapeHtml(passage.author)}）</h2>
            <p class="text-muted" style="margin:0;">${escapeHtml(passage.studyTool.overview)}</p>
          </div>
          <div class="flex-gap">
            <button type="button" class="btn btn-gold" id="btnOpenStudyTool">📚 六合一精讀翻卡與短長答溫習</button>
            <button type="button" class="btn btn-jade" id="btnOpenReciteTool">✍️ 原文背誦／默寫特訓（${(passage.recitations || []).length} 題）</button>
            ${pastPaperList.length > 0 ? `<button type="button" class="btn btn-dse-past" id="btnOpenPastPaperDrill">🏛️ 歷屆 DSE 真題特訓（${pastPaperList.length} 題）</button>` : ''}
          </div>
        </div>

        <div class="draw-mode-bar mt-3">
          <div>
            <strong style="color:var(--indigo-900);font-size:0.88rem;">🎲 智慧抽題設定：</strong>
            <span class="text-muted" style="font-size:0.82rem;">「智慧精選」會從大題庫每次抽取適量題目，並自動優先抽出<strong>未做過的新題</strong>與<strong>曾答錯的題目</strong>，徹底告別重複感！</span>
          </div>
          <div class="flex-gap" style="gap:6px;">
            <button type="button" class="btn btn-sm ${drawMode === 'smart' ? 'btn-primary' : 'btn-outline'} btn-draw-mode" data-dmode="smart">✨ 智慧精選（防重複）</button>
            <button type="button" class="btn btn-sm ${drawMode === 'all' ? 'btn-primary' : 'btn-outline'} btn-draw-mode" data-dmode="all">📚 全部題目一次過</button>
          </div>
        </div>
      </div>

      ${groups.map((grp) => {
        const items = MODE_META.filter((m) => m.group === grp);
        return `
          <section class="mt-3">
            <h3 class="text-serif mb-2" style="color:var(--indigo-900);font-size:1.1rem;">${escapeHtml(grp)}</h3>
            <div class="grid-3">
              ${items.map((m) => {
                const qArr = passage.questions[m.id] || [];
                const count = qArr.length;
                const pastInMode = qArr.filter((q) => Boolean(q && q.pastPaper)).length;
                const lim = SMART_DRAW_LIMITS[m.id] || 0;
                const willDraw = drawMode === 'smart' && lim > 0 && count > lim ? lim : count;
                const countLabel = drawMode === 'smart' && lim > 0 && count > lim
                  ? `精選 ${willDraw} 題／庫存 ${count} 題`
                  : `${count} 題隨機`;
                return `
                  <button type="button" class="mode-card start-mode-btn" data-mode="${escapeHtml(m.id)}">
                    <div class="flex-between">
                      <span style="font-size:1.45rem;">${m.icon}</span>
                      <div class="flex-gap" style="gap:4px;">
                        ${pastInMode > 0 ? `<span class="badge-dse-mini">🏛️ 歷屆 ${pastInMode} 題</span>` : ''}
                        <span class="badge badge-indigo">${countLabel}</span>
                      </div>
                    </div>
                    <div class="mode-title">${escapeHtml(m.title)}</div>
                    <div class="mode-sub">${escapeHtml(m.desc)}</div>
                  </button>
                `;
              }).join('')}
            </div>
          </section>
        `;
      }).join('')}
    `;

    root.querySelectorAll('.btn-draw-mode').forEach((btn) => {
      btn.onclick = () => {
        QXF.Storage.setQuizDrawMode(btn.dataset.dmode);
        renderPassageHub(root);
      };
    });
    document.getElementById('btnOpenStudyTool').onclick = () => {
      state.studyTab = 'text';
      state.flippedCards = new Set();
      state.fcFilter = 'all';
      state.contentFcCat = 'ALL';
      state.qaKindFilter = 'all';
      navigate('study-tool');
    };
    const recBtn = document.getElementById('btnOpenReciteTool');
    if (recBtn) {
      recBtn.onclick = () => navigate('recite-hub');
    }
    const pastBtn = document.getElementById('btnOpenPastPaperDrill');
    if (pastBtn) {
      pastBtn.onclick = () => {
        const list = getPassagePastPaperQuestions(passage).map((q) => randomizeSingleQuestion(q));
        if (!list.length) { toast('本篇暫未收錄歷屆 DSE 真題。'); return; }
        launchQuizWithList({
          passageId: passage.id,
          passageTitle: passage.title,
          modeId: 'past-paper',
          modeTitle: '🏛️ 歷屆 DSE 真題特訓（1.2× 積分）',
          questions: list,
          xpMultiplier: 1.2
        });
      };
    }
    document.querySelectorAll('.start-mode-btn').forEach((btn) => {
      btn.onclick = () => startQuizSession(passage.id, btn.dataset.mode);
    });
  }

  // =========================================================================
  // 六合一精讀工具箱（文白對照、字詞翻卡、內容精讀翻卡、短長答三層溫習、字詞總表、結構圖）
  // =========================================================================
  function renderStudyTool(root) {
    if (QXF.applyStudyEnrich) QXF.applyStudyEnrich();
    const passage = QXF.DATA[state.selectedPassageId];
    if (!passage) return;
    const tool = passage.studyTool || {};
    const glossary = tool.glossary || [];
    const contentCards = tool.contentFlashcards || [];
    const qaGuide = tool.qaStudyGuide || [];
    const masteredSet = QXF.Storage.getMasteredCards(state.user, passage.id);

    const vocabMasteredCount = glossary.filter((_, i) => masteredSet.has(`v_${i}`)).length;
    const contentMasteredCount = contentCards.filter((c) => masteredSet.has(`c_${c.id}`)).length;

    const visibleVocab = glossary
      .map((g, idx) => ({ g, idx, cardId: `v_${idx}`, mastered: masteredSet.has(`v_${idx}`) }))
      .filter((x) => state.fcFilter !== 'unmastered' || !x.mastered);

    const contentCats = ['ALL', '段落結構', '寫作與修辭', '主旨與人物'];
    const visibleContent = contentCards
      .map((c) => ({ c, cardId: `c_${c.id}`, mastered: masteredSet.has(`c_${c.id}`) }))
      .filter((x) => (state.contentFcCat === 'ALL' || x.c.category === state.contentFcCat) && (state.fcFilter !== 'unmastered' || !x.mastered));

    const pastQaCount = qaGuide.filter((q) => Boolean(q && q.pastPaper)).length;
    const visibleQa = qaGuide.filter((q) => {
      if (state.qaKindFilter === 'past') return Boolean(q && q.pastPaper);
      return state.qaKindFilter === 'all' || q.kind === state.qaKindFilter;
    });
    const isTeacherUser = state.user && (state.user.role === 'admin' || state.user.role === 'teacher' || state.user.role === 'guest_teacher') && !state.teacherStudentPreview;

    root.innerHTML = `
      <div class="card mb-3">
        <div class="flex-between">
          <div>
            <span class="badge badge-gold">六合一精讀溫習工具箱（Quizlet 概念翻卡＋三層問答溫習）</span>
            <h2 class="text-serif" style="margin:6px 0 0;color:var(--indigo-900);">${escapeHtml(passage.title)} — 課文精讀寶典</h2>
          </div>
          <button type="button" class="btn btn-primary btn-sm" id="btnBackToModes">
            ${isTeacherUser ? '← 返回老師管理後台' : '🎮 前往揀選闖關模式'}
          </button>
        </div>

        <div class="tabs mt-3">
          <button type="button" class="tab-btn ${state.studyTab === 'text' ? 'active' : ''}" data-stab="text">📖 文白並排對照</button>
          <button type="button" class="tab-btn ${state.studyTab === 'flashcards' ? 'active' : ''}" data-stab="flashcards">🃏 字詞翻卡（${glossary.length}）</button>
          <button type="button" class="tab-btn ${state.studyTab === 'content-cards' ? 'active' : ''}" data-stab="content-cards">🧠 內容精讀翻卡（${contentCards.length}）</button>
          <button type="button" class="tab-btn ${state.studyTab === 'qa-guide' ? 'active' : ''}" data-stab="qa-guide">📝 短長答溫習（${qaGuide.length}）</button>
          <button type="button" class="tab-btn ${state.studyTab === 'glossary' ? 'active' : ''}" data-stab="glossary">📑 重點字詞總表</button>
          <button type="button" class="tab-btn ${state.studyTab === 'diagram' ? 'active' : ''}" data-stab="diagram">🗺️ 文章結構圖解</button>
        </div>

        <div id="studyPaneContent">
          ${state.studyTab === 'text' ? (tool.paragraphs || []).map((p) => `
            <div class="mb-3">
              <div class="flex-between mb-1">
                <strong style="color:var(--indigo-900);">第 ${p.no} 部分／段落</strong>
                <span class="badge badge-jade">段旨：${escapeHtml(p.gist)}</span>
              </div>
              <div class="parallel-card">
                <div class="parallel-classical"><strong>【文言原文】</strong>\n${escapeHtml(p.text)}</div>
                <div class="parallel-modern"><strong style="color:var(--jade);">【白話語譯】</strong>\n${escapeHtml(p.translation)}</div>
              </div>
            </div>
          `).join('') : ''}

          ${state.studyTab === 'flashcards' ? `
            <div class="flex-between mb-2">
              <div class="flex-gap" style="gap:8px;">
                <span class="badge badge-jade">✅ 已熟記：${vocabMasteredCount} / ${glossary.length} 張</span>
                <button type="button" class="btn btn-sm ${state.fcFilter === 'all' ? 'btn-primary' : 'btn-outline'} btn-fc-filter" data-fcf="all">全部卡片</button>
                <button type="button" class="btn btn-sm ${state.fcFilter === 'unmastered' ? 'btn-gold' : 'btn-outline'} btn-fc-filter" data-fcf="unmastered">🔁 只看待重溫（${glossary.length - vocabMasteredCount}）</button>
              </div>
              <div class="flex-gap" style="gap:6px;">
                <button type="button" class="btn btn-outline btn-sm" id="btnFlipAllOpen">全部翻開</button>
                <button type="button" class="btn btn-outline btn-sm" id="btnFlipAllClose">全部蓋上</button>
              </div>
            </div>
            ${visibleVocab.length === 0 ? `
              <div class="card-subtle" style="text-align:center;padding:28px;">
                <div style="font-size:2rem;">🌟</div>
                <strong style="color:var(--jade);">太棒了！本篇全部重點字詞已標記為「已熟記」！</strong>
              </div>
            ` : `
              <div class="flashcard-grid">
                ${visibleVocab.map(({ g, cardId, mastered }) => {
                  const flipped = state.flippedCards.has(cardId);
                  return `
                    <div class="flashcard ${flipped ? 'flipped' : ''} ${mastered ? 'mastered-card' : ''}" data-fc-id="${escapeHtml(cardId)}" role="button" tabindex="0">
                      <div>
                        <div class="flex-between">
                          <div class="fc-word">「${escapeHtml(g.word)}」</div>
                          ${mastered ? `<span class="badge badge-jade" style="font-size:0.72rem;">✅ 已熟記</span>` : ''}
                        </div>
                        <div class="fc-quote">${escapeHtml(g.quote)}</div>
                        ${flipped ? `<div class="fc-meaning">✨ 語譯：${escapeHtml(g.meaning)}</div>` : ''}
                      </div>
                      <div class="fc-footer">
                        <span class="fc-hint">${flipped ? '👆 點擊蓋回' : '👆 點擊翻面'}</span>
                        <button type="button" class="btn-fc-master ${mastered ? 'is-mastered' : ''}" data-master-id="${escapeHtml(cardId)}">
                          ${mastered ? '🔁 改待重溫' : '✅ 標記已熟記'}
                        </button>
                      </div>
                    </div>
                  `;
                }).join('')}
              </div>
            `}
          ` : ''}

          ${state.studyTab === 'content-cards' ? `
            <div class="hint-panel mb-2" style="font-size:0.86rem;">
              🧠 <strong>內容精讀翻卡（Quizlet 概念）</strong>：涵蓋本篇<strong>段落結構</strong>、<strong>寫作與修辭</strong>及<strong>主旨與人物</strong>必考精粹。先看正面提問思考，再點擊翻面核對要點！
            </div>
            <div class="flex-between mb-2">
              <div class="flex-gap" style="gap:6px;">
                ${contentCats.map((cat) => `
                  <button type="button" class="btn btn-sm ${state.contentFcCat === cat ? 'btn-primary' : 'btn-outline'} btn-cfc-cat" data-cfcat="${escapeHtml(cat)}">
                    ${cat === 'ALL' ? `全部類別（${contentCards.length}）` : escapeHtml(cat)}
                  </button>
                `).join('')}
              </div>
              <div class="flex-gap" style="gap:6px;">
                <span class="badge badge-jade">✅ 已熟記 ${contentMasteredCount}/${contentCards.length}</span>
                <button type="button" class="btn btn-sm ${state.fcFilter === 'unmastered' ? 'btn-gold' : 'btn-outline'} btn-fc-filter" data-fcf="${state.fcFilter === 'unmastered' ? 'all' : 'unmastered'}">
                  ${state.fcFilter === 'unmastered' ? '顯示全部' : '🔁 只看待重溫'}
                </button>
                <button type="button" class="btn btn-outline btn-sm" id="btnFlipAllOpen">全部翻開</button>
                <button type="button" class="btn btn-outline btn-sm" id="btnFlipAllClose">全部蓋上</button>
              </div>
            </div>
            ${visibleContent.length === 0 ? `
              <div class="card-subtle" style="text-align:center;padding:28px;">
                <div style="font-size:2rem;">🌟</div>
                <strong style="color:var(--jade);">此篩選範圍內的內容翻卡已全部掌握！</strong>
              </div>
            ` : `
              <div class="content-fc-grid">
                ${visibleContent.map(({ c, cardId, mastered }) => {
                  const flipped = state.flippedCards.has(cardId);
                  return `
                    <div class="flashcard content-flashcard ${flipped ? 'flipped' : ''} ${mastered ? 'mastered-card' : ''}" data-fc-id="${escapeHtml(cardId)}" role="button" tabindex="0">
                      <div>
                        <div class="flex-between mb-1">
                          <span class="badge badge-indigo">${escapeHtml(c.category)}</span>
                          ${mastered ? `<span class="badge badge-jade">✅ 已熟記</span>` : ''}
                        </div>
                        <div class="cfc-front">${escapeHtml(c.front)}</div>
                        ${c.quote ? `<div class="fc-quote">「${escapeHtml(c.quote)}」</div>` : ''}
                        ${flipped ? `<div class="cfc-back">${escapeHtml(c.back)}</div>` : ''}
                      </div>
                      <div class="fc-footer">
                        <span class="fc-hint">${flipped ? '👆 點擊蓋回' : '👆 點擊翻面看精讀要點'}</span>
                        <button type="button" class="btn-fc-master ${mastered ? 'is-mastered' : ''}" data-master-id="${escapeHtml(cardId)}">
                          ${mastered ? '🔁 改待重溫' : '✅ 標記已熟記'}
                        </button>
                      </div>
                    </div>
                  `;
                }).join('')}
              </div>
            `}
          ` : ''}

          ${state.studyTab === 'qa-guide' ? `
            <div class="hint-panel mb-3" style="font-size:0.86rem;">
              📝 <strong>短答與長答精讀溫習（純溫習・不設評分）</strong>：每題提供三層漸進式輔助——先看「<strong>🧭 作答步驟</strong>」掌握審題框架，有需要再開「<strong>💡 作答提示</strong>」，最後核對「<strong>📌 點列答案</strong>」。故意不提供完整段落範文，助你訓練以自己文字串連得分點！
            </div>
            <div class="flex-between mb-3">
              <div class="flex-gap" style="gap:6px;">
                <button type="button" class="btn btn-sm ${state.qaKindFilter === 'all' ? 'btn-primary' : 'btn-outline'} btn-qa-filter" data-qaf="all">全部題目（${qaGuide.length}）</button>
                ${pastQaCount > 0 ? `<button type="button" class="btn btn-sm ${state.qaKindFilter === 'past' ? 'btn-dse-past' : 'btn-outline'} btn-qa-filter" data-qaf="past">🏛️ 只看歷屆試題（${pastQaCount}）</button>` : ''}
                <button type="button" class="btn btn-sm ${state.qaKindFilter === 'short' ? 'btn-primary' : 'btn-outline'} btn-qa-filter" data-qaf="short">💡 短答題（${qaGuide.filter((x) => x.kind === 'short').length}）</button>
                <button type="button" class="btn btn-sm ${state.qaKindFilter === 'long' ? 'btn-primary' : 'btn-outline'} btn-qa-filter" data-qaf="long">🏆 長答題（${qaGuide.filter((x) => x.kind === 'long').length}）</button>
              </div>
              <div class="flex-gap" style="gap:6px;">
                <button type="button" class="btn btn-outline btn-sm" id="btnQaExpandAll">展開全部要點</button>
                <button type="button" class="btn btn-outline btn-sm" id="btnQaCollapseAll">全部摺疊自測</button>
              </div>
            </div>
            ${visibleQa.length === 0 ? `<p class="text-muted">本篇暫未有此類型的精讀問答題。</p>` : visibleQa.map((qa, idx) => {
              const openObj = state.qaOpenState[qa.id] || {};
              return `
                <article class="qa-study-card mb-3">
                  <div class="flex-between mb-1">
                    <div class="flex-gap" style="gap:6px;">
                      ${renderPastPaperBadge(qa)}
                      <span class="badge ${qa.kind === 'long' ? 'badge-gold' : 'badge-indigo'}">${qa.kind === 'long' ? '🏆 長答溫習' : '💡 短答溫習'}・${escapeHtml(qa.marks)}</span>
                      <span class="badge badge-muted">${escapeHtml(qa.tag)}</span>
                    </div>
                    <span class="text-muted" style="font-size:0.8rem;">第 ${idx + 1} 題（純溫習・不評分）</span>
                  </div>
                  <div class="qa-study-q">${escapeHtml(qa.question)}</div>

                  <div class="qa-tier-bar">
                    <button type="button" class="btn btn-sm ${openObj.step ? 'btn-primary' : 'btn-outline'} btn-qa-tier" data-qaid="${escapeHtml(qa.id)}" data-tier="step">
                      🧭 ${openObj.step ? '隱藏' : '查看'}① 作答步驟
                    </button>
                    <button type="button" class="btn btn-sm ${openObj.hint ? 'btn-jade' : 'btn-outline'} btn-qa-tier" data-qaid="${escapeHtml(qa.id)}" data-tier="hint">
                      💡 ${openObj.hint ? '隱藏' : '查看'}② 作答提示
                    </button>
                    <button type="button" class="btn btn-sm ${openObj.bullets ? 'btn-gold' : 'btn-outline'} btn-qa-tier" data-qaid="${escapeHtml(qa.id)}" data-tier="bullets">
                      📌 ${openObj.bullets ? '隱藏' : '核對'}③ 點列答案（${(qa.bullets || []).length} 點）
                    </button>
                  </div>

                  ${openObj.step ? `
                    <div class="qa-tier-box step mt-2">
                      <strong>🧭 第一步｜作答步驟（審題框架）</strong>
                      <div style="white-space:pre-line;margin-top:4px;">${escapeHtml(qa.steps)}</div>
                    </div>
                  ` : ''}

                  ${openObj.hint ? `
                    <div class="qa-tier-box hint mt-2">
                      <strong>💡 第二步｜作答提示（思考線索）</strong>
                      <div style="white-space:pre-line;margin-top:4px;">${escapeHtml(qa.hint)}</div>
                    </div>
                  ` : ''}

                  ${openObj.bullets ? `
                    <div class="qa-tier-box bullets mt-2">
                      <strong>📌 第三步｜點列答案（得分要點，請嘗試以自己文句串連）</strong>
                      <ul class="qa-bullet-list">
                        ${(qa.bullets || []).map((pt) => `<li>${escapeHtml(pt)}</li>`).join('')}
                      </ul>
                    </div>
                  ` : ''}
                </article>
              `;
            }).join('')}
          ` : ''}

          ${state.studyTab === 'glossary' ? `
            <div class="table-wrap">
              <table class="data-table">
                <thead><tr><th>字詞</th><th>原文例句</th><th>HKDSE 標準語譯</th></tr></thead>
                <tbody>
                  ${glossary.map((g) => `
                    <tr>
                      <td><strong style="color:var(--cinnabar);font-size:1.05rem;">${escapeHtml(g.word)}</strong></td>
                      <td class="text-serif">${escapeHtml(g.quote)}</td>
                      <td><strong>${escapeHtml(g.meaning)}</strong></td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            </div>
          ` : ''}

          ${state.studyTab === 'diagram' ? `
            <div class="mt-2">${tool.diagramSvg || ''}</div>
            <p class="text-muted mt-2" style="text-align:center;">溫習完結構圖後，可切換至「🧠 內容精讀翻卡」或「📝 短長答溫習」鞏固記憶！</p>
          ` : ''}
        </div>
      </div>
    `;

    document.getElementById('btnBackToModes').onclick = () => {
      if (isTeacherUser) {
        navigate(state.user.role === 'admin' ? 'super-admin' : state.user.role === 'teacher' ? 'general-teacher' : 'guest-teacher-hub');
      } else {
        navigate('passage-hub');
      }
    };
    document.querySelectorAll('[data-stab]').forEach((btn) => {
      btn.onclick = () => {
        state.studyTab = btn.dataset.stab;
        state.flippedCards = new Set();
        renderStudyTool(root);
      };
    });
    document.querySelectorAll('[data-fc-id]').forEach((card) => {
      card.onclick = (e) => {
        if (e.target.closest('.btn-fc-master')) return;
        const cid = card.dataset.fcId;
        if (state.flippedCards.has(cid)) state.flippedCards.delete(cid);
        else state.flippedCards.add(cid);
        renderStudyTool(root);
      };
    });
    document.querySelectorAll('.btn-fc-master').forEach((btn) => {
      btn.onclick = (e) => {
        e.stopPropagation();
        const nowMastered = QXF.Storage.toggleMasteredCard(state.user, passage.id, btn.dataset.masterId);
        toast(nowMastered ? '✅ 已標記為「已熟記」！' : '🔁 已移回「待重溫」清單。');
        renderStudyTool(root);
      };
    });
    document.querySelectorAll('.btn-fc-filter').forEach((btn) => {
      btn.onclick = () => { state.fcFilter = btn.dataset.fcf; renderStudyTool(root); };
    });
    document.querySelectorAll('.btn-cfc-cat').forEach((btn) => {
      btn.onclick = () => { state.contentFcCat = btn.dataset.cfcat; renderStudyTool(root); };
    });

    const openAll = document.getElementById('btnFlipAllOpen');
    if (openAll) {
      openAll.onclick = () => {
        if (state.studyTab === 'flashcards') visibleVocab.forEach((x) => state.flippedCards.add(x.cardId));
        else if (state.studyTab === 'content-cards') visibleContent.forEach((x) => state.flippedCards.add(x.cardId));
        renderStudyTool(root);
      };
    }
    const closeAll = document.getElementById('btnFlipAllClose');
    if (closeAll) closeAll.onclick = () => { state.flippedCards.clear(); renderStudyTool(root); };

    document.querySelectorAll('.btn-qa-filter').forEach((btn) => {
      btn.onclick = () => { state.qaKindFilter = btn.dataset.qaf; renderStudyTool(root); };
    });
    document.querySelectorAll('.btn-qa-tier').forEach((btn) => {
      btn.onclick = () => {
        const id = btn.dataset.qaid;
        const tier = btn.dataset.tier;
        state.qaOpenState[id] = Object.assign({}, state.qaOpenState[id]);
        state.qaOpenState[id][tier] = !state.qaOpenState[id][tier];
        renderStudyTool(root);
      };
    });
    const qaExp = document.getElementById('btnQaExpandAll');
    if (qaExp) {
      qaExp.onclick = () => {
        visibleQa.forEach((q) => { state.qaOpenState[q.id] = { step: true, hint: true, bullets: true }; });
        renderStudyTool(root);
      };
    }
    const qaCol = document.getElementById('btnQaCollapseAll');
    if (qaCol) {
      qaCol.onclick = () => {
        visibleQa.forEach((q) => { state.qaOpenState[q.id] = { step: false, hint: false, bullets: false }; });
        renderStudyTool(root);
      };
    }
  }

  // =========================================================================
  // 學生專屬：⏱️ 自訂 DSE 限時模擬卷（獨立篇章／子篇自由複選 ＋ 15/20/30/45 分鐘重賞）
  // =========================================================================
  function renderCustomMockSetup(root) {
    const units = getSelectableExamUnits();
    const tiers = QXF.CONFIG.CUSTOM_MOCK_TIERS || [];
    const cm = state.customMock;
    const validIds = new Set(units.map((u) => u.unitId));
    cm.selectedUnits = (cm.selectedUnits || []).filter((id) => validIds.has(id));
    if (!cm.selectedUnits.length && units.length) cm.selectedUnits = [units[0].unitId];
    const activeTier = tiers.find((t) => t.minutes === cm.durationMin) || tiers[1] || tiers[0];

    const standaloneUnits = units.filter((u) => !u.isSubtopic);
    const subGroupsMap = new Map();
    units.filter((u) => u.isSubtopic).forEach((u) => {
      if (!subGroupsMap.has(u.passageId)) {
        subGroupsMap.set(u.passageId, { passageId: u.passageId, title: u.parentTitle, items: [] });
      }
      subGroupsMap.get(u.passageId).items.push(u);
    });
    const subGroups = Array.from(subGroupsMap.values());

    root.innerHTML = `
      <div class="card mb-3" style="border-top:5px solid var(--gold);">
        <div class="flex-between mb-2">
          <div>
            <span class="badge badge-gold">⏱️ 自訂 DSE 限時模擬卷</span>
            <h2 class="text-serif" style="margin:6px 0 4px;color:var(--indigo-900);font-size:1.5rem;">自由配搭篇章與時限・隨機組卷計時重賞</h2>
            <p class="text-muted" style="margin:0;">針對測驗範圍任選 1 篇或多篇（《論仁》、《論孝》、《論君子》已獨立拆分，日後《唐詩三首》及《詞三首》亦將分首選取），系統自動混合各類題型並優先抽出新題與錯題。</p>
          </div>
          <button type="button" class="btn btn-outline btn-sm" id="btnBackFromCustomMock">← 返回大廳</button>
        </div>

        <div class="card-subtle mt-3 mb-3">
          <div class="flex-between mb-2">
            <strong style="color:var(--indigo-900);font-size:1rem;">① 選擇考試篇章範圍（可單選 1 篇，或自由複選多篇）</strong>
            <span class="badge badge-indigo">已選 ${cm.selectedUnits.length} 項</span>
          </div>

          <div class="mock-unit-grid mb-2">
            ${standaloneUnits.map((u) => {
              const checked = cm.selectedUnits.includes(u.unitId);
              return `
                <button type="button" class="mock-unit-chip ${checked ? 'active' : ''}" data-unit-id="${escapeHtml(u.unitId)}">
                  <span style="font-size:1.15rem;">${u.icon}</span>
                  <div>
                    <div style="font-weight:800;">${escapeHtml(u.label)}</div>
                    <div style="font-size:0.75rem;opacity:0.78;">${escapeHtml(u.parentTitle)}</div>
                  </div>
                  <span class="mock-chk-mark">${checked ? '✅' : '○'}</span>
                </button>
              `;
            }).join('')}
          </div>

          ${subGroups.map((grp) => {
            const allChecked = grp.items.every((it) => cm.selectedUnits.includes(it.unitId));
            return `
              <div class="mock-subgroup-box mt-2">
                <div class="flex-between mb-2">
                  <strong style="font-size:0.9rem;color:var(--indigo-900);">📜 ${escapeHtml(grp.title)}（已拆分為獨立子篇，可單獨或複選）</strong>
                  <button type="button" class="btn btn-outline btn-sm btn-toggle-subgroup" data-sg-pid="${escapeHtml(grp.passageId)}">
                    ${allChecked ? '取消全選' : '全選本組三則'}
                  </button>
                </div>
                <div class="mock-unit-grid">
                  ${grp.items.map((u) => {
                    const checked = cm.selectedUnits.includes(u.unitId);
                    return `
                      <button type="button" class="mock-unit-chip ${checked ? 'active' : ''}" data-unit-id="${escapeHtml(u.unitId)}">
                        <span style="font-size:1.15rem;">${u.icon}</span>
                        <div>
                          <div style="font-weight:800;">${escapeHtml(u.label)}</div>
                          <div style="font-size:0.75rem;opacity:0.78;">獨立子篇</div>
                        </div>
                        <span class="mock-chk-mark">${checked ? '✅' : '○'}</span>
                      </button>
                    `;
                  }).join('')}
                </div>
              </div>
            `;
          }).join('')}
        </div>

        <div class="card-subtle mb-3">
          <strong style="color:var(--indigo-900);font-size:1rem;display:block;margin-bottom:10px;">② 選擇限時與試卷份量（時間越長・題量越豐・積分獎賞越重！）</strong>
          <div class="mock-tier-grid">
            ${tiers.map((t) => {
              const active = t.minutes === cm.durationMin;
              return `
                <button type="button" class="mock-tier-card ${active ? 'active' : ''}" data-tier-min="${t.minutes}">
                  <div class="flex-between mb-1">
                    <span style="font-weight:900;font-size:1.12rem;color:var(--indigo-900);">⏱️ ${t.minutes} 分鐘</span>
                    <span class="badge ${t.minutes >= 30 ? 'badge-gold' : 'badge-indigo'}">${t.multiplier}× 積分</span>
                  </div>
                  <div style="font-weight:800;font-size:0.92rem;color:var(--cinnabar);margin-bottom:4px;">${escapeHtml(t.label)} ・ 隨機 ${t.totalQ} 題</div>
                  <div class="text-muted" style="font-size:0.79rem;line-height:1.45;">${escapeHtml(t.desc)}</div>
                  ${t.bonusXp > 0 ? `<div class="mt-1"><span class="badge badge-jade" style="font-size:0.74rem;">🎁 達標再賞 +${t.bonusXp} XP</span></div>` : ''}
                </button>
              `;
            }).join('')}
          </div>
        </div>

        <div class="card-subtle mb-3">
          <strong style="color:var(--indigo-900);font-size:1rem;display:block;margin-bottom:10px;">③ 題型與抽題偏好</strong>
          <div class="flex-between" style="gap:10px;">
            <div class="flex-gap" style="gap:8px;">
              <button type="button" class="btn btn-sm ${cm.style === 'mixed' ? 'btn-primary' : 'btn-outline'} btn-mock-style" data-mstyle="mixed">🔀 全題型混合（依時限自動配搭短長答，推薦）</button>
              <button type="button" class="btn btn-sm ${cm.style === 'objective' ? 'btn-primary' : 'btn-outline'} btn-mock-style" data-mstyle="objective">⚡ 純客觀題快改（選擇・填充・配對・判斷・摘錄）</button>
            </div>
            <label style="display:inline-flex;align-items:center;gap:6px;font-size:0.86rem;font-weight:700;color:#991b1b;cursor:pointer;">
              <input type="checkbox" id="chkMockPreferPast" ${cm.preferPast ? 'checked' : ''} />
              <span>🏛️ 優先納入歷屆 DSE 真題</span>
            </label>
          </div>
        </div>

        <div class="hint-panel mb-3" style="font-size:0.85rem;">
          🛡️ <strong>計時與重賞護榜規則：</strong>倒數歸零時系統將自動結算交卷；準確率達 <strong>≥ ${activeTier.minAcc}%</strong> 即完整觸發 <strong>${activeTier.multiplier}× 時長倍率${activeTier.bonusXp > 0 ? ` ＋ ${activeTier.bonusXp} XP 完卷重賞` : ''}</strong>（未達 ${activeTier.minAcc}% 仍獲基礎鼓勵分，保護金榜公平）。
        </div>

        <div style="text-align:center;">
          <button type="button" class="btn btn-gold" id="btnLaunchCustomMock" style="font-size:1.05rem;padding:13px 28px;">
            🚀 生成隨機試卷並開始計時（${activeTier.minutes} 分鐘・約 ${activeTier.totalQ} 題・${activeTier.multiplier}× 積分）➔
          </button>
        </div>
      </div>
    `;

    document.getElementById('btnBackFromCustomMock').onclick = () => navigate('passage-select');
    root.querySelectorAll('[data-unit-id]').forEach((btn) => {
      btn.onclick = () => {
        const uid = btn.dataset.unitId;
        const idx = cm.selectedUnits.indexOf(uid);
        if (idx >= 0) {
          if (cm.selectedUnits.length <= 1) { toast('請至少保留選擇一個篇章範圍！'); return; }
          cm.selectedUnits.splice(idx, 1);
        } else {
          cm.selectedUnits.push(uid);
        }
        renderCustomMockSetup(root);
      };
    });
    root.querySelectorAll('.btn-toggle-subgroup').forEach((btn) => {
      btn.onclick = () => {
        const pid = btn.dataset.sgPid;
        const grpItems = units.filter((u) => u.passageId === pid).map((u) => u.unitId);
        const allIn = grpItems.every((id) => cm.selectedUnits.includes(id));
        if (allIn) {
          const rest = cm.selectedUnits.filter((id) => !grpItems.includes(id));
          if (!rest.length) { toast('請至少保留選擇一個篇章範圍！'); return; }
          cm.selectedUnits = rest;
        } else {
          grpItems.forEach((id) => { if (!cm.selectedUnits.includes(id)) cm.selectedUnits.push(id); });
        }
        renderCustomMockSetup(root);
      };
    });
    root.querySelectorAll('[data-tier-min]').forEach((btn) => {
      btn.onclick = () => {
        cm.durationMin = Number(btn.dataset.tierMin);
        renderCustomMockSetup(root);
      };
    });
    root.querySelectorAll('.btn-mock-style').forEach((btn) => {
      btn.onclick = () => {
        cm.style = btn.dataset.mstyle;
        renderCustomMockSetup(root);
      };
    });
    const pastChk = document.getElementById('chkMockPreferPast');
    if (pastChk) pastChk.onchange = () => { cm.preferPast = Boolean(pastChk.checked); };
    document.getElementById('btnLaunchCustomMock').onclick = (e) => startCustomTimedMock(e.currentTarget);
  }

  async function startCustomTimedMock(btnEl) {
    const units = getSelectableExamUnits();
    const cm = state.customMock;
    const selectedObjs = units.filter((u) => (cm.selectedUnits || []).includes(u.unitId));
    if (!selectedObjs.length) { toast('請先勾選至少一個篇章！'); return; }

    const tiers = QXF.CONFIG.CUSTOM_MOCK_TIERS || [];
    const tier = tiers.find((t) => t.minutes === cm.durationMin) || tiers[1] || tiers[0];

    // 按需載入所選篇章完整題庫
    const neededPids = Array.from(new Set(selectedObjs.map((u) => u.passageId)));
    const isGuest = !state.user || state.user.role === 'guest';
    if (!isGuest && QXF.Storage.isTokenValid()) {
      const oldText = btnEl ? btnEl.textContent : '';
      if (btnEl) { btnEl.disabled = true; btnEl.textContent = '⏳ 正在載入完整題庫並隨機組卷……'; }
      for (let i = 0; i < neededPids.length; i++) {
        if (!QXF.Storage.isPassageFullLoaded(neededPids[i])) {
          const r = await QXF.Storage.ensurePassageLoaded(neededPids[i]);
          if (!r || !r.ok) {
            if (btnEl) { btnEl.disabled = false; btnEl.textContent = oldText; }
            toast((r && r.error) || '無法載入篇章題庫，請重試。');
            return;
          }
        }
      }
      if (btnEl) { btnEl.disabled = false; btnEl.textContent = oldText; }
    }

    const objModes = ['vocab-mc', 'vocab-fill', 'vocab-match', 'trans-mc', 'analysis-mc', 'analysis-fill'];
    const subjModes = ['trans-fill', 'analysis-table', 'short-answer'];
    const longModes = ['long-answer'];

    const smartPickBucket = (list, count) => {
      if (!list.length || count <= 0) return [];
      if (cm.preferPast) {
        const past = list.filter((q) => Boolean(q && q.pastPaper));
        const reg = list.filter((q) => !q || !q.pastPaper);
        const pickedPast = QXF.Storage.selectSmartQuestions(state.user, past, Math.min(past.length, Math.max(1, Math.ceil(count * 0.45))));
        const remain = count - pickedPast.length;
        const pickedReg = remain > 0 ? QXF.Storage.selectSmartQuestions(state.user, reg, remain) : [];
        const combined = pickedPast.concat(pickedReg);
        if (combined.length < count) {
          const used = new Set(combined.map((x) => x.id));
          const extra = QXF.Storage.selectSmartQuestions(state.user, past.filter((x) => !used.has(x.id)), count - combined.length);
          return combined.concat(extra);
        }
        return combined;
      }
      return QXF.Storage.selectSmartQuestions(state.user, list, count);
    };

    const unitPools = selectedObjs.map((u) => {
      const p = QXF.DATA && QXF.DATA[u.passageId];
      const tag = `${u.icon} ${u.label}`;
      const collect = (modes) => {
        const arr = [];
        const seen = new Set();
        if (!p || !p.questions) return arr;
        modes.forEach((mid) => {
          (p.questions[mid] || []).forEach((q) => {
            if (!q || (q.id && seen.has(q.id))) return;
            if (u.isSubtopic) {
              const subs = getQuestionSubtopics(u.passageId, q);
              if (!subs.includes(u.subKey)) return;
            }
            if (q.id) seen.add(q.id);
            arr.push(Object.assign({}, q, { _tag: tag, _passageId: u.passageId, _passageTitle: u.label, _modeId: mid }));
          });
        });
        return arr;
      };
      return {
        unit: u,
        obj: collect(objModes),
        subj: collect(subjModes),
        lng: collect(longModes)
      };
    });

    const wantLong = cm.style === 'objective' ? 0 : tier.longQ;
    const wantSubj = cm.style === 'objective' ? 0 : tier.subjQ;
    const wantObj = Math.max(1, tier.totalQ - wantSubj - wantLong);

    const distributePick = (bucketKey, totalNeed, usedIds) => {
      if (totalNeed <= 0) return [];
      const out = [];
      const perUnit = Math.floor(totalNeed / unitPools.length);
      let rem = totalNeed % unitPools.length;
      const shuffledPools = shuffleArray(unitPools);
      shuffledPools.forEach((up) => {
        const quota = perUnit + (rem > 0 ? 1 : 0);
        if (rem > 0) rem -= 1;
        const avail = up[bucketKey].filter((q) => !q.id || !usedIds.has(q.id));
        const got = smartPickBucket(avail, quota);
        got.forEach((q) => { if (q.id) usedIds.add(q.id); out.push(q); });
      });
      if (out.length < totalNeed) {
        const allLeft = unitPools.reduce((acc, up) => acc.concat(up[bucketKey]), []).filter((q) => !q.id || !usedIds.has(q.id));
        smartPickBucket(allLeft, totalNeed - out.length).forEach((q) => { if (q.id) usedIds.add(q.id); out.push(q); });
      }
      return out;
    };

    const usedIds = new Set();
    const pickedLong = distributePick('lng', wantLong, usedIds);
    const pickedSubj = distributePick('subj', wantSubj, usedIds);
    const pickedObj = distributePick('obj', wantObj + (wantLong - pickedLong.length) + (wantSubj - pickedSubj.length), usedIds);

    // 題序按 DSE 卷一習慣：客觀題先熱身 → 句譯／短答 → 長答壓軸
    const finalRaw = shuffleArray(pickedObj).concat(shuffleArray(pickedSubj)).concat(pickedLong);
    if (!finalRaw.length) {
      toast('所選範圍暫時沒有符合條件的題目，請勾選更多篇章或切換為全題型混合！');
      return;
    }

    const questions = finalRaw.map((q) => randomizeSingleQuestion(q, selectedObjs.length > 1 || selectedObjs[0].isSubtopic ? q._tag : ''));
    const scopeTitle = selectedObjs.map((u) => u.label).join('＋');
    const recPassageId = neededPids.length === 1 ? neededPids[0] : 'cross';

    launchQuizWithList({
      passageId: recPassageId,
      passageTitle: `⏱️ 自訂限時模擬（${scopeTitle}）`,
      modeId: `custom-mock-${tier.minutes}m`,
      modeTitle: `${tier.minutes} 分鐘${tier.label}（${questions.length} 題・${tier.multiplier}× 積分）`,
      questions,
      xpMultiplier: tier.multiplier,
      bonusXp: tier.bonusXp,
      timeLimitSec: tier.minutes * 60,
      minAccForBonus: tier.minAcc,
      timedTierLabel: `${tier.minutes} 分鐘${tier.label}`
    });
  }

  // =========================================================================
  // 隨機洗牌核心 + 單篇模式 / 跨篇大考 / 今日強心 5 題 / 60 秒極速強攻賽
  // =========================================================================
  function shuffleArray(arr) {
    const copy = arr.slice();
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = copy[i]; copy[i] = copy[j]; copy[j] = tmp;
    }
    return copy;
  }

  function seededShuffle(arr, seedStr) {
    let seed = 0;
    for (let i = 0; i < seedStr.length; i++) seed = (seed * 31 + seedStr.charCodeAt(i)) >>> 0;
    const rand = () => {
      seed = (1664525 * seed + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    const copy = arr.slice();
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      const tmp = copy[i]; copy[i] = copy[j]; copy[j] = tmp;
    }
    return copy;
  }

  // 記錄各練習上一次出現的題目次序與選擇題選項次序，確保每次重玩皆不同
  const lastQuestionOrderMap = new Map();
  const lastOptionOrderMap = new Map();

  function shuffleAvoidingRepeat(arr, key, getSignature) {
    if (!Array.isArray(arr) || arr.length <= 1) return (arr || []).slice();
    const prevSig = key ? lastQuestionOrderMap.get(key) : null;
    let mixed = shuffleArray(arr);
    if (prevSig) {
      for (let attempt = 0; attempt < 12; attempt++) {
        const sig = getSignature(mixed);
        if (sig !== prevSig) break;
        mixed = shuffleArray(arr);
      }
    }
    if (key) lastQuestionOrderMap.set(key, getSignature(mixed));
    return mixed;
  }

  function randomizeSingleQuestion(orig, passageTag) {
    const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];
    const q = JSON.parse(JSON.stringify(orig));
    if (passageTag) q._passageTag = passageTag;
    if (q.prompt) {
      q.prompt = q.prompt.replace(/【綜合題\s*\d+・/g, '【綜合測驗・');
    }
    if (q.type === 'mc' && Array.isArray(q.options)) {
      const tagged = q.options.map((opt, idx) => ({
        origIdx: idx,
        body: String(opt).replace(/^[A-F]\.\s*/, ''),
        isCorrect: idx === q.answerIndex
      }));
      const prevOptSig = q.id ? lastOptionOrderMap.get(q.id) : null;
      let mixed = shuffleArray(tagged);
      if (prevOptSig && tagged.length > 1) {
        for (let attempt = 0; attempt < 12; attempt++) {
          const sig = mixed.map((item) => item.origIdx).join(',');
          if (sig !== prevOptSig) break;
          mixed = shuffleArray(tagged);
        }
      }
      if (q.id) lastOptionOrderMap.set(q.id, mixed.map((item) => item.origIdx).join(','));
      q.options = mixed.map((item, idx) => `${LETTERS[idx] || idx + 1}. ${item.body}`);
      q.answerIndex = mixed.findIndex((item) => item.isCorrect);
    }
    if (q.type === 'match' && Array.isArray(q.pairs) && q.pairs.length > 1) {
      q.pairs = shuffleArray(q.pairs);
    }
    return q;
  }

  function prepareRandomizedQuestions(rawList, sessionKey) {
    const ordered = shuffleAvoidingRepeat(rawList, sessionKey, (list) => list.map((q) => q.id || q.prompt).join('|'));
    return ordered.map((q) => randomizeSingleQuestion(q));
  }

  function launchQuizWithList({ passageId, passageTitle, modeId, modeTitle, questions, xpMultiplier = 1, bonusXp = 0, assignmentId = '', assignmentTitle = '', timeLimitSec = 0, minAccForBonus = 0, timedTierLabel = '' }) {
    state.quiz = {
      passageId,
      passageTitle,
      modeId,
      modeTitle,
      assignmentId,
      assignmentTitle,
      questions,
      xpMultiplier,
      bonusXp,
      timeLimitSec: Number(timeLimitSec || 0),
      timeRemainingSec: Number(timeLimitSec || 0),
      minAccForBonus: Number(minAccForBonus || 0),
      timedTierLabel: timedTierLabel || '',
      timedOut: false,
      currentIndex: 0,
      results: [],
      totalScore: 0,
      maxTotalScore: questions.reduce((acc, q) => acc + Number(q.maxScore || 1), 0),
      streak: 0,
      bestStreak: 0,
      startedAt: Date.now(),
      elapsedSec: 0,
      finished: false,
      currentGraded: null,
      showStepHint: false,
      showContentHint: false,
      draftMc: -1,
      draftJudge: [],
      matchState: null
    };
    initMatchStateIfNeeded();
    navigate('quiz');
    startQuizTimer();
  }

  function startQuizSession(passageId, modeId, opts) {
    const passage = QXF.DATA[passageId];
    const meta = MODE_META.find((m) => m.id === modeId);
    const rawList = (passage && passage.questions[modeId]) || [];
    if (!rawList.length) { toast('此模式暫未有題目。'); return; }
    const isTeacherPreview = Boolean(opts && opts.teacherPreview);
    const drawMode = isTeacherPreview ? 'all' : QXF.Storage.getQuizDrawMode();
    const limit = drawMode === 'smart' ? (SMART_DRAW_LIMITS[modeId] || 0) : 0;
    const picked = QXF.Storage.selectSmartQuestions(state.user, rawList, limit);
    const randomized = picked.map((q) => randomizeSingleQuestion(q));

    launchQuizWithList({
      passageId,
      passageTitle: passage.title,
      modeId,
      modeTitle: (meta ? meta.title : modeId) + (isTeacherPreview ? '（老師試玩預覽・不計分）' : ''),
      questions: randomized,
      xpMultiplier: modeId === 'comprehensive' ? 1.15 : 1
    });
  }

  // ---- 啟動老師指派限期測驗（支援多篇／分首自由複選、限時倒數自動收卷，及「各人隨機防抄襲／全班統一試題」） ----
  function startAssignmentQuiz(asn) {
    if (!asn) return;
    const objectiveModes = ['vocab-mc', 'vocab-fill', 'trans-mc', 'analysis-mc', 'analysis-fill'];
    const allModes = MODE_META.map((m) => m.id);
    const allUnits = getSelectableExamUnits();
    let pool = [];
    const seenKeys = new Set();

    const pushUnique = (pid, mid, q, tag) => {
      if (!q) return;
      const key = `${pid}:${q.id || q.prompt}`;
      if (seenKeys.has(key)) return;
      seenKeys.add(key);
      const p = QXF.DATA && QXF.DATA[pid];
      pool.push(Object.assign({}, q, {
        _tag: tag || (p ? p.title : pid),
        _passageId: pid,
        _passageTitle: p ? p.title : pid,
        _modeId: mid || q._modeId || asn.modeId
      }));
    };

    const collectFromPassage = (pid, allowedSubKeys, unitLabelMap) => {
      const p = QXF.DATA && QXF.DATA[pid];
      if (!p || !p.questions) return;
      const filterMatch = (q) => {
        if (!allowedSubKeys || !allowedSubKeys.length) return { ok: true, tag: p.title || pid };
        const qSubs = getQuestionSubtopics(pid, q);
        const hitSub = qSubs.find((s) => allowedSubKeys.includes(s));
        if (!hitSub) return { ok: false, tag: '' };
        return { ok: true, tag: (unitLabelMap && unitLabelMap[hitSub]) || p.title || pid };
      };

      if (asn.modeId === 'past-paper') {
        getPassagePastPaperQuestions(p).forEach((q) => {
          const m = filterMatch(q);
          if (m.ok) pushUnique(pid, q._modeId || 'past-paper', q, m.tag);
        });
      } else if (asn.modeId === 'objective-mix') {
        objectiveModes.forEach((mid) => {
          (p.questions[mid] || []).forEach((q) => {
            const m = filterMatch(q);
            if (m.ok) pushUnique(pid, mid, q, m.tag);
          });
        });
      } else if (asn.modeId === 'all-mix') {
        allModes.forEach((mid) => {
          (p.questions[mid] || []).forEach((q) => {
            const m = filterMatch(q);
            if (m.ok) pushUnique(pid, mid, q, m.tag);
          });
        });
      } else {
        (p.questions[asn.modeId] || []).forEach((q) => {
          const m = filterMatch(q);
          if (m.ok) pushUnique(pid, asn.modeId, q, m.tag);
        });
      }
    };

    const unitIds = Array.isArray(asn.unitIds) ? asn.unitIds.filter(Boolean) : [];
    const showTagOnPrompt = unitIds.length > 1 || (unitIds.length === 1 && unitIds[0].includes(':')) || asn.passageId === 'cross';

    if (unitIds.length > 0) {
      const byPid = new Map();
      const labelMapByPid = new Map();
      unitIds.forEach((uid) => {
        const uObj = allUnits.find((x) => x.unitId === uid);
        const parts = String(uid).split(':');
        const pid = parts[0];
        const subKey = parts[1] || null;
        if (!byPid.has(pid)) byPid.set(pid, []);
        if (!labelMapByPid.has(pid)) labelMapByPid.set(pid, {});
        if (subKey) {
          byPid.get(pid).push(subKey);
          labelMapByPid.get(pid)[subKey] = uObj ? `${uObj.icon} ${uObj.label}` : subKey;
        } else {
          byPid.set(pid, null); // full passage
        }
      });
      byPid.forEach((subKeys, pid) => {
        collectFromPassage(pid, subKeys, labelMapByPid.get(pid));
      });
    } else if (asn.passageId === 'cross') {
      (QXF.CONFIG.PASSAGES || []).filter((p) => p.active).map((p) => p.id).forEach((pid) => collectFromPassage(pid, null, null));
      if (QXF.DATA && QXF.DATA['cross-past'] && QXF.DATA['cross-past'].questions) {
        (QXF.DATA['cross-past'].questions['analysis-mc'] || []).forEach((q) => {
          pushUnique('cross-past', 'analysis-mc', q, '🏛️ 跨篇歷屆真題');
        });
      }
    } else {
      collectFromPassage(asn.passageId, null, null);
    }

    if (asn.pastOnly) {
      const pastPool = pool.filter((q) => Boolean(q && q.pastPaper));
      if (pastPool.length) pool = pastPool;
    }

    if (!pool.length) {
      toast('此測驗範圍暫無可用題目，請通知老師調整設定。');
      return;
    }

    // 依老師設定：random＝各人隨機抽題防抄襲；fixed＝以任務 ID 為種子鎖定全班同一份題目（選項仍洗牌）
    const isRandomDraw = asn.drawMode === 'random';
    const ordered = isRandomDraw ? shuffleArray(pool) : seededShuffle(pool, asn.id || asn.title);
    const limit = asn.questionCount && asn.questionCount > 0 ? Math.min(asn.questionCount, ordered.length) : ordered.length;
    const picked = ordered.slice(0, limit).map((q) => randomizeSingleQuestion(q, showTagOnPrompt ? q._tag : ''));
    const timeLimitMin = Math.max(0, Number(asn.timeLimitMin || 0));

    launchQuizWithList({
      passageId: asn.passageId || (unitIds.length === 1 && !unitIds[0].includes(':') ? unitIds[0] : 'cross'),
      passageTitle: `📌 ${asn.title}`,
      modeId: asn.modeId || 'assignment',
      modeTitle: `${asn.passageTitle}・${asn.modeTitle}${timeLimitMin > 0 ? `（⏱️ 限時 ${timeLimitMin} 分鐘）` : ''}（老師指派）`,
      assignmentId: asn.id,
      assignmentTitle: asn.title,
      questions: picked,
      timeLimitSec: timeLimitMin > 0 ? timeLimitMin * 60 : 0,
      xpMultiplier: 1.15
    });
  }

  // ---- 跨篇 DSE 綜合大考（1.25x 功名積分，動態涵蓋全部已開放篇章＋跨篇歷屆真題）----
  function startCrossExam() {
    const iconFor = (pid) => (pid === 'yueyang' ? '🏯' : pid === 'lunyu' ? '📜' : pid === 'quanxue' ? '📘' : pid === 'xiaoyao' ? '🕊️' : pid === 'lianpo' ? '🛡️' : pid === 'chushi' ? '⚔️' : pid === 'shishuo' ? '🎓' : pid === 'xishan' ? '⛰️' : pid === 'liuguo' ? '🏛️' : pid === 'tangshi' ? '🏔️' : pid === 'cisan' ? '🌊' : pid === 'yuwo' ? '🐟' : '📖');
    const activePids = (QXF.CONFIG.PASSAGES || []).filter((p) => p.active && QXF.DATA && QXF.DATA[p.id]).map((p) => p.id);
    const cp = QXF.DATA['cross-past'] && QXF.DATA['cross-past'].questions ? QXF.DATA['cross-past'].questions['analysis-mc'] : [];
    const pick = (arr, n, tag, pid) => shuffleArray(arr || []).slice(0, n).map((q) => {
      const rq = randomizeSingleQuestion(q, tag);
      if (pid && QXF.DATA[pid]) {
        rq._passageId = pid;
        rq._passageTitle = QXF.DATA[pid].title;
      }
      return rq;
    });

    const crossPastPicked = cp && cp.length ? pick(cp, 2, '🏛️ 跨篇歷屆真題', 'cross-past') : [];
    const combined = [];
    const shuffledPids = shuffleArray(activePids);

    // 每篇至少抽 1 題客觀題（詞解／句譯／內容選擇輪流平均配搭）
    const modesCycle = ['vocab-mc', 'analysis-mc', 'trans-mc'];
    shuffledPids.forEach((pid, i) => {
      const p = QXF.DATA[pid];
      const tag = `${iconFor(pid)} ${p.title}`;
      const m1 = modesCycle[i % modesCycle.length];
      const m2 = modesCycle[(i + 1) % modesCycle.length];
      combined.push(...pick(p.questions[m1], 1, tag, pid));
      if (combined.length + crossPastPicked.length < 9) {
        combined.push(...pick(p.questions[m2], 1, tag, pid));
      }
    });

    // 補足至 9 題客觀／跨篇題 ＋ 1 題摘錄／短答壓軸（合共 10 題）
    const extraObjPool = [];
    activePids.forEach((pid) => {
      const p = QXF.DATA[pid];
      const tag = `${iconFor(pid)} ${p.title}`;
      modesCycle.forEach((mid) => {
        (p.questions[mid] || []).forEach((q) => {
          extraObjPool.push(Object.assign({}, q, { _t: tag, _passageId: pid, _passageTitle: p.title }));
        });
      });
    });
    const usedIds = new Set(combined.concat(crossPastPicked).map((q) => q.id));
    while (combined.length + crossPastPicked.length < 9) {
      const cand = shuffleArray(extraObjPool.filter((q) => !usedIds.has(q.id)))[0];
      if (!cand) break;
      usedIds.add(cand.id);
      combined.push(randomizeSingleQuestion(cand, cand._t));
    }

    const finalePool = [];
    activePids.forEach((pid) => {
      const p = QXF.DATA[pid];
      const tag = `${iconFor(pid)} ${p.title}`;
      ['analysis-fill', 'short-answer'].forEach((mid) => {
        (p.questions[mid] || []).forEach((q) => {
          finalePool.push(Object.assign({}, q, { _t: tag, _passageId: pid, _passageTitle: p.title }));
        });
      });
    });
    const finale = pick(finalePool, 1).map((q) => randomizeSingleQuestion(q, q._t));
    const final10 = combined.slice(0, 9 - crossPastPicked.length).concat(crossPastPicked).concat(finale);
    const pool = shuffleAvoidingRepeat(final10, 'cross:exam', (list) => list.map((q) => q.id).join('|'));

    launchQuizWithList({
      passageId: 'cross',
      passageTitle: '🏆 跨篇 DSE 綜合大考',
      modeId: 'cross-exam',
      modeTitle: '跨篇 10 題實戰（1.25× 積分）',
      questions: pool,
      xpMultiplier: 1.25
    });
  }

  // ---- 今日強心 5 題（每日跨篇快閃打卡任務，動態涵蓋全部已開放篇章）----
  function startDailyChallenge() {
    const todayStr = QXF.Honors ? QXF.Honors.getHkDateStr() : new Date().toISOString().slice(0, 10);
    const iconFor = (pid) => (pid === 'yueyang' ? '🏯' : pid === 'lunyu' ? '📜' : pid === 'quanxue' ? '📘' : pid === 'xiaoyao' ? '🕊️' : pid === 'lianpo' ? '🛡️' : pid === 'chushi' ? '⚔️' : pid === 'shishuo' ? '🎓' : pid === 'xishan' ? '⛰️' : pid === 'liuguo' ? '🏛️' : pid === 'tangshi' ? '🏔️' : pid === 'cisan' ? '🌊' : pid === 'yuwo' ? '🐟' : '📖');
    const activePassages = (QXF.CONFIG.PASSAGES || []).filter((p) => p.active).map((p) => ({ id: p.id, tag: `${iconFor(p.id)} ${p.title}` }));
    const allFast = [];
    activePassages.forEach(({ id, tag }) => {
      const p = QXF.DATA[id];
      if (!p) return;
      ['vocab-mc', 'trans-mc', 'analysis-mc'].forEach((mid) => {
        (p.questions[mid] || []).forEach((q) => {
          allFast.push(Object.assign({}, q, { _tag: tag, _passageId: id, _passageTitle: p.title, _modeId: mid }));
        });
      });
    });
    const dailyFive = seededShuffle(allFast, todayStr).slice(0, 5);
    const picked = shuffleAvoidingRepeat(dailyFive, `daily:${todayStr}`, (list) => list.map((q) => q.id).join('|'))
      .map((q) => randomizeSingleQuestion(q, q._tag));
    const alreadyDone = QXF.Storage.hasCompletedDailyToday(state.user);

    launchQuizWithList({
      passageId: 'daily',
      passageTitle: `🎯 今日強心 5 題（${todayStr}）`,
      modeId: 'daily-challenge',
      modeTitle: alreadyDone ? '每日重溫' : '每日首勝（+50 XP 獎勵）',
      questions: picked,
      xpMultiplier: 1,
      bonusXp: alreadyDone ? 0 : 50
    });
  }

  // ---- 錯題重溫冊：根據題號從題庫還原題目並重新隨機洗牌 ----
  function findOriginalQuestionById(qId) {
    const pids = Object.keys(QXF.DATA || {});
    for (let i = 0; i < pids.length; i++) {
      const p = QXF.DATA[pids[i]];
      if (!p || !p.questions) continue;
      const mids = Object.keys(p.questions);
      for (let j = 0; j < mids.length; j++) {
        const found = (p.questions[mids[j]] || []).find((q) => q.id === qId);
        if (found) {
          return { question: found, passageId: pids[i], passageTitle: p.title, modeId: mids[j] };
        }
      }
    }
    return null;
  }

  function startMistakeReview(filterPassageId) {
    const user = state.user || { role: 'guest', fullName: '訪客' };
    let list = QXF.Storage.getMistakes(user);
    if (filterPassageId) list = list.filter((m) => m.passageId === filterPassageId);
    const resolved = [];
    list.forEach((m) => {
      const hit = findOriginalQuestionById(m.qId);
      if (hit) {
        const qCopy = Object.assign({}, hit.question, {
          _passageId: hit.passageId,
          _passageTitle: hit.passageTitle,
          _modeId: hit.modeId
        });
        resolved.push(qCopy);
      }
    });
    if (!resolved.length) {
      toast('目前沒有待重溫的錯題！');
      return;
    }
    const questions = prepareRandomizedQuestions(resolved, `mistake:${filterPassageId || 'all'}`)
      .map((q) => {
        if (q._passageTitle) q._passageTag = `📕 錯題攻克・${q._passageTitle}`;
        return q;
      });
    launchQuizWithList({
      passageId: filterPassageId || 'mistakes',
      passageTitle: '📕 錯題重溫冊',
      modeId: 'mistake-review',
      modeTitle: filterPassageId ? '單篇錯題消滅戰' : '全科錯題消滅戰（答對即清）',
      questions,
      xpMultiplier: 1.1
    });
  }

  // ---- 60 秒極速強攻賽（街機模式）----
  function buildBlitzDeck() {
    const deck = [];
    const tagMap = {
      yueyang: '🏯 《岳陽樓記》',
      lunyu: '📜 《論仁、論孝、論君子》',
      quanxue: '📘 《勸學》（節錄）',
      xiaoyao: '🕊️ 《逍遙遊》（節錄）',
      lianpo: '🛡️ 《廉頗藺相如列傳》',
      chushi: '⚔️ 《出師表》',
      shishuo: '🎓 《師說》',
      xishan: '⛰️ 《始得西山宴遊記》',
      liuguo: '🏛️ 《六國論》',
      tangshi: '🏔️ 《唐詩三首》',
      cisan: '🌊 《詞三首》',
      yuwo: '🐟 《魚我所欲也》'
    };
    (QXF.CONFIG.PASSAGES || []).filter((p) => p.active).map((p) => p.id).forEach((pid) => {
      const p = QXF.DATA[pid];
      if (!p) return;
      const tag = tagMap[pid] || p.title;
      ['vocab-mc', 'trans-mc', 'analysis-mc', 'comprehensive'].forEach((mid) => {
        (p.questions[mid] || []).forEach((q) => {
          if (q.type === 'mc') {
            const rq = randomizeSingleQuestion(q, tag);
            rq._passageId = pid;
            rq._passageTitle = p.title;
            rq._modeId = mid;
            deck.push(rq);
          }
        });
      });
    });
    return shuffleAvoidingRepeat(deck, 'blitz:deck', (list) => list.slice(0, 5).map((q) => q.id).join('|'));
  }

  function startBlitzChallenge() {
    const deck = buildBlitzDeck();
    if (!deck.length) { toast('題庫準備中！'); return; }
    state.blitz = {
      deck,
      idx: 0,
      timeLeft: 60,
      correct: 0,
      answered: 0,
      mistakes: 0,
      maxMistakes: 3, // 三面軍令：錯 3 題收兵
      streak: 0,
      maxStreak: 0,
      comboPoints: 0,
      readLocked: true,       // 0.8 秒讀題鎖
      penaltyLocked: false,   // 答錯鎖 2.5 秒
      penaltyAnswerText: '',
      endedByFlags: false,
      lastFlash: null,
      results: [],
      startedAt: Date.now(),
      finished: false
    };
    navigate('blitz');
    stopTimers();
    timerInterval = setInterval(() => {
      if (!state.blitz || state.blitz.finished) return;
      state.blitz.timeLeft = Math.max(0, state.blitz.timeLeft - 1);
      const el = document.getElementById('blitzTimerNum');
      if (el) {
        el.textContent = `⏱️ ${state.blitz.timeLeft}s`;
        if (state.blitz.timeLeft <= 10) el.classList.add('urgent');
      }
      if (state.blitz.timeLeft <= 0) finishBlitz();
    }, 1000);
    armBlitzReadLock();
  }

  function armBlitzReadLock() {
    const bz = state.blitz;
    if (!bz || bz.finished) return;
    bz.readLocked = true;
    if (blitzLockTimeout) clearTimeout(blitzLockTimeout);
    blitzLockTimeout = setTimeout(() => {
      if (!state.blitz || state.blitz.finished || state.blitz.penaltyLocked) return;
      state.blitz.readLocked = false;
      const root = document.getElementById('appRoot');
      if (root && state.view === 'blitz') {
        root.querySelectorAll('.blitz-opt').forEach((b) => {
          b.disabled = false;
          b.classList.remove('locked-read');
        });
        const pill = document.getElementById('blitzLockPill');
        if (pill) pill.classList.add('hidden');
      }
    }, 800);
  }

  function getComboMultiplier(streak) {
    if (streak >= 8) return 2.0;
    if (streak >= 5) return 1.5;
    if (streak >= 3) return 1.2;
    return 1.0;
  }

  function renderBlitz(root) {
    const bz = state.blitz;
    if (!bz) { navigate('passage-select', false); return; }
    if (bz.idx >= bz.deck.length) {
      bz.deck = bz.deck.concat(buildBlitzDeck());
    }
    const q = bz.deck[bz.idx];
    const mult = getComboMultiplier(bz.streak);
    const remainFlags = Math.max(0, bz.maxMistakes - bz.mistakes);
    const flagsHtml = Array.from({ length: bz.maxMistakes }, (_, i) =>
      i < remainFlags
        ? `<span class="blitz-flag active" title="剩餘軍令">🚩</span>`
        : `<span class="blitz-flag broken" title="已折損軍令">✖️</span>`
    ).join('');
    const isLocked = bz.readLocked || bz.penaltyLocked;

    root.innerHTML = `
      <div class="blitz-header-bar">
        <div class="flex-gap">
          <button type="button" class="btn btn-sm" id="btnBlitzQuit" style="background:rgba(255,255,255,0.2);color:#fff;">← 結束</button>
          <div>
            <div style="font-size:1.1rem;font-weight:900;">⚡ 60 秒極速強攻賽（護榜防盲撳）</div>
            <div style="font-size:0.78rem;opacity:0.92;">0.8 秒讀題鎖・答錯鎖 2.5 秒扣 3 秒・三面軍令（錯 3 題收兵）・準確率 ≥ 70% 且答對 ≥ 3 題入榜</div>
          </div>
        </div>
        <div class="flex-gap">
          <span class="blitz-flag-bar" title="三面軍令：錯 3 題即時收兵">軍令 ${flagsHtml}</span>
          <span class="arena-pill" style="font-size:0.86rem;">✅ 答對：${bz.correct} 題</span>
          <span class="arena-pill" style="font-size:0.86rem;">⚡ 積分：${bz.comboPoints}</span>
          ${bz.streak >= 2 ? `<span class="combo-pill">🔥 ${bz.streak} 連勝（${mult}×）</span>` : ''}
          <div id="blitzTimerNum" class="blitz-timer-big ${bz.timeLeft <= 10 ? 'urgent' : ''}">⏱️ ${bz.timeLeft}s</div>
        </div>
      </div>

      ${bz.lastFlash ? `<div class="blitz-flash ${bz.lastFlash.ok ? 'ok' : 'bad'}">${escapeHtml(bz.lastFlash.text)}</div>` : ''}

      <div class="question-box">
        <div class="flex-between mb-1">
          <div class="flex-gap" style="gap:6px;">
            <span class="badge badge-indigo">${escapeHtml(q._passageTag || '十二篇精選')}</span>
            ${renderPastPaperBadge(q)}
          </div>
          <div class="flex-gap">
            <span id="blitzLockPill" class="blitz-lock-pill ${bz.readLocked && !bz.penaltyLocked ? '' : 'hidden'}">👀 閱題鎖 0.8s…</span>
            ${bz.penaltyLocked ? `<span class="blitz-lock-pill penalty">⏳ 答錯懲罰鎖 2.5s（扣 3 秒・請先核對正解）</span>` : ''}
            <span class="badge badge-gold">第 ${bz.answered + 1} 題</span>
          </div>
        </div>
        <div class="question-stem">${escapeHtml(q.prompt)}</div>
        <div class="option-list">
          ${q.options.map((opt, i) => `
            <button type="button" class="option-btn blitz-opt ${bz.readLocked && !bz.penaltyLocked ? 'locked-read' : ''} ${bz.penaltyLocked && i === q.answerIndex ? 'correct' : ''} ${bz.penaltyLocked ? 'locked-penalty' : ''}" data-idx="${i}" ${isLocked ? 'disabled' : ''}>
              <span>${escapeHtml(opt)}</span>
            </button>
          `).join('')}
        </div>
      </div>
    `;

    document.getElementById('btnBlitzQuit').onclick = () => finishBlitz();
    root.querySelectorAll('.blitz-opt').forEach((btn) => {
      btn.onclick = () => {
        if (bz.finished || bz.readLocked || bz.penaltyLocked) return;
        const chosenIdx = Number(btn.dataset.idx);
        const ok = chosenIdx === q.answerIndex;
        bz.answered += 1;
        bz.results.push({
          questionId: q.id,
          prompt: q.prompt,
          score: ok ? 1 : 0,
          maxScore: 1,
          studentAnswer: q.options[chosenIdx]
        });

        if (ok) {
          bz.correct += 1;
          bz.streak += 1;
          if (bz.streak > bz.maxStreak) bz.maxStreak = bz.streak;
          const m = getComboMultiplier(bz.streak);
          const gain = Math.round(20 * m);
          bz.comboPoints += gain;
          bz.lastFlash = {
            ok: true,
            text: `✅ 正確！+${gain} 分${bz.streak >= 3 ? ` 🔥 ${bz.streak} 連勝（${m}× 加乘）勢如破竹！` : ' 繼續快攻！'}`
          };
          bz.idx += 1;
          bz.readLocked = true;
          renderBlitz(root);
          armBlitzReadLock();
        } else {
          bz.streak = 0;
          bz.mistakes += 1;
          bz.timeLeft = Math.max(0, bz.timeLeft - 3); // 答錯扣 3 秒
          const timerEl = document.getElementById('blitzTimerNum');
          if (timerEl) {
            timerEl.textContent = `⏱️ ${bz.timeLeft}s`;
            if (bz.timeLeft <= 10) timerEl.classList.add('urgent');
          }
          if (q.id && q._passageId) {
            QXF.Storage.recordMistake(state.user, {
              qId: q.id,
              passageId: q._passageId,
              passageTitle: q._passageTitle || '指定篇章',
              modeId: q._modeId || 'blitz-60',
              modeTitle: '60 秒極速強攻賽',
              pastPaper: q.pastPaper || '',
              prompt: q.prompt,
              lastStudentDisplay: q.options[chosenIdx],
              modelDisplay: q.options[q.answerIndex]
            });
          }

          const outOfFlags = bz.mistakes >= bz.maxMistakes;
          bz.penaltyLocked = true;
          bz.lastFlash = {
            ok: false,
            text: outOfFlags
              ? `🚩 三面軍令耗盡・鳴金收兵！正解：${q.options[q.answerIndex]}`
              : `❌ 答錯（扣 3 秒・鎖定閱題 2.5 秒・剩餘 ${bz.maxMistakes - bz.mistakes} 面軍令）｜正解：${q.options[q.answerIndex]}`
          };
          renderBlitz(root);

          if (blitzLockTimeout) clearTimeout(blitzLockTimeout);
          if (outOfFlags || bz.timeLeft <= 0) {
            bz.endedByFlags = outOfFlags;
            blitzLockTimeout = setTimeout(() => finishBlitz(), outOfFlags ? 1400 : 800);
          } else {
            // 答錯鎖 2.5 秒強制閱題
            blitzLockTimeout = setTimeout(() => {
              if (!state.blitz || state.blitz.finished) return;
              state.blitz.penaltyLocked = false;
              if (state.blitz.timeLeft <= 0) { finishBlitz(); return; }
              state.blitz.idx += 1;
              state.blitz.readLocked = true;
              renderBlitz(document.getElementById('appRoot'));
              armBlitzReadLock();
            }, 2500);
          }
        }
      };
    });
  }

  async function finishBlitz() {
    const bz = state.blitz;
    if (!bz || bz.finished) return;
    stopTimers();
    bz.finished = true;
    const durationSec = Math.max(1, Math.min(60, Math.floor((Date.now() - bz.startedAt) / 1000)));
    const accuracy = bz.answered > 0 ? Math.round((bz.correct / bz.answered) * 100) : 0;
    let qualified = accuracy >= 70 && bz.correct >= 3;
    let rawPoints = qualified ? (bz.comboPoints + (bz.maxStreak >= 5 ? 30 : 0)) : 0;
    let pointsEarned = rawPoints;
    let dailyCapReached = false;

    // 記錄本場已出現之題號（供下次智慧抽題優先抽出未做過的新題）
    QXF.Storage.markQuestionsSeen(state.user, quiz.results.map((r) => r.questionId).filter(Boolean));

    const user = state.user || { role: 'guest', id: 'guest-local', fullName: '訪客' };
    const uKey = user.role === 'student' ? QXF.Storage.getStudentKey(user) : '';
    const beforeRecs = user.role === 'student' ? QXF.Storage.getStudentRecords(user) : [];
    const beforeHonors = user.role === 'student' && QXF.Honors
      ? QXF.Honors.evaluateHonors(beforeRecs, { clearedMistakesAll: QXF.Storage.hasClearedAllMistakes(uKey) })
      : { unlockedBadges: [], unlockedCertificates: [] };
    const beforeBadges = beforeHonors.unlockedBadges.map((b) => b.id);
    const beforeCerts = beforeHonors.unlockedCertificates.map((c) => c.id);
    const prevRank = user.role === 'student'
      ? QXF.Storage.getRankInfo(beforeRecs.reduce((s, r) => s + Number(r.pointsEarned || 0), 0)).current.id
      : null;

    if (user.role === 'student' && bz.answered > 0) {
      const saveRes = await QXF.Storage.addRecord({
        studentId: user.id,
        year: user.year,
        className: user.className,
        classNo: user.classNo,
        fullName: user.fullName,
        role: 'student',
        passageId: 'blitz',
        passageTitle: '⚡ 60 秒極速強攻賽',
        modeId: 'blitz-60',
        modeTitle: `60 秒極速快攻（🔥最高 ${bz.maxStreak} 連勝${bz.endedByFlags ? '・三軍令止步' : ''}）`,
        score: bz.correct,
        maxScore: Math.max(bz.answered, 1),
        accuracy,
        maxStreak: bz.maxStreak,
        durationSec,
        pointsEarned: rawPoints,
        details: bz.results
      });
      if (saveRes && saveRes.ok) {
        qualified = saveRes.qualified !== false;
        dailyCapReached = Boolean(saveRes.dailyCapReached);
        if (saveRes.record) pointsEarned = Number(saveRes.record.pointsEarned || 0);
      }
    }

    const afterRecs = user.role === 'student' ? QXF.Storage.getStudentRecords(user) : [];
    const afterHonors = user.role === 'student' && QXF.Honors
      ? QXF.Honors.evaluateHonors(afterRecs, { clearedMistakesAll: QXF.Storage.hasClearedAllMistakes(uKey) })
      : { unlockedBadges: [], unlockedCertificates: [] };
    const newBadges = afterHonors.unlockedBadges.filter((b) => !beforeBadges.includes(b.id));
    const newCerts = afterHonors.unlockedCertificates.filter((c) => !beforeCerts.includes(c.id));
    const newRankInfo = user.role === 'student'
      ? QXF.Storage.getRankInfo(afterRecs.reduce((s, r) => s + Number(r.pointsEarned || 0), 0))
      : null;
    const leveledUp = newRankInfo && prevRank && newRankInfo.current.id !== prevRank ? newRankInfo.current : null;

    state.quiz = {
      isBlitz: true,
      passageId: 'blitz',
      passageTitle: '⚡ 60 秒極速強攻賽',
      modeId: 'blitz-60',
      modeTitle: '跨篇極速搶分賽',
      totalScore: bz.correct,
      maxTotalScore: bz.answered,
      bestStreak: bz.maxStreak,
      elapsedSec: durationSec,
      results: bz.results,
      finished: true,
      summaryStats: {
        accuracy,
        pointsEarned,
        qualified,
        dailyCapReached,
        endedByFlags: bz.endedByFlags,
        mistakes: bz.mistakes,
        blitzTodayCount: QXF.Storage.getBlitzTodayCount(),
        newBadges,
        newCerts,
        leveledUp
      }
    };

    if ((qualified && bz.correct >= 5) || newBadges.length > 0 || newCerts.length > 0 || leveledUp) launchConfetti();
    navigate('quiz-summary', false);
  }

  function initMatchStateIfNeeded() {
    const q = state.quiz && state.quiz.questions[state.quiz.currentIndex];
    if (!q || q.type !== 'match') {
      if (state.quiz) state.quiz.matchState = null;
      return;
    }
    const lefts = shuffleArray(q.pairs.map((p, i) => ({ idx: i, text: p.left })));
    const rights = shuffleArray(q.pairs.map((p, i) => ({ idx: i, text: p.right })));
    state.quiz.matchState = { lefts, rights, selectedLeft: null, selectedRight: null, matchedIndices: [], mistakes: 0 };
  }

  // =========================================================================
  // 逐題作答與即時批改介面
  // =========================================================================
  function renderQuiz(root) {
    const quiz = state.quiz;
    if (!quiz) { navigate('passage-select', false); return; }
    const q = quiz.questions[quiz.currentIndex];
    const progressPct = Math.round(((quiz.currentIndex + (quiz.currentGraded ? 1 : 0)) / quiz.questions.length) * 100);
    const needsTextInput = ['fill', 'quote', 'translation', 'table', 'short', 'long'].includes(q.type);
    const mult = getComboMultiplier(quiz.streak);

    root.innerHTML = `
      <div class="quiz-hud">
        <div>
          <strong style="color:var(--indigo-900);">${escapeHtml(quiz.passageTitle)} ・ ${escapeHtml(quiz.modeTitle)}</strong>
          <div class="text-muted" style="font-size:0.82rem;">逐題即時批改・第 ${quiz.currentIndex + 1} / ${quiz.questions.length} 題</div>
        </div>
        <div class="hud-metrics">
          <span class="badge ${quiz.timeLimitSec > 0 && quiz.timeRemainingSec <= 120 ? 'badge-crimson timer-urgent-pill' : 'badge-indigo'}" id="quizTimerDisplay">
            ${quiz.timeLimitSec > 0 ? `⏳ 剩餘 ${formatDuration(quiz.timeRemainingSec)}` : `⏱ ${formatDuration(quiz.elapsedSec)}`}
          </span>
          <span class="badge badge-jade">得分：${quiz.totalScore} / ${quiz.maxTotalScore}</span>
          ${quiz.streak >= 2 ? `<span class="combo-pill">🔥 ${quiz.streak} 連勝${mult > 1 ? ` (${mult}×)` : ''}</span>` : ''}
        </div>
        <div class="progress-track">
          <div class="progress-fill" style="width:${progressPct}%;"></div>
        </div>
      </div>

      <div class="question-box">
        <div class="flex-between">
          <div class="flex-gap">
            <span class="badge badge-indigo">第 ${quiz.currentIndex + 1} 題（滿分 ${q.maxScore} 分）</span>
            ${renderPastPaperBadge(q)}
            ${q._passageTag ? `<span class="badge badge-gold">${escapeHtml(q._passageTag)}</span>` : ''}
          </div>
          <span class="text-muted" style="font-size:0.82rem;">
            ${q.type === 'quote' ? 'DSE 原文摘錄題（錯／缺／增字扣 1 分）' : q.type === 'long' ? 'DSE 分品評分題' : ''}
          </span>
        </div>

        <div class="question-stem">${escapeHtml(q.prompt)}</div>

        ${needsTextInput && !quiz.currentGraded ? `
          <div class="hint-toolbar">
            ${q.stepHint ? `<button type="button" class="btn btn-outline btn-sm" id="btnToggleStepHint">💡 拆題步驟提示 (Hint)</button>` : ''}
            ${q.contentHint ? `<button type="button" class="btn btn-outline btn-sm" id="btnToggleContentHint">📝 作答內容提示</button>` : ''}
          </div>
          ${quiz.showStepHint && q.stepHint ? `
            <div class="hint-panel">
              <h4>💡 拆題步驟提示 (Hint)</h4>
              <div style="white-space:pre-line;">${escapeHtml(q.stepHint)}</div>
            </div>
          ` : ''}
          ${quiz.showContentHint && q.contentHint ? `
            <div class="hint-panel content-hint">
              <h4>📝 作答內容提示</h4>
              <div style="white-space:pre-line;">${escapeHtml(q.contentHint)}</div>
            </div>
          ` : ''}
        ` : ''}

        <div id="questionInteractiveArea">${renderQuestionBody(q, quiz)}</div>

        ${!quiz.currentGraded && q.type !== 'match' ? `
          <div class="mt-3 flex-between">
            <button type="button" class="btn btn-ghost btn-sm" id="btnQuitQuiz">離開本次練習</button>
            <button type="button" class="btn btn-primary" id="btnSubmitAnswer">提交答案並即時批改 ✓</button>
          </div>
        ` : ''}

        ${quiz.currentGraded ? renderFeedbackCard(quiz.currentGraded, quiz.currentIndex === quiz.questions.length - 1) : ''}
      </div>
    `;

    bindQuizEvents(q, quiz);
  }

  function renderQuestionBody(q, quiz) {
    const locked = Boolean(quiz.currentGraded);

    if (q.type === 'mc') {
      return `
        <div class="option-list">
          ${q.options.map((opt, idx) => {
            let cls = 'option-btn';
            if (locked) {
              if (idx === q.answerIndex) cls += ' correct';
              else if (idx === quiz.draftMc) cls += ' wrong';
            } else if (idx === quiz.draftMc) cls += ' selected';
            return `<button type="button" class="${cls}" data-mc-idx="${idx}" ${locked ? 'disabled' : ''}><span>${escapeHtml(opt)}</span></button>`;
          }).join('')}
        </div>
      `;
    }

    if (q.type === 'judge3') {
      return `
        <div class="table-wrap">
          <table class="dse-table">
            <thead><tr><th>陳述內容</th><th style="min-width:230px;">你的判斷</th></tr></thead>
            <tbody>
              ${q.subItems.map((item, sIdx) => `
                <tr>
                  <td>${escapeHtml(item.text)}</td>
                  <td>
                    <div class="judge-radios">
                      ${q.choices.map((ch) => {
                        const active = quiz.draftJudge[sIdx] === ch.key;
                        return `<button type="button" class="judge-pill ${active ? 'active' : ''}" data-j-row="${sIdx}" data-j-key="${escapeHtml(ch.key)}" ${locked ? 'disabled' : ''}>${escapeHtml(ch.key)}. ${escapeHtml(ch.label)}</button>`;
                      }).join('')}
                    </div>
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      `;
    }

    if (q.type === 'match') {
      const ms = quiz.matchState;
      return `
        <p class="text-muted" style="margin-top:0;">點選左方字詞，再點選右方對應語譯完成配對（已配對 ${ms.matchedIndices.length} / ${q.pairs.length} 組，失誤 ${ms.mistakes} 次）。</p>
        <div class="match-grid">
          <div class="match-col">
            ${ms.lefts.map((item) => {
              const matched = ms.matchedIndices.includes(item.idx);
              const selected = ms.selectedLeft === item.idx;
              return `<button type="button" class="match-item ${matched ? 'matched' : selected ? 'selected' : ''}" data-match-left="${item.idx}" ${matched || locked ? 'disabled' : ''}>${matched ? '✅ ' : ''}${escapeHtml(item.text)}</button>`;
            }).join('')}
          </div>
          <div class="match-col">
            ${ms.rights.map((item) => {
              const matched = ms.matchedIndices.includes(item.idx);
              const selected = ms.selectedRight === item.idx;
              return `<button type="button" class="match-item ${matched ? 'matched' : selected ? 'selected' : ''}" data-match-right="${item.idx}" ${matched || locked ? 'disabled' : ''}>${matched ? '✅ ' : ''}${escapeHtml(item.text)}</button>`;
            }).join('')}
          </div>
        </div>
      `;
    }

    if (q.type === 'fill' || q.type === 'quote') {
      const val = locked ? (quiz.currentGraded.studentDisplay === '（未作答）' ? '' : quiz.currentGraded.studentDisplay) : '';
      return `
        <div class="form-group">
          <label class="form-label" for="textAnswerInput">${q.type === 'quote' ? '請於下方填寫完整課文原句（繁體字）：' : '請於下方輸入答案：'}</label>
          <input class="input" id="textAnswerInput" type="text" placeholder="在此輸入答案……" value="${escapeHtml(val)}" ${locked ? 'disabled' : ''} />
        </div>
      `;
    }

    if (q.type === 'translation' || q.type === 'short' || q.type === 'long') {
      const val = locked ? (quiz.currentGraded.studentDisplay === '（未作答）' ? '' : quiz.currentGraded.studentDisplay) : '';
      const minH = q.type === 'long' ? '150px' : '110px';
      return `
        <div class="form-group">
          <label class="form-label" for="textAnswerInput">請於下方寫出完整答案（建議條理分明、扣緊關鍵詞）：</label>
          <textarea class="textarea" id="textAnswerInput" style="min-height:${minH};" placeholder="在此輸入你的作答內容……" ${locked ? 'disabled' : ''}>${escapeHtml(val)}</textarea>
        </div>
      `;
    }

    if (q.type === 'table') {
      return `
        <div class="table-wrap">
          <table class="dse-table">
            <thead><tr>${q.columns.map((c) => `<th>${escapeHtml(c)}</th>`).join('')}</tr></thead>
            <tbody>
              ${q.rows.map((row) => `
                <tr>
                  <th style="width:22%;">${escapeHtml(row.rowHeader)}</th>
                  ${row.cells.map((cell) => `
                    <td ${cell.colSpan ? `colspan="${cell.colSpan}"` : ''}>
                      ${cell.fixedText
                        ? `<div>${escapeHtml(cell.fixedText)}</div>`
                        : `<textarea class="textarea table-cell-input" data-cell-key="${escapeHtml(cell.key)}" style="min-height:76px;font-size:0.9rem;" placeholder="${escapeHtml(cell.placeholder || '請填寫……')}" ${locked ? 'disabled' : ''}>${escapeHtml((quiz.draftTable && quiz.draftTable[cell.key]) || '')}</textarea>`
                      }
                    </td>
                  `).join('')}
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      `;
    }
    return '';
  }

  function renderFeedbackCard(fb, isLast) {
    return `
      <div class="feedback-card ${fb.tier}">
        <div class="feedback-score-row">
          <div>
            <strong style="font-size:1.05rem;">👩‍🏫 老師即時批改</strong>
            <div style="margin-top:4px;">${escapeHtml(fb.praise)}</div>
          </div>
          <div class="feedback-score" style="color:${fb.tier === 'good' ? 'var(--jade)' : fb.tier === 'mid' ? 'var(--gold)' : 'var(--cinnabar)'};">
            得分：${fb.score} / ${fb.maxScore} 分
          </div>
        </div>

        <div class="feedback-grid">
          <div class="compare-box"><strong>📌 你的答案</strong>${escapeHtml(fb.studentDisplay)}</div>
          <div class="compare-box"><strong>📖 評分參考／滿分答案舉隅</strong>${escapeHtml(fb.modelDisplay)}</div>
        </div>

        ${fb.isSubjective && Array.isArray(fb.rubricBreakdown) && fb.rubricBreakdown.length ? `
          <div class="mt-2" style="background:rgba(255,255,255,0.88);border:1px solid rgba(30,58,138,0.14);border-radius:10px;padding:10px 12px;font-size:0.88rem;">
            <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px;margin-bottom:6px;">
              <strong style="color:var(--indigo-900);">📋 DSE 分點得分參考</strong>
              <span class="text-muted" style="font-size:0.78rem;">自動批改以關鍵詞作即時參考，請逐點自行核對是否答中要點</span>
            </div>
            <ul style="margin:0;padding:0;list-style:none;display:flex;flex-direction:column;gap:5px;">
              ${fb.rubricBreakdown.map((pt, idx) => `
                <li style="display:flex;align-items:flex-start;justify-content:space-between;gap:8px;padding:5px 8px;border-radius:7px;background:${pt.hit ? 'rgba(16,185,129,0.09)' : 'rgba(245,158,11,0.08)'};">
                  <span style="color:${pt.hit ? '#065f46' : '#78350f'};">
                    ${pt.hit ? '✅' : '⬜'} <strong>要點 ${idx + 1}：</strong>${escapeHtml(pt.label)}
                  </span>
                  <span class="badge ${pt.hit ? 'badge-jade' : 'badge-gold'}" style="flex-shrink:0;font-size:0.75rem;">${pt.score} 分</span>
                </li>
              `).join('')}
            </ul>
          </div>
        ` : ''}

        ${fb.hitPoints && fb.hitPoints.length ? `
          <div class="mt-2" style="font-size:0.9rem;color:#065f46;">
            <strong>✅ 得分重點與值得讚賞之處：</strong>
            <ul style="margin:4px 0 0 18px;padding:0;">${fb.hitPoints.map((h) => `<li>${escapeHtml(h)}</li>`).join('')}</ul>
          </div>
        ` : ''}

        ${fb.missedPoints && fb.missedPoints.length ? `
          <div class="mt-2" style="font-size:0.9rem;color:#991b1b;">
            <strong>🛠️ 有待改善之處：</strong>
            <ul style="margin:4px 0 0 18px;padding:0;">${fb.missedPoints.map((m) => `<li>${escapeHtml(m)}</li>`).join('')}</ul>
          </div>
        ` : ''}

        ${fb.learningPoint ? `
          <div class="mt-2" style="background:rgba(255,255,255,0.75);padding:10px 12px;border-radius:10px;font-size:0.89rem;white-space:pre-line;">
            <strong style="color:var(--indigo-900);">💡 學習重點：</strong>${escapeHtml(fb.learningPoint)}
          </div>
        ` : ''}

        <div class="mt-3" style="text-align:right;">
          <button type="button" class="btn btn-gold" id="btnNextQuestion">
            ${isLast ? '🏆 完成挑戰，查看奪星總結 ➔' : '繼續下一題 ➔'}
          </button>
        </div>
      </div>
    `;
  }

  function bindQuizEvents(q, quiz) {
    const stepBtn = document.getElementById('btnToggleStepHint');
    if (stepBtn) stepBtn.onclick = () => { quiz.showStepHint = !quiz.showStepHint; renderQuiz(document.getElementById('appRoot')); };
    const contentBtn = document.getElementById('btnToggleContentHint');
    if (contentBtn) contentBtn.onclick = () => { quiz.showContentHint = !quiz.showContentHint; renderQuiz(document.getElementById('appRoot')); };
    const quitBtn = document.getElementById('btnQuitQuiz');
    if (quitBtn) quitBtn.onclick = () => {
      stopTimers();
      state.quiz = null;
      if (state.user && (state.user.role === 'admin' || state.user.role === 'teacher' || state.user.role === 'guest_teacher') && !state.teacherStudentPreview) {
        navigate(state.user.role === 'admin' ? 'super-admin' : state.user.role === 'teacher' ? 'general-teacher' : 'guest-teacher-hub');
      } else {
        navigate(state.selectedPassageId ? 'passage-hub' : 'passage-select');
      }
    };

    if (q.type === 'mc' && !quiz.currentGraded) {
      document.querySelectorAll('[data-mc-idx]').forEach((btn) => {
        btn.onclick = () => { quiz.draftMc = Number(btn.dataset.mcIdx); renderQuiz(document.getElementById('appRoot')); };
      });
    }
    if (q.type === 'judge3' && !quiz.currentGraded) {
      document.querySelectorAll('[data-j-row]').forEach((btn) => {
        btn.onclick = () => { quiz.draftJudge[Number(btn.dataset.jRow)] = btn.dataset.jKey; renderQuiz(document.getElementById('appRoot')); };
      });
    }
    if (q.type === 'match' && !quiz.currentGraded) {
      const ms = quiz.matchState;
      const checkMatchPair = () => {
        if (ms.selectedLeft !== null && ms.selectedRight !== null) {
          if (ms.selectedLeft === ms.selectedRight) {
            ms.matchedIndices.push(ms.selectedLeft);
            ms.selectedLeft = null; ms.selectedRight = null;
            toast('✨ 配對成功！');
            if (ms.matchedIndices.length === q.pairs.length) {
              finalizeQuestion({ matchedCount: ms.matchedIndices.length, mistakes: ms.mistakes });
              return;
            }
          } else {
            ms.mistakes += 1; ms.selectedLeft = null; ms.selectedRight = null;
            toast('這組配對不吻合，再試一次！');
          }
        }
        renderQuiz(document.getElementById('appRoot'));
      };
      document.querySelectorAll('[data-match-left]').forEach((btn) => { btn.onclick = () => { ms.selectedLeft = Number(btn.dataset.matchLeft); checkMatchPair(); }; });
      document.querySelectorAll('[data-match-right]').forEach((btn) => { btn.onclick = () => { ms.selectedRight = Number(btn.dataset.matchRight); checkMatchPair(); }; });
    }

    const submitBtn = document.getElementById('btnSubmitAnswer');
    if (submitBtn) {
      submitBtn.onclick = () => {
        let response = null;
        if (q.type === 'mc') {
          if (quiz.draftMc < 0) { toast('請先揀選一個選項！'); return; }
          response = quiz.draftMc;
        } else if (q.type === 'judge3') {
          if (quiz.draftJudge.filter(Boolean).length < q.subItems.length) { toast('請完成所有判斷小題後再提交！'); return; }
          response = quiz.draftJudge.slice();
        } else if (q.type === 'table') {
          const map = {};
          document.querySelectorAll('.table-cell-input').forEach((ta) => { map[ta.dataset.cellKey] = ta.value; });
          quiz.draftTable = map;
          response = map;
        } else {
          const inputEl = document.getElementById('textAnswerInput');
          response = inputEl ? inputEl.value : '';
        }
        finalizeQuestion(response);
      };
    }

    const nextBtn = document.getElementById('btnNextQuestion');
    if (nextBtn) {
      nextBtn.onclick = () => {
        if (quiz.currentIndex < quiz.questions.length - 1) {
          quiz.currentIndex += 1;
          quiz.currentGraded = null;
          quiz.showStepHint = false;
          quiz.showContentHint = false;
          quiz.draftMc = -1;
          quiz.draftJudge = [];
          quiz.draftTable = {};
          initMatchStateIfNeeded();
          renderQuiz(document.getElementById('appRoot'));
        } else {
          finishQuizSession();
        }
      };
    }

    function finalizeQuestion(response) {
      const fb = QXF.Grader.grade(q, response);
      quiz.currentGraded = fb;
      quiz.totalScore = Math.round((quiz.totalScore + fb.score) * 10) / 10;
      const reviewableTypes = ['mc', 'fill', 'judge3', 'quote', 'translation'];
      if (fb.isCorrect) {
        quiz.streak += 1;
        if (quiz.streak > quiz.bestStreak) quiz.bestStreak = quiz.streak;
        if (q.id) {
          const res = QXF.Storage.resolveMistake(state.user, q.id);
          if (res.justClearedAll) {
            launchConfetti();
            toast('🎉 太厲害！所有錯題已全部消滅，解鎖【🎯 百錯歸零】榮譽徽章！');
          } else if (quiz.modeId === 'mistake-review') {
            toast('✅ 錯題已消滅！');
          }
        }
      } else {
        quiz.streak = 0;
        if (q.id && reviewableTypes.includes(q.type)) {
          const realPid = q._passageId || (QXF.DATA[quiz.passageId] ? quiz.passageId : '');
          const realPTitle = q._passageTitle || (realPid && QXF.DATA[realPid] ? QXF.DATA[realPid].title : quiz.passageTitle);
          if (realPid) {
            QXF.Storage.recordMistake(state.user, {
              qId: q.id,
              passageId: realPid,
              passageTitle: realPTitle,
              modeId: q._modeId || quiz.modeId,
              modeTitle: quiz.modeTitle,
              pastPaper: q.pastPaper || '',
              prompt: q.prompt,
              lastStudentDisplay: fb.studentDisplay,
              modelDisplay: fb.modelDisplay
            });
          }
        }
      }
      quiz.results.push({
        questionId: q.id,
        prompt: q.prompt,
        score: fb.score,
        maxScore: fb.maxScore,
        studentAnswer: fb.studentDisplay
      });
      renderQuiz(document.getElementById('appRoot'));
    }
  }

  async function finishQuizSession(timedOut = false) {
    stopTimers();
    const quiz = state.quiz;
    if (!quiz || quiz.finished) return;
    quiz.finished = true;
    quiz.timedOut = Boolean(timedOut);
    quiz.elapsedSec = Math.max(1, Math.floor((Date.now() - quiz.startedAt) / 1000));
    if (quiz.timeLimitSec > 0 && quiz.elapsedSec > quiz.timeLimitSec) {
      quiz.elapsedSec = quiz.timeLimitSec;
    }
    // 若因限時屆滿自動交卷，補記未作答題目於明細
    if (quiz.timedOut && quiz.results.length < quiz.questions.length) {
      for (let i = quiz.results.length; i < quiz.questions.length; i++) {
        const uq = quiz.questions[i];
        quiz.results.push({
          questionId: uq.id,
          prompt: uq.prompt,
          score: 0,
          maxScore: uq.maxScore || 1,
          studentAnswer: '（時限屆滿未作答）'
        });
      }
    }
    const accuracy = quiz.maxTotalScore > 0 ? Math.round((quiz.totalScore / quiz.maxTotalScore) * 100) : 0;
    const basePts = quiz.totalScore * 12 + (accuracy >= 85 ? 40 : accuracy >= 70 ? 20 : 10) + quiz.bestStreak * 8;
    const metBonusAcc = !quiz.minAccForBonus || accuracy >= quiz.minAccForBonus;
    const appliedMult = metBonusAcc ? (quiz.xpMultiplier || 1) : 1;
    const appliedBonusXp = metBonusAcc ? (quiz.bonusXp || 0) : 0;
    let pointsEarned = Math.round(basePts * appliedMult + appliedBonusXp);

    // 記錄本場已出現之題號（供下次智慧抽題優先抽出未做過的新題）
    QXF.Storage.markQuestionsSeen(state.user, quiz.results.map((r) => r.questionId).filter(Boolean));

    const user = state.user || { role: 'guest', id: 'guest-local', fullName: '訪客' };
    const uKey = user.role === 'student' ? QXF.Storage.getStudentKey(user) : '';
    const beforeRecs = user.role === 'student' ? QXF.Storage.getStudentRecords(user) : [];
    const beforeHonors = user.role === 'student' && QXF.Honors
      ? QXF.Honors.evaluateHonors(beforeRecs, { clearedMistakesAll: QXF.Storage.hasClearedAllMistakes(uKey) })
      : { unlockedBadges: [], unlockedCertificates: [] };
    const beforeBadges = beforeHonors.unlockedBadges.map((b) => b.id);
    const beforeCerts = beforeHonors.unlockedCertificates.map((c) => c.id);
    const prevRank = user.role === 'student'
      ? QXF.Storage.getRankInfo(beforeRecs.reduce((s, r) => s + Number(r.pointsEarned || 0), 0)).current.id
      : null;

    if (user.role === 'student') {
      const saveRes = await QXF.Storage.addRecord({
        studentId: user.id,
        year: user.year,
        className: user.className,
        classNo: user.classNo,
        fullName: user.fullName,
        role: 'student',
        passageId: quiz.passageId,
        passageTitle: quiz.passageTitle,
        modeId: quiz.modeId,
        modeTitle: quiz.modeTitle,
        score: quiz.totalScore,
        maxScore: quiz.maxTotalScore,
        accuracy,
        maxStreak: quiz.bestStreak,
        durationSec: quiz.elapsedSec,
        pointsEarned,
        assignmentId: quiz.assignmentId || '',
        details: quiz.results
      });
      if (saveRes && saveRes.ok && saveRes.record) {
        pointsEarned = Number(saveRes.record.pointsEarned || 0);
      }
    }

    const afterRecs = user.role === 'student' ? QXF.Storage.getStudentRecords(user) : [];
    const afterHonors = user.role === 'student' && QXF.Honors
      ? QXF.Honors.evaluateHonors(afterRecs, { clearedMistakesAll: QXF.Storage.hasClearedAllMistakes(uKey) })
      : { unlockedBadges: [], unlockedCertificates: [] };
    const newBadges = afterHonors.unlockedBadges.filter((b) => !beforeBadges.includes(b.id));
    const newCerts = afterHonors.unlockedCertificates.filter((c) => !beforeCerts.includes(c.id));
    const newRankInfo = user.role === 'student'
      ? QXF.Storage.getRankInfo(afterRecs.reduce((s, r) => s + Number(r.pointsEarned || 0), 0))
      : null;
    const leveledUp = newRankInfo && prevRank && newRankInfo.current.id !== prevRank ? newRankInfo.current : null;

    quiz.summaryStats = {
      accuracy,
      pointsEarned,
      newBadges,
      newCerts,
      leveledUp,
      timedOut: quiz.timedOut,
      metBonusAcc,
      appliedMult,
      appliedBonusXp
    };
    if (accuracy >= 70 || newBadges.length > 0 || newCerts.length > 0 || leveledUp) launchConfetti();
    navigate('quiz-summary', false);
  }

  function renderQuizSummary(root) {
    const quiz = state.quiz;
    if (!quiz || !quiz.summaryStats) { navigate('passage-select', false); return; }
    const {
      accuracy,
      pointsEarned,
      qualified = true,
      dailyCapReached = false,
      endedByFlags = false,
      newBadges = [],
      newCerts = [],
      leveledUp
    } = quiz.summaryStats;
    const user = state.user || { role: 'guest', fullName: '訪客' };

    let dseGrade = '穩步前進';
    let praiseMsg = '完成了整場挑戰，這份毅力值得大力讚賞！重溫剛才失分題目的評分參考，下次定能連勝衝榜！';
    if (quiz.isBlitz) {
      if (!qualified) {
        dseGrade = endedByFlags ? '🚩 三面軍令耗盡・鳴金收兵' : '🛡️ 未達護榜入榜門檻';
        praiseMsg = `${escapeHtml(user.fullName)}本場答對 ${quiz.totalScore} / ${quiz.maxTotalScore} 題（準確率 ${accuracy}%）。為防止盲撳刷榜，60 秒極速賽須達「<strong>準確率 ≥ 70% 且答對 ≥ 3 題</strong>」才計分入榜。先看清題目再出手，下次必能穩奪戰功！`;
      } else if (dailyCapReached) {
        dseGrade = '🔥 今日快答戰功已領滿（前 3 場）';
        praiseMsg = `${escapeHtml(user.fullName)}答對 ${quiz.totalScore} 題（準確率 ${accuracy}%，最高 ${quiz.bestStreak} 連勝）！今日前 3 場快答戰功已全數入帳，本場作為極速手感加練不疊加戰功，明天再繼續衝分！`;
      } else {
        dseGrade = quiz.totalScore >= 10 ? '⚡ 閃電狀元級手速！' : quiz.totalScore >= 6 ? '🔥 極速強攻好手！' : '⚡ 極速達標入榜！';
        praiseMsg = `${escapeHtml(user.fullName)}在 60 秒內答對 ${quiz.totalScore} / ${quiz.maxTotalScore} 題（準確率 ${accuracy}%，最高 ${quiz.bestStreak} 連勝），順利通過護榜檢驗！快去「⚡ 60 秒極速榜」看看排名吧！`;
      }
    } else if (accuracy >= 85) {
      dseGrade = '🌟 HKDSE 5** 奪星表現';
      praiseMsg = `${escapeHtml(user.fullName)}表現極為卓越！字詞語譯精準、拆題緊扣得分重點，勢如破竹，繼續問鼎龍門狀元！`;
    } else if (accuracy >= 70) {
      dseGrade = '🏅 HKDSE 5 級穩健水準';
      praiseMsg = `${escapeHtml(user.fullName)}基礎相當穩固！再留意少數關鍵詞與舉例闡述，下次定能奪取滿分神筆勳章！`;
    }

    root.innerHTML = `
      <div class="card" style="max-width:780px;margin:0 auto;border-top:5px solid var(--gold);">
        <div style="text-align:center;">
          <span class="badge badge-gold">${
            user.role === 'student'
              ? (QXF.Storage.isVipClass && QXF.Storage.isVipClass(user.className) ? '✅ 戰績已儲存（VIP 專屬個人紀錄）' : '✅ 戰績已同步至雲端龍門金榜')
              : (user.role === 'admin' || user.role === 'teacher')
                ? '🎭 教師試玩完成（不寫入紀錄・不計獎勵）'
                : (user.role === 'guest_student' || user.role === 'guest_teacher')
                  ? '🎟️ 體驗通行碼試玩完成（不寫入紀錄・不入本校金榜）'
                  : '🧭 訪客體驗完成'
          }</span>
          ${quiz.assignmentId ? `<div class="mt-2"><span class="badge badge-jade" style="font-size:0.9rem;padding:6px 12px;">📌 已成功繳交老師指派測驗：「${escapeHtml(quiz.assignmentTitle || quiz.passageTitle)}」！</span></div>` : ''}
          ${quiz.timeLimitSec > 0 ? `
            <div class="mt-2">
              ${quiz.summaryStats.timedOut ? `<span class="badge badge-crimson" style="font-size:0.86rem;padding:5px 11px;">⏰ 測驗時限屆滿，系統已自動結算交卷</span> ` : ''}
              ${quiz.assignmentId
                ? `<span class="badge badge-indigo" style="font-size:0.86rem;padding:5px 11px;">⏱️ 老師限時測驗（時限 ${Math.round(quiz.timeLimitSec / 60)} 分鐘）</span>`
                : (quiz.summaryStats.metBonusAcc
                  ? `<span class="badge badge-gold" style="font-size:0.88rem;padding:5px 12px;">🏆 達標觸發 ${quiz.summaryStats.appliedMult}× 時長重賞${quiz.summaryStats.appliedBonusXp > 0 ? ` ＋ ${quiz.summaryStats.appliedBonusXp} XP 完卷大獎` : ''}！</span>`
                  : `<span class="badge badge-muted" style="font-size:0.85rem;padding:5px 11px;">🛡️ 準確率未達 ${quiz.minAccForBonus}% 門檻（本次以 1.0× 基礎分計，達標即可享 ${quiz.xpMultiplier}× 重賞！）</span>`
                )
              }
            </div>
          ` : ''}
          <h2 class="text-serif mt-2" style="color:var(--indigo-900);font-size:1.75rem;margin-bottom:4px;">🎉 恭喜完成 ${escapeHtml(quiz.passageTitle)}！</h2>
          <p class="text-muted" style="margin-top:0;">${escapeHtml(quiz.modeTitle)} ｜ <strong>${escapeHtml(dseGrade)}</strong></p>
        </div>

        ${leveledUp ? `
          <div class="feedback-card mid mt-2" style="text-align:center;background:linear-gradient(135deg,#fffbeb,#fef3c7);">
            <strong style="font-size:1.15rem;color:var(--gold-deep);">🎊 功名晉升！恭喜你躍升為「${leveledUp.icon} ${escapeHtml(leveledUp.title)}」！</strong>
            <div class="text-muted mt-1">${escapeHtml(leveledUp.desc)}</div>
          </div>
        ` : ''}

        ${newBadges.length ? `
          <div class="feedback-card good mt-2" style="text-align:center;">
            <strong style="font-size:1.05rem;color:#065f46;">🏅 解鎖全新專屬榮譽徽章！</strong>
            <div class="flex-gap mt-2" style="justify-content:center;">
              ${newBadges.map((b) => `<span class="badge badge-gold" style="font-size:0.9rem;padding:6px 12px;">${b.icon} ${escapeHtml(b.name)}</span>`).join('')}
            </div>
          </div>
        ` : ''}

        ${newCerts.length ? `
          <div class="feedback-card mid mt-2" style="text-align:center;background:linear-gradient(135deg,#eef2ff,#fef3c7);">
            <strong style="font-size:1.08rem;color:var(--indigo-900);">📜 恭喜解鎖全新「師批認證榮譽狀」！</strong>
            <div class="flex-gap mt-2" style="justify-content:center;">
              ${newCerts.map((c) => `<span class="badge badge-indigo" style="font-size:0.9rem;padding:6px 12px;">${c.icon} ${escapeHtml(c.title)}</span>`).join('')}
            </div>
            <div class="mt-2">
              <button type="button" class="btn btn-gold btn-sm" id="btnGoHonorsHall">📜 立即前往查看並下載榮譽狀 ➔</button>
            </div>
          </div>
        ` : ''}

        <div class="grid-4 mt-3">
          <div class="card-subtle" style="text-align:center;">
            <div class="text-muted">${quiz.isBlitz ? '答對題數' : '總得分'}</div>
            <div class="text-serif" style="font-size:1.45rem;font-weight:900;color:var(--indigo-900);">${quiz.totalScore} / ${quiz.maxTotalScore}</div>
          </div>
          <div class="card-subtle" style="text-align:center;">
            <div class="text-muted">準確率</div>
            <div class="text-serif" style="font-size:1.45rem;font-weight:900;color:var(--jade);">${accuracy}%</div>
          </div>
          <div class="card-subtle" style="text-align:center;">
            <div class="text-muted">最高連勝</div>
            <div class="text-serif" style="font-size:1.45rem;font-weight:900;color:var(--cinnabar);">🔥 ${quiz.bestStreak || 0}</div>
          </div>
          <div class="card-subtle" style="text-align:center;">
            <div class="text-muted">功名積分</div>
            <div class="text-serif" style="font-size:1.45rem;font-weight:900;color:var(--gold);">+${pointsEarned} XP</div>
          </div>
        </div>

        <div class="feedback-card good mt-3">
          <strong>👩‍🏫 老師總評與嘉許：</strong>
          <p style="margin:6px 0 0;">${praiseMsg}</p>
        </div>

        <div class="mt-3">
          <h3 class="text-serif" style="color:var(--indigo-900);font-size:1.05rem;">作答明細回顧（共 ${quiz.results.length} 題）</h3>
          <div class="table-wrap" style="max-height:280px;overflow-y:auto;">
            <table class="data-table">
              <thead><tr><th>題號</th><th>題目摘要</th><th>你的答案</th><th>得分</th></tr></thead>
              <tbody>
                ${quiz.results.map((r, i) => `
                  <tr>
                    <td>第 ${i + 1} 題</td>
                    <td>${escapeHtml(r.prompt.split('\n')[0].slice(0, 42))}${r.prompt.length > 42 ? '…' : ''}</td>
                    <td>${escapeHtml(String(r.studentAnswer || '-').slice(0, 28))}</td>
                    <td><strong>${r.score} / ${r.maxScore}</strong></td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </div>

        <div class="flex-between mt-4">
          <div class="flex-gap">
            <button type="button" class="btn btn-outline" id="btnRetryQuiz">🔄 再戰一次</button>
            <button type="button" class="btn btn-primary" id="btnBackHub">返回奪星大廳</button>
          </div>
          <button type="button" class="btn btn-gold" id="btnGoLeaderboard">🏆 查看龍門金榜＆班際榜</button>
        </div>
      </div>
    `;

    const honorsHallBtn = document.getElementById('btnGoHonorsHall');
    if (honorsHallBtn) {
      honorsHallBtn.onclick = () => {
        state.hubTab = 'badges';
        navigate('passage-select');
      };
    }

    document.getElementById('btnRetryQuiz').onclick = () => {
      if (quiz.isBlitz) startBlitzChallenge();
      else if (quiz.modeId === 'cross-exam') startCrossExam();
      else if (quiz.modeId === 'daily-challenge') startDailyChallenge();
      else if (quiz.modeId === 'mistake-review') startMistakeReview(null);
      else startQuizSession(quiz.passageId, quiz.modeId);
    };
    document.getElementById('btnBackHub').onclick = () => {
      if (state.user && (state.user.role === 'admin' || state.user.role === 'teacher' || state.user.role === 'guest_teacher') && !state.teacherStudentPreview) {
        navigate(state.user.role === 'admin' ? 'super-admin' : state.user.role === 'teacher' ? 'general-teacher' : 'guest-teacher-hub');
        return;
      }
      state.hubTab = 'lessons';
      navigate('passage-select');
    };
    document.getElementById('btnGoLeaderboard').onclick = () => {
      if (state.user && (state.user.role === 'admin' || state.user.role === 'teacher' || state.user.role === 'guest_teacher') && !state.teacherStudentPreview) {
        if (state.user.role === 'admin') state.adminTab = 'leaderboard';
        else if (state.user.role === 'teacher') state.teacherTab = 'leaderboard';
        navigate(state.user.role === 'admin' ? 'super-admin' : state.user.role === 'teacher' ? 'general-teacher' : 'guest-teacher-hub');
        return;
      }
      state.hubTab = 'leaderboard';
      state.lbScope = quiz.isBlitz ? 'blitz' : quiz.modeId === 'cross-exam' ? 'exam' : 'all';
      navigate('passage-select');
    };
  }

  // =========================================================================
  // 第三層（一般老師）：Viewer 權限（實名學習紀錄、實名金榜＆爭霸、榮譽獲取狀況、新增學生）
  // =========================================================================
  function getSortedClassesForTeacher(students, records) {
    const set = new Set();
    (students || []).forEach((s) => { if (s.className) set.add(String(s.className).toUpperCase()); });
    (records || []).forEach((r) => { if (r.role !== 'guest' && r.className) set.add(String(r.className).toUpperCase()); });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'en'));
  }

  function getSortedStudentsForClass(students, className) {
    const cls = String(className || 'ALL').toUpperCase();
    return (students || [])
      .filter((s) => cls === 'ALL' || String(s.className || '').toUpperCase() === cls)
      .slice()
      .sort((a, b) => {
        const cCmp = String(a.className || '').localeCompare(String(b.className || ''), 'en');
        if (cCmp !== 0) return cCmp;
        return (parseInt(a.classNo, 10) || 999) - (parseInt(b.classNo, 10) || 999);
      });
  }

  function jumpToTeacherRecordsView(root, isSuperAdmin, className, studentId) {
    state.filters.className = className || 'ALL';
    state.filters.studentId = studentId || 'ALL';
    state.filters.passageId = 'ALL';
    state.filters.keyword = '';
    if (isSuperAdmin) {
      state.adminTab = 'analytics';
      renderSuperAdmin(root);
    } else {
      state.teacherTab = 'records';
      renderGeneralTeacher(root);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function jumpToTeacherHonorsView(root, isSuperAdmin, className, studentId) {
    state.honorsFilters.className = className || 'ALL';
    state.honorsFilters.studentId = studentId || 'ALL';
    state.honorsFilters.certId = 'ALL';
    state.honorsFilters.status = 'ALL';
    state.honorsFilters.keyword = '';
    if (isSuperAdmin) {
      state.adminTab = 'honors';
      renderSuperAdmin(root);
    } else {
      state.teacherTab = 'honors';
      renderGeneralTeacher(root);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function formatSyncClock(ts) {
    if (!ts) return '剛才';
    try {
      return new Date(ts).toLocaleTimeString('zh-HK', { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' });
    } catch (e) {
      return '剛才';
    }
  }

  function renderDashboardRefreshHtml() {
    const lastTs = QXF.Storage.getAdminLastSyncedAt ? QXF.Storage.getAdminLastSyncedAt() : 0;
    return `
      <div style="display:flex;flex-direction:column;align-items:flex-end;gap:6px;flex-shrink:0;">
        <div class="flex-gap" style="gap:8px;justify-content:flex-end;">
          <button type="button" class="btn btn-primary btn-sm" id="btnEnterStudentPreview" style="white-space:nowrap;font-weight:800;">🎭 學生視角試玩（不計分）</button>
          <button type="button" class="btn btn-gold btn-sm" id="btnDashboardRefresh" style="white-space:nowrap;font-weight:800;box-shadow:0 2px 8px rgba(180,83,9,0.22);">🔄 刷新最新數據</button>
        </div>
        <span class="text-muted" id="dashboardSyncTime" style="font-size:0.78rem;white-space:nowrap;">🕒 最後更新：${escapeHtml(formatSyncClock(lastTs))}</span>
      </div>
    `;
  }

  function bindDashboardRefreshBtn(root, rerenderFn) {
    const prevBtn = document.getElementById('btnEnterStudentPreview');
    if (prevBtn) {
      prevBtn.onclick = () => {
        state.teacherStudentPreview = true;
        state.hubTab = 'lessons';
        toast('🎭 已切換至「學生視角全站體驗」（全套 12 篇開放｜不寫入紀錄・不計獎勵）。');
        navigate('passage-select');
      };
    }
    const btn = document.getElementById('btnDashboardRefresh');
    if (!btn) return;
    btn.onclick = async () => {
      if (btn.disabled) return;
      btn.disabled = true;
      btn.textContent = '⏳ 正在刷新數據……';
      const res = await QXF.Storage.refreshAdminData();
      if (res && res.ok) {
        const asnNum = (res.count && typeof res.count.assignments === 'number') ? res.count.assignments : QXF.Storage.getAssignments().length;
        toast(`✅ 已刷新最新數據！（學生 ${res.count.students} 人、紀錄 ${res.count.records} 筆、測驗 ${asnNum} 份）`);
        rerenderFn();
      } else {
        btn.disabled = false;
        btn.textContent = '🔄 刷新最新數據';
        toast((res && res.error) || '刷新失敗，請稍後再試。');
      }
    };
  }

  function renderGeneralTeacher(root) {
    const user = state.user || { name: '一般老師', email: '' };
    const students = QXF.Storage.getStudents();
    const allRecords = QXF.Storage.getRecords();
    const assignments = QXF.Storage.getAssignments();
    const records = filterRecords(allRecords, students);

    root.innerHTML = `
      <div class="card mb-3">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px;flex-wrap:wrap;">
          <div style="min-width:240px;flex:1;">
            <span class="badge badge-jade">一般老師介面（實名檢視・派卷收卷・成績匯出）</span>
            <h2 class="text-serif" style="margin:6px 0 4px;color:var(--indigo-900);">👩‍🏫 歡迎，${escapeHtml(user.name)}</h2>
            <p class="text-muted" style="margin:0;">電郵：${escapeHtml(user.email)} ｜ 您可依班別或個別同學檢視實名學習紀錄並匯出 CSV、派發限期測驗與收卷、查閱金榜與榮譽狀、備課題庫及新增學生資料。</p>
          </div>
          ${renderDashboardRefreshHtml()}
        </div>

        <div class="tabs mt-3">
          <button type="button" class="tab-btn ${state.teacherTab === 'records' ? 'active' : ''}" data-ttab="records">📊 學習紀錄與匯出</button>
          <button type="button" class="tab-btn ${state.teacherTab === 'assignments' ? 'active' : ''}" data-ttab="assignments">📋 派發測驗與收卷（${assignments.length}）</button>
          <button type="button" class="tab-btn ${state.teacherTab === 'leaderboard' ? 'active' : ''}" data-ttab="leaderboard">🏆 龍門金榜＆爭霸（實名）</button>
          <button type="button" class="tab-btn ${state.teacherTab === 'honors' ? 'active' : ''}" data-ttab="honors">🏅 榮譽狀＆專屬徽章</button>
          <button type="button" class="tab-btn ${state.teacherTab === 'bank' ? 'active' : ''}" data-ttab="bank">📚 題庫總覽與答案</button>
          <button type="button" class="tab-btn ${state.teacherTab === 'add-student' ? 'active' : ''}" data-ttab="add-student">➕ 輸入學生電郵及姓名</button>
        </div>

        ${state.teacherTab === 'records' ? renderAnalyticsPaneHtml(records, students, allRecords, false) : ''}
        ${state.teacherTab === 'assignments' ? renderTeacherAssignmentsPaneHtml(students, allRecords) : ''}
        ${state.teacherTab === 'leaderboard' ? renderTeacherLeaderboardPaneHtml(students, allRecords) : ''}
        ${state.teacherTab === 'honors' ? renderTeacherHonorsPaneHtml(students, allRecords) : ''}
        ${state.teacherTab === 'bank' ? renderTeacherBankPaneHtml() : ''}
        ${state.teacherTab === 'add-student' ? `
          <div class="grid-2">
            <div class="card-subtle">
              <h3 class="text-serif" style="margin-top:0;color:var(--indigo-900);">新增學生登入資料</h3>
              <p class="text-muted">輸入學生電郵及姓名後，學生即可使用年份・班別・學號＋密碼登入本程式。</p>
              <div class="form-group">
                <label class="form-label">學生姓名 *</label>
                <input class="input" id="gtStuName" placeholder="例如：吳思琪" />
              </div>
              <div class="form-group">
                <label class="form-label">學生電郵 *（本校 5 位／WSC 6 位／QOS 4 位）</label>
                <input class="input" id="gtStuEmail" type="email" placeholder="例如：s202312345@hm……" />
              </div>
              <div class="grid-3" style="gap:8px;">
                <div class="form-group">
                  <label class="form-label">就讀年份</label>
                  <select class="select" id="gtStuYear">
                    ${QXF.CONFIG.DEFAULT_YEARS.map((y) => `<option value="${escapeHtml(y)}">${escapeHtml(y)}</option>`).join('')}
                  </select>
                </div>
                <div class="form-group">
                  <label class="form-label">班別（選填）</label>
                  <input class="input" id="gtStuClass" placeholder="如 4T" />
                </div>
                <div class="form-group">
                  <label class="form-label">學號（選填）</label>
                  <input class="input" id="gtStuNo" type="number" placeholder="如 15" />
                </div>
              </div>
              <button type="button" class="btn btn-jade" id="btnGtAddStudent">新增學生帳號</button>
            </div>

            <div class="card-subtle">
              <h3 class="text-serif" style="margin-top:0;color:var(--indigo-900);">現有學生名單與暱稱審查（${students.length} 人）</h3>
              <div class="table-wrap" style="max-height:360px;overflow-y:auto;">
                <table class="data-table">
                  <thead><tr><th>年份 / 班別(號)</th><th>真實全名</th><th>金榜暱稱</th><th>操作</th></tr></thead>
                  <tbody>
                    ${students.map((s) => `
                      <tr>
                        <td>${escapeHtml(s.year)} ${escapeHtml(s.className || '-')}(${escapeHtml(s.classNo || '-')})</td>
                        <td><strong>${escapeHtml(s.fullName)}</strong></td>
                        <td>${s.nickname ? `<span class="badge badge-gold">${escapeHtml(s.nickname)}</span>` : '<span class="text-muted">（未設定）</span>'}</td>
                        <td>
                          ${s.nickname ? `<button type="button" class="btn btn-outline btn-sm clear-nick-btn" data-id="${escapeHtml(s.id)}">🧹 清除不當暱稱</button>` : '<span class="text-muted">-</span>'}
                        </td>
                      </tr>
                    `).join('')}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        ` : ''}
      </div>
    `;

    document.querySelectorAll('[data-ttab]').forEach((btn) => {
      btn.onclick = () => { state.teacherTab = btn.dataset.ttab; renderGeneralTeacher(root); };
    });
    bindDashboardRefreshBtn(root, () => renderGeneralTeacher(root));
    bindFilterEvents(root, () => renderGeneralTeacher(root), false, records);
    bindTeacherAssignmentsEvents(root, () => renderGeneralTeacher(root));
    bindTeacherLeaderboardEvents(root, () => renderGeneralTeacher(root), false);
    bindTeacherHonorsEvents(root, () => renderGeneralTeacher(root), false);
    bindTeacherBankEvents(root, () => renderGeneralTeacher(root));

    root.querySelectorAll('.clear-nick-btn').forEach((btn) => {
      btn.onclick = async () => {
        btn.disabled = true;
        const res = await QXF.Storage.clearStudentNickname(btn.dataset.id);
        if (res && res.ok) {
          toast('🧹 已清除該學生之公開暱稱，金榜將還原為遮罩名！');
          renderGeneralTeacher(root);
        } else {
          btn.disabled = false;
          toast((res && res.error) || '清除失敗。');
        }
      };
    });

    const addBtn = document.getElementById('btnGtAddStudent');
    if (addBtn) {
      addBtn.onclick = async () => {
        addBtn.disabled = true;
        const res = await QXF.Storage.upsertStudent({
          fullName: document.getElementById('gtStuName').value,
          email: document.getElementById('gtStuEmail').value,
          year: document.getElementById('gtStuYear').value,
          className: document.getElementById('gtStuClass').value,
          classNo: document.getElementById('gtStuNo').value
        });
        addBtn.disabled = false;
        if (!res || !res.ok) { toast((res && res.error) || '新增失敗。'); return; }
        toast(`已成功新增學生：${res.student.fullName}！`);
        renderGeneralTeacher(root);
      };
    }
  }

  // =========================================================================
  // 第三層（超級管理員）：完整管理後台（含實名金榜＆爭霸、榮譽獲取狀況與聯動學習紀錄）
  // =========================================================================
  function renderSuperAdmin(root) {
    const students = QXF.Storage.getStudents();
    const teachers = QXF.Storage.getTeachers();
    const allRecords = QXF.Storage.getRecords();
    const assignments = QXF.Storage.getAssignments();
    const filteredRecords = filterRecords(allRecords, students);
    const settings = QXF.Storage.getSettings();

    root.innerHTML = `
      <div class="card mb-3">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px;flex-wrap:wrap;">
          <div style="min-width:240px;flex:1;">
            <span class="badge badge-red">👑 超級管理員專區（實名檢視）</span>
            <h2 class="text-serif" style="margin:6px 0 4px;color:var(--indigo-900);">強攻十二篇 — 超級管理後台</h2>
            <p class="text-muted" style="margin:0;">派發限期測驗與一鍵匯出成績、實名檢視龍門金榜＆爭霸、學生榮譽狀與徽章獲取狀況、依班別或個別同學查閱學習紀錄及管理名單。</p>
          </div>
          ${renderDashboardRefreshHtml()}
        </div>

        <div class="tabs mt-3">
          <button type="button" class="tab-btn ${state.adminTab === 'analytics' ? 'active' : ''}" data-atab="analytics">📊 學習紀錄與匯出</button>
          <button type="button" class="tab-btn ${state.adminTab === 'assignments' ? 'active' : ''}" data-atab="assignments">📋 派發測驗與收卷（${assignments.length}）</button>
          <button type="button" class="tab-btn ${state.adminTab === 'leaderboard' ? 'active' : ''}" data-atab="leaderboard">🏆 龍門金榜＆爭霸（實名）</button>
          <button type="button" class="tab-btn ${state.adminTab === 'honors' ? 'active' : ''}" data-atab="honors">🏅 榮譽狀＆專屬徽章</button>
          <button type="button" class="tab-btn ${state.adminTab === 'bank' ? 'active' : ''}" data-atab="bank">📚 題庫總覽與答案</button>
          <button type="button" class="tab-btn ${state.adminTab === 'students' ? 'active' : ''}" data-atab="students">🎓 學生名單（${students.length}）</button>
          <button type="button" class="tab-btn ${state.adminTab === 'teachers' ? 'active' : ''}" data-atab="teachers">👩‍🏫 一般老師（${teachers.length}）</button>
          <button type="button" class="tab-btn ${state.adminTab === 'settings' ? 'active' : ''}" data-atab="settings">⚙️ 雲端設定</button>
        </div>

        <div id="adminPane">
          ${state.adminTab === 'analytics' ? renderAnalyticsPaneHtml(filteredRecords, students, allRecords, true) : ''}
          ${state.adminTab === 'assignments' ? renderTeacherAssignmentsPaneHtml(students, allRecords) : ''}
          ${state.adminTab === 'leaderboard' ? renderTeacherLeaderboardPaneHtml(students, allRecords) : ''}
          ${state.adminTab === 'honors' ? renderTeacherHonorsPaneHtml(students, allRecords) : ''}
          ${state.adminTab === 'bank' ? renderTeacherBankPaneHtml() : ''}
          ${state.adminTab === 'students' ? renderAdminStudentsHtml(students) : ''}
          ${state.adminTab === 'teachers' ? renderAdminTeachersHtml(teachers) : ''}
          ${state.adminTab === 'settings' ? renderAdminSettingsHtml(settings) : ''}
        </div>
      </div>
    `;

    document.querySelectorAll('[data-atab]').forEach((btn) => {
      btn.onclick = () => { state.adminTab = btn.dataset.atab; renderSuperAdmin(root); };
    });
    bindDashboardRefreshBtn(root, () => renderSuperAdmin(root));
    bindFilterEvents(root, () => renderSuperAdmin(root), true, filteredRecords);
    bindTeacherAssignmentsEvents(root, () => renderSuperAdmin(root));
    bindTeacherLeaderboardEvents(root, () => renderSuperAdmin(root), true);
    bindTeacherHonorsEvents(root, () => renderSuperAdmin(root), true);
    bindTeacherBankEvents(root, () => renderSuperAdmin(root));
    bindAdminActions(root, filteredRecords);
  }

  function filterRecords(records, students) {
    const cls = String(state.filters.className || 'ALL').toUpperCase();
    const targetStuId = state.filters.studentId || 'ALL';
    const kw = String(state.filters.keyword || '').trim().toLowerCase();
    let targetStuKey = '';
    if (targetStuId !== 'ALL') {
      const stu = (students || []).find((s) => s.id === targetStuId || QXF.Storage.getStudentKey(s) === targetStuId);
      if (stu) targetStuKey = QXF.Storage.getStudentKey(stu);
    }

    return (records || []).filter((r) => {
      if (cls !== 'ALL' && String(r.className || '').toUpperCase() !== cls) return false;
      if (targetStuId !== 'ALL') {
        const matchId = r.studentId && r.studentId === targetStuId;
        const matchKey = targetStuKey && QXF.Storage.getStudentKey(r) === targetStuKey;
        const matchRawKey = QXF.Storage.getStudentKey(r) === targetStuId;
        if (!matchId && !matchKey && !matchRawKey) return false;
      }
      if (state.filters.passageId !== 'ALL' && (r.passageId || '') !== state.filters.passageId) return false;
      if (kw) {
        const hay = `${r.fullName || ''} ${r.className || ''} ${r.classNo || ''} ${r.passageTitle || ''} ${r.modeTitle || ''}`.toLowerCase();
        if (!hay.includes(kw)) return false;
      }
      return true;
    });
  }

  function renderAnalyticsPaneHtml(records, students, allRecords, canExport) {
    const classSet = getSortedClassesForTeacher(students, allRecords);
    const studentsInScope = getSortedStudentsForClass(students, state.filters.className);
    const avgAcc = records.length ? Math.round(records.reduce((a, b) => a + Number(b.accuracy || 0), 0) / records.length) : 0;
    const totalXp = records.reduce((a, b) => a + Number(b.pointsEarned || 0), 0);
    const activeStudentCount = new Set(records.filter((r) => r.role !== 'guest').map((r) => r.studentId || QXF.Storage.getStudentKey(r))).size;

    // 判斷是否選定單一學生，生成專屬實名學習檔案摘要卡
    let selectedStudentCardHtml = '';
    if (state.filters.studentId !== 'ALL') {
      const stu = (students || []).find((s) => s.id === state.filters.studentId || QXF.Storage.getStudentKey(s) === state.filters.studentId);
      if (stu) {
        const stuAllRecs = QXF.Storage.getRecordsForStudent(stu);
        const honors = QXF.Honors
          ? QXF.Honors.evaluateHonors(stuAllRecs, { clearedMistakesAll: QXF.Storage.hasClearedAllMistakes(QXF.Storage.getStudentKey(stu)) })
          : { metrics: { xp: 0, attempts: stuAllRecs.length, currentStreak: 0, bestStreak: 0, bestByPassage: {} }, unlockedCertificates: [], unlockedBadges: [], certificates: [], badges: [] };
        const rk = QXF.Storage.getRankInfo(honors.metrics.xp).current;
        const stuAvg = stuAllRecs.length ? Math.round(stuAllRecs.reduce((s, r) => s + Number(r.accuracy || 0), 0) / stuAllRecs.length) : 0;
        const bp = honors.metrics.bestByPassage || {};
        selectedStudentCardHtml = `
          <div class="teacher-student-summary mb-3">
            <div class="flex-between" style="align-items:flex-start;">
              <div>
                <div class="flex-gap" style="gap:8px;">
                  <strong class="text-serif" style="font-size:1.2rem;color:var(--indigo-900);">🎓 ${escapeHtml(stu.fullName)}</strong>
                  <span class="badge badge-indigo">${escapeHtml(stu.year)} ${escapeHtml(stu.className)} 班（${escapeHtml(stu.classNo)}號）</span>
                  <span class="badge badge-gold">${rk.icon} ${escapeHtml(rk.title)}</span>
                  ${stu.nickname ? `<span class="badge badge-muted">金榜暱稱：${escapeHtml(stu.nickname)}</span>` : ''}
                </div>
                <div class="text-muted mt-1" style="font-size:0.84rem;">
                  累計 <strong>${stuAllRecs.length}</strong> 場 ・ 功名積分 <strong>${honors.metrics.xp} XP</strong> ・ 平均準確率 <strong>${stuAvg}%</strong> ・ 連續打卡 <strong>🔥 ${honors.metrics.currentStreak || 0} 天</strong>（最長 ${honors.metrics.bestStreak || 0} 天）
                </div>
                <div class="flex-gap mt-2" style="gap:6px;">
                  <span class="badge ${bp.yueyang >= 80 ? 'badge-jade' : 'badge-muted'}">🏯 岳陽樓記最高：${bp.yueyang ? bp.yueyang + '%' : '未做'}</span>
                  <span class="badge ${bp.lunyu >= 80 ? 'badge-jade' : 'badge-muted'}">📜 論仁論孝最高：${bp.lunyu ? bp.lunyu + '%' : '未做'}</span>
                  <span class="badge ${bp.quanxue >= 80 ? 'badge-jade' : 'badge-muted'}">📘 勸學最高：${bp.quanxue ? bp.quanxue + '%' : '未做'}</span>
                  <span class="badge ${bp.xiaoyao >= 80 ? 'badge-jade' : 'badge-muted'}">🕊️ 逍遙遊最高：${bp.xiaoyao ? bp.xiaoyao + '%' : '未做'}</span>
                  <span class="badge ${bp.lianpo >= 80 ? 'badge-jade' : 'badge-muted'}">🛡️ 廉頗藺相如最高：${bp.lianpo ? bp.lianpo + '%' : '未做'}</span>
                  <span class="badge ${bp.chushi >= 80 ? 'badge-jade' : 'badge-muted'}">⚔️ 出師表最高：${bp.chushi ? bp.chushi + '%' : '未做'}</span>
                  <span class="badge ${bp.shishuo >= 80 ? 'badge-jade' : 'badge-muted'}">🎓 師說最高：${bp.shishuo ? bp.shishuo + '%' : '未做'}</span>
                  <span class="badge ${bp.xishan >= 80 ? 'badge-jade' : 'badge-muted'}">⛰️ 始得西山最高：${bp.xishan ? bp.xishan + '%' : '未做'}</span>
                  <span class="badge ${bp.liuguo >= 80 ? 'badge-jade' : 'badge-muted'}">🏛️ 六國論最高：${bp.liuguo ? bp.liuguo + '%' : '未做'}</span>
                  <span class="badge ${bp.tangshi >= 80 ? 'badge-jade' : 'badge-muted'}">🏔️ 唐詩三首最高：${bp.tangshi ? bp.tangshi + '%' : '未做'}</span>
                  <span class="badge ${bp.cisan >= 80 ? 'badge-jade' : 'badge-muted'}">🌊 詞三首最高：${bp.cisan ? bp.cisan + '%' : '未做'}</span>
                  <span class="badge ${bp.yuwo >= 80 ? 'badge-jade' : 'badge-muted'}">🐟 魚我所欲也最高：${bp.yuwo ? bp.yuwo + '%' : '未做'}</span>
                  <span class="badge badge-gold">📜 榮譽狀：${honors.unlockedCertificates.length}/${honors.certificates.length}</span>
                  <span class="badge badge-indigo">🏅 徽章：${honors.unlockedBadges.length}/${honors.badges.length}</span>
                </div>
              </div>
              <div class="flex-gap">
                <button type="button" class="btn btn-gold btn-sm btn-jump-stu-honors" data-cls="${escapeHtml(stu.className)}" data-sid="${escapeHtml(stu.id || QXF.Storage.getStudentKey(stu))}">🏅 查看榮譽狀＆徽章詳情</button>
                <button type="button" class="btn btn-outline btn-sm" id="btnBackToClassAll">↩ 返回全班紀錄</button>
              </div>
            </div>
          </div>
        `;
      }
    } else if (state.filters.className !== 'ALL' && studentsInScope.length > 0) {
      // 選定特定班別時，顯示本班全員快捷點選列表（誰有練習、誰尚未開始一目了然）
      const countByStu = {};
      const xpByStu = {};
      (allRecords || []).forEach((r) => {
        if (r.role === 'guest') return;
        const k = r.studentId || QXF.Storage.getStudentKey(r);
        countByStu[k] = (countByStu[k] || 0) + 1;
        xpByStu[k] = (xpByStu[k] || 0) + Number(r.pointsEarned || 0);
        const k2 = QXF.Storage.getStudentKey(r);
        if (k2 !== k) {
          countByStu[k2] = (countByStu[k2] || 0) + 1;
          xpByStu[k2] = (xpByStu[k2] || 0) + Number(r.pointsEarned || 0);
        }
      });
      const practicedCount = studentsInScope.filter((s) => (countByStu[s.id] || countByStu[QXF.Storage.getStudentKey(s)] || 0) > 0).length;
      const participationPct = Math.round((practicedCount / studentsInScope.length) * 100);
      selectedStudentCardHtml = `
        <div class="card-subtle mb-3" style="border-left:4px solid var(--indigo);">
          <div class="flex-between mb-2">
            <div>
              <strong class="text-serif" style="color:var(--indigo-900);font-size:1.05rem;">🏫 ${escapeHtml(state.filters.className)} 班學習參與概覽</strong>
              <span class="badge badge-jade" style="margin-left:8px;">已參與 ${practicedCount} / ${studentsInScope.length} 人（${participationPct}%）</span>
            </div>
            <button type="button" class="btn btn-gold btn-sm btn-jump-cls-honors" data-cls="${escapeHtml(state.filters.className)}">🏅 查看本班榮譽＆徽章狀況</button>
          </div>
          <div class="text-muted mb-2" style="font-size:0.8rem;">點擊以下任一同學姓名，即可即時切換只查看該同學的個人學習紀錄（淺灰表示尚未開始練習）：</div>
          <div class="class-roster-chips">
            ${studentsInScope.map((s) => {
              const sid = s.id || QXF.Storage.getStudentKey(s);
              const cnt = countByStu[s.id] || countByStu[QXF.Storage.getStudentKey(s)] || 0;
              const xp = xpByStu[s.id] || xpByStu[QXF.Storage.getStudentKey(s)] || 0;
              return `
                <button type="button" class="roster-stu-chip ${cnt > 0 ? 'active' : 'idle'}" data-sid="${escapeHtml(sid)}">
                  <span class="chip-no">${escapeHtml(s.classNo)}</span>
                  <strong>${escapeHtml(s.fullName)}</strong>
                  <span class="chip-meta">${cnt > 0 ? `${cnt}場・${xp}分` : '未做'}</span>
                </button>
              `;
            }).join('')}
          </div>
        </div>
      `;
    }

    return `
      <div class="grid-4 mb-3">
        <div class="card-subtle">
          <div class="text-muted">符合條件紀錄數</div>
          <div class="text-serif" style="font-size:1.45rem;font-weight:900;color:var(--indigo-900);">${records.length} 筆</div>
        </div>
        <div class="card-subtle">
          <div class="text-muted">平均準確率</div>
          <div class="text-serif" style="font-size:1.45rem;font-weight:900;color:var(--jade);">${avgAcc}%</div>
        </div>
        <div class="card-subtle">
          <div class="text-muted">範圍累計積分</div>
          <div class="text-serif" style="font-size:1.45rem;font-weight:900;color:var(--gold);">${totalXp} XP</div>
        </div>
        <div class="card-subtle">
          <div class="text-muted">有紀錄學生／範圍名單</div>
          <div class="text-serif" style="font-size:1.45rem;font-weight:900;color:var(--indigo-700);">${activeStudentCount} / ${studentsInScope.length} 人</div>
        </div>
      </div>

      <div class="card-subtle mb-3">
        <div class="grid-4" style="gap:10px;">
          <div class="form-group" style="margin-bottom:0;">
            <label class="form-label">① 選擇查看某班</label>
            <select class="select" id="fltClass">
              <option value="ALL">全部班別（${classSet.length} 班）</option>
              ${classSet.map((c) => `<option value="${escapeHtml(c)}" ${state.filters.className === c ? 'selected' : ''}>${escapeHtml(c)} 班</option>`).join('')}
            </select>
          </div>
          <div class="form-group" style="margin-bottom:0;">
            <label class="form-label">② 選擇查看某同學${state.filters.className !== 'ALL' ? `（${escapeHtml(state.filters.className)} 班）` : ''}</label>
            <select class="select" id="fltStudent">
              <option value="ALL">${state.filters.className !== 'ALL' ? `全班同學（${studentsInScope.length} 人）` : `全部同學（${studentsInScope.length} 人）`}</option>
              ${studentsInScope.map((s) => {
                const sid = s.id || QXF.Storage.getStudentKey(s);
                return `<option value="${escapeHtml(sid)}" ${state.filters.studentId === sid ? 'selected' : ''}>${escapeHtml(s.className)}(${escapeHtml(s.classNo)}) ${escapeHtml(s.fullName)}</option>`;
              }).join('')}
            </select>
          </div>
          <div class="form-group" style="margin-bottom:0;">
            <label class="form-label">③ 篩選篇章／項目</label>
            <select class="select" id="fltPassage">
              <option value="ALL">全部篇章／競技場</option>
              <option value="yueyang" ${state.filters.passageId === 'yueyang' ? 'selected' : ''}>《岳陽樓記》</option>
              <option value="lunyu" ${state.filters.passageId === 'lunyu' ? 'selected' : ''}>《論仁、論孝、論君子》</option>
              <option value="quanxue" ${state.filters.passageId === 'quanxue' ? 'selected' : ''}>《勸學》（節錄）</option>
              <option value="xiaoyao" ${state.filters.passageId === 'xiaoyao' ? 'selected' : ''}>《逍遙遊》（節錄）</option>
              <option value="lianpo" ${state.filters.passageId === 'lianpo' ? 'selected' : ''}>《廉頗藺相如列傳》（節錄）</option>
              <option value="chushi" ${state.filters.passageId === 'chushi' ? 'selected' : ''}>《出師表》</option>
              <option value="shishuo" ${state.filters.passageId === 'shishuo' ? 'selected' : ''}>《師說》</option>
              <option value="xishan" ${state.filters.passageId === 'xishan' ? 'selected' : ''}>《始得西山宴遊記》</option>
              <option value="liuguo" ${state.filters.passageId === 'liuguo' ? 'selected' : ''}>《六國論》</option>
              <option value="tangshi" ${state.filters.passageId === 'tangshi' ? 'selected' : ''}>《唐詩三首》</option>
              <option value="cisan" ${state.filters.passageId === 'cisan' ? 'selected' : ''}>《詞三首》</option>
              <option value="yuwo" ${state.filters.passageId === 'yuwo' ? 'selected' : ''}>《魚我所欲也》</option>
              <option value="cross" ${state.filters.passageId === 'cross' ? 'selected' : ''}>跨篇 DSE 綜合大考</option>
              <option value="blitz" ${state.filters.passageId === 'blitz' ? 'selected' : ''}>60 秒極速強攻賽</option>
              <option value="daily" ${state.filters.passageId === 'daily' ? 'selected' : ''}>今日強心 5 題</option>
            </select>
          </div>
          <div class="form-group" style="margin-bottom:0;">
            <label class="form-label">④ 快速搜尋姓名／模式</label>
            <input class="input" id="fltKeyword" type="search" placeholder="輸入姓名、學號或模式…" value="${escapeHtml(state.filters.keyword || '')}" />
          </div>
        </div>

        <div class="flex-between mt-2">
          <button type="button" class="btn btn-outline btn-sm" id="btnResetFilters">↺ 重設全部篩選</button>
          <div class="flex-gap">
            <button type="button" class="btn btn-jade btn-sm" id="btnExportCsv">📥 匯出篩選成績 CSV（Excel 適用）</button>
            ${canExport ? `
              <button type="button" class="btn btn-outline btn-sm" id="btnExportTxt">📄 匯出文字報告 (.txt)</button>
              <button type="button" class="btn btn-primary btn-sm" id="btnBackupDrive">☁️ 備份報告到 Google Drive</button>
            ` : ''}
          </div>
        </div>
      </div>

      ${selectedStudentCardHtml}

      <div class="table-wrap">
        <table class="data-table">
          <thead><tr><th>時間</th><th>班別(號)</th><th>學生全名</th><th>篇章／項目</th><th>模式</th><th>得分</th><th>準確率</th><th>用時</th><th>狀態</th><th>操作</th></tr></thead>
          <tbody>
            ${records.length ? records.map((r) => `
              <tr class="${r.suspicious ? 'row-suspicious' : ''}">
                <td>${escapeHtml(new Date(r.timestamp).toLocaleString('zh-HK'))}</td>
                <td>${escapeHtml(r.className || '-')}(${escapeHtml(r.classNo || '-')})</td>
                <td>
                  <button type="button" class="link-stu-name" data-cls="${escapeHtml(r.className || 'ALL')}" data-sid="${escapeHtml(r.studentId || QXF.Storage.getStudentKey(r))}" title="點擊只查看此同學的學習紀錄">
                    <strong>${escapeHtml(r.fullName || '同學')}</strong>
                  </button>
                </td>
                <td>${escapeHtml(r.passageTitle)}</td>
                <td>${escapeHtml(r.modeTitle)}</td>
                <td><strong>${r.score} / ${r.maxScore}</strong></td>
                <td>${r.accuracy}%</td>
                <td>${formatDuration(r.durationSec)}</td>
                <td>
                  ${r.suspicious
                    ? `<span class="suspicious-pill" title="${escapeHtml(r.suspiciousReason || '作答疑有異常')}">⚠️ 疑異常</span>${r.suspiciousReason ? `<div style="font-size:0.74rem;color:#b91c1c;margin-top:2px;">${escapeHtml(r.suspiciousReason)}</div>` : ''}`
                    : r.qualified === false
                      ? `<span class="badge badge-muted">未入榜</span>`
                      : `<span class="badge badge-jade">正常</span>`
                  }
                </td>
                <td>
                  <div class="flex-gap" style="gap:6px;">
                    ${r.details && r.details.length
                      ? `<button type="button" class="btn btn-outline btn-sm view-rec-detail" data-rec-id="${escapeHtml(r.id)}">明細</button>`
                      : ''
                    }
                    <button type="button" class="btn btn-outline btn-sm del-rec-btn" data-rec-id="${escapeHtml(r.id)}" style="color:#b91c1c;border-color:#fca5a5;">🗑️ 刪除</button>
                  </div>
                </td>
              </tr>
            `).join('') : `<tr><td colspan="10" class="text-muted" style="text-align:center;padding:20px;">目前篩選條件下未有學生練習紀錄。</td></tr>`}
          </tbody>
        </table>
      </div>
    `;
  }

  // =========================================================================
  // 老師／超級管理員專屬：📋 派發限期測驗、即時收卷點名與一鍵匯出 CSV 成績單
  // =========================================================================
  function getDefaultHkDateOffset(days) {
    const d = new Date(Date.now() + Number(days || 0) * 86400000);
    return QXF.Honors && QXF.Honors.getHkDateStr ? QXF.Honors.getHkDateStr(d) : d.toISOString().slice(0, 10);
  }

  function renderTeacherAssignmentsPaneHtml(students, allRecords) {
    const assignments = QXF.Storage.getAssignments();
    const classSet = getSortedClassesForTeacher(students, allRecords);
    const examUnits = getSelectableExamUnits();
    const draftUnits = Array.isArray(state.asnDraftUnits) ? state.asnDraftUnits : [];
    const showCreate = state.asnShowCreateForm || assignments.length === 0;

    if ((!state.asnSelectedId || !assignments.some((a) => a.id === state.asnSelectedId)) && assignments.length) {
      state.asnSelectedId = assignments[0].id;
    }
    const selectedAsn = assignments.find((a) => a.id === state.asnSelectedId) || null;
    const rosterData = selectedAsn ? QXF.Storage.computeAssignmentRoster(selectedAsn, state.asnFilterClass) : null;
    const filteredRosterRows = rosterData
      ? rosterData.rows.filter((row) => state.asnFilterStatus === 'ALL' || row.status === state.asnFilterStatus)
      : [];

    const stuListForPicker = getSortedStudentsForClass(students, state.asnDraftStuClassFilter);
    const todayStr = getDefaultHkDateOffset(0);
    const dueStr = getDefaultHkDateOffset(7);

    const targetLabel = (a) => {
      if (a.targetType === 'all') return '全體學生';
      if (a.targetType === 'class') return `${(a.targetClasses || []).join('、')} 班`;
      return `個別指定 ${(a.targetStudentIds || []).length} 位學生`;
    };

    return `
      <div class="teacher-realname-bar mb-3">
        <div class="flex-between">
          <div>
            <strong>📋 派發限期測驗與收卷中心（超級管理員及一般老師皆可使用）</strong>
            <div style="font-size:0.83rem;margin-top:2px;">可自由複選任意篇章／分首組合（如岳陽樓記＋論仁＋論孝＋登樓），自訂題數、時限與「隨機防抄襲／全班統一試題」，派發予指定班別或個別學生並一鍵匯出成績單！</div>
          </div>
          <button type="button" class="btn ${showCreate ? 'btn-outline' : 'btn-primary'} btn-sm" id="btnToggleCreateAsn">
            ${showCreate && assignments.length > 0 ? '▲ 收起建卷表單' : '➕ 建立並派發新測驗'}
          </button>
        </div>
      </div>

      ${showCreate ? `
        <div class="card-subtle mb-3" style="border:2px solid var(--indigo);background:#fbfcff;">
          <h3 class="text-serif" style="margin:0 0 10px;color:var(--indigo-900);">➕ 建立並派發限期測試試卷</h3>
          <div class="grid-2" style="gap:12px;">
            <div class="form-group">
              <label class="form-label" for="asnTitle">① 試卷名稱 *</label>
              <input class="input" id="asnTitle" placeholder="例如：4T 班《岳陽樓記》歷屆真題小測" />
            </div>
            <div class="form-group">
              <label class="form-label" for="asnTargetType">② 派發對象類型 *</label>
              <select class="select" id="asnTargetType">
                <option value="class" ${state.asnDraftTargetType === 'class' ? 'selected' : ''}>🏫 指定班別（可複選多個班別）</option>
                <option value="student" ${state.asnDraftTargetType === 'student' ? 'selected' : ''}>🎓 指定個別學生（補底／拔尖專用）</option>
                <option value="all" ${state.asnDraftTargetType === 'all' ? 'selected' : ''}>🌐 全體已登記學生</option>
              </select>
            </div>
          </div>

          ${state.asnDraftTargetType === 'class' ? `
            <div class="form-group">
              <label class="form-label">勾選目標班別（可多選）*</label>
              <div class="asn-check-wrap">
                ${classSet.length ? classSet.map((c) => `
                  <label class="asn-chk-chip">
                    <input type="checkbox" class="asn-cls-chk" value="${escapeHtml(c)}" />
                    <span>${escapeHtml(c)} 班</span>
                  </label>
                `).join('') : '<span class="text-muted">暫無已登記班別，請先新增學生名單。</span>'}
              </div>
            </div>
          ` : ''}

          ${state.asnDraftTargetType === 'student' ? `
            <div class="form-group">
              <div class="flex-between mb-1">
                <label class="form-label" style="margin:0;">勾選目標個別學生（可多選）*</label>
                <div class="flex-gap" style="gap:6px;">
                  <select class="select" id="asnDraftStuClsFlt" style="width:auto;padding:4px 8px;font-size:0.82rem;">
                    <option value="ALL">全部班別</option>
                    ${classSet.map((c) => `<option value="${escapeHtml(c)}" ${state.asnDraftStuClassFilter === c ? 'selected' : ''}>${escapeHtml(c)} 班</option>`).join('')}
                  </select>
                  <button type="button" class="btn btn-outline btn-sm" id="btnAsnSelectVisibleStu">全選目前名單</button>
                </div>
              </div>
              <div class="asn-check-wrap" style="max-height:170px;overflow-y:auto;">
                ${stuListForPicker.map((s) => `
                  <label class="asn-chk-chip">
                    <input type="checkbox" class="asn-stu-chk" value="${escapeHtml(s.id || QXF.Storage.getStudentKey(s))}" />
                    <span>${escapeHtml(s.className)}(${escapeHtml(s.classNo)}) ${escapeHtml(s.fullName)}</span>
                  </label>
                `).join('')}
              </div>
            </div>
          ` : ''}

          <div class="form-group">
            <div class="flex-between mb-1">
              <label class="form-label" style="margin:0;">③ 自由點選測驗篇章／分首組合（可單選或自由複選）* <span class="badge badge-indigo" id="asnUnitCountBadge" style="margin-left:6px;">已選 ${draftUnits.length} 項</span></label>
              <div class="flex-gap" style="gap:6px;">
                <button type="button" class="btn btn-outline btn-sm" id="btnAsnSelectAllUnits">☑️ 全選 ${examUnits.length} 篇／首</button>
                <button type="button" class="btn btn-outline btn-sm" id="btnAsnClearUnits">🧹 清空</button>
              </div>
            </div>
            <div class="asn-check-wrap">
              ${examUnits.map((u) => `
                <label class="asn-chk-chip">
                  <input type="checkbox" class="asn-unit-chk" value="${escapeHtml(u.unitId)}" ${draftUnits.includes(u.unitId) ? 'checked' : ''} />
                  <span>${u.icon} ${escapeHtml(u.label)}</span>
                </label>
              `).join('')}
            </div>
          </div>

          <div class="grid-4" style="gap:10px;">
            <div class="form-group">
              <label class="form-label" for="asnModeId">④ 測驗題型模式 *</label>
              <select class="select" id="asnModeId">
                <option value="objective-mix">🎯 客觀題精準小測（選擇＋填充＋判斷・自動精準計分）</option>
                <option value="all-mix">🔥 全題型綜合模擬（含詞解・句譯・判斷・填表・短長答）</option>
                <option value="past-paper">🏛️ 歷屆 DSE 真題特訓（只考歷屆文憑試真題）</option>
                ${MODE_META.map((m) => `<option value="${escapeHtml(m.id)}">${m.icon} ${escapeHtml(m.title)}</option>`).join('')}
              </select>
            </div>
            <div class="form-group">
              <label class="form-label" for="asnQCount">⑤ 題目數量</label>
              <select class="select" id="asnQCount">
                <option value="5">5 題（快測）</option>
                <option value="8">8 題</option>
                <option value="10" selected>10 題（標準小測）</option>
                <option value="12">12 題</option>
                <option value="15">15 題</option>
                <option value="20">20 題</option>
                <option value="25">25 題</option>
                <option value="0">全部題目（所選範圍全出）</option>
              </select>
            </div>
            <div class="form-group">
              <label class="form-label" for="asnTimeLimitMin">⑥ 測驗時限（倒數自動收卷）</label>
              <select class="select" id="asnTimeLimitMin">
                <option value="0" selected>不限時</option>
                <option value="10">⏱️ 10 分鐘</option>
                <option value="15">⏱️ 15 分鐘</option>
                <option value="20">⏱️ 20 分鐘</option>
                <option value="30">⏱️ 30 分鐘</option>
                <option value="45">⏱️ 45 分鐘</option>
              </select>
            </div>
            <div class="form-group">
              <label class="form-label" for="asnDrawMode">⑦ 出題方式（防抄襲／講卷）</label>
              <select class="select" id="asnDrawMode">
                <option value="random" selected>🎲 各人隨機抽題（防抄襲）</option>
                <option value="fixed">🔒 全班統一試題（方便講解）</option>
              </select>
            </div>
          </div>

          <div class="grid-4" style="gap:10px;">
            <div class="form-group">
              <label class="form-label" for="asnStartDate">⑧ 開始日期</label>
              <input class="input" id="asnStartDate" type="date" value="${escapeHtml(todayStr)}" />
            </div>
            <div class="form-group">
              <label class="form-label" for="asnDueDate">⑨ 截止日期 *</label>
              <input class="input" id="asnDueDate" type="date" value="${escapeHtml(dueStr)}" />
            </div>
            <div class="form-group">
              <label class="form-label" for="asnMaxAttempts">⑩ 限考次數</label>
              <select class="select" id="asnMaxAttempts">
                <option value="1" selected>限考 1 次（正式小測）</option>
                <option value="2">最多 2 次</option>
                <option value="3">最多 3 次</option>
                <option value="0">不限次數（功課練習）</option>
              </select>
            </div>
            <div class="form-group">
              <label class="form-label" for="asnScoringRule">⑪ 採計分數規則</label>
              <select class="select" id="asnScoringRule">
                <option value="first">採計首次成績</option>
                <option value="best" selected>採計最高成績</option>
              </select>
            </div>
          </div>

          <div class="flex-between mt-1">
            <label style="display:inline-flex;align-items:center;gap:6px;font-size:0.88rem;font-weight:700;color:#991b1b;cursor:pointer;">
              <input type="checkbox" id="asnPastOnly" />
              <span>🏛️ 僅從「歷屆 DSE 試題」中抽題（如所選題型含歷屆真題）</span>
            </label>
            <button type="button" class="btn btn-primary" id="btnCreateAssignment">🚀 立即派發測驗</button>
          </div>
        </div>
      ` : ''}

      ${assignments.length === 0 ? `
        <div class="card-subtle" style="text-align:center;padding:28px;">
          <div style="font-size:2rem;">📋</div>
          <strong style="color:var(--indigo-900);">暫未派發任何限期測驗</strong>
          <p class="text-muted mt-1">填寫上方表單即可向指定班別或個別學生派發測試試卷，學生登入後會立即在大廳頂部看到待辦任務！</p>
        </div>
      ` : `
        <div class="asn-list-strip mb-3">
          ${assignments.map((a) => {
            const st = QXF.Storage.computeAssignmentRoster(a, 'ALL').summary;
            const active = selectedAsn && selectedAsn.id === a.id;
            return `
              <button type="button" class="asn-pick-card ${active ? 'active' : ''}" data-pick-asn="${escapeHtml(a.id)}">
                <div class="flex-between" style="gap:6px;">
                  <span class="badge ${a.status === 'closed' ? 'badge-muted' : 'badge-jade'}">${a.status === 'closed' ? '🔒 已關閉' : '🟢 收卷中'}</span>
                  <span class="text-muted" style="font-size:0.76rem;">截止 ${escapeHtml(a.dueDate)}</span>
                </div>
                <div style="font-weight:800;color:var(--indigo-900);margin:5px 0 2px;font-size:0.95rem;">${escapeHtml(a.title)}</div>
                <div class="text-muted" style="font-size:0.78rem;">對象：${escapeHtml(targetLabel(a))} ｜ 已交 <strong>${st.submitted} / ${st.total}</strong></div>
              </button>
            `;
          }).join('')}
        </div>

        ${selectedAsn && rosterData ? `
          <div class="card-subtle">
            <div class="flex-between mb-2" style="align-items:flex-start;">
              <div>
                <div class="flex-gap" style="gap:6px;">
                  <strong class="text-serif" style="font-size:1.18rem;color:var(--indigo-900);">📑 ${escapeHtml(selectedAsn.title)}</strong>
                  <span class="badge ${selectedAsn.status === 'closed' ? 'badge-muted' : 'badge-jade'}">${selectedAsn.status === 'closed' ? '🔒 已停止收卷' : '🟢 開放收卷中'}</span>
                  ${selectedAsn.timeLimitMin > 0 ? `<span class="badge badge-gold">⏱️ 限時 ${selectedAsn.timeLimitMin} 分鐘</span>` : ''}
                  <span class="badge badge-indigo">${selectedAsn.drawMode === 'random' ? '🎲 各人隨機抽題' : '🔒 全班統一試題'}</span>
                  ${selectedAsn.pastOnly ? `<span class="badge-dse-past">🏛️ 歷屆真題</span>` : ''}
                </div>
                <div class="text-muted mt-1" style="font-size:0.84rem;">
                  範圍：${escapeHtml(selectedAsn.passageTitle)} ・ ${escapeHtml(selectedAsn.modeTitle)}（${selectedAsn.questionCount > 0 ? `${selectedAsn.questionCount} 題` : '全部題目'}） ｜ 對象：${escapeHtml(targetLabel(selectedAsn))} ｜ 期限：${escapeHtml(selectedAsn.startDate || '-')} 至 <strong>${escapeHtml(selectedAsn.dueDate)}</strong> ｜ 發布：${escapeHtml(selectedAsn.createdBy || '老師')}
                </div>
              </div>
              <div class="flex-gap" style="gap:6px;">
                <button type="button" class="btn btn-jade btn-sm" id="btnExportAsnCsv">📥 匯出本卷成績 CSV（Excel）</button>
                <button type="button" class="btn btn-gold btn-sm" id="btnCopyAsnMissing">📋 複製未交名單（${rosterData.summary.missing}）</button>
                <button type="button" class="btn btn-outline btn-sm" id="btnToggleAsnStatus" data-aid="${escapeHtml(selectedAsn.id)}" data-next="${selectedAsn.status === 'closed' ? 'active' : 'closed'}">
                  ${selectedAsn.status === 'closed' ? '🔓 重新開放收卷' : '🔒 關閉收卷'}
                </button>
                <button type="button" class="btn btn-outline btn-sm" id="btnDeleteAsn" data-aid="${escapeHtml(selectedAsn.id)}" style="color:#b91c1c;border-color:#fca5a5;">🗑️ 刪除</button>
              </div>
            </div>

            <div class="grid-4 mb-3">
              <div class="card-subtle" style="background:#fff;">
                <div class="text-muted">應交人數</div>
                <div class="text-serif" style="font-size:1.35rem;font-weight:900;color:var(--indigo-900);">${rosterData.summary.total} 人</div>
              </div>
              <div class="card-subtle" style="background:#fff;">
                <div class="text-muted">✅ 已完成（準時／逾期）</div>
                <div class="text-serif" style="font-size:1.35rem;font-weight:900;color:var(--jade);">${rosterData.summary.submitted} 人 <span style="font-size:0.82rem;font-weight:600;color:var(--ink-secondary);">(${rosterData.summary.onTime} 準時 / ${rosterData.summary.late} 逾期)</span></div>
              </div>
              <div class="card-subtle" style="background:#fff;">
                <div class="text-muted">❌ 尚未完成</div>
                <div class="text-serif" style="font-size:1.35rem;font-weight:900;color:#b91c1c;">${rosterData.summary.missing} 人</div>
              </div>
              <div class="card-subtle" style="background:#fff;">
                <div class="text-muted">📊 已交平均準確率</div>
                <div class="text-serif" style="font-size:1.35rem;font-weight:900;color:var(--gold);">${rosterData.summary.avgAcc}%</div>
              </div>
            </div>

            <div class="flex-between mb-2">
              <div class="flex-gap" style="gap:8px;">
                <select class="select" id="asnFltClass" style="width:auto;padding:6px 10px;">
                  <option value="ALL">全部目標班別</option>
                  ${classSet.map((c) => `<option value="${escapeHtml(c)}" ${state.asnFilterClass === c ? 'selected' : ''}>${escapeHtml(c)} 班</option>`).join('')}
                </select>
                <select class="select" id="asnFltStatus" style="width:auto;padding:6px 10px;">
                  <option value="ALL" ${state.asnFilterStatus === 'ALL' ? 'selected' : ''}>全部狀態（${rosterData.rows.length}）</option>
                  <option value="on_time" ${state.asnFilterStatus === 'on_time' ? 'selected' : ''}>✅ 準時完成（${rosterData.summary.onTime}）</option>
                  <option value="late" ${state.asnFilterStatus === 'late' ? 'selected' : ''}>⏰ 逾期完成（${rosterData.summary.late}）</option>
                  <option value="missing" ${state.asnFilterStatus === 'missing' ? 'selected' : ''}>❌ 未完成（${rosterData.summary.missing}）</option>
                </select>
              </div>
              <span class="text-muted" style="font-size:0.82rem;">計分方式：<strong>${selectedAsn.scoringRule === 'first' ? '採計首次成績' : '採計最高成績'}</strong> ｜ 按班別與班號排序</span>
            </div>

            <div class="table-wrap">
              <table class="data-table">
                <thead>
                  <tr><th>班別(號)</th><th>學生全名</th><th>完成狀態</th><th>作答次數</th><th>採計得分</th><th>準確率</th><th>用時</th><th>提交時間</th></tr>
                </thead>
                <tbody>
                  ${filteredRosterRows.length ? filteredRosterRows.map((row) => `
                    <tr>
                      <td>${escapeHtml(row.student.className || '-')}(${escapeHtml(row.student.classNo || '-')})</td>
                      <td><strong>${escapeHtml(row.student.fullName)}</strong></td>
                      <td>
                        ${row.status === 'on_time'
                          ? `<span class="badge badge-jade">✅ 準時完成</span>`
                          : row.status === 'late'
                            ? `<span class="badge badge-gold">⏰ 逾期完成</span>`
                            : `<span class="badge badge-crimson">❌ 未完成</span>`
                        }
                      </td>
                      <td>${row.attempts || 0}</td>
                      <td><strong>${row.score !== null ? `${row.score} / ${row.maxScore}` : '-'}</strong></td>
                      <td>${row.accuracy !== null ? `${row.accuracy}%` : '-'}</td>
                      <td>${row.durationSec !== null ? formatDuration(row.durationSec) : '-'}</td>
                      <td>${row.submittedAt ? escapeHtml(new Date(row.submittedAt).toLocaleString('zh-HK')) : '<span class="text-muted">尚未提交</span>'}</td>
                    </tr>
                  `).join('') : `<tr><td colspan="8" class="text-muted" style="text-align:center;padding:18px;">目前篩選條件下沒有符合的學生。</td></tr>`}
                </tbody>
              </table>
            </div>
          </div>
        ` : ''}
      `}
    `;
  }

  function bindTeacherAssignmentsEvents(root, rerender) {
    const toggleCreateBtn = document.getElementById('btnToggleCreateAsn');
    if (toggleCreateBtn) {
      toggleCreateBtn.onclick = () => {
        state.asnShowCreateForm = !state.asnShowCreateForm;
        rerender();
      };
    }
    const targetSel = document.getElementById('asnTargetType');
    if (targetSel) {
      targetSel.onchange = (e) => {
        state.asnDraftTargetType = e.target.value;
        state.asnShowCreateForm = true;
        rerender();
      };
    }
    const draftStuCls = document.getElementById('asnDraftStuClsFlt');
    if (draftStuCls) {
      draftStuCls.onchange = (e) => {
        state.asnDraftStuClassFilter = e.target.value;
        state.asnShowCreateForm = true;
        rerender();
      };
    }
    const selAllStuBtn = document.getElementById('btnAsnSelectVisibleStu');
    if (selAllStuBtn) {
      selAllStuBtn.onclick = () => {
        const boxes = Array.from(root.querySelectorAll('.asn-stu-chk'));
        const allChecked = boxes.length > 0 && boxes.every((b) => b.checked);
        boxes.forEach((b) => { b.checked = !allChecked; });
      };
    }
    const syncDraftUnits = () => {
      state.asnDraftUnits = Array.from(root.querySelectorAll('.asn-unit-chk:checked')).map((el) => el.value);
      const badge = document.getElementById('asnUnitCountBadge');
      if (badge) badge.textContent = `已選 ${state.asnDraftUnits.length} 項`;
    };
    root.querySelectorAll('.asn-unit-chk').forEach((chk) => {
      chk.onchange = syncDraftUnits;
    });
    const selAllUnitsBtn = document.getElementById('btnAsnSelectAllUnits');
    if (selAllUnitsBtn) {
      selAllUnitsBtn.onclick = () => {
        root.querySelectorAll('.asn-unit-chk').forEach((el) => { el.checked = true; });
        syncDraftUnits();
      };
    }
    const clrUnitsBtn = document.getElementById('btnAsnClearUnits');
    if (clrUnitsBtn) {
      clrUnitsBtn.onclick = () => {
        root.querySelectorAll('.asn-unit-chk').forEach((el) => { el.checked = false; });
        syncDraftUnits();
      };
    }

    const createBtn = document.getElementById('btnCreateAssignment');
    if (createBtn) {
      createBtn.onclick = async () => {
        const title = (document.getElementById('asnTitle').value || '').trim();
        const targetType = document.getElementById('asnTargetType').value;
        const targetClasses = Array.from(root.querySelectorAll('.asn-cls-chk:checked')).map((el) => el.value);
        const targetStudentIds = Array.from(root.querySelectorAll('.asn-stu-chk:checked')).map((el) => el.value);
        const unitIds = Array.from(root.querySelectorAll('.asn-unit-chk:checked')).map((el) => el.value);
        const allUnits = getSelectableExamUnits();
        const selectedUnitObjs = unitIds.map((uid) => allUnits.find((u) => u.unitId === uid)).filter(Boolean);
        const passageId = unitIds.length === 1 && !unitIds[0].includes(':') ? unitIds[0] : 'cross';
        const passageTitle = selectedUnitObjs.length === allUnits.length
          ? `全套 12 篇（${allUnits.length} 單元）`
          : selectedUnitObjs.length <= 4
            ? selectedUnitObjs.map((u) => u.label).join('＋')
            : `${selectedUnitObjs.slice(0, 3).map((u) => u.label).join('＋')}…等 ${selectedUnitObjs.length} 項`;
        const modeSel = document.getElementById('asnModeId');
        const modeId = modeSel.value;
        const modeTitle = modeSel.options[modeSel.selectedIndex] ? modeSel.options[modeSel.selectedIndex].textContent : modeId;
        const questionCount = Number(document.getElementById('asnQCount').value || 0);
        const timeLimitMin = Number(document.getElementById('asnTimeLimitMin').value || 0);
        const drawMode = document.getElementById('asnDrawMode').value === 'fixed' ? 'fixed' : 'random';
        const startDate = document.getElementById('asnStartDate').value;
        const dueDate = document.getElementById('asnDueDate').value;
        const maxAttempts = Number(document.getElementById('asnMaxAttempts').value || 0);
        const scoringRule = document.getElementById('asnScoringRule').value;
        const pastOnly = Boolean(document.getElementById('asnPastOnly').checked);

        if (!title) { toast('請輸入測驗試卷名稱！'); document.getElementById('asnTitle').focus(); return; }
        if (!unitIds.length) { toast('請至少勾選一個測驗篇章或分首！'); return; }
        if (!dueDate) { toast('請選擇截止日期！'); return; }
        if (targetType === 'class' && !targetClasses.length) { toast('請至少勾選一個目標班別！'); return; }
        if (targetType === 'student' && !targetStudentIds.length) { toast('請至少勾選一位目標學生！'); return; }

        createBtn.disabled = true;
        createBtn.textContent = '⏳ 正在派發測驗……';
        const res = await QXF.Storage.createAssignment({
          title, targetType, targetClasses, targetStudentIds,
          passageId, passageTitle, unitIds, modeId, modeTitle,
          questionCount, timeLimitMin, drawMode,
          startDate, dueDate, maxAttempts, scoringRule, pastOnly
        });
        createBtn.disabled = false;
        createBtn.textContent = '🚀 立即派發測驗';
        if (!res || !res.ok) {
          toast((res && res.error) || '派發測驗失敗，請檢查雲端後端是否已更新。');
          return;
        }
        state.asnSelectedId = res.assignment.id;
        state.asnShowCreateForm = false;
        state.asnFilterClass = 'ALL';
        state.asnFilterStatus = 'ALL';
        toast(`🚀 已成功派發測驗「${res.assignment.title}」！`);
        rerender();
      };
    }

    root.querySelectorAll('[data-pick-asn]').forEach((btn) => {
      btn.onclick = () => {
        state.asnSelectedId = btn.dataset.pickAsn;
        state.asnFilterClass = 'ALL';
        state.asnFilterStatus = 'ALL';
        rerender();
      };
    });

    const fltCls = document.getElementById('asnFltClass');
    if (fltCls) fltCls.onchange = (e) => { state.asnFilterClass = e.target.value; rerender(); };
    const fltSt = document.getElementById('asnFltStatus');
    if (fltSt) fltSt.onchange = (e) => { state.asnFilterStatus = e.target.value; rerender(); };

    const expBtn = document.getElementById('btnExportAsnCsv');
    if (expBtn) {
      expBtn.onclick = () => {
        const asn = QXF.Storage.getAssignments().find((a) => a.id === state.asnSelectedId);
        if (!asn) return;
        const data = QXF.Storage.computeAssignmentRoster(asn, state.asnFilterClass);
        const rows = data.rows.filter((r) => state.asnFilterStatus === 'ALL' || r.status === state.asnFilterStatus);
        const clsTag = state.asnFilterClass !== 'ALL' ? `_${state.asnFilterClass}班` : '';
        const safeName = (asn.title || '測驗成績').replace(/[\\/:*?"<>|]/g, '_');
        downloadFile(`${safeName}${clsTag}_${getDefaultHkDateOffset(0)}.csv`, QXF.Storage.exportAssignmentCsv(asn, rows), 'text/csv;charset=utf-8;');
        toast(`📥 已匯出「${asn.title}」成績表 CSV（共 ${rows.length} 人）！`);
      };
    }

    const copyBtn = document.getElementById('btnCopyAsnMissing');
    if (copyBtn) {
      copyBtn.onclick = async () => {
        const asn = QXF.Storage.getAssignments().find((a) => a.id === state.asnSelectedId);
        if (!asn) return;
        const data = QXF.Storage.computeAssignmentRoster(asn, state.asnFilterClass);
        const missing = data.rows.filter((r) => r.status === 'missing');
        if (!missing.length) { toast('🎉 太棒了！全部目標學生已完成本項測驗！'); return; }
        const text = `【未交測驗名單｜${asn.title}（截止：${asn.dueDate}）】\n` + missing.map((r) => `${r.student.className}(${r.student.classNo}) ${r.student.fullName}`).join('\n');
        try {
          await navigator.clipboard.writeText(text);
          toast(`📋 已複製 ${missing.length} 位未交同學名單至剪貼簿！`);
        } catch (e) {
          openModal('📋 未交名單（請複製）', `<textarea class="textarea" style="min-height:180px;">${escapeHtml(text)}</textarea>`);
        }
      };
    }

    const togStBtn = document.getElementById('btnToggleAsnStatus');
    if (togStBtn) {
      togStBtn.onclick = async () => {
        togStBtn.disabled = true;
        const res = await QXF.Storage.toggleAssignmentStatus(togStBtn.dataset.aid, togStBtn.dataset.next);
        if (res && res.ok) {
          toast(res.status === 'closed' ? '🔒 已關閉本次測驗收卷。' : '🔓 已重新開放收卷！');
          rerender();
        } else {
          togStBtn.disabled = false;
          toast((res && res.error) || '更新狀態失敗。');
        }
      };
    }

    const delBtn = document.getElementById('btnDeleteAsn');
    if (delBtn) {
      delBtn.onclick = async () => {
        if (!confirm('確定要刪除此測驗任務嗎？（學生已提交的練習紀錄仍會保留在「學習紀錄」中）')) return;
        delBtn.disabled = true;
        const res = await QXF.Storage.deleteAssignment(delBtn.dataset.aid);
        if (res && res.ok) {
          state.asnSelectedId = '';
          toast('🗑️ 已刪除該測驗任務。');
          rerender();
        } else {
          delBtn.disabled = false;
          toast((res && res.error) || '刪除失敗。');
        }
      };
    }
  }

  // =========================================================================
  // 老師／超級管理員專屬：實名「龍門金榜＆爭霸」（全名展示，不屏蔽）
  // =========================================================================
  function renderTeacherLeaderboardPaneHtml(students, allRecords) {
    const classSet = getSortedClassesForTeacher(students, allRecords);
    const lbData = QXF.Storage.computeTeacherLeaderboards(state.teacherLbClass);
    const scope = state.teacherLbScope || 'all';

    const scopeBtns = `
      <div class="flex-gap" style="gap:6px;">
        <button type="button" class="btn btn-sm ${scope === 'all' ? 'btn-gold' : 'btn-outline'} tlb-scope-btn" data-tscope="all">👑 個人總榜</button>
        <button type="button" class="btn btn-sm ${scope === 'weekly' ? 'btn-gold' : 'btn-outline'} tlb-scope-btn" data-tscope="weekly">📅 本週新星榜</button>
        <button type="button" class="btn btn-sm ${scope === 'improvement' ? 'btn-gold' : 'btn-outline'} tlb-scope-btn" data-tscope="improvement">📈 進步之星榜</button>
        <button type="button" class="btn btn-sm ${scope === 'streak' ? 'btn-gold' : 'btn-outline'} tlb-scope-btn" data-tscope="streak">🔥 連續打卡榜</button>
        <button type="button" class="btn btn-sm ${scope === 'class' ? 'btn-gold' : 'btn-outline'} tlb-scope-btn" data-tscope="class">⚔️ 班際爭霸</button>
        <button type="button" class="btn btn-sm ${scope === 'blitz' ? 'btn-gold' : 'btn-outline'} tlb-scope-btn" data-tscope="blitz">⚡ 60秒極速榜</button>
        <button type="button" class="btn btn-sm ${scope === 'exam' ? 'btn-gold' : 'btn-outline'} tlb-scope-btn" data-tscope="exam">🏆 跨篇大考榜</button>
        <button type="button" class="btn btn-sm ${scope === 'yueyang' ? 'btn-gold' : 'btn-outline'} tlb-scope-btn" data-tscope="yueyang">🏯 岳陽樓記</button>
        <button type="button" class="btn btn-sm ${scope === 'lunyu' ? 'btn-gold' : 'btn-outline'} tlb-scope-btn" data-tscope="lunyu">📜 論仁論孝</button>
        <button type="button" class="btn btn-sm ${scope === 'quanxue' ? 'btn-gold' : 'btn-outline'} tlb-scope-btn" data-tscope="quanxue">📘 勸學</button>
        <button type="button" class="btn btn-sm ${scope === 'xiaoyao' ? 'btn-gold' : 'btn-outline'} tlb-scope-btn" data-tscope="xiaoyao">🕊️ 逍遙遊</button>
        <button type="button" class="btn btn-sm ${scope === 'lianpo' ? 'btn-gold' : 'btn-outline'} tlb-scope-btn" data-tscope="lianpo">🛡️ 廉頗藺相如</button>
        <button type="button" class="btn btn-sm ${scope === 'chushi' ? 'btn-gold' : 'btn-outline'} tlb-scope-btn" data-tscope="chushi">⚔️ 出師表</button>
        <button type="button" class="btn btn-sm ${scope === 'shishuo' ? 'btn-gold' : 'btn-outline'} tlb-scope-btn" data-tscope="shishuo">🎓 師說</button>
        <button type="button" class="btn btn-sm ${scope === 'xishan' ? 'btn-gold' : 'btn-outline'} tlb-scope-btn" data-tscope="xishan">⛰️ 始得西山</button>
        <button type="button" class="btn btn-sm ${scope === 'liuguo' ? 'btn-gold' : 'btn-outline'} tlb-scope-btn" data-tscope="liuguo">🏛️ 六國論</button>
        <button type="button" class="btn btn-sm ${scope === 'tangshi' ? 'btn-gold' : 'btn-outline'} tlb-scope-btn" data-tscope="tangshi">🏔️ 唐詩三首</button>
        <button type="button" class="btn btn-sm ${scope === 'cisan' ? 'btn-gold' : 'btn-outline'} tlb-scope-btn" data-tscope="cisan">🌊 詞三首</button>
        <button type="button" class="btn btn-sm ${scope === 'yuwo' ? 'btn-gold' : 'btn-outline'} tlb-scope-btn" data-tscope="yuwo">🐟 魚我所欲也</button>
      </div>
    `;

    const headerBanner = `
      <div class="teacher-realname-bar mb-3">
        <div class="flex-between">
          <div>
            <strong>🔓 老師／管理員實名金榜模式（不屏蔽學生姓名）</strong>
            <div style="font-size:0.83rem;margin-top:2px;">全榜展示學生真實中文全名與學號（並附註學生所設之金榜暱稱）；學生端公開榜仍維持匿名／遮罩私隱保護。</div>
          </div>
          <div class="flex-gap" style="gap:8px;">
            <label for="tlbClassFilter" style="font-size:0.84rem;font-weight:700;color:var(--indigo-900);white-space:nowrap;">班別篩選：</label>
            <select class="select" id="tlbClassFilter" style="width:auto;min-width:140px;padding:7px 10px;">
              <option value="ALL" ${state.teacherLbClass === 'ALL' ? 'selected' : ''}>全部班別</option>
              ${classSet.map((c) => `<option value="${escapeHtml(c)}" ${state.teacherLbClass === c ? 'selected' : ''}>${escapeHtml(c)} 班</option>`).join('')}
            </select>
          </div>
        </div>
      </div>
    `;

    const rowActions = (row) => {
      const sid = row.studentId || row.studentKey;
      return `
        <div class="flex-gap" style="gap:6px;">
          <button type="button" class="btn btn-outline btn-sm tlb-jump-rec" data-cls="${escapeHtml(row.className)}" data-sid="${escapeHtml(sid)}">📊 學習紀錄</button>
          <button type="button" class="btn btn-outline btn-sm tlb-jump-honors" data-cls="${escapeHtml(row.className)}" data-sid="${escapeHtml(sid)}">🏅 榮譽詳情</button>
        </div>
      `;
    };

    const renderTeacherRankCard = (medal, row, extraBadgesHtml, scoreHtml, subHtml) => `
      <div class="teacher-rank-row">
        <div class="trank-top">
          <div class="trank-left">
            <div class="trank-medal">${medal}</div>
            <div class="trank-identity">
              <strong class="trank-fullname">${escapeHtml(row.fullName)}</strong>
              <span class="badge badge-indigo">${escapeHtml(row.className)} (${escapeHtml(row.classNo)}號)</span>
              <span class="badge badge-gold">${row.rankIcon} ${escapeHtml(row.rankTitle)}</span>
              ${row.nickname ? `<span class="badge badge-muted">暱稱：${escapeHtml(row.nickname)}</span>` : ''}
              ${extraBadgesHtml || ''}
            </div>
          </div>
          <div class="trank-score">${scoreHtml}</div>
        </div>
        <div class="trank-bottom">
          <div class="trank-stats">${subHtml}</div>
          ${rowActions(row)}
        </div>
      </div>
    `;

    if (scope === 'improvement') {
      const impList = lbData.improvement || [];
      return `
        ${headerBanner}
        <div class="flex-between mb-3">
          <div>
            <h3 class="text-serif" style="margin:0;color:var(--indigo-900);font-size:1.22rem;">📈 進步之星榜（實名版）</h3>
            <p class="text-muted" style="margin:4px 0 0;">同一篇章反覆溫習並顯著提升的同學（首場有效作答 ≥ 20%，同篇至少 2 場）。</p>
          </div>
          ${scopeBtns}
        </div>
        ${impList.length === 0 ? `<p class="text-muted" style="text-align:center;padding:28px 0;">目前條件下暫未有同篇進步紀錄。</p>` : impList.map((row, i) => {
          const medal = i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : `#${i + 1}`;
          return renderTeacherRankCard(
            medal,
            row,
            '',
            `<span class="imp-delta-pill">📈 +${row.delta}%</span>`,
            `突破篇章：<strong>${escapeHtml(row.passageTitle)}</strong>（由 ${row.baselineAcc}% ➔ <strong>${row.bestAcc}%</strong>，共戰 ${row.attemptsOnPassage} 場）`
          );
        }).join('')}
      `;
    }

    if (scope === 'streak') {
      const stList = lbData.streak || [];
      return `
        ${headerBanner}
        <div class="flex-between mb-3">
          <div>
            <h3 class="text-serif" style="margin:0;color:var(--indigo-900);font-size:1.22rem;">🔥 連續打卡榜（實名版・香港時間）</h3>
            <p class="text-muted" style="margin:4px 0 0;">追蹤每日堅持打卡溫習的同學，掌握各人連續天數與今日打卡狀態。</p>
          </div>
          ${scopeBtns}
        </div>
        ${stList.length === 0 ? `<p class="text-muted" style="text-align:center;padding:28px 0;">目前條件下暫未有打卡紀錄。</p>` : stList.map((row, i) => {
          const medal = i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : `#${i + 1}`;
          const todayBadge = `<span class="badge ${row.activeToday ? 'badge-jade' : 'badge-muted'}">${row.activeToday ? '✅ 今日已打卡' : '⏳ 今日待打卡'}</span>`;
          return renderTeacherRankCard(
            medal,
            row,
            todayBadge,
            `<span class="streak-fire-pill">🔥 ${row.currentStreak} 天</span>`,
            `🏅 歷史最長連勝：<strong>${row.bestStreak} 天</strong> ・ 累計溫習 ${row.activeDays} 天 ・ 總積分 ${row.totalXp} XP`
          );
        }).join('')}
      `;
    }

    if (scope === 'class') {
      const classList = lbData.classRankings || [];
      const maxClassXp = classList.length ? Math.max(1, classList[0].totalXp) : 1;
      return `
        ${headerBanner}
        <div class="flex-between mb-3">
          <div>
            <h3 class="text-serif" style="margin:0;color:var(--indigo-900);font-size:1.22rem;">⚔️ 班際龍虎爭霸榜（實名領袖版）</h3>
            <p class="text-muted" style="margin:4px 0 0;">比較各班總戰力分、參戰人數與平均準確率，並實名標示本班領袖，可直接點擊查閱該班紀錄！</p>
          </div>
          ${scopeBtns}
        </div>
        ${classList.length === 0 ? `<p class="text-muted" style="text-align:center;padding:28px 0;">暫未有班級上榜紀錄。</p>` : classList.map((c, idx) => {
          const medal = idx === 0 ? '🥇 霸主' : idx === 1 ? '🥈 亞軍' : idx === 2 ? '🥉 季軍' : `#${idx + 1}`;
          const barW = Math.max(8, Math.round((c.totalXp / maxClassXp) * 100));
          const highlighted = state.teacherLbClass !== 'ALL' && state.teacherLbClass === c.className;
          return `
            <div class="class-war-card ${highlighted ? 'highlighted-class' : ''}">
              <div class="class-war-head">
                <span style="font-size:1.08rem;color:var(--indigo-950);">${medal} ｜ ${escapeHtml(c.className)} 班</span>
                <span style="font-size:1.12rem;color:var(--gold);">${c.totalXp} 總戰力分</span>
              </div>
              <div class="class-war-track"><div class="class-war-fill" style="width:${barW}%;"></div></div>
              <div class="flex-between text-muted mt-2" style="font-size:0.84rem;">
                <span>👥 參戰人數：<strong>${c.activeStudents} 人</strong> ｜ 完成 ${c.attempts} 場 ｜ 平均準確率 ${c.avgAccuracy}%</span>
                <span>👑 本班領袖：<strong>${escapeHtml(c.topStudent.name)}${c.topStudent.classNo ? `（${escapeHtml(c.topStudent.classNo)}號）` : ''}</strong>（${c.topStudent.xp} 分）</span>
              </div>
              <div class="flex-gap mt-2">
                <button type="button" class="btn btn-outline btn-sm tlb-jump-cls-rec" data-cls="${escapeHtml(c.className)}">📊 查看 ${escapeHtml(c.className)} 班學習紀錄</button>
                <button type="button" class="btn btn-outline btn-sm tlb-jump-cls-honors" data-cls="${escapeHtml(c.className)}">🏅 查看 ${escapeHtml(c.className)} 班榮譽＆徽章</button>
              </div>
            </div>
          `;
        }).join('')}
      `;
    }

    const list = (lbData.scopes && lbData.scopes[scope]) || [];
    const top3 = list.slice(0, 3);
    const scoreDisplay = (row) => {
      if (scope === 'blitz') return `${row.bestBlitzScore} 題（🔥${row.bestStreak}連）`;
      if (scope === 'exam') return `最高 ${row.bestExamAcc}%`;
      return `${row.totalPoints} 分`;
    };
    const isWeekly = scope === 'weekly';

    return `
      ${headerBanner}
      <div class="flex-between mb-2">
        <div>
          <h3 class="text-serif" style="margin:0;color:var(--indigo-900);font-size:1.22rem;">
            ${isWeekly ? `📅 本週新星榜・實名版（由 ${escapeHtml(lbData.weekStart)} 起計）` : '🏆 龍門金榜（實名版）'}
            ${state.teacherLbClass !== 'ALL' ? ` — ${escapeHtml(state.teacherLbClass)} 班` : ''}
          </h3>
          <p class="text-muted" style="margin:4px 0 0;">共 ${list.length} 位上榜同學；點擊右側按鈕即可直接查看該同學的學習紀錄或榮譽狀與徽章詳情。</p>
        </div>
        ${scopeBtns}
      </div>

      ${list.length === 0 ? `<p class="text-muted" style="text-align:center;padding:28px 0;">目前條件下暫未有同學上榜。</p>` : `
        <div class="podium-grid">
          ${top3.map((r, idx) => {
            const cls = idx === 0 ? 'gold' : idx === 1 ? 'silver' : 'bronze';
            const medal = idx === 0 ? '🥇 狀元位' : idx === 1 ? '🥈 榜眼位' : '🥉 探花位';
            return `
              <div class="podium-card ${cls}">
                <div class="podium-medal">${medal}</div>
                <div class="podium-name">${escapeHtml(r.fullName)}</div>
                <div class="podium-meta">${escapeHtml(r.className)} (${escapeHtml(r.classNo)}號) ・ ${r.rankIcon} ${escapeHtml(r.rankTitle)}</div>
                ${r.nickname ? `<div class="podium-meta" style="font-size:0.76rem;opacity:0.82;">公開暱稱：${escapeHtml(r.nickname)}</div>` : ''}
                <div class="podium-score">${scoreDisplay(r)}</div>
                <div class="podium-meta">完成 ${r.attempts} 場 ・ 均準 ${r.avgAcc}%</div>
              </div>
            `;
          }).join('')}
        </div>

        <div class="teacher-rank-list">
          ${list.map((row, i) => {
            const medal = i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : `#${i + 1}`;
            return renderTeacherRankCard(
              medal,
              row,
              '',
              `<span class="rank-xp">${scoreDisplay(row)}</span>`,
              `完成 <strong>${row.attempts}</strong> 場 ・ 平均準確率 <strong>${row.avgAcc}%</strong> ・ 最高 ${row.bestPct}%${row.currentStreak ? ` ・ 🔥 連打 ${row.currentStreak} 天` : ''}`
            );
          }).join('')}
        </div>
      `}
    `;
  }

  // =========================================================================
  // 老師／超級管理員專屬：📚 題庫總覽與備課檢視（檢視全部題型設題與參考答案）
  // =========================================================================
  function renderTeacherBankPaneHtml() {
    const activePassages = (QXF.CONFIG.PASSAGES || []).filter((p) => p.active);
    const validBankPids = activePassages.map((p) => p.id).concat(['cross-past']);
    if (!validBankPids.includes(state.bankPassageId) && activePassages.length) {
      state.bankPassageId = activePassages[0].id;
    }
    const pid = state.bankPassageId;
    const isFullLoaded = QXF.Storage.isPassageFullLoaded(pid);
    const passage = QXF.DATA && QXF.DATA[pid];
    const showAns = state.bankShowAnswers !== false;
    const pastOnly = Boolean(state.bankPastOnly);

    const headerBar = `
      <div class="teacher-realname-bar mb-3">
        <div class="flex-between">
          <div>
            <strong>📚 教師專屬：全題型題庫總覽與課堂備課檢視</strong>
            <div style="font-size:0.83rem;margin-top:2px;">可按篇章與題型查閱全部設題與評分參考（含 <strong>🏛️ 歷屆試題 20XX</strong> 標示）；按「隱藏答案」切換至課堂提問模式後，每題右上角顯示<strong>藍字 H（提示）</strong>與<strong>紅字 A（揭曉答案）</strong>！</div>
          </div>
          <div class="flex-gap" style="gap:6px;">
            <button type="button" class="btn btn-sm ${pastOnly ? 'btn-dse-past' : 'btn-outline'}" id="btnToggleBankPastOnly">
              ${pastOnly ? '🏛️ 正只看歷屆真題（按此看全部）' : '🏛️ 只顯示歷屆 DSE 真題'}
            </button>
            <button type="button" class="btn btn-sm ${showAns ? 'btn-outline' : 'btn-gold'}" id="btnToggleBankAns">
              ${showAns ? '🙈 隱藏答案（課堂提問）' : '👁️ 顯示全部參考答案'}
            </button>
            ${pid !== 'cross-past' ? `<button type="button" class="btn btn-jade btn-sm" id="btnBankOpenStudy">📖 查看本篇六合一精讀</button>` : ''}
          </div>
        </div>
        ${!showAns ? `
          <div class="bank-qa-legend mt-2">
            🎯 <strong>課堂提問模式已開啟：</strong>
            按每題右上角 <span class="legend-chip-h">H</span> 顯示該題拆題提示；
            學生回答後按 <span class="legend-chip-a">A</span> 即時揭曉該題答案與解析（再按可收起）。
          </div>
        ` : ''}
      </div>

      <div class="card-subtle mb-3">
        <div class="grid-2" style="gap:10px;">
          <div class="form-group" style="margin-bottom:0;">
            <label class="form-label">① 選擇篇章（按需即時載入完整題庫）</label>
            <select class="select" id="bankPassageSelect">
              ${activePassages.map((p) => `<option value="${escapeHtml(p.id)}" ${p.id === pid ? 'selected' : ''}>第 ${p.order} 篇・${escapeHtml(p.title)}（${escapeHtml(p.author)}）</option>`).join('')}
              <option value="cross-past" ${pid === 'cross-past' ? 'selected' : ''}>🏛️ 跨篇綜合・歷屆 DSE 真題（2022–2026）</option>
            </select>
          </div>
          <div class="form-group" style="margin-bottom:0;">
            <label class="form-label">② 篩選題型模式</label>
            <select class="select" id="bankModeSelect">
              <option value="ALL" ${state.bankModeId === 'ALL' ? 'selected' : ''}>全部題型（11 種練習＋背默）</option>
              ${MODE_META.map((m) => `<option value="${escapeHtml(m.id)}" ${state.bankModeId === m.id ? 'selected' : ''}>${m.icon} ${escapeHtml(m.title)}</option>`).join('')}
              <option value="recitations" ${state.bankModeId === 'recitations' ? 'selected' : ''}>✍️ 原文背誦／默寫題庫</option>
            </select>
          </div>
        </div>
      </div>
    `;

    if (!isFullLoaded && QXF.Storage.isTokenValid()) {
      return `
        ${headerBar}
        <div class="card-subtle" style="text-align:center;padding:34px 16px;">
          <div style="font-size:1.8rem;">⏳</div>
          <strong style="color:var(--indigo-900);">正在從安全後端按需載入本篇完整題庫……</strong>
          <div class="text-muted mt-1">首次點選該篇章載入後將暫存於記憶體，之後切換即時開啟！</div>
        </div>
      `;
    }

    if (!passage || !passage.questions) {
      return `${headerBar}<p class="text-muted">暫未讀取到此篇章題庫，請點擊重新整理或切換篇章。</p>`;
    }

    const renderSingleBankQuestion = (q, idx, modeId) => {
      const qKey = `${pid}:${modeId}:${idx}`;
      const ansVisible = showAns || state.bankRevealedAns.has(qKey);
      const hasHint = Boolean(q.stepHint || q.contentHint);
      const hintVisible = !ansVisible && state.bankRevealedHint.has(qKey);

      let bodyHtml = '';
      if (q.type === 'mc' && Array.isArray(q.options)) {
        bodyHtml = `
          <div class="bank-opt-list">
            ${q.options.map((opt, i) => `
              <div class="bank-opt-item ${ansVisible && i === q.answerIndex ? 'is-ans' : ''}">
                ${ansVisible && i === q.answerIndex ? '✅ ' : ''}${escapeHtml(opt)}
              </div>
            `).join('')}
          </div>
        `;
      } else if (q.type === 'judge3' && Array.isArray(q.subItems)) {
        const cMap = {};
        (q.choices || []).forEach((c) => { cMap[c.key] = c.label; });
        bodyHtml = `
          <ul class="qa-bullet-list" style="margin-top:6px;">
            ${q.subItems.map((it) => `
              <li>
                ${escapeHtml(it.text)}
                ${ansVisible ? `<span class="badge badge-jade" style="margin-left:6px;">答案：${escapeHtml(it.answer)}. ${escapeHtml(cMap[it.answer] || '')}</span>` : ''}
              </li>
            `).join('')}
          </ul>
        `;
      } else if (q.type === 'match' && Array.isArray(q.pairs)) {
        bodyHtml = `
          <div class="table-wrap mt-2">
            <table class="data-table" style="min-width:340px;">
              <thead><tr><th>左欄字詞／文句</th><th>對應語譯</th></tr></thead>
              <tbody>
                ${q.pairs.map((p) => `<tr><td><strong>${escapeHtml(p.left)}</strong></td><td>${ansVisible ? escapeHtml(p.right) : '<span class="text-muted">（已隱藏，按右上角紅字 A 揭曉）</span>'}</td></tr>`).join('')}
              </tbody>
            </table>
          </div>
        `;
      } else if (q.type === 'table' && Array.isArray(q.rows)) {
        bodyHtml = `
          <div class="table-wrap mt-2">
            <table class="dse-table">
              <thead><tr>${(q.columns || []).map((c) => `<th>${escapeHtml(c)}</th>`).join('')}</tr></thead>
              <tbody>
                ${q.rows.map((row) => `
                  <tr>
                    <th>${escapeHtml(row.rowHeader)}</th>
                    ${(row.cells || []).map((cell) => `
                      <td ${cell.colSpan ? `colspan="${cell.colSpan}"` : ''}>
                        ${cell.fixedText
                          ? escapeHtml(cell.fixedText)
                          : ansVisible
                            ? `<div style="color:#065f46;font-weight:700;">${escapeHtml(cell.model || '')}</div>`
                            : `<span class="text-muted">（學生作答格）</span>`
                        }
                      </td>
                    `).join('')}
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        `;
      }

      const hintOnlyBlock = hintVisible && hasHint ? `
        <div class="bank-hint-box mt-2">
          ${q.stepHint ? `<div><strong>🧭 拆題提示：</strong><span style="white-space:pre-line;">${escapeHtml(q.stepHint)}</span></div>` : ''}
          ${q.contentHint ? `<div class="${q.stepHint ? 'mt-1' : ''}"><strong>💡 內容提示：</strong><span style="white-space:pre-line;">${escapeHtml(q.contentHint)}</span></div>` : ''}
        </div>
      ` : '';

      const ansBlock = ansVisible ? `
        <div class="bank-answer-box mt-2">
          ${q.modelAnswer ? `<div><strong>📖 參考答案：</strong><span style="white-space:pre-line;">${escapeHtml(q.modelAnswer)}</span></div>` : ''}
          ${Array.isArray(q.acceptedAnswers) && q.acceptedAnswers.length ? `<div class="mt-1"><strong>✅ 系統接受語譯：</strong>${escapeHtml(q.acceptedAnswers.join(' ／ '))}</div>` : ''}
          ${Array.isArray(q.rubricPoints) && q.rubricPoints.length ? `
            <div class="mt-1">
              <strong>🎯 評分要點：</strong>
              <ul class="qa-bullet-list">
                ${q.rubricPoints.map((pt) => `<li>${escapeHtml(pt.label)}（${pt.score || 1} 分）</li>`).join('')}
              </ul>
            </div>
          ` : ''}
          ${q.stepHint ? `<div class="mt-1"><strong>🧭 拆題提示：</strong>${escapeHtml(q.stepHint)}</div>` : ''}
          ${q.contentHint ? `<div class="mt-1"><strong>💡 內容提示：</strong>${escapeHtml(q.contentHint)}</div>` : ''}
          ${q.explanation || q.learningPoint ? `<div class="mt-1"><strong>👩‍🏫 解析／學習重點：</strong><span style="white-space:pre-line;">${escapeHtml(q.explanation || q.learningPoint)}</span></div>` : ''}
        </div>
      ` : '';

      const perQControls = !showAns ? `
        <div class="bank-reveal-btns">
          ${hasHint ? `<button type="button" class="bank-btn-h ${state.bankRevealedHint.has(qKey) ? 'is-open' : ''}" data-bhkey="${escapeHtml(qKey)}" title="顯示／隱藏本題提示 (Hint)">H</button>` : ''}
          <button type="button" class="bank-btn-a ${state.bankRevealedAns.has(qKey) ? 'is-open' : ''}" data-bakey="${escapeHtml(qKey)}" title="即時揭曉／隱藏本題答案 (Answer)">A</button>
        </div>
      ` : '';

      return `
        <div class="bank-q-card mb-2">
          <div class="flex-between mb-1">
            <div class="flex-gap" style="gap:6px;">
              <strong style="color:var(--indigo-900);">第 ${idx + 1} 題</strong>
              ${renderPastPaperBadge(q)}
            </div>
            <div class="flex-gap" style="gap:6px;">
              ${perQControls}
              <span class="badge badge-indigo">滿分 ${q.maxScore || 1} 分・${escapeHtml(q.type || '')}</span>
            </div>
          </div>
          <div class="bank-q-prompt">${escapeHtml(q.prompt)}</div>
          ${bodyHtml}
          ${hintOnlyBlock}
          ${ansBlock}
        </div>
      `;
    };

    const modeSections = [];
    const targetModes = state.bankModeId === 'ALL'
      ? MODE_META
      : MODE_META.filter((m) => m.id === state.bankModeId);

    let totalShown = 0;
    let totalPastShown = 0;
    targetModes.forEach((m) => {
      const rawList = (passage.questions && passage.questions[m.id]) || [];
      const list = pastOnly ? rawList.filter((q) => Boolean(q && q.pastPaper)) : rawList;
      if (!list.length) return;
      totalShown += list.length;
      totalPastShown += list.filter((q) => Boolean(q && q.pastPaper)).length;
      modeSections.push(`
        <section class="bank-section mb-3">
          <div class="flex-between mb-2">
            <h3 class="text-serif" style="margin:0;color:var(--indigo-900);font-size:1.08rem;">${m.icon} ${escapeHtml(m.title)}（共 ${list.length} 題）</h3>
            <button type="button" class="btn btn-outline btn-sm btn-teacher-preview-mode" data-pid="${escapeHtml(pid)}" data-mode="${escapeHtml(m.id)}">🎮 模擬學生試玩（不計分）</button>
          </div>
          ${list.map((q, i) => renderSingleBankQuestion(q, i, m.id)).join('')}
        </section>
      `);
    });

    if (!pastOnly && (state.bankModeId === 'ALL' || state.bankModeId === 'recitations')) {
      const recList = passage.recitations || [];
      if (recList.length) {
        modeSections.push(`
          <section class="bank-section mb-3">
            <h3 class="text-serif mb-2" style="margin-top:0;color:var(--indigo-900);font-size:1.08rem;">✍️ 原文背誦／默寫題庫（共 ${recList.length} 題）</h3>
            ${recList.map((rc, i) => {
              const rKey = `${pid}:recitations:${i}`;
              const rAnsVisible = showAns || state.bankRevealedAns.has(rKey);
              const rHasHint = Boolean(rc.hint || rc.gist || rc.clue);
              const rHintVisible = !rAnsVisible && state.bankRevealedHint.has(rKey);
              return `
                <div class="bank-q-card mb-2">
                  <div class="flex-between mb-1">
                    <strong>第 ${i + 1} 題・${escapeHtml(rc.title || rc.label || '背默選段')}</strong>
                    <div class="flex-gap" style="gap:6px;">
                      ${!showAns ? `
                        <div class="bank-reveal-btns">
                          ${rHasHint ? `<button type="button" class="bank-btn-h ${state.bankRevealedHint.has(rKey) ? 'is-open' : ''}" data-bhkey="${escapeHtml(rKey)}" title="顯示／隱藏背默提示 (Hint)">H</button>` : ''}
                          <button type="button" class="bank-btn-a ${state.bankRevealedAns.has(rKey) ? 'is-open' : ''}" data-bakey="${escapeHtml(rKey)}" title="即時揭曉／隱藏背默原文 (Answer)">A</button>
                        </div>
                      ` : ''}
                      ${rc.difficulty ? `<span class="badge badge-gold">${escapeHtml(rc.difficulty)}</span>` : ''}
                    </div>
                  </div>
                  ${rc.prompt ? `<div class="text-muted mb-1">${escapeHtml(rc.prompt)}</div>` : ''}
                  ${rHintVisible && rHasHint ? `<div class="bank-hint-box mt-1"><strong>💡 背默提示：</strong>${escapeHtml(rc.hint || rc.gist || rc.clue)}</div>` : ''}
                  ${rAnsVisible ? `<div class="bank-answer-box text-serif mt-1" style="white-space:pre-line;">${escapeHtml(rc.text || rc.answer || '')}</div>` : `<div class="text-muted">（原文答案已隱藏，按右上角紅字 A 即時揭曉）</div>`}
                </div>
              `;
            }).join('')}
          </section>
        `);
      }
    }

    return `
      ${headerBar}
      <div class="mb-2 text-muted" style="font-size:0.84rem;">
        目前顯示：<strong>${escapeHtml(passage.title)}</strong>（練習題共 ${totalShown} 題${totalPastShown > 0 ? `，含 <strong>🏛️ 歷屆試題 ${totalPastShown} 題</strong>` : ''}${!pastOnly ? `，背默題 ${(passage.recitations || []).length} 題` : ''}）
      </div>
      ${modeSections.length ? modeSections.join('') : `<p class="text-muted">${pastOnly ? '此題型下暫未收錄歷屆 DSE 真題，請切換為「全部題型」檢視。' : '此分類下暫無題目。'}</p>`}
    `;
  }

  function bindTeacherBankEvents(root, rerender) {
    const pid = state.bankPassageId;
    const isOnBankTab =
      (state.view === 'super-admin' && state.adminTab === 'bank') ||
      (state.view === 'general-teacher' && state.teacherTab === 'bank') ||
      (state.view === 'guest-teacher-hub');

    if (isOnBankTab && QXF.Storage.isTokenValid() && !QXF.Storage.isPassageFullLoaded(pid) && state.bankLoadingPid !== pid) {
      state.bankLoadingPid = pid;
      QXF.Storage.ensurePassageLoaded(pid).then((res) => {
        state.bankLoadingPid = '';
        if (res && res.ok) {
          rerender();
        } else {
          toast((res && res.error) || '載入題庫失敗。');
        }
      });
    }

    const pSel = document.getElementById('bankPassageSelect');
    if (pSel) {
      pSel.onchange = (e) => {
        state.bankPassageId = e.target.value;
        state.bankRevealedAns.clear();
        state.bankRevealedHint.clear();
        rerender();
      };
    }
    const mSel = document.getElementById('bankModeSelect');
    if (mSel) {
      mSel.onchange = (e) => {
        state.bankModeId = e.target.value;
        state.bankRevealedAns.clear();
        state.bankRevealedHint.clear();
        rerender();
      };
    }
    const pastOnlyBtn = document.getElementById('btnToggleBankPastOnly');
    if (pastOnlyBtn) {
      pastOnlyBtn.onclick = () => {
        state.bankPastOnly = !state.bankPastOnly;
        state.bankRevealedAns.clear();
        state.bankRevealedHint.clear();
        rerender();
      };
    }
    const ansBtn = document.getElementById('btnToggleBankAns');
    if (ansBtn) {
      ansBtn.onclick = () => {
        state.bankShowAnswers = !state.bankShowAnswers;
        state.bankRevealedAns.clear();
        state.bankRevealedHint.clear();
        rerender();
      };
    }
    root.querySelectorAll('.bank-btn-a').forEach((btn) => {
      btn.onclick = () => {
        const key = btn.dataset.bakey;
        const y = window.scrollY;
        if (state.bankRevealedAns.has(key)) state.bankRevealedAns.delete(key);
        else state.bankRevealedAns.add(key);
        rerender();
        window.scrollTo(0, y);
      };
    });
    root.querySelectorAll('.bank-btn-h').forEach((btn) => {
      btn.onclick = () => {
        const key = btn.dataset.bhkey;
        const y = window.scrollY;
        if (state.bankRevealedHint.has(key)) state.bankRevealedHint.delete(key);
        else state.bankRevealedHint.add(key);
        rerender();
        window.scrollTo(0, y);
      };
    });
    const studyBtn = document.getElementById('btnBankOpenStudy');
    if (studyBtn) {
      studyBtn.onclick = async () => {
        if (QXF.Storage.isTokenValid() && !QXF.Storage.isPassageFullLoaded(state.bankPassageId)) {
          await QXF.Storage.ensurePassageLoaded(state.bankPassageId);
        }
        state.selectedPassageId = state.bankPassageId;
        state.studyTab = 'content-cards';
        state.flippedCards = new Set();
        navigate('study-tool');
      };
    }
    root.querySelectorAll('.btn-teacher-preview-mode').forEach((btn) => {
      btn.onclick = () => {
        state.selectedPassageId = btn.dataset.pid;
        startQuizSession(btn.dataset.pid, btn.dataset.mode, { teacherPreview: true });
      };
    });
  }

  function bindTeacherLeaderboardEvents(root, rerender, isSuperAdmin) {
    const clsSel = document.getElementById('tlbClassFilter');
    if (clsSel) {
      clsSel.onchange = (e) => {
        state.teacherLbClass = e.target.value;
        rerender();
      };
    }
    root.querySelectorAll('.tlb-scope-btn').forEach((btn) => {
      btn.onclick = () => {
        state.teacherLbScope = btn.dataset.tscope;
        rerender();
      };
    });
    root.querySelectorAll('.tlb-jump-rec').forEach((btn) => {
      btn.onclick = () => jumpToTeacherRecordsView(root, isSuperAdmin, btn.dataset.cls, btn.dataset.sid);
    });
    root.querySelectorAll('.tlb-jump-honors').forEach((btn) => {
      btn.onclick = () => jumpToTeacherHonorsView(root, isSuperAdmin, btn.dataset.cls, btn.dataset.sid);
    });
    root.querySelectorAll('.tlb-jump-cls-rec').forEach((btn) => {
      btn.onclick = () => jumpToTeacherRecordsView(root, isSuperAdmin, btn.dataset.cls, 'ALL');
    });
    root.querySelectorAll('.tlb-jump-cls-honors').forEach((btn) => {
      btn.onclick = () => jumpToTeacherHonorsView(root, isSuperAdmin, btn.dataset.cls, 'ALL');
    });
  }

  // =========================================================================
  // 老師／超級管理員專屬：實名「榮譽狀＆專屬徽章獲取狀況」總覽與高清頒發預覽
  // =========================================================================
  function renderTeacherHonorsPaneHtml(students, allRecords) {
    const classSet = getSortedClassesForTeacher(students, allRecords);
    const studentsInClass = getSortedStudentsForClass(students, state.honorsFilters.className);
    const data = QXF.Storage.computeTeacherHonorsOverview(state.honorsFilters);
    const totalCertTypes = (QXF.Honors && QXF.Honors.CERTIFICATES ? QXF.Honors.CERTIFICATES.length : 6);
    const totalBadgeTypes = (QXF.Honors && QXF.Honors.BADGES ? QXF.Honors.BADGES.length : 18);

    return `
      <div class="teacher-realname-bar mb-3">
        <strong>🔓 實名榮譽狀＆專屬徽章獲取狀況（學生全名展示，不用屏蔽）</strong>
        <div style="font-size:0.83rem;margin-top:2px;">一覽各班及個別同學已獲得的 6 款師批榮譽狀及 18 枚專屬徽章，點擊「👁️ 詳情／下載」更可直接生成以該同學真實全名製作的高清榮譽狀或徽章卡！</div>
      </div>

      <div class="grid-4 mb-3">
        <div class="card-subtle">
          <div class="text-muted">範圍內學生數</div>
          <div class="text-serif" style="font-size:1.45rem;font-weight:900;color:var(--indigo-900);">${data.scopeCount} 人</div>
        </div>
        <div class="card-subtle">
          <div class="text-muted">已獲榮譽／徽章同學</div>
          <div class="text-serif" style="font-size:1.45rem;font-weight:900;color:var(--jade);">${data.earnedStudentsCount} 人</div>
        </div>
        <div class="card-subtle">
          <div class="text-muted">累計解鎖榮譽狀</div>
          <div class="text-serif" style="font-size:1.45rem;font-weight:900;color:var(--gold);">${data.totalUnlockedCerts} 張</div>
        </div>
        <div class="card-subtle">
          <div class="text-muted">徽章之星（實名）</div>
          <div style="font-size:0.95rem;font-weight:800;color:var(--indigo-900);margin-top:4px;">
            ${data.topStar ? `${escapeHtml(data.topStar.fullName)}（${escapeHtml(data.topStar.className)}）· ${data.topStar.unlockedBadgeCount} 枚` : '暫無資料'}
          </div>
        </div>
      </div>

      <!-- 6 款榮譽狀獲取統計快覽（可點擊篩選） -->
      <div class="card-subtle mb-3">
        <div class="flex-between mb-2">
          <strong class="text-serif" style="color:var(--indigo-900);">📜 6 款師批榮譽狀獲取人次統計（點擊款式可快速篩選獲獎名單）</strong>
          ${state.honorsFilters.certId !== 'ALL' ? `<button type="button" class="btn btn-outline btn-sm" id="btnClearCertFilter">顯示全部款式</button>` : ''}
        </div>
        <div class="honors-stat-grid">
          ${data.certSummary.map((c) => {
            const active = state.honorsFilters.certId === c.id;
            return `
              <button type="button" class="honors-stat-pill ${active ? 'active' : ''}" data-hcert="${escapeHtml(c.id)}">
                <span style="font-size:1.25rem;">${c.icon}</span>
                <div style="text-align:left;min-width:0;">
                  <div style="font-weight:800;font-size:0.86rem;color:var(--indigo-950);">${escapeHtml(c.title)}</div>
                  <div style="font-size:0.76rem;color:var(--ink-muted);">已獲：<strong>${c.earnedCount}</strong> 人</div>
                </div>
              </button>
            `;
          }).join('')}
        </div>
      </div>

      <!-- 篩選列：班別 ➔ 特定同學 ➔ 獲取狀況 ➔ 關鍵字 -->
      <div class="card-subtle mb-3">
        <div class="grid-4" style="gap:10px;">
          <div class="form-group" style="margin-bottom:0;">
            <label class="form-label">① 篩選班別</label>
            <select class="select" id="honFltClass">
              <option value="ALL">全部班別（${classSet.length} 班）</option>
              ${classSet.map((c) => `<option value="${escapeHtml(c)}" ${state.honorsFilters.className === c ? 'selected' : ''}>${escapeHtml(c)} 班</option>`).join('')}
            </select>
          </div>
          <div class="form-group" style="margin-bottom:0;">
            <label class="form-label">② 篩選特定同學</label>
            <select class="select" id="honFltStudent">
              <option value="ALL">全部同學（${studentsInClass.length} 人）</option>
              ${studentsInClass.map((s) => {
                const sid = s.id || QXF.Storage.getStudentKey(s);
                return `<option value="${escapeHtml(sid)}" ${state.honorsFilters.studentId === sid ? 'selected' : ''}>${escapeHtml(s.className)}(${escapeHtml(s.classNo)}) ${escapeHtml(s.fullName)}</option>`;
              }).join('')}
            </select>
          </div>
          <div class="form-group" style="margin-bottom:0;">
            <label class="form-label">③ 獲取狀況</label>
            <select class="select" id="honFltStatus">
              <option value="ALL" ${state.honorsFilters.status === 'ALL' ? 'selected' : ''}>全部同學</option>
              <option value="earned" ${state.honorsFilters.status === 'earned' ? 'selected' : ''}>已獲得榮譽狀或徽章</option>
              <option value="cert-only" ${state.honorsFilters.status === 'cert-only' ? 'selected' : ''}>已解鎖至少 1 張榮譽狀</option>
              <option value="inactive" ${state.honorsFilters.status === 'inactive' ? 'selected' : ''}>尚未開始練習</option>
            </select>
          </div>
          <div class="form-group" style="margin-bottom:0;">
            <label class="form-label">④ 搜尋姓名／學號</label>
            <input class="input" id="honFltKeyword" type="search" placeholder="輸入學生全名或學號…" value="${escapeHtml(state.honorsFilters.keyword || '')}" />
          </div>
        </div>
        <div class="mt-2">
          <button type="button" class="btn btn-outline btn-sm" id="btnResetHonorsFilters">↺ 重設榮譽篩選</button>
        </div>
      </div>

      <!-- 實名獲取狀況總表 -->
      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>班別(號)</th>
              <th>學生全名</th>
              <th>段位／積分</th>
              <th>連續打卡</th>
              <th>已獲榮譽狀（/${totalCertTypes}）</th>
              <th>已獲專屬徽章（/${totalBadgeTypes}）</th>
              <th>操作</th>
            </tr>
          </thead>
          <tbody>
            ${data.items.length ? data.items.map((item) => {
              const certPills = item.honors.unlockedCertificates.length
                ? item.honors.unlockedCertificates.map((c) => `<span class="mini-honor-chip cert" title="${escapeHtml(c.title)}">${c.icon} ${escapeHtml(c.title.replace(/特別狀|狀|令/g, ''))}</span>`).join('')
                : `<span class="text-muted">尚未解鎖</span>`;
              const badgePills = item.honors.unlockedBadges.length
                ? item.honors.unlockedBadges.slice(0, 6).map((b) => `<span class="mini-honor-chip" title="${escapeHtml(b.name)}：${escapeHtml(b.desc)}">${b.icon} ${escapeHtml(b.name)}</span>`).join('') +
                  (item.honors.unlockedBadges.length > 6 ? `<span class="badge badge-indigo">+${item.honors.unlockedBadges.length - 6}</span>` : '')
                : `<span class="text-muted">尚未獲得</span>`;
              return `
                <tr>
                  <td>${escapeHtml(item.className)}(${escapeHtml(item.classNo)})</td>
                  <td>
                    <strong>${escapeHtml(item.fullName)}</strong>
                    ${item.nickname ? `<div style="font-size:0.75rem;color:var(--ink-muted);">暱稱：${escapeHtml(item.nickname)}</div>` : ''}
                  </td>
                  <td>
                    <span class="badge badge-gold">${item.rankInfo.current.icon} ${escapeHtml(item.rankInfo.current.title)}</span>
                    <div style="font-size:0.78rem;color:var(--ink-secondary);margin-top:2px;">${item.xp} XP・${item.attempts} 場</div>
                  </td>
                  <td>${item.honors.metrics.currentStreak ? `<span class="badge badge-jade">🔥 ${item.honors.metrics.currentStreak} 天</span>` : `<span class="text-muted">0 天</span>`}</td>
                  <td>
                    <div style="margin-bottom:4px;"><strong>${item.unlockedCertCount} / ${totalCertTypes}</strong></div>
                    <div class="mini-chip-wrap">${certPills}</div>
                  </td>
                  <td>
                    <div style="margin-bottom:4px;"><strong>${item.unlockedBadgeCount} / ${totalBadgeTypes}</strong></div>
                    <div class="mini-chip-wrap">${badgePills}</div>
                  </td>
                  <td>
                    <div class="flex-gap" style="gap:6px;">
                      <button type="button" class="btn btn-gold btn-sm btn-view-stu-honors" data-skey="${escapeHtml(item.studentKey)}">👁️ 詳情／下載</button>
                      <button type="button" class="btn btn-outline btn-sm btn-hon-jump-rec" data-cls="${escapeHtml(item.className)}" data-sid="${escapeHtml(item.id)}">📊 紀錄</button>
                    </div>
                  </td>
                </tr>
              `;
            }).join('') : `<tr><td colspan="7" class="text-muted" style="text-align:center;padding:22px;">目前篩選條件下未有符合的學生資料。</td></tr>`}
          </tbody>
        </table>
      </div>
    `;
  }

  function openTeacherStudentHonorsModal(studentKeyOrId) {
    const overview = QXF.Storage.computeTeacherHonorsOverview({});
    const item = overview.items.find((x) => x.studentKey === studentKeyOrId || x.id === studentKeyOrId);
    if (!item || !QXF.Honors) {
      toast('找不到該同學的榮譽資料。');
      return;
    }
    const h = item.honors;
    const todayHk = QXF.Honors.getHkDateStr();
    const classLabel = `${item.year} ${item.className} 班（${item.classNo}號）`;
    const categories = ['實力成就', '毅力態度', '趣味彩蛋'];

    const renderDetailBody = () => `
      <div class="card-subtle mb-3">
        <div class="flex-between">
          <div>
            <strong class="text-serif" style="font-size:1.15rem;color:var(--indigo-900);">🎓 ${escapeHtml(item.fullName)}</strong>
            <span class="badge badge-indigo" style="margin-left:6px;">${escapeHtml(classLabel)}</span>
            <span class="badge badge-gold" style="margin-left:4px;">${item.rankInfo.current.icon} ${escapeHtml(item.rankInfo.current.title)}</span>
          </div>
          <span class="badge badge-jade">${item.xp} XP ｜ ${item.attempts} 場</span>
        </div>
        <div class="text-muted mt-1" style="font-size:0.84rem;">
          已解鎖榮譽狀：<strong>${item.unlockedCertCount} / ${h.certificates.length}</strong> ｜ 已收集專屬徽章：<strong>${item.unlockedBadgeCount} / ${h.badges.length}</strong> ｜ 連續打卡：<strong>🔥 ${h.metrics.currentStreak || 0} 天</strong>（最長 ${h.metrics.bestStreak || 0} 天）
        </div>
      </div>

      <h4 class="text-serif mb-2" style="color:var(--indigo-900);margin-top:0;">📜 6 款師批榮譽狀獲取狀況（點擊可生成實名高清 PNG）</h4>
      <div class="grid-2 mb-3" style="gap:10px;">
        ${h.certificates.map((c) => `
          <div class="card-subtle" style="border-left:4px solid ${c.unlocked ? '#d97706' : '#cbd5e1'};opacity:${c.unlocked ? '1' : '0.72'};">
            <div class="flex-between">
              <strong>${c.icon} ${escapeHtml(c.title)}</strong>
              <span class="badge ${c.unlocked ? 'badge-gold' : 'badge-muted'}">${c.unlocked ? '✅ 已解鎖' : '🔒 未解鎖'}</span>
            </div>
            <div class="text-muted mt-1" style="font-size:0.78rem;">條件：${escapeHtml(c.requirement)}</div>
            <button type="button" class="btn ${c.unlocked ? 'btn-gold' : 'btn-outline'} btn-sm mt-2 t-preview-cert-btn" data-cid="${escapeHtml(c.id)}" style="width:100%;">
              ${c.unlocked ? '📥 預覽並下載實名榮譽狀' : '👁️ 預覽樣式（未解鎖）'}
            </button>
          </div>
        `).join('')}
      </div>

      <h4 class="text-serif mb-2" style="color:var(--indigo-900);">🏅 18 枚專屬個人榮譽徽章獲取狀況</h4>
      ${categories.map((cat) => {
        const list = h.badges.filter((b) => b.category === cat);
        const got = list.filter((b) => b.unlocked).length;
        return `
          <div class="mb-2">
            <div style="font-weight:800;font-size:0.88rem;color:var(--indigo-900);margin-bottom:6px;">${escapeHtml(cat)}（${got} / ${list.length}）</div>
            <div class="mini-chip-wrap">
              ${list.map((b) => `
                <button type="button" class="t-badge-pill ${b.unlocked ? 'unlocked' : 'locked'} t-preview-badge-btn" data-bid="${escapeHtml(b.id)}" title="${escapeHtml(b.desc)}">
                  <span>${b.icon}</span>
                  <span>${escapeHtml(b.name)}</span>
                  <span style="font-size:0.72rem;">${b.unlocked ? '✅' : '🔒'}</span>
                </button>
              `).join('')}
            </div>
          </div>
        `;
      }).join('')}
    `;

    const showMainDetail = () => {
      openModal(`🏅 實名榮譽檔案：${item.fullName}（${item.className} ${item.classNo}號）`, renderDetailBody());

      document.querySelectorAll('.t-preview-cert-btn').forEach((btn) => {
        btn.onclick = async () => {
          const cert = h.certificates.find((c) => c.id === btn.dataset.cid);
          if (!cert) return;
          openModal(
            `${cert.icon} 實名榮譽狀：${item.fullName} — ${cert.title}`,
            `
              <canvas id="teacherModalCertCanvas" class="cert-preview-canvas"></canvas>
              <div class="flex-between mt-2">
                <button type="button" class="btn btn-outline btn-sm" id="btnBackToStuHonors">← 返回此同學榮譽清單</button>
                <button type="button" class="btn btn-gold btn-sm" id="btnDownloadTeacherCert">📥 下載實名榮譽狀 PNG</button>
              </div>
            `
          );
          document.getElementById('btnBackToStuHonors').onclick = () => showMainDetail();
          const cv = document.getElementById('teacherModalCertCanvas');
          if (cv) {
            await QXF.Honors.renderCertificateCanvas(cv, {
              cert,
              displayName: item.fullName,
              classLabel,
              metrics: h.metrics,
              unlockedBadgeCount: item.unlockedBadgeCount,
              dateStr: todayHk,
              previewTag: cert.unlocked ? '' : '尚未解鎖預覽'
            });
          }
          const dl = document.getElementById('btnDownloadTeacherCert');
          if (dl && cv) {
            dl.onclick = async () => {
              const res = await QXF.Honors.downloadOrShareCanvas(cv, `強攻十二篇_${cert.title}_${item.className}_${item.classNo}_${item.fullName}.png`, `${item.fullName}｜${cert.title}`);
              if (res === 'downloaded') toast(`📥 已下載 ${item.fullName} 的實名榮譽狀！`);
            };
          }
        };
      });

      document.querySelectorAll('.t-preview-badge-btn').forEach((btn) => {
        btn.onclick = async () => {
          const badge = h.badges.find((b) => b.id === btn.dataset.bid);
          if (!badge) return;
          openModal(
            `${badge.icon} 實名徽章卡：${item.fullName} — 【${badge.name}】`,
            `
              <canvas id="teacherModalBadgeCanvas" class="badge-preview-canvas"></canvas>
              <div class="hint-panel mb-2" style="font-size:0.84rem;">
                條件：${escapeHtml(badge.desc)}（狀態：<strong>${badge.unlocked ? '✅ 已解鎖' : '🔒 尚未解鎖'}</strong>）
              </div>
              <div class="flex-between">
                <button type="button" class="btn btn-outline btn-sm" id="btnBackToStuHonors">← 返回此同學榮譽清單</button>
                <button type="button" class="btn btn-gold btn-sm" id="btnDownloadTeacherBadge">📥 下載實名 1:1 徽章卡 PNG</button>
              </div>
            `
          );
          document.getElementById('btnBackToStuHonors').onclick = () => showMainDetail();
          const cv = document.getElementById('teacherModalBadgeCanvas');
          if (cv) {
            await QXF.Honors.renderBadgeCardCanvas(cv, {
              badge,
              displayName: item.fullName,
              classLabel,
              unlockedCount: item.unlockedBadgeCount,
              previewTag: badge.unlocked ? '' : '尚未解鎖預覽'
            });
          }
          const dl = document.getElementById('btnDownloadTeacherBadge');
          if (dl && cv) {
            dl.onclick = async () => {
              const res = await QXF.Honors.downloadOrShareCanvas(cv, `強攻十二篇_徽章_${badge.name}_${item.className}_${item.classNo}_${item.fullName}.png`, `${item.fullName}｜${badge.name}`);
              if (res === 'downloaded') toast(`📥 已下載 ${item.fullName} 的實名徽章卡！`);
            };
          }
        };
      });
    };

    showMainDetail();
  }

  function bindTeacherHonorsEvents(root, rerender, isSuperAdmin) {
    const hc = document.getElementById('honFltClass');
    const hs = document.getElementById('honFltStudent');
    const hst = document.getElementById('honFltStatus');
    const hk = document.getElementById('honFltKeyword');
    const resetBtn = document.getElementById('btnResetHonorsFilters');
    const clearCertBtn = document.getElementById('btnClearCertFilter');

    if (hc) {
      hc.onchange = (e) => {
        state.honorsFilters.className = e.target.value;
        state.honorsFilters.studentId = 'ALL'; // 切換班別時自動重設同學篩選
        rerender();
      };
    }
    if (hs) {
      hs.onchange = (e) => {
        state.honorsFilters.studentId = e.target.value;
        rerender();
      };
    }
    if (hst) {
      hst.onchange = (e) => {
        state.honorsFilters.status = e.target.value;
        rerender();
      };
    }
    if (hk) {
      hk.oninput = (e) => {
        state.honorsFilters.keyword = e.target.value;
        const pos = e.target.selectionStart;
        rerender();
        const again = document.getElementById('honFltKeyword');
        if (again) { again.focus(); again.setSelectionRange(pos, pos); }
      };
    }
    if (resetBtn) {
      resetBtn.onclick = () => {
        state.honorsFilters = { className: 'ALL', studentId: 'ALL', certId: 'ALL', status: 'ALL', keyword: '' };
        rerender();
      };
    }
    if (clearCertBtn) {
      clearCertBtn.onclick = () => {
        state.honorsFilters.certId = 'ALL';
        rerender();
      };
    }
    root.querySelectorAll('[data-hcert]').forEach((btn) => {
      btn.onclick = () => {
        const cid = btn.dataset.hcert;
        state.honorsFilters.certId = state.honorsFilters.certId === cid ? 'ALL' : cid;
        rerender();
      };
    });
    root.querySelectorAll('.btn-view-stu-honors').forEach((btn) => {
      btn.onclick = () => openTeacherStudentHonorsModal(btn.dataset.skey);
    });
    root.querySelectorAll('.btn-hon-jump-rec').forEach((btn) => {
      btn.onclick = () => jumpToTeacherRecordsView(root, isSuperAdmin, btn.dataset.cls, btn.dataset.sid);
    });
  }

  function renderAdminStudentsHtml(students) {
    return `
      <div class="grid-2">
        <div class="card-subtle">
          <h3 class="text-serif" style="margin-top:0;color:var(--indigo-900);">快速新增單一學生</h3>
          <div class="grid-3" style="gap:8px;">
            <div class="form-group">
              <label class="form-label">就讀年份</label>
              <select class="select" id="admStuYear">
                ${QXF.CONFIG.DEFAULT_YEARS.map((y) => `<option value="${escapeHtml(y)}">${escapeHtml(y)}</option>`).join('')}
              </select>
            </div>
            <div class="form-group">
              <label class="form-label">班別（親友長期溫習填 VIP）</label>
              <input class="input" id="admStuClass" placeholder="如 4T 或 VIP" value="4T" />
            </div>
            <div class="form-group">
              <label class="form-label">學號</label>
              <input class="input" id="admStuNo" type="number" placeholder="如 18" />
            </div>
          </div>
          <div class="grid-2" style="gap:8px;">
            <div class="form-group">
              <label class="form-label">學生中文全名 *</label>
              <input class="input" id="admStuName" placeholder="例如：周子朗" />
            </div>
            <div class="form-group">
              <label class="form-label">電郵 *（取入學年份後 5 位數作密碼）</label>
              <input class="input" id="admStuEmail" type="email" placeholder="例如：s202312345@hm……" />
            </div>
          </div>
          <button type="button" class="btn btn-primary" id="btnAdmAddStudent">新增／更新學生</button>
          <div class="hint-panel mt-2" style="font-size:0.8rem;margin-bottom:0;">
            🌟 <strong>VIP 親友班貼士：</strong>班別填 <code>VIP</code> 即開立專屬長期溫習帳號（保留個人紀錄、錯題冊、榮譽狀與徽章，<strong>預設不入本校龍門金榜及班際爭霸</strong>）；電郵只需含 5 位尾數（如 <code>vip12345@vip.hk</code> → 密碼 <code>12345</code>）。
          </div>
        </div>

        <div class="card-subtle">
          <h3 class="text-serif" style="margin-top:0;color:var(--indigo-900);">從 Excel / Google Sheet 批量貼上匯入</h3>
          <p class="text-muted" style="margin-top:0;font-size:0.84rem;">
            每行一位同學，支援逗號或 Excel 貼上（自動辨識 <code>26-27</code> 或 <code>2026-2027</code>）：<br />
            格式：<code>年份,班別,學號,全名,電郵</code>
          </p>
          <textarea class="textarea" id="admBulkStudents" style="min-height:110px;" placeholder="26-27,4T,4,張示範,s202345678@hm……&#10;26-27,WSC4A,5,何示範,s231234@wsc......."></textarea>
          <button type="button" class="btn btn-jade mt-2" id="btnAdmBulkImport">一鍵批量匯入學生</button>
        </div>
      </div>

      <div class="table-wrap mt-3">
        <table class="data-table">
          <thead><tr><th>就讀年份</th><th>班別</th><th>學號</th><th>學生全名</th><th>公開暱稱</th><th>電郵</th><th>自動密碼</th><th>操作</th></tr></thead>
          <tbody>
            ${students.map((s) => `
              <tr>
                <td>${escapeHtml(s.year)}</td>
                <td>${escapeHtml(s.className || '-')}</td>
                <td>${escapeHtml(s.classNo || '-')}</td>
                <td><strong>${escapeHtml(s.fullName)}</strong></td>
                <td>
                  ${s.nickname
                    ? `<span class="badge badge-gold">${escapeHtml(s.nickname)}</span>`
                    : `<span class="text-muted">（未設）</span>`
                  }
                </td>
                <td>${escapeHtml(s.email || '-')}</td>
                <td><code>${escapeHtml(s.pin || '格式不符')}</code></td>
                <td>
                  <div class="flex-gap" style="gap:6px;">
                    ${s.nickname ? `<button type="button" class="btn btn-outline btn-sm clear-nick-btn" data-id="${escapeHtml(s.id)}">🧹 清除暱稱</button>` : ''}
                    <button type="button" class="btn btn-outline btn-sm del-stu-btn" data-id="${escapeHtml(s.id)}">刪除</button>
                  </div>
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    `;
  }

  function renderAdminTeachersHtml(teachers) {
    return `
      <div class="card-subtle mb-3" style="max-width:620px;">
        <h3 class="text-serif" style="margin-top:0;color:var(--indigo-900);">快速登記「一般老師」（Viewer 權限）</h3>
        <p class="text-muted" style="margin-top:0;">輸入老師姓名與電郵後，該老師即可在「老師專區」登入檢視學生表現並新增學生電郵。</p>
        <div class="grid-2" style="gap:10px;">
          <div class="form-group">
            <label class="form-label">老師姓名 *</label>
            <input class="input" id="admTchName" placeholder="例如：陳老師" />
          </div>
          <div class="form-group">
            <label class="form-label">老師電郵地址 *</label>
            <input class="input" id="admTchEmail" type="email" placeholder="例如：teacher@school……" />
          </div>
        </div>
        <button type="button" class="btn btn-primary" id="btnAdmAddTeacher">登記一般老師</button>
      </div>

      <div class="table-wrap">
        <table class="data-table">
          <thead><tr><th>老師姓名</th><th>電郵地址</th><th>登記日期</th><th>權限</th><th>操作</th></tr></thead>
          <tbody>
            ${teachers.map((t) => `
              <tr>
                <td><strong>${escapeHtml(t.name)}</strong></td>
                <td>${escapeHtml(t.email)}</td>
                <td>${escapeHtml(t.createdAt || '-')}</td>
                <td><span class="badge badge-jade">Viewer（檢視紀錄＋新增學生）</span></td>
                <td><button type="button" class="btn btn-outline btn-sm del-tch-btn" data-id="${escapeHtml(t.id)}">移除</button></td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    `;
  }

  function renderAdminSettingsHtml(settings) {
    const gp = QXF.Storage.getGuestPassConfig ? QXF.Storage.getGuestPassConfig() : { studentCode: '', studentExpiresAt: '', teacherCode: '', teacherExpiresAt: '' };
    const todayHk = QXF.Honors ? QXF.Honors.getHkDateStr() : new Date().toISOString().slice(0, 10);
    const statusBadge = (code, exp) => {
      if (!code) return '<span class="badge badge-muted">⛔ 未啟用</span>';
      if (exp && todayHk > exp) return `<span class="badge badge-crimson">⏰ 已於 ${escapeHtml(exp)} 到期</span>`;
      return exp ? `<span class="badge badge-jade">✅ 生效中（至 ${escapeHtml(exp)}）</span>` : '<span class="badge badge-jade">✅ 生效中（不設限期）</span>';
    };
    return `
      <div class="grid-2" style="align-items:start;">
        <div class="card-subtle">
          <h3 class="text-serif" style="margin-top:0;color:var(--indigo-900);">🎟️ 限時體驗通行碼（親友子女／友校老師）</h3>
          <p class="text-muted" style="margin-top:0;font-size:0.84rem;">
            由後端 <code>ScriptProperties</code> 安全保存（GitHub 零明文）。留空通行碼代表停用；設定到期日則逾期自動失效。
          </p>

          <div style="border:1px solid #e2e8f0;border-radius:10px;padding:12px;background:#fff;margin-bottom:12px;">
            <div class="flex-between mb-1">
              <strong style="color:var(--indigo-900);">🎓 學生體驗碼（親友子女／友校學生）</strong>
              ${statusBadge(gp.studentCode, gp.studentExpiresAt)}
            </div>
            <div class="grid-2" style="gap:8px;">
              <div class="form-group" style="margin-bottom:6px;">
                <label class="form-label" style="font-size:0.8rem;">通行碼（4–24 位英數）</label>
                <input class="input" id="gpStudentCode" value="${escapeHtml(gp.studentCode || '')}" placeholder="如 FRIEND2026（留空停用）" style="text-transform:uppercase;" />
              </div>
              <div class="form-group" style="margin-bottom:6px;">
                <label class="form-label" style="font-size:0.8rem;">有效日期（含當日・留空不限期）</label>
                <input class="input" id="gpStudentExp" type="date" value="${escapeHtml(gp.studentExpiresAt || '')}" />
              </div>
            </div>
            <div class="flex-gap" style="gap:6px;">
              <button type="button" class="btn btn-outline btn-sm gp-quick-exp" data-target="gpStudentExp" data-days="7">+7 天</button>
              <button type="button" class="btn btn-outline btn-sm gp-quick-exp" data-target="gpStudentExp" data-days="30">+30 天</button>
              <button type="button" class="btn btn-outline btn-sm gp-quick-exp" data-target="gpStudentExp" data-days="0">不限期</button>
              <button type="button" class="btn btn-outline btn-sm gp-copy-share" data-kind="student">📋 複製分享訊息</button>
            </div>
          </div>

          <div style="border:1px solid #e2e8f0;border-radius:10px;padding:12px;background:#fff;margin-bottom:12px;">
            <div class="flex-between mb-1">
              <strong style="color:var(--indigo-900);">🏫 友校老師體驗碼（全套題庫＋學生視角・零本校私隱）</strong>
              ${statusBadge(gp.teacherCode, gp.teacherExpiresAt)}
            </div>
            <div class="grid-2" style="gap:8px;">
              <div class="form-group" style="margin-bottom:6px;">
                <label class="form-label" style="font-size:0.8rem;">通行碼（4–24 位英數）</label>
                <input class="input" id="gpTeacherCode" value="${escapeHtml(gp.teacherCode || '')}" placeholder="如 SHARE2026（留空停用）" style="text-transform:uppercase;" />
              </div>
              <div class="form-group" style="margin-bottom:6px;">
                <label class="form-label" style="font-size:0.8rem;">有效日期（含當日・留空不限期）</label>
                <input class="input" id="gpTeacherExp" type="date" value="${escapeHtml(gp.teacherExpiresAt || '')}" />
              </div>
            </div>
            <div class="flex-gap" style="gap:6px;">
              <button type="button" class="btn btn-outline btn-sm gp-quick-exp" data-target="gpTeacherExp" data-days="7">+7 天</button>
              <button type="button" class="btn btn-outline btn-sm gp-quick-exp" data-target="gpTeacherExp" data-days="30">+30 天</button>
              <button type="button" class="btn btn-outline btn-sm gp-quick-exp" data-target="gpTeacherExp" data-days="0">不限期</button>
              <button type="button" class="btn btn-outline btn-sm gp-copy-share" data-kind="teacher">📋 複製分享訊息</button>
            </div>
          </div>

          <button type="button" class="btn btn-primary" id="btnSaveGuestPass">💾 儲存體驗通行碼設定</button>
        </div>

        <div class="card-subtle">
          <h3 class="text-serif" style="margin-top:0;color:var(--indigo-900);">☁️ Google Drive 試算表雲端即時同步</h3>
          <div class="form-group">
            <label class="form-label">Google Apps Script Web App 網址</label>
            <input class="input" id="setSyncEndpoint" type="url" value="${escapeHtml(settings.syncEndpoint || '')}" placeholder="https://script.google.com/macros/s/.../exec" />
          </div>
          <div class="flex-gap">
            <button type="button" class="btn btn-jade" id="btnSaveSyncUrl">儲存並啟用同步</button>
            <button type="button" class="btn btn-outline" id="btnPullCloud">☁️ 重新整理後台名單與成績</button>
          </div>
          <div class="hint-panel mt-3" style="font-size:0.84rem;margin-bottom:0;">
            🔒 <strong>密碼安全保護備忘：</strong>超級管理員密碼（<code>SUPER_ADMIN_PIN</code>）、一般老師密碼（<code>TEACHER_SHARED_PIN</code>）及體驗通行碼（<code>GUEST_PASS_CONFIG</code>）均存於 Apps Script 後端 <code>ScriptProperties</code>，前端與 GitHub 零明文存放。
          </div>
        </div>
      </div>
    `;
  }

  function bindFilterEvents(root, rerender, isSuperAdmin, filteredRecords) {
    const fc = document.getElementById('fltClass');
    const fs = document.getElementById('fltStudent');
    const fp = document.getElementById('fltPassage');
    const fk = document.getElementById('fltKeyword');
    const resetBtn = document.getElementById('btnResetFilters');

    if (fc) {
      fc.onchange = (e) => {
        state.filters.className = e.target.value;
        state.filters.studentId = 'ALL'; // 班別與同學下拉選單自動聯動
        rerender();
      };
    }
    if (fs) fs.onchange = (e) => { state.filters.studentId = e.target.value; rerender(); };
    if (fp) fp.onchange = (e) => { state.filters.passageId = e.target.value; rerender(); };
    if (fk) {
      fk.oninput = (e) => {
        state.filters.keyword = e.target.value;
        const pos = e.target.selectionStart;
        rerender();
        const again = document.getElementById('fltKeyword');
        if (again) { again.focus(); again.setSelectionRange(pos, pos); }
      };
    }
    if (resetBtn) {
      resetBtn.onclick = () => {
        state.filters = { className: 'ALL', studentId: 'ALL', passageId: 'ALL', keyword: '' };
        rerender();
      };
    }
    const csvBtn = document.getElementById('btnExportCsv');
    if (csvBtn) {
      csvBtn.onclick = () => {
        const clsTag = state.filters.className !== 'ALL' ? `_${state.filters.className}班` : '';
        downloadFile(`強攻十二篇_成績報告${clsTag}_${getDefaultHkDateOffset(0)}.csv`, QXF.Storage.exportRecordsCsv(filteredRecords || []), 'text/csv;charset=utf-8;');
        toast(`📥 已匯出目前篩選成績 CSV（共 ${(filteredRecords || []).length} 筆，Excel 適用）！`);
      };
    }

    const backClassBtn = document.getElementById('btnBackToClassAll');
    if (backClassBtn) {
      backClassBtn.onclick = () => {
        state.filters.studentId = 'ALL';
        rerender();
      };
    }

    root.querySelectorAll('.roster-stu-chip').forEach((btn) => {
      btn.onclick = () => {
        state.filters.studentId = btn.dataset.sid;
        rerender();
      };
    });

    root.querySelectorAll('.link-stu-name').forEach((btn) => {
      btn.onclick = () => {
        if (btn.dataset.cls && btn.dataset.cls !== 'ALL') {
          state.filters.className = btn.dataset.cls;
        }
        state.filters.studentId = btn.dataset.sid;
        rerender();
      };
    });

    root.querySelectorAll('.btn-jump-stu-honors').forEach((btn) => {
      btn.onclick = () => openTeacherStudentHonorsModal(btn.dataset.sid);
    });

    root.querySelectorAll('.btn-jump-cls-honors').forEach((btn) => {
      btn.onclick = () => jumpToTeacherHonorsView(root, isSuperAdmin, btn.dataset.cls, 'ALL');
    });

    document.querySelectorAll('.view-rec-detail').forEach((btn) => {
      btn.onclick = () => {
        const rec = QXF.Storage.getRecords().find((r) => r.id === btn.dataset.recId);
        if (!rec) return;
        const html = `
          <p><strong>學生：</strong>${escapeHtml(rec.fullName)}（${escapeHtml(rec.className)} 班 ${escapeHtml(rec.classNo)} 號）</p>
          <p><strong>項目／模式：</strong>${escapeHtml(rec.passageTitle)} ・ ${escapeHtml(rec.modeTitle)}</p>
          <p><strong>總成績：</strong>${rec.score} / ${rec.maxScore} 分（${rec.accuracy}%），用時 ${formatDuration(rec.durationSec)}${rec.suspicious ? ` ｜ <strong style="color:#b91c1c;">⚠️ 疑異常（${escapeHtml(rec.suspiciousReason || '')}）</strong>` : ''}</p>
          <hr style="border:none;border-top:1px solid var(--border-soft);margin:10px 0;" />
          ${rec.details.map((d, idx) => `
            <div class="card-subtle mb-2">
              <strong>第 ${idx + 1} 題（得 ${d.score} / ${d.maxScore} 分）</strong>
              <div class="text-muted" style="font-size:0.86rem;margin:4px 0;">${escapeHtml(d.prompt)}</div>
              <div style="font-size:0.9rem;"><strong>學生答案：</strong>${escapeHtml(d.studentAnswer)}</div>
            </div>
          `).join('')}
        `;
        openModal('學生作答明細', html);
      };
    });

    document.querySelectorAll('.del-rec-btn').forEach((btn) => {
      btn.onclick = async () => {
        if (!confirm('確定要永久刪除這筆成績紀錄並重新計算排行榜嗎？')) return;
        btn.disabled = true;
        const res = await QXF.Storage.deleteRecord(btn.dataset.recId);
        if (res && res.ok) {
          toast('🗑️ 已刪除該筆成績紀錄並更新排行榜！');
          rerender();
        } else {
          btn.disabled = false;
          toast((res && res.error) || '刪除紀錄失敗。');
        }
      };
    });
  }

  function downloadFile(filename, content, mime) {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  function bindAdminActions(root, filteredRecords) {
    const txtBtn = document.getElementById('btnExportTxt');
    if (txtBtn) txtBtn.onclick = () => {
      downloadFile(`強攻十二篇_成績報告_${new Date().toISOString().slice(0, 10)}.txt`, QXF.Storage.exportRecordsTxt(filteredRecords), 'text/plain;charset=utf-8;');
      toast('已匯出文字報告 (.txt)！');
    };
    const driveBtn = document.getElementById('btnBackupDrive');
    if (driveBtn) driveBtn.onclick = async () => {
      const res = await QXF.Storage.backupTxtToGoogleDrive(filteredRecords);
      if (!res.ok) { toast(res.error); return; }
      toast(`已備份報告至 Google Drive（${res.filename}）！`);
    };

    const addStuBtn = document.getElementById('btnAdmAddStudent');
    if (addStuBtn) addStuBtn.onclick = async () => {
      addStuBtn.disabled = true;
      const res = await QXF.Storage.upsertStudent({
        year: document.getElementById('admStuYear').value,
        className: document.getElementById('admStuClass').value,
        classNo: document.getElementById('admStuNo').value,
        fullName: document.getElementById('admStuName').value,
        email: document.getElementById('admStuEmail').value
      });
      addStuBtn.disabled = false;
      if (!res || !res.ok) { toast((res && res.error) || '儲存失敗。'); return; }
      toast(`已儲存學生「${res.student.fullName}」！`);
      await QXF.Storage.refreshAdminData();
      renderSuperAdmin(root);
    };

    const bulkBtn = document.getElementById('btnAdmBulkImport');
    if (bulkBtn) bulkBtn.onclick = async () => {
      bulkBtn.disabled = true;
      bulkBtn.textContent = '匯入中……';
      const count = await QXF.Storage.bulkImportStudents(document.getElementById('admBulkStudents').value, QXF.CONFIG.DEFAULT_YEARS[0]);
      bulkBtn.disabled = false;
      bulkBtn.textContent = '一鍵批量匯入學生';
      if (count === 0) { toast('未能識別有效資料，請檢查格式。'); return; }
      toast(`成功批量匯入 ${count} 位學生！`);
      await QXF.Storage.refreshAdminData();
      renderSuperAdmin(root);
    };

    document.querySelectorAll('.clear-nick-btn').forEach((btn) => {
      btn.onclick = async () => {
        btn.disabled = true;
        const res = await QXF.Storage.clearStudentNickname(btn.dataset.id);
        if (res && res.ok) {
          toast('🧹 已清除該學生之公開暱稱，金榜將還原為遮罩名！');
          renderSuperAdmin(root);
        } else {
          btn.disabled = false;
          toast((res && res.error) || '清除失敗。');
        }
      };
    });

    document.querySelectorAll('.del-stu-btn').forEach((btn) => {
      btn.onclick = async () => {
        if (!confirm('確定要刪除此學生資料嗎？')) return;
        await QXF.Storage.deleteStudent(btn.dataset.id);
        toast('已刪除學生資料。');
        renderSuperAdmin(root);
      };
    });

    const addTchBtn = document.getElementById('btnAdmAddTeacher');
    if (addTchBtn) addTchBtn.onclick = async () => {
      addTchBtn.disabled = true;
      const res = await QXF.Storage.upsertTeacher(document.getElementById('admTchName').value, document.getElementById('admTchEmail').value);
      addTchBtn.disabled = false;
      if (!res || !res.ok) { toast((res && res.error) || '登記失敗。'); return; }
      toast(`已登記一般老師「${res.teacher.name}」！`);
      renderSuperAdmin(root);
    };

    document.querySelectorAll('.del-tch-btn').forEach((btn) => {
      btn.onclick = async () => {
        if (!confirm('確定要移除此老師權限嗎？')) return;
        await QXF.Storage.deleteTeacher(btn.dataset.id);
        toast('已移除老師登記。');
        renderSuperAdmin(root);
      };
    });

    const saveGpBtn = document.getElementById('btnSaveGuestPass');
    if (saveGpBtn) {
      root.querySelectorAll('.gp-quick-exp').forEach((qbtn) => {
        qbtn.onclick = () => {
          const el = document.getElementById(qbtn.dataset.target);
          if (!el) return;
          const days = Number(qbtn.dataset.days || 0);
          el.value = days > 0 ? getDefaultHkDateOffset(days) : '';
        };
      });
      root.querySelectorAll('.gp-copy-share').forEach((cbtn) => {
        cbtn.onclick = async () => {
          const isTch = cbtn.dataset.kind === 'teacher';
          const code = (document.getElementById(isTch ? 'gpTeacherCode' : 'gpStudentCode').value || '').trim().toUpperCase();
          const exp = (document.getElementById(isTch ? 'gpTeacherExp' : 'gpStudentExp').value || '').trim();
          if (!code) { toast('請先輸入並儲存通行碼再複製分享訊息！'); return; }
          const url = window.location.origin + window.location.pathname;
          const label = isTch ? '友校老師體驗碼（可觀摩全套 12 篇題庫答案與學生介面）' : '學生體驗碼（可全站試用 12 篇高配題庫與精讀翻卡）';
          const text = `【《強心法 之 強攻十二篇》HKDSE 溫習殿堂】\n網址：${url}\n登入方式：按首頁「🎟️ VIP 體驗通行碼登入」\n${label}：${code}\n有效期：${exp ? exp + ' 止' : '不設限期'}`;
          try {
            await navigator.clipboard.writeText(text);
            toast('📋 已複製體驗通行碼分享訊息，可直接貼上 WhatsApp／電郵傳送！');
          } catch (e) {
            window.prompt('請複製以下分享訊息：', text);
          }
        };
      });
      saveGpBtn.onclick = async () => {
        saveGpBtn.disabled = true;
        saveGpBtn.textContent = '⏳ 儲存中……';
        const res = await QXF.Storage.saveGuestPassConfig({
          studentCode: document.getElementById('gpStudentCode').value,
          studentExpiresAt: document.getElementById('gpStudentExp').value,
          teacherCode: document.getElementById('gpTeacherCode').value,
          teacherExpiresAt: document.getElementById('gpTeacherExp').value
        });
        saveGpBtn.disabled = false;
        saveGpBtn.textContent = '💾 儲存體驗通行碼設定';
        if (!res || !res.ok) { toast((res && res.error) || '儲存體驗通行碼失敗。'); return; }
        toast('✅ 已成功儲存限時體驗通行碼設定！');
        renderSuperAdmin(root);
      };
    }

    const saveSyncBtn = document.getElementById('btnSaveSyncUrl');
    if (saveSyncBtn) saveSyncBtn.onclick = () => {
      QXF.Storage.updateSettings({ syncEndpoint: document.getElementById('setSyncEndpoint').value.trim() });
      updateTopbar();
      toast('已更新雲端同步網址！');
    };

    const pullBtn = document.getElementById('btnPullCloud');
    if (pullBtn) pullBtn.onclick = async () => {
      toast('正在向安全後端重新整理最新名單與成績……');
      const res = await QXF.Storage.refreshAdminData();
      if (!res || !res.ok) { toast((res && res.error) || '重新整理失敗。'); return; }
      toast(`同步成功！學生 ${res.count.students} 人、成績紀錄 ${res.count.records} 筆。`);
      renderSuperAdmin(root);
    };
  }

  // =========================================================================
  // 初始化
  // =========================================================================
  document.addEventListener('DOMContentLoaded', () => {
    const logoutToHome = () => {
      QXF.Storage.clearSession();
      state.user = null;
      state.teacherStudentPreview = false;
      state.historyStack = [];
      navigate('home', false);
    };
    document.getElementById('btnHomeLogo').onclick = logoutToHome;
    document.getElementById('btnNavHome').onclick = logoutToHome;
    document.getElementById('btnNavBack').onclick = goBack;
    document.getElementById('btnTopSync').onclick = async () => {
      if (state.user && (state.user.role === 'admin' || state.user.role === 'teacher')) {
        toast('🔄 正在重新整理後台名單與成績……');
        const res = await QXF.Storage.refreshAdminData();
        if (res && res.ok) {
          toast(`✅ 已更新（學生 ${res.count.students} 人、紀錄 ${res.count.records} 筆）`);
          render();
        } else {
          toast((res && res.error) || '重新整理失敗。');
        }
      } else {
        toast('🔄 正在更新最新去識別化金榜……');
        const res = await QXF.Storage.fetchPublicLeaderboards();
        if (res && res.ok) {
          toast('✅ 金榜已更新至最新排名！');
          render();
        } else {
          toast((res && res.error) || '未能連接金榜伺服器。');
        }
      }
    };
    document.getElementById('modalCloseBtn').onclick = closeModal;
    document.getElementById('modalBackdrop').onclick = (e) => { if (e.target.id === 'modalBackdrop') closeModal(); };

    if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
      navigator.serviceWorker.register('./sw.js?v=37').then((reg) => {
        try { reg.update(); } catch (e) {}
      }).catch(() => {});
    }

    render();

    if (QXF.Storage.getSettings().syncEndpoint) {
      QXF.Storage.fetchPublicMeta();
      QXF.Storage.fetchPublicLeaderboards().then((res) => {
        if (res && res.ok && state.view !== 'home') render();
      });
    }
  });
})(window);
