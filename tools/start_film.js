/* Makes the pictures for the first page film (img/start*): the site's own 2-year simulation, 15 hours of storm time in 273 pictures.
   Serve the site folder on a local address, then:
     node tools/start_film.js http://localhost:8000/ out dark        (or light; add a frame number to make one picture only)
     ffmpeg -framerate 27 -i out/f%03d.jpg -c:v libx264 -crf 24 -pix_fmt yuv420p -movflags +faststart img/start.mp4
     ffmpeg -framerate 27 -i out/f%03d.jpg -c:v libvpx-vp9 -crf 36 -b:v 0 img/start.webm
   The light film is start-light. Needs Playwright with Chromium. Also writes out/start.json, the figures shown beside the film (its
   "storm" part is added by hand). The view can differ by a few pixels from the present film, so check the place labels on the first page. */
'use strict';
const { chromium } = require('playwright'), fs = require('fs');
const [url, out, look, only] = process.argv.slice(2), COUNT = 273, ground = look === 'dark' ? '#0a0a0b' : '#f7f8fa';
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } }); fs.mkdirSync(out, { recursive: true });
  await page.route(/cartocdn|arcgisonline/, r => r.abort());
  await page.addInitScript(k => { localStorage.setItem('ddn.tour', '1'); localStorage.setItem('ddn.look', JSON.stringify(k)); }, look);
  await page.goto(url + 'dashboard.html#flood'); await page.click('#run'); await page.waitForSelector('.chips', { timeout: 240000 });
  await page.evaluate(ground => {
    const S = ddn.state, m = ddn.map, stage = document.querySelector('.stage'); ddn.stop(); S.flow = false; S.on = {}; ddn.draw();
    document.querySelectorAll('.top, .tabs, .dock, .panel, .float, .player, .keybar, .ttl, .pill, .zoomer, .maplibregl-control-container, .flowlines').forEach(e => { e.style.display = 'none'; });
    stage.style.cssText = 'position:fixed;inset:0'; m.resize(); ['bld3d', 't_drains'].forEach(k => { if (m.getLayer(k)) m.setLayoutProperty(k, 'visibility', 'none'); }); m.setSky({ 'sky-color': ground, 'horizon-color': ground, 'fog-color': ground });
    m.setPadding({ top: 0, left: 560, right: 0, bottom: 90 }); m.jumpTo({ center: [78.034, 30.318], zoom: 12.32, pitch: 62, bearing: 22 });
  }, ground);
  await page.waitForFunction(() => ddn.map.areTilesLoaded(), null, { timeout: 30000 }).catch(() => {});
  const figures = await page.evaluate(() => { const s = ddn.state.sim; return { every: s.every, rain: s.frames.map(f => +f.rain.toFixed(2)), area: s.frames.map(f => +f.area.toFixed(3)) }; });
  fs.writeFileSync(out + '/start.json', JSON.stringify(figures));
  for (let i = only ? +only : 0; i < (only ? +only + 1 : COUNT); i++) {
    const data = await page.evaluate(t => new Promise(done => {
      ddn.state.t = t; ddn.draw(); let n = 0; const m = ddn.map, next = () => { if (++n < 3) { m.once('render', next); m.triggerRepaint(); } else done(m.getCanvas().toDataURL('image/jpeg', 0.96)); }; m.once('render', next); m.triggerRepaint();
    }), i / (COUNT - 1) * (figures.area.length - 1));
    fs.writeFileSync(out + '/f' + String(i).padStart(3, '0') + '.jpg', Buffer.from(data.split(',')[1], 'base64'));
  }
  await browser.close();
})().catch(e => { console.error(e.message); process.exit(1); });
