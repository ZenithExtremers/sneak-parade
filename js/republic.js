/* ゼニス共和国（国家運営ゲーム）の「国立美術館」として呼ばれたときの動き。
   美術館の警備を、怪盗団の側から1回だけ試す。ふだんのセーブには触らない。 */
if (parent !== window && /[?&]republic=1/.test(location.search)) (() => {
  window.REPUBLIC = true;
  const hp = new URLSearchParams(location.hash.slice(1)), d = clamp(+hp.get('d') || 5, 1, 10);
  const pool = d >= 9 ? [4, 5] : d >= 6 ? [3, 4, 5] : [3, 4], IDX = pool[Math.floor(Math.random() * pool.length)];
  const tell = o => parent.postMessage(Object.assign({ game: 'sneak-parade' }, o), '*');
  persist = () => {};
  TYPE_KEYS.forEach(k => save.lv[k] = 2); save.teams = { [IDX]: ['hacker', 'lock', 'grunt', 'grunt'].filter((k, i) => i < 4) };
  while (save.teams[IDX].reduce((s, k) => s + TYPES[k].cost, 0) > budgetOf(IDX)) save.teams[IDX].pop();
  let sent = false;
  showTitle = () => {
    mode = 'title'; G = null; Audio2.stopBgm();
    h(`<div class="screen title"><div class="logo"><div class="en">NATIONAL MUSEUM</div><div class="ja">警備の弱点さがし</div></div>
      <div class="tag" style="padding:0 24px;line-height:1.8">怪盗団の予告状が届いた。先に自分で忍びこみ、警備の穴を見つける。挑戦は1回だけ。お宝を全部持ち出し、誰も捕まらず、警報も鳴らさなければ満点。</div>
      <button class="btn big" id="b-start">下見を始める</button>
      <button class="btn ghost small" id="b-mute">${Audio2.muted ? '音：オフ' : '音：オン'}</button></div>`);
    document.getElementById('b-start').onclick = () => { Audio2.init(); Audio2.sfx('tap'); showScout(IDX); };
    document.getElementById('b-mute').onclick = e => { Audio2.init(); e.target.textContent = Audio2.toggleMute() ? '音：オフ' : '音：オン'; };
  };
  showSelect = () => showTitle();
  const pause0 = openPause;
  openPause = () => { pause0(); const r = document.getElementById('p-retry'); if (r) r.remove(); };
  endHeist = (win, reason) => {
    if (!G || G.ended) return; G.ended = true; Audio2.stopBgm(); Audio2.sfx(win ? 'win' : 'lose');
    const L = G.L, c1 = G.lootOut === L.loot, c2 = G.caught === 0, c3 = G.alarms === 0;
    const score = win ? Math.round(35 + 35 * G.lootOut / L.loot + (c2 ? 15 : 0) + (c3 ? 15 : 0)) : G.escape ? 25 : 8;
    const text = win ? `お宝${G.lootOut}/${L.loot}・捕まった${G.caught}人・警報${G.alarms}回` : `失敗（${reason}）`;
    if (!sent) { sent = true; tell({ type: 'zenith-result', score, text }); }
    setTimeout(() => {
      h(`<div class="screen result ${win ? 'win' : 'lose'}"><div class="card"><div class="ttl">${win ? '弱点を発見' : '失敗'}</div>${win ? '' : `<div class="reason">${reason}</div>`}
        <ul class="conds"><li class="${c1 ? 'ok' : ''}">${c1 ? '✓' : '✗'} お宝を全部持ち出す（${G.lootOut}/${L.loot}）</li><li class="${c2 ? 'ok' : ''}">${c2 ? '✓' : '✗'} 誰も捕まらない（${G.caught}人）</li><li class="${c3 ? 'ok' : ''}">${c3 ? '✓' : '✗'} 警報を鳴らさない（${G.alarms}回）</li></ul>
        <button class="btn" id="r-end">国へ報告する</button></div></div>`);
      document.getElementById('r-end').onclick = () => tell({ type: 'zenith-close' });
    }, win ? 600 : 900);
  };
  showTitle(); tell({ type: 'zenith-ready' });
})();
