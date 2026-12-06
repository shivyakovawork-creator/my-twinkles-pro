/* Прототип мини-приложения «монтаж рилсов за 390 ₽» (my.twinkles).
   Всё на заглушках: загрузка, расшифровка, оплата и монтаж имитируются. */
(function () {
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const tg = window.Telegram && window.Telegram.WebApp && window.Telegram.WebApp.initData ? window.Telegram.WebApp : null;

  const ORDER = ['start', 'upload', 'transcript', 'materials', 'style', 'pay', 'queue', 'ready', 'edits'];
  const STYLE_NAMES = { razbor: 'Разбор', aesthetic: 'Эстетичный с голосом', collage: 'Голосовой коллаж' };

  // заготовленная «расшифровка» — текст рилса «профдеформация»
  const PHRASES = [
    { t: '0:00', text: 'Я маркетолог. И я больше не могу просто сходить на свидание.', hl: ['маркетолог', 'свидание'] },
    { t: '0:04', text: 'Я везде вижу воронку.', hl: ['воронку'] },
    { t: '0:07', text: 'Он пишет «привет, как дела». А я вижу холодный трафик.', hl: ['холодный', 'трафик'] },
    { t: '0:11', text: 'Неделю лайкает мои сторис. Прогрев. Затянутый.', hl: ['Затянутый'] },
    { t: '0:15', text: 'Сразу зовёт к себе. Оффер без ценности. Конверсия — ноль.', hl: ['ноль'] },
    { t: '0:19', text: 'Могу посчитать, сколько мне стоил этот ужин. В нервных клетках.', hl: ['нервных', 'клетках'] },
    { t: '0:25', text: 'Подруги говорят: выключи маркетолога. Я пробовала. Не выключается.', hl: ['выключается'] },
    { t: '0:31', text: 'И так ли это плохо?', hl: ['плохо'] },
  ];
  const MATS = [
    { id: 'a', src: 'assets/img/p12.jpg' },
    { id: 'b', src: 'assets/img/p05.jpg' },
    { id: 'c', src: 'assets/img/p13.jpg' },
    { id: 'd', src: 'assets/img/p04.jpg' },
  ];
  const AI_MAP = { 0: 'a', 3: 'b', 5: 'c', 7: 'd' }; // как «ИИ» расставит по смыслу

  const state = { source: null, style: null, slots: {}, mats: MATS.slice(), selMat: null, transcribed: false };

  /* ---------- общие ---------- */
  function toast(msg) {
    const t = $('#toast'); t.textContent = msg; t.classList.add('show');
    clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('show'), 2200);
  }
  function haptic(kind) { try { tg && tg.HapticFeedback && (kind === 'ok' ? tg.HapticFeedback.notificationOccurred('success') : tg.HapticFeedback.selectionChanged()); } catch (e) {} }

  /* ---------- навигация ---------- */
  function go(name, variant) { location.hash = variant ? `${name}/${variant}` : name; }
  function render() {
    const [name, variant] = (location.hash.slice(1) || 'start').split('/');
    const scr = ORDER.includes(name) ? name : 'start';
    $$('.screen').forEach(s => s.classList.toggle('active', s.dataset.screen === scr));
    window.scrollTo(0, 0);
    $$('.screen.active video[autoplay]').forEach(v => { v.play().catch(() => {}); });
    enter[scr] && enter[scr](variant);
    if (tg) { scr === 'start' ? tg.BackButton.hide() : tg.BackButton.show(); }
  }
  window.addEventListener('hashchange', render);
  document.addEventListener('click', e => {
    const g = e.target.closest('[data-go]');
    if (g && !g.disabled) {
      e.preventDefault();
      if (g.hasAttribute('data-reset')) resetAll();
      go(g.dataset.go); haptic();
      return;
    }
    if (e.target.closest('[data-back]')) { e.preventDefault(); history.length > 1 ? history.back() : go('start'); }
    const sc = e.target.closest('[data-scroll]');
    if (sc) { e.preventDefault(); document.getElementById(sc.dataset.scroll).scrollIntoView({ behavior: 'smooth' }); }
  });
  // точки прогресса
  $$('.dots[data-step]').forEach(d => { const n = +d.dataset.step; d.innerHTML = [1, 2, 3, 4, 5].map(i => `<i class="${i <= n ? 'on' : ''}"></i>`).join(''); });

  /* ---------- 0. старт: статусы машины ---------- */
  const STAT = ['расшифровываю голос…', 'выделяю главные слова…', 'ставлю скрины на фразы…', 'монтирую в твоём стиле…', 'собираю обложку…'];
  let si = 0;
  setInterval(() => {
    const el = $('#machineStatus'); if (!el) return;
    el.style.opacity = 0;
    setTimeout(() => { si = (si + 1) % STAT.length; el.textContent = STAT[si]; el.style.opacity = 1; }, 300);
  }, 1100);

  /* ---------- 1. загрузка ---------- */
  $$('.seg button').forEach(b => b.addEventListener('click', () => {
    $$('.seg button').forEach(x => x.classList.toggle('on', x === b));
    $$('.tabpane').forEach(p => p.hidden = p.dataset.pane !== b.dataset.tab);
    haptic();
  }));
  function fakeUpload(name, meta, thumbUrl, videoUrl, instant) {
    $('#dropVideo').hidden = true; $('#sampleVideo').hidden = true;
    const card = $('#videoCard'); card.hidden = false;
    $('#videoName').textContent = name; $('#videoMeta').textContent = meta;
    const img = $('#videoThumb'), vid = $('#videoPrev');
    if (videoUrl) { vid.src = videoUrl; vid.hidden = false; img.hidden = true; vid.play().catch(() => {}); }
    else { img.src = thumbUrl; img.hidden = false; vid.hidden = true; }
    let p = instant ? 100 : 0; const bar = $('#videoBar'), st = $('#videoState');
    const tick = () => {
      p = Math.min(100, p + 7 + Math.random() * 9); bar.style.width = p + '%';
      if (p < 100) { st.textContent = `загружаю… ${Math.round(p)}%`; setTimeout(tick, 120); }
      else { st.textContent = 'загружено ✓'; state.source = 'video'; $('#uploadNext').disabled = false; haptic('ok'); }
    };
    instant ? (bar.style.width = '100%', tick()) : tick();
  }
  $('#sampleVideo').addEventListener('click', () => fakeUpload('разбор_эрмесовка.mp4', '0:35 · вертикальное', 'assets/img/upload_main.jpg'));
  $('#fileVideo').addEventListener('change', e => {
    const f = e.target.files[0]; if (!f) return;
    fakeUpload(f.name, (f.size / 1048576).toFixed(1) + ' МБ', null, URL.createObjectURL(f));
  });
  $('[data-clear="video"]').addEventListener('click', () => {
    $('#videoCard').hidden = true; $('#dropVideo').hidden = false; $('#sampleVideo').hidden = false;
    $('#videoBar').style.width = 0; state.source = null; $('#uploadNext').disabled = true;
  });
  // голосовое
  let recT = null, recS = 0;
  const wave = $('#recWave'); wave.classList.add('idle');
  $('#recBtn').addEventListener('click', () => {
    const b = $('#recBtn');
    if (!recT) {
      b.classList.add('on'); wave.classList.remove('idle'); recS = 0; haptic();
      $('#recHint').textContent = 'Говори — я слушаю. Нажми ещё раз, чтобы закончить.';
      recT = setInterval(() => { recS++; $('#recTime').textContent = `0:${String(recS).padStart(2, '0')}`; }, 1000);
    } else {
      clearInterval(recT); recT = null; b.classList.remove('on'); wave.classList.add('idle');
      if (recS < 1) recS = 34;
      $('#recTime').textContent = `0:${String(recS).padStart(2, '0')}`;
      $('#recHint').textContent = 'Голосовое записано ✓ Можно перезаписать или идти дальше.';
      state.source = 'voice'; $('#uploadNext').disabled = false; haptic('ok');
    }
  });
  $('#voiceFile').addEventListener('click', () => $('#fileVoice').click());
  $('#fileVoice').addEventListener('change', e => {
    const f = e.target.files[0]; if (!f) return;
    $('#recHint').textContent = `Загружено: ${f.name} ✓`; state.source = 'voice'; $('#uploadNext').disabled = false;
  });

  /* ---------- 2. расшифровка ---------- */
  function wordsHTML(p) {
    return p.text.split(' ').map(w => {
      const clean = w.replace(/[.,!?«»—:]/g, '');
      const on = p.hl.some(h => h.toLowerCase() === clean.toLowerCase());
      return clean ? `<span class="w${on ? ' hl' : ''}">${w}</span>` : w;
    }).join(' ');
  }
  function buildTranscript() {
    $('#phrases').innerHTML = PHRASES.map((p, i) =>
      `<li class="ph" style="animation-delay:${i * 60}ms"><span class="tc">${p.t}</span><span class="tx">${wordsHTML(p)}</span><button class="pen" aria-label="исправить">✎</button></li>`).join('');
  }
  $('#phrases').addEventListener('click', e => {
    const pen = e.target.closest('.pen');
    if (pen) {
      const tx = pen.parentElement.querySelector('.tx');
      const on = tx.getAttribute('contenteditable') === 'true';
      tx.setAttribute('contenteditable', on ? 'false' : 'true'); pen.textContent = on ? '✎' : '✓';
      if (!on) { tx.focus(); } else toast('Текст поправила — субтитры будут без ошибок');
      return;
    }
    const w = e.target.closest('.w');
    if (w && w.closest('.tx').getAttribute('contenteditable') !== 'true') { w.classList.toggle('hl'); haptic(); }
  });

  /* ---------- 3. материалы ---------- */
  function buildTray() {
    const tray = $('#tray'); const add = tray.querySelector('.tray-add');
    $$('.mat', tray).forEach(m => m.remove());
    state.mats.forEach(m => {
      const el = document.createElement('div');
      el.className = 'mat'; el.dataset.id = m.id; el.innerHTML = `<img src="${m.src}" alt="">`;
      tray.insertBefore(el, add);
    });
    syncUsed();
  }
  function buildSlots() {
    $('#slotList').innerHTML = PHRASES.map((p, i) =>
      `<li class="slot-row" data-i="${i}"><span class="tc ph-tc">${p.t}</span><span class="tx">${p.text}</span><div class="slot">+</div></li>`).join('');
    $$('#slotList .tc').forEach(t => t.classList.add('tc'));
    Object.keys(state.slots).forEach(i => paintSlot(i));
  }
  function matById(id) { return state.mats.find(m => m.id === id); }
  function paintSlot(i) {
    const row = $(`.slot-row[data-i="${i}"]`); if (!row) return;
    const slot = row.querySelector('.slot'); const id = state.slots[i];
    if (id) { slot.classList.add('filled'); slot.innerHTML = `<img src="${matById(id).src}" alt=""><button class="rm" data-rm="${i}">×</button>`; }
    else { slot.classList.remove('filled'); slot.innerHTML = '+'; }
  }
  function syncUsed() {
    const used = new Set(Object.values(state.slots));
    $$('.mat').forEach(m => m.classList.toggle('used', used.has(m.dataset.id)));
    $('#placedCount').textContent = `${used.size} из ${state.mats.length} на месте`;
  }
  function place(i, id) {
    Object.keys(state.slots).forEach(k => { if (state.slots[k] === id) { delete state.slots[k]; paintSlot(k); } });
    state.slots[i] = id; paintSlot(i); syncUsed(); haptic();
  }
  // перетаскивание пальцем/мышью + запасной вариант «тап по фото → тап по фразе»
  let drag = null;
  $('#tray').addEventListener('pointerdown', e => {
    const m = e.target.closest('.mat'); if (!m) return;
    e.preventDefault();
    drag = { id: m.dataset.id, x: e.clientX, y: e.clientY, moved: false, el: m };
  });
  window.addEventListener('pointermove', e => {
    if (!drag) return;
    if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 8) {
      drag.moved = true;
      drag.ghost = document.createElement('div'); drag.ghost.className = 'ghost-drag';
      drag.ghost.innerHTML = `<img src="${matById(drag.id).src}">`; document.body.appendChild(drag.ghost);
      $$('.slot-row').forEach(r => r.classList.add('target'));
    }
    if (drag.moved) {
      e.preventDefault();
      drag.ghost.style.left = e.clientX + 'px'; drag.ghost.style.top = e.clientY + 'px';
      const under = document.elementFromPoint(e.clientX, e.clientY);
      const row = under && under.closest('.slot-row');
      $$('.slot-row').forEach(r => r.classList.toggle('over', r === row));
      // автопрокрутка у краёв
      if (e.clientY < 90) window.scrollBy(0, -8); else if (e.clientY > innerHeight - 230) window.scrollBy(0, 8);
    }
  }, { passive: false });
  window.addEventListener('pointerup', e => {
    if (!drag) return;
    if (drag.moved) {
      const under = document.elementFromPoint(e.clientX, e.clientY);
      const row = under && under.closest('.slot-row');
      if (row) place(row.dataset.i, drag.id);
      drag.ghost.remove();
      $$('.slot-row').forEach(r => r.classList.remove('over', 'target'));
    } else {
      // тап: выбрать фото
      state.selMat = state.selMat === drag.id ? null : drag.id;
      $$('.mat').forEach(m => m.classList.toggle('sel', m.dataset.id === state.selMat));
      $$('.slot-row').forEach(r => r.classList.toggle('target', !!state.selMat));
      if (state.selMat) toast('Теперь нажми на фразу');
    }
    drag = null;
  });
  $('#slotList').addEventListener('click', e => {
    const rm = e.target.closest('[data-rm]');
    if (rm) { const i = rm.dataset.rm; delete state.slots[i]; paintSlot(i); syncUsed(); $('#aiToggle').checked = false; return; }
    const row = e.target.closest('.slot-row');
    if (row && state.selMat) {
      place(row.dataset.i, state.selMat); state.selMat = null;
      $$('.mat').forEach(m => m.classList.remove('sel')); $$('.slot-row').forEach(r => r.classList.remove('target'));
    }
  });
  $('#aiToggle').addEventListener('change', e => {
    if (e.target.checked) {
      Object.keys(state.slots).forEach(k => { delete state.slots[k]; paintSlot(k); }); syncUsed();
      toast('Подбираю вставки по смыслу…');
      Object.entries(AI_MAP).forEach(([i, id], n) => setTimeout(() => {
        if (!$('#aiToggle').checked) return;
        place(i, id); $(`.slot-row[data-i="${i}"]`).scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 500 + n * 450));
    }
  });
  $('#fileMats').addEventListener('change', e => {
    [...e.target.files].forEach((f, k) => {
      if (!f.type.startsWith('image')) return;
      state.mats.push({ id: 'u' + Date.now() + k, src: URL.createObjectURL(f) });
    });
    buildTray(); toast('Добавила — перетащи на фразы');
  });

  /* ---------- 4. стиль ---------- */
  document.addEventListener('click', e => {
    const c = e.target.closest('.style-card'); if (!c) return;
    if (e.target.closest('.sg-play')) { openStyle(c.dataset.n); return; }
    state.style = c.dataset.style;
    $$('.style-card').forEach(x => x.classList.toggle('on', x === c));
    $('#styleNext').disabled = false; $('#styleNext').textContent = `дальше: ${STYLE_NAMES[state.style].toLowerCase()}`; haptic();
  });

  /* ---------- 48 стилей (Юля 06.12): лента на главной, сетка на шаге 4, просмотр целиком со звуком ---------- */
  const GROUPS = [['top', 'подборка'], ['all', 'все'], ['head', 'говорящая голова'], ['graphics', 'голова + графика'], ['noface', 'без лица'], ['beforeafter', 'до / после']];
  let SG = [];
  const playVisible = new IntersectionObserver(es => es.forEach(en => {
    const v = en.target; if (en.isIntersecting) { if (!v.src) v.src = v.dataset.src; v.play().catch(() => {}); } else v.pause();
  }), { rootMargin: '80px' });
  const mmss = d => `${Math.floor(d / 60)}:${String(d % 60).padStart(2, '0')}`;
  function sgTile(s, pick) {
    const v = `<video data-src="assets/styles/${s.n}.mp4" poster="assets/styles/${s.n}.jpg" muted loop playsinline preload="none"></video>`;
    if (!pick) return `<figure class="sg-item" data-n="${s.n}" data-g="${s.group}"><div class="phone">${v}<span class="sg-num">${s.n}</span></div><figcaption><b>${s.name}</b>${mmss(s.dur)}</figcaption></figure>`;
    return `<button class="style-card sg-card" data-style="s${s.n}" data-n="${s.n}" data-g="${s.group}"><div class="phone">${v}<span class="sg-num">${s.n}</span><span class="sg-play" aria-label="смотреть целиком">▶</span></div><b>${s.name}</b><i class="radio"></i></button>`;
  }
  const TOP = ['35', '54', '57', '13', '33', '14', '50', '36', '58', '16', '62', '46'];   // разные по виду, Юля 06.12: «повыбирать разное»
  function sgFilter(box, g) { $$('[data-g]', box).forEach(x => { x.hidden = g === 'top' ? !TOP.includes(x.dataset.n) : g !== 'all' && x.dataset.g !== g; }); }
  function openStyle(n) {
    const s = SG.find(x => x.n === n); if (!s) return;
    const v = $('#svVid'); v.src = `assets/styles/full/${n}.mp4`; v.poster = `assets/styles/${n}.jpg`;
    $('#svNum').textContent = n; $('#svName').textContent = s.name; $('#svOv').hidden = false; v.play().catch(() => {});
    const ok = BOT_STYLES.includes(n); $('#svOrder').hidden = !ok; $('#svSoon').hidden = ok;
    if (ok) $('#svOrder').href = `${BOT}?start=s${n}`;
  }
  const BOT = 'https://t.me/montazh_reeels_bot';                      // бот заказов (06.12)
  const BOT_STYLES = ['35', '54', '50', '51', '49', '19'];               // эти стили бот уже монтирует сам
  function closeStyle() { const v = $('#svVid'); v.pause(); v.src = ''; $('#svOv').hidden = true; }
  $('#svX').addEventListener('click', closeStyle);
  $('#svOv').addEventListener('click', e => { if (e.target.id === 'svOv') closeStyle(); });
  fetch('assets/styles/styles.json').then(r => r.json()).then(list => {
    SG = list; list.forEach(s => { STYLE_NAMES['s' + s.n] = s.name; });
    const boxes = { land: $('#landStyles'), pick: $('#pickStyles') };
    list = [...TOP.map(n => list.find(s => s.n === n)).filter(Boolean), ...list.filter(s => !TOP.includes(s.n))];
    boxes.land.innerHTML = list.map(s => sgTile(s, false)).join('');
    boxes.pick.innerHTML = list.map(s => sgTile(s, true)).join('');
    $$('.sg-chips').forEach(ch => {
      const box = boxes[ch.dataset.sg];
      ch.innerHTML = GROUPS.map(([g, t], i) => `<button class="chip${i ? '' : ' on'}" data-g2="${g}">${t} <small>${g === 'all' ? list.length : g === 'top' ? TOP.length : list.filter(s => s.group === g).length}</small></button>`).join('');
      ch.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; $$('button', ch).forEach(x => x.classList.toggle('on', x === b)); sgFilter(box, b.dataset.g2); box.scrollLeft = 0; haptic(); });
      sgFilter(box, 'top');
    });
    boxes.land.addEventListener('click', e => { const f = e.target.closest('.sg-item'); if (f) openStyle(f.dataset.n); });
    $$('video[data-src]').forEach(v => playVisible.observe(v));
  }).catch(() => {});

  /* ---------- 5. оплата (заглушка) ---------- */
  $('#payBtn').addEventListener('click', () => {
    if (!$('#agree').checked) { toast('Отметь согласие с офертой'); return; }
    const ov = $('#payOverlay'); ov.hidden = false;
    $('#paySpin').hidden = false; $('#payOk').hidden = true; $('#payText').textContent = 'переходим к оплате…';
    setTimeout(() => { $('#payText').textContent = 'проверяем оплату…'; }, 900);
    setTimeout(() => { $('#paySpin').hidden = true; $('#payOk').hidden = false; $('#payText').textContent = 'оплачено ✓'; haptic('ok'); }, 1900);
    setTimeout(() => { ov.hidden = true; go('queue'); }, 2700);
  });

  /* ---------- 6. очередь ---------- */
  let qTimer = null;
  function runQueue(frozen) {
    clearInterval(qTimer);
    const lis = $$('#qsteps li'); const fg = $('#ringFg'); const C = 326.7;
    let p = frozen ? 0.42 : 0;
    const paint = () => {
      fg.style.strokeDashoffset = C * (1 - p);
      const k = Math.min(lis.length, Math.floor(p * lis.length) + 1);
      lis.forEach((li, i) => { li.className = i < k - 1 || p >= 1 ? 'done' : i === k - 1 ? 'now' : ''; });
      $('#qMin').textContent = p >= 1 ? '0' : '~' + Math.max(1, Math.ceil(7 * (1 - p)));
      $('#qPos').textContent = p < 0.25 ? 'Перед тобой 2 ролика. Можно закрыть приложение — пришлю ролик в бот.' : 'Уже монтирую. Можно закрыть приложение — пришлю ролик в бот.';
    };
    paint(); if (frozen) return;
    qTimer = setInterval(() => {
      p = Math.min(1, p + 0.012); paint();
      if (p >= 1) { clearInterval(qTimer); haptic('ok'); setTimeout(() => { if (location.hash.startsWith('#queue')) go('ready'); }, 600); }
    }, 100);
  }
  $('#skipWait').addEventListener('click', () => { clearInterval(qTimer); go('ready'); });

  /* ---------- 8. правки ---------- */
  function editsValid() { $('#editSend').disabled = !($$('#editChips .on').length || $('#editText').value.trim()); }
  $('#editChips').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { b.classList.toggle('on'); editsValid(); haptic(); } });
  $('#editText').addEventListener('input', editsValid);
  $('#editSend').addEventListener('click', () => {
    if ($('#editSend').dataset.go) return;
    $('#editsForm').hidden = true; $('#editsSent').hidden = false;
    const b = $('#editSend'); haptic('ok'); setTimeout(() => { b.textContent = 'на главную'; b.disabled = false; b.dataset.go = 'start'; });
  });

  /* ---------- вход на экраны (и готовые состояния для скриншотов: #screen/variant) ---------- */
  const enter = {
    upload(v) { if (v === 'done' && !state.source) fakeUpload('разбор_эрмесовка.mp4', '0:35 · вертикальное', 'assets/img/upload_main.jpg', null, true); if (v === 'voice') $('[data-tab="voice"]').click(); },
    transcript(v) {
      if (state.transcribed || v === 'done') { $('#listening').hidden = true; $('#transcriptWrap').hidden = false; if (!$('#phrases').children.length) buildTranscript(); $('#trNext').disabled = false; return; }
      $('#listening').hidden = false; $('#transcriptWrap').hidden = true;
      setTimeout(() => { state.transcribed = true; buildTranscript(); $('#listening').hidden = true; $('#transcriptWrap').hidden = false; $('#trNext').disabled = false; haptic('ok'); }, 2200);
    },
    materials(v) {
      buildTray(); buildSlots();
      if (v === 'filled') { Object.entries(AI_MAP).slice(0, 3).forEach(([i, id]) => place(i, id)); }
      if (v === 'ai') { $('#aiToggle').checked = true; Object.entries(AI_MAP).forEach(([i, id]) => place(i, id)); }
    },
    style(v) { if (v === 'picked' || state.style) $(`.style-card[data-style="${state.style || 's35'}"]`).click(); },
    pay() {
      $('#sumStyle').textContent = STYLE_NAMES[state.style || 's35'];
      const n = new Set(Object.values(state.slots)).size;
      $('#sumMats').textContent = n ? `${n} фото` : 'без вставок';
    },
    queue(v) { runQueue(v === 'frozen'); },
    ready() { const v = $('#readyVideo'); v.currentTime = 0; },
    edits(v) {
      $('#editsForm').hidden = false; $('#editsSent').hidden = true;
      const b = $('#editSend'); b.textContent = 'отправить правку'; delete b.dataset.go;
      if (v === 'picked') { $$('#editChips button').slice(0, 1).forEach(x => x.classList.add('on')); $('#editText').value = '0:12 убрать фото из машины, а «воронку» выделить сильнее'; }
      editsValid();
    },
  };

  function resetAll() {
    state.source = null; state.style = null; state.slots = {}; state.transcribed = false;
    $('[data-clear="video"]').click(); $('#phrases').innerHTML = ''; $('#aiToggle').checked = false;
    $$('.style-card').forEach(x => x.classList.remove('on')); $('#styleNext').disabled = true; $('#styleNext').textContent = 'выбрать стиль';
    $$('#editChips .on').forEach(x => x.classList.remove('on')); $('#editText').value = '';
  }

  /* ---------- Telegram ---------- */
  if (tg) {
    tg.ready(); tg.expand();
    try { tg.disableVerticalSwipes && tg.disableVerticalSwipes(); } catch (e) {} // чтобы перетаскивание не сворачивало приложение
    try { tg.setHeaderColor('#F4EEE8'); tg.setBackgroundColor('#F4EEE8'); } catch (e) {}
    tg.BackButton.onClick(() => history.back());
  }

  render();
})();
