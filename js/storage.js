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
        clearedMistakeUsers: {}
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
            clearedMistakeUsers: {}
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
    blitzTodayCount: 0,
    bankLoaded: false,
    publicMeta: {
      years: (QXF.CONFIG.DEFAULT_YEARS || []).slice(),
      classes: (QXF.CONFIG.DEFAULT_CLASSES || []).slice()
    },
    leaderboards: {
      weekStart: '',
      scopes: { all: [], weekly: [], blitz: [], exam: [], yueyang: [], lunyu: [], lianpo: [] },
      improvement: [],
      streak: [],
      classRankings: []
    },
    adminData: {
      students: [],
      teachers: [],
      records: []
    }
  };

  function normalizeStr(s) {
    return String(s === undefined || s === null ? '' : s).trim();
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
      mem.blitzTodayCount = 0;
      mem.bankLoaded = false;
      mem.adminData = { students: [], teachers: [], records: [] };
      // 還原為訪客示範題庫，從記憶體徹底移除完整題庫
      if (QXF.DEMO_DATA) {
        QXF.DATA = JSON.parse(JSON.stringify(QXF.DEMO_DATA));
      } else {
        QXF.DATA = {};
      }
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
          scopes: res.scopes || { all: [], weekly: [], blitz: [], exam: [], yueyang: [], lunyu: [], lianpo: [] },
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

    // ---- 載入完整題庫至記憶體（憑 6 小時 Token，絕不寫入 localStorage） ----
    async loadFullQuestionBank() {
      if (!this.isTokenValid()) return { ok: false, error: '尚未通過登入驗證。' };
      const res = await apiPost('getQuestionBank', {});
      if (res && res.ok && res.passages && Object.keys(res.passages).length > 0) {
        QXF.DATA = res.passages;
        mem.bankLoaded = true;
        return { ok: true, count: Object.keys(res.passages).length };
      }
      return { ok: false, error: (res && res.error) || '無法載入完整題庫，請重試。' };
    },

    // ---- 學生後端登入（附 10 分鐘 10 次頻率限制 + 6 小時 Token + 載入完整題庫） ----
    async studentLogin(year, className, classNo, pin) {
      const res = await apiPost('studentLogin', { year, className, classNo, pin });
      if (!res || !res.ok) return res || { ok: false, error: '登入失敗，請稍後再試。' };
      mem.token = res.token;
      mem.expiresAt = Number(res.expiresAt || (Date.now() + 21600 * 1000));
      mem.user = res.user;
      mem.myRecords = Array.isArray(res.myRecords) ? res.myRecords : [];
      mem.blitzTodayCount = Number(res.blitzTodayCount || 0);
      const bankRes = await this.loadFullQuestionBank();
      this.fetchPublicLeaderboards();
      return { ok: true, user: mem.user, bankLoaded: bankRes.ok, bankError: bankRes.error || '' };
    },

    async studentEmailLogin(email, pin) {
      const res = await apiPost('studentEmailLogin', { email, pin });
      if (!res || !res.ok) return res || { ok: false, error: '登入失敗，請稍後再試。' };
      mem.token = res.token;
      mem.expiresAt = Number(res.expiresAt || (Date.now() + 21600 * 1000));
      mem.user = res.user;
      mem.myRecords = Array.isArray(res.myRecords) ? res.myRecords : [];
      mem.blitzTodayCount = Number(res.blitzTodayCount || 0);
      const bankRes = await this.loadFullQuestionBank();
      this.fetchPublicLeaderboards();
      return { ok: true, user: mem.user, bankLoaded: bankRes.ok, bankError: bankRes.error || '' };
    },

    // ---- 老師後端登入（不暴露老師電郵清單） ----
    async teacherLogin(email) {
      const res = await apiPost('teacherLogin', { email });
      if (!res || !res.ok) return res || { ok: false, error: '老師登入失敗。' };
      mem.token = res.token;
      mem.expiresAt = Number(res.expiresAt || (Date.now() + 21600 * 1000));
      mem.user = res.user;
      await this.refreshAdminData();
      await this.loadFullQuestionBank();
      return { ok: true, user: mem.user };
    },

    // ---- 超級管理員強制後端密碼登入 ----
    async adminLogin(pin) {
      const res = await apiPost('adminLogin', { pin });
      if (!res || !res.ok) return res || { ok: false, error: '超級管理員登入失敗。' };
      mem.token = res.token;
      mem.expiresAt = Number(res.expiresAt || (Date.now() + 21600 * 1000));
      mem.user = res.user;
      await this.refreshAdminData();
      await this.loadFullQuestionBank();
      return { ok: true, user: mem.user };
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
      if (!rec || rec.role === 'guest') return { ok: false, guest: true };
      if (!this.isTokenValid()) return { ok: false, authExpired: true, error: '登入階段已逾時，請重新登入。' };
      const res = await apiPost('addRecord', rec);
      if (res && res.ok && res.record) {
        mem.myRecords.unshift(res.record);
        if (typeof res.blitzTodayCount === 'number') {
          mem.blitzTodayCount = res.blitzTodayCount;
        }
        this.fetchPublicLeaderboards();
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

    async refreshAdminData() {
      if (!this.isTokenValid()) return { ok: false, error: '登入階段已過期，請重新登入。' };
      const res = await apiPost('adminBootstrap', {});
      if (res && res.ok) {
        mem.adminData = {
          students: Array.isArray(res.students) ? res.students : [],
          teachers: Array.isArray(res.teachers) ? res.teachers : [],
          records: Array.isArray(res.records) ? res.records : []
        };
        return {
          ok: true,
          count: {
            students: mem.adminData.students.length,
            teachers: mem.adminData.teachers.length,
            records: mem.adminData.records.length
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
