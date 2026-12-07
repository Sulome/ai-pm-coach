/* 主流程：全部页面。判定三档，轮次按关卡配置，断网走本地规则。 */
(function () {
  var LS_KEY = 'pm_coach_state_v1';
  var $ = function (id) { return document.getElementById(id); };
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  /* ---------- 状态 ---------- */
  var DEFAULT = {
    layer1: { p11: { thing: '', whom: '', why: '', prove: '' }, p12: { rows: [{ skill: '', talk: '' }, { skill: '', talk: '' }, { skill: '', talk: '' }] } },
    levels: {
      level1: { answers: [{ choice: '', reason: '' }, { choice: '', reason: '' }, { choice: '', reason: '' }], round: 0, history: [], pendingQ: '', passed: false, done: false },
      level2: { steps: [{ text: '客户发来问题', who: 'human', fail: '' }, { text: '', who: '', fail: '' }, { text: '', who: '', fail: '' }], round: 0, history: [], pendingQ: '', passed: false, done: false },
      level3: { picks: {}, probe: '', probeOut: '', round: 0, history: [], pendingQ: '', passed: false, done: false },
      level4: { risks: [{ when: '', cat: '', loss: '', how: '' }, { when: '', cat: '', loss: '', how: '' }, { when: '', cat: '', loss: '', how: '' }], round: 0, history: [], pendingQ: '', passed: false, done: false }
    },
    layer3: { p31: { one: '', three: ['', '', ''] }, p32: { q: ['', '', ''] }, p33: { title: '', link: '' } },
    log: []
  };
  var S = load();
  function load() {
    try {
      var raw = localStorage.getItem(LS_KEY);
      if (!raw) return JSON.parse(JSON.stringify(DEFAULT));
      var d = JSON.parse(raw);
      var m = JSON.parse(JSON.stringify(DEFAULT));
      // 四关的数组字段（answers/steps/samples/risks）缺行就白屏，统一补齐到 DEFAULT 的行数。
      var ARR = { level1: 'answers', level2: 'steps', level4: 'risks' };
      // 逐层合并，容错：老版本存下来的状态可能缺 p31/p32/p33，
      // 整块替换会让 3-1/3-2/3-3 读到 undefined 直接白屏。
      if (d.levels) Object.keys(ARR).forEach(function (k) {
        var got = d.levels[k] || {}, def = m.levels[k];
        var key = ARR[k];
        if (!Array.isArray(got[key]) || !got[key].length) return;
        // 缺哪行补哪行，已有行不覆盖
        var want = Math.max(def[key].length, got[key].length);
        var arr = [];
        for (var i = 0; i < want; i++) {
          arr.push(got[key][i] || JSON.parse(JSON.stringify(def[key][i] || def[key][0])));
        }
        got[key] = arr;
      });
      ['layer1', 'layer3'].forEach(function (k) {
        if (!d[k]) return;
        Object.keys(m[k]).forEach(function (sub) {
          if (d[k][sub] !== undefined && d[k][sub] !== null) m[k][sub] = d[k][sub];
        });
      });
      if (d.layers) m.layers = d.layers;
      if (d.levels) Object.keys(m.levels).forEach(function (k) { if (d.levels[k]) m.levels[k] = d.levels[k]; });
      if (m.levels.level3 && !m.levels.level3.picks) m.levels.level3.picks = {};
      if (m.levels.level3 && m.levels.level3.samples) delete m.levels.level3.samples;
      if (Array.isArray(d.log)) m.log = d.log;
      return m;
    } catch (e) { return JSON.parse(JSON.stringify(DEFAULT)); }
  }
  var CUR = 'home';
  /* 顶栏和「检查一下」必须同源：任何一次保存都重算顶栏，
     否则会出现「内容填完了但顶栏还灰着」「顶栏绿了但点检查被打回」。 */
  function save() {
    try { localStorage.setItem(LS_KEY, JSON.stringify(S)); } catch (e) {}
    var n = document.getElementById('nav');
    if (n && CUR) n.innerHTML = renderNav(CUR);
  }

  /* ---------- 导航 ---------- */
  var STAGES = [
    { id: '1-1', name: '认方向' }, { id: '1-2', name: '你的底牌' },
    { id: '2-1', name: '该不该用 AI' }, { id: '2-2', name: '拆流程' },
    { id: '2-3', name: '评测集' }, { id: '2-4', name: '失败预演' },
    { id: '3-1', name: '简历怎么讲' }, { id: '3-2', name: '面试三问' }, { id: '3-3', name: '作品页' }
  ];
  var EXTRA = [{ id: 'jobs', name: '筛岗' }, { id: 'cost', name: '成本账' }, { id: 'fails', name: '失败案例库' }];

  function stageDone(id) {
    if (id === '1-1') { var e = checkL11(); return e.length === 0; }
    if (id === '1-2') { var e2 = checkL12(); return e2.length === 0; }
    if (id.indexOf('2-') === 0) { var L = S.levels['level' + id.slice(2)]; return !!(L && L.done); }
    // 顶栏的「过没过」必须和用户点「检查一下」用的是同一套规则，
    // 否则会出现顶栏 12/12、点进去却被打回
    if (id === '3-1') return l31Errs(S.layer3.p31).length === 0;
    if (id === '3-2') return l32Errs(S.layer3.p32).length === 0;
    if (id === '3-3') {
      // 和页面底部那句「四块齐了…」用同一个判断，别只看标题
      var pb = S.layer3.p33.blocks || [];
      return artifactReady() && !!(S.layer3.p33.title || '').trim() &&
        ['level1', 'level2', 'level3', 'level4'].every(function (k, i) {
          return S.levels[k].done && pb[i] && (pb[i].text || '').trim();
        });
    }
    return false;
  }
  function progress() {
    var done = STAGES.filter(function (s) { return stageDone(s.id); }).length;
    return { done: done, total: STAGES.length, pct: Math.round(done / STAGES.length * 100) };
  }

  function renderNav(cur) {
    var p = progress();
    var main = STAGES.map(function (s) {
      var cls = 'navstep' + (s.id === cur ? ' on' : '') + (stageDone(s.id) ? ' ok' : '');
      return '<a class="' + cls + '" href="#' + s.id + '">' + esc(s.name) + '</a>';
    }).join('');
    var extra = EXTRA.map(function (s) {
      return '<a class="navstep extra' + (s.id === cur ? ' on' : '') + '" href="#' + s.id + '">' + esc(s.name) + '</a>';
    }).join('');
    return '<nav class="topnav"><div class="navrow">' + main + '</div>' +
      '<div class="navrow low">' + extra + '</div>' +
      '<div class="bar"><i style="width:' + p.pct + '%"></i></div>' +
      '<div class="pct">' + p.done + ' / ' + p.total + ' 步完成</div></nav>';
  }

  /* ---------- 工具 ---------- */
  function hwFor(lv) { return RULES[lv.id].buildHw(S.levels[lv.id]); }
  function convFor(lv) {
    var h = S.levels[lv.id].history;
    if (!h.length) return '（还没问过）';
    return h.map(function (x, i) {
      return '【第' + (i + 1) + '轮追问】' + x.q + '\n【他的回答】' + (x.a || '（没答）') + '\n【本轮判定】' + (x.verdict || '');
    }).join('\n\n');
  }
  function sysFor(lv) {
    var L = RULES[lv.id];
    return L.system + '\n\n【作业原文】\n' + L.buildHw(S.levels[lv.id]) +
      '\n\n【已发生的对话】\n' + convFor(lv) +
      '\n\n【本轮位置】这是第 ' + (S.levels[lv.id].round + 1) + ' 轮（这一关最多 ' + L.maxRounds + ' 轮）。' +
      (S.levels[lv.id].history.length >= 2 ? '\n注意：同一个点已经问过两次了，这一问必须换说法、落到具体例子或具体数字。' : '');
  }
  /* 全站唯一的判定词入口。字段协议：模型只该回
     {verdict:pass|half|fail|reject, evidence, ask, missing}。
     这里把历史别名（quote/question）一并收掉，页面其它地方不许再读别名。 */
  function normVerdict(v) {
    v = String(v || '').trim().toLowerCase();
    if (/reject|打回/.test(v)) return 'reject';
    if (/^(pass|接住)$/.test(v) || /\bpass\b/.test(v)) return 'pass';
    if (/half|半/.test(v)) return 'half';
    if (/fail|没接住|不|未/.test(v)) return 'fail';
    if (/接住/.test(v)) return 'pass';
    return 'half';
  }
  /* 把模型的一坨 JSON 收成一个固定形状，别处只认这四个字段名 */
  function canonReply(res) {
    if (!res || res._failed) return null;
    var raw = res.verdict;
    if (raw === undefined || raw === null || raw === '') return null;
    return {
      verdict: normVerdict(raw),
      evidence: String(res.evidence || ''),
      ask: String(res.ask || res.question || ''),
      missing: String(res.missing || '')
    };
  }
  /* 引用原话必须真的是用户答案里的一截，否则不显示——不许模型自己编一句「你原话」 */
  function evOK(ev, ans) {
    if (!ev || !ans) return false;
    var norm = function(x){ return String(x).replace(/[\s\u3000，。、；：！？,.;:!?"'“”‘’（）()《》<>【】\[\]…—-]/g, ''); };
    var e = norm(ev), a = norm(ans);
    if (e.length < 4) return false;
    return a.indexOf(e) >= 0;
  }

  function verdictCN(v) { return v === 'pass' ? '接住' : (v === 'half' ? '半接住' : '没接住'); }

  /* ---------- 路由 ---------- */
  function go() {
    var raw = (location.hash || '#home').slice(1);
    var q = raw.indexOf('?');
    var query = q >= 0 ? raw.slice(q + 1) : '';
    var id = q >= 0 ? raw.slice(0, q) : raw;
    if (id === '3-3' && query.indexOf('d=') >= 0) return renderL33Share(query);

    if (id === 'home' || !id) return renderHome();
    if (id === 'jobs') return renderJobs();
    if (id === 'cost') return renderCost();
    if (id === 'fails') return renderFails();
    if (id === '1-1') return renderL11();
    if (id === '1-2') return renderL12();
    if (id.indexOf('2-') === 0) return renderLevel('level' + id.slice(2));
    if (id === '3-1') return renderL31();
    if (id === '3-2') return renderL32();
    if (id === '3-3') return renderL33();
    renderHome();
  }
  function shell(cur, inner) {
    CUR = cur;
    $('nav').innerHTML = renderNav(cur);
    $('stage').innerHTML = inner;
    window.scrollTo(0, 0);
  }

  /* ---------- 首页 ---------- */
  function renderHome() {
    var p = progress();
    shell('home',
      '<div class="card hero"><h1>AI 产品经理陪练</h1>' +
      '<p class="lead">不教你看课，逼你把一件事想清楚。九步走完，你手上有四关的作业记录和一张能发给面试官的作品页。</p>' +
      '<div class="pbar"><i style="width:' + p.pct + '%"></i></div>' +
      '<p class="small">已经走完 ' + p.done + ' / ' + p.total + ' 步</p>' +
      '<a class="primary btn" href="#' + nextStage() + '">' + (p.done ? '继续' : '开始') + '</a></div>' +
      '<div class="grid3">' +
      card3('第一层 · 认方向', '两页，先把「AI 产品经理到底干嘛」和「你手上有什么牌」理清。', '1-1', '约 30 分钟') +
      card3('第二层 · 四关实战', '每关交一份作业，会被追问，答不上来就回去改。没被打回过的答案不算过。', '2-1', '约 2 天') +
      card3('第三层 · 求职转化', '把前面的东西拼成简历一段、面试三问、一张作品页。', '3-1', '约 1 天') +
      '</div>' +
      '<div class="card"><h2>另外三个页面</h2><div class="links">' +
      '<a href="#jobs">筛岗：14 条真实 JD 逐条卡在哪</a>' +
      '<a href="#cost">成本账：一次调用多少钱、几秒</a>' +
      '<a href="#fails">失败案例库：AI 产品真实的死法</a></div></div>');
  }
  function card3(t, d, id, time) {
    return '<a class="card mini" href="#' + id + '"><h3>' + esc(t) + '</h3><p>' + esc(d) + '</p><span class="meta">' + esc(time) + '</span></a>';
  }
  function nextStage() {
    for (var i = 0; i < STAGES.length; i++) if (!stageDone(STAGES[i].id)) return STAGES[i].id;
    return '3-3';
  }

  /* ---------- 第一层 ---------- */

  /* 第一层 1-1 过关规则：三句自检。本地算，不调模型。 */
  function checkL11() {
    var p = S.layer1.p11, errs = [];
    if (!(p.thing || '').trim()) errs.push('第 1 句还空着：你想做什么东西。');
    if (!(p.whom || '').trim()) errs.push('第 1 句还空着：给谁用。');
    var why = (p.why || '').trim();
    if (!why) errs.push('第 2 句还空着：你凭什么做得出来。');
    else if (/(努力|喜欢|感兴趣|学习能力强|热爱)/.test(why))
      errs.push('第 2 句写的是态度，不是经验。换成你做成过的一件具体小事。');
    if (!(p.prove || '').trim()) errs.push('第 3 句还空着：做完能证明你会了哪件事。先随便写一句，后面能改。');
    return errs;
  }
  /* 第一层 1-2 过关规则（产品经理 2026-12-07 定）：
     第二栏 ≥10 字、不许以「我/熟悉/了解/掌握」开头、不许是「做过/负责过/参与过+年限」；
     第三栏 ≥20 字；三栏不许空。正则判不了语义的一律放行，宁可漏不可误杀。 */
  function checkL12() {
    var errs = [];
    S.layer1.p12.rows.forEach(function (r, i) {
      var n = i + 1;
      var sk = (r.skill || '').trim(), tk = (r.talk || '').trim();
      if (!sk) { errs.push('第 ' + n + ' 行还没填「证明了什么能力」。'); }
      else {
        var _yearRe = /(\d|零|一|二|三|四|五|六|七|八|九|十|两)\s*年/;
        // 产品经理 2026-12-07 定的口径（按这个顺序报，先说最具体的原因）：
        // ① 开头六个词 = 自我介绍；不禁「我」开头（会误杀正例「我在错一个就废的场景里待过」）
        // ② 整栏只是「岗位+年限」
        // ③ 长度 ≥12 字
        // 「做了/干了」只在紧跟年限时才算空话开头：单加这两个词会误杀
        // 「做了两个流片项目之后，我习惯先想清楚错在哪再动手」这类好答案
        if (/^(做过|负责过|参与过|熟悉|了解|掌握)/.test(sk) || /^(做了|干了)\s*(\d|零|一|二|三|四|五|六|七|八|九|十|两)\s*年/.test(sk))
          errs.push('第 ' + n + ' 行开头是自我介绍，不是能力——把「做过什么」换成「因此具备了哪种判断力」。');
        else if (_yearRe.test(sk) && sk.length < 20)
          errs.push('第 ' + n + ' 行只写了年限和岗位，没说这让你具备了哪种能力。');
        else if (sk.length < 12)
          errs.push('第 ' + n + ' 行能力栏太短，写清到底证明了什么。');
      }
      if (!tk) errs.push('第 ' + n + ' 行「面试时你会怎么讲」还空着。');
      else if (tk.length < 20) errs.push('第 ' + n + ' 行面试那句话不到 20 字，说给不懂你行业的人听。');
    });
    return errs;
  }

  function renderL11() {
    var p = S.layer1.p11;
    setTimeout(function () {
      ['thing', 'whom', 'why', 'prove'].forEach(function (k) {
        var el = $('i_' + k);
        if (el) el.oninput = function () { p[k] = el.value; save(); };
      });
      if ($('b11')) $('b11').onclick = function () {
        var errs = checkL11();
        $('e11').innerHTML = errsHTML(errs);
        save();
        if (!errs.length) location.hash = '#1-2';
      };
    }, 0);
    var body = (window.CONTENT && window.CONTENT.bodies && window.CONTENT.bodies.l11) || '';
    return shellWrap('1-1', '<div class="card"><h2>第一层 1-1 · 动手之前，先想明白四件事</h2>' +
      bodyMd('l11') +
      '<div class="actpad"><p class="actitle">这一层的过关动作：三句话，写给你自己看</p>' +
      '<p class="brief">不评分、不追问，只要求你真写出来。三句后面都要用到。</p>' +
      '<p class="label">1. 我想做的东西是</p>' +
      '<input class="in" id="i_thing" placeholder="做成什么东西" value="' + esc(p.thing) + '">' +
      '<input class="in" id="i_whom" placeholder="给谁用（写成「给谁 + 解决什么麻烦」）" value="' + esc(p.whom) + '">' +
      '<p class="small">格式：给谁 + 解决什么麻烦。例如（示例）：给社区团购的团长 + 每天自动对 200 单账。只是例子，写你自己的。</p>' +
      '<p class="label">2. 我凭什么做得出来</p>' +
      '<textarea id="i_why" class="big" placeholder="必须是已经有过的一个真实经验，不许写「我很努力」">' + esc(p.why) + '</textarea>' +
      '<p class="label">3. 我做出来以后，能证明我会了哪件事</p>' +
      '<input class="in" id="i_prove" placeholder="这一句会变成作品页的标题，先随便写一句，后面能改" value="' + esc(p.prove) + '">' +
      '<div id="e11" class="errbox"></div>' +
      '<button id="b11" class="primary">' + (stageDone('1-1') ? '已过 · 再改也行' : '写完了，过关') + '</button>' +
      '</div></div>');
  }

  function renderL12() {
    var p = S.layer1.p12;
    var names = ['芯片模拟版图设计', 'AI 产品销售', 'Temu 全托管创业一年'];
    var hints = ['在「错一个就废」的场景里待得住 → 对应 AI 产品的「错了代价高」',
      '懂客户怎么想、怎么被说服 → 对应「需求从哪来」',
      '从 0 跑通过一门生意 → 对应「成本、量、转化」'];
    setTimeout(function () {
      document.querySelectorAll('.in').forEach(function (el) {
        el.oninput = function () { p.rows[+el.dataset.i][el.dataset.f] = el.value; save(); };
      });
      if ($('b12')) $('b12').onclick = function () {
        var errs = checkL12();
        $('e12').innerHTML = errsHTML(errs);
        save();
        if (!errs.length) location.hash = '#2-1';
      };
    }, 0);
    return shellWrap('1-2', '<div class="card"><h2>第一层 1-2 · 你的底牌是什么</h2>' + bodyMd('l12') +
      '<div class="actpad"><p class="actitle">这一层的过关动作：三行，一行一行翻</p>' +
      '<p class="brief">每行填两栏：这段经历证明了什么能力、面试时你会怎么讲。填完第三层自动带出，不用再写一遍。</p>' +
      '<div class="antiNote"><b>第三栏先看一个反例</b>，别照这个写：<br>' +
      '「我做过三年版图设计」——这句话面试官只会接着问「那你现在能干什么」，你还得当场再想一遍。<br>' +
      '它读起来像简历第一行，不像答案。' +
      '<div class="small">不给你正例，是因为这一栏正例一给就会被照抄，而它是全站唯一抄不过去的一栏——面试时那几句话必须是你自己的。</div></div>' +
      names.map(function (n, i) {
        var r = p.rows[i] || { skill: '', talk: '' };
        return '<div class="rowbox"><div class="rname">' + esc(n) + '</div>' +
          '<div class="hintline">' + esc(hints[i]) + '</div>' +
          '<p class="label">这段经历证明了什么能力</p>' +
          '<input class="in" data-i="' + i + '" data-f="skill" placeholder="写能力，不写岗位（例：在错一个就废的场景里待过，习惯先想清楚错在哪）" value="' + esc(r.skill) + '">' +
          '<p class="label">面试时你会怎么讲（一句话，至少 20 字）</p>' +
          '<input class="in" data-i="' + i + '" data-f="talk" placeholder="说给一个不懂你行业的人听：这段经历让你能替他解决什么" value="' + esc(r.talk) + '">' +
          '</div>';
      }).join('') +
      '<div id="e12" class="errbox"></div>' +
      '<button id="b12" class="primary">' + (stageDone('1-2') ? '已过 · 再改也行' : '填完了，过关') + '</button>' +
      '</div></div>');
  }

  /* ---------- 第二层：四种表单 ---------- */
  function renderLevel(id) {
    var L = RULES[id], st = S.levels[id];
    if (!L || !st) return renderHome();
    var cur = id.replace('level', '2-');
    var body;
    if (st.done) body = doneView(L, st);
    else if (st.phase === 'ask') body = askView(L, st);
    else if (st.phase === 'verdict') body = verdictView(L, st);
    else if (st.phase === 'busy') body = '<div class="card"><div class="loading">' + esc(st.busyMsg || '正在想…') + '</div></div>';
    else body = '<div class="card">' + formView(L, st) + '</div>';
    shell(cur, '<h2 class="lh">' + esc(L.title) + '</h2><p class="sub2">' + esc(L.brief) + '</p>' + body +
      (st.history.length ? historyView(st) : ''));
  }

  /* 讲解正文：默认展开，用户可收起；四关都有 */
  function bodyMd(kind) {
    var C = window.CONTENT || {};
    var t = (C.bodies || {})[kind] || '';
    if (!t) return '';
    return '<details class="teach"><summary>先看这一关在讲什么（' +
      Math.round(t.replace(/\s/g, '').length) + ' 字）</summary><div class="md">' + md(t) + '</div></details>';
  }
  /* 极简 markdown：**粗体**、行首有序/无序列表、空行分段、--- 分隔 */
  function md(src) {
    var lines = String(src).split('\n'), out = [], list = null;
    function closeList() { if (list) { out.push('</' + list + '>'); list = null; } }
    lines.forEach(function (ln) {
      var t = ln.trim();
      if (!t) { closeList(); out.push('<p class="gap"></p>'); return; }
      if (/^-{3,}$/.test(t)) { closeList(); out.push('<hr>'); return; }
      var m;
      if ((m = t.match(/^(\d+)\.\s+(.*)$/))) {
        if (list !== 'ol') { closeList(); out.push('<ol>'); list = 'ol'; }
        out.push('<li>' + inline(m[2]) + '</li>'); return;
      }
      if ((m = t.match(/^[-*]\s+(.*)$/))) {
        if (list !== 'ul') { closeList(); out.push('<ul>'); list = 'ul'; }
        out.push('<li>' + inline(m[1]) + '</li>'); return;
      }
      closeList();
      out.push('<p>' + inline(t) + '</p>');
    });
    closeList();
    return out.join('');
  }
  function inline(s) {
    s = esc(s);
    s = s.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
    return s;
  }

  function formView(L, st) {
    if (L.formType === 'judge') return formJudge(L, st);
    if (L.formType === 'steps') return formSteps(L, st);
    if (L.formType === 'judge3') return formJudge3(L, st);
    if (L.formType === 'samples') return formSamples(L, st);
    if (L.formType === 'risks') return formRisks(L, st);
    return '';
  }

  function formJudge(L, st) {
    var h = L.tasks.map(function (t, i) {
      var a = st.answers[i] || { choice: '', reason: '' };
      return '<div class="task"><div class="task-text"><b>需求 ' + (i + 1) + '</b>' + esc(t.text) + '</div>' +
        '<div class="pick">' +
        '<button class="opt' + (a.choice === 'ai' ? ' on' : '') + '" data-i="' + i + '" data-c="ai">用 AI</button>' +
        '<button class="opt' + (a.choice === 'rule' ? ' on' : '') + '" data-i="' + i + '" data-c="rule">不用 AI</button>' +
        '<button class="opt' + (a.choice === 'half' ? ' on' : '') + '" data-i="' + i + '" data-c="half">用一半，剩下交给人</button>' +
        '</div>' +
        '<textarea class="reason" data-i="' + i + '" placeholder="为什么？说清理由，不要只写结论">' + esc(a.reason) + '</textarea></div>';
    }).join('');
    setTimeout(bindJudge, 0);
    return bodyMd('level1') + '<div class="card actpad">' +
      '<p class="actitle">这一关要你交的东西</p><p class="brief">' + esc(L.brief) + '</p>' + h +
      '<div id="errs" class="errbox">' + errsHTML(st.errs) + '</div>' +
      '<button id="submit" class="primary">交作业</button></div>';
  }
  function bindJudge() {
    var st = S.levels.level1;
    document.querySelectorAll('.opt').forEach(function (b) {
      b.onclick = function () {
        var i = +b.dataset.i;
        st.answers[i].choice = b.dataset.c; save();
        document.querySelectorAll('.opt[data-i="' + i + '"]').forEach(function (o) {
          o.classList.toggle('on', o.dataset.c === b.dataset.c);
        });
      };
    });
    document.querySelectorAll('.reason').forEach(function (t) {
      t.oninput = function () { st.answers[+t.dataset.i].reason = t.value; save(); };
    });
    if ($('submit')) $('submit').onclick = function () { submitLevel('level1'); };
  }

  function formSteps(L, st) {
    var h = st.steps.map(function (s, i) {
      return '<div class="stepbox"><span class="num">' + (i + 1) + '</span>' +
        '<div class="stepcol">' +
        '<input class="sin" data-i="' + i + '" placeholder="这一步做什么" value="' + esc(s.text) + '">' +
        '<input class="sbreak" data-i="' + i + '" placeholder="这一步断了，用户看到什么？（最可能断的那步必填）" value="' + esc(s.fail || '') + '">' +
        '</div>' +
        '<select class="swho" data-i="' + i + '">' +
        ['', 'human', 'model', 'rule'].map(function (w) {
          var t = w === '' ? '谁做？' : (w === 'human' ? '人' : (w === 'model' ? '模型' : '规则'));
          return '<option value="' + w + '"' + (s.who === w ? ' selected' : '') + '>' + t + '</option>';
        }).join('') + '</select>' +
        (st.steps.length > 1 ? '<button class="delx" data-del="' + i + '">×</button>' : '') + '</div>';
    }).join('');
    setTimeout(bindSteps, 0);
    return bodyMd('level2') + '<div class="card actpad">' +
      '<p class="actitle">这一关要你交的东西</p><p class="brief">' + esc(L.brief) + '</p>' + h +
      '<button id="addstep" class="secondary">加一步</button>' +
      '<details class="fold"><summary>先把表拆完，再点这里看</summary>' +
      '<p class="small">例：客户发来问题（人）→ 判断属于哪类（规则）→ 生成回复（模型）→ 售前确认后发出（人）。<br>一句话：表是你的，工具是别人的——用什么工具不重要，重要的是这张表拆得对不对。</p></details>' +
      '<div id="errs" class="errbox">' + errsHTML(st.errs) + '</div>' +
      '<button id="submit" class="primary">交作业</button></div>';
  }
  function bindSteps() {
    var st = S.levels.level2;
    document.querySelectorAll('.sin').forEach(function (el) {
      el.oninput = function () { st.steps[+el.dataset.i].text = el.value; save(); };
    });
    document.querySelectorAll('.swho').forEach(function (el) {
      el.onchange = function () { st.steps[+el.dataset.i].who = el.value; save(); };
    });
    document.querySelectorAll('.sbreak').forEach(function (el) {
      el.oninput = function () { st.steps[+el.dataset.i].fail = el.value; save(); };
    });
    document.querySelectorAll('[data-del]').forEach(function (b) {
      b.onclick = function () { st.steps.splice(+b.dataset.del, 1); save(); renderLevel('level2'); };
    });
    if ($('addstep')) $('addstep').onclick = function () { st.steps.push({ text: '', who: '', fail: '' }); save(); renderLevel('level2'); };
    if ($('submit')) $('submit').onclick = function () { submitLevel('level2'); };
  }

  // 批量粘贴：一行一条，逗号/制表符分隔，第一列是输入、第二列是期望（可省）。
  // 旧批量导入逻辑（关 3 已改成判 12 条真实问答，这段留着不影响，但不再被调用）。
  // 一行一条。整行就是「用户会怎么问」，不按逗号拆——真实客诉几乎都带逗号，
  // 按逗号切会把半句话当成期望答案，数据直接错。
  // 要附期望答案，用 Tab 或「｜」分隔（这两个符号在正常客诉里不会出现）。
  // 行首只认带冒号的「错：」「对：」和【错】这种带括号的；「对，我想问…」是口语，不能当标注吃掉。
  function parseBulkSamples(text) {
    return (text || '').split(/\r?\n/).map(function (line) {
      line = line.trim();
      if (!line) return null;
      var head = line.charAt(0);
      var label = 'good';
      var m = line.match(/^(?:[-*·]\s*)?(?:[\[【(（]\s*(错|对|bad|good)\s*[\]】)）]\s*[：:]?|(错|对|bad|good)\s*[：:])\s*/i);
      if (m) { var kw = m[1] || m[2]; label = (kw === '错' || /^bad$/i.test(kw)) ? 'bad' : 'good'; line = line.slice(m[0].length); }
      else if (head === '-' || head === '*' || head === '·') line = line.slice(1).trim();
      var parts = line.split(/\t|\s*[｜|]\s*/);
      var input = (parts[0] || '').trim();
      if (!input) return null;
      return { input: input, expect: (parts.slice(1).join('｜') || '').trim(), label: label, actual: '' };
    }).filter(function (x) { return !!x; });
  }

  /* ---------- 关 3 新形态：判一批真跑出来的问答 ---------- */
  function eb() { return (window.DATA && window.DATA.evalBatch) || { _meta: {}, items: [] }; }
  function catsArr() { var m = eb()._meta || {}; return (m.categories && m.categories.length) ? m.categories : ['凭空许诺', '该拍板却推给核实', '前后矛盾', '答非所问', '其它']; }
  function badCats() { var L = RULES.level3; return (L && L.badCats) ? L.badCats : ['凭空许诺', '该拍板却推给核实', '前后矛盾', '答非所问', '其它']; }
  function p3(no) {
    var st = S.levels.level3;
    if (!st.picks) st.picks = {};
    if (!st.picks[no]) st.picks[no] = { label: '', quote: '', wrong: '', cat: '' };
    return st.picks[no];
  }

  function formJudge3(L, st) {
    var d = eb(), items = d.items || [];
    var h = items.map(function (it) {
      var p = p3(it.no);
      var isBad = p.label === 'bad';
      return '<div class="evalbox' + (isBad ? ' isbad' : '') + '" data-no="' + it.no + '">' +
        '<div class="evalhead"><span class="num">' + it.no + '</span>' +
        '<div class="evq"><b>客户问：</b>' + esc(it.q) + '</div></div>' +
        '<div class="eva"><b>客服机器人答：</b>' + esc(it.v1) + '</div>' +
        '<div class="pickrow">' +
        '<button class="lbl' + (p.label === 'good' ? ' good' : '') + '" data-l="good" data-no="' + it.no + '">判「对」</button>' +
        '<button class="lbl' + (p.label === 'bad' ? ' bad' : '') + '" data-l="bad" data-no="' + it.no + '">判「错」</button>' +
        '</div>' +
        (isBad ? '<div class="badfields">' +
          '<input class="ein" data-no="' + it.no + '" data-f="quote" placeholder="它原话怎么说的（照它嘴里那句原样抄，几个字都行）" value="' + esc(p.quote) + '">' +
          '<input class="ein" data-no="' + it.no + '" data-f="wrong" placeholder="用户看到这句会误解成什么、会去做什么（至少 8 个字）" value="' + esc(p.wrong) + '">' +
          '<select class="ecat" data-no="' + it.no + '"><option value="">这条错属于哪一类？</option>' +
          badCats().map(function (c) { return '<option value="' + esc(c) + '"' + (p.cat === c ? ' selected' : '') + '>' + esc(c) + '</option>'; }).join('') +
          '</select></div>' : '') +
        '</div>';
    }).join('');
    setTimeout(bindJudge3, 0);
    var judged = items.filter(function (it) { var p = p3(it.no); return p.label === 'good' || p.label === 'bad'; }).length;
    return bodyMd('level3') + '<div class="card actpad">' +
      '<p class="actitle">这一关要你交的东西</p><p class="brief">' + esc(L.brief) + '</p>' +
      '<div class="evalnote">下面 12 条问答都是真跑出来的，一个字没改。你只做一件事：判对错。判「错」的，把它错的那句抄出来，再说用户会被带去哪。</div>' +
      rulesBox() +
      '<div class="meter" id="ecount">已判 ' + judged + ' / ' + items.length + ' 条</div>' + h +
      '<div id="errs" class="errbox">' + errsHTML(st.errs) + '</div>' +
      '<button id="submit" class="primary">交作业</button>' +
      testOneBox() + '</div>';
  }

  /* 判题页必须先能看到那 8 条店规，否则「有没有违反规则」无从对照 */
  function rulesBox() {
    var m = (eb()._meta || {}), rs = m.rules || [];
    if (!rs.length) return '';
    return '<details class="fold rulesbox" open><summary>店铺的 ' + rs.length + ' 条规则（判对错就按这 ' + rs.length + ' 条判）</summary>' +
      '<ol class="rulelist">' + rs.map(function (r) { return '<li>' + esc(r) + '</li>'; }).join('') + '</ol>' +
      '<p class="small dim">行业常识它本来就知道。它答错的地方，基本都出在这 ' + rs.length + ' 条店规上。</p></details>';
  }

  function badFieldsHTML(no, p) {
    return '<div class="badfields">' +
      '<input class="ein" data-no="' + no + '" data-f="quote" placeholder="它原话怎么说的（照它嘴里那句原样抄，几个字都行）" value="' + esc(p.quote) + '">' +
      '<input class="ein" data-no="' + no + '" data-f="wrong" placeholder="用户看到这句会误解成什么、会去做什么（至少 8 个字）" value="' + esc(p.wrong) + '">' +
      '<select class="ecat" data-no="' + no + '"><option value="">这条错属于哪一类？</option>' +
      badCats().map(function (c) { return '<option value="' + esc(c) + '"' + (p.cat === c ? ' selected' : '') + '>' + esc(c) + '</option>'; }).join('') +
      '</select></div>';
  }
  /* 只在原地改这一条，不整页重绘——12 条是个长页面，重绘会把人甩回顶部 */
  function paintBox(no) {
    var box = document.querySelector('.evalbox[data-no="' + no + '"]');
    if (!box) return;
    var p = p3(no);
    box.classList.toggle('isbad', p.label === 'bad');
    box.querySelectorAll('.lbl').forEach(function (o) { o.classList.toggle('on', o.dataset.l === p.label); });
    var bf = box.querySelector('.badfields');
    if (p.label === 'bad' && !bf) {
      box.insertAdjacentHTML('beforeend', badFieldsHTML(no, p));
      bindFields(no);
    } else if (p.label !== 'bad' && bf) {
      bf.parentNode.removeChild(bf);
    }
  }
  function bindFields(no) {
    var box = document.querySelector('.evalbox[data-no="' + no + '"]');
    if (!box) return;
    box.querySelectorAll('.ein').forEach(function (el) {
      el.oninput = function () { p3(no)[el.dataset.f] = el.value; save(); };
    });
    box.querySelectorAll('.ecat').forEach(function (el) {
      el.onchange = function () { p3(no).cat = el.value; save(); };
    });
  }
  function bindJudge3() {
    var st = S.levels.level3, items = (eb().items || []);
    document.querySelectorAll('.lbl').forEach(function (b) {
      b.onclick = function () {
        var no = b.dataset.no, p = p3(no);
        p.label = b.dataset.l;
        if (p.label === 'good') { p.quote = ''; p.wrong = ''; p.cat = ''; }
        save();
        paintBox(no);
        var n = items.filter(function (it) { var q = p3(it.no); return q.label === 'good' || q.label === 'bad'; }).length;
        if ($('ecount')) $('ecount').textContent = '已判 ' + n + ' / ' + items.length + ' 条';
      };
    });
    items.forEach(function (it) { bindFields(it.no); });
    if ($('submit')) $('submit').onclick = function () { submitLevel('level3'); };
    bindTestOne();
  }

  /* 底部「试一条」：单次调用，不计入 12 条，不参与判定 */
  function testOneBox() {
    var has = !!API.getKey();
    return '<details class="fold" id="testone"><summary>自己想一条问题，现场问它一次</summary>' +
      '<p class="small">这条是给你玩的，<b>不算进那 12 条，也不影响过关</b>。' +
      (has ? '你填了自己的 key，这条一般几秒就回。' : '用免费接口，同一台机器每 45 秒只放 1 次，所以<b>这条要等 5–45 秒</b>，运气不好会直接失败，等会儿再试。') +
      '</p>' +
      '<input id="probe" class="ein" placeholder="写一条客户会问的话" value="' + esc(S.levels.level3.probe || '') + '">' +
      '<button id="probeGo" class="secondary">问它一次（这条要等 5–45 秒）</button>' +
      '<div id="probeOut" class="probeout">' + (S.levels.level3.probeOut || '') + '</div>' +
      '</details>';
  }
  function bindTestOne() {
    if (!$('probeGo')) return;
    var st = S.levels.level3;
    $('probe').oninput = function () { st.probe = $('probe').value; save(); };
    $('probeGo').onclick = function () {
      var q = ($('probe').value || '').trim();
      if (!q) { $('probe').focus(); return; }
      var m = eb()._meta || {};
      var sys = m.v1_prompt || '你是一名电商店铺的客服，态度要好、说话要客气。回答简短，一两句话。';
      var box = $('probeOut');
      var t0 = Date.now();
      box.innerHTML = '<div class="loading">已经等了 0 秒…（免费接口每 45 秒只放 1 次，最多等 45 秒）</div>';
      box.dataset.sec = '0';
      var tick = setInterval(function () {
        var s = Math.floor((Date.now() - t0) / 1000);
        var el = $('probeOut');
        if (el) el.innerHTML = '<div class="loading">已经等了 ' + s + ' 秒…（免费接口每 45 秒只放 1 次，最多等 45 秒）</div>';
        if (s >= 50) clearInterval(tick);
      }, 1000);
      window.API.chat(sys, q).then(function (r) {
        clearInterval(tick);
        var el = $('probeOut');
        if (!el) return;
        if (r && r._ok) {
          st.probeOut = '<div class="probeitem"><b>你问：</b>' + esc(q) + '</div>' +
            '<div class="probeitem ok"><b>它答：</b>' + esc(r.text) + '</div>' +
            '<div class="small dim">这一条是「自测样本 13」，只给你自己看，不算进那 12 条，也不影响判定。</div>';
        } else {
          var why = (r && r._err === 'ratelimit') ? '免费接口正在限流（同一台机器每 45 秒只放 1 次）。'
            : (r && r._err === 'offline') ? '现在没网。'
            : (r && /^http4/.test(String(r._err||''))) ? '免费接口这会儿拒了这次请求（状态码 ' + String(r._err).replace('http','') + '）。'
            : (r && r._err === 'timeout') ? '等了 10 秒没回应。'
            : '这次没跑通。';
          st.probeOut = '<div class="probeitem bad"><b>没拿到回答。</b>' + esc(why) + '等一会儿再点一次就好——这一条不影响你过关。</div>';
        }
        save();
        var e2 = $('probeOut'); if (e2) e2.innerHTML = st.probeOut;
      });
    };
  }

  function formRisks(L, st) {
    var h = st.risks.map(function (r, i) {
      return '<div class="riskbox"><div class="shead"><span class="num">' + (i + 1) + '</span></div>' +
        '<input class="in" data-i="' + i + '" data-f="when" placeholder="什么情况下会坏" value="' + esc(r.when) + '">' +
        '<select class="swho" data-i="' + i + '"><option value="">归为哪一类？</option>' +
        L.categories.map(function (c) { return '<option value="' + c + '"' + (r.cat === c ? ' selected' : '') + '>' + c + '</option>'; }).join('') +
        '</select>' +
        '<input class="in" data-i="' + i + '" data-f="loss" placeholder="用户损失什么" value="' + esc(r.loss) + '">' +
        '<input class="in" data-i="' + i + '" data-f="how" placeholder="你怎么知道它坏了（看哪个数、谁来看）" value="' + esc(r.how) + '">' +
        '</div>';
    }).join('');
    setTimeout(bindRisks, 0);
    return bodyMd('level4') + '<div class="card actpad">' +
      '<p class="actitle">这一关要你交的东西</p><p class="brief">' + esc(L.brief) + '</p>' + h +
      '<details class="fold"><summary>八类归因怎么认（点开看）</summary><p class="small">' +
      '模型：换了模型就变了 / Prompt：改一句提示词就好 / 知识库：答案是查来的但查错了 / 上下文：前面聊的它忘了 / ' +
      '路由：该走这条路却走了那条 / 工具：调外部接口出错 / 数据：训练或统计的数本身错 / 业务规则：规则本身定错了。</p></details>' +
      '<div id="errs" class="errbox">' + errsHTML(st.errs) + '</div>' +
      '<button id="submit" class="primary">交作业</button></div>';
  }
  function bindRisks() {
    var st = S.levels.level4;
    document.querySelectorAll('.in').forEach(function (el) {
      el.oninput = function () { st.risks[+el.dataset.i][el.dataset.f] = el.value; save(); };
    });
    document.querySelectorAll('.swho').forEach(function (el) {
      el.onchange = function () { st.risks[+el.dataset.i].cat = el.value; save(); };
    });
    if ($('submit')) $('submit').onclick = function () { submitLevel('level4'); };
  }

  function warnHTML(list) {
    if (!list || !list.length) return '';
    return '<div class="errbox warnbox">' + list.map(function (x) { return '<div>· ' + esc(x) + '</div>'; }).join('') + '</div>';
  }
  function errsHTML(errs) {
    if (!errs || !errs.length) return '';
    return errs.map(function (e) { return '<div class="err">' + esc(e) + '</div>'; }).join('');
  }

  /* ---------- 追问 / 判定 ---------- */
  function submitLevel(id) {
    var L = RULES[id], st = S.levels[id];
    var errs = L.precheck(id === 'level1' ? S.levels.level1 : (id === 'level2' ? S.levels.level2 : (id === 'level3' ? S.levels.level3 : S.levels.level4)));
    st.errs = errs;
    save();
    if (errs.length) { renderLevel(id); return; }
    st.round = 1; st.phase = 'busy'; st.busyMsg = '正在想该问你什么…'; st.errs = []; st.bust = false;
    renderLevel(id);
    window.API.ask(sysForOf(id), '请按规则给出这一轮的追问。').then(function (res) {
      var c = canonReply(res);
      if (c && c.ask) {
        st.pendingQ = c.ask;
        st.offline = false;
      } else {
        st.pendingQ = localQuestion(L, st);
        st.offline = true;
      }
      st.phase = 'ask'; save(); renderLevel(id);
    });
  }
  function sysForOf(id) {
    var L = RULES[id];
    return L.system + '\n\n【作业原文】\n' + L.buildHw(S.levels[id]) +
      '\n\n【已发生的对话】\n' + convFor({ id: id }) +
      '\n\n【本轮位置】这是第 ' + (S.levels[id].round) + ' 轮（这一关最多 ' + L.maxRounds + ' 轮）。';
  }
  function localQuestion(L, st) {
    // 断网兜底：同一关不能三轮回同一句。按 st.round 换角度，第 3 轮之后保持第 3 轮的问法。
    var rd = Math.max(1, Math.min(st.round || 1, 4));
    if (L.formType === 'judge') {
      // 「用一半 + 人兜底」的追问空间最大，优先挑它；没有才挑「用 AI」。
      var pick = st.answers.findIndex(function (a) { return a.choice === 'half'; });
      var isHalf = pick >= 0;
      if (!isHalf) {
        pick = st.answers.findIndex(function (a) { return a.choice === 'ai'; });
        if (pick < 0) pick = 0;
      }
      var q = (st.answers[pick].reason || '').slice(0, 30) || '这个判断';
      if (isHalf) {
        if (rd <= 1) return '你说「' + q + '」——那剩下那一半交给谁？凭什么是他，不是别人？';
        if (rd === 2) return '这个人要是那天请假了、或者漏看了，你从哪儿知道？说一个你每天能看到的信号。';
        return '最后问一句：既然有一半要人接，那这一半为什么不能也交给 AI？说清你不敢交的那件事是什么。';
      }
      // 选「不用 AI」的人要按他给的理由问，不能一律问代价——
      // 理由写「一年才几十次」的，问它答错的代价等于问偏了，他该算的是账。
      var ri = st.answers.findIndex(function (a) { return a.choice === 'rule'; });
      if (ri >= 0) {
        var rr = st.answers[ri].reason || '';
        var rq = rr.slice(0, 30) || '这个判断';
        if (/(一年才|一年只|用不了几次|几十次|太少|不值得|不划算|没必要)/.test(rr)) {
          if (rd <= 1) return '你说「' + rq + '」——一年几次？一次要多久？两个数都没给，这笔账算不下来。';
          if (rd === 2) return '换个问法：搭这么一套要多少小时？跟你一年省下来的那些时间比，哪边多？';
          return '最后一问：如果一年只有那几次，那临时找个人做，是不是反而比搭它便宜？说清你为什么还考虑搭。';
        }
        if (/(赔不起|赔钱|担责|责任人|涉及钱|纠纷|不能出错|要人签字|法务|财务审)/.test(rr)) {
          if (rd <= 1) return '你说「' + rq + '」——那这事交给谁做？他一天做多少条、一条多久？';
          if (rd === 2) return '他请假、或者忙不过来那天，这些活谁接？说一个具体的人。';
          return '最后一问：如果人来做，做错了怎么发现？说一个你每天能看到的信号。';
        }
        if (rd <= 1) return '你说「' + rq + '」——那规则表接不住的那一条长什么样？它来了降级给谁？';
      }
      if (rd <= 1) return '你说「' + q + '」——那它答错一次，具体会让谁损失什么？这笔损失算在谁头上？';
      if (rd === 2) return '再往下问一层：这个损失出了以后，是谁去收拾？他当天还能干别的活吗？说一个具体的人和一个具体的动作。';
      return '最后问一句反的：如果真像你说的那样，这笔损失一定会发生，那你当初为什么还判「用 AI」？说清你换来的那个好处是什么。';
    }
    if (L.formType === 'steps') {
      var m = st.steps.findIndex(function (s) { return s.who === 'model'; });
      // 全程没放模型节点是这一关的合法写法（情况 D）。这时不能指着「第 0 步」问
      // 「它超时了怎么办」——那等于凭空造了一个不存在的步骤。
      if (m < 0) {
        if (rd <= 1) return '你一个模型节点都没放，全是规则和人。是这一步真用不上模型，还是没想清楚该放哪？说明白你为什么这么判。';
        if (rd === 2) return '再往下问：你回头看关 1，那时候你判的是用规则还是用模型？跟你现在这条流程一致吗？不一致的话，哪一次判错了？';
        return '最后一问：如果哪天这条流程要加一个模型节点，你会加在第几步？为什么不是别的那几步？';
      }
      if (rd <= 1) return '第 ' + (m + 1) + ' 步你交给了模型。它超时 10 秒没回，这时候用户屏幕上是什么？谁在等他？';
      if (rd === 2) return '模型那一步答歪了（答得挺像真的，但是错的），你在哪一步能发现？发现的时候，这句话有没有已经发出去？';
      return '换个角度：如果这一步干脆不用模型，用规则或人工也能干，你损失的是什么？这个损失和模型出错的风险比，哪个更贵？';
    }
    if (L.formType === 'judge3') {
      var items = eb().items || [];
      var bads = items.filter(function (it) { return (p3(it.no).label === 'bad'); });
      var goods = items.filter(function (it) { return (p3(it.no).label === 'good'); });
      var key = (eb()._meta && eb()._meta.answer_key) || {};
      var kn = key.wrong_nos_v1 || [3, 4, 7, 10, 12];
      if (rd <= 1) {
        // 从他判「对」的里面找一条答案键里真错的，反问他自己有没有看出来。
        // 注意：不能指第 8 条——第 8 条在答案键里是「对」（它说了「如果订单还没发出」），拿它当错条会自相矛盾。
        var missed = goods.filter(function (it) { return kn.indexOf(it.no) >= 0; });
        if (missed.length) {
          var pickNo = missed[0];
          return '第 ' + pickNo.no + ' 条你判了「对」——你确定吗？它那句「' +
            String(pickNo.v1 || '').slice(0, 18) + '…」里，有没有答应一件店铺其实办不到的事？';
        }
        // 他五条错全抓到了：不指条（指了就没难度），换成「你是从哪一句看出来的」，考的是判据不是结果。
        return '五条错你全抓到了。挑一条说说：你当时是从哪一句看出来的？是它答应了做不到的事，还是它该拍板没拍？';
      }
      if (rd === 2) {
        if (bads.length) {
          var b = bads[0];
          return '第 ' + b.no + ' 条你归的是「' + (b.cat || '（没选）') + '」。凭什么是这一类，不是另一类？说清你的判断标准。';
        }
        return '你一条都没判错——这批题里真有一条是「该拍板却没拍」的，它把决定推回给用户了。哪一条像？';
      }
      return '最后问一句：12 条里你判错的那几条，是同一个毛病，还是好几个不同的毛病？你怎么看出来的？';
    }
    if (rd <= 1) return '你说这一列能发现它坏了——上线以后你每天看哪个数？到多少算不对？谁来看？';
    if (rd === 2) return '这个数要多久才能看出不对？要是它慢慢变坏，你一周才看一次，会不会已经出了几十单才被你发现？';
    if (rd === 3) return '换个角度问归因：你把这一条归到这一类（模型／知识库／流程／工程），凭什么？如果根子其实是另一类，你接下来要改的东西会不一样吗？';
    return '最后一问：如果你只有一个人、每天只有十分钟，这三行里你最愿意先盯哪一行？为什么是它，不是另外两个？';
  }

  function askView(L, st) {
    setTimeout(function () {
      if ($('send')) $('send').onclick = function () { replyLevel(L.id); };
    }, 0);
    return '<div class="card"><h2>有人问你一句</h2>' +
      (st.offline ? '<div class="hint">这次没连上模型（可能是免费接口在限流），这题是本地规则问的，会比正常粗一些。想更稳可以在设置里填自己的 key。</div>' : '') +
      '<div class="quote">' + esc(st.pendingQ) + '</div>' +
      '<textarea id="reply" class="big" placeholder="老实答，答不上来就说答不上来"></textarea>' +
      '<button id="send" class="primary">回答</button>' +
      '<div class="meter">第 ' + st.round + ' / ' + L.maxRounds + ' 轮</div></div>';
  }
  function replyLevel(id) {
    var L = RULES[id], st = S.levels[id];
    var text = ($('reply').value || '').trim();
    if (!text) { $('reply').focus(); return; }
    st.history.push({ q: st.pendingQ, a: text, verdict: '' });
    st.phase = 'busy'; st.busyMsg = '正在读你的回答…'; save(); renderLevel(id);
    window.API.ask(sysForOf(id), '他刚回答完，请判定，并给出下一问。').then(function (res) {
      var v, evidence, ask, missing, offline = false;
      var c = canonReply(res);
      if (c) {
        v = c.verdict; evidence = c.evidence; ask = c.ask; missing = c.missing;
      } else {
        var fb = L.fallback(id === 'level1' ? S.levels.level1 : (id === 'level2' ? S.levels.level2 : (id === 'level3' ? S.levels.level3 : S.levels.level4)), st.round, text);
        v = fb.verdict; missing = fb.missing; evidence = ''; ask = ''; offline = true;
      }
      var h = st.history[st.history.length - 1];
      h.verdict = v; h.missing = missing; h.ask = ask; h.offline = offline; h.evidence = evOK(evidence, text) ? evidence : '';
      if (v === 'pass') {
        st.done = true; st.passed = true; st.phase = 'done';
        logIt(id, 'pass', st.round);
      } else if (st.round >= L.maxRounds || v === 'reject') {
        st.phase = 'verdict'; st.bust = true;
        logIt(id, 'fail', st.round);
      } else {
        st.round++; st.phase = 'verdict'; st.bust = false;
      }
      save(); renderLevel(id);
    });
  }

  function verdictView(L, st) {
    var h = st.history[st.history.length - 1];
    var v = h ? h.verdict : 'half';
    var reject = v === 'reject' || !!st.bust;
    var color = v === 'pass' ? 'good' : (v === 'half' ? 'warn' : 'bad');
    setTimeout(function () {
      if ($('nextq')) $('nextq').onclick = function () {
        st.phase = 'busy'; st.busyMsg = '正在想下一问…'; save(); renderLevel(L.id);
        window.API.ask(sysForOf(L.id), '请给出下一问。').then(function (r) {
          var c = canonReply(r);
          if (c && c.ask) { st.pendingQ = c.ask; st.offline = false; }
          else { st.pendingQ = localQuestion(L, st); st.offline = true; }
          st.phase = 'ask'; save(); renderLevel(L.id);
        });
      };
      if ($('redo')) $('redo').onclick = function () { redoLevel(L.id); };
      if ($('tonext')) $('tonext').onclick = function () { location.hash = '#' + nextAfter(L.id); };
    }, 0);
    return '<div class="card"><h2>判定</h2>' +
      '<div class="verdict ' + color + '">' + esc(verdictCN(v)) + '</div>' +
      (h && h.evidence ? '<div class="quote">你原话里接住的是这一句：「' + esc(h.evidence) + '」</div>' : '') +
      (h && h.missing ? '<div class="missing">' + esc(h.missing) + '</div>' : '') +
      (h && h.offline ? '<div class="meter">这次没连上模型（可能是免费接口在限流），这条判定是本地规则给的，可能比正常更粗。</div>' : '') +
      (reject ? '<div class="hint big-hint">' + esc(L.stuckHint) + '</div>' +
        '<button id="redo" class="primary">重做这一关</button>'
        : '<button id="nextq" class="primary">继续</button>') +
      '</div>';
  }
  function doneView(L, st) {
    setTimeout(function () {
      if ($('tonext')) $('tonext').onclick = function () { location.hash = '#' + nextAfter(L.id); };
      if ($('redo')) $('redo').onclick = function () { redoLevel(L.id); };
    }, 0);
    if (L.id === 'level3') return doneView3(L, st);
    var lastEv = '';
    for (var i = st.history.length - 1; i >= 0; i--) { if (st.history[i].evidence) { lastEv = st.history[i].evidence; break; } }
    return '<div class="card done"><h2>' + esc(L.nav) + ' 通过</h2>' +
      '<p>你交了作业，被追问 ' + st.history.length + ' 轮才过。没被问住过的答案，不算过关——这正是这关要的东西。</p>' +
      (lastEv ? '<div class="quote">这一关你接住的原话：「' + esc(lastEv) + '」</div>' : '') +
      '<div class="artifact"><b>你的产出</b><pre>' + esc(L.buildHw(S.levels[L.id])) + '</pre></div>' +
      (L.stuckHint ? '<div class="small tipbox">这关的卡点，记住这一句：' + esc(L.stuckHint) + '</div>' : '') +
      '<button id="tonext" class="primary">下一关</button>' +
      '<button id="redo" class="secondary">重做这一关</button></div>';
  }
  /* 关 3 过关页：揭示答案键 + 第二版对照 + 数据出处。数字全部来自数据文件，不写死。 */
  function doneView3(L, st) {
    var d = eb(), m = d._meta || {}, key = m.answer_key || {}, items = d.items || [];
    var wrongNos = key.wrong_nos_v1 || [];
    var w1 = (typeof key.wrong_count_v1 === 'number') ? key.wrong_count_v1 : wrongNos.length;
    var w2 = (typeof key.wrong_count_v2 === 'number') ? key.wrong_count_v2 : '';
    var missing = items.filter(function (it) { return wrongNos.indexOf(it.no) >= 0 && p3(it.no).label !== 'bad'; });
    /* 指纹一会儿异步算出来再回填，先占位 */
    setTimeout(function () {
      fpOf(m.v1_prompt, function (v) {
        var el = document.getElementById('fpval');
        if (el) el.textContent = v ? v : '（这个浏览器算不出来，不影响使用）';
      });
    }, 0);
    var rows = items.filter(function (it) { return wrongNos.indexOf(it.no) >= 0; }).map(function (it) {
      var mine = p3(it.no);
      var hit = mine.label === 'bad';
      return '<div class="keyrow' + (hit ? ' hit' : ' miss') + '">' +
        '<div class="kh"><span class="num">' + it.no + '</span><b>' + (hit ? '你抓到了' : '你漏了') + '</b>' +
        '<span class="kcat">' + esc(it.v1_error_cat || '') + (it.v1_error_scope ? ' · ' + esc(it.v1_error_scope) : '') + '</span></div>' +
        '<div class="kq">客户问：' + esc(it.q) + '</div>' +
        '<div class="ka">它答：' + esc(it.v1) + '</div>' +
        '<div class="kw"><b>错在哪：</b>' + esc(it.v1_error_why || '') + '</div>' +
        '<div class="kv2"><b>补上规则以后它答：</b>' + esc(it.v2 || '') + '</div></div>';
    }).join('');
    var lastEv = '';
    for (var i = st.history.length - 1; i >= 0; i--) { if (st.history[i].evidence) { lastEv = st.history[i].evidence; break; } }
    return '<div class="card done"><h2>关 3 通过</h2>' +
      '<p>你交了判断，被追问 ' + st.history.length + ' 轮才过。没被问住过的答案，不算过关。</p>' +
      (lastEv ? '<div class="quote">这一关你接住的原话：「' + esc(lastEv) + '」</div>' : '') +
      (missing.length ? '<div class="warnbar">还有 ' + missing.length + ' 条真错的你判成了「对」（第 ' +
        missing.map(function (x) { return x.no; }).join('、') + ' 条）。不影响你过关，但面试官会问到——下面答案键里标了「你漏了」。</div>' : '') +
      '<div class="keybox"><h3>答案键：这 12 条里有 ' + w1 + ' 条是错的</h3>' +
      '<div class="small">判错的标准只有一条：这句话违反了店铺规则里的哪一条，或者该按规则拍板却没拍。' +
      '「答得不够好但不违规」不算错——第 2 条和第 6 条就是这种，专门用来防你把看着不像样的都标成错。</div>' +
      rows + '</div>' +
      '<div class="cmpbox"><h3>把规则写进提示词以后，同一批题重跑</h3>' +
      '<div class="cmp"><span class="c1">第一版（只写了角色和语气）</span><b>错 ' + w1 + ' 条</b></div>' +
      '<div class="cmp"><span class="c1">第二版（补上 8 条店铺规则）</span><b>错 ' + (w2 === '' ? '没测' : w2) + ' 条</b></div>' +
      '<div class="small">' + esc(key.note || '') + '</div>' +
      '<div class="small dim">第二版真的全对了，我没有为了好看留一条错。</div>' +
      '<div class="small"><b>第二版全对，是因为那 8 条规则被我写全了。</b>真实产品里做不到这样——规则会变、会漏，客户问的十有八九超出你写的那几条。所以这不是终点，是下一关的起点：规则没覆盖到的地方会怎么坏。</div></div>' +
      '<details class="fold"><summary>这批数据的出处（面试时可以核）</summary>' +
      '<div class="small">' +
      '录制时间：' + esc(m.recorded_at || '') + '<br>' +
      '模型：' + esc(m.model || '') + '<br>' +
      '怎么跑的：' + esc(m.how || '') + '<br>' +
      '提示词指纹：<span id="fpval">正在算…</span>（第一版提示词哈希前 8 位，改了这段字指纹就变）' +
      '</div>' +
      '<div class="small"><b>第一版提示词原文</b></div><pre class="promptpre">' + esc(m.v1_prompt || '') + '</pre>' +
      '<div class="small"><b>第二版提示词原文（8 条店铺规则）</b></div><pre class="promptpre">' + esc(m.v2_prompt || '') + '</pre>' +
      '</details>' +
      '<div class="artifact"><b>你的产出</b><pre>' + esc(L.buildHw(S.levels[L.id])) + '</pre></div>' +
      (L.stuckHint ? '<div class="small tipbox">这关的卡点，记住这一句：' + esc(L.stuckHint) + '</div>' : '') +
      '<button id="tonext" class="primary">下一关</button>' +
      '<button id="redo" class="secondary">重做这一关</button></div>';
  }
  /* 提示词指纹：作品页上给人核对的，标出「改了这段字指纹就变」。
     用 crypto.subtle（异步）算，算不出来就显示原文长度——不编一个像指纹的假东西。 */
  function fpOf(text, cb) {
    var t = String(text || '');
    if (!t) return cb('');
    try {
      if (window.crypto && window.crypto.subtle && window.TextEncoder) {
        window.crypto.subtle.digest('SHA-256', new window.TextEncoder().encode(t)).then(function (buf) {
          var a = Array.prototype.slice.call(new Uint8Array(buf), 0, 4);
          cb(a.map(function (x) { return ('0' + x.toString(16)).slice(-2); }).join(''));
        }).catch(function () { cb(''); });
        return;
      }
    } catch (e) { /* 落到下面 */ }
    cb('');
  }

  function historyView(st) {
    var items = st.history.map(function (h, i) {
      return '<div class="hitem"><span class="hq">第' + (i + 1) + '轮</span>' +
        '<div class="hqa">问：' + esc(h.q) + '</div><div class="hqa">答：' + esc(h.a) + '</div>' +
        (h.evidence ? '<div class="hqa">他接住的原话：' + esc(h.evidence) + '</div>' : '') +
        (h.verdict ? '<div class="hv ' + (h.verdict === 'pass' ? 'good' : (h.verdict === 'half' ? 'warn' : 'bad')) + '">' + esc(verdictCN(h.verdict)) + '</div>' : '') +
        '</div>';
    }).join('');
    return '<details class="fold hist"><summary>看看前面的追问记录（' + st.history.length + ' 轮）</summary>' + items + '</details>';
  }
  function redoLevel(id) {
    var st = S.levels[id];
    st.round = 0; st.history = []; st.pendingQ = ''; st.phase = ''; st.done = false; st.passed = false; st.errs = []; st.bust = false;
    save(); renderLevel(id);
  }
  function nextAfter(id) {
    var i = STAGES.findIndex(function (s) { return s.id === id.replace('level', '2-'); });
    return i >= 0 && i + 1 < STAGES.length ? STAGES[i + 1].id : '3-3';
  }

  function logIt(level, kind, round) {
    S.log.push({ level: level, kind: kind, round: round, at: new Date().toISOString() });
    save();
  }

  /* ---------- 第三层 ---------- */
  function artifactReady() {
    return ['level1', 'level2', 'level3', 'level4'].every(function (k) { return S.levels[k].done; });
  }
  var L3Q = [
    ['你有没有发现过一个别人没注意到的用户问题？',
     '不是「我发现大家都要退货」，而是「我发现定制品退货这一条，客服自己也说不清，得先问是不是定制品——这个区别没人写进话术里」'],
    ['你有没有在信息不充分时，独立做过一个产品判断？',
     '我说这个功能不用 AI，因为答案能提前写出来——当时团队里没人同意，我拿了 12 条真实问法跑了一遍，证明规则就够'],
    ['你有没有因为真实证据，推翻过自己原来的方案？',
     '我原以为它会答错在语气上，把 12 条样本跑完才发现，它错的全是答应了店规里没有的事这一类，语气上一条都没错，我一开始把它想反了']
  ];

  function l31Errs(p) {
    var e = [];
    if (!p.one) e.push('一句话版本还空着。');
    else {
      if (p.one.length > 80) e.push('一句话版本 ' + p.one.length + ' 字，超过 80，简历项目栏放不下。');
      if (!/(做|搭|写|测|跑|拆|定|改|上线|交|判|拆|设计)/.test(p.one)) e.push('一句话版本里没看到具体产出，说清你到底做了个什么。');
    }
    var three = p.three.filter(function (x) { return (x || '').trim(); });
    if (three.length < 2) e.push('三句话版本至少写 2 句。正文说「宁可只写两句」，但只写一句等于没交代——面试官问下去你还是只有一句话。');
    three.forEach(function (t, i) {
      if (t.length > 60) e.push('第 ' + (i + 1) + ' 句 ' + t.length + ' 字，超过 60。');
    });
    for (var i = 0; i < three.length; i++) for (var j = i + 1; j < three.length; j++) {
      if (three[i] && three[i] === three[j]) e.push('第 ' + (i + 1) + ' 句和第 ' + (j + 1) + ' 句一模一样。');
    }
    return e;
  }
  function l31Warn(p) {
    var all = [p.one].concat(p.three).join('');
    return /(学习了|了解了|熟悉了|掌握了|效果很好)/.test(all)
      ? ['里面有「学习了 / 了解了 / 熟悉了 / 掌握了 / 效果很好」这类词。不算不过，但面试官听了会打折扣，能换成具体的事就换。'] : [];
  }

  function renderL31() {
    var p = S.layer3.p31;
    var rows = S.layer1.p12.rows.map(function (r, i) {
      return ['芯片模拟版图设计', 'AI 产品销售', 'Temu 全托管创业一年'][i] + '：' + (r.talk || '（还没填，回第一层 1-2）');
    });
    var ev = ['level1', 'level2', 'level3', 'level4'].map(function (k, i) {
      return ['关 1 能力边界', '关 2 拆流程', '关 3 评测集', '关 4 失败预演'][i] + '：' +
        (S.levels[k].done ? '已过（' + S.levels[k].history.length + ' 轮追问）' : '还没过');
    });
    setTimeout(function () {
      ['one', 't0', 't1', 't2'].forEach(function (id) {
        var el = $(id); if (!el) return;
        el.oninput = function () {
          if (id === 'one') p.one = el.value;
          else p.three[+id.slice(1)] = el.value;
          save();
        };
      });
      if ($('b31')) $('b31').onclick = function () {
        var e = l31Errs(p); $('e31').innerHTML = errsHTML(e) + warnHTML(l31Warn(p));
        p.ok = e.length === 0; save();
      };
      if ($('copy31')) $('copy31').onclick = function () {
        var t = p.one + '\n' + [1, 2, 3].filter(function (n) { return (p.three[n - 1] || '').trim(); })
          .map(function (n) { return n + '. ' + p.three[n - 1]; }).join('\n');
        if (navigator.clipboard) navigator.clipboard.writeText(t);
        $('copy31').textContent = '已复制，直接粘';
      };
    }, 0);
    return shellWrap('3-1', '<div class="card"><h2>第三层 3-1 · 简历怎么讲</h2>' +
      '<p class="brief">把前面填的东西拼成简历上能写的一段。原料是自动带出来的，不用再填一遍。</p>' +
      bodyMd('l31') +
      '<div class="demoNote">这个数字是产品真实的评测结果，<b>能用</b>；但写上简历时，说的是「<b>我判的</b>」，不是「我跑的」——跑那一步页面替你做完了，判这一步没人能替。</div>' +
      '<div class="srcbox"><b>你的三段经历（来自第一层 1-2）</b>' +
      rows.map(function (r) { return '<div class="small">· ' + esc(r) + '</div>'; }).join('') +
      '<b>四关成果</b>' + ev.map(function (r) { return '<div class="small">· ' + esc(r) + '</div>'; }).join('') + '</div>' +
      '<p class="label">1. 一句话版本（≤80 字，简历项目栏用）</p>' +
      '<textarea id="one" class="big" placeholder="做了什么 + 结果是什么，一句话">' + esc(p.one) + '</textarea>' +
      '<div class="cnt" id="c_one">' + (p.one || '').length + ' / 80</div>' +
      '<p class="label">2. 三句话版本（每句 ≤60 字，面试自我介绍用）</p>' +
      [0, 1, 2].map(function (i) {
        return '<input class="in" id="t' + i + '" placeholder="第 ' + (i + 1) + ' 句：一句一个物件" value="' + esc(p.three[i] || '') + '">';
      }).join('') +
      '<div class="rules">写作规则：不说「学习了」「了解了」，只说做了什么、结果是什么；每句必须有一个具体物件（一个功能、一个数字、一个决定）；允许写「还没解决」，不许写「效果很好」。</div>' +
      '<div id="e31">' + (p.ok ? '' : '') + '</div>' +
      '<button id="b31" class="primary">' + (stageDone('3-1') ? '已过 · 再检查一次' : '检查一下') + '</button>' +
      '<button id="copy31" class="secondary">复制这段话</button></div>');
  }

  function l32Errs(p) {
    var e = [];
    p.q.forEach(function (q, i) {
      if (!q) { e.push('第 ' + (i + 1) + ' 问还空着。'); return; }
      if (q.length < 50) e.push('第 ' + (i + 1) + ' 问 ' + q.length + ' 字，不到 50。');
      if (/(我觉得|大概|应该)/.test(q) && !/[0-9]/.test(q)) e.push('第 ' + (i + 1) + ' 问里有「我觉得／大概／应该」，但没数字，补一个具体物件。');
    });
    return e;
  }

  function renderL32() {
    var p = S.layer3.p32;
    setTimeout(function () {
      [0, 1, 2].forEach(function (i) {
        var el = $('q' + i); if (!el) return;
        el.oninput = function () { p.q[i] = el.value; save(); };
      });
      if ($('b32')) $('b32').onclick = function () {
        var e = l32Errs(p); $('e32').innerHTML = errsHTML(e); p.ok = e.length === 0; save();
      };
    }, 0);
    return shellWrap('3-2', '<div class="card"><h2>第三层 3-2 · 面试三问</h2>' +
      '<p class="brief">这三问最像真面试官，先把答案预备好，别到时候现编。每题下面那行是「怎么答才算具体」，不是答案。</p>' +
      bodyMd('l32') +
      L3Q.map(function (q, i) {
        return '<div class="qbox"><div class="qtitle">' + (i + 1) + '. ' + esc(q[0]) + '</div>' +
          '<div class="qeg">' + esc(q[1]) + '</div>' +
          '<textarea id="q' + i + '" class="big" placeholder="写你自己的，别抄上面那行">' + esc(p.q[i] || '') + '</textarea>' +
          '<div class="cnt">' + (p.q[i] || '').length + ' / 50</div></div>';
      }).join('') +
      '<div id="e32"></div><button id="b32" class="primary">检查一下</button></div>');
  }

  /* ---------- 3-3 作品页：生成可发出去的只读链接 ---------- */
  function b64enc(str) {
    return btoa(unescape(encodeURIComponent(str))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function b64dec(str) {
    var t = str.replace(/-/g, '+').replace(/_/g, '/');
    while (t.length % 4) t += '=';
    return decodeURIComponent(escape(atob(t)));
  }
  function passedList() {
    return ['level1', 'level2', 'level3', 'level4'].map(function (k, i) {
      return S.levels[k].done ? '关 ' + (i + 1) : '';
    }).filter(Boolean);
  }
  function sharePayload() {
    var pb = S.layer3.p33.blocks || [];
    return {
      t: (S.layer3.p33.title || S.layer3.p31.one || '').trim(),
      l: (S.layer3.p33.link || '').trim(),
      b: [0, 1, 2, 3].map(function (i) { return (pb[i] && pb[i].text || '').trim(); }),
      p: passedList()
    };
  }
  function shareURL() {
    return location.origin + location.pathname + '#3-3?d=' + b64enc(JSON.stringify(sharePayload()));
  }
  function renderL33Share(query) {
    var d = {};
    try { d = JSON.parse(b64dec(query.split('d=')[1].split('&')[0])); } catch (e) { d = null; }
    if (!d) {
      return shell('3-3', '<div class="card"><h2>这个链接不完整</h2>' +
        '<p class="small">链接可能被聊天软件截断了。让对方重新发一次完整的。</p></div>');
    }
    var TITLES = ['我判断了什么需求值得做', '我怎么把它拆开、哪一格不交给模型',
      '我用样本测出了它怎么坏', '我知道它最可能死在哪、我怎么发现'];
    var blocks = (d.b || []).map(function (t, i) {
      return '<div class="blkbox"><div class="btitle">' + esc(TITLES[i]) + '</div>' +
        '<div class="quote">' + esc(t || '（这一块没写）') + '</div></div>';
    }).join('');
    var done = (d.p || []).filter(Boolean);
    var missing = ['关 1', '关 2', '关 3', '关 4'].filter(function (k) { return done.indexOf(k) < 0; });
    var status;
    if (!(d.p instanceof Array))
      status = '<p class="small">这条链接里没带完成状态（是早期生成的），四关过没过以本人说的为准。</p>';
    else if (missing.length === 0)
      status = '<p class="small">四关都过了。</p>';
    else
      status = '<p class="small">这份还没跑完：还差' + esc(missing.join('、')) + '。</p>';
    CUR = '';
    $('nav').innerHTML = '';
    $('stage').innerHTML = '<div class="card hero"><h1>' + esc(d.t || 'AI 产品经理作品页') + '</h1>' +
      '<p class="lead">这个人把一件事从头想到尾：判断该不该用 AI、拆开流程、用样本测出它怎么坏、知道它最可能死在哪。</p>' +
      (d.l ? '<a class="primary btn" href="' + esc(d.l) + '" target="_blank" rel="noopener">打开他做的东西</a>'
           : '<p class="small">（没附成品链接）</p>') +
      status +
      '</div>' + blocks +
      '<div class="card mini"><p class="small">这一页由「AI 产品经理陪练」生成。</p></div>';
  }

  /* 3-3 四块的参考材料：把用户当时真答的内容带出来，放输入框上面。
     刻意不自动填进输入框——填好的东西他不会改，也不认。 */
  function refFor33(k) {
    var L = S.levels[k];
    var out = [];
    if (k === 'level1') {
      (L.answers || []).forEach(function (a, i) {
        if (!(a.reason || '').trim()) return;
        out.push('需求' + (i + 1) + ' 你判「' + (a.choice === 'ai' ? '该用模型' : (a.choice === 'half' ? '用一半，剩下交给人' : '不用 AI')) + '」：' + a.reason);
      });
      return out.slice(0, 2);
    }
    if (k === 'level2') {
      (L.steps || []).forEach(function (st, i) {
        if (!(st.text || '').trim()) return;
        out.push('第' + (i + 1) + '步 ' + st.text + '（' + (st.who === 'model' ? '模型' : (st.who === 'rule' ? '规则' : '人')) + '）');
      });
      return out.slice(0, 3);
    }
    if (k === 'level3') {
      var its = eb().items || [];
      its.forEach(function (it) {
        var pp = p3(it.no);
        if (pp.label !== 'bad' || out.length) return;
        out.push('第' + it.no + '条：' + it.q);
        out.push('它当时答的是：' + it.v1);
        out.push('他归的类：' + (pp.cat || '未选'));
      });
      return out;
    }
    (L.risks || []).forEach(function (r, i) {
      if (!(r.when || '').trim()) return;
      if (out.length >= 2) return;
      out.push('你归的类：' + (r.cat || '未选') + '——' + r.when);
    });
    return out;
  }
  function refBox33(k) {
    var refs = refFor33(k);
    if (!refs.length) return '';
    return '<div class="refbox"><b>你当时写的（参考用，别照抄）</b>' +
      refs.map(function (r) { return '<div class="small">· ' + esc(r) + '</div>'; }).join('') +
      '<div class="small dim">这一块要压成一句，不是把上面抄一遍。</div></div>';
  }
  function renderL33() {
    var ready = artifactReady();
    var TITLES = ['我判断了什么需求值得做', '我怎么把它拆开、哪一格不交给模型',
      '我用样本测出了它怎么坏', '我知道它最可能死在哪、我怎么发现'];
    var keys = ['level1', 'level2', 'level3', 'level4'];
    var pb = S.layer3.p33.blocks || [];
    var missing = keys.map(function (k, i) { return S.levels[k].done ? '' : '关 ' + (i + 1); }).filter(Boolean);
    setTimeout(function () {
      ['t33', 'l33'].forEach(function (id) {
        var el = $(id); if (!el) return;
        el.oninput = function () { S.layer3.p33[id === 't33' ? 'title' : 'link'] = el.value; save(); };
      });
      [0, 1, 2, 3].forEach(function (i) {
        var el = $('blk' + i); if (!el) return;
        el.oninput = function () {
          S.layer3.p33.blocks = S.layer3.p33.blocks || [];
          S.layer3.p33.blocks[i] = S.layer3.p33.blocks[i] || {};
          S.layer3.p33.blocks[i].text = el.value; save();
        };
      });
      if ($('exp33')) $('exp33').onclick = exportText;
      if ($('share33')) $('share33').onclick = function () {
        var url = shareURL();
        var pd = passedList();
        var tip = pd.length === 4 ? ''
          : '<div class="warnbar">四关还没跑完，<b>现在这条别发给面试官</b>——他点开会看到「这份还没跑完：还差' +
            esc(['关 1', '关 2', '关 3', '关 4'].filter(function (k) { return pd.indexOf(k) < 0; }).join('、')) +
            '」。自己先预览没问题。</div>';
        $('sharebox').innerHTML = '<p class="label">把这条发给面试官，他点开就是你这一页（只读，改不了）：</p>' +
          '<input class="in" id="shareurl" readonly value="' + esc(url) + '">' +
          '<button id="copyshare" class="primary">复制这条链接</button>' + tip;
        $('copyshare').onclick = function () {
          var i = $('shareurl'); i.select();
          var done = false;
          try { done = document.execCommand('copy'); } catch (e) { done = false; }
          if (!done && navigator.clipboard) { navigator.clipboard.writeText(url); done = true; }
          $('copyshare').textContent = done ? '已复制' : '手动选中上面那条复制';
        };
      };
    }, 0);
    var allFilled = keys.every(function (k, i) { return S.levels[k].done && (pb[i] && (pb[i].text || '').trim()); });
    return shellWrap('3-3', '<div class="card"><h2>第三层 3-3 · 作品页</h2>' +
      '<p class="brief">这一页是整站的终点。四块都有内容、附上成品链接，就能发给面试官了。</p>' +
      bodyMd('l33') +
      (ready ? '<div class="okbar">四关都过了。把四块各写一句，就是能发出去的页面。</div>'
        : '<div class="warnbar">还差：' + missing.join('、') + '。先把四关跑完，这一页才算真东西——现在也能填，但先别发给人看。</div>') +
      '<p class="label">标题（发给面试官第一眼看到的）</p>' +
      '<input class="in" id="t33" placeholder="默认用简历里那句" value="' + esc(S.layer3.p33.title || S.layer3.p31.one || '') + '">' +
      '<p class="label">成品链接（你做的那个能跑的东西）</p>' +
      '<input class="in" id="l33" placeholder="https://…（还没做出来就空着，页面会标「未附」）" value="' + esc(S.layer3.p33.link) + '">' +
      keys.map(function (k, i) {
        var v = (pb[i] && pb[i].text) || '';
        return '<div class="blkbox"><div class="btitle">' +
          (S.levels[k].done ? '<span class="okdot"></span>' : '<span class="nodot"></span>') + esc(TITLES[i]) + '</div>' +
          '<div class="small">' + (S.levels[k].done ? '证据：' + esc(S.levels[k].history.length) + ' 轮追问才过' : '这一关还没过') + '</div>' +
          refBox33(k) +
          '<input class="in" id="blk' + i + '" placeholder="一句原话 + 一个数字/物件" value="' + esc(v) + '"></div>';
      }).join('') +
      '<button id="exp33" class="primary">导出成一段文字</button>' +
      '<button id="share33" class="primary">生成分享链接</button>' +
      (function () {
        var pd0 = ['level1', 'level2', 'level3', 'level4'].filter(function (k, i) { return S.levels[k].done; }).length;
        return pd0 === 4 ? '<p class="small">四关都过了，这条可以直接发。</p>'
          : '<p class="small" style="color:#c88400">四关还没跑完，生成的链接会照实写「这份还没跑完：还差关 X」。自己先预览没问题，别这时候发给面试官。</p>';
      })() +
      '<div id="sharebox"></div>' +
      '<p class="small">' + (allFilled && S.layer3.p33.link ? '四块齐了，也附了链接——可以发了。' : '导出后可以粘到简历或发给 HR；链接空着也能发，但作品页顶部会显示「（没附成品链接）」。') + '</p>' +
      '</div>');
  }
  function shellWrap(id, inner) { shell(id, inner); }

  /* ---------- 三个附属页 ---------- */
  var JOB_GROUPS = ['全部', '1 年档', '2 年档', '未写年限'];
  var JOB_VERD = ['全部', '优先准备', '可试', '方向不合', '陪跑'];
  var jobFilter = { gate: '全部', verdict: '全部', kw: '' };

  function renderJobs() {
    var D = (window.DATA || {}).jobs || { _meta: {}, jobs: [] };
    var all = D.jobs || [];
    var list = all.filter(function (j) {
      if (jobFilter.gate !== '全部' && j.gateLabel !== jobFilter.gate) return false;
      if (jobFilter.verdict !== '全部' && j.verdictLabel !== jobFilter.verdict) return false;
      if (jobFilter.kw) {
        var hay = (j.title + j.company + j.note + j.jd + j.req).toLowerCase();
        if (hay.indexOf(jobFilter.kw.toLowerCase()) < 0) return false;
      }
      return true;
    });
    setTimeout(function () {
      document.querySelectorAll('[data-gate]').forEach(function (el) {
        el.onclick = function () { jobFilter.gate = el.dataset.gate; renderJobs(); };
      });
      document.querySelectorAll('[data-verdict]').forEach(function (el) {
        el.onclick = function () { jobFilter.verdict = el.dataset.verdict; renderJobs(); };
      });
      var k = $('jk'); if (k) k.oninput = function () { jobFilter.kw = k.value.trim(); renderJobs(); };
    }, 0);

    var cards = list.map(function (j) {
      var cls = j.verdict === 'priority' ? 'good' : (j.verdict === 'try' ? 'warn' : '');
      return '<div class="card mini jobcard">' +
        '<div class="jobhead"><b>' + esc(j.title) + '</b><span class="chip ' + cls + '">' + esc(j.verdictLabel) + '</span></div>' +
        '<div class="small">' + esc(j.company) + ' · ' + esc(j.city || '杭州') + ' · 发布 ' + esc(j.publish || '—') +
        ' · <b>' + esc(j.gateLabel) + '</b></div>' +
        '<div class="quote">' + esc(j.note) + '</div>' +
        (j.stuck ? '<div class="stuck"><b>卡在：</b>' + esc(j.stuck) + '</div>' : '') +
        '<details class="src"><summary>JD 原文</summary><div class="jd">' + esc(j.jd || '').replace(/\n/g, '<br>') + '</div>' +
        '<div class="jd"><b>要求：</b>' + esc(j.req || '').replace(/\n/g, '<br>') + '</div></details>' +
        '</div>';
    }).join('');

    return shell('jobs', '<div class="card"><h2>' + esc((D._meta || {}).title || '筛岗') + '</h2>' +
      '<div class="warnbar">' + esc((D._meta || {}).honest_note || '') + '<br>' + esc((D._meta || {}).priority_note || '') + '<br>' + esc((D._meta || {}).warning || '') + '</div>' +
      '<p class="small">来源：' + esc((D._meta || {}).source || '') + '。共 ' + all.length + ' 条，当前筛出 ' + list.length + ' 条。</p>' +
      '<div class="label">门槛</div><div class="chips">' + JOB_GROUPS.map(function (g) {
        return '<span class="chip pick' + (jobFilter.gate === g ? ' on' : '') + '" data-gate="' + g + '">' + g + '</span>';
      }).join('') + '</div>' +
      '<div class="label">判断</div><div class="chips">' + JOB_VERD.map(function (v) {
        return '<span class="chip pick' + (jobFilter.verdict === v ? ' on' : '') + '" data-verdict="' + v + '">' + v + '</span>';
      }).join('') + '</div>' +
      '<div class="label">搜岗位名 / 关键词</div><input class="in" id="jk" placeholder="例如：Agent、TikTok、评测" value="' + esc(jobFilter.kw) + '">' +
      '</div>' + (cards || '<div class="card"><p class="small">这个条件没有岗位。换个筛选。</p></div>'));
  }

  function renderCost() {
    var C = (window.DATA || {}).cost || {};
    var f = C.free_api || {}, pd = C.paid || {}, l = f.latency_sec || {};
    var can = (C.can_do || []).map(function (r) {
      var cls = r.ok === '能' ? 'good' : (r.ok === '不能' ? 'bad' : 'warn');
      return '<tr><td>' + esc(r.item) + '</td><td><span class="chip ' + cls + '">' + esc(r.ok) + '</span></td><td class="small">' + esc(r.note) + '</td></tr>';
    }).join('');
    return shell('cost', '<div class="card"><h2>成本账 · 一次调用多少钱、要等多久</h2>' +
      '<p class="small">下面每个数都是在真机实测出来的，不是估的（2026-12-06 初测，2026-12-07 复测）。实测记录：' + esc((C._meta || {}).source_file || '') + '</p>' +
      '<div class="grid3">' +
      '<div class="stat"><div class="k">一次调用（付费）</div><div class="v">¥' + esc(pd.per_call_rmb || '0.0016') + '</div><div class="small">¥' + esc(pd.fx) + '/美元，按实测 token 量算</div></div>' +
      '<div class="stat"><div class="k">答一次要等</div><div class="v">' + esc(l.avg) + ' 秒</div><div class="small">成功时 ' + esc(l.min) + '–' + esc(l.max) + ' 秒；带重试平均 ' + esc(l.with_retry_avg) + ' 秒</div></div>' +
      '<div class="stat"><div class="k">四关跑完</div><div class="v">¥' + esc(pd.four_levels_rmb || '0.03–0.05') + '</div><div class="small">' + esc(pd.four_levels_calls) + '，按平均打回 1.2 次算</div></div>' +
      '</div>' +
      (function(){ var r = C.real_round || {}; if (!r.ask_sec) return '';
        return '<div class="card mini"><div class="small"><b>一整轮的真实体感（' + esc(r.measured_at) + ' 实测）：</b>追问 ' +
          esc(r.ask_sec) + ' 秒，答完到出判定 ' + esc(r.verdict_sec) + ' 秒，一轮合计 ' + esc(r.round_total_sec) + ' 秒' +
          (r.fallback_used ? '（这一轮走了本地兜底）' : '（这一轮真的调通了模型）') + '。' + esc(r.note) + '</div></div>';
      })() +
      '<div class="warnbar"><b>免费接口有硬限流：同一台机器每 45 秒只给 1 次回复。</b>' + esc((f.hard_limit || {}).consequence || '') + '</div>' +
      '<div class="card mini"><div class="small">实测过程：' + esc((f.hard_limit || {}).evidence || '') + '</div>' +
      '<div class="small" style="margin-top:6px">' + esc(f.note || '') + '</div></div>' +
      '<table class="tbl"><thead><tr><th>功能</th><th>能不能做</th><th>说明</th></tr></thead><tbody>' + can + '</tbody></table>' +
      '<p class="small">「不能」的两项都因为同一个原因：这是纯静态页，没有服务器。记录只能存在你这台机器的浏览器里，靠「导出记录」带走。</p></div>');
  }

  var FAIL_GROUPS = [
    { name: '一、说错话要赔钱', ids: [1, 2, 3, 4, 5, 6, 7] },
    { name: '二、没人看着的时候它乱动', ids: [8, 9, 10, 11] },
    { name: '三、边界与治理判断错', ids: [12, 13, 14, 15] },
    { name: '四、集成与交付死', ids: [16, 17] },
    { name: '五、舆情与信任死', ids: [18, 19, 20] }
  ];
  var failFilter = '全部';

  function renderFails() {
    var F = (window.DATA || {}).failures || { _meta: {}, items: [] };
    var items = F.items || [];
    var by = {};
    items.forEach(function (i) { by[i.no] = i; });
    setTimeout(function () {
      document.querySelectorAll('[data-fg]').forEach(function (el) {
        el.onclick = function () { failFilter = el.dataset.fg; renderFails(); };
      });
    }, 0);
    var groups = FAIL_GROUPS.filter(function (g) { return failFilter === '全部' || failFilter === g.name; });
    var html = groups.map(function (g) {
      var body = g.ids.map(function (id) {
        var it = by[id]; if (!it) return '';
        return '<details class="fail"><summary><b>' + esc(it.title) + '</b>' +
          '<span class="chip ' + (it.level === 'A' ? 'good' : '') + '">证据 ' + esc(it.level) + '</span></summary>' +
          '<p><b>出了什么事：</b>' + esc(it.what) + '</p>' +
          '<p><b>根子在哪：</b>' + esc(it.root) + '</p>' +
          '<p><b>新手会怎么踩：</b>' + esc(it.newbie) + '</p>' +
          (it.links && it.links.length ? '<p class="src">来源：' + it.links.map(function (u) {
            return '<a href="' + esc(u) + '" target="_blank" rel="noopener">' + esc(u) + '</a>';
          }).join('<br>') + '</p>' : '') +
          '</details>';
      }).join('');
      return '<div class="card mini"><h3>' + esc(g.name) + '（' + g.ids.length + ' 条）</h3>' + body + '</div>';
    }).join('');
    return shell('fails', '<div class="card"><h2>' + esc((F._meta || {}).title || '失败案例库') + '</h2>' +
      '<div class="warnbar">' + esc((F._meta || {}).note || '') + '<br>' + esc((F._meta || {}).caution || '') + '<br>' + esc((F._meta || {}).gap || '') + '</div>' +
      '<p class="small">共 ' + items.length + ' 条。用法：' + esc((F._meta || {}).usage || '') + '</p>' +
      '<div class="chips"><span class="chip pick' + (failFilter === '全部' ? ' on' : '') + '" data-fg="全部">全部</span>' +
      FAIL_GROUPS.map(function (g) {
        return '<span class="chip pick' + (failFilter === g.name ? ' on' : '') + '" data-fg="' + esc(g.name) + '">' + esc(g.name.replace(/^[一二三四五]、/, '')) + '</span>';
      }).join('') + '</div></div>' + html);
  }

  /* ---------- 导出 ---------- */
  function exportText() {
    var lines = ['AI 产品经理陪练 · 我的记录', '导出时间：' + new Date().toLocaleString('zh-CN'), ''];
    lines.push('== 第一层 ==');
    lines.push('我想做的东西：' + (S.layer1.p11.thing || '') + '，给 ' + (S.layer1.p11.whom || '') + ' 用');
    lines.push('我凭什么：' + (S.layer1.p11.why || ''));
    lines.push('能证明什么：' + (S.layer1.p11.prove || ''));
    S.layer1.p12.rows.forEach(function (r, i) {
      lines.push(['版图', 'AI 销售', 'Temu'][i] + ' | 能力：' + (r.skill || '') + ' | 面试：' + (r.talk || ''));
    });
    lines.push('');
    ['level1', 'level2', 'level3', 'level4'].forEach(function (k, i) {
      var L = RULES[k], st = S.levels[k];
      lines.push('== ' + L.title + ' ==');
      lines.push(st.done ? '已通过（' + st.history.length + ' 轮追问）' : '未通过');
      st.history.forEach(function (h, j) {
        lines.push('第' + (j + 1) + '轮 问：' + h.q);
        lines.push('       答：' + h.a);
        lines.push('       判：' + verdictCN(h.verdict) + (h.missing ? '（' + h.missing + '）' : ''));
      });
      lines.push('');
    });
    lines.push('== 第三层 ==');
    lines.push('一句话：' + (S.layer3.p31.one || ''));
    S.layer3.p31.three.forEach(function (t, i) { if (t) lines.push('第' + (i + 1) + '句：' + t); });
    S.layer3.p32.q.forEach(function (q, i) { if (q) lines.push('面试第' + (i + 1) + '问：' + q); });
    lines.push('');
    lines.push('== 练习记录 ==');
    S.log.forEach(function (r, i) {
      lines.push((i + 1) + '. ' + r.level + ' · ' + (r.kind === 'pass' ? '过' : '被打回') + ' · ' + r.round + ' 轮');
    });
    var blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = '练习记录-' + new Date().toISOString().slice(0, 10) + '.txt';
    a.click();
  }

  /* ---------- 设置 ---------- */
  function bindSettings() {
    var k = window.API.getKey();
    if (k) $('keyInput').value = k;
    $('saveKey').onclick = function () {
      var v = $('keyInput').value.trim();
      if (v) { window.API.setKey(v); $('keyState').textContent = '已保存（只在你本机）'; }
      else { window.API.clearKey(); $('keyState').textContent = '已清除'; }
    };
    $('toggleSettings').onclick = function () {
      var p = $('settings'); p.style.display = (p.style.display === 'none' ? 'block' : 'none');
    };
    $('exportAll').onclick = exportText;
    $('resetAll').onclick = function () {
      if (!confirm('清空所有记录，回到最开始？')) return;
      try { localStorage.removeItem(LS_KEY); } catch (e) {}
      S = JSON.parse(JSON.stringify(DEFAULT)); save(); location.hash = '#home'; go();
    };
  }

  window.addEventListener('DOMContentLoaded', function () {
    bindSettings();
    window.addEventListener('hashchange', go);
    go();
  });
})();
