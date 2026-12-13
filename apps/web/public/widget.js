/* Saas100 Engage live chat widget. Usage: <script src=".../widget.js" data-workspace="WORKSPACE_ID"></script> */
(function () {
  var s = document.currentScript, ws = s && s.getAttribute('data-workspace');
  if (!ws) return;
  var base = new URL(s.src).origin + '/api/livechat/' + ws;
  var vid = localStorage.getItem('engage_vid');
  if (!vid) { vid = (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2)); localStorage.setItem('engage_vid', vid); }
  var cid = localStorage.getItem('engage_cid_' + ws), seen = 0;
  function el(t, css, txt) { var e = document.createElement(t); e.style.cssText = css || ''; if (txt) e.textContent = txt; return e; }
  var btn = el('button', 'position:fixed;right:20px;bottom:20px;width:56px;height:56px;border-radius:28px;border:0;background:#4f46e5;color:#fff;font-size:24px;cursor:pointer;z-index:99999', '💬');
  btn.setAttribute('aria-label', 'Open chat');
  var box = el('div', 'position:fixed;right:20px;bottom:88px;width:320px;height:420px;background:#fff;border:1px solid #e2e8f0;border-radius:12px;display:none;flex-direction:column;font:14px system-ui;z-index:99999;box-shadow:0 8px 30px rgba(0,0,0,.15)');
  var log = el('div', 'flex:1;overflow:auto;padding:10px');
  var form = el('form', 'display:flex;border-top:1px solid #e2e8f0');
  var input = el('input', 'flex:1;border:0;padding:10px;outline:0'); input.placeholder = 'Type a message…'; input.setAttribute('aria-label', 'Message');
  var send = el('button', 'border:0;background:none;color:#4f46e5;padding:0 12px;cursor:pointer', 'Send'); send.type = 'submit';
  form.append(input, send); box.append(el('div', 'padding:10px;font-weight:600;border-bottom:1px solid #e2e8f0', 'Chat with us'), log, form);
  document.body.append(box, btn);
  btn.onclick = function () { box.style.display = box.style.display === 'none' ? 'flex' : 'none'; };
  function add(m) { var d = el('div', 'margin:4px 0;padding:6px 10px;border-radius:10px;max-width:80%;white-space:pre-wrap;' + (m.direction === 'outbound' ? 'background:#f1f5f9' : 'background:#4f46e5;color:#fff;margin-left:auto'), m.body); log.append(d); log.scrollTop = log.scrollHeight; }
  function poll() {
    if (!cid) return;
    fetch(base + '?conversationId=' + cid + '&visitorId=' + vid).then(function (r) { return r.json(); }).then(function (j) {
      (j.messages || []).slice(seen).forEach(add); seen = (j.messages || []).length;
    }).catch(function () {});
  }
  form.onsubmit = function (e) {
    e.preventDefault(); var text = input.value.trim(); if (!text) return; input.value = '';
    fetch(base, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ visitorId: vid, body: text }) })
      .then(function (r) { return r.json(); }).then(function (j) { if (j.conversationId) { cid = j.conversationId; localStorage.setItem('engage_cid_' + ws, cid); poll(); } else add({ direction: 'outbound', body: j.error || 'Could not send' }); });
  };
  setInterval(poll, 4000); poll();
})();
