/* 模型调用：3 次重试 + 12 秒超时 + 规则兜底。永不把 key 写进页面。 */
window.API = (function(){
  var FREE_URL = 'https://text.pollinations.ai/openai';
  var TIMEOUT = 8000, RETRY = 3, GAP = 700;

  function getKey(){ try { return localStorage.getItem('pm_coach_key') || ''; } catch(e){ return ''; } }

  function buildCfg(){
    var k = getKey();
    if (k) return {
      url: 'https://api.deepseek.com/chat/completions',
      headers: { 'content-type':'application/json', 'authorization':'Bearer ' + k },
      model: 'deepseek-chat', kind: 'paid'
    };
    return {
      url: FREE_URL,
      headers: { 'content-type':'application/json', 'referer':'https://sulome.github.io/' },
      model: 'openai', kind: 'free'
    };
  }

  function once(sys, user, cfg){
    return new Promise(function(resolve, reject){
      var ctrl = new AbortController();
      var timer = setTimeout(function(){ ctrl.abort(); reject(new Error('timeout')); }, TIMEOUT);
      var body = { model: cfg.model, temperature: 0.4,
        messages: [{role:'system', content: sys}, {role:'user', content: user}] };
      fetch(cfg.url, { method:'POST', headers: cfg.headers, body: JSON.stringify(body), signal: ctrl.signal })
        .then(function(r){
          clearTimeout(timer);
          if (!r.ok) throw new Error('http' + r.status);
          return r.json();
        })
        .then(function(d){
          var t = d.choices && d.choices[0] && d.choices[0].message && d.choices[0].message.content;
          if (!t) throw new Error('empty');
          resolve(t);
        })
        .catch(function(e){ clearTimeout(timer); reject(e); });
    });
  }

  function parseJSON(text){
    // 去掉可能包着它的代码块或多余文字
    var m = String(text).match(/\{[\s\S]*\}/);
    if (!m) return null;
    try { return JSON.parse(m[0]); } catch(e){ return null; }
  }

  /* 主入口：失败就返回 null，由调用方走兜底 */
  async function ask(sys, user){
    var cfg = buildCfg();
    var lastErr = '';
    // 断网时别白等：浏览器自己说没网，直接走兜底
    if (typeof navigator !== 'undefined' && navigator.onLine === false)
      return { _failed: true, _source: cfg.kind, _err: 'offline' };
    for (var i = 0; i <= RETRY; i++){
      try {
        var txt = await once(sys, user, cfg);
        var obj = parseJSON(txt);
        if (obj && (obj.verdict || obj.ask || obj.question)) {
          obj._source = cfg.kind;
          obj._attempts = i + 1;
          return obj;
        }
        lastErr = 'badformat';
      } catch(e){
        lastErr = e.message || 'error';
        // 免费接口的 402/429/503 是「每 45 秒 1 次」的硬限流，重试只会更慢，立刻落兜底
        if (cfg.kind === 'free' && /http(402|429|503)/.test(lastErr))
          return { _failed: true, _source: cfg.kind, _err: 'ratelimit' };
      }
      if (i < RETRY) await new Promise(function(r){ setTimeout(r, GAP); });
    }
    return { _failed: true, _source: cfg.kind, _err: lastErr };
  }

  /* 关 3「试一条」用：单次、原样返回文本、不解析 JSON、超时 10 秒、免费通道不重试 */
  async function chat(sys, user){
    var cfg = buildCfg();
    if (typeof navigator !== 'undefined' && navigator.onLine === false)
      return { _failed: true, _source: cfg.kind, _err: 'offline' };
    var ctrl, timer;
    try {
      var txt = await new Promise(function(resolve, reject){
        ctrl = new AbortController();
        timer = setTimeout(function(){ ctrl.abort(); reject(new Error('timeout')); }, 10000);
        var body = { model: cfg.model, temperature: 0.4,
          messages: [{role:'system', content: sys}, {role:'user', content: user}] };
        fetch(cfg.url, { method:'POST', headers: cfg.headers, body: JSON.stringify(body), signal: ctrl.signal })
          .then(function(r){
            clearTimeout(timer);
            if (!r.ok) throw new Error('http' + r.status);
            return r.json();
          })
          .then(function(d){
            var t = d.choices && d.choices[0] && d.choices[0].message && d.choices[0].message.content;
            if (!t) throw new Error('empty');
            resolve(String(t).trim());
          })
          .catch(function(e){ clearTimeout(timer); reject(e); });
      });
      return { _ok: true, text: txt, _source: cfg.kind };
    } catch(e){
      return { _failed: true, _source: cfg.kind, _err: e.message || 'error' };
    }
  }

  return { ask: ask, chat: chat, getKey: getKey,
    setKey: function(k){ try { localStorage.setItem('pm_coach_key', k); } catch(e){} },
    clearKey: function(){ try { localStorage.removeItem('pm_coach_key'); } catch(e){} } };
})();
