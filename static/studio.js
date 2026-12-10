'use strict';

(() => {
  const target = $('studio-results');
  let version = 0;
  const storageKey = 'remock-workspaces';

  function savedKeys() {
    try {return JSON.parse(localStorage.getItem(storageKey) || '[]');}
    catch {return [];}
  }

  function remember(saved, key) {
    const entries = savedKeys().filter(item => item.key !== key);
    entries.unshift({key, title:saved.question.slice(0, 160)});
    try {localStorage.setItem(storageKey, JSON.stringify(entries.slice(0, 30)));}
    catch {toast('Copy your workspace key to reopen this project later.');}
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
    for (const item of savedKeys()) {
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

  function renderMockup(saved, key) {
    const {spec, proposal_id, elapsed, usage} = saved.prototype;
    const proposal = saved.proposals.find(p => p.id === proposal_id);
    const wrapper = node('div', 'mockup-stage');
    const details = node('div', 'mockup-details');
    details.append(node('h2', '', 'Your interactive mockup'), node('h3', '', proposal.name),
      node('p', '', spec.walkthrough), node('p', 'muted', 'Interactions are simulated in this browser.'),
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
    rating.value = saved.rating || 8;
    const submitRating = node('button', 'secondary-button', 'Save rating');
    submitRating.onclick = async () => {
      submitRating.disabled = true;
      try {await request('/feedback', key, {rating:Number(rating.value)});toast('Rating saved.');}
      catch (error) {toast(error.message);}
      finally {submitRating.disabled = false;}
    };
    ratingLabel.append(rating);
    details.append(ratingLabel, submitRating);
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

  function show(saved, key) {
    const view = ++version;
    remember(saved, key);
    target.classList.remove('hidden');
    const title = node('div', 'studio-header');
    const text = node('div');
    text.append(node('h2', '', 'Compare app proposals'), node('p', 'muted', 'Choose one idea to prototype. The judge scores the evidence, differentiation, and scope.'));
    const copy = node('button', 'secondary-button', 'Copy workspace key');
    copy.onclick = async () => {
      try {await navigator.clipboard.writeText(key);toast('Workspace key copied. Treat it like a private link.');}
      catch {openDrawer('Workspace key', 'PRIVATE ACCESS');$('drawer-content').append(node('pre', '', key));}
    };
    title.append(text, copy);
    const grid = node('div', 'proposal-grid');
    const status = node('p', 'studio-status');
    status.setAttribute('role', 'status');
    target.replaceChildren(title, usageLine(saved.usage), grid, status);
    const buttons = [];
    for (const proposal of saved.proposals) {
      const recommendation = proposal.id === saved.recommended_id;
      const approved = saved.approval?.proposal_id === proposal.id;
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
      if (!saved.prototype && (!saved.approval || approved)) {
        const choose = node('button', 'primary-button', approved ? 'Retry approved mockup' : 'Prototype this idea');
        buttons.push(choose);
        choose.onclick = async () => {
          if (!approved && !window.confirm('Generate a mockup for ' + proposal.name + '?')) return;
          buttons.forEach(button => {button.disabled = true;});
          status.textContent = 'Generating the mockup for ' + proposal.name + '…';
          try {
            const updated = await request('/prototype', key, {proposal_id:proposal.id});
            if (view === version) {
              show(updated, key);
              target.querySelector('.mockup-stage')?.scrollIntoView({behavior:'smooth', block:'start'});
            }
          } catch (error) {
            if (view !== version) return;
            try {
              const latest = await request('', key);
              if (view === version) {
                show(latest, key);
                target.querySelector('.studio-status').textContent = error.message;
              }
            } catch {
              status.textContent = error.message;
              buttons.forEach(button => {button.disabled = false;});
            }
          }
        };
        card.append(choose);
      }
      if (approved) card.append(node('strong', 'selected-label', 'Your selection'));
      grid.append(card);
    }
    if (saved.prototype) target.append(renderMockup(saved, key));
  }

  window.remock = {
    show, list,
    clear() {version++;target.classList.add('hidden');target.replaceChildren();},
    notice(message) {target.classList.remove('hidden');target.replaceChildren(node('p', 'studio-status', message));},
  };
})();
