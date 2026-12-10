'use strict';

(() => {
  const target = $('studio-results');
  let version = 0;
  const storageKey = 'remock-workspaces';

  function savedKeys() {
    try {
      const items = JSON.parse(localStorage.getItem(storageKey));
      return Array.isArray(items) ? items : [];
    }
    catch {return [];}
  }

  function remember(saved, key) {
    const entries = savedKeys().filter(item => item.key !== key);
    entries.unshift({key, title:saved.question.slice(0, 160)});
    try {localStorage.setItem(storageKey, JSON.stringify(entries.slice(0, 30)));}
    catch {toast('Copy your workspace key to reopen this project later.');}
    refreshSavedWorkspaces();
  }

  function refreshSavedWorkspaces() {
    updateSavedCount();
    if (location.hash === '#reports') list();
  }

  function request(path, key, payload) {
    return api('/api/workspace' + path, {
      method: payload ? 'POST' : 'GET',
      headers: {'Authorization': 'Bearer ' + key, 'Content-Type': 'application/json'},
      body: payload ? JSON.stringify(payload) : undefined,
      cache: 'no-store',
    });
  }

  function openSaved(saved, key) {
    location.hash = 'research';
    $('welcome').classList.add('hidden');
    $('starter-content').classList.add('hidden');
    $('investigation').classList.remove('hidden');
    $('report-actions').classList.add('hidden');
    $('agent-lanes').replaceChildren();
    $('activity').replaceChildren();
    $('tool-count').textContent = 'Saved research';
    $('research-question').textContent = saved.question;
    $('run-state').textContent = 'Workspace reopened';
    $('run-state').classList.add('done');
    state.current = {run_id:saved.run_id, question:saved.question, report:saved.report, sources:saved.sources};
    state.sources = new Map(saved.sources.map(s => [s.id, s]));
    renderReport(saved.report);
    renderSources(saved.sources);
    show(saved, key);
    showProposals(true);
  }

  function list() {
    const list = $('saved-workspaces');
    list.replaceChildren();
    const form = node('form', 'remock-resume');
    const input = node('input');
    input.placeholder = 'Workspace key';
    input.setAttribute('aria-label', 'Workspace key');
    input.required = true;
    const submit = node('button', 'secondary-button', 'Reopen');
    form.append(input, submit);
    form.onsubmit = async event => {
      event.preventDefault();
      if (state.controller) return toast('Wait for the current research run.');
      submit.disabled = true;
      try {openSaved(await request('', input.value.trim()), input.value.trim());}
      catch (error) {toast(error.message);}
      finally {submit.disabled = false;}
    };
    list.append(node('h2', '', 'Prototype workspaces'), form);
    const entries = savedKeys();
    if (!entries.length) list.append(node('p', 'muted', 'Completed prototype workspaces appear here automatically in this browser. You can also reopen one with its workspace key.'));
    for (const item of entries) {
      const button = node('button', 'secondary-button saved-workspace', item.title);
      button.onclick = async () => {
        if (state.controller) return toast('Wait for the current research run.');
        button.disabled = true;
        try {openSaved(await request('', item.key), item.key);}
        catch (error) {toast(error.message);}
        finally {button.disabled = false;}
      };
      list.append(button);
    }
  }

  function citedNote(label, note) {
    const line = node('p', '', label + ' · ' + note.finding + ' ');
    const cite = node('button', 'citation', note.source_id);
    cite.onclick = () => showSource(note.source_id);
    line.append(cite);
    return line;
  }

  const marks = {spark:'✦', check:'✓', clock:'◷', note:'▤', heart:'♡', wave:'≈', grid:'▦', bolt:'↯'};

  function renderScreen(spec, screen, activeIndex) {
    const phone = node('div', 'concept-phone palette-' + spec.palette + ' appearance-' + spec.appearance);
    phone.setAttribute('aria-label', screen.heading + ' preview');
    const status = node('div', 'concept-status');
    status.append(node('span', '', '9:41'), node('span', 'concept-island'), node('span', '', '▴ ▰'));
    status.setAttribute('aria-hidden', 'true');
    phone.append(status);

    const top = node('div', 'concept-top');
    top.append(node('span', 'concept-mark', marks[screen.motif]), node('span', '', spec.title),
      node('span', 'concept-initial', 'JD'));
    phone.append(top, node('h3', 'concept-title', screen.heading), node('p', 'concept-caption', screen.caption));

    const hero = node('div', 'concept-hero hero-' + screen.hero_style);
    hero.append(node('div', 'concept-hero-label', screen.hero_label), node('strong', '', screen.hero_title),
      node('div', 'concept-hero-detail', screen.hero_detail));
    const values = screen.chart.map(value => Math.max(0, Math.min(100, value)));
    if (screen.hero_style === 'bars' && values.length) {
      const bars = node('div', 'concept-bars');
      bars.setAttribute('aria-hidden', 'true');
      for (const value of values) {
        const bar = node('i');
        bar.style.height = Math.max(10, value) + '%';
        bars.append(bar);
      }
      hero.append(bars);
    } else if (screen.hero_style === 'progress' && values.length) {
      const track = node('div', 'concept-progress');
      const fill = node('i');
      fill.style.width = values[0] + '%';
      track.append(fill);
      hero.append(track);
    } else {
      const art = node('div', 'concept-art', marks[screen.motif]);
      art.setAttribute('aria-hidden', 'true');
      hero.append(art);
    }
    phone.append(hero);
    const metrics = node('div', 'concept-metrics');
    for (const item of screen.metrics) {
      const metric = node('div');
      metric.append(node('strong', '', item.value), node('span', '', item.label));
      metrics.append(metric);
    }
    phone.append(metrics);
    phone.append(node('h4', 'concept-section', screen.section));
    const list = node('div', 'concept-rows');
    for (const item of screen.rows) {
      const row = node('div', 'concept-row');
      const labels = node('div');
      labels.append(node('strong', '', item.title), node('span', '', item.detail));
      row.append(node('span', 'concept-row-mark', marks[item.symbol]), labels, node('span', 'concept-trailing', item.trailing));
      list.append(row);
    }
    phone.append(list, node('div', 'concept-action', screen.primary_action + '  →'));

    const tabs = node('div', 'concept-tabs');
    [...spec.screens.map((item, index) => ({label:item.tab, mark:marks[item.motif], active:index === activeIndex})),
     {label:'Profile', mark:'◉', active:false}].forEach(tab => {
      const item = node('span', tab.active ? 'active' : '');
      item.append(node('b', '', tab.mark), node('small', '', tab.label));
      tabs.append(item);
    });
    phone.append(tabs, node('div', 'concept-home-indicator'));
    return phone;
  }

  function renderMockup(proposal, prototype, key, upgrade) {
    const {spec, elapsed, usage} = prototype;
    const latest = spec.format === 'app_screens_v3';
    const redesigned = latest || spec.format === 'app_screens_v2';
    const wrapper = node('div', 'mockup-stage' + (redesigned ? ' concept-stage' : ''));
    const details = node('div', 'mockup-details');
    details.append(node('h2', '', 'App mockup'), node('h3', '', proposal.name),
      node('p', '', redesigned ? spec.rationale : spec.walkthrough),
      node('p', 'muted', redesigned ? 'Concept screens with sample content.' : 'Saved form preview.'),
      node('p', '', 'Next test · ' + proposal.test), usageLine(usage, elapsed));
    for (const note of proposal.supporting) details.append(citedNote('Design evidence', note));
    const ratingLabel = node('label', 'mockup-rating', 'How useful is this mockup? ');
    const rating = node('select');
    rating.setAttribute('aria-label', 'Usefulness from 1 to 10');
    for (let i = 1; i <= 10; i++) {
      const option = node('option', '', i);
      option.value = i;
      rating.append(option);
    }
    rating.value = prototype.rating || 8;
    const submitRating = node('button', 'secondary-button', 'Save rating');
    submitRating.onclick = async () => {
      submitRating.disabled = true;
      try {
        const result = await request('/feedback', key, {proposal_id:proposal.id, rating:Number(rating.value)});
        prototype.rating = result.rating;
        toast('Rating saved.');
      }
      catch (error) {toast(error.message);}
      finally {submitRating.disabled = false;}
    };
    ratingLabel.append(rating);
    details.append(ratingLabel, submitRating);
    if (!latest) {
      const upgradeButton = node('button', 'primary-button', 'Upgrade mockup');
      upgradeButton.onclick = () => upgrade(upgradeButton);
      details.append(upgradeButton);
    }
    if (redesigned) {
      const screens = node('div', 'concept-screens');
      const renderer = latest ? window.renderConceptScreen : renderScreen;
      spec.screens.forEach((screen, index) => screens.append(renderer(spec, screen, index)));
      wrapper.append(details, screens);
      return wrapper;
    }
    const phone = node('div', 'mockup-phone theme-' + spec.theme);
    phone.append(node('div', 'mockup-notch'), node('h3', '', spec.title), node('p', '', spec.subtitle));
    const form = node('form', 'mockup-controls');
    const fields = [];
    for (const field of spec.inputs) {
      const label = node('label', 'mockup-field', field.label);
      let control;
      if (field.kind === 'choice') {
        control = node('select');
        for (const option of field.options) control.append(node('option', '', option));
      } else {
        control = node('input');
        control.type = {text:'text', toggle:'checkbox', time:'time'}[field.kind];
        if (field.kind !== 'toggle') control.required = true;
        if (field.kind === 'text') control.maxLength = 120;
      }
      label.append(control);
      fields.push({label:field.label, control, kind:field.kind});
      form.append(label);
    }
    const button = node('button', 'mockup-action', spec.action);
    const result = node('div', 'mockup-result hidden');
    result.setAttribute('role', 'status');
    form.append(button, result);
    form.onsubmit = event => {
      event.preventDefault();
      result.replaceChildren(node('strong', '', spec.result_title), node('p', '', spec.result_message));
      for (const {label, control, kind} of fields) {
        result.append(node('span', '', label + ' · ' + (kind === 'toggle' ? (control.checked ? 'On' : 'Off') : control.value)));
      }
      result.classList.remove('hidden');
    };
    phone.append(form);
    wrapper.append(details, phone);
    return wrapper;
  }

  function usageLine(usage, elapsed) {
    const records = Object.values(usage || {});
    const total = records.reduce((sum, model) => sum + (model.estimated_usd || 0), 0);
    const tokens = records.reduce((sum, model) => sum + model.input + model.output, 0);
    const items = [];
    if (elapsed !== undefined) items.push(Math.round(elapsed) + 's');
    if (tokens) items.push(number(tokens) + ' model tokens');
    if (tokens && records.every(model => model.estimated_usd !== null)) items.push('~$' + total.toFixed(4) + ' USD');
    return node('p', 'muted', items.join(' · '));
  }

  function show(saved, key, previewId = saved.prototype?.proposal_id) {
    const view = ++version;
    remember(saved, key);
    target.classList.remove('hidden');
    const title = node('div', 'studio-header');
    const text = node('div');
    text.append(node('h2', '', 'Compare app proposals'), node('p', 'muted', 'Generate a mockup for any idea you want to try.'));
    const copy = node('button', 'secondary-button', 'Copy workspace key');
    copy.onclick = async () => {
      try {await navigator.clipboard.writeText(key);toast('Workspace key copied. Treat it like a private link.');}
      catch {openDrawer('Workspace key', 'PRIVATE ACCESS');$('drawer-content').append(node('pre', '', key));}
    };
    title.append(text, copy);
    const grid = node('div', 'proposal-grid');
    const status = node('p', 'studio-status');
    status.setAttribute('role', 'status');
    const preview = node('div');
    target.replaceChildren(title, usageLine(saved.usage), grid, status, preview);
    const generateButtons = [];
    const viewButtons = new Map();
    const prototypes = saved.prototypes || {};

    function viewMockup(id, scroll = false) {
      const proposal = saved.proposals.find(p => p.id === id);
      if (!proposal || !prototypes[id]) return;
      previewId = id;
      viewButtons.forEach((button, proposalId) => {
        button.setAttribute('aria-pressed', String(proposalId === id));
      });
      const panel = renderMockup(proposal, prototypes[id], key, button => generate(proposal, button, true));
      preview.replaceChildren(panel);
      if (scroll) panel.scrollIntoView({behavior:'smooth', block:'start'});
    }

    let generating = false;
    async function generate(proposal, button, upgrade = false) {
      if (generating || !window.confirm('Generate a new app mockup for ' + proposal.name + '?')) return;
      generating = true;
      const previousLabel = button.textContent;
      button.textContent = 'Generating…';
      button.disabled = true;
      generateButtons.forEach(candidate => {candidate.disabled = true;});
      status.textContent = 'Designing screens for ' + proposal.name + '…';
      try {
        const updated = await request('/prototype', key, {proposal_id:proposal.id, upgrade});
        if (view === version) {
          show(updated, key, proposal.id);
          target.querySelector('.mockup-stage')?.scrollIntoView({behavior:'smooth', block:'start'});
        }
      } catch (error) {
        if (view !== version) return;
        try {
          const latest = await request('', key);
          if (view === version) {
            show(latest, key, previewId);
            target.querySelector('.studio-status').textContent = error.message;
          }
        } catch {
          status.textContent = error.message;
        }
      } finally {
        generating = false;
        button.disabled = false;
        button.textContent = previousLabel;
        generateButtons.forEach(candidate => {candidate.disabled = false;});
      }
    }

    for (const proposal of saved.proposals) {
      const recommendation = proposal.id === saved.recommended_id;
      const approved = saved.approvals?.[proposal.id];
      const card = node('article', 'proposal-card' + (recommendation ? ' recommended' : ''));
      if (recommendation) card.append(node('span', 'recommendation', 'Recommended to prototype'));
      card.append(node('h3', '', proposal.name), node('p', 'proposal-audience', proposal.audience), node('p', '', proposal.feature));
      for (const note of proposal.supporting) card.append(citedNote('Evidence', note));
      if (proposal.counterpoint) card.append(citedNote('Counterpoint', proposal.counterpoint));
      card.append(node('p', 'muted', 'Open question · ' + proposal.uncertainty));
      const score = proposal.score;
      const rubric = node('details', 'proposal-rubric');
      rubric.append(node('summary', '', 'Judge score ' + score.total + '/20'),
        node('p', '', `Evidence ${score.evidence}/5 (double weight) · Differentiation ${score.differentiation}/5 · Feasibility ${score.feasibility}/5`),
        node('p', '', score.reason));
      card.append(rubric);
      if (prototypes[proposal.id]) {
        const view = node('button', 'secondary-button', 'View mockup');
        view.setAttribute('aria-label', 'View mockup for ' + proposal.name);
        view.setAttribute('aria-pressed', 'false');
        view.onclick = () => viewMockup(proposal.id, true);
        viewButtons.set(proposal.id, view);
        card.append(view, node('strong', 'selected-label', 'Mockup ready'));
      } else {
        const choose = node('button', 'primary-button', approved ? 'Retry mockup' : 'Prototype this idea');
        generateButtons.push(choose);
        choose.onclick = () => generate(proposal, choose);
        card.append(choose);
      }
      grid.append(card);
    }
    viewMockup(previewId);
  }

  window.remock = {
    show, list,
    savedCount: () => savedKeys().length,
    clear() {version++;target.classList.add('hidden');target.replaceChildren();},
    notice(message) {target.classList.remove('hidden');target.replaceChildren(node('p', 'studio-status', message));},
  };
  window.addEventListener('storage', event => {
    if (event.key === storageKey || event.key === null) refreshSavedWorkspaces();
  });
  refreshSavedWorkspaces();
})();
