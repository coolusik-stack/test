// 깡단 원정 and 깡단 옷장: the stage map opens in order, season by season, every stage on its own
// map; a stage plays as its CPU in its outfit, winning hands out stars by its goals and opens the
// next stage, stars open closet items, the outfit shows up in the next match, the result card is a
// real picture, and stars from the first campaign carry over.
export default {
  name: 'campaign',
  what: '깡단 원정 계절별 단계·별 → 옷장 대장 고르기·아이템 열기·입기 → 결과 카드 → 옛 기록 옮기기',
  async run(t) {
    const page = await t.page();
    const game = (fn, arg) => page.evaluate(fn, arg);
    await page.click('#btn-solo');
    await page.waitForSelector('#campaign:not([hidden])');
    // one season at a time, picked with the tabs at the top; the season you are in opens first
    const tabs = await page.$$eval('#camp-tabs button', (bs) => bs.map((b) => b.textContent.replace(/[^가-힣]/g, '')));
    t.check(tabs.length === 4 && tabs.every((n, i) => n.startsWith(['봄', '여름', '가을', '겨울'][i])), `the season tabs should be the four seasons, saw ${tabs.join()}`);
    t.check(await page.$eval('#camp-tabs button', (b) => b.classList.contains('on')), 'spring should be showing at the start');
    const tiles = [];
    for (let i = 0; i < 4; i++) {
      await page.click(`#camp-tabs button:nth-child(${i + 1})`);
      const row = await page.$$eval('#camp-grid .stage', (bs) => bs.map((b) => ({ id: b.dataset.stage, open: !b.disabled })));
      t.check(row.length === 6, `season ${i + 1}: expected 6 stages, saw ${row.length}`);
      tiles.push(...row);
    }
    await page.click('#camp-tabs button:nth-child(1)');
    t.check(new Set(tiles.map((s) => s.id)).size === 24, `expected 24 stages, saw ${tiles.length}`);
    t.check(tiles[0].open && !tiles[1].open, 'only the first stage should be open at the start');
    const themes = await game(async () => (await import('./js/campaign.js')).STAGES.map((s) => s.theme));
    t.check(new Set(themes).size === 24, `every stage should have its own map: ${themes.join()}`);
    // every season visits other worlds between its own maps, has its 층층 map fourth, and the boss is
    // still last
    const shape = await game(async () => {
      const Camp = await import('./js/campaign.js');
      const { MAPS } = await import('./js/maps.js');
      const { THEMES } = await import('./js/levels.js');
      return Camp.STAGES.map((s) => ({ season: s.season, n: Camp.stageNumber(s), floored: !!MAPS[THEMES[s.theme].layout.fixed]().starts, world: !!THEMES[s.theme].world, boss: !!s.boss }));
    });
    for (const season of ['spring', 'summer', 'autumn', 'winter']) {
      const row = shape.filter((s) => s.season === season);
      t.check(row.map((s) => s.n).join() === '1,2,3,4,5,6', `${season}: stage numbers ${row.map((s) => s.n).join()}`);
      t.check(row[3].floored, `${season}: the fourth stage should be a 층층 map`);
      t.check(row.filter((s) => s.world).length === 3, `${season}: three of six stages should be other worlds, saw ${row.filter((s) => s.world).length}`);
    }
    t.check(shape[shape.length - 1].boss, 'the boss should still be the last stage');
    await t.shot(page, 'map');

    // stage 1: the card, then the match
    await page.click('#camp-grid .stage[data-stage="spring-1"]');
    await page.waitForSelector('#stagecard:not([hidden])');
    t.check((await page.$$('#stage-goals li')).length === 3, 'a stage card should list three goals');
    await t.shot(page, 'stage');
    await page.click('#stage-go');
    await page.waitForTimeout(400);
    if (await page.isVisible('#rotate')) await page.click('#rotate-ok');
    await page.waitForFunction(() => { const g = window.__af.game; return g && g.state === 'aim' && g.turn === 0; }, null, { timeout: 15000 });
    const o = await game(() => { const g = window.__af.game; return { campaign: g.opts.campaign, foe: g.players[1].name, hat: g.players[1].look.hat, diff: g.opts.difficulty }; });
    t.check(o.campaign === 'spring-1' && o.foe === '솔숲단 막내 솔솔' && o.diff === 'easy', `stage 1 did not start as itself: ${JSON.stringify(o)}`);

    // win it on the first shot, cleanly: three stars (won, health ≥ 50, within 8 shots)
    await game(() => { const g = window.__af.game; g.players[0].stats.shots = 1; g._kill(g.players[1], false); });
    await page.waitForSelector('#result:not([hidden])', { timeout: 15000 });
    const got = await page.$$eval('#result-goals li', (ls) => ls.map((l) => l.className));
    t.check(got.length === 3 && got.every((c) => c.includes('got')), `expected all three goals met, saw ${JSON.stringify(got)}`);
    t.check(await page.textContent('#again-label') === '다음 단계', 'after a win the big button should go to the next stage');
    t.check(!(await page.isHidden('#unlock-note')) && /나뭇잎 모자/.test(await page.textContent('#unlock-note')), 'three stars should open the leaf hat (2 stars)');
    await page.waitForTimeout(1200);
    await t.shot(page, 'result');

    // the result card is a picture of the right size
    const card = await game(async () => {
      const { makeCard } = await import('./js/card.js');
      const cv = makeCard({ title: '승리!', sub: '솔솔을 이겼어요!', team: 0, look: { hat: 'crown', cart: 'gold', trail: 'star' }, map: '깡단 원정 · 봄 1 · 도토리 숲', stats: [['명중', 3], ['입힌 피해', 87], ['남은 체력', 64]], stars: 3, url: 'https://dotori-kkang.pages.dev' });
      const px = cv.getContext('2d').getImageData(600, 240, 1, 1).data;
      return { w: cv.width, h: cv.height, url: cv.toDataURL('image/png'), painted: px[3] > 0 };
    });
    t.check(card.w === 1200 && card.h === 675 && card.painted, `result card ${card.w}×${card.h}`);
    const { writeFileSync } = await import('node:fs');
    const { join } = await import('node:path');
    writeFileSync(join(t.out, 'campaign-card.png'), Buffer.from(card.url.split(',')[1], 'base64'));

    // the next stage is open now
    await page.click('#btn-menu');
    await page.waitForSelector('#campaign:not([hidden])');
    t.check(await page.isEnabled('#camp-grid .stage[data-stage="spring-2"]'), 'winning stage 1 did not open stage 2');
    t.check(/★ 3/.test(await page.textContent('#camp-stars')), `star total: ${await page.textContent('#camp-stars')}`);

    // the closet: leaf hat open, mushroom hat (6 stars) locked; wear the leaf hat
    await page.click('#camp-closet');
    await page.waitForSelector('#closet:not([hidden])');
    t.check(!(await page.getAttribute('.look[data-look="leaf"]', 'class')).includes('locked'), 'the leaf hat should be open with 3 stars');
    t.check((await page.getAttribute('.look[data-look="mushroom"]', 'class')).includes('locked'), 'the mushroom hat should still be locked');
    await page.click('.look[data-look="mushroom"]');
    t.check(/별 6개/.test(await page.textContent('#closet-note')), 'a locked item should say how many stars it needs');
    await page.click('.look[data-look="leaf"]');
    t.check((await page.getAttribute('.look[data-look="leaf"]', 'class')).includes(' on'), 'the leaf hat was not put on');
    await page.click('#closet-tabs button[data-k="cart"]');
    t.check((await page.getAttribute('.look[data-look="red"]', 'class')).includes('locked'), 'the red cart (4 stars) should be locked at 3');
    // the captain: 토리 leads until you pick; 다트 opens at 5 stars; pick 밤보
    await page.click('#closet-tabs button[data-k="who"]');
    t.check((await page.getAttribute('.look[data-look="tori"]', 'class')).includes(' on'), 'with no pick 토리 should lead');
    t.check((await page.getAttribute('.look[data-look="dart"]', 'class')).includes('locked'), '다트 (5 stars) should be locked at 3');
    await page.click('.look[data-look="bambo"]');
    t.check((await page.getAttribute('.look[data-look="bambo"]', 'class')).includes(' on'), '밤보 was not picked');
    await page.click('#closet-tabs button[data-k="hat"]');
    await page.waitForTimeout(300);
    await t.shot(page, 'closet');

    // and the next match shows it
    await page.click('#closet-back');
    await page.click('#camp-grid .stage[data-stage="spring-2"]');
    await page.click('#stage-go');
    await page.waitForFunction(() => { const g = window.__af.game; return g && g.opts.campaign === 'spring-2'; }, null, { timeout: 15000 });
    const o2 = await game(() => { const g = window.__af.game; return { hat: g.players[0].look.hat, who: g.players[0].look.who, foe: g.players[1].look.who, theme: g.opts.theme }; });
    t.check(o2.hat === 'leaf', 'the chosen hat did not show up in the match');
    t.check(o2.who === 'bambo', `the chosen captain did not show up in the match (${o2.who})`);
    t.check(o2.foe === 'dart', `stage 2's 솔방 should be 다트, was ${o2.foe}`);
    t.check(o2.theme === 'candy', `stage 2 should be on 과자 나라, was ${o2.theme}`);
    await page.waitForTimeout(1600);
    await t.shot(page, 'outfit');

    // 깡단 응원: two losses in a row bring an easier CPU, four a thicker skin too; a win ends it
    const cheer = await game(async () => {
      const Camp = await import('./js/campaign.js'), S = Camp.stage('autumn-2'), out = [], end = (w) => Camp.judge(S, { winner: w, players: [{ hp: 60, shots: 5, hits: 2 }, { hp: 0, fell: false }] });
      const look = () => { const n = Camp.cheerFor(Camp.progress(), S.id), o = Camp.battleOpts(S, n); return [n, o.difficulty]; };
      out.push(look());
      for (let i = 0; i < 4; i++) { end(1); out.push(look()); }
      end(0); out.push(look());
      return out;
    });
    t.check(JSON.stringify(cheer) === JSON.stringify([[0, 'normal'], [0, 'normal'], [1, 'easy'], [1, 'easy'], [2, 'gentle'], [0, 'normal']]), `깡단 응원: ${JSON.stringify(cheer)}`);
    await game(() => { const c = JSON.parse(localStorage.getItem('af.campaign')); c.lost = { 'spring-1': 2 }; localStorage.setItem('af.campaign', JSON.stringify(c)); });
    await page.click('#btn-pause'); await page.click('#btn-home'); await page.click('#btn-solo');
    await page.click('#camp-tabs button:nth-child(1)');
    await page.click('#camp-grid .stage[data-stage="spring-1"]');
    t.check(await page.isVisible('#stage-cheer'), 'after two losses the card should offer the 깡단\'s cheer');
    await t.shot(page, 'cheer');
    await page.click('#stage-go');
    await page.waitForFunction(() => window.__af.game && window.__af.game.opts.campaign === 'spring-1', null, { timeout: 15000 });
    t.check(await game(() => window.__af.game.opts.cheer === 1 && window.__af.game.opts.difficulty === 'gentle'), 'the cheer did not reach the match');

    // stars from the first campaign (three stages on each of four maps) carry over stage for stage
    const moved = await game(async () => {
      const Camp = await import('./js/campaign.js');
      localStorage.setItem('af.campaign', JSON.stringify({ stars: { 'oak-1': [true, true, true], 'oak-2': [true, false, false], 'maple-1': [true, true, false] } }));
      const p = Camp.progress();
      return { total: Camp.totalStars(p), s2: Camp.starCount(p, 'spring-2'), s4: Camp.starCount(p, 'summer-1'), open5: Camp.isOpen(p, Camp.stageIndex('summer-2')), open3: Camp.isOpen(p, Camp.stageIndex('spring-islet')), saved: JSON.parse(localStorage.getItem('af.campaign')).stars };
    });
    t.check(moved.total === 6 && moved.s2 === 1 && moved.s4 === 2 && moved.open5 && moved.open3, `old progress did not carry over: ${JSON.stringify(moved)}`);
    t.check(moved.saved['spring-1'] && !moved.saved['oak-1'], 'the carried-over progress should be saved under the new stage ids');
  },
};
