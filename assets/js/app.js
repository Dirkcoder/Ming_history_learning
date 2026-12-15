/* 明史·十六帝 — 离线单文件 SPA 主程序（原生 ES2020，无外部依赖） */
(function () {
  'use strict';

  const D = window.MING_DATA;
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ── 常量词表 ─────────────────────────────────────────────────────── */
  const GROUP_LABELS = {
    ministers: '文臣',
    generals: '武将',
    eunuchs: '宦官',
    consorts: '后妃',
    royals: '宗室',
    scholars: '文士',
    foreign: '外邦',
    rebels: '民变',
    others: '其他',
  };
  const GROUP_ORDER = [
    'ministers', 'generals', 'eunuchs', 'consorts', 'royals', 'scholars', 'foreign', 'rebels', 'others',
  ];
  const PERSON_TYPE_LABELS = {
    minister: '文臣',
    general: '武将',
    eunuch: '宦官',
    consort: '后妃',
    royal: '宗室',
    scholar: '文士',
    foreign: '外邦',
    rebel: '民变',
    other: '其他',
  };
  const EVENT_CAT_LABELS = {
    politics: '政治',
    military: '军事',
    institutions: '制度',
    external: '对外',
    society: '社会',
    economy: '经济',
    culture: '文化',
    disaster: '灾异',
  };
  const SOURCE_TIER_LABELS = {
    A: 'A 官修正史/政书',
    B: 'B 私修史书',
    C: 'C 现代学术',
    D: 'D 博物馆/古图',
    E: 'E 明清笔记',
  };
  const HOSTILE_REL_TYPES = new Set(['政敌', '敌对', '弹劾']);

  /* ── 数据索引 ─────────────────────────────────────────────────────── */
  const empMap = new Map(D.emperors.map((e, idx) => [e.id, { ...e, _index: idx }]));
  const eventMap = new Map(D.events.map((e) => [e.id, e]));
  const personMap = new Map(D.people.map((p) => [p.id, p]));
  const sourceMap = new Map(D.sources.map((s) => [s.id, s]));
  const glossaryMap = new Map(D.glossary.map((g) => [g.id, g]));
  const mapMap = new Map(D.maps.map((m) => [m.id, m]));
  const paintingMap = new Map(D.paintings.map((p) => [p.id, p]));

  const sortedEvents = [...D.events].sort((a, b) =>
    String(a.date?.start || '').localeCompare(String(b.date?.start || ''))
  );

  // 原文摘录索引
  const passagesByKey = new Map();
  const passagesBySource = new Map();
  for (const ps of D.passages) {
    const key = `${ps.targetType}:${ps.targetId}:${ps.sourceId}`;
    if (!passagesByKey.has(key)) passagesByKey.set(key, []);
    passagesByKey.get(key).push(ps);
    if (!passagesBySource.has(ps.sourceId)) passagesBySource.set(ps.sourceId, []);
    passagesBySource.get(ps.sourceId).push(ps);
  }

  // 关系邻接表（支持人物与皇帝 id）
  const relAdj = new Map();
  const addAdj = (id, rel) => {
    if (!relAdj.has(id)) relAdj.set(id, []);
    relAdj.get(id).push(rel);
  };
  for (const r of D.relations) {
    addAdj(r.from, r);
    if (r.to !== r.from) addAdj(r.to, r);
  }

  // 古画按关联事件索引
  const paintingsByEvent = new Map();
  for (const pt of D.paintings) {
    for (const evId of pt.relatedEventIds || []) {
      if (!paintingsByEvent.has(evId)) paintingsByEvent.set(evId, []);
      paintingsByEvent.get(evId).push(pt);
    }
  }

  /* ── 工具函数 ─────────────────────────────────────────────────────── */
  const $ = (id) => document.getElementById(id);
  const esc = (v) =>
    String(v == null ? '' : v).replace(/[&<>"']/g, (ch) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    }[ch]));

  function splitTemple(temple) {
    if (temple && temple.includes('（')) {
      const [name, rest] = temple.split('（');
      return [name, rest.replace(/）$/, '')];
    }
    return [temple || '', ''];
  }

  function timelineShortLabel(emp) {
    const known = { jianwen: '建文', jingtai: '景泰', chongzhen: '崇祯' };
    if (known[emp.id]) return known[emp.id];
    return (emp.templeName || '').replace(/^明/, '');
  }

  function entityLabel(id) {
    if (personMap.has(id)) return personMap.get(id).name;
    if (empMap.has(id)) {
      const e = empMap.get(id);
      return `${splitTemple(e.templeName)[0]} ${e.name}`;
    }
    return id;
  }

  function entityHref(id) {
    if (personMap.has(id)) return `#/person/${encodeURIComponent(id)}`;
    if (empMap.has(id)) return `#/emperor/${encodeURIComponent(id)}`;
    return '#/people';
  }

  function formatDatePrecision(date) {
    if (!date) return '';
    if (date.precision === 'year') return `${date.display}（月份不详）`;
    return date.display || date.start || '';
  }

  function highlightText(text, query) {
    const safe = esc(text);
    if (!query) return safe;
    const escapedQ = query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    try {
      return safe.replace(new RegExp(escapedQ, 'gi'), (m) => `<mark class="hl">${m}</mark>`);
    } catch {
      return safe;
    }
  }

  function cleanCredit(text) {
    if (!text) return '';
    return String(text)
      .replace(/；?Wikimedia Commons\s*文件[^，。；]*[，。；]?/g, ' · ')
      .replace(/；?原图藏处与来源见\s*Commons\s*文件页/g, '')
      .replace(/Wikimedia Commons/g, '')
      .replace(/本项目根据/g, '据')
      .replace(/标为公有领域/g, '公有领域')
      .replace(/[；·，,\s]+$/g, '')
      .replace(/^[；·，,\s]+/g, '')
      .replace(/\s*·\s*·\s*/g, ' · ');
  }

  /* ── 通用区块渲染：史料与参考（含可折叠繁体原文摘录） ────────────── */
  function renderSourcesSection(sourceIds, targetType, targetId) {
    const uniqIds = [...new Set(sourceIds || [])].filter((id) => sourceMap.has(id));
    if (!uniqIds.length) return '';
    const items = uniqIds.map((sid) => {
      const src = sourceMap.get(sid);
      const passages = targetType && targetId
        ? (passagesByKey.get(`${targetType}:${targetId}:${sid}`) || [])
        : [];
      const passageHtml = passages.length
        ? `<details class="passage-details">
            <summary>展开原文摘录（繁体照录 · ${passages.length} 段）</summary>
            ${passages.map((p) => `
              <div class="passage-body">
                ${p.locator ? `<span class="passage-locator">${esc(p.locator)}</span>` : ''}
                ${esc(p.text)}
              </div>`).join('')}
          </details>`
        : '';
      return `
        <li class="source-item">
          <div class="source-head">
            <span class="source-citation">
              <span class="source-tier">${esc(src.tier || 'A')} 级</span>${esc(src.citation)}
            </span>
          </div>
          ${passageHtml}
        </li>`;
    }).join('');

    return `
      <section class="sources-box" id="sec-sources">
        <h2 class="block-heading">史料与参考 <small>${uniqIds.length} 条出处</small></h2>
        <ul class="source-list">${items}</ul>
      </section>`;
  }

  /* ── 全局弹窗控制（说明、快捷搜索、图片灯箱） ────────────────────── */
  const guideDialog = $('guideDialog');
  const searchDialog = $('searchDialog');
  const lightboxDialog = $('lightboxDialog');
  let returnFocusEl = null;

  function openDialog(dlg, focusTarget) {
    if (!dlg || dlg.open) return;
    returnFocusEl = document.activeElement;
    if (typeof dlg.showModal === 'function') dlg.showModal();
    else dlg.setAttribute('open', '');
    document.body.classList.add('modal-open');
    if (focusTarget) focusTarget.focus({ preventScroll: true });
  }

  function closeDialog(dlg) {
    if (!dlg || !dlg.open) return;
    dlg.close();
  }

  [guideDialog, searchDialog, lightboxDialog].forEach((dlg) => {
    if (!dlg) return;
    dlg.addEventListener('close', () => {
      document.body.classList.remove('modal-open');
      if (returnFocusEl && typeof returnFocusEl.focus === 'function') {
        returnFocusEl.focus({ preventScroll: true });
      }
    });
    dlg.addEventListener('click', (ev) => {
      if (ev.target !== dlg) return;
      const r = dlg.getBoundingClientRect();
      if (ev.clientX < r.left || ev.clientX > r.right || ev.clientY < r.top || ev.clientY > r.bottom) {
        closeDialog(dlg);
      }
    });
  });

  $('guideOpen').addEventListener('click', () => openDialog(guideDialog, $('guideClose')));
  $('guideClose').addEventListener('click', () => closeDialog(guideDialog));
  $('searchOpen').addEventListener('click', () => {
    openDialog(searchDialog, $('quickSearchInput'));
    renderQuickSearch($('quickSearchInput').value);
  });
  $('searchClose').addEventListener('click', () => closeDialog(searchDialog));
  $('lightboxClose').addEventListener('click', () => closeDialog(lightboxDialog));

  function openLightbox(src, title, meta) {
    $('lightboxImg').src = src;
    $('lightboxImg').alt = title;
    $('lightboxTitle').textContent = title;
    $('lightboxMeta').textContent = meta || '';
    openDialog(lightboxDialog, $('lightboxClose'));
  }

  // 全局快捷键：/ 聚焦搜索
  document.addEventListener('keydown', (ev) => {
    if (ev.key === '/' && !ev.ctrlKey && !ev.metaKey && !ev.altKey) {
      const tag = (document.activeElement?.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
      ev.preventDefault();
      openDialog(searchDialog, $('quickSearchInput'));
      renderQuickSearch($('quickSearchInput').value);
    }
  });

  /* ── 本地搜索引擎 ─────────────────────────────────────────────────── */
  function runSearch(rawQuery) {
    const q = String(rawQuery || '').trim();
    if (!q) return null;
    const ql = q.toLowerCase();
    const match = (...fields) =>
      fields.some((f) => f && String(f).toLowerCase().includes(ql));

    const emperors = D.emperors.filter((e) =>
      match(e.templeName, e.name, ...(e.aliases || []), ...(e.eraNames || []), e.oneLine, ...(e.tags || []))
    );
    const events = sortedEvents.filter((e) =>
      match(e.title, e.summary, e.location, e.date?.display, EVENT_CAT_LABELS[e.category])
    );
    const people = D.people.filter((p) =>
      match(p.name, ...(p.aliases || []), ...(p.roles || []), p.oneLine, PERSON_TYPE_LABELS[p.type])
    );
    const glossary = D.glossary.filter((g) =>
      match(g.term, ...(g.aliases || []), g.category, g.definition)
    );
    const maps = D.maps.filter((m) =>
      match(m.title, m.period, m.description, ...(m.places || []).map((pl) => `${pl.name} ${pl.note || ''}`))
    );
    return { q, emperors, events, people, glossary, maps };
  }

  function renderQuickSearch(rawQuery) {
    const out = $('quickSearchResults');
    const res = runSearch(rawQuery);
    if (!res) {
      out.innerHTML = `<p style="color:var(--ink-faint);font-size:13px;margin:14px 0 0;">输入皇帝庙号/年号/姓名、事件、人物、制度名词或地名（如：永乐、土木、张居正、一条鞭法、九边）。</p>`;
      return;
    }
    const total = res.emperors.length + res.events.length + res.people.length + res.glossary.length + res.maps.length;
    if (!total) {
      out.innerHTML = `<p style="color:var(--ink-soft);font-size:14px;margin:16px 0 0;">未找到与“${esc(res.q)}”相关的条目。</p>`;
      return;
    }
    const blocks = [];
    if (res.emperors.length) {
      blocks.push(`<div style="margin-top:14px;"><div class="micro-head"><span>皇帝</span><span>${res.emperors.length}</span></div><div class="people-list">${
        res.emperors.slice(0, 6).map((e) =>
          `<a class="person-chip" href="#/emperor/${esc(e.id)}" data-close-search><b>${highlightText(e.templeName, res.q)} ${highlightText(e.name, res.q)}</b><small>${esc((e.eraNames || [])[0] || '')}</small></a>`
        ).join('')
      }</div></div>`);
    }
    if (res.events.length) {
      blocks.push(`<div style="margin-top:14px;"><div class="micro-head"><span>事件</span><span>${res.events.length}</span></div><ul class="event-list">${
        res.events.slice(0, 5).map((e) =>
          `<li><a href="#/event/${esc(e.id)}" data-close-search><span class="y">${esc((e.date?.start || '').slice(0, 4))}</span><span class="t">${highlightText(e.title, res.q)}</span></a></li>`
        ).join('')
      }</ul></div>`);
    }
    if (res.people.length) {
      blocks.push(`<div style="margin-top:14px;"><div class="micro-head"><span>人物</span><span>${res.people.length}</span></div><div class="people-list">${
        res.people.slice(0, 8).map((p) =>
          `<a class="person-chip" href="#/person/${esc(p.id)}" data-close-search><b>${highlightText(p.name, res.q)}</b><small>${esc(PERSON_TYPE_LABELS[p.type] || '')}</small></a>`
        ).join('')
      }</div></div>`);
    }
    if (res.glossary.length) {
      blocks.push(`<div style="margin-top:14px;"><div class="micro-head"><span>名词制度</span><span>${res.glossary.length}</span></div><div class="people-list">${
        res.glossary.slice(0, 6).map((g) =>
          `<a class="person-chip" href="#/glossary/${esc(g.id)}" data-close-search><b>${highlightText(g.term, res.q)}</b><small>${esc(g.category)}</small></a>`
        ).join('')
      }</div></div>`);
    }
    blocks.push(`<div style="margin-top:16px;"><a class="cta" href="#/search?q=${encodeURIComponent(res.q)}" data-close-search>查看全部 ${total} 条结果 →</a></div>`);
    out.innerHTML = blocks.join('');
    out.querySelectorAll('[data-close-search]').forEach((a) => {
      a.addEventListener('click', () => closeDialog(searchDialog));
    });
  }

  $('quickSearchInput').addEventListener('input', (ev) => renderQuickSearch(ev.target.value));
  $('quickSearchForm').addEventListener('submit', (ev) => {
    ev.preventDefault();
    const q = $('quickSearchInput').value.trim();
    closeDialog(searchDialog);
    location.hash = `#/search?q=${encodeURIComponent(q)}`;
  });

  /* ── 视图 1：首页 ─────────────────────────────────────────────────── */
  let homeCarouselIndex = 0;

  function renderHome(root) {
    document.title = '明史·十六帝';
    root.innerHTML = `
      <div class="view-enter">
        <section class="hero wrap" aria-label="十六帝主视觉">
          <div class="hero-eyebrow">
            <span>帝王本纪 · 十六朝（1368—1644）</span>
            <span class="rule" aria-hidden="true"></span>
          </div>

          <div class="carousel" id="carousel" tabindex="0" role="group" aria-roledescription="carousel" aria-label="明朝十六帝，使用左右方向键切换">
            <div class="portrait-stage">
              <div class="portrait-frame">
                <div class="portrait-image-wrap">
                  <img class="portrait-img" id="cPortrait" src="" alt="" width="760" height="950">
                  <span class="portrait-status" id="cStatus"></span>
                  <span class="portrait-index" id="cIdx"></span>
                  <button class="carousel-arrow prev" id="cPrev" type="button" aria-label="上一位皇帝">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>
                  </button>
                  <button class="carousel-arrow next" id="cNext" type="button" aria-label="下一位皇帝">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>
                  </button>
                </div>
              </div>
              <div class="portrait-caption">
                <span class="mark" aria-hidden="true"></span>
                <div class="caption-main">
                  <span id="cCaption"></span>
                  <em id="cImageNote"></em>
                </div>
              </div>
            </div>

            <div class="info" id="cInfo">
              <div class="info-kicker">
                <span class="num" id="cNum">01</span>
                <span>/ 16</span>
                <span class="line" aria-hidden="true"></span>
                <span class="count" id="cCounts"></span>
              </div>
              <h1 class="emperor-title">
                <span class="temple" id="cTemple"></span>
                <span class="temple-note" id="cTempleNote"></span>
                <span class="era-badge" id="cEra"></span>
              </h1>
              <div class="name-line">
                <span class="name" id="cName"></span>
                <span class="reign" id="cReign"></span>
              </div>
              <p class="one-line" id="cOneLine"></p>
              <div class="tag-row" id="cTags" aria-label="关键词"></div>
              <div class="keypoints" id="cKeypoints" aria-label="关键信息"></div>
              <div class="lower-grid">
                <div>
                  <div class="micro-head"><span>重要事件</span><span>按时间</span></div>
                  <ul class="event-list" id="cEvents"></ul>
                </div>
                <div>
                  <div class="micro-head"><span>相关人物</span><span>文臣 · 武将 · 宗室</span></div>
                  <div class="people-list" id="cPeople"></div>
                </div>
              </div>
              <div class="cta-row">
                <a class="cta" id="cEnter" href="#/emperor/hongwu">
                  <span>进入皇帝页</span>
                  <span aria-hidden="true">→</span>
                </a>
                <span class="cta-note">左右键切换 · 触屏滑动 · 点击年表跳转</span>
              </div>
            </div>
          </div>

          <div class="timeline-block">
            <div class="timeline-head">
              <span>十六帝年表 · 1368—1644</span>
              <span class="hint">点击节点切换 / 横向滚动</span>
            </div>
            <div class="timeline-scroll">
              <div class="timeline-track" id="cTimeline" role="tablist" aria-label="明朝十六帝年表"></div>
            </div>
          </div>
        </section>

        <section class="section wrap" aria-label="专题入口">
          <div class="section-head">
            <div>
              <div class="section-kicker">Study Modules · 专题入口</div>
              <h2 class="section-title">沿事件、人物、地理与制度展开</h2>
            </div>
            <p class="section-aside">十六帝只是时间骨架；点击下方入口，从横切面检视明代 276 年的制度演变与人际网络。</p>
          </div>
          <div class="entry-grid">
            <a class="entry" href="#/timeline">
              <div class="entry-top">
                <span class="entry-num">01 / TIMELINE</span>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden="true"><path d="M4 6h16M4 12h10M4 18h14"/><circle cx="18" cy="12" r="2"/></svg>
              </div>
              <h3>全局年表</h3>
              <p>${D.events.length} 件明代大事按时间先后排定，可按皇帝、类型与争议筛选。</p>
              <span class="entry-arrow" aria-hidden="true">→</span>
            </a>
            <a class="entry" href="#/people">
              <div class="entry-top">
                <span class="entry-num">02 / PEOPLE</span>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden="true"><circle cx="12" cy="7" r="3"/><circle cx="6" cy="17" r="2.5"/><circle cx="18" cy="17" r="2.5"/><path d="M10.5 9.5L7.5 15M13.5 9.5L16.5 15"/></svg>
              </div>
              <h3>人物与关系网</h3>
              <p>${D.people.length} 位关键人物与 ${D.relations.length} 条人物关系，含君臣阶段演变与交互关系图。</p>
              <span class="entry-arrow" aria-hidden="true">→</span>
            </a>
            <a class="entry" href="#/maps">
              <div class="entry-top">
                <span class="entry-num">03 / MAPS</span>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden="true"><path d="M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2V6zM9 4v14M15 6v14"/></svg>
              </div>
              <h3>疆域地图与古画</h3>
              <p>6 幅交互式专题示意图 + 3 幅历史舆图与 3 幅明代馆藏古画图录。</p>
              <span class="entry-arrow" aria-hidden="true">→</span>
            </a>
            <a class="entry" href="#/glossary">
              <div class="entry-top">
                <span class="entry-num">04 / GLOSSARY</span>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden="true"><path d="M5 4h11a3 3 0 013 3v13H8a3 3 0 00-3 3V4z"/><path d="M8 4v16"/></svg>
              </div>
              <h3>制度与名词</h3>
              <p>${D.glossary.length} 条中枢、军事、财政与选官核心制度词条，溯源背景与演变。</p>
              <span class="entry-arrow" aria-hidden="true">→</span>
            </a>
          </div>
        </section>
      </div>
    `;

    // 构建时间轴
    const tl = $('cTimeline');
    tl.innerHTML = D.emperors.map((emp, i) => `
      <button type="button" role="tab" aria-selected="${i === homeCarouselIndex}" data-idx="${i}">
        <span class="year">${esc(emp.reign?.start || '')}</span>
        <span class="dot" aria-hidden="true"></span>
        <span class="label">${esc(timelineShortLabel(emp))}</span>
      </button>
    `).join('');

    const updateSlide = (animate) => {
      const emp = D.emperors[homeCarouselIndex];
      const pm = D.portraitMeta[emp.id] || {};
      const [templeDisp, templeNote] = splitTemple(emp.templeName);

      $('cPortrait').src = D.assets.portraits[emp.id];
      $('cPortrait').alt = `${emp.templeName}${emp.name}像`;
      $('cStatus').textContent = pm.statusLabel || '宫廷画像';
      $('cIdx').textContent = `NO. ${String(homeCarouselIndex + 1).padStart(2, '0')}`;
      $('cCaption').textContent = pm.caption || emp.portrait?.caption || '';
      $('cImageNote').textContent = pm.imageNote || emp.portrait?.credit || '';
      $('cNum').textContent = String(homeCarouselIndex + 1).padStart(2, '0');

      const totalPeople = GROUP_ORDER.reduce((acc, g) => acc + ((emp.peopleGroups?.[g])?.length || 0), 0);
      $('cCounts').textContent = `${(emp.eventIds || []).length} 事件 · ${totalPeople} 人物`;
      $('cTemple').textContent = templeDisp;
      $('cTempleNote').textContent = templeNote;
      $('cEra').textContent = (emp.eraNames || [])[0] || '';
      $('cName').textContent = emp.name;
      $('cReign').textContent = emp.reign?.display || '';
      $('cOneLine').textContent = emp.oneLine || '';
      $('cTags').innerHTML = (emp.tags || []).slice(0, 4).map((t) => `<span class="tag">${esc(t)}</span>`).join('');
      $('cKeypoints').innerHTML = (emp.keyPoints || []).slice(0, 3).map((kp, i) => `
        <div class="keypoint"><span class="n">${String(i + 1).padStart(2, '0')}</span><span>${esc(kp)}</span></div>
      `).join('');

      const evHtml = (emp.eventIds || []).slice(0, 3).map((eid) => {
        const ev = eventMap.get(eid);
        if (!ev) return '';
        return `<li><a href="#/event/${esc(ev.id)}"><span class="y">${esc((ev.date?.start || '').slice(0, 4))}</span><span class="t">${esc(ev.title)}</span></a></li>`;
      }).join('');
      $('cEvents').innerHTML = evHtml;

      // 轮取各类人物共 5 人
      const buckets = [];
      for (const g of GROUP_ORDER) {
        const list = (emp.peopleGroups?.[g] || []).map((pid) => personMap.get(pid)).filter(Boolean).map((p) => ({ p, g: GROUP_LABELS[g] }));
        if (list.length) buckets.push(list);
      }
      const picked = [];
      let depth = 0;
      while (picked.length < 5 && buckets.some((b) => depth < b.length)) {
        for (const b of buckets) {
          if (depth < b.length && picked.length < 5) picked.push(b[depth]);
        }
        depth++;
      }
      $('cPeople').innerHTML = picked.map(({ p, g }) =>
        `<a class="person-chip" href="#/person/${esc(p.id)}"><b>${esc(p.name)}</b><small>${esc(g)}</small></a>`
      ).join('');

      $('cEnter').setAttribute('href', `#/emperor/${emp.id}`);
      $('cPrev').disabled = homeCarouselIndex === 0;
      $('cNext').disabled = homeCarouselIndex === D.emperors.length - 1;

      tl.querySelectorAll('button').forEach((btn, i) => {
        const active = i === homeCarouselIndex;
        btn.classList.toggle('active', active);
        btn.setAttribute('aria-selected', String(active));
        if (active && animate) {
          const scroller = btn.closest('.timeline-scroll');
          const target = btn.offsetLeft - (scroller.clientWidth - btn.offsetWidth) / 2;
          scroller.scrollTo({ left: Math.max(0, target), behavior: reduceMotion ? 'auto' : 'smooth' });
        }
      });

      if (animate && !reduceMotion && $('cInfo').animate) {
        $('cInfo').getAnimations().forEach((a) => a.cancel());
        $('cInfo').animate([{ opacity: 0.72, transform: 'translateY(8px)' }, { opacity: 1, transform: 'translateY(0)' }], {
          duration: 380, easing: 'cubic-bezier(.22,.61,.36,1)',
        });
      }
    };

    const go = (next) => {
      if (next < 0 || next >= D.emperors.length || next === homeCarouselIndex) return;
      homeCarouselIndex = next;
      updateSlide(true);
    };

    $('cPrev').addEventListener('click', () => go(homeCarouselIndex - 1));
    $('cNext').addEventListener('click', () => go(homeCarouselIndex + 1));
    tl.addEventListener('click', (ev) => {
      const btn = ev.target.closest('button[data-idx]');
      if (btn) go(Number(btn.dataset.idx));
    });
    const carouselEl = $('carousel');
    carouselEl.addEventListener('keydown', (ev) => {
      if (ev.key === 'ArrowLeft') { ev.preventDefault(); go(homeCarouselIndex - 1); }
      else if (ev.key === 'ArrowRight') { ev.preventDefault(); go(homeCarouselIndex + 1); }
    });
    let touchStart = null;
    carouselEl.addEventListener('pointerdown', (ev) => {
      if (ev.target.closest('button, a')) return;
      touchStart = { x: ev.clientX, y: ev.clientY, id: ev.pointerId };
    });
    carouselEl.addEventListener('pointerup', (ev) => {
      if (!touchStart || ev.pointerId !== touchStart.id) return;
      const dx = ev.clientX - touchStart.x;
      const dy = ev.clientY - touchStart.y;
      touchStart = null;
      if (Math.abs(dx) > 46 && Math.abs(dx) > Math.abs(dy) * 1.3) {
        go(homeCarouselIndex + (dx < 0 ? 1 : -1));
      }
    });

    updateSlide(false);
  }

  /* ── 视图 2：皇帝详情页 ───────────────────────────────────────────── */
  function renderEmperor(root, id) {
    const emp = empMap.get(id);
    if (!emp) return renderNotFound(root, `未找到皇帝条目：${id}`);
    homeCarouselIndex = emp._index;
    const pm = D.portraitMeta[emp.id] || {};
    const [templeDisp, templeNote] = splitTemple(emp.templeName);
    document.title = `${emp.templeName} ${emp.name}｜明史·十六帝`;

    const empEvents = (emp.eventIds || []).map((eid) => eventMap.get(eid)).filter(Boolean);
    const prevEmp = emp._index > 0 ? D.emperors[emp._index - 1] : null;
    const nextEmp = emp._index < D.emperors.length - 1 ? D.emperors[emp._index + 1] : null;

    // 分组人物
    const activeGroups = GROUP_ORDER.filter((g) => (emp.peopleGroups?.[g] || []).length > 0);
    const royalIds = [...new Set([...(emp.peopleGroups?.consorts || []), ...(emp.peopleGroups?.royals || [])])];
    const glossaryItems = (emp.glossaryIds || []).map((gid) => glossaryMap.get(gid)).filter(Boolean);

    root.innerHTML = `
      <div class="view-enter page-wrap wrap">
        <nav class="breadcrumb" aria-label="面包屑">
          <a href="#/">首页</a><span class="sep">/</span>
          <span>第 ${emp._index + 1} 帝 · ${esc(emp.templeName)} ${esc(emp.name)}</span>
        </nav>

        <section class="detail-hero">
          <div class="portrait-stage">
            <div class="portrait-frame">
              <div class="portrait-image-wrap">
                <img class="portrait-img" src="${D.assets.portraits[emp.id]}" alt="${esc(emp.templeName)}${esc(emp.name)}像" loading="eager" decoding="async">
                <span class="portrait-status">${esc(pm.statusLabel || '宫廷画像')}</span>
              </div>
            </div>
            <div class="portrait-caption">
              <span class="mark" aria-hidden="true"></span>
              <div class="caption-main">
                <span>${esc(pm.caption || emp.portrait?.caption || '')}</span>
                <em>${esc(pm.imageNote || emp.portrait?.credit || '')}</em>
              </div>
            </div>
          </div>

          <div>
            <div class="page-kicker">Emperor ${String(emp._index + 1).padStart(2, '0')} / 16 · 帝王本纪</div>
            <h1 class="emperor-title">
              <span class="temple">${esc(templeDisp)}</span>
              ${templeNote ? `<span class="temple-note">${esc(templeNote)}</span>` : ''}
              ${(emp.eraNames || []).map((era) => `<span class="era-badge">${esc(era)}</span>`).join('')}
            </h1>
            <div class="name-line">
              <span class="name">${esc(emp.name)}</span>
              <span class="reign">${esc(emp.reign?.display || '')}</span>
            </div>
            <p class="one-line">${esc(emp.oneLine || '')}</p>
            <div class="tag-row">
              ${(emp.tags || []).map((t) => `<span class="tag">${esc(t)}</span>`).join('')}
            </div>
            ${emp.keyPoints?.length ? `
              <div class="keypoints">
                ${emp.keyPoints.map((kp, i) => `
                  <div class="keypoint"><span class="n">${String(i + 1).padStart(2, '0')}</span><span>${esc(kp)}</span></div>
                `).join('')}
              </div>` : ''}
          </div>
        </section>

        <div class="reading-grid">
          <div class="reading-main">
            <section class="content-block" id="sec-intro">
              <h2 class="block-heading">本朝导读 <small>时代背景与核心矛盾</small></h2>
              <div class="prose">
                ${(emp.intro || []).map((p) => `<p>${esc(p)}</p>`).join('')}
              </div>
            </section>

            <section class="content-block" id="sec-bio">
              <h2 class="block-heading">皇帝本传 <small>${(emp.sections || []).length} 个主题</small></h2>
              ${(emp.sections || []).map((sec, idx) => `
                <div id="sec-bio-${idx}" style="scroll-margin-top:24px;">
                  <h3 class="sub-heading">${esc(sec.heading)}</h3>
                  <div class="prose">${(sec.paragraphs || []).map((p) => `<p>${esc(p)}</p>`).join('')}</div>
                </div>
              `).join('')}
            </section>

            <section class="content-block" id="sec-events">
              <h2 class="block-heading">重要事件时间线 <small>${empEvents.length} 件</small></h2>
              <div class="v-timeline">
                ${empEvents.map((ev) => `
                  <article class="v-timeline-item">
                    <a class="item-link" href="#/event/${esc(ev.id)}">
                      <div class="v-date">
                        <span>${esc(formatDatePrecision(ev.date))}</span>
                        <span class="tag">${esc(EVENT_CAT_LABELS[ev.category] || ev.category)}</span>
                        ${ev.certainty === 'disputed' ? '<span class="tag vermilion">存疑/异说</span>' : ''}
                      </div>
                      <h3 class="v-title">${esc(ev.title)}</h3>
                      <p class="v-summary">${esc(ev.summary)}</p>
                    </a>
                  </article>
                `).join('')}
              </div>
            </section>

            <section class="content-block" id="sec-people">
              <h2 class="block-heading">在位人物 <small>按身份分类浏览</small></h2>
              <div class="tab-bar" id="empPeopleTabs" role="tablist">
                <button type="button" class="tab-btn active" data-group="all">全部</button>
                ${activeGroups.map((g) => `<button type="button" class="tab-btn" data-group="${esc(g)}">${esc(GROUP_LABELS[g])}（${emp.peopleGroups[g].length}）</button>`).join('')}
              </div>
              <div class="card-grid" id="empPeopleGrid"></div>
            </section>

            ${royalIds.length ? `
              <section class="content-block" id="sec-royals">
                <h2 class="block-heading">皇族与后妃 <small>${royalIds.length} 人</small></h2>
                <div class="card-grid">
                  ${royalIds.map((pid) => {
                    const p = personMap.get(pid);
                    if (!p) return '';
                    return `
                      <a class="card" href="#/person/${esc(p.id)}">
                        <div class="card-head">
                          <span class="card-title">${esc(p.name)}</span>
                          <span class="card-meta">${esc(PERSON_TYPE_LABELS[p.type] || '')}</span>
                        </div>
                        <p class="card-desc">${esc(p.oneLine)}</p>
                      </a>`;
                  }).join('')}
                </div>
              </section>` : ''}

            ${glossaryItems.length ? `
              <section class="content-block" id="sec-glossary">
                <h2 class="block-heading">本朝高频制度与名词 <small>${glossaryItems.length} 条</small></h2>
                <div class="tag-row">
                  ${glossaryItems.map((g) => `<a class="tag gold" href="#/glossary/${esc(g.id)}">${esc(g.term)} · ${esc(g.category)}</a>`).join('')}
                </div>
              </section>` : ''}

            ${renderSourcesSection(emp.sourceIds, 'emperor', emp.id)}

            <nav class="prev-next-nav" aria-label="相邻皇帝">
              ${prevEmp ? `<a class="prev-next-link" href="#/emperor/${esc(prevEmp.id)}"><small>← 上一位皇帝</small><strong>${esc(prevEmp.templeName)} ${esc(prevEmp.name)}（${esc((prevEmp.eraNames || [])[0] || '')}）</strong></a>` : '<div></div>'}
              ${nextEmp ? `<a class="prev-next-link next" href="#/emperor/${esc(nextEmp.id)}"><small>下一位皇帝 →</small><strong>${esc(nextEmp.templeName)} ${esc(nextEmp.name)}（${esc((nextEmp.eraNames || [])[0] || '')}）</strong></a>` : '<div></div>'}
            </nav>
          </div>

          <aside class="reading-aside" aria-label="本页目录与快速事实">
            <div class="aside-box">
              <h3>快速事实</h3>
              <dl class="fact-dl">
                <dt>姓名</dt><dd>${esc(emp.name)}</dd>
                <dt>庙号</dt><dd>${esc(emp.templeName)}</dd>
                <dt>年号</dt><dd>${esc((emp.eraNames || []).join(' / '))}</dd>
                <dt>在位</dt><dd>${esc(emp.reign?.display || '')}</dd>
                <dt>生卒</dt><dd>${esc(emp.born || '不详')} — ${esc(emp.died || '不详')}</dd>
                <dt>陵寝</dt><dd>${esc(emp.mausoleum || '不详')}</dd>
                ${emp.aliases?.length ? `<dt>别称</dt><dd>${esc(emp.aliases.join('、'))}</dd>` : ''}
              </dl>
            </div>

            <div class="aside-box">
              <h3>本页目录</h3>
              <ul class="toc-list">
                <li><a href="javascript:void(0)" data-scroll="sec-intro">本朝导读</a></li>
                <li><a href="javascript:void(0)" data-scroll="sec-bio">皇帝本传</a></li>
                <li><a href="javascript:void(0)" data-scroll="sec-events">重要事件（${empEvents.length}）</a></li>
                <li><a href="javascript:void(0)" data-scroll="sec-people">在位人物</a></li>
                ${royalIds.length ? `<li><a href="javascript:void(0)" data-scroll="sec-royals">皇族与后妃</a></li>` : ''}
                ${glossaryItems.length ? `<li><a href="javascript:void(0)" data-scroll="sec-glossary">制度与名词</a></li>` : ''}
                <li><a href="javascript:void(0)" data-scroll="sec-sources">史料与参考</a></li>
              </ul>
            </div>

            <div class="aside-box">
              <h3>延伸探索</h3>
              <div style="display:flex;flex-direction:column;gap:8px;font-family:var(--sans);font-size:13px;">
                <a href="#/timeline">查看明代全局年表 →</a>
                <a href="#/maps">查看疆域示意图与舆图 →</a>
                <a href="#/people">查看全部 180 位人物 →</a>
              </div>
            </div>
          </aside>
        </div>
      </div>
    `;

    // 锚点滚动（不破坏 hash 路由）
    root.querySelectorAll('[data-scroll]').forEach((a) => {
      a.addEventListener('click', (ev) => {
        ev.preventDefault();
        const target = $(a.dataset.scroll);
        if (target) target.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth' });
      });
    });

    // 在位人物 Tab 渲染
    const renderPeopleGroup = (groupKey) => {
      const ids = groupKey === 'all'
        ? [...new Set(activeGroups.flatMap((g) => emp.peopleGroups[g] || []))]
        : (emp.peopleGroups?.[groupKey] || []);
      $('empPeopleGrid').innerHTML = ids.map((pid) => {
        const p = personMap.get(pid);
        if (!p) return '';
        const er = (p.emperorRelations || []).find((r) => r.emperorId === emp.id) || (p.emperorRelations || [])[0];
        return `
          <a class="card" href="#/person/${esc(p.id)}">
            <div class="card-head">
              <span class="card-title">${esc(p.name)}</span>
              <span class="card-meta">${esc(PERSON_TYPE_LABELS[p.type] || '')}</span>
            </div>
            <p class="card-desc">${esc(er ? er.summary : p.oneLine)}</p>
          </a>`;
      }).join('');
    };

    $('empPeopleTabs').addEventListener('click', (ev) => {
      const btn = ev.target.closest('button[data-group]');
      if (!btn) return;
      $('empPeopleTabs').querySelectorAll('button').forEach((b) => b.classList.toggle('active', b === btn));
      renderPeopleGroup(btn.dataset.group);
    });
    renderPeopleGroup('all');
  }

  /* ── 视图 3：事件详情页 ───────────────────────────────────────────── */
  function renderEvent(root, id) {
    const ev = eventMap.get(id);
    if (!ev) return renderNotFound(root, `未找到事件条目：${id}`);
    document.title = `${ev.title}｜明史·十六帝`;

    const emps = (ev.emperorIds || []).map((eid) => empMap.get(eid)).filter(Boolean);
    const primaryEmp = emps[0];
    const relEvents = (ev.relatedEventIds || []).map((rid) => eventMap.get(rid)).filter(Boolean);
    const glossaryItems = (ev.glossaryIds || []).map((gid) => glossaryMap.get(gid)).filter(Boolean);
    const evPaintings = paintingsByEvent.get(ev.id) || [];

    // 同期事件（同朝前后相邻事件）
    const evYear = Number((ev.date?.start || '0').slice(0, 4));
    const nearbyEvents = sortedEvents
      .filter((other) => other.id !== ev.id && Math.abs(Number((other.date?.start || '0').slice(0, 4)) - evYear) <= 4)
      .slice(0, 4);

    root.innerHTML = `
      <div class="view-enter page-wrap wrap">
        <nav class="breadcrumb" aria-label="面包屑">
          <a href="#/">首页</a><span class="sep">/</span>
          ${primaryEmp ? `<a href="#/emperor/${esc(primaryEmp.id)}">${esc(primaryEmp.templeName)} ${esc(primaryEmp.name)}</a><span class="sep">/</span>` : ''}
          <span>${esc(ev.title)}</span>
        </nav>

        <header class="page-header">
          <div class="page-kicker">
            ${esc(formatDatePrecision(ev.date))} · ${esc(EVENT_CAT_LABELS[ev.category] || ev.category)}
            ${ev.location ? ` · ${esc(ev.location)}` : ''}
          </div>
          <h1 class="page-title">${esc(ev.title)}</h1>
          <div class="tag-row">
            ${emps.map((e) => `<a class="tag vermilion" href="#/emperor/${esc(e.id)}">${esc(e.templeName)} · ${esc((e.eraNames || [])[0] || '')}</a>`).join('')}
            <span class="tag">${esc(EVENT_CAT_LABELS[ev.category] || ev.category)}</span>
            ${ev.certainty === 'disputed' ? '<span class="tag vermilion">史料存疑 / 异说</span>' : ''}
          </div>
          <p class="one-line">${esc(ev.summary)}</p>
          ${ev.date?.note ? `<p style="margin:12px 0 0;font-family:var(--sans);font-size:12px;color:var(--ink-faint);">纪年说明：${esc(ev.date.note)}</p>` : ''}
        </header>

        <div class="reading-grid">
          <div class="reading-main">
            ${ev.background?.length ? `
              <section class="content-block">
                <h2 class="block-heading">背景 <small>为何发生</small></h2>
                <div class="prose">${ev.background.map((p) => `<p>${esc(p)}</p>`).join('')}</div>
              </section>` : ''}

            ${ev.process?.length ? `
              <section class="content-block">
                <h2 class="block-heading">经过 <small>关键节点</small></h2>
                <div class="prose">${ev.process.map((p) => `<p>${esc(p)}</p>`).join('')}</div>
              </section>` : ''}

            ${ev.impact?.length ? `
              <section class="content-block">
                <h2 class="block-heading">结果与影响 <small>短期与长期</small></h2>
                <div class="prose">${ev.impact.map((p) => `<p>${esc(p)}</p>`).join('')}</div>
              </section>` : ''}

            ${ev.disputes?.length ? `
              <section class="content-block">
                <h2 class="block-heading">争议与异说 <small>并列不同史料与学术观点</small></h2>
                ${ev.disputes.map((d) => `
                  <div class="callout dispute">
                    <div class="callout-title">异说 · ${esc(d.title)}</div>
                    <p>${esc(d.body)}</p>
                  </div>
                `).join('')}
              </section>` : ''}

            ${ev.quote?.text ? `
              <section class="content-block">
                <h2 class="block-heading">关键引文</h2>
                <figure class="quote-box">
                  <blockquote>${esc(ev.quote.text)}</blockquote>
                  <figcaption>
                    ${ev.quote.sourceId && sourceMap.has(ev.quote.sourceId) ? esc(sourceMap.get(ev.quote.sourceId).citation) : ''}
                    ${ev.quote.note ? ` — ${esc(ev.quote.note)}` : ''}
                  </figcaption>
                </figure>
              </section>` : ''}

            ${evPaintings.length ? `
              <section class="content-block">
                <h2 class="block-heading">相关馆藏古画</h2>
                <div class="painting-strip" style="grid-template-columns:1fr;">
                  ${evPaintings.map((pt) => `
                    <article class="painting-card">
                      <button type="button" class="painting-thumb" style="height:220px;" data-lb-painting="${esc(pt.id)}">
                        <img src="${D.assets.paintings[pt.id]}" alt="${esc(pt.title)}" loading="lazy" decoding="async">
                      </button>
                      <h3>${esc(pt.title)}</h3>
                      <p>${esc(pt.description)}</p>
                      <div class="meta">${esc(cleanCredit(pt.credit))}</div>
                    </article>
                  `).join('')}
                </div>
              </section>` : ''}

            ${renderSourcesSection(ev.sourceIds, 'event', ev.id)}
          </div>

          <aside class="reading-aside">
            ${ev.people?.length ? `
              <div class="aside-box">
                <h3>相关人物（${ev.people.length}）</h3>
                <ul class="event-list">
                  ${ev.people.map((ep) => `
                    <li>
                      <a href="${entityHref(ep.id)}" style="grid-template-columns:84px 1fr;">
                        <span class="y" style="color:var(--ink);font-family:var(--serif);font-size:14px;font-weight:600;">${esc(entityLabel(ep.id))}</span>
                        <span class="t" style="font-size:12px;color:var(--ink-soft);">${esc(ep.role || '')}</span>
                      </a>
                    </li>
                  `).join('')}
                </ul>
              </div>` : ''}

            ${relEvents.length ? `
              <div class="aside-box">
                <h3>关联事件（因果链）</h3>
                <ul class="event-list">
                  ${relEvents.map((re) => `
                    <li><a href="#/event/${esc(re.id)}"><span class="y">${esc((re.date?.start || '').slice(0, 4))}</span><span class="t">${esc(re.title)}</span></a></li>
                  `).join('')}
                </ul>
              </div>` : ''}

            ${nearbyEvents.length ? `
              <div class="aside-box">
                <h3>同期事件（±4 年）</h3>
                <ul class="event-list">
                  ${nearbyEvents.map((ne) => `
                    <li><a href="#/event/${esc(ne.id)}"><span class="y">${esc((ne.date?.start || '').slice(0, 4))}</span><span class="t">${esc(ne.title)}</span></a></li>
                  `).join('')}
                </ul>
              </div>` : ''}

            ${glossaryItems.length ? `
              <div class="aside-box">
                <h3>相关制度与名词</h3>
                <div class="tag-row" style="margin-top:0;">
                  ${glossaryItems.map((g) => `<a class="tag gold" href="#/glossary/${esc(g.id)}">${esc(g.term)}</a>`).join('')}
                </div>
              </div>` : ''}
          </aside>
        </div>
      </div>
    `;

    root.querySelectorAll('[data-lb-painting]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const pt = paintingMap.get(btn.dataset.lbPainting);
        if (pt) openLightbox(D.assets.paintings[pt.id], pt.title, `${pt.description} ｜ ${cleanCredit(pt.credit)}`);
      });
    });
  }

  /* ── 视图 4：人物总览页 ───────────────────────────────────────────── */
  function renderPeopleIndex(root) {
    document.title = '人物与关系网｜明史·十六帝';
    root.innerHTML = `
      <div class="view-enter page-wrap wrap">
        <nav class="breadcrumb"><a href="#/">首页</a><span class="sep">/</span><span>人物与关系网</span></nav>
        <header class="page-header">
          <div class="page-kicker">Biographies & Network · 180 位关键人物</div>
          <h1 class="page-title">明代人物总览</h1>
          <p class="page-subtitle">覆盖文臣、武将、宦官、后妃、宗室、文士、外邦与民变领袖。点击任意人物可查看人物小传、与皇帝关系阶段变化与交互式关系图。</p>
        </header>

        <div class="filter-controls">
          <label>朝代
            <select id="pfEmp">
              <option value="">全部十六朝</option>
              ${D.emperors.map((e) => `<option value="${esc(e.id)}">${esc(e.templeName)}（${esc((e.eraNames || [])[0] || '')}）</option>`).join('')}
            </select>
          </label>
          <label>身份
            <select id="pfType">
              <option value="">全部身份</option>
              ${Object.entries(PERSON_TYPE_LABELS).map(([k, v]) => `<option value="${esc(k)}">${esc(v)}</option>`).join('')}
            </select>
          </label>
          <label>筛选
            <input type="search" id="pfQuery" placeholder="姓名、别名或官职…">
          </label>
          <span class="filter-count" id="pfCount"></span>
        </div>

        <div class="card-grid" id="peopleIndexGrid"></div>
      </div>
    `;

    const applyFilter = () => {
      const empId = $('pfEmp').value;
      const type = $('pfType').value;
      const q = $('pfQuery').value.trim().toLowerCase();
      const filtered = D.people.filter((p) => {
        if (empId && !(p.emperorIds || []).includes(empId)) return false;
        if (type && p.type !== type) return false;
        if (q) {
          const hay = [p.name, ...(p.aliases || []), ...(p.roles || []), p.oneLine].join(' ').toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });
      $('pfCount').textContent = `显示 ${filtered.length} / ${D.people.length} 人`;
      $('peopleIndexGrid').innerHTML = filtered.length
        ? filtered.map((p) => {
            const eras = (p.emperorIds || []).map((id) => (empMap.get(id)?.eraNames || [])[0]).filter(Boolean).join('·');
            return `
              <a class="card" href="#/person/${esc(p.id)}">
                <div class="card-head">
                  <span class="card-title">${esc(p.name)}</span>
                  <span class="card-meta">${esc(PERSON_TYPE_LABELS[p.type] || '')} · ${esc(eras)}</span>
                </div>
                <p class="card-desc">${esc(p.oneLine)}</p>
              </a>`;
          }).join('')
        : `<div class="empty-state" style="grid-column:1/-1;"><p>没有符合条件的人物。</p></div>`;
    };

    $('pfEmp').addEventListener('change', applyFilter);
    $('pfType').addEventListener('change', applyFilter);
    $('pfQuery').addEventListener('input', applyFilter);
    applyFilter();
  }

  /* ── 视图 5：人物详情页（含原生 SVG 关系图） ──────────────────────── */
  function renderPerson(root, id) {
    const p = personMap.get(id);
    if (!p) return renderNotFound(root, `未找到人物条目：${id}`);
    document.title = `${p.name}｜明史·十六帝`;

    const emps = (p.emperorIds || []).map((eid) => empMap.get(eid)).filter(Boolean);
    const pEvents = (p.eventIds || []).map((eid) => eventMap.get(eid)).filter(Boolean)
      .sort((a, b) => String(a.date?.start || '').localeCompare(String(b.date?.start || '')));
    const directRels = relAdj.get(p.id) || [];

    // 判断是否为皇帝本人档案（如 zhu-di / zhu-yunwen）
    const linkedEmpId = p.id === 'zhu-di' ? 'yongle' : (p.id === 'zhu-yunwen' ? 'jianwen' : null);

    root.innerHTML = `
      <div class="view-enter page-wrap wrap">
        <nav class="breadcrumb">
          <a href="#/">首页</a><span class="sep">/</span>
          <a href="#/people">人物</a><span class="sep">/</span>
          <span>${esc(p.name)}</span>
        </nav>

        <section class="detail-hero">
          <div class="portrait-stage">
            ${linkedEmpId && D.assets.portraits[linkedEmpId] ? `
              <div class="portrait-frame">
                <div class="portrait-image-wrap">
                  <img class="portrait-img" src="${D.assets.portraits[linkedEmpId]}" alt="${esc(p.name)}像">
                  <span class="portrait-status">关联帝王像</span>
                </div>
              </div>` : `
              <div class="no-portrait-card" aria-label="暂无存世画像">
                <div class="no-portrait-seal" aria-hidden="true">${esc(p.name.slice(0, 1))}</div>
                <div class="no-portrait-label">暂无存世可靠画像</div>
                <p class="no-portrait-note">存世文献未见可靠画像，兹录其名与生平。</p>
              </div>`}
          </div>

          <div>
            <div class="page-kicker">${esc(PERSON_TYPE_LABELS[p.type] || '人物')} · ${esc(p.born === 'unknown' ? '生年不详' : (p.born || '不详'))} — ${esc(p.died === 'unknown' ? '卒年不详' : (p.died || '不详'))}</div>
            <h1 class="page-title">${esc(p.name)}</h1>
            ${p.aliases?.length ? `<p style="margin:6px 0 0;font-family:var(--sans);font-size:13px;color:var(--ink-faint);">字号/别称：${esc(p.aliases.join('、'))}</p>` : ''}
            <p class="one-line">${esc(p.oneLine)}</p>
            <div class="tag-row">
              ${emps.map((e) => `<a class="tag vermilion" href="#/emperor/${esc(e.id)}">${esc(e.templeName)}（${esc((e.eraNames || [])[0] || '')}）</a>`).join('')}
              ${(p.roles || []).map((r) => `<span class="tag">${esc(r)}</span>`).join('')}
            </div>
          </div>
        </section>

        <div class="reading-grid">
          <div class="reading-main">
            ${p.emperorRelations?.length ? `
              <section class="content-block" id="sec-emprel">
                <h2 class="block-heading">与皇帝的关系 <small>阶段演变与互动</small></h2>
                ${p.emperorRelations.map((er) => {
                  const e = empMap.get(er.emperorId);
                  return `
                    <div class="emp-rel-card">
                      <div class="emp-rel-head">
                        <a href="#/emperor/${esc(er.emperorId)}">${e ? `${esc(e.templeName)} ${esc(e.name)}（${esc((e.eraNames || [])[0] || '')}）` : esc(er.emperorId)}</a>
                        <span class="tag">${esc(er.type || '君臣')}</span>
                      </div>
                      <p style="margin:0;font-size:15px;line-height:1.8;">${esc(er.summary)}</p>
                      ${er.phases?.length ? `
                        <div class="phase-track">
                          ${er.phases.map((ph) => `
                            <div class="phase-step">
                              <span class="phase-stage">${esc(ph.stage)}</span>
                              <p>${esc(ph.summary)}</p>
                            </div>
                          `).join('')}
                        </div>` : ''}
                    </div>`;
                }).join('')}
              </section>` : ''}

            <section class="content-block" id="sec-bio">
              <h2 class="block-heading">人物小传</h2>
              <div class="prose">${(p.biography || []).map((para) => `<p>${esc(para)}</p>`).join('')}</div>
            </section>

            ${p.assessment?.length ? `
              <section class="content-block" id="sec-assess">
                <h2 class="block-heading">历史评价与辨析</h2>
                <div class="prose">${p.assessment.map((para) => `<p>${esc(para)}</p>`).join('')}</div>
              </section>` : ''}

            <section class="content-block" id="sec-graph">
              <h2 class="block-heading">人物关系网 <small>${directRels.length} 条直接关系</small></h2>
              ${directRels.length ? `
                <div class="graph-box">
                  <div class="graph-toolbar">
                    <span>点击节点跳转详情 · 点击连线查看史料说明 · 虚线表示存疑关系</span>
                    <button type="button" class="tab-btn" id="graphExpandBtn" style="display:none;">展开二跳邻居</button>
                  </div>
                  <div class="graph-svg-wrap" id="personGraphWrap"></div>
                  <div class="graph-detail" id="personGraphDetail">提示：点击任意连线可在此查看该段关系的详细说明。</div>
                </div>
                <h3 class="sub-heading">关系明细</h3>
                <ul class="rel-list">
                  ${directRels.map((r) => {
                    const peerId = r.from === p.id ? r.to : r.from;
                    return `
                      <li>
                        <span class="rel-type">${esc(r.type)}${r.certainty === 'disputed' ? '（存疑）' : ''}</span>
                        <span class="rel-peer"><a href="${entityHref(peerId)}">${esc(entityLabel(peerId))}</a></span>
                        <span class="rel-note">${esc(r.note)}</span>
                      </li>`;
                  }).join('')}
                </ul>` : `<p style="color:var(--ink-faint);">暂未登记独立关系边。</p>`}
            </section>

            ${pEvents.length ? `
              <section class="content-block" id="sec-events">
                <h2 class="block-heading">参与事件 <small>${pEvents.length} 件</small></h2>
                <div class="v-timeline">
                  ${pEvents.map((ev) => `
                    <article class="v-timeline-item">
                      <a class="item-link" href="#/event/${esc(ev.id)}">
                        <div class="v-date"><span>${esc(formatDatePrecision(ev.date))}</span></div>
                        <h3 class="v-title">${esc(ev.title)}</h3>
                        <p class="v-summary">${esc(ev.summary)}</p>
                      </a>
                    </article>
                  `).join('')}
                </div>
              </section>` : ''}

            ${renderSourcesSection(p.sourceIds, 'person', p.id)}
          </div>

          <aside class="reading-aside">
            <div class="aside-box">
              <h3>人物档案</h3>
              <dl class="fact-dl">
                <dt>姓名</dt><dd>${esc(p.name)}</dd>
                <dt>身份</dt><dd>${esc(PERSON_TYPE_LABELS[p.type] || p.type)}</dd>
                <dt>生卒</dt><dd>${esc(p.born === 'unknown' ? '不详' : (p.born || '不详'))} — ${esc(p.died === 'unknown' ? '不详' : (p.died || '不详'))}</dd>
                <dt>重要度</dt><dd>${'★'.repeat(p.importance || 3)}${'☆'.repeat(5 - (p.importance || 3))}</dd>
                <dt>人物关系</dt><dd>${directRels.length} 条</dd>
                <dt>参与事件</dt><dd>${pEvents.length} 件</dd>
              </dl>
            </div>
            ${linkedEmpId ? `
              <div class="aside-box">
                <h3>对应皇帝页</h3>
                <a class="cta" href="#/emperor/${esc(linkedEmpId)}" style="width:100%;justify-content:space-between;">前往皇帝本纪页 <span>→</span></a>
              </div>` : ''}
          </aside>
        </div>
      </div>
    `;

    if (directRels.length) {
      buildPersonGraph(p.id, false);
    }
  }

  /* 原生 SVG 人物关系图（自适应牌匾节点 + 扇区分层 + 碰撞消除 + 药丸标签，无重叠无截断） */
  function buildPersonGraph(centerId, expanded) {
    const wrap = $('personGraphWrap');
    const detail = $('personGraphDetail');
    const expandBtn = $('graphExpandBtn');
    if (!wrap) return;

    const directRels = relAdj.get(centerId) || [];
    const oneHopIds = [...new Set(directRels.map((r) => (r.from === centerId ? r.to : r.from)))];

    // 收集二跳候选：按父一跳节点分组，优先均匀覆盖各一跳节点，避免全挤在单节点上
    const twoHopByParent = new Map();
    const seenTwoHop = new Set([centerId, ...oneHopIds]);
    for (const nid of oneHopIds) {
      const list = [];
      for (const r of (relAdj.get(nid) || [])) {
        const other = r.from === nid ? r.to : r.from;
        if (!seenTwoHop.has(other)) {
          seenTwoHop.add(other);
          list.push({ id: other, via: nid, rel: r });
        }
      }
      if (list.length) twoHopByParent.set(nid, list);
    }

    // 轮询选取最多 8 个二跳节点（每个父节点最多 4 个）
    const twoHopCandidates = [];
    const perParentCap = new Map();
    let round = 0;
    while (twoHopCandidates.length < 8) {
      let added = false;
      for (const [pid, list] of twoHopByParent.entries()) {
        const cnt = perParentCap.get(pid) || 0;
        if (round < list.length && cnt < 4 && twoHopCandidates.length < 8) {
          twoHopCandidates.push(list[round]);
          perParentCap.set(pid, cnt + 1);
          added = true;
        }
      }
      if (!added) break;
      round++;
    }

    const canExpand = oneHopIds.length > 11 || twoHopCandidates.length > 0;
    if (canExpand) {
      expandBtn.style.display = 'inline-block';
      expandBtn.textContent = expanded ? '收起外围关系' : '展开更多关系';
      expandBtn.onclick = () => buildPersonGraph(centerId, !expanded);
    } else {
      expandBtn.style.display = 'none';
    }

    const maxOneHop = expanded ? Math.min(oneHopIds.length, 16) : Math.min(oneHopIds.length, 11);
    const shownOneHop = oneHopIds.slice(0, maxOneHop);
    const shownOneHopSet = new Set(shownOneHop);
    const shownTwoHop = expanded
      ? twoHopCandidates.filter((item) => shownOneHopSet.has(item.via))
      : [];

    // 构造节点元数据（永不截断文字，精确估算牌匾宽高）
    const makeNodeMeta = (nid, hop) => {
      const isEmp = empMap.has(nid) && !personMap.has(nid);
      let mainText = '';
      let subText = '';
      if (isEmp) {
        const e = empMap.get(nid);
        mainText = e.name || nid;
        subText = splitTemple(e.templeName)[0];
      } else if (personMap.has(nid)) {
        mainText = personMap.get(nid).name;
      } else {
        mainText = nid;
      }
      const isCenter = hop === 0;
      const charW = (s) => [...s].reduce((acc, ch) => acc + (ch.charCodeAt(0) > 255 ? 14 : 8), 0);
      const textW = Math.max(charW(mainText), subText ? charW(subText) * 0.78 : 0);
      const w = Math.max(isCenter ? 90 : 72, Math.ceil(textW) + 28);
      const h = subText ? 44 : (isCenter ? 38 : 32);
      return { id: nid, hop, isEmp, mainText, subText, w, h, x: 0, y: 0 };
    };

    const nodes = new Map();
    nodes.set(centerId, makeNodeMeta(centerId, 0));
    shownOneHop.forEach((nid) => nodes.set(nid, makeNodeMeta(nid, 1)));
    shownTwoHop.forEach((item) => nodes.set(item.id, makeNodeMeta(item.id, 2)));

    // 计算每个一跳节点的二跳子节点，按子节点数分配角度权重
    const childrenMap = new Map(shownOneHop.map((nid) => [nid, []]));
    for (const item of shownTwoHop) {
      if (childrenMap.has(item.via)) childrenMap.get(item.via).push(item.id);
    }

    const totalWeight = shownOneHop.reduce(
      (sum, nid) => sum + 1 + (childrenMap.get(nid)?.length || 0) * 0.65,
      0
    );

    const n1 = shownOneHop.length;
    const rx1 = Math.max(175, Math.min(265, 130 + n1 * 12));
    const ry1 = Math.max(125, Math.min(200, 96 + n1 * 9));

    let curAng = -Math.PI / 2;
    const oneHopAngles = new Map();
    for (const nid of shownOneHop) {
      const kids = childrenMap.get(nid) || [];
      const weight = 1 + kids.length * 0.65;
      const span = (Math.PI * 2 * weight) / (totalWeight || 1);
      const midAng = curAng + span / 2;
      curAng += span;
      oneHopAngles.set(nid, { mid: midAng, span });

      const nd = nodes.get(nid);
      nd.x = rx1 * Math.cos(midAng);
      nd.y = ry1 * Math.sin(midAng);

      // 二跳节点严格排在所属一跳节点的外侧扇区，绝不穿越中心
      if (kids.length) {
        const fan = Math.min(Math.max(span * 0.85, 0.55), Math.PI * 0.78);
        const dist2 = 135;
        kids.forEach((cid, idx) => {
          const offset = kids.length === 1 ? 0 : ((idx / (kids.length - 1)) - 0.5) * fan;
          const ang = midAng + offset;
          const cnd = nodes.get(cid);
          cnd.x = nd.x + dist2 * Math.cos(ang);
          cnd.y = nd.y + dist2 * Math.sin(ang);
        });
      }
    }

    // 确定性矩形包围盒碰撞消除（60 轮）
    const nodeList = [...nodes.values()];
    const padX = 24;
    const padY = 20;
    for (let iter = 0; iter < 60; iter++) {
      let moved = false;
      for (let i = 0; i < nodeList.length; i++) {
        for (let j = i + 1; j < nodeList.length; j++) {
          const a = nodeList[i];
          const b = nodeList[j];
          const minDx = (a.w + b.w) / 2 + padX;
          const minDy = (a.h + b.h) / 2 + padY;
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const ox = minDx - Math.abs(dx);
          const oy = minDy - Math.abs(dy);
          if (ox > 0 && oy > 0) {
            moved = true;
            // 沿重叠更小的一轴推开
            let pushX = 0;
            let pushY = 0;
            if (ox < oy) {
              pushX = (dx >= 0 ? 1 : -1) * (ox + 2);
            } else {
              pushY = (dy >= 0 ? 1 : -1) * (oy + 2);
            }
            if (a.hop === 0) {
              b.x += pushX;
              b.y += pushY;
            } else if (b.hop === 0) {
              a.x -= pushX;
              a.y -= pushY;
            } else if (a.hop < b.hop) {
              a.x -= pushX * 0.25;
              a.y -= pushY * 0.25;
              b.x += pushX * 0.75;
              b.y += pushY * 0.75;
            } else if (b.hop < a.hop) {
              a.x -= pushX * 0.75;
              a.y -= pushY * 0.75;
              b.x += pushX * 0.25;
              b.y += pushY * 0.25;
            } else {
              a.x -= pushX * 0.5;
              a.y -= pushY * 0.5;
              b.x += pushX * 0.5;
              b.y += pushY * 0.5;
            }
          }
        }
      }
      if (!moved) break;
    }

    // 整理需要绘制的边（去重并行边编号，用于曲率错开）
    const edges = [];
    const pairCount = new Map();
    const addEdge = (a, b, rel, isTwoHop) => {
      const pk = [a, b].sort().join('||');
      const seq = pairCount.get(pk) || 0;
      pairCount.set(pk, seq + 1);
      edges.push({ a, b, rel, isTwoHop, pk, seq });
    };
    for (const r of directRels) {
      const peer = r.from === centerId ? r.to : r.from;
      if (nodes.has(peer)) addEdge(centerId, peer, r, false);
    }
    for (const item of shownTwoHop) {
      if (nodes.has(item.via) && nodes.has(item.id)) {
        addEdge(item.via, item.id, item.rel, true);
      }
    }

    // 计算每条边的贝塞尔路径与药丸标签初始位置
    const edgeRender = edges.map((e, idx) => {
      const na = nodes.get(e.a);
      const nb = nodes.get(e.b);
      const total = pairCount.get(e.pk) || 1;
      const dx = nb.x - na.x;
      const dy = nb.y - na.y;
      const dist = Math.hypot(dx, dy) || 1;
      const nx = -dy / dist;
      const ny = dx / dist;
      const curveOffset = total > 1 ? ((e.seq - (total - 1) / 2) * 34) : 0;
      const cpx = (na.x + nb.x) / 2 + nx * curveOffset;
      const cpy = (na.y + nb.y) / 2 + ny * curveOffset;
      const t = e.isTwoHop ? 0.56 : 0.5;
      const lx = (1 - t) * (1 - t) * na.x + 2 * (1 - t) * t * cpx + t * t * nb.x;
      const ly = (1 - t) * (1 - t) * na.y + 2 * (1 - t) * t * cpy + t * t * nb.y;
      const lbl = e.rel.type || '';
      const lw = Math.max(30, [...lbl].length * 11 + 12);
      const lh = 17;
      return { ...e, idx, na, nb, cpx, cpy, lx, ly, lbl, lw, lh };
    });

    // 标签间防重叠 + 避开节点包围盒（25 轮）
    for (let iter = 0; iter < 25; iter++) {
      let moved = false;
      for (let i = 0; i < edgeRender.length; i++) {
        const a = edgeRender[i];
        // 避开其他标签
        for (let j = i + 1; j < edgeRender.length; j++) {
          const b = edgeRender[j];
          const ox = (a.lw + b.lw) / 2 + 6 - Math.abs(b.lx - a.lx);
          const oy = (a.lh + b.lh) / 2 + 4 - Math.abs(b.ly - a.ly);
          if (ox > 0 && oy > 0) {
            moved = true;
            if (oy <= ox) {
              const s = b.ly >= a.ly ? 1 : -1;
              a.ly -= s * (oy / 2 + 1);
              b.ly += s * (oy / 2 + 1);
            } else {
              const s = b.lx >= a.lx ? 1 : -1;
              a.lx -= s * (ox / 2 + 1);
              b.lx += s * (ox / 2 + 1);
            }
          }
        }
        // 避开任意节点矩形
        for (const nd of nodeList) {
          const ox = (a.lw + nd.w) / 2 + 4 - Math.abs(a.lx - nd.x);
          const oy = (a.lh + nd.h) / 2 + 4 - Math.abs(a.ly - nd.y);
          if (ox > 0 && oy > 0) {
            moved = true;
            if (oy <= ox) {
              a.ly += (a.ly >= nd.y ? 1 : -1) * (oy + 1);
            } else {
              a.lx += (a.lx >= nd.x ? 1 : -1) * (ox + 1);
            }
          }
        }
      }
      if (!moved) break;
    }

    // 自适应计算 viewBox，确保 0 裁剪
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const nd of nodeList) {
      minX = Math.min(minX, nd.x - nd.w / 2);
      maxX = Math.max(maxX, nd.x + nd.w / 2);
      minY = Math.min(minY, nd.y - nd.h / 2);
      maxY = Math.max(maxY, nd.y + nd.h / 2);
    }
    for (const er of edgeRender) {
      minX = Math.min(minX, er.lx - er.lw / 2);
      maxX = Math.max(maxX, er.lx + er.lw / 2);
      minY = Math.min(minY, er.ly - er.lh / 2);
      maxY = Math.max(maxY, er.ly + er.lh / 2);
    }
    const margin = 32;
    const vbX = Math.floor(minX - margin);
    const vbY = Math.floor(minY - margin);
    const vbW = Math.max(660, Math.ceil(maxX - minX + margin * 2));
    const vbH = Math.max(360, Math.ceil(maxY - minY + margin * 2));
    // 如果实际内容小于最小宽高，居中对齐
    const extraX = Math.max(0, (vbW - (maxX - minX + margin * 2)) / 2);
    const extraY = Math.max(0, (vbH - (maxY - minY + margin * 2)) / 2);

    const edgesSvg = edgeRender.map((er) => {
      const d = `M ${er.na.x.toFixed(1)} ${er.na.y.toFixed(1)} Q ${er.cpx.toFixed(1)} ${er.cpy.toFixed(1)} ${er.nb.x.toFixed(1)} ${er.nb.y.toFixed(1)}`;
      const cls = [
        'graph-edge',
        er.isTwoHop ? 'two-hop' : '',
        HOSTILE_REL_TYPES.has(er.rel.type) ? 'hostile' : '',
        er.rel.certainty === 'disputed' ? 'disputed' : '',
      ].filter(Boolean).join(' ');
      return `
        <g class="graph-edge-group" data-edge="${er.idx}" tabindex="0" role="button" aria-label="${esc(entityLabel(er.a))}与${esc(entityLabel(er.b))}：${esc(er.rel.type)}">
          <path class="graph-edge-hit" d="${d}"/>
          <path class="${cls}" d="${d}"/>
          <rect class="graph-edge-pill" x="${(er.lx - er.lw / 2).toFixed(1)}" y="${(er.ly - er.lh / 2).toFixed(1)}" width="${er.lw}" height="${er.lh}" rx="3"/>
          <text class="graph-edge-label" x="${er.lx.toFixed(1)}" y="${er.ly.toFixed(1)}">${esc(er.lbl)}</text>
        </g>`;
    }).join('');

    const nodesSvg = nodeList.map((nd) => {
      const cls = [
        'graph-node',
        nd.hop === 0 ? 'center' : (nd.hop === 2 ? 'two-hop' : ''),
        nd.isEmp ? 'emperor' : '',
      ].filter(Boolean).join(' ');
      const rx = (nd.x - nd.w / 2).toFixed(1);
      const ry = (nd.y - nd.h / 2).toFixed(1);
      const textSvg = nd.subText
        ? `<text class="node-sub" x="${nd.x.toFixed(1)}" y="${(nd.y - 9).toFixed(1)}">${esc(nd.subText)}</text>
           <text x="${nd.x.toFixed(1)}" y="${(nd.y + 8).toFixed(1)}">${esc(nd.mainText)}</text>`
        : `<text x="${nd.x.toFixed(1)}" y="${nd.y.toFixed(1)}">${esc(nd.mainText)}</text>`;
      return `
        <g class="${cls}" data-node="${esc(nd.id)}" tabindex="0" role="link" aria-label="前往 ${esc(entityLabel(nd.id))}">
          <rect x="${rx}" y="${ry}" width="${nd.w}" height="${nd.h}" rx="4"/>
          ${textSvg}
        </g>`;
    }).join('');

    wrap.innerHTML = `<svg class="graph-svg" viewBox="${(vbX - extraX).toFixed(0)} ${(vbY - extraY).toFixed(0)} ${vbW} ${vbH}" role="img" aria-label="${esc(entityLabel(centerId))}人物关系图">${edgesSvg}${nodesSvg}</svg>`;

    const showEdgeDetail = (idx, el) => {
      wrap.querySelectorAll('.graph-edge-group').forEach((l) => l.classList.remove('selected'));
      el.classList.add('selected');
      const e = edges[idx];
      detail.innerHTML = `<strong>${esc(entityLabel(e.a))} — ${esc(entityLabel(e.b))}</strong>（${esc(e.rel.type)}${e.rel.certainty === 'disputed' ? ' · 存疑' : ''}）：${esc(e.rel.note)}`;
    };

    wrap.querySelectorAll('.graph-edge-group').forEach((el) => {
      const idx = Number(el.dataset.edge);
      el.addEventListener('click', () => showEdgeDetail(idx, el));
      el.addEventListener('keydown', (ev) => {
        if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); showEdgeDetail(idx, el); }
      });
    });

    wrap.querySelectorAll('.graph-node').forEach((g) => {
      const nid = g.dataset.node;
      if (nid === centerId) return;
      const nav = () => { location.hash = entityHref(nid); };
      g.addEventListener('click', nav);
      g.addEventListener('keydown', (ev) => {
        if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); nav(); }
      });
    });
  }

  /* ── 视图 6：全局年表 ─────────────────────────────────────────────── */
  function renderTimeline(root) {
    document.title = '全局年表｜明史·十六帝';
    root.innerHTML = `
      <div class="view-enter page-wrap wrap">
        <nav class="breadcrumb"><a href="#/">首页</a><span class="sep">/</span><span>全局年表</span></nav>
        <header class="page-header">
          <div class="page-kicker">Chronicle · 1368—1644</div>
          <h1 class="page-title">明代大事年表</h1>
          <p class="page-subtitle">收录 ${sortedEvents.length} 个重要历史事件，按时间先后排序；日期精度不足者标注“月份不详”。</p>
        </header>

        <div class="filter-controls">
          <label>皇帝
            <select id="tfEmp">
              <option value="">全部十六朝</option>
              ${D.emperors.map((e) => `<option value="${esc(e.id)}">${esc(e.templeName)}（${esc((e.eraNames || [])[0] || '')}）</option>`).join('')}
            </select>
          </label>
          <label>类型
            <select id="tfCat">
              <option value="">全部类型</option>
              ${Object.entries(EVENT_CAT_LABELS).map(([k, v]) => `<option value="${esc(k)}">${esc(v)}</option>`).join('')}
            </select>
          </label>
          <label>
            <input type="checkbox" id="tfDisputed"> 仅看争议/异说事件
          </label>
          <label>关键词
            <input type="search" id="tfQuery" placeholder="事件名、地点或摘要…">
          </label>
          <span class="filter-count" id="tfCount"></span>
        </div>

        <div class="v-timeline" id="globalTimelineList"></div>
      </div>
    `;

    const apply = () => {
      const empId = $('tfEmp').value;
      const cat = $('tfCat').value;
      const onlyDisputed = $('tfDisputed').checked;
      const q = $('tfQuery').value.trim().toLowerCase();

      const list = sortedEvents.filter((ev) => {
        if (empId && !(ev.emperorIds || []).includes(empId)) return false;
        if (cat && ev.category !== cat) return false;
        if (onlyDisputed && ev.certainty !== 'disputed' && !(ev.disputes?.length)) return false;
        if (q) {
          const hay = [ev.title, ev.summary, ev.location, ev.date?.display].join(' ').toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });

      $('tfCount').textContent = `显示 ${list.length} / ${sortedEvents.length} 件`;
      $('globalTimelineList').innerHTML = list.length
        ? list.map((ev) => {
            const empNames = (ev.emperorIds || []).map((id) => empMap.get(id)?.templeName).filter(Boolean).join(' / ');
            const keyPeople = (ev.people || []).slice(0, 4).map((p) => entityLabel(p.id)).join('、');
            return `
              <article class="v-timeline-item">
                <a class="item-link" href="#/event/${esc(ev.id)}">
                  <div class="v-date">
                    <span>${esc(formatDatePrecision(ev.date))}</span>
                    <span class="tag">${esc(empNames)}</span>
                    <span class="tag">${esc(EVENT_CAT_LABELS[ev.category] || ev.category)}</span>
                    ${(ev.certainty === 'disputed' || ev.disputes?.length) ? '<span class="tag vermilion">含异说</span>' : ''}
                  </div>
                  <h3 class="v-title">${esc(ev.title)}</h3>
                  <p class="v-summary">${esc(ev.summary)}</p>
                  ${keyPeople ? `<div style="margin-top:6px;font-family:var(--sans);font-size:12px;color:var(--ink-faint);">主要人物：${esc(keyPeople)}</div>` : ''}
                </a>
              </article>`;
          }).join('')
        : `<div class="empty-state"><p>没有符合筛选条件的事件。</p></div>`;
    };

    $('tfEmp').addEventListener('change', apply);
    $('tfCat').addEventListener('change', apply);
    $('tfDisputed').addEventListener('change', apply);
    $('tfQuery').addEventListener('input', apply);
    apply();
  }

  /* ── 视图 7：疆域地图与古画图录 ───────────────────────────────────── */
  function renderMaps(root) {
    document.title = '疆域地图与古画｜明史·十六帝';
    const schematics = D.maps.filter((m) => (m.places || []).some((pl) => typeof pl.x === 'number'));
    const historicalMaps = D.maps.filter((m) => !(m.places || []).some((pl) => typeof pl.x === 'number'));

    root.innerHTML = `
      <div class="view-enter page-wrap wrap">
        <nav class="breadcrumb"><a href="#/">首页</a><span class="sep">/</span><span>疆域地图与古画</span></nav>
        <header class="page-header">
          <div class="page-kicker">Historical Geography & Scrolls · 9 幅地图 + 3 幅古画</div>
          <h1 class="page-title">疆域示意、历史舆图与馆藏古画</h1>
          <p class="page-subtitle">疆域控制是动态的，专题示意图仅标示相对方位与历史脉络，不把现代国界套到古代。点击图上坐标点或下方地点列表可直达关联事件与人物。</p>
        </header>

        <section class="content-block">
          <h2 class="block-heading">一、明代专题示意图（交互式） <small>${schematics.length} 幅 · 示意坐标</small></h2>
          <div class="tab-bar" id="schematicTabs" role="tablist">
            ${schematics.map((m, i) => `<button type="button" class="tab-btn ${i === 0 ? 'active' : ''}" data-map="${esc(m.id)}">${esc(m.title)}</button>`).join('')}
          </div>
          <div class="map-stage" id="schematicStage"></div>
        </section>

        <section class="content-block">
          <h2 class="block-heading">二、古地图与都城复原图录 <small>${historicalMaps.length} 幅 · 点击放大</small></h2>
          <div class="painting-strip">
            ${historicalMaps.map((m) => `
              <article class="painting-card">
                <button type="button" class="painting-thumb" style="height:200px;" data-lb-map="${esc(m.id)}">
                  <img src="${D.assets.maps[m.id]}" alt="${esc(m.title)}" loading="lazy" decoding="async">
                </button>
                <h3>${esc(m.title)}</h3>
                <p>${esc(m.description)}</p>
                <div class="meta">${esc(m.period)} · ${esc(cleanCredit(m.credit))}</div>
              </article>
            `).join('')}
          </div>
        </section>

        <section class="content-block">
          <h2 class="block-heading">三、明代馆藏古画图录 <small>${D.paintings.length} 幅 · 点击放大</small></h2>
          <div class="painting-strip">
            ${D.paintings.map((pt) => `
              <article class="painting-card">
                <button type="button" class="painting-thumb" style="height:180px;" data-lb-painting="${esc(pt.id)}">
                  <img src="${D.assets.paintings[pt.id]}" alt="${esc(pt.title)}" loading="lazy" decoding="async">
                </button>
                <h3>${esc(pt.title)}</h3>
                <p>${esc(pt.description)}</p>
                <div class="meta">${esc(pt.period)} · ${esc(cleanCredit(pt.credit))}</div>
              </article>
            `).join('')}
          </div>
        </section>
      </div>
    `;

    const renderSchematic = (mapId) => {
      const m = mapMap.get(mapId);
      if (!m) return;
      const places = m.places || [];
      // 智能分配相邻标点的文字签牌方向（top / bottom / left / right），防文字互压
      const pinOffsets = {
        top: [0, -5.2],
        bottom: [0, 5.2],
        left: [-6.5, 0],
        right: [6.5, 0],
      };
      const placedBoxes = [];
      const pinDirs = places.map((pl) => {
        if (typeof pl.x !== 'number') return 'top';
        const w = Math.max(4.5, [...pl.name].length * 2.1 + 1.8);
        const h = 4.2;
        const candidates = ['top', 'bottom', 'right', 'left'];
        let bestDir = 'top';
        let bestScore = Infinity;
        for (const dir of candidates) {
          const [ox, oy] = pinOffsets[dir];
          const cx = pl.x + ox;
          const cy = pl.y + oy;
          let penalty = 0;
          // 边界惩罚
          if (cx - w / 2 < 2 || cx + w / 2 > 98 || cy - h / 2 < 3 || cy + h / 2 > 96) penalty += 50;
          // 与其他标点锚点及已放置签牌的碰撞惩罚
          for (const other of places) {
            if (other === pl || typeof other.x !== 'number') continue;
            if (Math.abs(cx - other.x) < w / 2 + 1.5 && Math.abs(cy - other.y) < h / 2 + 1.5) penalty += 20;
          }
          for (const box of placedBoxes) {
            const ovX = (w + box.w) / 2 + 0.8 - Math.abs(cx - box.cx);
            const ovY = (h + box.h) / 2 + 0.6 - Math.abs(cy - box.cy);
            if (ovX > 0 && ovY > 0) penalty += ovX * ovY + 10;
          }
          if (penalty < bestScore) {
            bestScore = penalty;
            bestDir = dir;
          }
        }
        const [ox, oy] = pinOffsets[bestDir];
        placedBoxes.push({ cx: pl.x + ox, cy: pl.y + oy, w, h });
        return bestDir;
      });

      $('schematicStage').innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:baseline;flex-wrap:wrap;gap:10px;margin-bottom:12px;">
          <h3 style="margin:0;font-size:20px;">${esc(m.title)} <span class="tag gold">${esc(m.period)}</span></h3>
          <span style="font-family:var(--sans);font-size:12px;color:var(--ink-faint);">${esc(cleanCredit(m.credit))}</span>
        </div>
        <p style="margin:0 0 14px;font-size:14px;color:var(--ink-soft);">${esc(m.description)}</p>
        <div class="map-canvas">
          <img src="${D.assets.maps[m.id]}" alt="${esc(m.title)}">
          ${places.map((pl, idx) =>
            typeof pl.x === 'number'
              ? `<button type="button" class="map-pin pos-${pinDirs[idx]} ${idx === 0 ? 'active' : ''}" data-pidx="${idx}" style="left:${pl.x}%;top:${pl.y}%;" aria-label="${esc(pl.name)}"><span class="map-pin-label">${esc(pl.name)}</span></button>`
              : ''
          ).join('')}
        </div>
        <div class="map-place-detail" id="mapPlaceDetail"></div>
        <div class="map-place-list" id="mapPlaceList">
          ${places.map((pl, idx) => `
            <button type="button" class="map-place-btn ${idx === 0 ? 'active' : ''}" data-pidx="${idx}">
              <strong>${esc(pl.name)}</strong>
              <span>${esc(pl.note || '')}</span>
            </button>
          `).join('')}
        </div>
      `;

      const selectPlace = (idx) => {
        const pl = places[idx];
        if (!pl) return;
        $('schematicStage').querySelectorAll('[data-pidx]').forEach((b) =>
          b.classList.toggle('active', Number(b.dataset.pidx) === idx)
        );
        const evLinks = (pl.eventIds || []).map((id) => eventMap.get(id)).filter(Boolean)
          .map((e) => `<a class="tag vermilion" href="#/event/${esc(e.id)}">事件：${esc(e.title)}</a>`).join('');
        const pLinks = (pl.personIds || []).map((id) =>
          `<a class="tag gold" href="${entityHref(id)}">人物：${esc(entityLabel(id))}</a>`
        ).join('');
        $('mapPlaceDetail').innerHTML = `
          <div style="font-size:16px;font-weight:600;margin-bottom:6px;">${esc(pl.name)}</div>
          <p style="margin:0;font-size:14px;color:var(--ink-soft);">${esc(pl.note || '')}</p>
          ${(evLinks || pLinks) ? `<div class="tag-row" style="margin-top:10px;">${evLinks}${pLinks}</div>` : ''}
        `;
      };

      $('schematicStage').addEventListener('click', (ev) => {
        const btn = ev.target.closest('[data-pidx]');
        if (btn) selectPlace(Number(btn.dataset.pidx));
      });
      if (places.length) selectPlace(0);
    };

    $('schematicTabs').addEventListener('click', (ev) => {
      const btn = ev.target.closest('button[data-map]');
      if (!btn) return;
      $('schematicTabs').querySelectorAll('button').forEach((b) => b.classList.toggle('active', b === btn));
      renderSchematic(btn.dataset.map);
    });
    if (schematics.length) renderSchematic(schematics[0].id);

    root.querySelectorAll('[data-lb-map]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const m = mapMap.get(btn.dataset.lbMap);
        if (m) openLightbox(D.assets.maps[m.id], m.title, `${m.description} ｜ ${cleanCredit(m.credit)}`);
      });
    });
    root.querySelectorAll('[data-lb-painting]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const pt = paintingMap.get(btn.dataset.lbPainting);
        if (pt) openLightbox(D.assets.paintings[pt.id], pt.title, `${pt.description} ｜ ${cleanCredit(pt.credit)}`);
      });
    });
  }

  /* ── 视图 8：名词与制度 ───────────────────────────────────────────── */
  function renderGlossary(root, focusId) {
    document.title = '制度与名词｜明史·十六帝';
    const categories = [...new Set(D.glossary.map((g) => g.category))];

    root.innerHTML = `
      <div class="view-enter page-wrap wrap">
        <nav class="breadcrumb"><a href="#/">首页</a><span class="sep">/</span><span>制度与名词</span></nav>
        <header class="page-header">
          <div class="page-kicker">Institutions & Terms · ${D.glossary.length} 条</div>
          <h1 class="page-title">明代制度与名词注释</h1>
          <p class="page-subtitle">据《明史》职官、选举、食货、兵、刑法、地理诸志整理，涵盖中枢、军事、财政、选官与对外制度。</p>
        </header>

        <div class="filter-controls">
          <div class="filter-bar" id="glCatBar" style="margin-bottom:0;">
            <button type="button" class="filter-chip active" data-cat="">全部（${D.glossary.length}）</button>
            ${categories.map((c) => `<button type="button" class="filter-chip" data-cat="${esc(c)}">${esc(c)}</button>`).join('')}
          </div>
          <input type="search" id="glQuery" placeholder="检索名词或定义…" style="margin-left:auto;">
        </div>

        <div id="glossaryList"></div>
      </div>
    `;

    let activeCat = '';
    const renderList = () => {
      const q = $('glQuery').value.trim().toLowerCase();
      const items = D.glossary.filter((g) => {
        if (activeCat && g.category !== activeCat) return false;
        if (q) {
          const hay = [g.term, ...(g.aliases || []), g.definition, g.context, g.evolution].join(' ').toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });
      $('glossaryList').innerHTML = items.map((g) => {
        const evLinks = (g.relatedEventIds || []).map((id) => eventMap.get(id)).filter(Boolean)
          .map((e) => `<a class="tag vermilion" href="#/event/${esc(e.id)}">${esc(e.title)}</a>`).join('');
        const pLinks = (g.relatedPersonIds || []).map((id) =>
          `<a class="tag" href="${entityHref(id)}">${esc(entityLabel(id))}</a>`
        ).join('');
        const cites = (g.sourceIds || []).map((id) => sourceMap.get(id)?.citation).filter(Boolean).join('；');
        return `
          <article class="glossary-card ${g.id === focusId ? 'highlight' : ''}" id="gl-${esc(g.id)}">
            <div style="display:flex;align-items:baseline;justify-content:space-between;flex-wrap:wrap;gap:8px;margin-bottom:8px;">
              <h2 style="margin:0;font-size:22px;">${esc(g.term)}${g.aliases?.length ? ` <small style="font-size:13px;color:var(--ink-faint);font-weight:400;">（亦称：${esc(g.aliases.join('、'))}）</small>` : ''}</h2>
              <span class="tag gold">${esc(g.category)}</span>
            </div>
            <p style="margin:0 0 10px;"><strong>定义：</strong>${esc(g.definition)}</p>
            ${g.context ? `<p style="margin:0 0 10px;font-size:15px;color:var(--ink-soft);"><strong>出现背景：</strong>${esc(g.context)}</p>` : ''}
            ${g.evolution ? `<p style="margin:0 0 10px;font-size:15px;color:var(--ink-soft);"><strong>制度演变：</strong>${esc(g.evolution)}</p>` : ''}
            ${(evLinks || pLinks) ? `<div class="tag-row">${evLinks}${pLinks}</div>` : ''}
            ${cites ? `<div style="margin-top:10px;font-family:var(--sans);font-size:12px;color:var(--ink-faint);">出处：${esc(cites)}</div>` : ''}
          </article>`;
      }).join('') || `<div class="empty-state"><p>没有匹配的名词条目。</p></div>`;
    };

    $('glCatBar').addEventListener('click', (ev) => {
      const btn = ev.target.closest('button[data-cat]');
      if (!btn) return;
      activeCat = btn.dataset.cat;
      $('glCatBar').querySelectorAll('button').forEach((b) => b.classList.toggle('active', b === btn));
      renderList();
    });
    $('glQuery').addEventListener('input', renderList);
    renderList();

    if (focusId) {
      const target = $(`gl-${focusId}`);
      if (target) target.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'center' });
    }
  }

  /* ── 视图 9：史料与参考 ───────────────────────────────────────────── */
  function renderSourcesPage(root) {
    document.title = '史料与参考｜明史·十六帝';
    root.innerHTML = `
      <div class="view-enter page-wrap wrap">
        <nav class="breadcrumb"><a href="#/">首页</a><span class="sep">/</span><span>史料与参考</span></nav>
        <header class="page-header">
          <div class="page-kicker">Sources & Bibliography · ${D.sources.length} 条史料 · ${D.passages.length} 段原文摘录</div>
          <h1 class="page-title">史料分级、书目与图像许可</h1>
          <p class="page-subtitle">以正史、政书、现代学术研究与博物馆馆藏为据，原文摘录均据《明史》底本繁体照录。</p>
        </header>

        <section class="content-block">
          <h2 class="block-heading">一、史料分级与采信原则</h2>
          <div class="card-grid">
            <div class="aside-box"><h3>A 级 · 官修正史与政书</h3><p style="margin:0;font-size:14px;">《明史》《明实录》《大明律》《皇明祖训》等，作为史实骨架；同时留意清修《明史》的立场与回护。</p></div>
            <div class="aside-box"><h3>B/C 级 · 私修史书与现代学术</h3><p style="margin:0;font-size:14px;">《明通鉴》《国榷》及孟森、吴晗、黄仁宇、樊树志等现代研究，用于交叉核对与辨析异说。</p></div>
            <div class="aside-box"><h3>D 级 · 博物馆与历史图像</h3><p style="margin:0;font-size:14px;">南薰殿系统帝王像、故宫及国博馆藏古画与历史舆图，均核验藏处与公有领域或合规授权。</p></div>
          </div>
        </section>

        <section class="content-block">
          <h2 class="block-heading">二、参考书目与来源总录 <small>点击含摘录的卷次可展开原文</small></h2>
          <div class="filter-controls">
            <label>层级
              <select id="sfTier">
                <option value="">全部层级</option>
                ${Object.entries(SOURCE_TIER_LABELS).map(([k, v]) => `<option value="${esc(k)}">${esc(v)}</option>`).join('')}
              </select>
            </label>
            <label>关键词
              <input type="search" id="sfQuery" placeholder="书名、卷次或说明…">
            </label>
            <span class="filter-count" id="sfCount"></span>
          </div>
          <ul class="source-list" id="allSourcesList"></ul>
        </section>

        <section class="content-block">
          <h2 class="block-heading">三、阅读说明</h2>
          <div class="callout">
            <p>本站面向明代历史通识精读，学术引用与专门研究请核对中华书局点校本及原始影印档案。</p>
          </div>
        </section>
      </div>
    `;

    const apply = () => {
      const tier = $('sfTier').value;
      const q = $('sfQuery').value.trim().toLowerCase();
      const list = D.sources.filter((s) => {
        if (tier && s.tier !== tier) return false;
        if (q && ![s.citation, s.note, s.license].join(' ').toLowerCase().includes(q)) return false;
        return true;
      });
      $('sfCount').textContent = `显示 ${list.length} / ${D.sources.length} 条`;
      $('allSourcesList').innerHTML = list.map((src) => {
        const psList = passagesBySource.get(src.id) || [];
        const psHtml = psList.length
          ? `<details class="passage-details">
              <summary>展开本卷收录的原文摘录（${psList.length} 段 · 繁体照录）</summary>
              ${psList.slice(0, 6).map((p) => `
                <div class="passage-body">
                  <span class="passage-locator">${esc(p.locator || '')} · 关联：${esc(p.targetType === 'event' ? (eventMap.get(p.targetId)?.title || p.targetId) : entityLabel(p.targetId))}</span>
                  ${esc(p.text)}
                </div>`).join('')}
              ${psList.length > 6 ? `<p class="source-note">其余 ${psList.length - 6} 段请在对应事件或人物页底部展开查看。</p>` : ''}
            </details>`
          : '';
        return `
          <li class="source-item">
            <div class="source-head">
              <span class="source-citation"><span class="source-tier">${esc(src.tier)} 级</span>${esc(src.citation)}</span>
              ${src.license ? `<span class="tag">${esc(src.license)}</span>` : ''}
            </div>
            ${src.note ? `<p class="source-note">${esc(src.note)}</p>` : ''}
            ${psHtml}
          </li>`;
      }).join('');
    };

    $('sfTier').addEventListener('change', apply);
    $('sfQuery').addEventListener('input', apply);
    apply();
  }

  /* ── 视图 10：搜索结果页 ──────────────────────────────────────────── */
  function renderSearchPage(root, query) {
    document.title = query ? `搜索：${query}｜明史·十六帝` : '全站搜索｜明史·十六帝';
    const res = runSearch(query);
    root.innerHTML = `
      <div class="view-enter page-wrap wrap">
        <nav class="breadcrumb"><a href="#/">首页</a><span class="sep">/</span><span>全站检索</span></nav>
        <header class="page-header">
          <div class="page-kicker">Archive Search · 全站检索</div>
          <h1 class="page-title">全站检索</h1>
        </header>
        <form class="search-bar-lg" id="pageSearchForm">
          <input type="search" id="pageSearchInput" value="${esc(query || '')}" placeholder="输入皇帝庙号/年号、事件、人物、制度名词或地名…">
          <button type="submit" class="cta">检索</button>
        </form>
        <div id="pageSearchOut"></div>
      </div>
    `;

    $('pageSearchForm').addEventListener('submit', (ev) => {
      ev.preventDefault();
      location.hash = `#/search?q=${encodeURIComponent($('pageSearchInput').value.trim())}`;
    });

    const out = $('pageSearchOut');
    if (!res) {
      out.innerHTML = `<div class="empty-state"><p>请输入关键词开始检索（支持皇帝年号与人物别名，如“朱棣”“万历”“张居正”“土木堡”“一条鞭法”）。</p></div>`;
      return;
    }
    const total = res.emperors.length + res.events.length + res.people.length + res.glossary.length + res.maps.length;
    if (!total) {
      out.innerHTML = `<div class="empty-state"><h2>未找到结果</h2><p>没有与“${esc(res.q)}”匹配的条目，请尝试缩短关键词或使用年号/别名。</p></div>`;
      return;
    }

    const sections = [];
    if (res.emperors.length) {
      sections.push(`<section class="content-block"><h2 class="block-heading">皇帝 <small>${res.emperors.length}</small></h2><div class="card-grid">${
        res.emperors.map((e) => `<a class="card" href="#/emperor/${esc(e.id)}"><div class="card-head"><span class="card-title">${highlightText(e.templeName, res.q)} ${highlightText(e.name, res.q)}</span><span class="card-meta">${esc((e.eraNames || []).join('/'))}</span></div><p class="card-desc">${highlightText(e.oneLine, res.q)}</p></a>`).join('')
      }</div></section>`);
    }
    if (res.events.length) {
      sections.push(`<section class="content-block"><h2 class="block-heading">重要事件 <small>${res.events.length}</small></h2><div class="card-grid">${
        res.events.map((e) => `<a class="card" href="#/event/${esc(e.id)}"><div class="card-head"><span class="card-title">${highlightText(e.title, res.q)}</span><span class="card-meta">${esc((e.date?.start || '').slice(0, 4))}</span></div><p class="card-desc">${highlightText(e.summary, res.q)}</p></a>`).join('')
      }</div></section>`);
    }
    if (res.people.length) {
      sections.push(`<section class="content-block"><h2 class="block-heading">关键人物 <small>${res.people.length}</small></h2><div class="card-grid">${
        res.people.map((p) => `<a class="card" href="#/person/${esc(p.id)}"><div class="card-head"><span class="card-title">${highlightText(p.name, res.q)}</span><span class="card-meta">${esc(PERSON_TYPE_LABELS[p.type] || '')}</span></div><p class="card-desc">${highlightText(p.oneLine, res.q)}</p></a>`).join('')
      }</div></section>`);
    }
    if (res.glossary.length) {
      sections.push(`<section class="content-block"><h2 class="block-heading">制度与名词 <small>${res.glossary.length}</small></h2><div class="card-grid">${
        res.glossary.map((g) => `<a class="card" href="#/glossary/${esc(g.id)}"><div class="card-head"><span class="card-title">${highlightText(g.term, res.q)}</span><span class="card-meta">${esc(g.category)}</span></div><p class="card-desc">${highlightText(g.definition, res.q)}</p></a>`).join('')
      }</div></section>`);
    }
    if (res.maps.length) {
      sections.push(`<section class="content-block"><h2 class="block-heading">地图 <small>${res.maps.length}</small></h2><div class="card-grid">${
        res.maps.map((m) => `<a class="card" href="#/maps"><div class="card-head"><span class="card-title">${highlightText(m.title, res.q)}</span><span class="card-meta">${esc(m.period)}</span></div><p class="card-desc">${highlightText(m.description, res.q)}</p></a>`).join('')
      }</div></section>`);
    }
    out.innerHTML = `<p style="font-family:var(--sans);font-size:13px;color:var(--ink-faint);margin-bottom:24px;">共找到 ${total} 条相关结果：</p>${sections.join('')}`;
  }

  /* ── 视图 11：关于页与 404 ────────────────────────────────────────── */
  function renderAbout(root) {
    document.title = '关于｜明史·十六帝';
    root.innerHTML = `
      <div class="view-enter page-wrap wrap">
        <nav class="breadcrumb"><a href="#/">首页</a><span class="sep">/</span><span>关于</span></nav>
        <header class="page-header">
          <div class="page-kicker">Editorial Notes · 凡例与编纂说明</div>
          <h1 class="page-title">关于「明史·十六帝」</h1>
          <p class="page-subtitle">以明朝十六帝（1368—1644）为主线，将重大事件、人物关系、制度名词、疆域舆图与正史原文串成一套可精读、可核查的明代历史典籍。</p>
        </header>
        <div class="reading-grid">
          <div class="reading-main prose">
            <section class="content-block">
              <h2 class="block-heading">编纂体例</h2>
              <p>全书断代起于洪武元年（1368），迄于崇祯十七年（1644），以十六位皇帝本纪为经，以重大事件、关键人物、制度名词与疆域地理为纬，构建相互勾连的阅读网络。</p>
              <p>事件页按背景、经过、结果与影响展开，遇史料分歧则并列异说；人物页除小传与评价外，着重梳理与皇帝的关系演变，并附交互式人物关系图。</p>
            </section>
            <section class="content-block">
              <h2 class="block-heading">史料与图像原则</h2>
              <p>正文使用现代汉语简体，以《明史》《明通鉴》《国榷》《大明律》《皇明祖训》等正史政书与现代权威学术研究为主要依据；页底所附《明史》原文摘录保留底本繁体文字。</p>
              <p>帝王像与古画均采自公有领域及合规授权的博物馆馆藏；存世文献未见可靠画像的人物，以印章式铭牌标示，不作臆造。专题示意图仅用于呈现历史相对方位，不以现代国界套用古代疆域。</p>
            </section>
          </div>
          <aside class="reading-aside">
            <div class="aside-box">
              <h3>收录规模</h3>
              <dl class="fact-dl">
                <dt>断代范围</dt><dd>1368 — 1644</dd>
                <dt>皇帝本纪</dt><dd>${D.emperors.length} 帝</dd>
                <dt>重要事件</dt><dd>${D.events.length} 件</dd>
                <dt>关键人物</dt><dd>${D.people.length} 位</dd>
                <dt>人物关系</dt><dd>${D.relations.length} 条</dd>
                <dt>制度名词</dt><dd>${D.glossary.length} 条</dd>
                <dt>舆图 / 古画</dt><dd>${D.maps.length} 幅 / ${D.paintings.length} 幅</dd>
                <dt>史料出处</dt><dd>${D.sources.length} 条</dd>
                <dt>原文摘录</dt><dd>${D.passages.length} 段</dd>
              </dl>
            </div>
          </aside>
        </div>
      </div>
    `;
  }

  function renderNotFound(root, msg) {
    document.title = '页面未找到｜明史·十六帝';
    root.innerHTML = `
      <div class="view-enter page-wrap wrap">
        <div class="empty-state">
          <h2>未找到对应条目</h2>
          <p>${esc(msg || '您访问的路径不存在或标识无效。')}</p>
          <div style="display:flex;justify-content:center;flex-wrap:wrap;gap:12px;">
            <a class="cta" href="#/">返回首页</a>
            <a class="cta" href="#/timeline">浏览全局年表</a>
            <a class="cta" href="#/search">全站搜索</a>
          </div>
        </div>
      </div>
    `;
  }

  /* ── Hash 路由器 ──────────────────────────────────────────────────── */
  function updateActiveNav(routeName) {
    document.querySelectorAll('.site-nav a[data-nav]').forEach((a) => {
      a.classList.toggle('active', a.dataset.nav === routeName);
    });
  }

  function router() {
    const raw = location.hash || '#/';
    const clean = raw.startsWith('#') ? raw.slice(1) : raw;
    const [pathPart, queryPart] = clean.split('?');
    const path = pathPart.replace(/\/+$/, '') || '/';
    const params = new URLSearchParams(queryPart || '');
    const app = $('app');

    if (path === '/' || path === '') {
      updateActiveNav('home');
      renderHome(app);
    } else if (path.startsWith('/emperor/')) {
      updateActiveNav('home');
      renderEmperor(app, decodeURIComponent(path.slice('/emperor/'.length)));
    } else if (path.startsWith('/event/')) {
      updateActiveNav('timeline');
      renderEvent(app, decodeURIComponent(path.slice('/event/'.length)));
    } else if (path === '/people') {
      updateActiveNav('people');
      renderPeopleIndex(app);
    } else if (path.startsWith('/person/')) {
      updateActiveNav('people');
      renderPerson(app, decodeURIComponent(path.slice('/person/'.length)));
    } else if (path === '/timeline') {
      updateActiveNav('timeline');
      renderTimeline(app);
    } else if (path === '/maps') {
      updateActiveNav('maps');
      renderMaps(app);
    } else if (path === '/glossary') {
      updateActiveNav('glossary');
      renderGlossary(app, null);
    } else if (path.startsWith('/glossary/')) {
      updateActiveNav('glossary');
      renderGlossary(app, decodeURIComponent(path.slice('/glossary/'.length)));
    } else if (path === '/sources') {
      updateActiveNav('sources');
      renderSourcesPage(app);
    } else if (path === '/search') {
      updateActiveNav('');
      renderSearchPage(app, params.get('q') || '');
    } else if (path === '/about') {
      updateActiveNav('about');
      renderAbout(app);
    } else {
      updateActiveNav('');
      renderNotFound(app, `未知路径：${path}`);
    }

    window.scrollTo({ top: 0, behavior: 'auto' });
  }

  window.addEventListener('hashchange', router);
  router();
})();
