(function (global) {
  'use strict';

  const QXF = (global.QXF = global.QXF || {});

  // 標點符號識別（含成對標點如 ：「 、 。」 、 ？」 、 ！」 合併佔一格，還原香港中文科默書紙排格）
  const PAIRED_PUNCTS = ['：「', '：『', '。」', '？」', '！」', '。』', '？』', '！』'];
  const SINGLE_PUNCT_RE = /^[，。；：？！、「」『』（）—…\s]$/;

  // 文言常見同音字／異體字寬容對照群組（用於語音背誦粵語／普通話容錯）
  const HOMOPHONE_GROUPS = [
    '知智致置治誌',
    '約藥躍鑰',
    '樂落洛絡',
    '具俱懼句巨距',
    '屬囑燭築',
    '霪淫吟',
    '霏飛非妃',
    '檣牆強彊搶',
    '楫集輯急',
    '芷止紙指址',
    '汀丁廳聽',
    '郁育玉欲慾獄',
    '璧壁碧逼',
    '孫遜損',
    '矣已以意議異義',
    '澠敏緬憫',
    '缻缶否',
    '讎仇籌愁',
    '驩歡寬官觀',
    '繆穆謬妙',
    '孰熟屬',
    '羣群裙',
    '邪耶也野夜',
    '煙烟燕宴',
    '沉沈深心',
    '耀曜要',
    '岳嶽樂',
    '皆偕街佳',
    '微危圍為惟唯',
    '歸龜規桂',
    '斯思師私詩施',
    '寵衝充',
    '辱入',
    '讒殘慚',
    '譏機基幾記季',
    '蕭消宵霄銷',
    '遷千簽前',
    '騷掃搔',
    '浩號豪好',
    '湯商傷湯',
    '涯牙崖',
    '暉輝灰揮',
    '備被倍背輩',
    '謫摘責則',
    '滕騰藤疼',
    '陵凌零靈',
    '憚但彈蛋淡',
    '戚七漆切',
    '疚舊救究',
    '顏言延研',
    '淵冤員圓',
    '懿意藝易亦',
    '樊凡煩繁',
    '遲池持治',
    '御遇預語',
    '養樣仰',
    '諫簡減間見',
    '顛天點典',
    '沛配佩',
    '造早灶',
    '駑奴努怒',
    '袒坦炭嘆歎',
    '荊京驚經',
    '刎吻穩文問',
    '頸景警敬竟境',
    '咸鹹閒銜',
    '陽羊揚洋',
    '倨據居車舉',
    '睨藝毅',
    '褐喝核合',
    '鑊獲禍和',
    '靡美尾',
    '懌亦易譯',
    '叱斥赤七',
    '予余於與如',
    '夫乎呼',
    '哉在再災',
    '焉煙言延',
    '歟於余魚',
    '嗟姐遮',
    '噫意衣依',
    '殆代待帶',
    '靡微',
    '曠況抗',
    '怡移儀宜',
    '瀾蘭藍難',
    '頃傾輕清青',
    '鷗歐偶',
    '翔詳祥',
    '錦感緊',
    '鱗鄰輪',
    '皓號好',
    '漁魚余',
    '廟妙',
    '處去',
    '惡屋烏',
    '終中忠鐘',
    '違圍為唯',
    '克刻客',
    '復服福',
    '禮理李',
    '諸朱珠豬',
    '恥此齒',
    '戚七',
    '盪蕩當',
    '固故顧',
    '威為圍',
    '奉捧鳳',
    '卻確',
    '倚以已',
    '瑕霞夏下',
    '倨句',
    '佯洋陽',
    '徑竟敬',
    '亡忙忘望',
    '間簡揀',
    '誅朱珠',
    '訣決絕',
    '酣涵含',
    '瑟塞色',
    '刃認忍人',
    '鄙比彼',
    '賤見件'
  ];

  const HOMOPHONE_MAP = new Map();
  HOMOPHONE_GROUPS.forEach((grp) => {
    const chars = Array.from(grp);
    chars.forEach((ch) => {
      if (!HOMOPHONE_MAP.has(ch)) HOMOPHONE_MAP.set(ch, new Set());
      chars.forEach((other) => HOMOPHONE_MAP.get(ch).add(other));
    });
  });

  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function shuffleArray(arr) {
    const copy = arr.slice();
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }

  // 拆解原文為「中文字格」與「固定標點格」
  function tokenizeAnswer(answerText) {
    const str = String(answerText || '').trim();
    const cells = [];
    let charIdx = 0;
    let i = 0;
    while (i < str.length) {
      const pair = str.slice(i, i + 2);
      if (PAIRED_PUNCTS.includes(pair)) {
        cells.push({ type: 'punct', text: pair });
        i += 2;
        continue;
      }
      const ch = str[i];
      if (SINGLE_PUNCT_RE.test(ch)) {
        if (ch.trim()) cells.push({ type: 'punct', text: ch });
        i += 1;
        continue;
      }
      cells.push({ type: 'char', char: ch, charIndex: charIdx });
      charIdx += 1;
      i += 1;
    }
    return {
      cells,
      targetChars: cells.filter((c) => c.type === 'char').map((c) => c.char)
    };
  }

  // 只擷取中文字元（過濾標點、空白、英數）
  function extractCjkChars(raw) {
    return Array.from(String(raw || '')).filter((ch) => /[\u4e00-\u9fff\u3400-\u4dbf]/.test(ch));
  }

  function isAltCharMatch(targetCh, givenCh, altChars) {
    if (targetCh === givenCh) return 'exact';
    if (altChars && Array.isArray(altChars[targetCh]) && altChars[targetCh].includes(givenCh)) {
      return 'alt';
    }
    return '';
  }

  function isHomophoneMatch(targetCh, givenCh, altChars) {
    const exactOrAlt = isAltCharMatch(targetCh, givenCh, altChars);
    if (exactOrAlt) return exactOrAlt;
    const set = HOMOPHONE_MAP.get(targetCh);
    if (set && set.has(givenCh)) return 'homophone';
    return '';
  }

  // LCS 對齊評分：精準對位漏字／錯字，避免中段漏一字導致後面全錯
  function alignCharsLCS(targetChars, inputChars, matcherFn) {
    const n = targetChars.length;
    const m = inputChars.length;
    const dp = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
    for (let i = n - 1; i >= 0; i--) {
      for (let j = m - 1; j >= 0; j--) {
        const mt = matcherFn(targetChars[i], inputChars[j]);
        if (mt) {
          dp[i][j] = (mt === 'exact' ? 10 : mt === 'alt' ? 9 : 8) + dp[i + 1][j + 1];
        } else {
          dp[i][j] = Math.max(dp[i + 1][j], dp[i][j + 1]);
        }
      }
    }
    const perChar = new Array(n).fill(null).map((_, idx) => ({
      target: targetChars[idx],
      got: '',
      status: 'miss' // exact | alt | homophone | wrong | miss
    }));
    let i = 0;
    let j = 0;
    const matchedInputIdx = new Set();
    while (i < n && j < m) {
      const mt = matcherFn(targetChars[i], inputChars[j]);
      const score = mt ? (mt === 'exact' ? 10 : mt === 'alt' ? 9 : 8) : -1;
      if (mt && dp[i][j] === score + dp[i + 1][j + 1]) {
        perChar[i] = { target: targetChars[i], got: inputChars[j], status: mt };
        matchedInputIdx.add(j);
        i += 1;
        j += 1;
      } else if (dp[i + 1][j] >= dp[i][j + 1]) {
        i += 1;
      } else {
        j += 1;
      }
    }
    // 把未配對的輸入字對應填回附近的 miss 格，方便學生看出自己寫錯了哪個字
    const leftover = [];
    for (let k = 0; k < m; k++) {
      if (!matchedInputIdx.has(k)) leftover.push(inputChars[k]);
    }
    let li = 0;
    for (let k = 0; k < n && li < leftover.length; k++) {
      if (perChar[k].status === 'miss') {
        perChar[k].got = leftover[li++];
        perChar[k].status = 'wrong';
      }
    }
    return perChar;
  }

  // ---- 模組內部狀態 ----
  const rState = {
    passageId: null,
    mode: 'tiles', // voice | tiles | write
    scope: 'all',  // all | random5 | single
    items: [],
    idx: 0,
    startedAt: 0,
    results: [],
    // Mode 2 (Tiles)
    slots: [],
    pool: [],
    activeSlot: 0,
    hintsUsed: 0,
    // Mode 3 (Write)
    writeText: '',
    // Mode 1 (Voice)
    voiceLang: 'zh-HK',
    listening: false,
    transcript: '',
    interimTranscript: '',
    recognition: null,
    // Current question graded result
    graded: null,
    dragPayload: null
  };

  function stopVoice() {
    if (rState.recognition) {
      try { rState.recognition.onend = null; rState.recognition.stop(); } catch (e) {}
      rState.recognition = null;
    }
    rState.listening = false;
  }

  function initQuestionState() {
    stopVoice();
    const item = rState.items[rState.idx];
    if (!item) return;
    const tok = tokenizeAnswer(item.answer);
    rState.currentTokens = tok;
    rState.slots = new Array(tok.targetChars.length).fill(null);
    rState.pool = shuffleArray(tok.targetChars.map((ch, i) => ({ uid: 't_' + i, char: ch, used: false })));
    rState.activeSlot = 0;
    rState.hintsUsed = 0;
    rState.writeText = '';
    rState.transcript = '';
    rState.interimTranscript = '';
    rState.graded = null;
  }

  function findNextEmptySlot(fromIdx) {
    const n = rState.slots.length;
    for (let i = Math.max(0, fromIdx); i < n; i++) {
      if (!rState.slots[i]) return i;
    }
    for (let i = 0; i < Math.min(fromIdx, n); i++) {
      if (!rState.slots[i]) return i;
    }
    return -1;
  }

  // ---- 入口頁面（選模式與題數） ----
  function renderHub(root, passageId, helpers) {
    stopVoice();
    rState.passageId = passageId;
    const passage = QXF.DATA[passageId];
    if (!passage) { helpers.navigate('passage-select', false); return; }
    const allRecs = Array.isArray(passage.recitations) ? passage.recitations : [];
    const isGuest = !helpers.getUser() || helpers.getUser().role === 'guest';

    root.innerHTML = `
      <div class="card mb-3" style="border-top:5px solid #b91c1c;">
        <div class="flex-between">
          <div>
            <span class="badge badge-gold">🎙️ 原文背誦／默寫特訓工具</span>
            <h2 class="text-serif" style="margin:6px 0 4px;color:var(--indigo-900);font-size:1.5rem;">${escapeHtml(passage.title)} — 語意引錄背默殿堂</h2>
            <p class="text-muted" style="margin:0;">
              根據語意提示還原指定原文（全篇收錄 <strong>${allRecs.length} 題</strong>${isGuest ? '；訪客模式開放 2 題試玩，登入學生帳號即解鎖完整題庫' : ''}），三種漸進作答模式助你輕鬆掌握 DSE 卷一甲部零錯字默寫！
            </p>
          </div>
          <button type="button" class="btn btn-outline btn-sm" id="btnReciteBackHub">← 返回本篇模式</button>
        </div>
      </div>

      ${allRecs.length === 0 ? `
        <div class="card" style="text-align:center;padding:36px 20px;">
          <p class="text-muted">此篇章之背誦默寫題庫正在準備中！</p>
        </div>
      ` : `
        <div class="card mb-3">
          <h3 class="text-serif mb-2" style="margin-top:0;color:var(--indigo-900);">第一步：揀選作答模式</h3>
          <div class="grid-3">
            <button type="button" class="recite-mode-card ${rState.mode === 'voice' ? 'selected' : ''}" data-rmode="voice">
              <div class="recite-mode-icon">🎙️</div>
              <div class="recite-mode-title">模式一：語音背誦</div>
              <div class="recite-mode-desc">支援粵語／普通話實時口頭背誦，內建文言同音字寬容比對（≥ 85% 即過關），適合隨時練口熟！</div>
              <span class="badge badge-indigo mt-1">口頭背誦・同音寬容</span>
            </button>

            <button type="button" class="recite-mode-card ${rState.mode === 'tiles' ? 'selected' : ''}" data-rmode="tiles">
              <div class="recite-mode-icon">🧩</div>
              <div class="recite-mode-title">模式二：單字拼句</div>
              <div class="recite-mode-desc">顯示默書方格與標點，並提供該句全部單字；點選或拖曳單字填回對應方格，輕鬆記熟字序！</div>
              <span class="badge badge-gold mt-1">⭐ 手機首推・遊戲拼字</span>
            </button>

            <button type="button" class="recite-mode-card ${rState.mode === 'write' ? 'selected' : ''}" data-rmode="write">
              <div class="recite-mode-icon">✍️</div>
              <div class="recite-mode-title">模式三：稿紙逐字默寫</div>
              <div class="recite-mode-desc">提供默書方格與標點，逐字打字或手寫輸入，提交後按 DSE 扣分制逐格紅綠批改並標示正字！</div>
              <span class="badge badge-jade mt-1">🏆 最高積分・DSE 實戰</span>
            </button>
          </div>
        </div>

        <div class="card">
          <h3 class="text-serif mb-2" style="margin-top:0;color:var(--indigo-900);">第二步：揀選挑戰範圍並開始</h3>
          <div class="grid-3 mb-3">
            <button type="button" class="btn btn-gold" id="btnReciteStartAll">📜 順序全套特訓（全部 ${allRecs.length} 題）</button>
            <button type="button" class="btn btn-primary" id="btnReciteStartRand5">🎲 隨機抽練（${Math.min(5, allRecs.length)} 題精選）</button>
            <div class="flex-gap" style="gap:6px;">
              <select class="select" id="selReciteSingle" style="flex:1;">
                ${allRecs.map((it, idx) => `<option value="${idx}">${idx + 1}. ${escapeHtml(it.section || '第 ' + (idx + 1) + ' 題')}（${tokenizeAnswer(it.answer).targetChars.length}字）</option>`).join('')}
              </select>
              <button type="button" class="btn btn-outline btn-sm" id="btnReciteStartSingle">單題精練</button>
            </div>
          </div>

          <div class="card-subtle" style="font-size:0.85rem;">
            <strong>📋 收錄題目一覽（共 ${allRecs.length} 題）：</strong>
            <div class="recite-preview-list mt-1">
              ${allRecs.map((it, idx) => `
                <div class="recite-preview-item">
                  <span class="badge badge-muted">${idx + 1}</span>
                  <span><strong>${escapeHtml(it.section || '')}</strong>：${escapeHtml(it.prompt)}</span>
                </div>
              `).join('')}
            </div>
          </div>
        </div>
      `}
    `;

    document.getElementById('btnReciteBackHub').onclick = () => helpers.navigate('passage-hub', false);
    root.querySelectorAll('[data-rmode]').forEach((btn) => {
      btn.onclick = () => {
        rState.mode = btn.dataset.rmode;
        renderHub(root, passageId, helpers);
      };
    });

    const launch = (items, scopeLabel) => {
      rState.items = items;
      rState.scopeLabel = scopeLabel;
      rState.idx = 0;
      rState.results = [];
      rState.startedAt = Date.now();
      initQuestionState();
      helpers.navigate('recite-play');
    };

    const btnAll = document.getElementById('btnReciteStartAll');
    if (btnAll) btnAll.onclick = () => launch(allRecs.slice(), `順序全套（${allRecs.length} 題）`);

    const btnR5 = document.getElementById('btnReciteStartRand5');
    if (btnR5) btnR5.onclick = () => launch(shuffleArray(allRecs).slice(0, Math.min(5, allRecs.length)), `隨機抽練（${Math.min(5, allRecs.length)} 題）`);

    const btnSingle = document.getElementById('btnReciteStartSingle');
    if (btnSingle) {
      btnSingle.onclick = () => {
        const i = Number(document.getElementById('selReciteSingle').value || 0);
        const target = allRecs[i] || allRecs[0];
        if (target) launch([target], `單題精練（${target.section || '第 ' + (i + 1) + ' 題'}）`);
      };
    }
  }

  // ---- 渲染默書方格稿紙 ----
  function renderGridHtml(cells, mode, graded) {
    const writeChars = mode === 'write' ? extractCjkChars(rState.writeText) : [];
    return `
      <div class="dictation-grid" id="dictationGrid">
        ${cells.map((cell) => {
          if (cell.type === 'punct') {
            return `<div class="dict-cell punct" aria-hidden="true">${escapeHtml(cell.text)}</div>`;
          }
          const idx = cell.charIndex;
          if (graded) {
            const g = graded.perChar[idx];
            if (g.status === 'exact') {
              return `<div class="dict-cell char ok"><span class="dict-char">${escapeHtml(g.target)}</span></div>`;
            }
            if (g.status === 'alt' || g.status === 'homophone') {
              return `
                <div class="dict-cell char alt" title="寬容過關（原字：${escapeHtml(g.target)}）">
                  <span class="dict-corr">${escapeHtml(g.target)}</span>
                  <span class="dict-char">${escapeHtml(g.got)}</span>
                </div>
              `;
            }
            return `
              <div class="dict-cell char bad" title="正確應為：${escapeHtml(g.target)}">
                <span class="dict-corr">${escapeHtml(g.target)}</span>
                <span class="dict-char">${escapeHtml(g.got || '＿')}</span>
              </div>
            `;
          }

          if (mode === 'tiles') {
            const tile = rState.slots[idx];
            const isActive = rState.activeSlot === idx;
            return `
              <button
                type="button"
                class="dict-cell char slot-btn ${tile ? 'filled' : ''} ${isActive ? 'active' : ''}"
                data-slot="${idx}"
                draggable="${tile ? 'true' : 'false'}"
                title="${tile ? '點擊退回字池，或拖曳交換位置' : '點擊指定填寫此格'}"
              >
                <span class="dict-char">${tile ? escapeHtml(tile.char) : ''}</span>
              </button>
            `;
          }

          if (mode === 'write') {
            const ch = writeChars[idx] || '';
            const isCursor = idx === writeChars.length;
            return `
              <div class="dict-cell char ${ch ? 'filled' : ''} ${isCursor ? 'active' : ''}">
                <span class="dict-char">${escapeHtml(ch)}</span>
              </div>
            `;
          }

          // mode === 'voice' (pre-grading)
          const spokenChars = extractCjkChars(rState.transcript + rState.interimTranscript);
          const ch = spokenChars[idx] || '';
          return `
            <div class="dict-cell char ${ch ? 'filled' : ''}">
              <span class="dict-char">${escapeHtml(ch)}</span>
            </div>
          `;
        }).join('')}
      </div>
    `;
  }

  // ---- 主練習畫面 ----
  function renderPlay(root, helpers) {
    const passage = QXF.DATA[rState.passageId];
    const item = rState.items[rState.idx];
    if (!passage || !item) { helpers.navigate('passage-hub', false); return; }

    const tok = rState.currentTokens || tokenizeAnswer(item.answer);
    const totalChars = tok.targetChars.length;
    const modeTitle = rState.mode === 'voice' ? '🎙️ 語音背誦' : rState.mode === 'tiles' ? '🧩 單字拼句' : '✍️ 稿紙逐字默寫';
    const progressPct = Math.round(((rState.idx + (rState.graded ? 1 : 0)) / rState.items.length) * 100);
    const SpeechRec = global.SpeechRecognition || global.webkitSpeechRecognition;

    let interactionHtml = '';
    if (!rState.graded) {
      if (rState.mode === 'tiles') {
        const filledCount = rState.slots.filter(Boolean).length;
        interactionHtml = `
          <div class="recite-toolbar mt-2 mb-2">
            <span class="text-muted">已填入 <strong>${filledCount} / ${totalChars}</strong> 字（點單字自動填入亮起方格；點已填方格可退回，亦支援拖曳）</span>
            <div class="flex-gap">
              <button type="button" class="btn btn-outline btn-sm" id="btnTileUndo">↩️ 退回上一字</button>
              <button type="button" class="btn btn-outline btn-sm" id="btnTileHint">💡 提示下一字</button>
              <button type="button" class="btn btn-outline btn-sm" id="btnTileClear">🔄 清空</button>
            </div>
          </div>

          <div class="tile-pool" id="tilePool">
            ${rState.pool.map((t) => `
              <button
                type="button"
                class="tile-chip ${t.used ? 'used' : ''}"
                data-uid="${escapeHtml(t.uid)}"
                draggable="${t.used ? 'false' : 'true'}"
                ${t.used ? 'disabled' : ''}
              >${escapeHtml(t.char)}</button>
            `).join('')}
          </div>

          <div class="mt-3 flex-between">
            <button type="button" class="btn btn-outline btn-sm" id="btnReciteSwitchMode">切換背默模式</button>
            <button type="button" class="btn btn-gold" id="btnReciteSubmit">✅ 提交批改</button>
          </div>
        `;
      } else if (rState.mode === 'write') {
        const typedCount = extractCjkChars(rState.writeText).length;
        interactionHtml = `
          <div class="mt-3">
            <label class="form-label" for="reciteWriteInput">
              ✍️ 請輸入對應原文（共 <strong>${totalChars}</strong> 字，已輸入 <strong id="reciteTypedCount">${typedCount}</strong> 字；標點已預設，只需輸入中文字，支援速成／倉頡／手寫／語音鍵盤）
            </label>
            <textarea
              id="reciteWriteInput"
              class="textarea recite-write-box"
              rows="3"
              placeholder="在此逐字輸入原文，上方默書方格會即時同步顯示……"
            >${escapeHtml(rState.writeText)}</textarea>
          </div>
          <div class="mt-2 flex-between">
            <div class="flex-gap">
              <button type="button" class="btn btn-outline btn-sm" id="btnWriteHint">💡 提示下一字</button>
              <button type="button" class="btn btn-outline btn-sm" id="btnWriteClear">🔄 清空重寫</button>
              <button type="button" class="btn btn-outline btn-sm" id="btnReciteSwitchMode">切換模式</button>
            </div>
            <button type="button" class="btn btn-gold" id="btnReciteSubmit">✅ 提交批改</button>
          </div>
        `;
      } else {
        // Voice mode
        interactionHtml = `
          <div class="voice-panel mt-3">
            <div class="flex-between mb-2">
              <div class="flex-gap">
                <span style="font-weight:800;color:var(--indigo-900);">🎙️ 語音語言：</span>
                <button type="button" class="btn btn-sm ${rState.voiceLang === 'zh-HK' ? 'btn-primary' : 'btn-outline'}" id="btnLangHk">廣東話 (香港)</button>
                <button type="button" class="btn btn-sm ${rState.voiceLang === 'zh-TW' ? 'btn-primary' : 'btn-outline'}" id="btnLangMando">普通話</button>
              </div>
              <span class="badge badge-indigo">內建文言同音字寬容・≥ 85% 過關</span>
            </div>

            ${!SpeechRec ? `
              <div class="hint-panel mb-2">
                ⚠️ 此瀏覽器暫未開放即時語音辨識（Web Speech API）。您可直接按下方按鈕切換至 <strong>「模式三：稿紙逐字默寫」</strong>，再點手機鍵盤上的咪高峰圖示語音輸入，同樣輕鬆背誦！
              </div>
            ` : `
              <div class="voice-controls">
                <button type="button" class="btn ${rState.listening ? 'btn-crimson' : 'btn-gold'}" id="btnVoiceToggle" style="min-width:190px;">
                  ${rState.listening ? '⏹️ 停止收音' : '🎙️ 開始語音背誦'}
                </button>
                <button type="button" class="btn btn-outline btn-sm" id="btnVoiceClear">🔄 重錄</button>
                ${rState.listening ? `<span class="voice-live-dot">● 正在聆聽你的背誦……</span>` : ''}
              </div>
            `}

            <div class="voice-transcript-box mt-2">
              <div class="text-muted" style="font-size:0.8rem;margin-bottom:4px;">辨識到的背誦文字（如遇同音誤差亦可手動微調）：</div>
              <textarea id="voiceTranscriptInput" class="textarea" rows="2" placeholder="按「開始語音背誦」後開口朗讀原文，辨識文字會即時出現在這裏……">${escapeHtml(rState.transcript + rState.interimTranscript)}</textarea>
            </div>
          </div>

          <div class="mt-3 flex-between">
            <button type="button" class="btn btn-outline btn-sm" id="btnReciteSwitchMode">切換背默模式</button>
            <button type="button" class="btn btn-gold" id="btnReciteSubmit">✅ 停止並批改背誦</button>
          </div>
        `;
      }
    } else {
      // Graded feedback
      const g = rState.graded;
      const cardTone = g.pct >= 85 ? 'good' : g.pct >= 60 ? 'mid' : 'low';
      const isLast = rState.idx >= rState.items.length - 1;
      interactionHtml = `
        <div class="feedback-card ${cardTone} mt-3">
          <div class="feedback-score-row">
            <div class="feedback-score">
              ${g.passed ? '🎉 過關讚賞！' : '💪 繼續加油！'} 準確率 ${g.pct}%（對 ${g.hitCount} / ${g.total} 字${g.homophoneCount ? `，含 ${g.homophoneCount} 字同音／異體寬容` : ''}）
            </div>
            <span class="badge ${g.passed ? 'badge-jade' : 'badge-crimson'}">本題得分：${g.score} / ${g.maxScore}</span>
          </div>
          <p style="margin:6px 0 8px;">${escapeHtml(g.comment)}</p>
          <div class="compare-box">
            <strong>📖 標準原文對照（${escapeHtml(item.section || '')}）：</strong>
            ${escapeHtml(item.answer)}
          </div>
          <div class="mt-3 flex-between">
            <button type="button" class="btn btn-outline btn-sm" id="btnReciteRetryOne">🔄 重練此題</button>
            <button type="button" class="btn btn-gold" id="btnReciteNext">
              ${isLast ? '🏆 查看背默總結成績 ➔' : `下一題（第 ${rState.idx + 2} / ${rState.items.length} 題）➔`}
            </button>
          </div>
        </div>
      `;
    }

    root.innerHTML = `
      <div class="quiz-hud">
        <div>
          <strong style="color:var(--indigo-900);">${escapeHtml(passage.title)} ・ ${modeTitle}</strong>
          <div class="text-muted" style="font-size:0.82rem;">${escapeHtml(rState.scopeLabel || '')} ・ 第 ${rState.idx + 1} / ${rState.items.length} 題（${escapeHtml(item.section || '')}）</div>
        </div>
        <div class="hud-metrics">
          <span class="badge badge-indigo">共 ${totalChars} 字</span>
          <button type="button" class="btn btn-outline btn-sm" id="btnReciteExit">← 返回背默選單</button>
        </div>
        <div class="progress-track"><div class="progress-fill" style="width:${progressPct}%;"></div></div>
      </div>

      <div class="question-box">
        <div class="flex-between mb-1">
          <span class="badge badge-gold">${escapeHtml(item.section || '原文引錄')}</span>
          <span class="text-muted" style="font-size:0.82rem;">${rState.graded ? '綠格＝正確｜黃格＝同音／異體寬容｜紅格上方＝正確正字' : '標點已預先填入，請依語意還原原文'}</span>
        </div>
        <div class="question-stem">${rState.idx + 1}. ${escapeHtml(item.prompt)}</div>

        ${renderGridHtml(tok.cells, rState.mode, rState.graded)}

        ${interactionHtml}
      </div>
    `;

    // Bind navigation
    document.getElementById('btnReciteExit').onclick = () => {
      stopVoice();
      helpers.navigate('recite-hub', false);
    };
    const swBtn = document.getElementById('btnReciteSwitchMode');
    if (swBtn) swBtn.onclick = () => { stopVoice(); helpers.navigate('recite-hub', false); };

    // Bind mode-specific interactions
    if (!rState.graded) {
      if (rState.mode === 'tiles') {
        bindTileEvents(root, helpers);
      } else if (rState.mode === 'write') {
        bindWriteEvents(root, helpers);
      } else {
        bindVoiceEvents(root, helpers);
      }
      const subBtn = document.getElementById('btnReciteSubmit');
      if (subBtn) subBtn.onclick = () => gradeCurrentQuestion(root, helpers);
    } else {
      const retryBtn = document.getElementById('btnReciteRetryOne');
      if (retryBtn) retryBtn.onclick = () => { initQuestionState(); renderPlay(root, helpers); };
      const nextBtn = document.getElementById('btnReciteNext');
      if (nextBtn) {
        nextBtn.onclick = () => {
          if (rState.idx < rState.items.length - 1) {
            rState.idx += 1;
            initQuestionState();
            renderPlay(root, helpers);
          } else {
            finishSession(helpers);
          }
        };
      }
    }
  }

  function bindTileEvents(root, helpers) {
    // Click tile in pool -> insert into activeSlot
    root.querySelectorAll('.tile-chip').forEach((btn) => {
      btn.onclick = () => {
        const uid = btn.dataset.uid;
        const tile = rState.pool.find((t) => t.uid === uid && !t.used);
        if (!tile) return;
        let targetSlot = rState.activeSlot;
        if (targetSlot < 0 || targetSlot >= rState.slots.length || rState.slots[targetSlot]) {
          targetSlot = findNextEmptySlot(0);
        }
        if (targetSlot === -1) return;
        tile.used = true;
        rState.slots[targetSlot] = tile;
        rState.activeSlot = findNextEmptySlot(targetSlot + 1);
        renderPlay(root, helpers);
      };
      btn.ondragstart = (ev) => {
        rState.dragPayload = { from: 'pool', uid: btn.dataset.uid };
        if (ev.dataTransfer) ev.dataTransfer.setData('text/plain', btn.dataset.uid);
      };
    });

    // Click slot -> return tile to pool, or select empty slot as target; also support Drag & Drop
    root.querySelectorAll('.slot-btn').forEach((btn) => {
      const sIdx = Number(btn.dataset.slot);
      btn.onclick = () => {
        const existing = rState.slots[sIdx];
        if (existing) {
          existing.used = false;
          rState.slots[sIdx] = null;
          rState.activeSlot = sIdx;
        } else {
          rState.activeSlot = sIdx;
        }
        renderPlay(root, helpers);
      };
      btn.ondragstart = () => {
        if (rState.slots[sIdx]) rState.dragPayload = { from: 'slot', slotIdx: sIdx };
      };
      btn.ondragover = (ev) => ev.preventDefault();
      btn.ondrop = (ev) => {
        ev.preventDefault();
        const dp = rState.dragPayload;
        rState.dragPayload = null;
        if (!dp) return;
        if (dp.from === 'pool') {
          const tile = rState.pool.find((t) => t.uid === dp.uid && !t.used);
          if (!tile) return;
          if (rState.slots[sIdx]) rState.slots[sIdx].used = false;
          tile.used = true;
          rState.slots[sIdx] = tile;
          rState.activeSlot = findNextEmptySlot(sIdx + 1);
          renderPlay(root, helpers);
        } else if (dp.from === 'slot' && dp.slotIdx !== sIdx) {
          const tmp = rState.slots[sIdx];
          rState.slots[sIdx] = rState.slots[dp.slotIdx];
          rState.slots[dp.slotIdx] = tmp;
          rState.activeSlot = findNextEmptySlot(sIdx + 1);
          renderPlay(root, helpers);
        }
      };
    });

    const undoBtn = document.getElementById('btnTileUndo');
    if (undoBtn) {
      undoBtn.onclick = () => {
        for (let i = rState.slots.length - 1; i >= 0; i--) {
          if (rState.slots[i]) {
            rState.slots[i].used = false;
            rState.slots[i] = null;
            rState.activeSlot = i;
            renderPlay(root, helpers);
            return;
          }
        }
      };
    }

    const hintBtn = document.getElementById('btnTileHint');
    if (hintBtn) {
      hintBtn.onclick = () => {
        const slotIdx = (rState.activeSlot >= 0 && !rState.slots[rState.activeSlot])
          ? rState.activeSlot
          : findNextEmptySlot(0);
        if (slotIdx === -1) return;
        const neededChar = rState.currentTokens.targetChars[slotIdx];
        // Find unused tile matching neededChar
        let tile = rState.pool.find((t) => !t.used && t.char === neededChar);
        if (!tile) {
          // If the matching tile was mistakenly placed in another wrong slot, pull it out
          const wrongPos = rState.slots.findIndex((s, i) => s && s.char === neededChar && rState.currentTokens.targetChars[i] !== neededChar);
          if (wrongPos >= 0) {
            tile = rState.slots[wrongPos];
            rState.slots[wrongPos] = null;
          }
        }
        if (tile) {
          tile.used = true;
          rState.slots[slotIdx] = tile;
          rState.hintsUsed += 1;
          rState.activeSlot = findNextEmptySlot(slotIdx + 1);
          helpers.toast(`💡 已提示第 ${slotIdx + 1} 字：「${neededChar}」`);
          renderPlay(root, helpers);
        }
      };
    }

    const clrBtn = document.getElementById('btnTileClear');
    if (clrBtn) {
      clrBtn.onclick = () => {
        rState.slots.fill(null);
        rState.pool.forEach((t) => { t.used = false; });
        rState.activeSlot = 0;
        renderPlay(root, helpers);
      };
    }
  }

  function bindWriteEvents(root, helpers) {
    const ta = document.getElementById('reciteWriteInput');
    const syncGridOnly = () => {
      rState.writeText = ta.value;
      const chars = extractCjkChars(rState.writeText);
      const cntEl = document.getElementById('reciteTypedCount');
      if (cntEl) cntEl.textContent = String(chars.length);
      const gridEl = document.getElementById('dictationGrid');
      if (gridEl) {
        const tmp = document.createElement('div');
        tmp.innerHTML = renderGridHtml(rState.currentTokens.cells, 'write', null);
        gridEl.replaceWith(tmp.firstElementChild);
      }
    };
    if (ta) {
      ta.oninput = syncGridOnly;
      ta.focus();
    }
    const hintBtn = document.getElementById('btnWriteHint');
    if (hintBtn) {
      hintBtn.onclick = () => {
        const curChars = extractCjkChars(rState.writeText);
        const nextIdx = curChars.length;
        if (nextIdx >= rState.currentTokens.targetChars.length) return;
        const nextCh = rState.currentTokens.targetChars[nextIdx];
        rState.writeText = curChars.join('') + nextCh;
        rState.hintsUsed += 1;
        if (ta) { ta.value = rState.writeText; syncGridOnly(); ta.focus(); }
        helpers.toast(`💡 已提示第 ${nextIdx + 1} 字：「${nextCh}」`);
      };
    }
    const clrBtn = document.getElementById('btnWriteClear');
    if (clrBtn) {
      clrBtn.onclick = () => {
        rState.writeText = '';
        if (ta) { ta.value = ''; syncGridOnly(); ta.focus(); }
      };
    }
  }

  function bindVoiceEvents(root, helpers) {
    const SpeechRec = global.SpeechRecognition || global.webkitSpeechRecognition;
    const btnHk = document.getElementById('btnLangHk');
    const btnMando = document.getElementById('btnLangMando');
    if (btnHk) btnHk.onclick = () => { stopVoice(); rState.voiceLang = 'zh-HK'; renderPlay(root, helpers); };
    if (btnMando) btnMando.onclick = () => { stopVoice(); rState.voiceLang = 'zh-TW'; renderPlay(root, helpers); };

    const ta = document.getElementById('voiceTranscriptInput');
    if (ta) {
      ta.oninput = () => {
        rState.transcript = ta.value;
        rState.interimTranscript = '';
        const gridEl = document.getElementById('dictationGrid');
        if (gridEl) {
          const tmp = document.createElement('div');
          tmp.innerHTML = renderGridHtml(rState.currentTokens.cells, 'voice', null);
          gridEl.replaceWith(tmp.firstElementChild);
        }
      };
    }

    const clrBtn = document.getElementById('btnVoiceClear');
    if (clrBtn) {
      clrBtn.onclick = () => {
        stopVoice();
        rState.transcript = '';
        rState.interimTranscript = '';
        renderPlay(root, helpers);
      };
    }

    const toggleBtn = document.getElementById('btnVoiceToggle');
    if (toggleBtn && SpeechRec) {
      toggleBtn.onclick = () => {
        if (rState.listening) {
          stopVoice();
          renderPlay(root, helpers);
          return;
        }
        try {
          const rec = new SpeechRec();
          rec.lang = rState.voiceLang;
          rec.continuous = true;
          rec.interimResults = true;
          rec.onresult = (ev) => {
            let finalAdd = '';
            let interim = '';
            for (let i = ev.resultIndex; i < ev.results.length; i++) {
              const txt = ev.results[i][0].transcript || '';
              if (ev.results[i].isFinal) finalAdd += txt;
              else interim += txt;
            }
            if (finalAdd) rState.transcript += finalAdd;
            rState.interimTranscript = interim;
            const box = document.getElementById('voiceTranscriptInput');
            if (box) box.value = rState.transcript + rState.interimTranscript;
            const gridEl = document.getElementById('dictationGrid');
            if (gridEl) {
              const tmp = document.createElement('div');
              tmp.innerHTML = renderGridHtml(rState.currentTokens.cells, 'voice', null);
              gridEl.replaceWith(tmp.firstElementChild);
            }
          };
          rec.onerror = (ev) => {
            stopVoice();
            const msg = ev.error === 'not-allowed'
              ? '未獲咪高峰權限，請於瀏覽器允許麥克風或改用模式三鍵盤語音輸入。'
              : `語音收音中斷（${ev.error || '未知原因'}），可重試或改用模式二／三。`;
            helpers.toast(msg);
            renderPlay(root, helpers);
          };
          rec.onend = () => {
            rState.listening = false;
            rState.recognition = null;
            rState.transcript += rState.interimTranscript;
            rState.interimTranscript = '';
            if (document.getElementById('btnVoiceToggle')) renderPlay(root, helpers);
          };
          rState.recognition = rec;
          rState.listening = true;
          rec.start();
          renderPlay(root, helpers);
        } catch (e) {
          helpers.toast('無法啟動語音辨識，建議使用模式三搭配鍵盤語音輸入！');
        }
      };
    }
  }

  // ---- 即時批改 ----
  function gradeCurrentQuestion(root, helpers) {
    stopVoice();
    const item = rState.items[rState.idx];
    const tok = rState.currentTokens;
    const targetChars = tok.targetChars;
    const total = targetChars.length;
    let perChar = [];
    let studentAnswerText = '';

    if (rState.mode === 'tiles') {
      perChar = targetChars.map((tCh, i) => {
        const s = rState.slots[i];
        const got = s ? s.char : '';
        if (!got) return { target: tCh, got: '', status: 'miss' };
        const mt = isAltCharMatch(tCh, got, item.altChars);
        return { target: tCh, got, status: mt || 'wrong' };
      });
      studentAnswerText = rState.slots.map((s) => (s ? s.char : '＿')).join('');
    } else if (rState.mode === 'write') {
      const inputChars = extractCjkChars(rState.writeText);
      perChar = alignCharsLCS(targetChars, inputChars, (t, g) => isAltCharMatch(t, g, item.altChars));
      studentAnswerText = inputChars.join('') || '（未作答）';
    } else {
      const rawSpoken = (rState.transcript + rState.interimTranscript).trim();
      const spokenChars = extractCjkChars(rawSpoken);
      perChar = alignCharsLCS(targetChars, spokenChars, (t, g) => isHomophoneMatch(t, g, item.altChars));
      studentAnswerText = spokenChars.join('') || '（未收音）';
    }

    const exactCount = perChar.filter((x) => x.status === 'exact').length;
    const altCount = perChar.filter((x) => x.status === 'alt').length;
    const homophoneCount = perChar.filter((x) => x.status === 'homophone').length;
    const hitCount = exactCount + altCount + homophoneCount;
    const rawPct = total > 0 ? Math.round((hitCount / total) * 100) : 0;
    const hintPenalty = Math.min(30, rState.hintsUsed * 3);
    const pct = Math.max(0, rawPct - hintPenalty);
    const maxScore = 10;
    const score = Math.round((pct / 100) * maxScore);
    const passLine = rState.mode === 'voice' ? 85 : 80;
    const passed = pct >= passLine;

    let comment = '';
    if (pct === 100) {
      comment = '🌟 完美無瑕！一字不錯，字序精準，完全達到 HKDSE 卷一甲部滿分默寫水準！';
    } else if (passed) {
      comment = rState.mode === 'voice'
        ? '👏 背誦流暢到位！留意上方黃格同音字或紅格正字的寫法，之後不妨挑戰模式三「逐字默寫」鞏固字形！'
        : '👏 掌握得非常好！請特別記住上方紅格標示的正字，下次必定拿滿分！';
    } else {
      comment = '💡 尚有少量漏字或錯字，建議先對照下方標準原文朗讀兩遍，再按「🔄 重練此題」立即擊破！';
    }

    rState.graded = {
      perChar,
      hitCount,
      homophoneCount: altCount + homophoneCount,
      total,
      pct,
      score,
      maxScore,
      passed,
      comment
    };

    // 避免同一題重練重複疊加進 results
    const recItem = {
      questionId: item.id,
      prompt: `[${item.section || '背默'}] ${item.prompt}`,
      score,
      maxScore,
      studentAnswer: studentAnswerText.slice(0, 80)
    };
    const existIdx = rState.results.findIndex((r) => r.questionId === item.id);
    if (existIdx >= 0) rState.results[existIdx] = recItem;
    else rState.results.push(recItem);

    renderPlay(root, helpers);
  }

  async function finishSession(helpers) {
    stopVoice();
    const passage = QXF.DATA[rState.passageId];
    const totalScore = rState.results.reduce((s, r) => s + Number(r.score || 0), 0);
    const maxTotalScore = Math.max(1, rState.results.reduce((s, r) => s + Number(r.maxScore || 10), 0));
    const accuracy = Math.round((totalScore / maxTotalScore) * 100);
    const durationSec = Math.max(1, Math.floor((Date.now() - rState.startedAt) / 1000));

    // 分級計分：模式三（逐字默寫）1.2×，模式二（單字拼句）1.0×，模式一（語音背誦）0.7×（防刷分同時鼓勵開口背）
    const mult = rState.mode === 'write' ? 1.2 : rState.mode === 'tiles' ? 1.0 : 0.7;
    const modeId = 'recite-' + rState.mode;
    const modeTitle = rState.mode === 'voice'
      ? '原文背誦（語音模式）'
      : rState.mode === 'tiles'
        ? '原文默寫（單字拼句）'
        : '原文默寫（稿紙逐字）';
    let pointsEarned = Math.round((totalScore * 3 + (accuracy >= 85 ? 35 : accuracy >= 70 ? 20 : 10)) * mult);

    const user = helpers.getUser() || { role: 'guest', id: 'guest-local', fullName: '訪客' };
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

    if (user.role === 'student' && rState.results.length > 0) {
      const saveRes = await QXF.Storage.addRecord({
        studentId: user.id,
        year: user.year,
        className: user.className,
        classNo: user.classNo,
        fullName: user.fullName,
        role: 'student',
        passageId: rState.passageId,
        passageTitle: passage ? passage.title : rState.passageId,
        modeId,
        modeTitle,
        score: totalScore,
        maxScore: maxTotalScore,
        accuracy,
        durationSec,
        pointsEarned,
        details: rState.results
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

    helpers.showSummary({
      passageId: rState.passageId,
      passageTitle: passage ? passage.title : rState.passageId,
      modeId,
      modeTitle,
      totalScore,
      maxTotalScore,
      bestStreak: 0,
      elapsedSec: durationSec,
      results: rState.results,
      finished: true,
      summaryStats: { accuracy, pointsEarned, newBadges, newCerts, leveledUp }
    });
  }

  QXF.Recite = {
    renderHub,
    renderPlay,
    stopVoice,
    tokenizeAnswer
  };
})(window);
