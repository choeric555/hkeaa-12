(function (global) {
  'use strict';

  const QXF = (global.QXF = global.QXF || {});

  function stripPunctAndSpace(str) {
    return String(str || '')
      .replace(/[\s，。、；：！？「」『』（）()《》〈〉,.!?;:'"\-—…\u3000]/g, '')
      .trim();
  }

  // 簡易繁簡異體容錯正規化（供批改寬容比對用，顯示仍一律用香港繁體）
  function normalizeTextForMatch(str) {
    return stripPunctAndSpace(str)
      .toLowerCase()
      .replace(/裏|裡/g, '里')
      .replace(/着|著/g, '着')
      .replace(/岳|嶽/g, '岳')
      .replace(/耀|曜/g, '耀')
      .replace(/具|俱/g, '具')
      .replace(/溫|温/g, '溫')
      .replace(/為|爲/g, '為')
      .replace(/説|說/g, '說')
      .replace(/悽|凄/g, '凄')
      .replace(/煖|暖/g, '暖')
      .replace(/箇|個/g, '個')
      .replace(/卻|却/g, '卻')
      .replace(/迴|回/g, '回')
      .replace(/捲|卷/g, '捲')
      .replace(/尊|樽/g, '尊')
      .replace(/歎|嘆/g, '歎')
      .replace(/捨|舍/g, '舍');
  }

  function levenshtein(a, b) {
    const m = a.length;
    const n = b.length;
    if (m === 0) return n;
    if (n === 0) return m;
    const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
    for (let i = 0; i <= m; i++) dp[i][0] = i;
    for (let j = 0; j <= n; j++) dp[0][j] = j;
    for (let i = 1; i <= m; i++) {
      for (let j = 1; j <= n; j++) {
        const cost = a[i - 1] === b[j - 1] ? 0 : 1;
        dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
      }
    }
    return dp[m][n];
  }

  function evaluateRubricPoints(answerText, rubricPoints) {
    const normAns = normalizeTextForMatch(answerText);
    const hit = [];
    const missed = [];
    const breakdown = [];
    let rawScore = 0;

    (rubricPoints || []).forEach((pt) => {
      const lbl = pt.label || pt.point || '評分要點';
      const kws = pt.keywords || [];
      const matchedCount = kws.filter((kw) => normAns.includes(normalizeTextForMatch(kw))).length;
      const scoreVal = Number(pt.score || 1);
      if (matchedCount >= 1) {
        hit.push(lbl);
        rawScore += scoreVal;
        breakdown.push({ label: lbl, score: scoreVal, hit: true });
      } else {
        missed.push(lbl);
        breakdown.push({ label: lbl, score: scoreVal, hit: false });
      }
    });

    return { hit, missed, breakdown, rawScore };
  }

  const Grader = {
    grade(question, studentResponse) {
      const type = question.type;

      // 1. 單項選擇題
      if (type === 'mc') {
        const chosen = Number(studentResponse);
        const isCorrect = chosen === question.answerIndex;
        const score = isCorrect ? question.maxScore : 0;
        return {
          score,
          maxScore: question.maxScore,
          isCorrect,
          tier: isCorrect ? 'good' : 'low',
          studentDisplay: chosen >= 0 ? question.options[chosen] : '（未作答）',
          modelDisplay: question.options[question.answerIndex],
          praise: isCorrect
            ? '答對了！判斷準確，你已掌握這道題目的核心概念。'
            : '這題暫時失分，別氣餒，細閱下方評分分析便能立即釐清概念！',
          hitPoints: isCorrect ? ['準確選出正確答案'] : [],
          missedPoints: isCorrect ? [] : [`正確選項應為「${question.options[question.answerIndex]}」`],
          learningPoint: question.explanation || ''
        };
      }

      // 2. DSE 三項判斷題
      if (type === 'judge3') {
        const respArr = Array.isArray(studentResponse) ? studentResponse : [];
        const perItem = question.maxScore / question.subItems.length;
        let total = 0;
        const hitPoints = [];
        const missedPoints = [];
        const studentLines = [];
        const modelLines = [];

        const choiceMap = {};
        const choiceList = (Array.isArray(question.choices) && question.choices.length)
          ? question.choices
          : [{ key: 'A', label: '正確' }, { key: 'B', label: '錯誤' }, { key: 'C', label: '無從判斷' }];
        choiceList.forEach((c) => {
          choiceMap[c.key] = c.label;
        });

        question.subItems.forEach((item, idx) => {
          const picked = respArr[idx];
          const ok = picked === item.answer;
          if (ok) {
            total += perItem;
            hitPoints.push(`第(${idx + 1})題判斷正確（${choiceMap[item.answer]}）`);
          } else {
            missedPoints.push(`第(${idx + 1})題應為「${choiceMap[item.answer]}」，你選了「${choiceMap[picked] || '未作答'}」`);
          }
          studentLines.push(`(${idx + 1}) ${choiceMap[picked] || '未作答'}`);
          modelLines.push(`(${idx + 1}) ${choiceMap[item.answer]}`);
        });

        const score = Math.round(total * 10) / 10;
        const tier = score === question.maxScore ? 'good' : score > 0 ? 'mid' : 'low';
        return {
          score,
          maxScore: question.maxScore,
          isCorrect: score === question.maxScore,
          tier,
          studentDisplay: studentLines.join(' ｜ '),
          modelDisplay: modelLines.join(' ｜ '),
          praise:
            score === question.maxScore
              ? '全中滿分！你對文意細節與推論界線掌握得十分精準（尤其不易誤墮「無從判斷」陷阱）。'
              : score > 0
                ? '部分判斷正確！繼續留意文章是否明確提及，便能更準確區分「錯誤」與「無從判斷」。'
                : '三項判斷題最常混淆「錯誤」與「無從判斷」：文本有相反證據才算錯誤，未有提及則屬無從判斷。',
          hitPoints,
          missedPoints,
          learningPoint: question.explanation || ''
        };
      }

      // 3. 詞義配對遊戲
      if (type === 'match') {
        const mistakes = Number(studentResponse && studentResponse.mistakes ? studentResponse.mistakes : 0);
        const matchedCount = Number(studentResponse && studentResponse.matchedCount ? studentResponse.matchedCount : question.pairs.length);
        const penalty = Math.min(question.maxScore - 1, Math.floor(mistakes / 2));
        const score = matchedCount === question.pairs.length ? Math.max(1, question.maxScore - penalty) : 0;
        const tier = mistakes === 0 ? 'good' : mistakes <= 2 ? 'mid' : 'low';
        return {
          score,
          maxScore: question.maxScore,
          isCorrect: mistakes === 0,
          tier,
          studentDisplay: `完成 ${matchedCount}/${question.pairs.length} 組配對（失誤 ${mistakes} 次）`,
          modelDisplay: question.pairs.map((p) => `${p.left} → ${p.right}`).join('\n'),
          praise:
            mistakes === 0
              ? '一擊即中！零失誤完成所有詞義配對，字詞根底非常紮實！'
              : `順利完成配對！共失誤 ${mistakes} 次，建議把不熟悉的字詞再朗讀兩遍以加深記憶。`,
          hitPoints: [`成功配對 ${matchedCount} 組重點字詞`],
          missedPoints: mistakes > 0 ? [`過程中有 ${mistakes} 次配對偏差，可再重溫右方詞義表`] : [],
          learningPoint: question.explanation || ''
        };
      }

      // 4. 詞解 / 概念填充
      if (type === 'fill') {
        const raw = String(studentResponse || '').trim();
        const normAns = normalizeTextForMatch(raw);
        let accList = Array.isArray(question.acceptedAnswers) && question.acceptedAnswers.length
          ? question.acceptedAnswers
          : (Array.isArray(question.acceptableAnswers) && question.acceptableAnswers.length ? question.acceptableAnswers : []);
        if (!accList.length && question.modelAnswer) {
          accList = String(question.modelAnswer).replace(/（[^）]*）|\([^)]*\)/g, '').split(/[／\/、；;]|或/).map((s) => s.trim()).filter(Boolean);
        }
        const matched = Boolean(normAns) && accList.some((acc) => {
          const normAcc = normalizeTextForMatch(acc);
          if (!normAcc) return false;
          return normAns === normAcc || (normAns.length >= 2 && normAcc.length >= 2 && (normAns.includes(normAcc) || normAcc.includes(normAns)));
        });
        const score = matched ? question.maxScore : 0;
        return {
          score,
          maxScore: question.maxScore,
          isCorrect: matched,
          tier: matched ? 'good' : 'low',
          studentDisplay: raw || '（未作答）',
          modelDisplay: question.modelAnswer,
          praise: matched
            ? '極好！字詞語譯準確到位，完全符合 HKDSE 評分要求！'
            : '暫未命中標準語譯，別緊要，對照評分參考記下準確用詞即可！',
          hitPoints: matched ? [`準確寫出關鍵語譯「${raw}」`] : [],
          missedPoints: matched ? [] : [`建議作答：「${question.modelAnswer}」`],
          learningPoint: question.learningPoint || question.explanation || ''
        };
      }

      // 5. DSE 原文摘錄題（錯字／缺字／增字扣 1 分，支援常見香港異體字寬容）
      if (type === 'quote') {
        const raw = String(studentResponse || '').trim();
        const normStudent = normalizeTextForMatch(raw);
        if (!normStudent) {
          return {
            score: 0,
            maxScore: question.maxScore,
            isCorrect: false,
            tier: 'low',
            studentDisplay: '（未作答）',
            modelDisplay: question.modelAnswer,
            praise: '尚未作答，可先利用「拆題步驟提示」回想課文句子！',
            hitPoints: [],
            missedPoints: ['未填寫原文句子'],
            learningPoint: question.learningPoint || question.explanation || ''
          };
        }
        const rawCands = (Array.isArray(question.acceptedAnswers) && question.acceptedAnswers.length)
          ? question.acceptedAnswers
          : (Array.isArray(question.acceptableAnswers) && question.acceptableAnswers.length ? question.acceptableAnswers : [question.modelAnswer]);
        const candidates = rawCands.map(normalizeTextForMatch).filter(Boolean);
        let bestDist = Infinity;
        candidates.forEach((cand) => {
          const d = levenshtein(normStudent, cand);
          if (d < bestDist) bestDist = d;
        });

        let score = 0;
        if (bestDist === 0) score = question.maxScore;
        else if (bestDist === 1) score = Math.max(0, question.maxScore - 1);
        else score = 0;

        const tier = bestDist === 0 ? 'good' : bestDist === 1 ? 'mid' : 'low';
        return {
          score,
          maxScore: question.maxScore,
          isCorrect: bestDist === 0,
          tier,
          studentDisplay: raw,
          modelDisplay: question.modelAnswer,
          praise:
            bestDist === 0
              ? '一字不差，滿分過關！背誦與默寫功力非常穩固！'
              : bestDist === 1
                ? '大致正確！但按考評局「錯字／缺字／增字扣 1 分」原則，出現了 1 個字元差異，扣 1 分。'
                : `共出現 ${bestDist} 處錯字、漏字或增字；依 DSE 摘錄題評分原則未能得分，建議比對原文重新默寫一次。`,
          hitPoints: bestDist === 0 ? ['原文摘錄完全準確，零錯字缺字'] : bestDist === 1 ? ['句子大意與結構正確'] : [],
          missedPoints: bestDist === 0 ? [] : ['請細心核對每一個漢字（包括通假字與虛詞如「之」「則」「而」）'],
          learningPoint: question.learningPoint || question.explanation || ''
        };
      }

      // 6. 填表題
      if (type === 'table') {
        const cellMap = studentResponse && typeof studentResponse === 'object' ? studentResponse : {};
        let total = 0;
        const hitPoints = [];
        const missedPoints = [];
        const studentSummary = [];
        const modelSummary = [];

        question.rows.forEach((row) => {
          row.cells.forEach((cell) => {
            if (cell.fixedText) return;
            const val = String(cellMap[cell.key] || '').trim();
            const res = evaluateRubricPoints(val, cell.rubricPoints);
            const cellScore = Math.min(cell.maxScore, Math.round(res.rawScore * 2) / 2);
            total += cellScore;
            studentSummary.push(`【${row.rowHeader}】${val || '（未填寫）'}（得 ${cellScore}/${cell.maxScore} 分）`);
            modelSummary.push(`【${row.rowHeader}】${cell.model}`);
            res.hit.forEach((h) => hitPoints.push(`${row.rowHeader}：${h}`));
            res.missed.forEach((m) => missedPoints.push(`${row.rowHeader}欠：${m}`));
          });
        });

        const score = Math.min(question.maxScore, Math.round(total * 2) / 2);
        const ratio = score / question.maxScore;
        const tier = ratio >= 0.8 ? 'good' : ratio >= 0.45 ? 'mid' : 'low';
        return {
          score,
          maxScore: question.maxScore,
          isCorrect: ratio >= 0.8,
          tier,
          studentDisplay: studentSummary.join('\n'),
          modelDisplay: modelSummary.join('\n'),
          praise:
            ratio >= 0.8
              ? '表格整理非常清晰準確！能抓住文章對比軸心並以簡潔文句作答，值得高度讚賞！'
              : ratio >= 0.45
                ? '表現不錯，已答對部分欄位要點；留意未得分的欄位是否漏寫了關鍵詞或原因。'
                : '填表題必須緊扣題目指定的「比較角度」，建議先對照評分參考看看各格得分關鍵！',
          hitPoints,
          missedPoints,
          learningPoint: 'DSE 填表題小貼士：先看清橫列與直欄的分類標籤，避免把「心情」和「原因」寫錯位置，並盡量用自己的白話文句作答。'
        };
      }

      // 7. 句子語譯填充 / 短答 / 長答
      if (type === 'translation' || type === 'short' || type === 'long') {
        const raw = String(studentResponse || '').trim();
        if (!raw) {
          return {
            score: 0,
            maxScore: question.maxScore,
            isCorrect: false,
            tier: 'low',
            studentDisplay: '（未作答）',
            modelDisplay: question.modelAnswer,
            praise: '同學尚未輸入答案。可善用上方的「拆題步驟提示」和「作答內容提示」整理思路後再試！',
            hitPoints: [],
            missedPoints: (question.rubricPoints || []).map((p) => p.label),
            isSubjective: type === 'short' || type === 'long',
            rubricBreakdown: (question.rubricPoints || []).map((p) => ({
              label: p.label,
              score: Number(p.score || 1),
              hit: false
            })),
            learningPoint: question.rubricLevels ? question.rubricLevels.top : '作答時記得先審清題目分數，按點分層闡述。'
          };
        }

        const evalRes = evaluateRubricPoints(raw, question.rubricPoints);
        let score = Math.min(question.maxScore, Math.round(evalRes.rawScore * 2) / 2);

        // 特殊評分規則：例如《岳陽樓記》「銜」vs「接」若立場錯誤最高只給下品 1 分
        let extraWarning = '';
        if (question.negativeKeywords && question.negativeKeywords.some((nk) => normalizeTextForMatch(raw).includes(normalizeTextForMatch(nk)))) {
          score = Math.min(score, 1);
          extraWarning = '注意：依評分原則，若認為「接」比「銜」更理想，最高只給下品（1 分）。';
        }

        // 若為長答題且字數過短（少於 25 字），限制最高為中品一半，提醒闡述須飽滿
        if (type === 'long' && stripPunctAndSpace(raw).length < 25 && score > 1) {
          score = Math.min(score, Math.max(1, Math.floor(question.maxScore / 2)));
          extraWarning = (extraWarning ? extraWarning + ' ' : '') + '建議長答題多作具體闡釋並引述文本例子，使論證更飽滿。';
        }

        const ratio = score / question.maxScore;
        const tier = ratio >= 0.75 ? 'good' : ratio >= 0.45 ? 'mid' : 'low';
        let levelTag = '';
        if (question.rubricLevels) {
          if (ratio >= 0.78) levelTag = '【入品參考：上品】';
          else if (ratio >= 0.45) levelTag = '【入品參考：中品】';
          else if (score > 0) levelTag = '【入品參考：下品】';
          else levelTag = '【入品參考：不入品】';
        }

        let praise = '';
        if (ratio >= 0.75) {
          praise = `${levelTag} 表現非常出色！你的答案緊扣評分重點，立場清晰、分析具體，甚具 DSE 奪星水準！`;
        } else if (ratio >= 0.45) {
          praise = `${levelTag} 方向正確，已掌握核心意旨！若能補充下方列出的遺漏得分點並加強舉例說明，便能衝擊滿分上品。`;
        } else {
          praise = `${levelTag} 勇於嘗試值得鼓勵！這題尚有較多得分重點未涵蓋，請細閱「有待改善之處」及「評分參考」，學習 DSE 拆題得分脈絡。`;
        }

        if (extraWarning) {
          evalRes.missed.unshift(extraWarning);
        }

        return {
          score,
          maxScore: question.maxScore,
          isCorrect: ratio >= 0.75,
          tier,
          studentDisplay: raw,
          modelDisplay: question.modelAnswer,
          praise,
          hitPoints: evalRes.hit,
          missedPoints: evalRes.missed,
          isSubjective: type === 'short' || type === 'long',
          rubricBreakdown: evalRes.breakdown || [],
          learningPoint: question.rubricLevels
            ? `${question.rubricLevels.top}\n${question.rubricLevels.mid}`
            : question.contentHint || '緊扣題目關鍵字眼與文本依據作答，切忌只作空泛描述。'
        };
      }

      return {
        score: 0,
        maxScore: question.maxScore || 1,
        isCorrect: false,
        tier: 'low',
        studentDisplay: String(studentResponse || ''),
        modelDisplay: question.modelAnswer || '',
        praise: '已完成作答。',
        hitPoints: [],
        missedPoints: [],
        learningPoint: ''
      };
    }
  };

  QXF.Grader = Grader;
})(window);
