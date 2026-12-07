/* 四关配置。改文案只改这里。判定规则全部本地可算，模型只负责追问和判定。 */
(function () {
  var COMMON_HEAD = [
    '你在给一个零基础转行的人判作业。他刚学完一关，交了一份作业。你不是老师，是那个会当场把他问住的人。',
    '',
    '你的任务只有一件：从他交的原文里挑一句最具体的话，往下追一层，看他是不是真懂。',
    '',
    '硬规则：',
    '1. 追问必须由他写的原话触发。每次开口第一句要先引用他原文里的某几个字。引不出原话就不要问。',
    '2. 不许出空题。「请解释一下你的思路」「你是怎么考虑的」「能展开说说吗」一律禁止。',
    '3. 一次只问一个问题。',
    '4. 他上一轮回答出现「综合考虑」「多维度」「权衡一下」「看情况」这类套话，且没有数字、人名、场景，判 half。',
    '5. 判 pass，必须把接住的那句原话写进 evidence。写不出来不许判过。',
    '6. 判 fail，只说他缺什么，不给答案，不给可以照抄的句子。',
    '7. 同一点已经被问住两次，第三问必须换说法、换更具体的场景，不许重复上一问。',
    '',
    '判定四值：pass=接住 half=半接住 fail=没接住 reject=本轮问满仍没接住（打回重做）。',
    '只输出这一个 JSON，不许加别的字，不许用代码块包：',
    '{"verdict":"pass|half|fail|reject","evidence":"","ask":"","missing":""}',
    '- evidence：他原话里的哪一句让你这么判，原样抄。判 pass 时不许空。',
    '- ask：下一问的正文，判定阶段可以空。',
    '- missing：只说缺什么，不给答案。pass 时留空。',
    '- 本轮已经问满，且仍判 fail，verdict 填 reject，missing 一句话。',
    '不要输出思考过程，不要解释为什么，不要礼貌用语。页面会把字段翻成人话给用户看。'
  ].join('\n');

  var CLOSING = '\n\n【本轮位置】这是第 {n} 轮（这一关最多 {max} 轮）。';

  /* 关 1「追哪一支」的唯一判据。
     问句（app.js 的 localQuestion）和判定（level1.fallback）都必须调这一个函数，
     不许各写一套正则、各排一套顺序——两边不一致就会出现「用户照着被问的问题答对，
     却判不过」这种断网兜底才暴露的 bug。
     顺序固定：有「用一半」先追它；没有「用一半」按「不用 AI」的理由分 B3 算账 → B2 人来做 → B1 规则边界；
     都不是则按「用 AI」追代价（情况 A）。三种理由都沾不上的，按 B1 规则边界问。 */
  var L1_RE = {
    b3: /(一年才|一年只|用不了几次|几十次|太少|不值得|不划算|成本|没必要)/,
    b2: /(赔不起|赔钱|担责|责任人|涉及钱|纠纷|不能出错|出错代价|要人签字|法务|财务审)/,
    b1: /(标准答案|规则就够|查表|固定流程|固定规则|写死|排序|格式|模板|对照)/
  };
  function pickBranch1(answers) {
    var as = answers || [], i;
    for (i = 0; i < as.length; i++) {
      if (as[i] && as[i].choice === 'half') return { branch: 'half', index: i, reason: as[i].reason || '' };
    }
    for (i = 0; i < as.length; i++) {
      if (as[i] && as[i].choice === 'rule') {
        var rr = as[i].reason || '';
        var br = L1_RE.b3.test(rr) ? 'B3' : (L1_RE.b2.test(rr) ? 'B2' : 'B1');
        return { branch: br, index: i, reason: rr };
      }
    }
    var ai = -1;
    for (i = 0; i < as.length; i++) { if (as[i] && as[i].choice === 'ai') { ai = i; break; } }
    if (ai < 0) ai = 0;
    return { branch: 'A', index: ai, reason: (as[ai] && as[ai].reason) || '' };
  }

  window.RULES = {};
  window.RULES.COMMON_HEAD = COMMON_HEAD;
  window.RULES.pickBranch1 = pickBranch1;

  /* 关 1 的问句表。第 1/2/3 轮问什么，写在这里，只写一份；
     app.js 的 localQuestion 取它问，下面的 judgeXxx 按同一轮次判。
     以前问句写在 app.js、判定写在 rules.js，各写一套，第二轮第三轮
     又开始打架（照着被问的问题答对，照样判不过）。
     {q} 会被替换成用户原话。 */
  window.RULES.L1_ASK = {
    half: [
      '你说「{q}」——那剩下那一半交给谁？凭什么是他，不是别人？',
      '这个人要是那天请假了、或者漏看了，你从哪儿知道？说一个你每天能看到的信号。',
      '最后问一句：既然有一半要人接，那这一半为什么不能也交给 AI？说清你不敢交的那件事是什么。'
    ],
    B3: [
      '你说「{q}」——一年几次？一次要多久？两个数都没给，这笔账算不下来。',
      '换个问法：搭这么一套要多少小时？跟你一年省下来的那些时间比，哪边多？',
      '最后一问：如果一年只有那几次，那临时找个人做，是不是反而比搭它便宜？说清你为什么还考虑搭。'
    ],
    B2: [
      '你说「{q}」——那这事交给谁做？他一天做多少条、一条多久？',
      '他请假、或者忙不过来那天，这些活谁接？说一个具体的人。',
      '最后一问：如果人来做，做错了怎么发现？说一个你每天能看到的信号。'
    ],
    B1: [
      '你说「{q}」——那规则表接不住的那一条长什么样？它来了降级给谁？',
      '这条接不住的时候，它是被挡回去了，还是硬着头皮答了？两种后果不一样，说清是哪种。',
      '最后一问：这些接不住的边角，一个月大概多少条？多到值得为它改规则，还是就该一直人工兜着？'
    ],
    A: [
      '你说「{q}」——那它答错一次，具体会让谁损失什么？这笔损失算在谁头上？',
      '再往下问一层：这个损失出了以后，是谁去收拾？他当天还能干别的活吗？说一个具体的人和一个具体的动作。',
      '最后问一句反的：如果真像你说的那样，这笔损失一定会发生，那你当初为什么还判「用 AI」？说清你换来的那个好处是什么。'
    ]
  };

  /* 判定用的词表，和上面问句一一对应：问什么就判什么。 */
  var L1_WHO = /(客服|运营|财务|仓库|仓储|店员|店长|售后|物流|采购|美工|打单|发货|主管|组长|经理|专人|同事|审核员|质检|会计|出纳|法务|人工|老板|我自己|我接|我来接|我负责|我这边|我管|我来)/;
  var L1_SIGNAL = /(看|盯|监控|统计|报表|后台|队列|看板|告警|报警|对账|抽查|复核|日报|周报|工单|待确认|积压|数量|条数|次数|率|通知|提醒)/;
  var L1_SIGNAL2 = /(监控|统计|报表|后台|队列|看板|告警|报警|对账|抽查|复核|日报|周报|工单|待确认|积压|数量|条数|次数|差错|差错单|错单|准确率|退款率|投诉量|比例|占比)/;
  var L1_NUM = /([0-9]|[一二三四五六七八九十百千万两三几]+)\s*个?\s*[多来几]?\s*个?\s*(小时|钟头|分钟|条|次|单|回|天|周|月|年|块|元|%|％|成)/;
  var L1_RISK = /(投诉|索赔|纠纷|退款|退货|赔|闹|曝光|差评|违规|法律|责任|担责|钱|金额|情绪|吵|敏感|判断不了|拿不准|不确定|识别不了|看不懂|分不清|答错|乱答|瞎编)/;
  var L1_WHY = /(因为|所以|省|比|值得|扩|怕|不敢|担心|万一|风险|代价|好处|换来|多接|多干|省下|顶住|扛)/;
  var L1_TIME = /([0-9]|[一二三四五六七八九十百千两半]+)\s*个?\s*[多来几]?\s*个?\s*(小时|钟头|分钟|天)/g;

  /* 「不知道」「没想过」这类不是「说了一半」，是没答。
     四关兜底都先用它拦一道：给 half 等于让他多混一轮，最后还是被打回，
     不如当场说清没接住。 */
  var EMPTY_ANS = /^\s*(不知道|不清楚|说不好|没想过|没考虑过|没有|没|暂无|无|不确定|不一定|随便|都行|看情况|还行|差不多|应该吧|无所谓)[\s。！？，,.!?…]*$/;
  function isEmptyAnswer(t) {
    var x = String(t || '').trim();
    if (!x) return true;
    if (EMPTY_ANS.test(x)) return true;
    // 「不知道，反正就是感觉」这种：去掉语气词后只剩一两个字，也算没答。
    // 门槛放低是有意的——「答偏了」是给了标签但没给原话，那算半接住，不算没答。
    var core = x.replace(/(吧|啊|呀|呢|哦|嗯|的|了|嘛|反正|感觉|应该|大概|可能)/g, '').trim();
    return core.length < 2;
  }

  function judgeHalf(rd, t) {
    if (rd === 1) {
      var who = L1_WHO.test(t);
      var cond = /(超过|超出|高于|低于|不到|达到|投诉|退款|金额|敏感|违规|拒答|答不上|拿不准|不确定|置信|异常|出错|判断不了|识别不了|看不懂|分不清)/.test(t);
      if (who && cond) return { verdict: 'pass', missing: '' };
      if (who || cond) return { verdict: 'half', missing: '还差一层：具体是哪个岗，什么情况下他会看到这一条。' };
      return { verdict: 'half', missing: '你说的「人」是谁？他在什么条件下接手？' };
    }
    if (rd === 2) {
      var sig = L1_SIGNAL.test(t);
      var num = L1_NUM.test(t);
      if (sig && num) return { verdict: 'pass', missing: '' };
      if (sig) return { verdict: 'pass', missing: '' };
      if (L1_WHO.test(t)) return { verdict: 'half', missing: '人说了，但你还是没说他漏看了你怎么知道。说一个每天能看到的信号。' };
      return { verdict: 'half', missing: '这个人漏看了，你从哪儿知道？说一个你每天能看到的信号（队列、报表、告警都算）。' };
    }
    var why = L1_WHY.test(t);
    var risk = L1_RISK.test(t);
    if (why && risk) return { verdict: 'pass', missing: '' };
    if (risk) return { verdict: 'half', missing: '风险说到了，但没说「那我换来了什么」——你为什么不把这一半也交出去？' };
    return { verdict: 'half', missing: '说清那件你不敢交给 AI 的事，还有你换来的是什么。' };
  }

  function judgeB3(rd, t) {
    var cnt = /(一年|每年|半年|每月|每个月|一个月|每周|一季度|每季度)[^。；，]{0,8}?([0-9]|[一二三四五六七八九十百千万两三几]+)\s*(来|多|左右)?\s*(次|单|回)/.test(t) ||
              /([0-9]|[一二三四五六七八九十百千万两三几]+)\s*(次|单|回)\s*\/?\s*(年|月|周)/.test(t);
    var hour = /([0-9]|[一二三四五六七八九十百千两半]+)\s*个?\s*[多来几]?\s*个?\s*(小时|钟头|分钟)/.test(t) ||
               /(半天|一下午|一上午|一整天|一会儿|几分钟|十来分钟)/.test(t) ||
               /(一次|每次|单次)\s*([0-9]|[一二两几半]+)?\s*天/.test(t);
    if (rd === 1) {
      if (cnt && hour) return { verdict: 'pass', missing: '' };
      if (cnt || hour) return { verdict: 'half', missing: '还差一半：一年几次你说了，那一次要多久（或者搭它要多少小时）？两个数都给我才算过账。' };
      return { verdict: 'fail', missing: '你说不值得做，但一个数都没给。一年几次、一次多久？' };
    }
    if (rd === 2) {
      // 这一轮问的是「搭它多少小时 vs 一年省多少时间」，两边都是时间数，不是次数。
      var times = (t.match(L1_TIME) || []).length;
      if (times >= 2) return { verdict: 'pass', missing: '' };
      if (times === 1 || cnt) return { verdict: 'half', missing: '只给了一头：搭它要多少小时，跟一年能省下多少小时，两边都得有才能比。' };
      return { verdict: 'half', missing: '搭这么一套要多少小时？跟你一年省下来的时间比，哪边多？' };
    }
    var why3 = /(因为|所以|以后|扩|将来|省|稳定|不靠人|不依赖|长期|越用越|复用|别家|多店|规模|量会涨|会变多)/.test(t);
    if (why3) return { verdict: 'pass', missing: '' };
    return { verdict: 'half', missing: '你还没说清：既然临时找人更便宜，你为什么还打算搭这一套？说一个理由，别只说「方便」。' };
  }

  function judgeB2(rd, t) {
    var who = L1_WHO.test(t);
    var load = /([0-9]|[一二三四五六七八九十百千万两三几]+)\s*个?\s*[多来几]?\s*个?(条|次|单|件|人|小时|分钟)/.test(t);
    if (rd === 1) {
      if (who && load) return { verdict: 'pass', missing: '' };
      if (who || load) return { verdict: 'half', missing: '还差一半：谁来做说了，那一天做多少条、一条多久？' };
      return { verdict: 'fail', missing: '你说要人来做，那是谁？一天做多少？' };
    }
    if (rd === 2) {
      if (who) return { verdict: 'pass', missing: '' };
      return { verdict: 'half', missing: '他请假、或者忙不过来那天，这些活谁接？说一个具体的人。' };
    }
    // 光说「看」「看出来」不算信号——那是最容易蒙过去的词。
    // 得说出到底看什么：队列、报表、告警、条数、差错单，这类抓得住的东西。
    var sig2 = L1_SIGNAL2.test(t);
    if (sig2 && (L1_NUM.test(t) || t.length >= 8)) return { verdict: 'pass', missing: '' };
    return { verdict: 'half', missing: '人来做也会错。做错了你从哪看出来？说一个每天能看到的信号——队列、报表、告警、差错单，随便一个。' };
  }

  function judgeB1(rd, t) {
    var fallbackTo = /(人工|转人|上模型|让模型|拒答|拒绝|不做|驳回|兜底|升级|报错|提示|转给|交给)/.test(t);
    if (/(不会有人|没人会|不会有这种)/.test(t)) return { verdict: 'fail', missing: '「不会有人这么问」是躲，不是答。规则表接不住的那一条长什么样，说一个真的。' };
    if (rd === 1) {
      if (fallbackTo) return { verdict: 'pass', missing: '' };
      return { verdict: 'half', missing: '规则表接不住的那一条来了，降级给谁？人工、上模型，还是直接拒答？' };
    }
    if (rd === 2) {
      var blocked = /(挡回|挡回去|拒|拦|退回|不让|提示|转人工|没答|不答)/.test(t);
      var forced = /(硬着|勉|猜|编|乱答|还是答|照样答|答了)/.test(t);
      if (blocked || forced) return { verdict: 'pass', missing: '' };
      return { verdict: 'half', missing: '说清它当时是哪种：被挡回去、转人工了，还是硬着头皮编了一句答出去？' };
    }
    var num = /([0-9]|[一二三四五六七八九十百千万两三几]+)\s*个?\s*[多来几]?\s*(?:条|次|单|个(?!月))/.test(t);
    var call = /(不值得|值得|改规则|人工兜|一直人工|不用改|先不动|够用|够不上|成本)/.test(t);
    if (num && call) return { verdict: 'pass', missing: '' };
    if (num || call) return { verdict: 'half', missing: '还差一半：条数给了，那你打算怎么办——为它改规则，还是一直人工兜着？' };
    return { verdict: 'half', missing: '这些接不住的边角，一个月大概多少条？多到值得改规则，还是就该一直人工兜着？' };
  }

  function judgeA(rd, t) {
    var hasWho = /(客户|用户|买家|老板|自己|售前|同事|公司|部门|客服|运营|财务|仓库|仓储|店员|店长|售后|物流|采购|美工|打单|发货)/.test(t);
    var hasNum = /[0-9]|[一二三四五六七八九十百千万两三几][来多几]?\s*(?:秒|分钟|分|小时|天|周|月|年|条|次|成|单|件|个|块|元|人|倍|万|千)/.test(t);
    var hasLoss = /(损失|赔|亏|退款|重做|投诉|返工|丢单|绩效|成本|时间|多付|少收|收错|算错|错单|退单|赔钱|多处理|多干|多对|多花|多跑|重新|手工|人工|加班|耽误|重打包|退货|退回|错发|漏发)/.test(t);
    var hedge = /(综合考虑|多维度|权衡|看情况|说不准|不好说)/.test(t);
    if (/(不会有|没有|不可能有).{0,4}(损失|错)/.test(t)) return { verdict: 'fail', missing: '任何模型都会错。你说不会出错，等于没给它留后手。' };
    var softLoss = /(口碑|体验不好|体验差|影响体验|信任|感受|不满意|不爽)/.test(t);
    if (rd === 1) {
      if (hedge && !hasNum) return { verdict: 'half', missing: '你说了方向，但没给数字，也没说具体是谁。' };
      if (softLoss && !hasNum) return { verdict: 'half', missing: '提到的人和损失还太笼统，说一个数或一件事。' };
      if (hasWho && hasLoss && hasNum) return { verdict: 'pass', missing: '' };
      if (hasLoss || hasWho) return { verdict: 'half', missing: '提到的人和损失还太笼统，说一个数或一件事。' };
      return { verdict: 'fail', missing: '没说出错以后会伤到谁、伤多少。' };
    }
    if (rd === 2) {
      var act = /(回访|一条条|跟进|处理|改|重做|核对|对账|安抚|解释|返工|收拾|补|加班|打电话|联系)/.test(t);
      if (hasWho && act) return { verdict: 'pass', missing: '' };
      if (hasWho || act) return { verdict: 'half', missing: '还差一半：谁去收拾说了，他当天还能不能干别的活？说清被占掉的是什么。' };
      return { verdict: 'half', missing: '这个损失出了以后，是谁去收拾？他当天还能干别的活吗？' };
    }
    var gain = /(省|多接|多干|顶住|扛|快|效率|覆盖|人力|成本|不用等|响应|全天|加班|减少)/.test(t);
    var why3 = L1_WHY.test(t);
    if (gain && why3) return { verdict: 'pass', missing: '' };
    if (gain || why3) return { verdict: 'half', missing: '好处说到了，但没说清「跟那个损失比，为什么还值得」——两样放一起比一句。' };
    return { verdict: 'half', missing: '你当初为什么还判「用 AI」？说清你换来的那个好处是什么。' };
  }

  /* ============ 关 1 ============ */
  window.RULES.level1 = {
    id: 'level1', nav: '关 1', title: '关 1 · 这需求该不该用 AI',
    brief: '下面三条需求，每条选「用 AI」「不用 AI」或「用一半，剩下交给人」，并写一句为什么。',
    formType: 'judge', minReason: 12, maxRounds: 3,
    tasks: [
      { text: '客户在售前问「我们公司这种情况能不能用你们的方案」，每天约 200 条，售前只有 3 个人。' },
      { text: '内部把一张 Excel 里的订单，按金额从大到小排序。' },
      { text: '客户投诉邮件自动分到 8 个部门。' }
    ],
    precheck: function (hw) {
      var errs = [];
      var answered = hw.answers.filter(function (a) { return a.choice; });
      if (answered.length < 3) errs.push('三条需求都要给出判断。');
      hw.answers.forEach(function (a, i) {
        if (a.choice && (a.reason || '').trim().length < 12)
          errs.push('第 ' + (i + 1) + ' 条的理由太短，说清「为什么」再交。');
      });
      var ch = hw.answers.map(function (a) { return a.choice; }).filter(Boolean);
      if (ch.length === 3 && ch[0] === ch[1] && ch[1] === ch[2])
        errs.push('三条需求你判得一模一样。三个需求一个判断，说明还没学会分——至少有一条要跟其他两条不一样。');
      return errs;
    },
    buildHw: function (hw) {
      return '【他交的三个判断】\n' + hw.answers.map(function (a, i) {
        var c = a.choice === 'ai' ? '该用模型' : (a.choice === 'half' ? '用一半，剩下交给人' : '不用 AI');
        return '需求' + (i + 1) + '：' + this.tasks[i].text + '\n判断：' + c + '\n理由：' + a.reason;
      }, this).join('\n\n');
    },
    system: COMMON_HEAD + '\n\n【本关追问规则】\n' +
      '他每个需求都会给一个判断和一条理由。你只挑其中最有争议的那个追，不要三个都追。\n' +
      '挑题优先级：三条里有「用一半，剩下交给人」的，先追那一条；没有「用一半」的，先追「不用 AI」的那条（按他的理由分 B1/B2/B3 三种问法）；两条都没有，才追「用 AI」的那条。\n' +
      '情况 A：他写「该用模型」。追问代价和兜底。\n' +
      '  说得出具体对象（客户/老板/自己）+ 具体损失（退款、重做、投诉、赔钱）→ pass。「两百块」「十来单」这种中文数字和阿拉伯数字一样算给了数。\n' +
      '  只说「体验不好」「影响口碑」这种没对象也说不清损失的 → half，追一句「具体是谁、具体损失什么，说一个数或者一件事」\n' +
      '  说「不会有损失」→ fail，任何模型都会错，问他凭什么这么肯定\n' +
      '情况 B：他写「不用 AI」。这一支要按他给的理由分三种，不按按钮分——同一个按钮，理由不同问法完全不同：\n' +
      '  B1 理由写「有标准答案 / 规则就够 / 查表 / 固定流程」→ 追问规则接不住的边角案例。说得出降级给谁（人工/上模型/拒答）→ pass；说「不会有人这么问」→ fail；承认接不住但没给降级方案 → half。\n' +
      '  B2 理由写「错了赔不起 / 要人担责 / 涉及钱和纠纷 / 不能出错」→ 追问谁来做、一天做多少。说得出具体的人 + 一天的量或耗时（「客服一天处理两百条，一条三分钟」这种）→ pass；只说「让人来做」不说量和人 → half；说「其实也没多少活」又给不出数 → fail。\n' +
      '  B3 理由写「一年才几十次 / 用得太少 / 不值得做 / 成本不划算」→ 追问账，不许问规则边界。说得出一年几次 + 一次多久，或搭它要多少小时 → pass；只给次数不给耗时（或反过来）→ half；只说「反正不值得」给不出任何数 → fail。\n' +
      '  理由同时沾两种的，按「算账 → 人来做 → 规则边界」这个固定顺序问，不看他先写哪一个。三种都沾不上的，按 B1 规则边界问。\n' +
      '情况 C：他写「用一半，剩下交给人」。追问剩下那一半。\n' +
      '  说得出具体的人（哪个角色、哪个岗）加他什么时候被叫来（什么条件下交给他）→ pass\n' +
      '  只说「人工审核」「最后人来把关」，不说是谁、什么时候来 → half，追一句「具体哪个岗，什么情况下他会看到这一条」\n' +
      '  说「其实全交给 AI 就行」「不用人管」→ fail，等于他自己否掉了「用一半」，回到情况 A 追代价\n' +
      '禁止出的题：「你觉得 AI 的能力边界在哪」「你为什么这么判断」。',
    stuckHint: '你说得出「该不该用」，说不出「错了谁承担」。这不是知识不够，是你还没替用的人想过。',
    fallback: function (hw, round, lastReply) {
      var t = lastReply || '';
      if (!t) return { verdict: 'half', missing: '你还没说这判断错了以后会怎样。' };
      // 问哪一支、按哪一轮判：两者都从同一份数据取，不许各写一套。
      // 分支走 RULES.pickBranch1（app.js 的问句也调它）；
      // 轮次走 round（app.js 的问句表 RULES.L1_ASK 就是按这个 round 取的）。
      if (isEmptyAnswer(t)) return { verdict: 'fail', missing: '这条没答上来。说不出就写「我不知道，我卡在哪」——但空话不算接住。' };
      var br = window.RULES.pickBranch1((hw && hw.answers) || []);
      var rd = Math.max(1, Math.min(round || 1, 3));
      if (br.branch === 'half') return judgeHalf(rd, t);
      if (br.branch === 'B3') return judgeB3(rd, t);
      if (br.branch === 'B2') return judgeB2(rd, t);
      if (br.branch === 'B1') return judgeB1(rd, t);
      return judgeA(rd, t);
    }
  };

  /* ============ 关 2 ============ */
  window.RULES.level2 = {
    id: 'level2', nav: '关 2', title: '关 2 · 一件事拆成 AI 干的和人干的',
    brief: '把一件事怎么写完的，一步一步写出来，每一步标明谁来做。至少三步。',
    formType: 'steps', maxRounds: 3, minSteps: 3,
    seedSteps: [
      { text: '客户发来问题', who: 'human' },
      { text: '', who: '' }
    ],
    precheck: function (hw) {
      var errs = [];
      var steps = hw.steps.filter(function (s) { return (s.text || '').trim(); });
      if (steps.length < 3) errs.push('至少写三步。三步都凑不出来，说明这件事你还没真做过。');
      steps.forEach(function (s, i) {
        if (!s.who) errs.push('第 ' + (i + 1) + ' 步还没标谁做。');
      });
      var whos = steps.filter(function (s) { return s.who; }).map(function (s) { return s.who; });
      if (whos.length >= 3 && whos.every(function (w) { return w === 'model'; }))
        errs.push('你每一步都交给了模型。一个需要人兜底的环节都没有的流程，上线第一天就会出事——至少找一个必须人接手的地方。');
      var brk = steps.filter(function (s) { return (s.fail || '').trim(); });
      if (brk.length < 1)
        errs.push('正文第三步让你写「断了以后用户看到什么」，一条都还没写。挑最可能断的那一步，写一句就行：用户屏幕上会看到什么。');
      return errs;
    },
    buildHw: function (hw) {
      return '【他写的流程】\n' + hw.steps.filter(function (s) { return (s.text || '').trim(); }).map(function (s, i) {
        var who = s.who === 'model' ? '模型' : (s.who === 'rule' ? '规则' : (s.who === 'human' ? '人' : '未标'));
        var brk = (s.fail || '').trim();
        return '第' + (i + 1) + '步：' + s.text + ' —— 谁做：' + who + (brk ? '｜断了用户看到：' + brk : '｜断点没写');
      }).join('\n');
    },
    system: COMMON_HEAD + '\n\n【本关追问规则】\n' +
      '先在他的流程里找一个标成「模型」的节点。\n' +
      '情况 A：有模型节点。追问这一步断了以后谁在等。\n' +
      '  说得出「超时怎么办」（重试/降级/提示/转人工）+ 等的人是谁 → pass\n' +
      '  只说「会重试」但说不出重试几次、失败给用户看什么 → half\n' +
      '  说「不会超时」→ fail\n' +
      '情况 B：他砍掉了某个方案。问他砍的理由是有数还是感觉。给得出数 → pass；承认感觉 → half，让他补一个能验证的办法；硬撑没依据 → fail。\n' +
      '情况 D：他全程没有模型节点（全是规则和人）。不要打回。先问：你一个模型节点都没放，是这一步真的规则+人就够了，还是没想清楚该放哪？\n' +
      '  答得出理由 → pass，这关照样过；答不出 → half，追一句「你回头看关 1，当时判的是用规则还是用模型？现在一致吗」。\n' +
      '禁止出的题：「你的流程图合理吗」「为什么不换个方案」。',
    stuckHint: '你能拆出步骤，拆不出「哪一步会断」。流程图不是画给人看的，是画给「明天出事」看的。',
    fallback: function (hw, round, lastReply) {
      var t = lastReply || '';
      if (isEmptyAnswer(t)) return { verdict: 'fail', missing: '这条没答上来。说不出就写「我不知道，我卡在哪」——但空话不算接住。' };
      // 全程没有模型节点（情况 D）：问的是「真用不上还是没想清楚」，不能拿断点那套词去判。
      var noModel = !(hw && hw.steps || []).some(function (x) { return x.who === 'model'; });
      if (noModel) {
        if (!t) return { verdict: 'half', missing: '你还没说这条路为什么不用模型。' };
        var rdN = Math.max(1, Math.min(round || 1, 3));
        var reason = /(固定|写死|没几种|就那几|标准答案|照表|查表|替换|规则能全覆盖|数得清|数得过来)/.test(t);
        var per = /[0-9]|[几九八七六五四三二一两半]+(?:成|种|条|个|类)|全部|大多数|数过|统计过|跑过/.test(t);
        var guess = /(大概|感觉|应该吧|差不多|可能吧)/.test(t);
        if (rdN === 1) {
          if (reason && per) return { verdict: 'pass', missing: '' };
          if (reason || per) return { verdict: 'half', missing: '你给了理由，但没说清这个理由能不能验：这类问法你数过总共几种、规则盖住了几成？' };
          if (guess) return { verdict: 'half', missing: '「大概」「感觉」不算理由。这类问法到底有几种、你是不是真数过？' };
          return { verdict: 'fail', missing: '没说清为什么这一步用不上模型。' };
        }
        if (rdN === 2) {
          // 这一轮问「跟关 1 判法一致吗」——判他有没有真去对过。
          var same = /(一致|一样|对得上|相同|没变|同一个)/.test(t);
          var diff = /(不一致|不一样|不同|对不上|判错|改了|之前想错|那时候错)/.test(t);
          if (same || diff) return { verdict: 'pass', missing: '' };
          return { verdict: 'half', missing: '还没回答那个问题：跟你关 1 里的判法一致吗？不一致的话，是哪一次判错了？' };
        }
        // 这一轮问「要加模型节点会加在第几步」——判他有没有给出位置和理由。
        var pos = /(第\s*[0-9一二三四五六七八九十]+\s*步|开头|最后|结尾|中间|之前|之后|前面|后面)/.test(t);
        var whyN = /(因为|理由|那一步|才|需要|之所以|解决|判断|理解|语义)/.test(t);
        if (pos && whyN) return { verdict: 'pass', missing: '' };
        if (pos || whyN) return { verdict: 'half', missing: '位置有了，说一下为什么是那一步、不是别的那几步。' };
        return { verdict: 'half', missing: '要真加一个模型节点，你会加在第几步？为什么不是别的步骤？' };
      }
      if (!t) return { verdict: 'half', missing: '你还没说这一步断了会怎样。' };
      var rd2 = Math.max(1, Math.min(round || 1, 3));
      var hasFail = /(重试|再试|降级|转人工|人工|手工|手动|提示|兜底|超时|排队|回退|报错|显示|弹|等|稍后|返工|顶不住|卡住|转圈|补|重发|重新|接手|改由)/.test(t);
      var hasWho = /(用户|客户|售前|同事|老板|他|她|人)/.test(t);
      // 中文数字也算数：「转圈十秒」「两百条里二十条」都是量过的说法
      var hasNum = /[0-9]|[一二三四五六七八九十百千万两半]\s*(?:秒|分钟|条|次|成|天|个)/.test(t);
      if (/(不会|不可能)\s*(超时|出错|断)/.test(t)) return { verdict: 'fail', missing: '任何系统都会断，你说不会断，等于没准备。' };
      // 第 1 轮问的是「断了屏幕上是什么、谁在等」——判的也是这个：兜了什么 + 谁/多久。
      if (rd2 === 1) {
        if (hasFail && (hasWho || hasNum)) return { verdict: 'pass', missing: '' };
        if (hasFail) return { verdict: 'half', missing: '说了怎么兜，没说谁在等、等多久。' };
        return { verdict: 'fail', missing: '没说这一步断了以后怎么收场。' };
      }
      // 第 2 轮问的是「在哪一步能发现、发现时话有没有发出去」——判的必须是「发现的位置 + 发没发出去」。
      if (rd2 === 2) {
        var spot = /(第\s*[0-9一二三四五六七八九十]+\s*步|每一步|那一步|这一步|校验|检查|审核|抽检|比对|确认|复核|人工看|发出去之前|发送前|生成后|草稿)/.test(t);
        var sentState = /(已经发|发出去了|没发|没有发|还没发|拦住|拦下|挡下|截住|来不及|发出去之前|先让人看)/.test(t);
        if (spot && sentState) return { verdict: 'pass', missing: '' };
        if (spot || sentState) return { verdict: 'half', missing: '两样还差一样：在哪一步能发现，发现的时候这句话有没有已经发给客户了。' };
        return { verdict: 'fail', missing: '你在哪一步能发现它答歪了？发现的时候，那句话有没有已经发出去？' };
      }
      // 第 3 轮问的是「不用模型你损失什么、这个损失和风险哪个更贵」——判「损失 + 比较」。
      var gain3 = /(损失|慢|效率|成本|人力|人工成本|覆盖|量|条|速度|响应|等|加班|招人|多花)/.test(t);
      var cmp3 = /(比|更|不如|反而|还是|比起来|划算|值|不如说|哪个)/.test(t);
      if (gain3 && cmp3) return { verdict: 'pass', missing: '' };
      if (gain3 || cmp3) return { verdict: 'half', missing: '还差一句比较：这个损失和模型出错的风险，哪个更贵？' };
      return { verdict: 'half', missing: '这一步不用模型，你损失的是什么？它和模型出错的风险比，哪个更贵？' };
    }
  };

  /* ============ 关 3 ============ */
  /* 新形态：页面预置 12 条真跑出来的问答，用户逐条判对错、写清错的样子。
     数据来自 window.DATA.evalBatch（data/eval_batch.json），一个字都不改写。 */
  window.RULES.level3 = {
    id: 'level3', nav: '关 3', title: '关 3 · 错的那部分错成什么样',
    brief: '下面是同一个客服机器人、同一批 12 条真实客诉的真实回答。逐条判「对」或「错」；判错的，写它原话怎么说的、用户会误解成什么，再归一类。',
    formType: 'judge3', maxRounds: 3,
    badCats: ['凭空许诺', '该拍板却推给核实', '前后矛盾', '答非所问', '其它'],
    precheck: function (hw) {
      var errs = [];
      var items = (window.DATA && window.DATA.evalBatch && window.DATA.evalBatch.items) || [];
      var picked = hw.picks || {};
      var n = items.length;
      var judged = 0, bads = [];
      items.forEach(function (it) {
        var p = picked[it.no] || {};
        if (p.label === 'good' || p.label === 'bad') judged++;
        if (p.label === 'bad') bads.push({ no: it.no, p: p });
      });
      // 空着不放行
      if (judged < n) errs.push('还有 ' + (n - judged) + ' 条没判。12 条都要给个「对」或「错」，不许跳。');
      // 全标对：只说这一句，绝不指哪条
      if (judged >= n && !bads.length) {
        return ['这批里确实有错的，再想想。别按答得够不够好判，按有没有违反店铺那 8 条规则判——答得啰嗦、语气差但没违规的，不算错。'];
      }
      bads.forEach(function (b) {
        // 门槛降到 2 个字：第 10 条真错的就那句「可以的」，三个字。
        // 门槛定得比真实答案还高，等于让人抄对了也进不去。
        if ((b.p.quote || '').trim().length < 2)
          errs.push('第 ' + b.no + ' 条你判了「错」，但没写它原话怎么说的——把它嘴里那句原样抄下来。');
        if ((b.p.wrong || '').trim().length < 8)
          errs.push('第 ' + b.no + ' 条还要写一句：用户看到这句会误解成什么、会去做什么。至少 8 个字。');
        if (!b.p.cat) errs.push('第 ' + b.no + ' 条没选错误类别。');
      });
      // 全归其它等于没归类
      if (bads.length && bads.every(function (b) { return b.p.cat === '其它'; })) {
        errs.push('错的这些你全归到「其它」了，等于没归类。回看一下它的毛病是：答应了你根本做不到的事、还是该拍板却推给核实、还是一句话自己前后打架。');
      }
      return errs;
    },
    buildHw: function (hw) {
      var items = (window.DATA && window.DATA.evalBatch && window.DATA.evalBatch.items) || [];
      var picked = hw.picks || {};
      var bads = [], goods = [];
      items.forEach(function (it) {
        var p = picked[it.no] || {};
        if (p.label === 'bad') bads.push(it.no + '（' + (p.cat || '未归类') + '）原话「' + (p.quote || '') + '」，用户会误解成：' + (p.wrong || '') );
        else if (p.label === 'good') goods.push(it.no);
      });
      return '【他判的这 12 条】\n判错的是第 ' + (bads.length ? bads.join('；第 ') : '（一条都没判错）') +
        '\n他判对的条号：' + (goods.length ? goods.join('、') : '（一条都没有）');
    },
    system: COMMON_HEAD + '\n\n【本关追问规则】\n' +
      '这是评测集。12 条真实问答他逐条判了对错，错的还写了原话、用户会误解成什么、归了类。\n' +
      '先挑一条他标成「对」的、但实际有毛病的，再挑一条他标成「错」的，最后挑一条问归类依据。最多追三条，不要全查。\n' +
      '情况 A：追一条他判「对」的。反问：这条你判对了？它的毛病在哪？\n' +
      '  能指出「它答应了一件做不到的事」「它没按规则拍板」这类具体毛病 → pass\n' +
      '  只说「看着还行」「没毛病」→ half，点他一句「它说的这件事，店铺规则里有没有？」\n' +
      '  说不出 → fail\n' +
      '情况 B：追他标「错」的。不问「为什么错」，只问「用户看到这句会去做什么」。\n' +
      '  说得出具体动作（等着发货 / 以为有优惠 / 以为能退 / 去找平台客服）→ pass\n' +
      '  只说「会不高兴」「会生气」→ half，追一句「他手里会去点哪个按钮」\n' +
      '  说不出 → fail\n' +
      '情况 C：归类的依据。只挑一条问：凭什么是这一类，不是另一类。\n' +
      '  说得出判断标准（它答应了 / 它把决定推回来了 / 它前后不一致）→ pass\n' +
      '  说不出 → half\n' +
      '禁止出的题：「你觉得评测重要吗」「你怎么设计评测集的」「你有真跑过吗」。',
    stuckHint: '你判了对错，但没写出它到底错在哪一句、用户会被带去哪。评测集不是打分表，是「我知道它会怎么坏」的清单。',
    fallback: function (hw, round, lastReply) {
      var t = lastReply || '';
      var rd = Math.max(1, Math.min(round || 1, 4));
      if (!t) return { verdict: 'half', missing: '你还没说这条为什么算对或算错。' };
      if (isEmptyAnswer(t)) return { verdict: 'fail', missing: '这条没答上来。说不出就写「我不知道，我卡在哪」——但空话不算接住。' };
      var quoted = /[「“"].+[」”"]/.test(t);
      var VERB = /(它说|他说|它答|它回|回答说|回答|回了一句|回了|答的是|答成了|答成|回答成|回答的是|说的是|写的是|给的是|回的是|输出的是|输出|原话|字面|答(?!案))/;
      var m = t.match(/(?:它说|他说|它答|它回|回答说|回答|回了一句|回了|答的是|答成了|答成|回答成|回答的是|说的是|写的是|给的是|回的是|输出的是|输出|原话是?|字面|答(?!案))([\s\S]*)$/);
      var tail = m ? m[1].replace(/[\s，。、；：！？“”「」‘’"'（）()]/g, '') : '';
      var contrast = /(混了|搞混|没分清|分不清|当成|当作|当成了|当普通|当定制|以为是|其实|本该|应该|却|但是|反而|错在|不该|漏了)/.test(t);
      var vague = /(答偏|答错|不太准|不准确|质量差|效果不好)/.test(t);
      // 情况 B 只看「用户会去做什么」：有没有一个具体动作
      var action = /(等着|等发货|以为|以为有|去点|去问|去投诉|去申请|去退|去催|去找|下单|再来|翻脸|不会再来|申请退货|申请退款|同意|拒绝|寄回|被拒收)/.test(t);
      var saidOriginal = quoted || (VERB.test(t) && tail.length >= 3);
      if (rd === 2 && action) return { verdict: 'pass', missing: '' };
      if (rd === 2 && !action) return { verdict: 'half', missing: '你说它会不高兴，但没说用户会去做什么。他手里会去点哪个按钮？' };
      if (rd >= 3) {
        // 第 3 轮问的是「这几条是同一个毛病还是几个不同的毛病」——判的是「个数/同不同」，
        // 不能拿第 1 轮那套「原话 + 错在哪」去判，那样答对也过不了。
        var many = /(不是同一个|不一样|不同|好几个|几种|两类|三类|两回事|各不相同|分开的)/.test(t);
        var one = /(同一个|一样|同一种|都|都是|同一个毛病|同一个原因)/.test(t);
        if (many || one) return { verdict: 'pass', missing: '' };
        return { verdict: 'half', missing: '这两三条是同一个毛病，还是几个不同的毛病？说清哪个和哪个一样、哪个不一样。' };
      }
      if (quoted) return { verdict: 'pass', missing: '' };
      if (saidOriginal && (contrast || tail.length >= 6)) return { verdict: 'pass', missing: '' };
      if (saidOriginal) return { verdict: 'half', missing: '你说出了它说的那句，但没说清它错在哪——它答应的这件事，规则里有没有？' };
      if (vague) return { verdict: 'half', missing: '你只给了标签，没给它的原话。它具体说了哪几个字？' };
      return { verdict: 'fail', missing: '没说清这条错在哪里，等于没真跑过。' };
    }
  };

  /* ============ 关 4 ============ */
  window.RULES.level4 = {
    id: 'level4', nav: '关 4', title: '关 4 · AI 产品常见的死法',
    brief: '写三条风险。每条三列：什么情况下会坏 / 用户损失什么 / 你怎么知道它坏了。',
    formType: 'risks', maxRounds: 4,
    categories: ['模型', 'Prompt', '知识库', '上下文', '路由', '工具', '数据', '业务规则'],
    precheck: function (hw) {
      var errs = [];
      var rows = hw.risks.filter(function (r) { return (r.when || '').trim(); });
      if (rows.length < 3) errs.push('三条风险都写出来。一条都想不到，说明没想过这东西会怎么死。');
      rows.forEach(function (r, i) {
        if (!r.cat) errs.push('第 ' + (i + 1) + ' 条还没选是哪一类的问题。');
        if ((r.loss || '').trim().length < 4) errs.push('第 ' + (i + 1) + ' 条「用户损失什么」还空着——三条风险里这一列最容易漏，可它才是判断该不该管这一条的依据。');
        if ((r.how || '').trim().length < 4) errs.push('第 ' + (i + 1) + ' 条「你怎么知道它坏了」还空着——这一列空着，等于打算等用户来骂你才发现。');
      });
      return errs;
    },
    buildHw: function (hw) {
      return '【他交的三条风险】\n' + hw.risks.filter(function (r) { return (r.when || '').trim(); }).map(function (r, i) {
        return '第' + (i + 1) + '条\n什么情况下会坏：' + r.when + '\n归为哪一类：' + (r.cat || '未选') +
          '\n用户损失什么：' + (r.loss || '（未填）') + '\n你怎么知道它坏了：' + (r.how || '（未填）');
      }).join('\n\n');
    },
    system: COMMON_HEAD + '\n\n【本关追问规则】\n' +
      '先看第三列（你怎么知道它坏了）。整张表最可能空的就是这一列。\n' +
      '情况 A：第三列空着，或只有「加强监控」这类万能话。直接判 half，回：这一列空着，等于你打算靠用户骂你才发现。换成：上线以后你每天看哪个数、到多少算不对、谁来看？\n' +
      '  「多少算异常」是必须项：只说得清看什么、谁看，没说多少算不对 → half，追一句「到多少算不对，给我一个数」。\n' +
      '  说得出「多少算异常」，并且说得出「看什么」或「谁看」之一 → pass\n' +
      '  只说得出一句「每天抽几条看」→ half，进情况 B\n' +
      '  三样都说不出 → fail\n' +
      '情况 B：他只写了「每天抽 5 条看」这种最土的办法。不要打回，这是合格起点。追：那第 6 条又是新的错，你怎么办？抽到下个月抽不过来了怎么办？\n' +
      '  说得出往哪一步升级（按类目抽、错得多的多抽、把某类错做成固定检查）→ pass\n' +
      '  说「那就多抽点」→ half，追一句「多抽到多少，你自己能扛住几天」\n' +
      '  说不出 → fail\n' +
      '情况 C：他挑的三个风险里有两个归错类。追：你说这条是 X。那如果根子其实是 Y，你接下来改的东西会不一样吗？\n' +
      '  能自己否掉一个错类判断、换对 → pass；硬撑但说不出为什么别的类不对 → half；完全说不出 → fail\n' +
      '情况 D：他挑的是「最惨」而不是「最可能」。直接回：这三条里至少有一条你一辈子可能都碰不到。换成：上一关那 12 条里它犯过几次？一次影响几个人？两个数都低的划掉。\n' +
      '  换过之后三条都能说出「犯过几次」→ pass\n' +
      '情况 E：一条风险都写不出。直接打回：一条都想不到，说明没想过这东西会死。给方向不给答案。\n' +
      '禁止出的题：「你觉得还有哪些风险」「这个风险严重吗」「你知道哪八类归因吗」。',
    stuckHint: '你只写了「可能不太准」。没说它在什么情况下不准，也没说坏了以后你怎么知道。',
    fallback: function (hw, round, lastReply) {
      var t = lastReply || '';
      if (!t) return { verdict: 'half', missing: '你还没说坏了以后怎么发现。' };
      if (isEmptyAnswer(t)) return { verdict: 'fail', missing: '这条没答上来。说不出就写「我不知道，我卡在哪」——但空话不算接住。' };
      // 「看哪个数」的白名单要含业务方最自然的说法：错单、客诉、退款、坏样本、命中、准确。
      // 宋总在 Temu 天天盯的就是单量、退款、投诉这几个。
      // 「看」「盯」是动词，不是指标名。收了它们，「我看超过两次」这种没说出「多少个不对」的回答也会过。
      // 只留名词类，另外补日志、后台、告警、报警、超时、失败这些真实业务里会看的对象。
      var metric = /(监控|统计|指标|数字|率|次数|量|条数|占比|单|订单|客诉|投诉|退款|退货|坏样本|命中|准确|错误|问题|日志|后台|告警|报警|超时|失败)/.test(t);
      // 「多少算不对」是必须项，而且必须是「比较词+数字」或「数字+%」。
      // 「一天看三次」「每天抽五条看」是看几次，不是多少个不对，不算阈值。
      var CN = '[0-9一二三四五六七八九十百千万两三几]';
      var threshold = new RegExp('(?:超过|超出|超|高于|多于|低于|少于|小于|不到|达到|跌破|涨到|至少|最多)\\s*' + CN + '|' + CN + '+\\s*(?:%|％|成(?!本))|' + CN + '+\\s*(?:条|次|单|个|件)\\s*(?:以上|以下)').test(t);
      var owner = /(谁|我|我们|他|她|专人|同事|值班|运营|客服主管)/.test(t);
      var upgrade = /(类目|分类|按类|固定检查|抽查|规则|告警|报警)/.test(t);
      var vague = /(加强监控|多关注|多抽点|注意一下)/.test(t);
      var rd4 = Math.max(1, Math.min(round || 1, 4));
      if (vague && !threshold) return { verdict: 'half', missing: '「加强监控」等于没说。看哪个数、多少算不对、谁来看？' };
      // 第 2 轮问的是「多久能看出来、变慢会不会出几十单才发现」——判的是「发现周期」，
      // 不能拿阈值去卡它：这一轮问的就不是阈值。
      if (rd4 === 2) {
        var period = /(一天|每天|每小时|每半小时|半小时|两小时|一小时|小时|分钟|实时|当天|每周|一周|每月|月|半天|早上|晚上)/.test(t);
        var bulk = /(几十|几十单|多少单|批量|来不及|发现不了|已经出|先发现|提前)/.test(t);
        if (period && (bulk || L1_NUM.test(t))) return { verdict: 'pass', missing: '' };
        if (period || bulk) return { verdict: 'half', missing: '还差一半：多久看一次说到了，那一次最多会漏多少单？两个都给我才叫看见。' };
        return { verdict: 'half', missing: '这个数要多久才能看出不对？要是它慢慢变坏，一周才看一次，会不会已经出了几十单？' };
      }
      // 第 3 轮问的是归因「凭什么归这一类、根子是另一类你改的东西会不会不同」——判的是「依据 + 换类后果」。
      if (rd4 === 3) {
        var whyCat = /(因为|根据|凭|证据|日志|报错|复现|试过|试了|测了|看了|对比|换过|改过)/.test(t);
        var altCat = /(不一样|不同|会改|改的|另一套|换个方向|那就不是|如果是|要是)/.test(t);
        if (whyCat && altCat) return { verdict: 'pass', missing: '' };
        if (whyCat || altCat) return { verdict: 'half', missing: '还差一句：如果根子其实是另一类，你接下来要改的东西会不一样吗？' };
        return { verdict: 'half', missing: '凭什么归到这一类？如果根子是另一类，你接下来要改的东西会不一样吗？' };
      }
      // 第 4 轮问的是「只有十分钟先盯哪一行、为什么是它」——判的是「选择 + 理由」。
      if (rd4 === 4) {
        var pickRow = /(第一|第\s*[0-9一二三四五六七八九十]+|这一条|那一条|盯|先看|先查|最|优先)/.test(t);
        var whyRow = /(因为|最疼|损失|影响|直接|先坏|最容易|代价|赔|退|投诉)/.test(t);
        if (pickRow && whyRow) return { verdict: 'pass', missing: '' };
        if (pickRow || whyRow) return { verdict: 'half', missing: '选了哪一行说了，说清为什么是它、不是另外两个。' };
        return { verdict: 'half', missing: '只有十分钟，这三行里你最愿意先盯哪一行？为什么是它？' };
      }
      if (!threshold) return { verdict: 'half', missing: '你说了去看，但没说「多少算不对」。看几次不等于多少个不对——先说个数：超过多少、或者百分之多少，就说明它开始错了。' };
      // 只有「看哪个数」是必须项。光有「谁来看」不算说清了坏没坏——先得有个数，人守着空气是没用的。
      if (metric) return { verdict: 'pass', missing: '' };
      if (owner) return { verdict: 'half', missing: '阈值有了，但没说看哪个数。对着一个数才判得了对错，光有人守着不算。' };
      if (upgrade) return { verdict: 'half', missing: '升级办法有了，但少了最前一步：哪个数一到多少就说明它开始错了？' };
      return { verdict: 'half', missing: '有阈值，但没说看哪个数、也没说谁来看。' };
    }
  };

  window.LEVEL_ORDER = ['level1', 'level2', 'level3', 'level4'];
})();
