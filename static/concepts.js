'use strict';

(() => {
  const marks = {spark:'✦', check:'✓', clock:'◷', note:'▤', heart:'♡', wave:'≈', grid:'▦', bolt:'↯'};
  const palettes = new Set(['citrus','ocean','iris','coral','ink','sage']);
  const artKeys = new Set(['coast','produce','listening','notebook','training','trail']);

  function artwork(key, className) {
    const art = node('div', className);
    if (artKeys.has(key)) art.classList.add('concept-image', 'art-' + key);
    art.setAttribute('aria-hidden', 'true');
    return art;
  }

  function chartCanvas(className, width, height) {
    const canvas = node('canvas', className);
    canvas.width = width * 2;
    canvas.height = height * 2;
    canvas.setAttribute('aria-hidden', 'true');
    const ctx = canvas.getContext('2d');
    ctx.scale(2, 2);
    return {canvas, ctx};
  }

  function mapGraphic(screen) {
    const {canvas, ctx} = chartCanvas('concept-map-canvas', 320, 260);
    ctx.fillStyle = '#d9ebea';
    ctx.fillRect(0, 0, 320, 260);
    const land = new Path2D('M0 0H235C204 25 220 51 191 70S151 96 165 119 173 159 145 169 91 166 82 195 99 229 58 260H0Z');
    ctx.fillStyle = '#e8eddf';
    ctx.fill(land);
    ctx.save();
    ctx.clip(land);
    ctx.fillStyle = '#cadaaf';
    ctx.fill(new Path2D('M7 2H115L126 37 87 57 63 49 46 75 8 56Z M90 143L147 116 173 143 138 180 91 172Z M0 209L47 220 62 260H0Z'));
    ctx.translate(-13, 5);
    ctx.rotate(-.2);
    ctx.strokeStyle = '#fffdf5';
    ctx.lineWidth = 3;
    for (let x = -5; x < 260; x += 16) {
      ctx.beginPath();
      ctx.moveTo(x, -70);
      ctx.lineTo(x + 25, 325);
      ctx.stroke();
    }
    for (let y = 2; y < 320; y += 15) {
      ctx.beginPath();
      ctx.moveTo(-20, y);
      ctx.lineTo(260, y + 15);
      ctx.stroke();
    }
    ctx.restore();
    const route = new Path2D('M41 203L59 174 73 174 92 143 116 142 131 101 159 98 183 66');
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 10;
    ctx.lineJoin = ctx.lineCap = 'round';
    ctx.stroke(route);
    ctx.strokeStyle = '#4464e5';
    ctx.lineWidth = 5;
    ctx.stroke(route);
    for (const [x,y,color] of [[41,203,'#168dd1'],[110,150,'#455ee0'],[183,66,'#334fcc']]) {
      ctx.beginPath();
      ctx.arc(x,y,8,0,2*Math.PI);
      ctx.fillStyle = color;
      ctx.fill();
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 3;
      ctx.stroke();
    }
    const map = node('div', 'v3-map');
    map.append(canvas, node('div', 'v3-map-search', '⌕  ' + screen.feature_label), node('span','v3-map-eta',screen.feature_title),
      node('span','v3-map-scale','Illustrative map'));
    return map;
  }

  function analyticsGraphic(series) {
    const values = series.length >= 2 ? series : [22, 36, 29, 55, 64, 61, 84];
    const {canvas, ctx} = chartCanvas('v3-analytics-canvas', 302, 129);
    ctx.strokeStyle = '#ffffff20';
    ctx.lineWidth = 1;
    for (const y of [20,50,80,110]) {
      ctx.beginPath();
      ctx.moveTo(0,y);
      ctx.lineTo(302,y);
      ctx.stroke();
    }
    const points = values.map((value, index) => [6 + index * 290 / (values.length - 1), 112 - Math.max(0, Math.min(100,value))]);
    function curve() {
      ctx.moveTo(...points[0]);
      for (let i = 1; i < points.length; i++) {
        const [x0,y0] = points[i-1];
        const [x1,y1] = points[i];
        const middle = (x0+x1)/2;
        ctx.bezierCurveTo(middle,y0,middle,y1,x1,y1);
      }
    }
    ctx.beginPath();
    curve();
    ctx.lineTo(points.at(-1)[0],125);
    ctx.lineTo(points[0][0],125);
    ctx.closePath();
    const fill = ctx.createLinearGradient(0,0,0,125);
    fill.addColorStop(0,'#a8f4d76c');
    fill.addColorStop(1,'#a8f4d704');
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.beginPath();
    curve();
    ctx.strokeStyle = '#b9f9dc';
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(...points.at(-1),4,0,2*Math.PI);
    ctx.fillStyle = '#e7fff2';
    ctx.fill();
    return canvas;
  }

  function renderRows(screen, layout) {
    const rows = node('div', 'v3-rows');
    for (const [index, row] of screen.rows.entries()) {
      const item = node('div','v3-row');
      const leading = node('span','v3-row-mark',layout === 'map' || layout === 'player' ? String(index+1) : marks[row.symbol]);
      if (layout === 'checklist') {
        leading.textContent = row.symbol === 'check' ? '✓' : '';
        leading.classList.add('v3-check', ...(row.symbol === 'check' ? ['checked'] : []));
      }
      const label = node('div');
      label.append(node('strong','',row.title),node('small','',row.detail));
      item.append(leading,label,node('span','v3-trailing',row.trailing));
      rows.append(item);
    }
    const section = node('section','v3-section');
    section.append(node('h4','',screen.section), rows);
    return section;
  }

  function featureCopy(screen) {
    const copy = node('div','v3-feature-copy');
    copy.append(node('small','v3-kicker',screen.feature_label),node('strong','',screen.feature_title),
      node('p','',screen.feature_detail));
    return copy;
  }

  function renderMetrics(metrics) {
    const wrap = node('div','v3-metrics');
    for (const metric of metrics) {
      const cell = node('div');
      cell.append(node('strong','',metric.value),node('small','',metric.label));
      wrap.append(cell);
    }
    return wrap;
  }

  const layouts = {
    map(screen) {
      const sheet = node('div','v3-map-sheet');
      sheet.append(node('div','v3-sheet-handle'),featureCopy(screen));
      if (screen.metrics.length) sheet.append(renderMetrics(screen.metrics));
      sheet.append(renderRows(screen,'map'));
      return [mapGraphic(screen),sheet];
    },
    editorial(screen) {
      const banner = artwork(screen.artwork,'v3-editorial');
      banner.append(featureCopy(screen));
      return [banner,renderRows(screen,'editorial')];
    },
    player(screen) {
      const cover = artwork(screen.artwork,'v3-cover');
      if (!artKeys.has(screen.artwork)) cover.append(node('span','v3-cover-mark',marks[screen.motif]));
      const track = node('div','v3-track');
      track.setAttribute('aria-hidden','true');
      for (let i=0;i<31;i++) {
        const bar = node('i');
        const value = screen.series[i % screen.series.length] || 45;
        bar.style.height = Math.min(100, 12 + ((value+i*17)%75)) + '%';
        track.append(bar);
      }
      const controls = node('div','v3-playback');
      controls.append(node('span','','‹‹'),node('b','','▶'),node('span','','››'));
      controls.setAttribute('aria-hidden','true');
      const player = node('div','v3-player');
      player.append(cover,featureCopy(screen),track,controls);
      return [player,renderRows(screen,'player')];
    },
    reader(screen) {
      const article = node('article','v3-document');
      article.append(node('span','v3-doc-icon',marks[screen.motif]),featureCopy(screen));
      if (screen.metrics.length) article.append(renderMetrics(screen.metrics));
      if (artKeys.has(screen.artwork)) article.append(artwork(screen.artwork,'v3-document-image'));
      return [article,renderRows(screen,'reader')];
    },
    checklist(screen) {
      const banner = node('div','v3-check-summary');
      const status = node('div','v3-check-status');
      const progress = node('div','v3-ring');
      const done = screen.rows.filter(row => row.symbol === 'check').length;
      progress.style.setProperty('--progress',done / screen.rows.length * 100 + '%');
      progress.append(node('strong','',done + '/' + screen.rows.length));
      status.append(progress,node('small','','Shown items'));
      banner.append(featureCopy(screen),status);
      return [banner,renderRows(screen,'checklist')];
    },
    analytics(screen) {
      const graph = node('div','v3-analytics');
      graph.append(featureCopy(screen),analyticsGraphic(screen.series));
      return [graph,...(screen.metrics.length ? [renderMetrics(screen.metrics)] : []),renderRows(screen,'analytics')];
    },
    calendar(screen) {
      const grid = node('div','v3-calendar-grid');
      const date = new Date(screen.feature_title + ' 1 UTC');
      const resolved = /\b\d{4}\b/.test(screen.feature_title) && !Number.isNaN(date.getTime()) ? date : new Date(Date.UTC(2026,11,1));
      const offset = (resolved.getUTCDay()+6)%7;
      const dayCount = new Date(Date.UTC(resolved.getUTCFullYear(),resolved.getUTCMonth()+1,0)).getUTCDate();
      for (const day of ['M','T','W','T','F','S','S']) grid.append(node('span','v3-weekday',day));
      for (let i=0;i<offset;i++) grid.append(node('span'));
      for (let i=1;i<=dayCount;i++) grid.append(node('span',screen.series.includes(i) ? 'day-marked' : '',i));
      const calendar = node('div','v3-calendar');
      calendar.append(featureCopy({...screen,feature_title:resolved.toLocaleString('en-US',{month:'long',year:'numeric',timeZone:'UTC'})}),grid);
      return [calendar,renderRows(screen,'calendar')];
    }
  };

  window.renderConceptScreen = function renderConceptScreen(spec, screen, index) {
    const palette = palettes.has(spec.palette) ? spec.palette : 'sage';
    const type = ['system','editorial','compact'].includes(spec.type_style) ? spec.type_style : 'system';
    const layout = Object.hasOwn(layouts, screen.layout) ? screen.layout : 'reader';
    const phone = node('div','concept-phone concept-v3 palette-' + palette +
      ' appearance-' + (spec.appearance === 'dark' ? 'dark' : 'light') + ' type-' + type + ' layout-' + layout);
    phone.setAttribute('aria-label',screen.heading + ' preview');
    const status = node('div','concept-status');
    status.append(node('span','','9:41'),node('span','concept-island'),node('span','','▴ ▰'));
    status.setAttribute('aria-hidden','true');
    const top = node('div','v3-top');
    top.append(node('span','v3-app-mark',marks[screen.motif]),node('span','',spec.title));
    const heading = node('header','v3-heading');
    heading.append(node('h3','concept-title',screen.heading),node('p','concept-caption',screen.caption));
    phone.append(status,top,heading,...layouts[layout](screen));
    const action = node('div','v3-action');
    action.append(node('span','',screen.primary_action),node('span','','↗'));
    phone.append(action);
    const tabs = node('div','concept-tabs v3-tabs');
    for (const [tabIndex, item] of spec.screens.entries()) {
      const tab = node('span',tabIndex === index ? 'active' : '');
      tab.append(node('b','',marks[item.motif]),node('small','',item.tab));
      tabs.append(tab);
    }
    phone.append(tabs,node('div','concept-home-indicator'));
    return phone;
  };
})();
