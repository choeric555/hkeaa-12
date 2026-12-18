(function (global) {
  'use strict';

  const QXF = (global.QXF = global.QXF || {});
  const STORAGE_KEY = 'qxf_12_passages_db_v1';

  function loadDefaultDb() {
    return {
      students: JSON.parse(JSON.stringify(QXF.CONFIG.SEED_STUDENTS)),
      teachers: JSON.parse(JSON.stringify(QXF.CONFIG.SEED_TEACHERS)),
      records: JSON.parse(JSON.stringify(QXF.CONFIG.SEED_RECORDS)),
      settings: {
        showLockedPassages: true, // true: 顯示建構中；false: 暫不顯示
        syncEndpoint: QXF.CONFIG.DEFAULT_SYNC_ENDPOINT || '',
        superAdminPin: '' // 預設留空，按鍵直接進入管理後台；管理員可選設密碼
      },
      prefs: {
        equippedBadges: {},
        certNicknames: {},
        mistakesByUser: {},
        clearedMistakeUsers: {}
      }
    };
  }

  function getDb() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) {
        const init = loadDefaultDb();
        saveDb(init);
        return init;
      }
      const parsed = JSON.parse(raw);
      const students = Array.isArray(parsed.students) ? parsed.students : [];
      // 若本機仍保留舊版示範電郵（@school.edu.hk），自動升級為含 5 位數密碼格式的新示範電郵
      const seedEmailMap = {};
      (QXF.CONFIG.SEED_STUDENTS || []).forEach((s) => { seedEmailMap[s.id] = s.email; });
      let migrated = false;
      students.forEach((s) => {
        if (seedEmailMap[s.id] && /@school\.edu\.hk$/i.test(String(s.email || ''))) {
          s.email = seedEmailMap[s.id];
          migrated = true;
        }
      });
      const db = {
        students,
        teachers: Array.isArray(parsed.teachers) ? parsed.teachers : [],
        records: Array.isArray(parsed.records) ? parsed.records : [],
        settings: Object.assign(
          { showLockedPassages: true, syncEndpoint: QXF.CONFIG.DEFAULT_SYNC_ENDPOINT || '', superAdminPin: '' },
          parsed.settings || {},
          {
            syncEndpoint:
              (parsed.settings && parsed.settings.syncEndpoint) ||
              QXF.CONFIG.DEFAULT_SYNC_ENDPOINT ||
              ''
          }
        ),
        prefs: Object.assign(
          { equippedBadges: {}, certNicknames: {}, mistakesByUser: {}, clearedMistakeUsers: {} },
          parsed.prefs || {}
        )
      };
      if (migrated) saveDb(db);
      return db;
    } catch (e) {
      return loadDefaultDb();
    }
  }

  function saveDb(db) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
    } catch (e) {
      console.error('儲存資料失敗:', e);
    }
  }

  function normalizeStr(s) {
    return String(s || '').trim();
  }

  function normalizeYear(y) {
    const raw = normalizeStr(y);
    const shortMatch = raw.match(/^(\d{2})-(\d{2})$/);
    if (shortMatch) {
      return `20${shortMatch[1]}-20${shortMatch[2]}`;
    }
    return raw;
  }

  function normalizeClassNo(n) {
    const num = parseInt(String(n || '').trim(), 10);
    return Number.isNaN(num) ? normalizeStr(n) : String(num);
  }

  const Storage = {
    getDb,
    saveDb,

    getSettings() {
      return getDb().settings;
    },

    updateSettings(patch) {
      const db = getDb();
      db.settings = Object.assign({}, db.settings, patch);
      saveDb(db);
      return db.settings;
    },

    getStudents() {
      return getDb().students;
    },

    findStudentByClass(year, className, classNo) {
      const y = normalizeYear(year);
      const c = normalizeStr(className).toUpperCase();
      const n = normalizeClassNo(classNo);
      return getDb().students.find(
        (s) =>
          normalizeYear(s.year) === y &&
          normalizeStr(s.className).toUpperCase() === c &&
          normalizeClassNo(s.classNo) === n
      ) || null;
    },

    findStudentByEmail(email) {
      const em = normalizeStr(email).toLowerCase();
      if (!em) return null;
      return getDb().students.find((s) => normalizeStr(s.email).toLowerCase() === em) || null;
    },

    // 判斷是否為友人學校（WSC）學生
    isWscStudent(studentOrClass, maybeEmail) {
      if (typeof studentOrClass === 'object' && studentOrClass) {
        const cls = normalizeStr(studentOrClass.className).toUpperCase();
        const em = normalizeStr(studentOrClass.email).toLowerCase();
        return cls.startsWith('WSC') || em.endsWith('@wscss.edu.hk');
      }
      const clsStr = normalizeStr(studentOrClass).toUpperCase();
      const emStr = normalizeStr(maybeEmail || studentOrClass).toLowerCase();
      return clsStr.startsWith('WSC') || emStr.endsWith('@wscss.edu.hk') || /^s?\d{6}(@|$)/i.test(emStr);
    },

    // 判斷是否為友人學校（QOS）學生（S + 4位入學年份 + 4位編號，共8位數字）
    isQosStudent(studentOrClass, maybeEmail) {
      if (typeof studentOrClass === 'object' && studentOrClass) {
        const cls = normalizeStr(studentOrClass.className).toUpperCase();
        const em = normalizeStr(studentOrClass.email).toLowerCase();
        return cls.startsWith('QOS') || em.endsWith('@qos.edu.hk') || /^s?\d{8}@/i.test(em);
      }
      const clsStr = normalizeStr(studentOrClass).toUpperCase();
      const emStr = normalizeStr(maybeEmail || studentOrClass).toLowerCase();
      return clsStr.startsWith('QOS') || emStr.endsWith('@qos.edu.hk') || /^s?\d{8}(@|$)/i.test(emStr);
    },

    // 統一判斷所屬密碼規則：'wsc'（6位）| 'qos'（4位）| 'default'（本校5位）
    getStudentPinScheme(studentOrClass, maybeEmail) {
      if (this.isWscStudent(studentOrClass, maybeEmail)) return 'wsc';
      if (this.isQosStudent(studentOrClass, maybeEmail)) return 'qos';
      return 'default';
    },

    // 智能多校密碼擷取：
    // - WSC 學生（如 s231234@wsc.......）：取 @ 前全部 6 位數字 -> 231234
    // - QOS 學生（如 s20211234@qos.......）：取 4 位入學年份後的 4 位數字 -> 1234
    // - 本校學生（如 s202312345@hm……）：取 4 位入學年份後的 5 位數字 -> 12345
    extractStudentPin(email, className) {
      const em = normalizeStr(email);
      const localPart = em.split('@')[0] || '';
      const scheme = this.getStudentPinScheme(className || '', em);
      if (scheme === 'wsc') {
        const m6 = localPart.match(/(\d{6})$/);
        return m6 ? m6[1] : null;
      }
      if (scheme === 'qos') {
        const m4 = localPart.match(/\d{4}(\d{4})$/);
        return m4 ? m4[1] : null;
      }
      const m5 = localPart.match(/\d{4}(\d{5})/);
      if (m5) return m5[1];
      const fallback4 = localPart.match(/\d{4}(\d{4})$/);
      if (fallback4) return fallback4[1];
      const fallback6 = localPart.match(/(\d{6})$/);
      return fallback6 ? fallback6[1] : null;
    },

    verifyStudentPin(student, pinInput) {
      if (!student) return { ok: false, error: '找不到學生資料。' };
      const entered = normalizeStr(pinInput);
      const scheme = this.getStudentPinScheme(student);
      if (scheme === 'wsc') {
        if (!/^\d{6}$/.test(entered)) {
          return { ok: false, error: '請輸入 6 位數字密碼（WSC 學校電郵 @ 前的全部 6 位數字，例如 231234）。' };
        }
      } else if (scheme === 'qos') {
        if (!/^\d{4}$/.test(entered)) {
          return { ok: false, error: '請輸入 4 位數字密碼（QOS 學校電郵中入學年份後的 4 位數字，例如 1234）。' };
        }
      } else {
        if (!/^\d{5}$/.test(entered)) {
          return { ok: false, error: '請輸入 5 位數字密碼（電郵中入學年份後的 5 位數字）。' };
        }
      }
      const expected = this.extractStudentPin(student.email, student.className);
      if (!expected) {
        return {
          ok: false,
          error: scheme === 'wsc'
            ? '此 WSC 學生電郵格式未包含 6 位數字編號，請通知老師於管理後台核對電郵。'
            : scheme === 'qos'
              ? '此 QOS 學生電郵格式未包含「入學年份＋4位數字」，請通知老師於管理後台核對電郵。'
              : '此學生電郵格式未包含「入學年份＋5位數字」，請通知老師在管理後台更新電郵。'
        };
      }
      if (entered !== expected) {
        return {
          ok: false,
          error: scheme === 'wsc'
            ? '密碼不正確！WSC 同學請輸入學校電郵 @ 前的全部 6 位數字（例如 s231234@wsc....... → 231234）。'
            : scheme === 'qos'
              ? '密碼不正確！QOS 同學請輸入學校電郵中「入學年份」後的 4 位數字（例如 s20211234@qos....... → 1234）。'
              : '密碼不正確！請檢查你學校電郵中「入學年份」後的 5 位數字。'
        };
      }
      return { ok: true };
    },

    upsertStudent(studentInput) {
      const db = getDb();
      const year = normalizeStr(studentInput.year || '2026-2027');
      const className = normalizeStr(studentInput.className || '').toUpperCase();
      const classNo = normalizeClassNo(studentInput.classNo || '');
      const fullName = normalizeStr(studentInput.fullName);
      const email = normalizeStr(studentInput.email).toLowerCase();

      if (!fullName) return { ok: false, error: '請輸入學生全名' };
      if (!email && (!className || !classNo)) {
        return { ok: false, error: '請填寫（就讀年份、班別、班號）或學生電郵地址' };
      }

      const existingIdx = db.students.findIndex((s) => {
        if (studentInput.id && s.id === studentInput.id) return true;
        if (className && classNo && s.year === year && s.className.toUpperCase() === className && normalizeClassNo(s.classNo) === classNo) {
          return true;
        }
        if (email && s.email && s.email.toLowerCase() === email) return true;
        return false;
      });

      const record = {
        id: existingIdx >= 0 ? db.students[existingIdx].id : 'stu-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
        year,
        className,
        classNo,
        fullName,
        email
      };

      if (existingIdx >= 0) {
        db.students[existingIdx] = record;
      } else {
        db.students.push(record);
      }
      saveDb(db);
      this.pushCloud('upsertStudent', record);
      return { ok: true, student: record };
    },

    deleteStudent(id) {
      const db = getDb();
      db.students = db.students.filter((s) => s.id !== id);
      saveDb(db);
      this.pushCloud('deleteStudent', { id });
    },

    bulkImportStudents(rawText, defaultYear) {
      const lines = String(rawText || '')
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);
      let added = 0;
      lines.forEach((line) => {
        // 支援 Tab (Excel/Google Sheet) 或逗號分隔：
        // 格式 A：年份,班別,班號,姓名,電郵
        // 格式 B：班別,班號,姓名,電郵
        // 格式 C：姓名,電郵
        const cols = line.split(/\t|,|，/).map((c) => c.trim());
        if (cols.length < 2) return;
        // 略過標題列
        if (/姓名|name/i.test(cols.join(' '))) return;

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
          if (cols[0].includes('@')) {
            email = cols[0];
            fullName = cols[1];
          } else {
            fullName = cols[0];
            email = cols[1];
          }
        } else {
          fullName = cols[0];
          email = cols.find((c) => c.includes('@')) || '';
        }

        if (fullName) {
          const res = this.upsertStudent({ year, className, classNo, fullName, email });
          if (res.ok) added += 1;
        }
      });
      return added;
    },

    getTeachers() {
      return getDb().teachers;
    },

    findTeacherByEmail(email) {
      const em = normalizeStr(email).toLowerCase();
      if (!em) return null;
      return getDb().teachers.find((t) => normalizeStr(t.email).toLowerCase() === em) || null;
    },

    upsertTeacher(name, email) {
      const db = getDb();
      const cleanName = normalizeStr(name);
      const cleanEmail = normalizeStr(email).toLowerCase();
      if (!cleanName || !cleanEmail || !cleanEmail.includes('@')) {
        return { ok: false, error: '請輸入有效的老師姓名與電郵地址' };
      }
      const idx = db.teachers.findIndex((t) => t.email.toLowerCase() === cleanEmail);
      const item = {
        id: idx >= 0 ? db.teachers[idx].id : 'tch-' + Date.now(),
        name: cleanName,
        email: cleanEmail,
        createdAt: idx >= 0 ? db.teachers[idx].createdAt : new Date().toISOString().slice(0, 10)
      };
      if (idx >= 0) db.teachers[idx] = item;
      else db.teachers.push(item);
      saveDb(db);
      this.pushCloud('upsertTeacher', item);
      return { ok: true, teacher: item };
    },

    deleteTeacher(id) {
      const db = getDb();
      db.teachers = db.teachers.filter((t) => t.id !== id);
      saveDb(db);
      this.pushCloud('deleteTeacher', { id });
    },

    getRecords() {
      return getDb().records
        .filter((r) => r.id !== 'rec-seed-1' && r.id !== 'rec-seed-2')
        .slice()
        .sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
    },

    getStudentKey(obj) {
      if (!obj) return '';
      if (obj.studentId && !String(obj.studentId).startsWith('guest')) {
        return `${normalizeYear(obj.year)}_${normalizeStr(obj.className).toUpperCase()}_${normalizeClassNo(obj.classNo)}_${normalizeStr(obj.fullName)}`;
      }
      return `${normalizeYear(obj.year)}_${normalizeStr(obj.className).toUpperCase()}_${normalizeClassNo(obj.classNo)}_${normalizeStr(obj.fullName)}`;
    },

    getStudentRecords(user) {
      if (!user || user.role !== 'student') return [];
      const uKey = this.getStudentKey(user);
      return this.getRecords().filter((r) => {
        if (r.role === 'guest') return false;
        if (user.id && r.studentId && r.studentId === user.id) return true;
        return this.getStudentKey(r) === uKey;
      });
    },

    hasCompletedDailyToday(user) {
      if (!user || user.role !== 'student') return false;
      const toHk = QXF.Honors ? QXF.Honors.getHkDateStr : (x) => new Date(x || Date.now()).toISOString().slice(0, 10);
      const today = toHk();
      return this.getStudentRecords(user).some(
        (r) => r.modeId === 'daily-challenge' && toHk(r.timestamp) === today
      );
    },

    getUserBucketKey(user) {
      if (!user) return 'guest';
      if (user.role === 'student') return this.getStudentKey(user);
      return 'guest';
    },

    getEquippedBadgeId(key) {
      if (!key) return '';
      const db = getDb();
      return (db.prefs && db.prefs.equippedBadges && db.prefs.equippedBadges[key]) || '';
    },

    setEquippedBadgeId(key, badgeId) {
      if (!key) return;
      const db = getDb();
      db.prefs.equippedBadges = db.prefs.equippedBadges || {};
      if (badgeId) db.prefs.equippedBadges[key] = badgeId;
      else delete db.prefs.equippedBadges[key];
      saveDb(db);
    },

    getCertNickname(key) {
      if (!key) return '';
      const db = getDb();
      return (db.prefs && db.prefs.certNicknames && db.prefs.certNicknames[key]) || '';
    },

    setCertNickname(key, name) {
      if (!key) return;
      const db = getDb();
      db.prefs.certNicknames = db.prefs.certNicknames || {};
      const cleaned = normalizeStr(name).slice(0, 20);
      if (cleaned) db.prefs.certNicknames[key] = cleaned;
      else delete db.prefs.certNicknames[key];
      saveDb(db);
    },

    getCertHideClassNo(key) {
      if (!key) return true;
      const db = getDb();
      if (db.prefs && db.prefs.certHideClassNo && typeof db.prefs.certHideClassNo[key] === 'boolean') {
        return db.prefs.certHideClassNo[key];
      }
      return true; // 預設隱藏學號，保障社交平台私隱
    },

    setCertHideClassNo(key, hide) {
      if (!key) return;
      const db = getDb();
      db.prefs.certHideClassNo = db.prefs.certHideClassNo || {};
      db.prefs.certHideClassNo[key] = Boolean(hide);
      saveDb(db);
    },

    getMistakes(user) {
      const key = this.getUserBucketKey(user);
      const db = getDb();
      const map = (db.prefs && db.prefs.mistakesByUser && db.prefs.mistakesByUser[key]) || {};
      return Object.values(map).sort((a, b) => new Date(b.updatedAt || 0) - new Date(a.updatedAt || 0));
    },

    recordMistake(user, item) {
      if (!item || !item.qId || !item.passageId) return;
      const key = this.getUserBucketKey(user);
      const db = getDb();
      db.prefs.mistakesByUser = db.prefs.mistakesByUser || {};
      db.prefs.mistakesByUser[key] = db.prefs.mistakesByUser[key] || {};
      const existing = db.prefs.mistakesByUser[key][item.qId];
      db.prefs.mistakesByUser[key][item.qId] = {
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
      saveDb(db);
    },

    resolveMistake(user, qId) {
      if (!qId) return { remaining: 0, justClearedAll: false };
      const key = this.getUserBucketKey(user);
      const db = getDb();
      db.prefs.mistakesByUser = db.prefs.mistakesByUser || {};
      const bucket = db.prefs.mistakesByUser[key] || {};
      const hadIt = Boolean(bucket[qId]);
      if (hadIt) delete bucket[qId];
      const remaining = Object.keys(bucket).length;
      let justClearedAll = false;
      if (hadIt && remaining === 0) {
        db.prefs.clearedMistakeUsers = db.prefs.clearedMistakeUsers || {};
        db.prefs.clearedMistakeUsers[key] = true;
        justClearedAll = true;
      }
      saveDb(db);
      return { remaining, justClearedAll };
    },

    hasClearedAllMistakes(userOrKey) {
      const key = typeof userOrKey === 'string' ? userOrKey : this.getUserBucketKey(userOrKey);
      const db = getDb();
      return Boolean(db.prefs && db.prefs.clearedMistakeUsers && db.prefs.clearedMistakeUsers[key]);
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

    addRecord(rec) {
      if (rec && rec.role === 'guest') return null; // 訪客試玩不寫入學生紀錄與雲端金榜
      const db = getDb();
      const record = Object.assign(
        {
          id: 'rec-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
          timestamp: new Date().toISOString()
        },
        rec
      );
      db.records.unshift(record);
      saveDb(db);
      this.pushCloud('addRecord', record);
      return record;
    },

    getLeaderboard(scope) {
      const mode = scope || 'all';
      const allStudentRecs = this.getRecords().filter((r) => r.role !== 'guest');
      const weekStart = QXF.Honors ? QXF.Honors.getHkWeekStartStr() : '';
      const toHk = QXF.Honors ? QXF.Honors.getHkDateStr : (x) => String(x || '').slice(0, 10);
      const filtered = allStudentRecs.filter((r) => {
        if (mode === 'all') return true;
        if (mode === 'weekly') return weekStart ? toHk(r.timestamp) >= weekStart : true;
        if (mode === 'blitz') return r.modeId === 'blitz-60';
        if (mode === 'exam') return r.modeId === 'cross-exam' || r.modeId === 'comprehensive';
        return r.passageId === mode;
      });

      // 先以全部學生紀錄計算每個人的總 XP、勳章數、配戴徽章與連勝天數
      const fullStatsByKey = new Map();
      allStudentRecs.forEach((r) => {
        const key = this.getStudentKey(r);
        if (!fullStatsByKey.has(key)) fullStatsByKey.set(key, []);
        fullStatsByKey.get(key).push(r);
      });

      const byUser = new Map();
      filtered.forEach((r) => {
        const key = this.getStudentKey(r);
        if (!byUser.has(key)) {
          const allRecs = fullStatsByKey.get(key) || [];
          const totalAllXp = allRecs.reduce((acc, item) => acc + Number(item.pointsEarned || item.score * 10 || 0), 0);
          const rankInfo = this.getRankInfo(totalAllXp);
          const badgeList = this.computeBadges(allRecs, key);
          const badgeCount = badgeList.filter((b) => b.unlocked).length;
          const eqId = this.getEquippedBadgeId(key);
          const equippedBadge = eqId ? badgeList.find((b) => b.id === eqId && b.unlocked) || null : null;
          const streakInfo = QXF.Honors ? QXF.Honors.computeStreak(allRecs) : { currentStreak: 0, bestStreak: 0 };
          byUser.set(key, {
            key,
            fullName: r.fullName || '同學',
            className: r.className || '-',
            classNo: r.classNo || '-',
            year: normalizeYear(r.year) || '-',
            totalPoints: 0,
            attempts: 0,
            avgAccuracy: 0,
            accSum: 0,
            bestTimeSec: Infinity,
            bestBlitzScore: 0,
            bestExamAcc: 0,
            bestStreak: 0,
            currentDaysStreak: streakInfo.currentStreak || 0,
            rankIcon: rankInfo.current.icon,
            rankTitle: rankInfo.current.title,
            badgeCount,
            equippedBadge
          });
        }
        const entry = byUser.get(key);
        entry.totalPoints += Number(r.pointsEarned || r.score * 10 || 0);
        entry.attempts += 1;
        entry.accSum += Number(r.accuracy || 0);
        entry.avgAccuracy = Math.round(entry.accSum / entry.attempts);
        if (r.durationSec && r.durationSec < entry.bestTimeSec) entry.bestTimeSec = r.durationSec;
        if (r.modeId === 'blitz-60' && Number(r.score || 0) > entry.bestBlitzScore) entry.bestBlitzScore = Number(r.score || 0);
        if ((r.modeId === 'cross-exam' || r.modeId === 'comprehensive') && Number(r.accuracy || 0) > entry.bestExamAcc) {
          entry.bestExamAcc = Number(r.accuracy || 0);
        }
        if (Number(r.maxStreak || 0) > entry.bestStreak) entry.bestStreak = Number(r.maxStreak || 0);
      });

      return Array.from(byUser.values())
        .sort((a, b) => {
          if (mode === 'blitz') return b.bestBlitzScore - a.bestBlitzScore || b.bestStreak - a.bestStreak || b.totalPoints - a.totalPoints;
          if (mode === 'exam') return b.bestExamAcc - a.bestExamAcc || a.bestTimeSec - b.bestTimeSec || b.totalPoints - a.totalPoints;
          return b.totalPoints - a.totalPoints || b.avgAccuracy - a.avgAccuracy || a.bestTimeSec - b.bestTimeSec;
        })
        .slice(0, 30);
    },

    getClassLeaderboard() {
      const allStudentRecs = this.getRecords().filter((r) => r.role !== 'guest' && r.className && r.className !== '訪客');
      const byClass = new Map();

      allStudentRecs.forEach((r) => {
        const cls = normalizeStr(r.className).toUpperCase();
        if (!byClass.has(cls)) {
          byClass.set(cls, {
            className: cls,
            totalXp: 0,
            attempts: 0,
            accSum: 0,
            studentXpMap: new Map()
          });
        }
        const c = byClass.get(cls);
        const pts = Number(r.pointsEarned || r.score * 10 || 0);
        c.totalXp += pts;
        c.attempts += 1;
        c.accSum += Number(r.accuracy || 0);
        const sKey = this.getStudentKey(r);
        const prev = c.studentXpMap.get(sKey) || { name: r.fullName, xp: 0 };
        prev.xp += pts;
        c.studentXpMap.set(sKey, prev);
      });

      return Array.from(byClass.values())
        .map((c) => {
          const students = Array.from(c.studentXpMap.values()).sort((a, b) => b.xp - a.xp);
          return {
            className: c.className,
            totalXp: c.totalXp,
            attempts: c.attempts,
            activeStudents: students.length,
            avgAccuracy: c.attempts ? Math.round(c.accSum / c.attempts) : 0,
            topStudent: students[0] || { name: '-', xp: 0 }
          };
        })
        .sort((a, b) => b.totalXp - a.totalXp || b.avgAccuracy - a.avgAccuracy);
    },

    getImprovementLeaderboard() {
      if (!QXF.Honors) return [];
      const allStudentRecs = this.getRecords().filter((r) => r.role !== 'guest');
      const byStudent = new Map();
      allStudentRecs.forEach((r) => {
        const key = this.getStudentKey(r);
        if (!byStudent.has(key)) {
          byStudent.set(key, {
            key,
            fullName: r.fullName || '同學',
            className: r.className || '-',
            classNo: r.classNo || '-',
            records: []
          });
        }
        byStudent.get(key).records.push(r);
      });

      const rows = [];
      byStudent.forEach((entry) => {
        const imp = QXF.Honors.computeImprovement(entry.records);
        if (!imp.hasImprovement || imp.bestDelta <= 0) return;
        const totalXp = entry.records.reduce((acc, item) => acc + Number(item.pointsEarned || item.score * 10 || 0), 0);
        const rankInfo = this.getRankInfo(totalXp);
        const badgeList = this.computeBadges(entry.records, entry.key);
        const eqId = this.getEquippedBadgeId(entry.key);
        const equippedBadge = eqId ? badgeList.find((b) => b.id === eqId && b.unlocked) || null : null;
        rows.push({
          key: entry.key,
          fullName: entry.fullName,
          className: entry.className,
          classNo: entry.classNo,
          delta: imp.bestDelta,
          baselineAcc: imp.baselineAcc,
          bestAcc: imp.bestAcc,
          passageTitle: imp.passageTitle,
          attemptsOnPassage: imp.attemptsOnPassage,
          totalAttempts: entry.records.length,
          rankIcon: rankInfo.current.icon,
          rankTitle: rankInfo.current.title,
          equippedBadge
        });
      });

      return rows
        .sort((a, b) => b.delta - a.delta || b.bestAcc - a.bestAcc || b.totalAttempts - a.totalAttempts)
        .slice(0, 30);
    },

    getStreakLeaderboard() {
      if (!QXF.Honors) return [];
      const allStudentRecs = this.getRecords().filter((r) => r.role !== 'guest');
      const byStudent = new Map();
      allStudentRecs.forEach((r) => {
        const key = this.getStudentKey(r);
        if (!byStudent.has(key)) {
          byStudent.set(key, {
            key,
            fullName: r.fullName || '同學',
            className: r.className || '-',
            classNo: r.classNo || '-',
            records: []
          });
        }
        byStudent.get(key).records.push(r);
      });

      const rows = [];
      byStudent.forEach((entry) => {
        const st = QXF.Honors.computeStreak(entry.records);
        if (!st.activeDays) return;
        const totalXp = entry.records.reduce((acc, item) => acc + Number(item.pointsEarned || item.score * 10 || 0), 0);
        const rankInfo = this.getRankInfo(totalXp);
        const badgeList = this.computeBadges(entry.records, entry.key);
        const eqId = this.getEquippedBadgeId(entry.key);
        const equippedBadge = eqId ? badgeList.find((b) => b.id === eqId && b.unlocked) || null : null;
        rows.push({
          key: entry.key,
          fullName: entry.fullName,
          className: entry.className,
          classNo: entry.classNo,
          currentStreak: st.currentStreak,
          bestStreak: st.bestStreak,
          activeDays: st.activeDays,
          activeToday: st.activeToday,
          totalXp,
          rankIcon: rankInfo.current.icon,
          rankTitle: rankInfo.current.title,
          equippedBadge
        });
      });

      return rows
        .sort((a, b) => b.currentStreak - a.currentStreak || b.bestStreak - a.bestStreak || b.activeDays - a.activeDays || b.totalXp - a.totalXp)
        .slice(0, 30);
    },

    exportRecordsCsv(records) {
      const header = ['日期時間', '就讀年份', '班別', '班號', '學生姓名', '身份', '篇章', '練習模式', '得分', '滿分', '準確率(%)', '用時(秒)', '積分'];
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
        r.pointsEarned || 0
      ]);
      const csv = [header, ...rows]
        .map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(','))
        .join('\r\n');
      return '\uFEFF' + csv; // UTF-8 BOM 確保香港 Excel 與 Google Sheet 正常顯示繁體字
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
          `${idx + 1}. 【${r.year || '-'} ${r.className || '-'}(${r.classNo || '-'}) ${r.fullName || '訪客'}】`,
          `   篇章：${r.passageTitle || r.passageId} ｜ 模式：${r.modeTitle || r.modeId}`,
          `   成績：${r.score} / ${r.maxScore} 分（準確率 ${r.accuracy}%）｜ 用時：${r.durationSec || 0} 秒 ｜ 積分：+${r.pointsEarned || 0}`,
          `   時間：${new Date(r.timestamp).toLocaleString('zh-HK')}`,
          ''
        );
      });
      return lines.join('\r\n');
    },

    async pushCloud(action, payload) {
      const endpoint = this.getSettings().syncEndpoint;
      if (!endpoint) return;
      try {
        await fetch(endpoint, {
          method: 'POST',
          mode: 'no-cors',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify({ action, payload })
        });
      } catch (e) {
        console.warn('雲端同步暫時未能連線，已妥善保存於本機：', e);
      }
    },

    async pullFromCloud() {
      const endpoint = this.getSettings().syncEndpoint;
      if (!endpoint) return { ok: false, error: '尚未設定 Google Apps Script 同步網址' };
      try {
        const res = await fetch(`${endpoint}?action=bootstrap`);
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const data = await res.json();
        const db = getDb();
        if (Array.isArray(data.students) && data.students.length) {
          db.students = data.students.map((s) => Object.assign({}, s, {
            year: String(s.year || ''),
            className: String(s.className || ''),
            classNo: String(s.classNo || ''),
            fullName: String(s.fullName || ''),
            email: String(s.email || '')
          }));
        }
        if (Array.isArray(data.teachers) && data.teachers.length) db.teachers = data.teachers;
        if (Array.isArray(data.records) && data.records.length) {
          const existingIds = new Set(db.records.map((r) => r.id));
          data.records.forEach((r) => {
            if (!existingIds.has(r.id)) db.records.push(r);
          });
        }
        saveDb(db);
        return { ok: true, count: { students: db.students.length, teachers: db.teachers.length, records: db.records.length } };
      } catch (e) {
        return { ok: false, error: '未能讀取雲端資料，請檢查連結權限（須設為「所有人」可存取）。' };
      }
    },

    async backupTxtToGoogleDrive(records) {
      const endpoint = this.getSettings().syncEndpoint;
      if (!endpoint) return { ok: false, error: '請先設定 Google Apps Script 同步網址' };
      const content = this.exportRecordsTxt(records);
      const filename = `強攻十二篇_雲端報告_${new Date().toISOString().slice(0, 10)}.txt`;
      await this.pushCloud('backupToDriveFile', { filename, content });
      return { ok: true, filename };
    },

    resetDemoData() {
      const fresh = loadDefaultDb();
      saveDb(fresh);
      return fresh;
    }
  };

  QXF.Storage = Storage;
})(window);
