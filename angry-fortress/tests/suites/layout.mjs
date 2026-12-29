// Every screen on every phone size: the buttons you need are wholly on the screen without scrolling,
// nothing sticks out sideways, and no Korean word is broken over two lines. With and without the
// notch and home bar, and with the panels laid out as they are beside the 3D winner ("live").
const SIZES = [[667, 375, 0], [740, 360, 0], [844, 390, 47], [932, 430, 59], [390, 844, 0], [360, 640, 0]];

export default {
  name: 'layout',
  what: '모든 화면 × 휴대폰 크기 6가지: 버튼이 화면 안에 다 보이고 낱말이 끊기지 않음',
  async run(t) {
    let seen = 0;
    const one = async ([w, h, notch]) => {
      const context = await t.browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
      const page = await t.page({ context });
      await page.addStyleTag({ content: `*, *::before, *::after { animation: none !important; transition: none !important } ${notch ? `:root { --safe-l: ${notch}px !important; --safe-r: ${notch}px !important; --safe-b: 21px !important }` : ''}` });
      if (h > w) await page.evaluate(() => document.querySelector('#rotate-ok').click());
      const look = async (name, need) => {
        await page.waitForTimeout(40);
        const bad = await page.evaluate(({ need, notch }) => {
          const out = [], W = innerWidth, H = innerHeight, scr = [...document.querySelectorAll('.screen')].find((s) => !s.hidden);
          if (!scr) return ['no screen'];
          const inside = (el) => { // its box, cut down by every box that scrolls or hides around it
            const b = el.getBoundingClientRect(); let x0 = notch, y0 = 0, x1 = W - notch, y1 = H;
            for (let p = el.parentElement; p; p = p.parentElement) { const c = getComputedStyle(p); if (c.overflowY !== 'visible' || c.overflowX !== 'visible') { const q = p.getBoundingClientRect(); x0 = Math.max(x0, q.left); x1 = Math.min(x1, q.right); y0 = Math.max(y0, q.top); y1 = Math.min(y1, q.bottom); } }
            return b.width > 0 && b.left >= x0 - 1 && b.right <= x1 + 1 && b.top >= y0 - 1 && b.bottom <= y1 + 1 || `${Math.round(b.left)}–${Math.round(b.right)} × ${Math.round(b.top)}–${Math.round(b.bottom)}`;
          };
          for (const s of need) { const el = scr.querySelector(s); const r = el ? inside(el) : 'missing'; if (r !== true) out.push(`${s} ${r}`); }
          for (const b of scr.querySelectorAll('.btn, .seg button, .tgl')) { // nothing spills out of its own button
            if (!b.offsetParent) continue;
            const o = b.getBoundingClientRect();
            const r = document.createRange(); r.selectNodeContents(b);
            for (const q of r.getClientRects()) if (q.width > 1 && (q.left < o.left - 1 || q.right > o.right + 1)) { out.push(`"${b.textContent.trim()}" spills out of its button`); break; }
          }
          // the result is seen whole: no half rows, no cut-off reward
          const rb = scr.querySelector('.result-body');
          if (rb) {
            const B = rb.getBoundingClientRect();
            for (const e of rb.querySelectorAll(':scope > *, tr, li, .unlock-note > *')) { const q = e.getBoundingClientRect(); if (q.height && getComputedStyle(e).display !== 'none' && (q.bottom > B.bottom + 1 || q.top < B.top - 1)) { out.push(`${e.id || e.parentElement.id + ' ' + e.tagName} is cut off (${Math.round(q.top)}–${Math.round(q.bottom)} in ${Math.round(B.top)}–${Math.round(B.bottom)})`); break; } }
          }
          const walk = document.createTreeWalker(scr, NodeFilter.SHOW_TEXT);
          for (let n; (n = walk.nextNode());) {
            const p = n.parentElement;
            if (!p.offsetParent || !n.data.trim()) continue;
            for (const m of n.data.matchAll(/\S+/g)) {
              const r = document.createRange(); r.setStart(n, m.index); r.setEnd(n, m.index + m[0].length);
              const rs = [...r.getClientRects()].filter((q) => q.width > 1);
              if (rs.some((q) => q.top > rs[0].top + rs[0].height * 0.6)) out.push(`"${m[0]}" is broken over two lines`);
              if (rs.some((q) => q.right > W + 1 || q.left < -1) && !p.closest('.maps')) out.push(`"${m[0]}" runs off the side`);
            }
          }
          return [...new Set(out)].slice(0, 5);
        }, { need, notch });
        seen++;
        for (const b of bad) t.check(false, `${w}×${h}${notch ? ' notch' : ''} ${name}: ${b}`);
        if (bad.length) await t.shot(page, `${w}-${name}`);
      };
      const click = (s) => page.evaluate((s) => document.querySelector(s).click(), s);
      const live = (id, on) => page.evaluate(([id, on]) => { document.getElementById(id).classList.toggle('live', on); if (id === 'result') window.__af.fitResult(); }, [id, on]);
      const TITLE = ['#btn-friend', '#btn-solo', '#btn-daily', '#btn-duo', '#btn-closet', '#btn-help', '#btn-settings'];
      await page.evaluate(() => { document.querySelector('#btn-train').hidden = false; });
      await look('title', [...TITLE, '#btn-train']);
      await live('title', true); await look('title-3d', [...TITLE, '#btn-train']);
      await click('#btn-help'); await look('help', ['#help-x']); await click('#help-close');
      await click('#btn-settings'); await look('settings', ['#settings-close']); await click('#settings-close');
      await click('#btn-closet'); await look('closet', ['#closet-back']); await click('#closet-tabs button[data-k="badge"]'); await look('badges', ['#closet-back']); await click('#closet-back');
      await click('#btn-friend'); await look('lobby', ['#lobby-back', '#btn-host', '#btn-join']); await click('#lobby-back');
      await click('#btn-duo'); await look('setup', ['#setup-back', '#btn-go']); await click('#setup-back');
      await click('#btn-solo');
      for (let i = 1; i <= 4; i++) { await click(`#camp-tabs button:nth-child(${i})`); await look(`campaign-${i}`, ['#camp-back', '#camp-free', '#camp-closet', '.stage:nth-of-type(1)']); }
      // every stage's card, opened as if reached
      await page.evaluate(async () => { const C = await import('./js/campaign.js'); localStorage.setItem('af.campaign', JSON.stringify({ stars: Object.fromEntries(C.STAGES.map((s) => [s.id, [false, true, false]])) })); });
      await click('#camp-back'); await click('#btn-solo');
      const ids = await page.evaluate(async () => (await import('./js/campaign.js')).STAGES.map((s) => [s.season, s.id]));
      for (const [season, id] of ids) {
        await click(`#camp-tabs button[data-season="${season}"]`);
        await click(`.stage[data-stage="${id}"]`);
        await look(`stage ${id}`, ['#stage-back', '#stage-go']);
        await click('#stage-back');
      }
      // the same with the 깡단 cheering, on a stage with a twist
      await page.evaluate(() => { const c = JSON.parse(localStorage.getItem('af.campaign')); c.lost = { 'winter-3': 4, 'spring-1': 2 }; localStorage.setItem('af.campaign', JSON.stringify(c)); });
      for (const [season, id] of [['winter', 'winter-3'], ['spring', 'spring-1']]) { await click(`#camp-tabs button[data-season="${season}"]`); await click(`.stage[data-stage="${id}"]`); await look(`cheer ${id}`, ['#stage-cheer', '#stage-back', '#stage-go']); await click('#stage-back'); }
      // results: a stage won for the first time with something new in the closet, a stage lost, a free match, the day's range
      await page.evaluate(() => localStorage.removeItem('af.campaign'));
      const done = async (name, win) => {
        await page.waitForFunction(() => window.__af.game && window.__af.game.state !== 'over', null, { timeout: 15000 });
        await page.evaluate((win) => { const g = window.__af.game; g.freezeT = 0; if (g.daily) { g.daily.score = 1240; g.daily.shots = [2, 1, 0, 3, 1]; g.finish(g.players[0]); return; } g._kill(g.players[win ? 1 : 0], false); if (g.finale) g.finale.t = 1.8; }, win);
        await page.waitForSelector('#result:not([hidden])', { timeout: 20000 });
        for (const on of [false, true]) { await live('result', on); await look(`${name}${on ? '-3d' : ''}`, ['#btn-again', '#btn-menu', '#btn-card', '#result-title', '#goalbar']); }
      };
      await click('#camp-back'); await click('#btn-solo'); await click('.stage'); await click('#stage-go'); await done('campaign-win', true);
      t.check(await page.evaluate(() => !document.querySelector('#unlock-note').hidden), 'the first stage won should open something in the closet');
      await click('#btn-again'); await done('campaign-next', false);
      await click('#btn-menu'); await click('#camp-back'); await click('#btn-daily'); await done('daily', true);
      await page.evaluate(() => window.__af.startBattle({ mode: 'cpu', difficulty: 'easy', theme: 'oak', wind: 'off', timer: 0, guide: true })); 
      await page.evaluate(() => document.querySelector('#btn-pause').click()); await look('pause', ['#btn-resume', '#btn-restart', '#btn-home']); await click('#btn-resume');
      await done('match-win', true);
      // the longest thing the big button ever says
      for (const l of ['친구가 전장 고르는 중…', '다음 판 · 2P가 전장 고르기']) { await page.evaluate((l) => { const e = document.querySelector('#again-label'); e.textContent = l; e.classList.add('long'); }, l); await look('match-win-long', ['#btn-again', '#btn-menu', '#btn-card']); }
      // the fullest one there is: a series with a friend, a medal, something new in the closet, and they want another
      await page.evaluate(() => {
        const $ = (s) => document.querySelector(s);
        $('#series-score').hidden = $('#rematch-note').hidden = $('#unlock-note').hidden = $('#goalbar').hidden = false;
        $('#rematch-note').textContent = '친구가 한 판 더 원해요!';
        $('#unlock-note').innerHTML = '<b>옷장에 새로 열렸어요!</b><div><canvas width="112" height="112"></canvas><span>밤하늘 수레</span></div>';
        $('#result-sub').textContent = '친구를 구름 아래로 떨어뜨렸어요! 도토리는 몽땅 우리 거!';
      });
      for (const on of [false, true]) { await live('result', on); await look(`fullest${on ? '-3d' : ''}`, ['#btn-again', '#btn-menu', '#btn-card', '#goalbar', '#result-title', '#unlock-note', '#rematch-note']); }
      await click('#btn-menu');
    };
    // three phones at a time: each is a light 2D page
    for (let i = 0; i < SIZES.length; i += 3) await Promise.all(SIZES.slice(i, i + 3).map(one));
    t.note(`${seen} screens looked at`);
  },
};
