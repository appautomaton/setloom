/* SPDX-License-Identifier: AGPL-3.0-only */
'use strict';

(() => {
  const $ = id => document.getElementById(id);
  const {session, presentation: {heads}} = SetloomAudition.read();
  const transport = new SetloomAudition.Transport(session, $('audition-audio'));
  const options = new Map(session.options.map(o => [o.id, o]));
  const duration = options.get('mix').duration;
  const stamp = n => SetloomAudition.formatTime(n, {tenths: true});
  const label = s => s.replaceAll(/[-_]/g, ' ');
  const atPeak = h => h.excerpt ? options.get(h.name)?.offset ?? h.peak : Math.max(0, h.peak - 1.2);

  function button(text, action) {
    const b = document.createElement('button');
    b.textContent = text;
    b.addEventListener('click', action);
    return b;
  }

  function open(id, position) {
    const selection = transport.select(id);
    if (position != null) transport.seek(position);
    selection.catch(error => { $('detail').textContent = error.message; });
  }

  function annotation(h) {
    if (h.duplicate) return 'Likely alias · ' + label(h.duplicate);
    if (h.bleed && h.status === 'phantom_bleed') return 'Possible bleed · ' + label(h.bleed);
    if (h.status === 'silent') return 'Near silence';
    if (h.status === 'below_threshold') return 'Below threshold';
    const p = h.peers[0];
    if (!p) return 'No close match';
    const fraction = p.matched / p.active;
    let tag = 'Overlap';
    if (p.related) tag = 'Bus overlap';
    else if (p.relative_db < -12) tag = 'Possible bleed';
    else if (fraction >= .95 && p.active >= 4) tag = 'Possible alias';
    return tag + ' · ' + label(p.other) + ' ' + Math.round(100 * fraction) + '%';
  }

  const filters = {
    All: () => true,
    'Full length': h => h.available && !h.excerpt,
    Shared: h => h.peers.length || h.duplicate || h.bleed,
    'Short checks': h => h.available && h.excerpt,
    Unassigned: h => h.pending,
  };
  let filter = 'All';
  function update() {
    const query = label($('find').value).toLowerCase().trim();
    for (const h of heads) {
      const terms = [label(h.name), annotation(h), h.note, ...h.voices].join(' ');
      h.row.hidden = !filters[filter](h) || !terms.toLowerCase().includes(query);
    }
    for (const b of $('tabs').children) {
      b.setAttribute('aria-pressed', String(b.textContent === filter));
    }
  }

  function activity(h) {
    const lane = button('', e => {
      const pos = e.detail ? e.offsetX / e.currentTarget.clientWidth * duration : atPeak(h);
      open(h.available ? h.name : 'mix', h.excerpt ? atPeak(h) : pos);
    });
    lane.className = 'trace';
    lane.setAttribute('aria-label', 'Seek in ' + label(h.name));
    for (const [a, z] of h.active) {
      const i = document.createElement('i');
      i.style.left = 100 * a / duration + '%';
      i.style.width = 100 * (z - a) / duration + '%';
      lane.append(i);
    }
    const pin = document.createElement('i');
    pin.className = 'mark';
    pin.style.left = 100 * h.peak / duration + '%';
    const head = document.createElement('i');
    head.className = 'playhead';
    head.style.left = '0%';
    h.playhead = head;
    lane.append(pin, head);
    return lane;
  }

  function makeRow(h) {
    const row = document.createElement('div');
    row.className = 'row';
    const pick = button(label(h.name), () => open(h.name, h.excerpt ? atPeak(h) : null));
    pick.className = 'name';
    pick.disabled = !h.available;
    const peak = button(stamp(h.peak), () => open(h.available ? h.name : 'mix', atPeak(h)));
    peak.className = 'peak';
    const peer = document.createElement('span');
    peer.className = 'peers';
    peer.textContent = annotation(h);
    const route = document.createElement('span');
    route.className = 'route';
    route.textContent = h.voices.join(' · ') || (h.pending ? 'Review needed' : h.excerpt ? 'Check only' : '');
    row.append(pick, peak, activity(h), peer, route);
    $('rows').append(row);
    return row;
  }

  function showDetail(h) {
    const detail = $('detail');
    detail.replaceChildren();
    if (!h) {
      detail.textContent = 'Select a track to solo it. Reference returns to the original at the same time.';
      return;
    }
    const type = h.excerpt ? 'Excerpt' : 'Full track';
    detail.append(type + ' · strongest window ' + h.db.toFixed(1) + ' dBFS. ' + h.note);
    if (!h.peers.length) {
      const other = h.duplicate || h.bleed;
      if (options.has(other)) detail.append(button('Compare ' + label(other), () => open(other)));
      return;
    }
    const picker = document.createElement('select');
    picker.setAttribute('aria-label', 'Compare shared passages');
    for (const p of h.peers) {
      picker.add(new Option(label(p.other) + ' · ' + p.matched + '/' + p.active));
    }
    const actions = document.createElement('span');
    actions.className = 'actions';
    picker.onchange = () => {
      const p = h.peers[picker.selectedIndex];
      actions.replaceChildren('Similarity ' + p.similarity.toFixed(2) +
        ' at match · median level difference ' + p.relative_db.toFixed(1) + ' dB');
      actions.append(button('Hear match ' + stamp(p.start_s), () => open(h.name, p.start_s)));
      if (options.has(p.other)) {
        actions.append(button('Compare ' + label(p.other), () => open(p.other)));
      }
      if (p.unmatched_s != null) {
        actions.append(button('Exception ' + stamp(p.unmatched_s), () => open(h.name, p.unmatched_s)));
      }
    };
    detail.append(picker, actions);
    picker.onchange();
  }

  $('summary').textContent = heads.length + ' model outputs · ' +
    heads.filter(filters['Full length']).length + ' full tracks · ' +
    heads.filter(filters['Short checks']).length + ' short checks · ' +
    heads.filter(filters.Unassigned).length + ' unassigned selections';
  $('seek').max = duration;
  $('seek').oninput = e => transport.seek(+e.target.value);
  $('mix').onclick = () => open('mix');
  $('toggle').onclick = () => transport.toggle();
  for (const key of Object.keys(filters)) {
    $('tabs').append(button(key, () => { filter = key; update(); }));
  }
  $('find').oninput = update;
  for (const h of heads) h.row = makeRow(h);
  update();

  let last = '';
  transport.subscribe(s => {
    $('clock').textContent = stamp(s.position);
    $('seek').value = s.position;
    $('toggle').textContent = s.wanted ? 'Pause' : 'Play';
    const pct = Math.max(0, Math.min(100, (100 * s.position) / Math.max(0.001, duration))) + '%';
    for (const h of heads) if (h.playhead) h.playhead.style.left = pct;
    if (s.error) {
      $('detail').textContent = s.error;
      last = '';
      return;
    }
    if (last === s.option) return;
    last = s.option;
    $('solo').textContent = last === 'mix' ? '' : label(s.label);
    $('mix').setAttribute('aria-pressed', String(last === 'mix'));
    for (const h of heads) h.row.classList.toggle('selected', last === h.name);
    showDetail(heads.find(h => h.name === last));
  });
  addEventListener('pagehide', () => transport.pause());
})();
