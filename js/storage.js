(function (global) {
  'use strict';

  const QXF = (global.QXF = global.QXF || {});
  const PREFS_KEY = 'qxf_12_passages_prefs_v12';
  const LEGACY_DB_KEY = 'qxf_12_passages_db_v1';

  // ---- 安全強化：啟動時自動清除舊版遺留於 localStorage 之名單／紀錄／密碼 ----
  (function purgeLegacySensitiveStorage() {
    try {
      const legacy = localStorage.getItem(LEGACY_DB_KEY);
      if (legacy) {
        try {
          const parsed = JSON.parse(legacy);
          // 僅保留非敏感之個人介面偏好（錯題、徽章配戴、私隱開關），徹底刪除名單與紀錄
          if (parsed && parsed.prefs && !localStorage.getItem(PREFS_KEY)) {
            const safePrefs = {
              settings: {
                showLockedPassages: parsed.settings ? parsed.settings.showLockedPassages !== false : true,
                syncEndpoint: (parsed.settings && parsed.settings.syncEndpoint) || QXF.CONFIG.DEFAULT_SYNC_ENDPOINT || ''
              },
              prefs: {
                equippedBadges: parsed.prefs.equippedBadges || {},
                certNicknames: parsed.prefs.certNicknames || {},
                certHideClassNo: parsed.prefs.certHideClassNo || {},
                mistakesByUser: parsed.prefs.mistakesByUser || {},
                clearedMistakeUsers: parsed.prefs.clearedMistakeUsers || {}
              }
            };
            localStorage.setItem(PREFS_KEY, JSON.stringify(safePrefs));
          }
        } catch (e) {}
        localStorage.removeItem(LEGACY_DB_KEY);
      }
    } catch (e) {}
  })();

  function loadDefaultStore() {
    return {
      settings: {
        showLockedPassages: true,
        syncEndpoint: QXF.CONFIG.DEFAULT_SYNC_ENDPOINT || ''
      },
      prefs: {
        equippedBadges: {},
        certNicknames: {},
        certHideClassNo: {},
        mistakesByUser: {},
        clearedMistakeUsers: {},
        seenQuestionsByUser: {},
        masteredCardsByUser: {},
        quizDrawMode: 'smart' // 'smart'（精選大池抽小量）| 'all'（全部題目）
      }
    };
  }

  function getStore() {
    try {
      const raw = localStorage.getItem(PREFS_KEY);
      if (!raw) {
        const init = loadDefaultStore();
        saveStore(init);
        return init;
      }
      const parsed = JSON.parse(raw);
      return {
        settings: Object.assign(
          { showLockedPassages: true, syncEndpoint: QXF.CONFIG.DEFAULT_SYNC_ENDPOINT || '' },
          parsed.settings || {},
          {
            syncEndpoint:
              (parsed.settings && parsed.settings.syncEndpoint) ||
              QXF.CONFIG.DEFAULT_SYNC_ENDPOINT ||
              ''
          }
        ),
        prefs: Object.assign(
          {
            equippedBadges: {},
            certNicknames: {},
            certHideClassNo: {},
            mistakesByUser: {},
            clearedMistakeUsers: {},
            seenQuestionsByUser: {},
            masteredCardsByUser: {},
            quizDrawMode: 'smart'
          },
          parsed.prefs || {}
        )
      };
    } catch (e) {
      return loadDefaultStore();
    }
  }

  function saveStore(store) {
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify(store));
    } catch (e) {
      console.error('儲存偏好設定失敗:', e);
    }
  }

  // ---- 記憶體專屬階段狀態（Token、完整題庫、後台名單全部只存記憶體，絕不寫入 localStorage） ----
  const mem = {
    token: '',
    expiresAt: 0,
    user: null,
    myRecords: [],
    myAssignments: [],
    blitzTodayCount: 0,
    bankLoaded: false,
    loadedPassages: {},
    publicMeta: {
      years: (QXF.CONFIG.DEFAULT_YEARS || []).slice(),
      classes: (QXF.CONFIG.DEFAULT_CLASSES || []).slice()
    },
    leaderboards: {
      weekStart: '',
      scopes: { all: [], weekly: [], blitz: [], exam: [], yueyang: [], lunyu: [], quanxue: [], xiaoyao: [], lianpo: [], chushi: [], shishuo: [], xishan: [], liuguo: [], tangshi: [], cisan: [], yuwo: [] },
      improvement: [],
      streak: [],
      classRankings: []
    },
    adminData: {
      students: [],
      teachers: [],
      records: [],
      assignments: [],
      guestPassConfig: { studentCode: '', studentExpiresAt: '', teacherCode: '', teacherExpiresAt: '' }
    },
    adminLastSyncedAt: 0
  };

  function normalizeStr(s) {
    return String(s === undefined || s === null ? '' : s).trim();
  }

  function isVipClass(className) {
    const c = normalizeStr(className).toUpperCase();
    return c === 'VIP' || c.startsWith('VIP');
  }

  function normalizeYear(y) {
    const raw = normalizeStr(y);
    const shortMatch = raw.match(/^(\d{2})-(\d{2})$/);
    if (shortMatch) return `20${shortMatch[1]}-20${shortMatch[2]}`;
    return raw || '2026-2027';
  }

  function normalizeClassNo(n) {
    const num = parseInt(String(n || '').trim(), 10);
    return Number.isNaN(num) ? normalizeStr(n) : String(num);
  }

  function getEndpoint() {
    return normalizeStr(getStore().settings.syncEndpoint || QXF.CONFIG.DEFAULT_SYNC_ENDPOINT || '');
  }

  async function apiGet(action, params) {
    const endpoint = getEndpoint();
    if (!endpoint) return { ok: false, error: '尚未設定雲端後端網址。' };
    try {
      const qs = new URLSearchParams(Object.assign({ action }, params || {})).toString();
      const res = await fetch(`${endpoint}?${qs}`, { method: 'GET' });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return await res.json();
    } catch (e) {
      return { ok: false, error: '無法連接雲端伺服器，請檢查網絡後再試。' };
    }
  }

  async function apiPost(action, payload) {
    const endpoint = getEndpoint();
    if (!endpoint) return { ok: false, error: '尚未設定雲端後端網址。' };
    try {
      const body = { action, payload: payload || {} };
      if (mem.token) body.token = mem.token;
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(body)
      });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const data = await res.json();
      if (data && data.authExpired) {
        Storage.clearSession();
      }
      return data;
    } catch (e) {
      return { ok: false, error: '無法連接雲端伺服器，請確認已部署最新版安全後端並檢查網絡。' };
    }
  }

  const Storage = {
    getSettings() {
      return getStore().settings;
    },

    updateSettings(patch) {
      const store = getStore();
      const safePatch = Object.assign({}, patch);
      delete safePatch.superAdminPin; // 嚴禁在前端儲存管理員密碼
      store.settings = Object.assign({}, store.settings, safePatch);
      saveStore(store);
      return store.settings;
    },

    isTokenValid() {
      return Boolean(mem.token && mem.expiresAt && Date.now() < mem.expiresAt);
    },

    isFullBankLoaded() {
      return Boolean(mem.bankLoaded && this.isTokenValid());
    },

    getSessionUser() {
      return mem.user;
    },

    getBlitzTodayCount() {
      return Number(mem.blitzTodayCount || 0);
    },

    getPublicMeta() {
      return mem.publicMeta;
    },

    clearSession() {
      mem.token = '';
      mem.expiresAt = 0;
      mem.user = null;
      mem.myRecords = [];
      mem.myAssignments = [];
      mem.blitzTodayCount = 0;
      mem.bankLoaded = false;
      mem.loadedPassages = {};
      mem.adminData = {
        students: [],
        teachers: [],
        records: [],
        assignments: [],
        guestPassConfig: { studentCode: '', studentExpiresAt: '', teacherCode: '', teacherExpiresAt: '' }
      };
      mem.adminLastSyncedAt = 0;
      // 還原為訪客示範題庫，從記憶體徹底移除完整題庫
      if (QXF.DEMO_DATA) {
        QXF.DATA = JSON.parse(JSON.stringify(QXF.DEMO_DATA));
      } else {
        QXF.DATA = {};
      }
      if (QXF.applyStudyEnrich) QXF.applyStudyEnrich();
    },

    // ---- 公開安全端點（零 PII） ----
    async fetchPublicMeta() {
      const res = await apiGet('publicMeta');
      if (res && res.ok) {
        const mergedYears = Array.from(new Set((QXF.CONFIG.DEFAULT_YEARS || []).concat(res.years || [])));
        const mergedClasses = Array.from(new Set((QXF.CONFIG.DEFAULT_CLASSES || []).concat(res.classes || [])));
        mem.publicMeta = { years: mergedYears, classes: mergedClasses };
      }
      return res;
    },

    async fetchPublicLeaderboards() {
      const res = await apiGet('getLeaderboards');
      if (res && res.ok && res.scopes) {
        mem.leaderboards = {
          weekStart: res.weekStart || '',
          scopes: res.scopes || { all: [], weekly: [], blitz: [], exam: [], yueyang: [], lunyu: [], quanxue: [], xiaoyao: [], lianpo: [], chushi: [], shishuo: [], xishan: [], liuguo: [], tangshi: [], cisan: [], yuwo: [] },
          improvement: Array.isArray(res.improvement) ? res.improvement : [],
          streak: Array.isArray(res.streak) ? res.streak : [],
          classRankings: Array.isArray(res.classRankings) ? res.classRankings : []
        };
      }
      return res;
    },

    // ---- 三校密碼規則（僅用於介面動態提示，真正驗證在 Apps Script 後端執行） ----
    isWscStudent(studentOrClass, maybeEmail) {
      if (typeof studentOrClass === 'object' && studentOrClass) {
        const cls = normalizeStr(studentOrClass.className).toUpperCase();
        const em = normalizeStr(studentOrClass.email).toLowerCase();
        return cls.startsWith('WSC') || em.includes('@wsc');
      }
      const clsStr = normalizeStr(studentOrClass).toUpperCase();
      const emStr = normalizeStr(maybeEmail || studentOrClass).toLowerCase();
      return clsStr.startsWith('WSC') || emStr.includes('@wsc') || /^s?\d{6}(@|$)/i.test(emStr);
    },

    isQosStudent(studentOrClass, maybeEmail) {
      if (typeof studentOrClass === 'object' && studentOrClass) {
        const cls = normalizeStr(studentOrClass.className).toUpperCase();
        const em = normalizeStr(studentOrClass.email).toLowerCase();
        return cls.startsWith('QOS') || em.includes('@qos') || /^s?\d{8}@/i.test(em);
      }
      const clsStr = normalizeStr(studentOrClass).toUpperCase();
      const emStr = normalizeStr(maybeEmail || studentOrClass).toLowerCase();
      return clsStr.startsWith('QOS') || emStr.includes('@qos') || /^s?\d{8}(@|$)/i.test(emStr);
    },

    getStudentPinScheme(studentOrClass, maybeEmail) {
      if (this.isWscStudent(studentOrClass, maybeEmail)) return 'wsc';
      if (this.isQosStudent(studentOrClass, maybeEmail)) return 'qos';
      return 'default';
    },

    // ---- 後端查名（僅回傳遮罩名，如 XX心） ----
    async lookupStudentRemote(year, className, classNo) {
      return await apiPost('lookupStudent', { year, className, classNo });
    },

    // ---- 按需分篇載入完整題庫至記憶體（憑 6 小時 Token，大幅減輕 12 篇載入負擔，絕不寫入 localStorage） ----
    isPassageFullLoaded(passageId) {
      return Boolean(this.isTokenValid() && passageId && mem.loadedPassages[passageId] && QXF.DATA && QXF.DATA[passageId]);
    },

    async ensurePassageLoaded(passageId) {
      if (!passageId) return { ok: false, error: '未指定篇章編號。' };
      if (!this.isTokenValid()) {
        // 訪客模式直接沿用精選示範題庫
        if (QXF.applyStudyEnrich) QXF.applyStudyEnrich();
        return { ok: Boolean(QXF.DATA && QXF.DATA[passageId]), demo: true };
      }
      if (mem.loadedPassages[passageId] && QXF.DATA && QXF.DATA[passageId]) {
        if (QXF.applyStudyEnrich) QXF.applyStudyEnrich();
        return { ok: true, cached: true };
      }
      const res = await apiPost('getQuestionBank', { passageId });
      if (res && res.ok && res.passages && res.passages[passageId]) {
        QXF.DATA = QXF.DATA || {};
        QXF.DATA[passageId] = res.passages[passageId];
        mem.loadedPassages[passageId] = true;
        if (QXF.applyStudyEnrich) QXF.applyStudyEnrich();
        return { ok: true, passageId };
      }
      return { ok: false, error: (res && res.error) || '無法載入此篇完整題庫，請重試。' };
    },

    async ensureAllActivePassagesLoaded() {
      if (!this.isTokenValid()) {
        if (QXF.applyStudyEnrich) QXF.applyStudyEnrich();
        return { ok: true, demo: true };
      }
      const activeIds = (QXF.CONFIG.PASSAGES || []).filter((p) => p.active).map((p) => p.id);
      const wantIds = activeIds.concat(['cross-past']);
      const missing = wantIds.filter((pid) => !mem.loadedPassages[pid] || !QXF.DATA || !QXF.DATA[pid]);
      if (!missing.length) {
        mem.bankLoaded = true;
        if (QXF.applyStudyEnrich) QXF.applyStudyEnrich();
        return { ok: true, cached: true };
      }
      if (missing.length === 1 && missing[0] !== 'cross-past') {
        const singleRes = await this.ensurePassageLoaded(missing[0]);
        if (singleRes && singleRes.ok) mem.bankLoaded = true;
        return singleRes;
      }
      const res = await apiPost('getQuestionBank', {});
      if (res && res.ok && res.passages && Object.keys(res.passages).length > 0) {
        QXF.DATA = Object.assign({}, QXF.DATA || {}, res.passages);
        Object.keys(res.passages).forEach((pid) => { mem.loadedPassages[pid] = true; });
        mem.bankLoaded = true;
        if (QXF.applyStudyEnrich) QXF.applyStudyEnrich();
        return { ok: true, count: Object.keys(res.passages).length };
      }
      return { ok: false, error: (res && res.error) || '無法載入完整題庫，請重試。' };
    },

    async loadFullQuestionBank() {
      return await this.ensureAllActivePassagesLoaded();
    },

    // ---- 學生後端登入（改為按需分篇載入，登入速度大幅提升！） ----
    async studentLogin(year, className, classNo, pin) {
      const res = await apiPost('studentLogin', { year, className, classNo, pin });
      if (!res || !res.ok) return res || { ok: false, error: '登入失敗，請稍後再試。' };
      mem.token = res.token;
      mem.expiresAt = Number(res.expiresAt || (Date.now() + 21600 * 1000));
      mem.user = res.user;
      mem.myRecords = Array.isArray(res.myRecords) ? res.myRecords : [];
      mem.myAssignments = Array.isArray(res.myAssignments) ? res.myAssignments : [];
      mem.blitzTodayCount = Number(res.blitzTodayCount || 0);
      mem.loadedPassages = {};
      mem.bankLoaded = false;
      this.fetchPublicLeaderboards();
      return { ok: true, user: mem.user, bankLoaded: true, lazy: true };
    },

    async studentEmailLogin(email, pin) {
      const res = await apiPost('studentEmailLogin', { email, pin });
      if (!res || !res.ok) return res || { ok: false, error: '登入失敗，請稍後再試。' };
      mem.token = res.token;
      mem.expiresAt = Number(res.expiresAt || (Date.now() + 21600 * 1000));
      mem.user = res.user;
      mem.myRecords = Array.isArray(res.myRecords) ? res.myRecords : [];
      mem.myAssignments = Array.isArray(res.myAssignments) ? res.myAssignments : [];
      mem.blitzTodayCount = Number(res.blitzTodayCount || 0);
      mem.loadedPassages = {};
      mem.bankLoaded = false;
      this.fetchPublicLeaderboards();
      return { ok: true, user: mem.user, bankLoaded: true, lazy: true };
    },

    // ---- 老師電郵後端核對（僅回傳是否已登記與密碼提示，不暴露老師清單） ----
    async lookupTeacherRemote(email) {
      return await apiPost('lookupTeacher', { email });
    },

    // ---- 老師後端登入（電郵＋密碼雙重驗證，不暴露老師電郵清單，題庫改為按需分篇載入） ----
    async teacherLogin(email, pin) {
      const res = await apiPost('teacherLogin', { email, pin });
      if (!res || !res.ok) return res || { ok: false, error: '老師登入失敗。' };
      mem.token = res.token;
      mem.expiresAt = Number(res.expiresAt || (Date.now() + 21600 * 1000));
      mem.user = res.user;
      mem.loadedPassages = {};
      mem.bankLoaded = false;
      await this.refreshAdminData();
      return { ok: true, user: mem.user };
    },

    // ---- 超級管理員強制後端密碼登入（題庫改為按需分篇載入） ----
    async adminLogin(pin) {
      const res = await apiPost('adminLogin', { pin });
      if (!res || !res.ok) return res || { ok: false, error: '超級管理員登入失敗。' };
      mem.token = res.token;
      mem.expiresAt = Number(res.expiresAt || (Date.now() + 21600 * 1000));
      mem.user = res.user;
      mem.loadedPassages = {};
      mem.bankLoaded = false;
      await this.refreshAdminData();
      return { ok: true, user: mem.user };
    },

    // ---- 限時體驗通行碼登入（區分學生體驗碼／友校老師體驗碼，僅開放唯讀題庫載入，零本校私隱） ----
    async guestPassLogin(code) {
      const res = await apiPost('guestPassLogin', { code });
      if (!res || !res.ok) return res || { ok: false, error: '體驗通行碼驗證失敗。' };
      mem.token = res.token;
      mem.expiresAt = Number(res.expiresAt || (Date.now() + 21600 * 1000));
      mem.user = res.user;
      mem.myRecords = [];
      mem.myAssignments = [];
      mem.blitzTodayCount = 0;
      mem.loadedPassages = {};
      mem.bankLoaded = false;
      this.fetchPublicLeaderboards();
      return { ok: true, user: mem.user };
    },

    getGuestPassConfig() {
      return Object.assign(
        { studentCode: '', studentExpiresAt: '', teacherCode: '', teacherExpiresAt: '' },
        (mem.adminData && mem.adminData.guestPassConfig) || {}
      );
    },

    async saveGuestPassConfig(cfg) {
      if (!this.isTokenValid() || !mem.user || mem.user.role !== 'admin') {
        return { ok: false, error: '僅限超級管理員修改體驗通行碼設定。' };
      }
      const res = await apiPost('saveGuestPassConfig', cfg || {});
      if (res && res.ok && res.config) {
        mem.adminData.guestPassConfig = res.config;
      }
      return res || { ok: false, error: '儲存體驗通行碼失敗。' };
    },

    isVipClass(className) {
      return isVipClass(className);
    },

    // ---- 學生自訂／修改排行榜暱稱（寫入 Google Sheet 學生名單「暱稱」欄） ----
    async updateStudentNickname(nickname) {
      if (!this.isTokenValid() || !mem.user || mem.user.role !== 'student') {
        return { ok: false, error: '請先以學生身份登入。' };
      }
      const res = await apiPost('updateNickname', { nickname });
      if (res && res.ok) {
        mem.user.nickname = res.nickname || '';
        const key = this.getStudentKey(mem.user);
        if (key && res.nickname) this.setCertNickname(key, res.nickname);
        await this.fetchPublicLeaderboards();
      }
      return res;
    },

    // ---- 學生個人紀錄與提交 ----
    getStudentKey(obj) {
      if (!obj) return '';
      return `${normalizeYear(obj.year)}_${normalizeStr(obj.className).toUpperCase()}_${normalizeClassNo(obj.classNo)}_${normalizeStr(obj.fullName)}`;
    },

    getUserBucketKey(user) {
      if (!user) return 'guest';
      if (user.role === 'student') return this.getStudentKey(user);
      return 'guest';
    },

    getStudentRecords(user) {
      if (!user || user.role !== 'student') return [];
      return mem.myRecords.slice();
    },

    hasCompletedDailyToday(user) {
      if (!user || user.role !== 'student') return false;
      const toHk = QXF.Honors ? QXF.Honors.getHkDateStr : (x) => new Date(x || Date.now()).toISOString().slice(0, 10);
      const today = toHk();
      return mem.myRecords.some((r) => r.modeId === 'daily-challenge' && toHk(r.timestamp) === today);
    },

    async addRecord(rec) {
      if (!rec || rec.role !== 'student') return { ok: false, guest: true };
      if (!this.isTokenValid()) return { ok: false, authExpired: true, error: '登入階段已逾時，請重新登入。' };
      let res = null;
      for (let attempt = 0; attempt < 3; attempt++) {
        res = await apiPost('addRecord', rec);
        if (res && (res.ok || res.authExpired)) break;
        if (attempt < 2) await new Promise((r) => setTimeout(r, 1200 * (attempt + 1)));
      }
      if (res && res.ok && res.record) {
        mem.myRecords.unshift(res.record);
        if (typeof res.blitzTodayCount === 'number') {
          mem.blitzTodayCount = res.blitzTodayCount;
        }
        this.fetchPublicLeaderboards();
      }
      return res;
    },

    getMyAssignments() {
      return (mem.myAssignments || []).slice();
    },

    async refreshMyAssignments() {
      if (!this.isTokenValid() || !mem.user || mem.user.role !== 'student') return { ok: false };
      const res = await apiPost('getMyAssignments', {});
      if (res && res.ok && Array.isArray(res.assignments)) {
        mem.myAssignments = res.assignments;
      }
      return res;
    },

    // ---- 去識別化公開排行榜讀取器（前端僅讀後端已去識別化結果） ----
    getLeaderboard(scope) {
      const sc = scope || 'all';
      return (mem.leaderboards.scopes && mem.leaderboards.scopes[sc]) || [];
    },

    getLeaderboardWeekStart() {
      return mem.leaderboards.weekStart || (QXF.Honors ? QXF.Honors.getHkWeekStartStr() : '');
    },

    getClassLeaderboard() {
      return mem.leaderboards.classRankings || [];
    },

    getImprovementLeaderboard() {
      return mem.leaderboards.improvement || [];
    },

    getStreakLeaderboard() {
      return mem.leaderboards.streak || [];
    },

    // ---- 老師／管理員後台資料（僅存在記憶體，須有效 Token） ----
    getStudents() {
      return mem.adminData.students || [];
    },

    getTeachers() {
      return mem.adminData.teachers || [];
    },

    getRecords() {
      return mem.adminData.records || [];
    },

    getAssignments() {
      return mem.adminData.assignments || [];
    },

    async createAssignment(payload) {
      const res = await apiPost('createAssignment', payload);
      if (res && res.ok && res.assignment) {
        mem.adminData.assignments = [res.assignment].concat(mem.adminData.assignments || []);
      }
      return res;
    },

    async toggleAssignmentStatus(id, status) {
      const res = await apiPost('toggleAssignmentStatus', { id, status });
      if (res && res.ok) {
        const hit = (mem.adminData.assignments || []).find((a) => a.id === id);
        if (hit) hit.status = res.status;
      }
      return res;
    },

    async deleteAssignment(id) {
      const res = await apiPost('deleteAssignment', { id });
      if (res && res.ok) {
        mem.adminData.assignments = (mem.adminData.assignments || []).filter((a) => a.id !== id);
      }
      return res;
    },

    computeAssignmentRoster(assignment, filterClass) {
      if (!assignment) return { rows: [], summary: { total: 0, submitted: 0, onTime: 0, late: 0, missing: 0, avgAcc: 0 } };
      const students = mem.adminData.students || [];
      const records = (mem.adminData.records || []).filter((r) => r && r.assignmentId === assignment.id);
      const clsFilter = normalizeStr(filterClass || 'ALL').toUpperCase();

      const targetStudents = students.filter((s) => {
        const sCls = normalizeStr(s.className).toUpperCase();
        if (clsFilter && clsFilter !== 'ALL' && sCls !== clsFilter) return false;
        if (assignment.targetType === 'all') return true;
        if (assignment.targetType === 'class') return (assignment.targetClasses || []).includes(sCls);
        if (assignment.targetType === 'student') {
          const sKey = this.getStudentKey(s);
          return (assignment.targetStudentIds || []).includes(s.id) || (assignment.targetStudentIds || []).includes(sKey);
        }
        return false;
      }).sort((a, b) => {
        const cCmp = String(a.className || '').localeCompare(String(b.className || ''), 'en');
        if (cCmp !== 0) return cCmp;
        return (parseInt(a.classNo, 10) || 999) - (parseInt(b.classNo, 10) || 999);
      });

      const toHkDate = (iso) => {
        if (!iso) return '';
        if (QXF.Honors && QXF.Honors.getHkDateStr) return QXF.Honors.getHkDateStr(iso);
        return String(iso).slice(0, 10);
      };

      let submitted = 0;
      let onTime = 0;
      let late = 0;
      let missing = 0;
      let accSum = 0;

      const rows = targetStudents.map((s) => {
        const sKey = this.getStudentKey(s);
        const myRecs = records
          .filter((r) => (s.id && r.studentId === s.id) || this.getStudentKey(r) === sKey)
          .sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp));

        if (!myRecs.length) {
          missing += 1;
          return {
            student: s,
            status: 'missing',
            statusLabel: '未完成',
            attempts: 0,
            score: null,
            maxScore: null,
            accuracy: null,
            durationSec: null,
            submittedAt: ''
          };
        }

        submitted += 1;
        let chosen = myRecs[0];
        if (assignment.scoringRule !== 'first') {
          myRecs.forEach((r) => {
            if (Number(r.score || 0) > Number(chosen.score || 0) || (Number(r.score || 0) === Number(chosen.score || 0) && Number(r.accuracy || 0) > Number(chosen.accuracy || 0))) {
              chosen = r;
            }
          });
        }
        const firstDate = toHkDate(myRecs[0].timestamp);
        const isLate = Boolean(assignment.dueDate && firstDate && firstDate > assignment.dueDate);
        if (isLate) late += 1;
        else onTime += 1;
        accSum += Number(chosen.accuracy || 0);

        return {
          student: s,
          status: isLate ? 'late' : 'on_time',
          statusLabel: isLate ? '逾期完成' : '準時完成',
          attempts: myRecs.length,
          score: chosen.score,
          maxScore: chosen.maxScore,
          accuracy: chosen.accuracy,
          durationSec: chosen.durationSec,
          submittedAt: chosen.timestamp,
          recordId: chosen.id
        };
      });

      return {
        rows,
        summary: {
          total: targetStudents.length,
          submitted,
          onTime,
          late,
          missing,
          avgAcc: submitted ? Math.round(accSum / submitted) : 0
        }
      };
    },

    exportAssignmentCsv(assignment, rosterRows) {
      const header = ['試卷名稱', '篇章範圍', '測驗模式', '截止日期', '就讀年份', '班別', '班號', '學生全名', '完成狀態', '作答次數', '採計得分', '滿分', '準確率(%)', '用時(秒)', '提交時間'];
      const rows = (rosterRows || []).map((row) => [
        assignment.title || '',
        assignment.passageTitle || '',
        assignment.modeTitle || '',
        assignment.dueDate || '',
        row.student.year || '',
        row.student.className || '',
        row.student.classNo || '',
        row.student.fullName || '',
        row.statusLabel || '',
        row.attempts || 0,
        row.score !== null && row.score !== undefined ? row.score : '',
        row.maxScore !== null && row.maxScore !== undefined ? row.maxScore : '',
        row.accuracy !== null && row.accuracy !== undefined ? row.accuracy : '',
        row.durationSec !== null && row.durationSec !== undefined ? row.durationSec : '',
        row.submittedAt ? new Date(row.submittedAt).toLocaleString('zh-HK') : ''
      ]);
      const csv = [header, ...rows]
        .map((r) => r.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(','))
        .join('\r\n');
      return '\uFEFF' + csv;
    },

    // ---- 老師／超級管理員專屬：實名「龍門金榜＆爭霸」計算（直接基於已授權的實名名單與紀錄，絕不影響公開匿名榜） ----
    getRecordsForStudent(studentObj) {
      if (!studentObj) return [];
      const stuId = normalizeStr(studentObj.id);
      const stuKey = this.getStudentKey(studentObj);
      return (mem.adminData.records || [])
        .filter((r) => {
          if (!r || r.role === 'guest') return false;
          if (stuId && normalizeStr(r.studentId) === stuId) return true;
          return this.getStudentKey(r) === stuKey;
        })
        .sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
    },

    computeTeacherLeaderboards(classFilter) {
      const students = mem.adminData.students || [];
      const records = (mem.adminData.records || []).filter((r) => r && r.role !== 'guest');
      const clsFilter = normalizeStr(classFilter).toUpperCase();
      const filterByClass = clsFilter && clsFilter !== 'ALL';

      const stuById = {};
      const stuByKey = {};
      students.forEach((s) => {
        if (s.id) stuById[s.id] = s;
        stuByKey[this.getStudentKey(s)] = s;
      });

      const allByKey = {};
      records.forEach((r) => {
        const s = (r.studentId && stuById[r.studentId]) || stuByKey[this.getStudentKey(r)] || null;
        const rawKey = s ? this.getStudentKey(s) : this.getStudentKey(r);
        if (!allByKey[rawKey]) {
          allByKey[rawKey] = {
            studentKey: rawKey,
            studentId: (s && s.id) || r.studentId || '',
            year: (s && s.year) || normalizeYear(r.year),
            className: ((s && s.className) || normalizeStr(r.className)).toUpperCase() || '-',
            classNo: normalizeClassNo((s && s.classNo) || r.classNo) || '-',
            fullName: normalizeStr((s && s.fullName) || r.fullName) || '同學',
            nickname: normalizeStr(s && s.nickname),
            records: []
          };
        }
        allByKey[rawKey].records.push(r);
      });

      const toHkDate = QXF.Honors ? QXF.Honors.getHkDateStr : (x) => new Date(x || Date.now()).toISOString().slice(0, 10);
      const weekStart = QXF.Honors ? QXF.Honors.getHkWeekStartStr() : toHkDate();

      Object.keys(allByKey).forEach((k) => {
        const entry = allByKey[k];
        entry.fullXp = entry.records.reduce((sum, r) => sum + Number(r.pointsEarned || 0), 0);
        const rk = this.getRankInfo(entry.fullXp).current;
        entry.rankTitle = rk.title;
        entry.rankIcon = rk.icon;
        entry.streak = QXF.Honors
          ? QXF.Honors.computeStreak(entry.records)
          : { currentStreak: 0, bestStreak: 0, activeDays: 0, activeToday: false };
        entry.improvement = QXF.Honors
          ? QXF.Honors.computeImprovement(entry.records)
          : { hasImprovement: false, bestDelta: 0 };
      });

      const matchesClass = (entry) => (filterByClass ? entry.className === clsFilter : !isVipClass(entry.className));

      const buildScopeList = (scope) => {
        const rows = [];
        Object.keys(allByKey).forEach((k) => {
          const entry = allByKey[k];
          if (!matchesClass(entry)) return;
          const filtered = entry.records.filter((r) => {
            if (scope === 'all') return true;
            if (scope === 'weekly') return toHkDate(r.timestamp) >= weekStart;
            if (scope === 'blitz') return r.modeId === 'blitz-60' && r.qualified !== false && !r.suspicious;
            if (scope === 'exam') return r.modeId === 'cross-exam' || r.modeId === 'comprehensive';
            return r.passageId === scope;
          });
          if (!filtered.length) return;

          let totalPoints = 0;
          let accSum = 0;
          let bestPct = 0;
          let bestTime = Infinity;
          let bestBlitzScore = 0;
          let bestExamAcc = 0;
          let bestStreak = 0;

          filtered.forEach((r) => {
            totalPoints += Number(r.pointsEarned || 0);
            const a = Number(r.accuracy || 0);
            accSum += a;
            if (a > bestPct) bestPct = a;
            const d = Number(r.durationSec || 0);
            if (d > 0 && d < bestTime) bestTime = d;
            if (r.modeId === 'blitz-60' && Number(r.score || 0) > bestBlitzScore) {
              bestBlitzScore = Number(r.score || 0);
            }
            if ((r.modeId === 'cross-exam' || r.modeId === 'comprehensive') && a > bestExamAcc) {
              bestExamAcc = a;
            }
            const m = String(r.modeTitle || '').match(/最高\s*(\d+)\s*連勝/);
            if (m && Number(m[1]) > bestStreak) bestStreak = Number(m[1]);
          });

          rows.push({
            studentId: entry.studentId,
            studentKey: entry.studentKey,
            fullName: entry.fullName,
            nickname: entry.nickname,
            className: entry.className,
            classNo: entry.classNo,
            year: entry.year,
            totalPoints,
            avgAcc: Math.round(accSum / filtered.length),
            bestPct: Math.round(bestPct),
            attempts: filtered.length,
            bestTimeSec: Number.isFinite(bestTime) ? bestTime : 0,
            bestBlitzScore,
            bestExamAcc: Math.round(bestExamAcc),
            bestStreak,
            currentStreak: entry.streak.currentStreak,
            rankIcon: entry.rankIcon,
            rankTitle: entry.rankTitle
          });
        });

        if (scope === 'blitz') {
          rows.sort((a, b) => b.bestBlitzScore - a.bestBlitzScore || b.avgAcc - a.avgAcc || b.totalPoints - a.totalPoints);
        } else if (scope === 'exam') {
          rows.sort((a, b) => b.bestExamAcc - a.bestExamAcc || b.totalPoints - a.totalPoints);
        } else {
          rows.sort((a, b) => b.totalPoints - a.totalPoints || b.avgAcc - a.avgAcc || a.bestTimeSec - b.bestTimeSec);
        }
        return rows;
      };

      const improvement = [];
      Object.keys(allByKey).forEach((k) => {
        const entry = allByKey[k];
        if (!matchesClass(entry)) return;
        if (!entry.improvement || !entry.improvement.hasImprovement || !entry.improvement.bestDelta) return;
        improvement.push({
          studentId: entry.studentId,
          studentKey: entry.studentKey,
          fullName: entry.fullName,
          nickname: entry.nickname,
          className: entry.className,
          classNo: entry.classNo,
          delta: Math.round(entry.improvement.bestDelta),
          baselineAcc: Math.round(entry.improvement.baselineAcc),
          bestAcc: Math.round(entry.improvement.bestAcc),
          passageTitle: entry.improvement.passageTitle,
          attemptsOnPassage: entry.improvement.attemptsOnPassage,
          totalAttempts: entry.records.length,
          rankIcon: entry.rankIcon,
          rankTitle: entry.rankTitle
        });
      });
      improvement.sort((a, b) => b.delta - a.delta || b.bestAcc - a.bestAcc || b.totalAttempts - a.totalAttempts);

      const streak = [];
      Object.keys(allByKey).forEach((k) => {
        const entry = allByKey[k];
        if (!matchesClass(entry)) return;
        if (!entry.streak.activeDays) return;
        streak.push({
          studentId: entry.studentId,
          studentKey: entry.studentKey,
          fullName: entry.fullName,
          nickname: entry.nickname,
          className: entry.className,
          classNo: entry.classNo,
          currentStreak: entry.streak.currentStreak,
          bestStreak: entry.streak.bestStreak,
          activeDays: entry.streak.activeDays,
          activeToday: entry.streak.activeToday,
          totalXp: entry.fullXp,
          rankIcon: entry.rankIcon,
          rankTitle: entry.rankTitle
        });
      });
      streak.sort((a, b) => b.currentStreak - a.currentStreak || b.bestStreak - a.bestStreak || b.activeDays - a.activeDays || b.totalXp - a.totalXp);

      // 班際爭霸（比較本校及協作學校班別，預設排除 VIP 親友班）
      const classMap = {};
      Object.keys(allByKey).forEach((k) => {
        const entry = allByKey[k];
        const cls = entry.className || '未分班';
        if (isVipClass(cls)) return;
        if (!classMap[cls]) {
          classMap[cls] = {
            className: cls,
            totalXp: 0,
            activeStudents: 0,
            attempts: 0,
            accSum: 0,
            topStudent: { name: '-', classNo: '', studentId: '', xp: -1 }
          };
        }
        const c = classMap[cls];
        c.totalXp += entry.fullXp;
        c.activeStudents += 1;
        c.attempts += entry.records.length;
        entry.records.forEach((r) => { c.accSum += Number(r.accuracy || 0); });
        if (entry.fullXp >= c.topStudent.xp) {
          c.topStudent = { name: entry.fullName, classNo: entry.classNo, studentId: entry.studentId, xp: entry.fullXp };
        }
      });
      const classRankings = Object.keys(classMap)
        .map((cls) => {
          const c = classMap[cls];
          return {
            className: c.className,
            totalXp: c.totalXp,
            activeStudents: c.activeStudents,
            attempts: c.attempts,
            avgAccuracy: c.attempts ? Math.round(c.accSum / c.attempts) : 0,
            topStudent: c.topStudent
          };
        })
        .sort((a, b) => b.totalXp - a.totalXp || b.avgAccuracy - a.avgAccuracy);

      return {
        weekStart,
        scopes: {
          all: buildScopeList('all'),
          weekly: buildScopeList('weekly'),
          blitz: buildScopeList('blitz'),
          exam: buildScopeList('exam'),
          yueyang: buildScopeList('yueyang'),
          lunyu: buildScopeList('lunyu'),
          quanxue: buildScopeList('quanxue'),
          xiaoyao: buildScopeList('xiaoyao'),
          lianpo: buildScopeList('lianpo'),
          chushi: buildScopeList('chushi'),
          shishuo: buildScopeList('shishuo'),
          xishan: buildScopeList('xishan'),
          liuguo: buildScopeList('liuguo'),
          tangshi: buildScopeList('tangshi'),
          cisan: buildScopeList('cisan'),
          yuwo: buildScopeList('yuwo')
        },
        improvement,
        streak,
        classRankings
      };
    },

    // ---- 老師／超級管理員專屬：學生「榮譽狀＆專屬徽章」實名獲取狀況總覽 ----
    computeTeacherHonorsOverview(opts) {
      const options = opts || {};
      const clsFilter = normalizeStr(options.className).toUpperCase();
      const stuIdFilter = normalizeStr(options.studentId);
      const certFilter = normalizeStr(options.certId);
      const statusFilter = normalizeStr(options.status || 'ALL');
      const keyword = normalizeStr(options.keyword).toLowerCase();

      const roster = mem.adminData.students || [];
      const records = (mem.adminData.records || []).filter((r) => r && r.role !== 'guest');

      const stuMap = new Map();
      const idToKey = new Map();

      roster.forEach((s) => {
        const key = this.getStudentKey(s);
        const item = {
          id: s.id || key,
          studentKey: key,
          year: normalizeYear(s.year),
          className: normalizeStr(s.className).toUpperCase() || '-',
          classNo: normalizeClassNo(s.classNo) || '-',
          fullName: normalizeStr(s.fullName) || '同學',
          nickname: normalizeStr(s.nickname),
          email: normalizeStr(s.email),
          records: []
        };
        stuMap.set(key, item);
        if (s.id) idToKey.set(s.id, key);
      });

      records.forEach((r) => {
        let key = r.studentId && idToKey.get(r.studentId);
        if (!key) {
          const rk = this.getStudentKey(r);
          if (stuMap.has(rk)) {
            key = rk;
          } else {
            key = rk;
            const fallback = {
              id: r.studentId || rk,
              studentKey: rk,
              year: normalizeYear(r.year),
              className: normalizeStr(r.className).toUpperCase() || '-',
              classNo: normalizeClassNo(r.classNo) || '-',
              fullName: normalizeStr(r.fullName) || '同學',
              nickname: '',
              email: '',
              records: []
            };
            stuMap.set(rk, fallback);
            if (r.studentId) idToKey.set(r.studentId, rk);
          }
        }
        stuMap.get(key).records.push(r);
      });

      const certTemplates = (QXF.Honors && QXF.Honors.CERTIFICATES) || [];
      const badgeTemplates = (QXF.Honors && QXF.Honors.BADGES) || [];

      const evaluatedAll = Array.from(stuMap.values()).map((s) => {
        const honors = QXF.Honors
          ? QXF.Honors.evaluateHonors(s.records, { clearedMistakesAll: this.hasClearedAllMistakes(s.studentKey) })
          : { metrics: { xp: 0, attempts: s.records.length, currentStreak: 0, bestStreak: 0, bestPct: 0, bestByPassage: {} }, badges: [], unlockedBadges: [], certificates: [], unlockedCertificates: [] };
        const rankInfo = this.getRankInfo(honors.metrics.xp);
        return {
          id: s.id,
          studentKey: s.studentKey,
          year: s.year,
          className: s.className,
          classNo: s.classNo,
          fullName: s.fullName,
          nickname: s.nickname,
          xp: honors.metrics.xp,
          attempts: honors.metrics.attempts,
          rankInfo,
          honors,
          unlockedCertCount: honors.unlockedCertificates.length,
          unlockedBadgeCount: honors.unlockedBadges.length
        };
      });

      // 先依班別／特定學生／關鍵字過濾（供榮譽狀分佈統計使用）
      const scopeFiltered = evaluatedAll.filter((item) => {
        if (clsFilter && clsFilter !== 'ALL' && item.className !== clsFilter) return false;
        if (stuIdFilter && stuIdFilter !== 'ALL' && item.id !== stuIdFilter && item.studentKey !== stuIdFilter) return false;
        if (keyword) {
          const hay = `${item.className} ${item.classNo} ${item.fullName} ${item.nickname}`.toLowerCase();
          if (!hay.includes(keyword)) return false;
        }
        return true;
      });

      const certCounts = {};
      certTemplates.forEach((c) => { certCounts[c.id] = 0; });
      const badgeCounts = {};
      badgeTemplates.forEach((b) => { badgeCounts[b.id] = 0; });

      let totalUnlockedCerts = 0;
      let totalUnlockedBadges = 0;
      let earnedStudentsCount = 0;
      let topStar = null;

      scopeFiltered.forEach((item) => {
        totalUnlockedCerts += item.unlockedCertCount;
        totalUnlockedBadges += item.unlockedBadgeCount;
        if (item.unlockedCertCount > 0 || item.unlockedBadgeCount > 0) earnedStudentsCount += 1;
        item.honors.unlockedCertificates.forEach((c) => { certCounts[c.id] = (certCounts[c.id] || 0) + 1; });
        item.honors.unlockedBadges.forEach((b) => { badgeCounts[b.id] = (badgeCounts[b.id] || 0) + 1; });
        if (!topStar || item.unlockedBadgeCount > topStar.unlockedBadgeCount || (item.unlockedBadgeCount === topStar.unlockedBadgeCount && item.xp > topStar.xp)) {
          if (item.attempts > 0) topStar = item;
        }
      });

      // 再依狀態及指定榮譽狀過濾列表
      const items = scopeFiltered
        .filter((item) => {
          if (statusFilter === 'earned' && item.unlockedCertCount === 0 && item.unlockedBadgeCount === 0) return false;
          if (statusFilter === 'cert-only' && item.unlockedCertCount === 0) return false;
          if (statusFilter === 'inactive' && item.attempts > 0) return false;
          if (certFilter && certFilter !== 'ALL') {
            const hasCert = item.honors.unlockedCertificates.some((c) => c.id === certFilter);
            if (!hasCert) return false;
          }
          return true;
        })
        .sort((a, b) => {
          if (b.unlockedCertCount !== a.unlockedCertCount) return b.unlockedCertCount - a.unlockedCertCount;
          if (b.unlockedBadgeCount !== a.unlockedBadgeCount) return b.unlockedBadgeCount - a.unlockedBadgeCount;
          if (b.xp !== a.xp) return b.xp - a.xp;
          if (a.className !== b.className) return a.className.localeCompare(b.className);
          return (parseInt(a.classNo, 10) || 999) - (parseInt(b.classNo, 10) || 999);
        });

      return {
        items,
        scopeCount: scopeFiltered.length,
        earnedStudentsCount,
        totalUnlockedCerts,
        totalUnlockedBadges,
        topStar,
        certSummary: certTemplates.map((c) => Object.assign({}, c, { earnedCount: certCounts[c.id] || 0 })),
        badgeSummary: badgeTemplates.map((b) => Object.assign({}, b, { earnedCount: badgeCounts[b.id] || 0 }))
      };
    },

    getAdminLastSyncedAt() {
      return Number(mem.adminLastSyncedAt || 0);
    },

    async refreshAdminData() {
      if (!this.isTokenValid()) return { ok: false, error: '登入階段已過期，請重新登入。' };
      const res = await apiPost('adminBootstrap', {});
      if (res && res.ok) {
        mem.adminData = {
          students: Array.isArray(res.students) ? res.students : [],
          teachers: Array.isArray(res.teachers) ? res.teachers : [],
          records: Array.isArray(res.records) ? res.records : [],
          assignments: Array.isArray(res.assignments) ? res.assignments : [],
          guestPassConfig: res.guestPassConfig || (mem.adminData && mem.adminData.guestPassConfig) || { studentCode: '', studentExpiresAt: '', teacherCode: '', teacherExpiresAt: '' }
        };
        mem.adminLastSyncedAt = Date.now();
        this.fetchPublicLeaderboards();
        return {
          ok: true,
          syncedAt: mem.adminLastSyncedAt,
          count: {
            students: mem.adminData.students.length,
            teachers: mem.adminData.teachers.length,
            records: mem.adminData.records.length,
            assignments: mem.adminData.assignments.length
          }
        };
      }
      return res || { ok: false, error: '無法載入後台資料。' };
    },

    async clearStudentNickname(studentId) {
      const res = await apiPost('clearNickname', { studentId });
      if (res && res.ok) {
        const stu = mem.adminData.students.find((s) => s.id === studentId);
        if (stu) stu.nickname = '';
        this.fetchPublicLeaderboards();
      }
      return res;
    },

    async deleteRecord(recordId) {
      const res = await apiPost('deleteRecord', { recordId });
      if (res && res.ok) {
        mem.adminData.records = mem.adminData.records.filter((r) => r.id !== recordId);
        this.fetchPublicLeaderboards();
      }
      return res;
    },

    async upsertStudent(studentInput) {
      const fullName = normalizeStr(studentInput.fullName);
      const email = normalizeStr(studentInput.email).toLowerCase();
      const className = normalizeStr(studentInput.className).toUpperCase();
      const classNo = normalizeClassNo(studentInput.classNo);
      const year = normalizeYear(studentInput.year || '2026-2027');
      if (!fullName) return { ok: false, error: '請輸入學生全名' };
      if (!email && (!className || !classNo)) {
        return { ok: false, error: '請填寫（就讀年份、班別、班號）或學生電郵地址' };
      }
      const res = await apiPost('upsertStudent', {
        id: studentInput.id || '',
        year,
        className,
        classNo,
        fullName,
        email
      });
      if (res && res.ok && res.student) {
        const idx = mem.adminData.students.findIndex((s) => s.id === res.student.id);
        if (idx >= 0) mem.adminData.students[idx] = res.student;
        else mem.adminData.students.push(res.student);
      }
      return res;
    },

    async bulkImportStudents(rawText, defaultYear) {
      const lines = String(rawText || '')
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);
      let added = 0;
      for (let i = 0; i < lines.length; i++) {
        const cols = lines[i].split(/\t|,|，/).map((c) => c.trim());
        if (cols.length < 2) continue;
        if (/姓名|name/i.test(cols.join(' '))) continue;

        let year = defaultYear || '2026-2027';
        let className = '';
        let classNo = '';
        let fullName = '';
        let email = '';

        if (cols.length >= 4 && /^(\d{4}|\d{2}-\d{2})/.test(cols[0])) {
          [year, className, classNo, fullName, email = ''] = cols;
          year = normalizeYear(year);
        } else if (cols.length >= 3 && /^(?:[A-Za-z]{2,5})?[1-6][A-Za-z]$/.test(cols[0])) {
          [className, classNo, fullName, email = ''] = cols;
        } else if (cols.length === 2) {
          if (cols[0].includes('@')) { email = cols[0]; fullName = cols[1]; }
          else { fullName = cols[0]; email = cols[1]; }
        } else {
          fullName = cols[0];
          email = cols.find((c) => c.includes('@')) || '';
        }

        if (fullName) {
          const res = await this.upsertStudent({ year, className, classNo, fullName, email });
          if (res && res.ok) added += 1;
        }
      }
      return added;
    },

    async deleteStudent(id) {
      const res = await apiPost('deleteStudent', { id });
      if (res && res.ok) {
        mem.adminData.students = mem.adminData.students.filter((s) => s.id !== id);
      }
      return res;
    },

    async upsertTeacher(name, email) {
      const cleanName = normalizeStr(name);
      const cleanEmail = normalizeStr(email).toLowerCase();
      if (!cleanName || !cleanEmail || !cleanEmail.includes('@')) {
        return { ok: false, error: '請輸入有效的老師姓名與電郵地址' };
      }
      const res = await apiPost('upsertTeacher', { name: cleanName, email: cleanEmail });
      if (res && res.ok && res.teacher) {
        const idx = mem.adminData.teachers.findIndex((t) => t.id === res.teacher.id);
        if (idx >= 0) mem.adminData.teachers[idx] = res.teacher;
        else mem.adminData.teachers.push(res.teacher);
      }
      return res;
    },

    async deleteTeacher(id) {
      const res = await apiPost('deleteTeacher', { id });
      if (res && res.ok) {
        mem.adminData.teachers = mem.adminData.teachers.filter((t) => t.id !== id);
      }
      return res;
    },

    async backupTxtToGoogleDrive(records) {
      const content = this.exportRecordsTxt(records);
      const filename = `強攻十二篇_雲端報告_${new Date().toISOString().slice(0, 10)}.txt`;
      const res = await apiPost('backupToDriveFile', { filename, content });
      if (res && res.ok) return { ok: true, filename: res.filename || filename };
      return res || { ok: false, error: '備份失敗。' };
    },

    // ---- 個人介面偏好（非敏感本機設定） ----
    getEquippedBadgeId(key) {
      if (!key) return '';
      const st = getStore();
      return (st.prefs && st.prefs.equippedBadges && st.prefs.equippedBadges[key]) || '';
    },

    setEquippedBadgeId(key, badgeId) {
      if (!key) return;
      const st = getStore();
      st.prefs.equippedBadges = st.prefs.equippedBadges || {};
      if (badgeId) st.prefs.equippedBadges[key] = badgeId;
      else delete st.prefs.equippedBadges[key];
      saveStore(st);
    },

    getCertNickname(key) {
      if (!key) return '';
      const st = getStore();
      return (st.prefs && st.prefs.certNicknames && st.prefs.certNicknames[key]) || '';
    },

    setCertNickname(key, name) {
      if (!key) return;
      const st = getStore();
      st.prefs.certNicknames = st.prefs.certNicknames || {};
      const cleaned = normalizeStr(name).slice(0, 20);
      if (cleaned) st.prefs.certNicknames[key] = cleaned;
      else delete st.prefs.certNicknames[key];
      saveStore(st);
    },

    getCertHideClassNo(key) {
      if (!key) return true;
      const st = getStore();
      if (st.prefs && st.prefs.certHideClassNo && typeof st.prefs.certHideClassNo[key] === 'boolean') {
        return st.prefs.certHideClassNo[key];
      }
      return true;
    },

    setCertHideClassNo(key, hide) {
      if (!key) return;
      const st = getStore();
      st.prefs.certHideClassNo = st.prefs.certHideClassNo || {};
      st.prefs.certHideClassNo[key] = Boolean(hide);
      saveStore(st);
    },

    getMistakes(user) {
      const key = this.getUserBucketKey(user);
      const st = getStore();
      const map = (st.prefs && st.prefs.mistakesByUser && st.prefs.mistakesByUser[key]) || {};
      return Object.values(map).sort((a, b) => new Date(b.updatedAt || 0) - new Date(a.updatedAt || 0));
    },

    recordMistake(user, item) {
      if (!item || !item.qId || !item.passageId) return;
      const key = this.getUserBucketKey(user);
      const st = getStore();
      st.prefs.mistakesByUser = st.prefs.mistakesByUser || {};
      st.prefs.mistakesByUser[key] = st.prefs.mistakesByUser[key] || {};
      const existing = st.prefs.mistakesByUser[key][item.qId];
      st.prefs.mistakesByUser[key][item.qId] = {
        qId: item.qId,
        passageId: item.passageId,
        passageTitle: item.passageTitle || '',
        modeId: item.modeId || '',
        modeTitle: item.modeTitle || '',
        prompt: item.prompt || '',
        wrongCount: (existing ? Number(existing.wrongCount || 0) : 0) + 1,
        lastStudentDisplay: item.lastStudentDisplay || '',
        modelDisplay: item.modelDisplay || '',
        updatedAt: new Date().toISOString()
      };
      saveStore(st);
    },

    resolveMistake(user, qId) {
      if (!qId) return { remaining: 0, justClearedAll: false };
      const key = this.getUserBucketKey(user);
      const st = getStore();
      st.prefs.mistakesByUser = st.prefs.mistakesByUser || {};
      const bucket = st.prefs.mistakesByUser[key] || {};
      const hadIt = Boolean(bucket[qId]);
      if (hadIt) delete bucket[qId];
      const remaining = Object.keys(bucket).length;
      let justClearedAll = false;
      if (hadIt && remaining === 0) {
        st.prefs.clearedMistakeUsers = st.prefs.clearedMistakeUsers || {};
        st.prefs.clearedMistakeUsers[key] = true;
        justClearedAll = true;
      }
      saveStore(st);
      return { remaining, justClearedAll };
    },

    hasClearedAllMistakes(userOrKey) {
      const key = typeof userOrKey === 'string' ? userOrKey : this.getUserBucketKey(userOrKey);
      const st = getStore();
      return Boolean(st.prefs && st.prefs.clearedMistakeUsers && st.prefs.clearedMistakeUsers[key]);
    },

    // ---- 大池抽小量：已做過題目追蹤（優先抽出未做過與曾答錯題目） ----
    getQuizDrawMode() {
      const st = getStore();
      return (st.prefs && st.prefs.quizDrawMode) || 'smart';
    },

    setQuizDrawMode(mode) {
      const st = getStore();
      st.prefs.quizDrawMode = mode === 'all' ? 'all' : 'smart';
      saveStore(st);
    },

    getSeenQuestionIds(user) {
      const key = this.getUserBucketKey(user);
      const st = getStore();
      const arr = (st.prefs && st.prefs.seenQuestionsByUser && st.prefs.seenQuestionsByUser[key]) || [];
      return new Set(Array.isArray(arr) ? arr : []);
    },

    markQuestionsSeen(user, qIds) {
      if (!Array.isArray(qIds) || !qIds.length) return;
      const key = this.getUserBucketKey(user);
      const st = getStore();
      st.prefs.seenQuestionsByUser = st.prefs.seenQuestionsByUser || {};
      const existing = Array.isArray(st.prefs.seenQuestionsByUser[key]) ? st.prefs.seenQuestionsByUser[key] : [];
      const merged = existing.filter((id) => !qIds.includes(id)).concat(qIds.filter(Boolean));
      st.prefs.seenQuestionsByUser[key] = merged.slice(-400);
      saveStore(st);
    },

    // 依「錯題優先 ➔ 未做過新題優先 ➔ 已做過題目」由大池抽取指定題數
    selectSmartQuestions(user, rawList, limit) {
      const list = Array.isArray(rawList) ? rawList.slice() : [];
      if (!list.length) return [];
      const cap = limit && limit > 0 ? Math.min(limit, list.length) : list.length;

      const shuffle = (arr) => {
        const c = arr.slice();
        for (let i = c.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          const t = c[i]; c[i] = c[j]; c[j] = t;
        }
        return c;
      };

      const mistakeIds = new Set(this.getMistakes(user).map((m) => m.qId));
      const seenIds = this.getSeenQuestionIds(user);

      const tierMistake = [];
      const tierUnseen = [];
      const tierSeen = [];

      list.forEach((q) => {
        const id = q && q.id;
        if (id && mistakeIds.has(id)) tierMistake.push(q);
        else if (!id || !seenIds.has(id)) tierUnseen.push(q);
        else tierSeen.push(q);
      });

      const picked = []
        .concat(shuffle(tierMistake))
        .concat(shuffle(tierUnseen))
        .concat(shuffle(tierSeen))
        .slice(0, cap);

      return shuffle(picked);
    },

    // ---- 互動翻卡（字詞／內容）：個人「已熟記」標記 ----
    getMasteredCards(user, passageId) {
      const key = `${this.getUserBucketKey(user)}::${passageId || ''}`;
      const st = getStore();
      const arr = (st.prefs && st.prefs.masteredCardsByUser && st.prefs.masteredCardsByUser[key]) || [];
      return new Set(Array.isArray(arr) ? arr : []);
    },

    toggleMasteredCard(user, passageId, cardId) {
      if (!passageId || !cardId) return false;
      const key = `${this.getUserBucketKey(user)}::${passageId}`;
      const st = getStore();
      st.prefs.masteredCardsByUser = st.prefs.masteredCardsByUser || {};
      const arr = Array.isArray(st.prefs.masteredCardsByUser[key]) ? st.prefs.masteredCardsByUser[key] : [];
      const idx = arr.indexOf(cardId);
      let isMastered;
      if (idx >= 0) {
        arr.splice(idx, 1);
        isMastered = false;
      } else {
        arr.push(cardId);
        isMastered = true;
      }
      st.prefs.masteredCardsByUser[key] = arr;
      saveStore(st);
      return isMastered;
    },

    getRankInfo(xp) {
      const ranks = QXF.CONFIG.RANKS || [];
      const totalXp = Math.max(0, Number(xp || 0));
      let current = ranks[0] || { title: '青衿書生', icon: '🌱', minXp: 0, desc: '' };
      let next = null;
      for (let i = 0; i < ranks.length; i++) {
        if (totalXp >= ranks[i].minXp) {
          current = ranks[i];
          next = ranks[i + 1] || null;
        }
      }
      const progressPct = next
        ? Math.min(100, Math.max(0, Math.round(((totalXp - current.minXp) / Math.max(1, next.minXp - current.minXp)) * 100)))
        : 100;
      return { current, next, progressPct, totalXp };
    },

    computeBadges(studentRecords, studentKey) {
      const recs = Array.isArray(studentRecords) ? studentRecords : [];
      if (QXF.Honors) {
        return QXF.Honors.evaluateHonors(recs, {
          clearedMistakesAll: studentKey ? this.hasClearedAllMistakes(studentKey) : false
        }).badges;
      }
      return (QXF.CONFIG.BADGES || []).map((b) => Object.assign({}, b, { unlocked: false }));
    },

    exportRecordsCsv(records) {
      const header = ['日期時間', '就讀年份', '班別', '班號', '學生姓名', '身份', '篇章', '練習模式', '得分', '滿分', '準確率(%)', '用時(秒)', '積分', '異常標記', '異常原因'];
      const rows = (records || this.getRecords()).map((r) => [
        new Date(r.timestamp).toLocaleString('zh-HK'),
        r.year || '',
        r.className || '',
        r.classNo || '',
        r.fullName || '',
        r.role === 'guest' ? '訪客' : '學生',
        r.passageTitle || r.passageId,
        r.modeTitle || r.modeId,
        r.score,
        r.maxScore,
        r.accuracy,
        r.durationSec || 0,
        r.pointsEarned || 0,
        r.suspicious ? '疑異常' : '正常',
        r.suspiciousReason || ''
      ]);
      const csv = [header, ...rows]
        .map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(','))
        .join('\r\n');
      return '\uFEFF' + csv;
    },

    exportRecordsTxt(records) {
      const list = records || this.getRecords();
      const lines = [
        '==================================================',
        '  強心法 之 強攻十二篇 — 學生溫習表現及成績報告',
        `  匯出時間：${new Date().toLocaleString('zh-HK')}`,
        `  紀錄總數：${list.length} 筆`,
        '==================================================',
        ''
      ];
      list.forEach((r, idx) => {
        lines.push(
          `${idx + 1}. 【${r.year || '-'} ${r.className || '-'}(${r.classNo || '-'}) ${r.fullName || '訪客'}】${r.suspicious ? ' ⚠️[疑異常：' + (r.suspiciousReason || '作答異常') + ']' : ''}`,
          `   篇章：${r.passageTitle || r.passageId} ｜ 模式：${r.modeTitle || r.modeId}`,
          `   成績：${r.score} / ${r.maxScore} 分（準確率 ${r.accuracy}%）｜ 用時：${r.durationSec || 0} 秒 ｜ 積分：+${r.pointsEarned || 0}`,
          `   時間：${new Date(r.timestamp).toLocaleString('zh-HK')}`,
          ''
        );
      });
      return lines.join('\r\n');
    }
  };

  QXF.Storage = Storage;
})(window);
