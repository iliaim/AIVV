(function () {
  'use strict';
  var searchT;
  var search = document.getElementById('search');
  var cards = document.querySelectorAll('.card');
  var liveRegion = document.getElementById('a11y-live');

  function applyFilters() {
    var q = (search ? search.value : '').toLowerCase();
    var keep = '';
    document.querySelectorAll('[data-keep]').forEach(function (box) {
      if (box.checked) keep += box.getAttribute('data-keep');
    });
    var main = document.querySelector('main');
    var visibleSev = main ? (main.dataset.severityVisible || '') : '';
    var n = 0;
    cards.forEach(function (c) {
      var text = (c.textContent + ' ' + (c.getAttribute('data-search') || '')).toLowerCase();
      var sev = c.getAttribute('data-severity') || '';
      var ok = text.indexOf(q) !== -1;
      if (keep && !c.matches(keep)) ok = false;
      if (visibleSev && visibleSev !== 'all' && visibleSev.indexOf(sev) === -1) ok = false;
      c.hidden = !ok;
      if (ok) n++;
    });
    document.querySelectorAll('.findings').forEach(function (section) {
      section.hidden = !section.querySelector('.card:not([hidden])');
    });
    var noMatch = document.getElementById('no-match');
    if (noMatch) noMatch.hidden = n > 0;
    if (liveRegion) liveRegion.textContent = n + liveRegion.getAttribute('data-of');
  }

  // The browser scrolls to a linked finding by itself, but leaves it closed.
  function openHashTarget() {
    var target = document.getElementById(window.location.hash.slice(1));
    if (target && target.tagName === 'DETAILS') target.open = true;
  }

  if (search) search.addEventListener('input', function () {
    clearTimeout(searchT);
    searchT = setTimeout(applyFilters, 250);
  });
  document.querySelectorAll('.chip-toggle').forEach(function (b) {
    b.addEventListener('click', function () {
      var main = document.querySelector('main');
      if (!main) return;
      // Toggle severity filter via main[data-severity-visible] attribute
      var cur = (main.dataset.severityVisible || '').split(' ').filter(Boolean);
      // Reset 'all' sentinel on first toggle
      if (cur.length === 1 && cur[0] === 'all') cur = [];
      var s = b.getAttribute('data-severity');
      var idx = cur.indexOf(s);
      if (idx >= 0) cur.splice(idx, 1); else cur.push(s);
      main.dataset.severityVisible = cur.length === 0 ? 'all' : cur.join(' ');
      // Update aria-pressed on every chip-toggle to reflect post-toggle visibility
      // ('all' means every severity is visible; otherwise each chip's severity is
      // pressed iff it appears in `cur`).
      var allVisible = cur.length === 0;
      document.querySelectorAll('.chip-toggle').forEach(function (chip) {
        var sev = chip.getAttribute('data-severity');
        chip.setAttribute('aria-pressed', String(allVisible || cur.indexOf(sev) >= 0));
      });
      applyFilters();
    });
  });
  document.querySelectorAll('[data-keep]').forEach(function (box) {
    box.addEventListener('change', applyFilters);
  });
  window.addEventListener('hashchange', openHashTarget);
  openHashTarget();

  // The result of a copy or of a queued batch, next to its button.
  function report(message) {
    var status = document.getElementById('decision-status');
    if (status) status.textContent = message;
  }

  function selectedDecision(card) {
    var checked = card.querySelector('.decision-capture input[type="radio"]:checked');
    if (!checked) return null;
    var notes = card.querySelector('.decision-capture textarea');
    return {
      finding_id: card.getAttribute('data-finding-id') || '',
      finding_fingerprint: card.getAttribute('data-fingerprint') || null,
      decision: checked.value,
      notes: notes && notes.value ? notes.value : null
    };
  }

  function decisionsPayload() {
    var copyButton = document.getElementById('copy-decisions');
    var reviewId = copyButton ? copyButton.getAttribute('data-review-id') : '';
    var decisions = [];
    cards.forEach(function (card) {
      var decision = selectedDecision(card);
      if (decision && decision.finding_id) decisions.push(decision);
    });
    return {
      schema_version: 1,
      review_id: reviewId,
      updated_at: new Date().toISOString(),
      decisions: decisions
    };
  }

  function renderDecisionPreview() {
    var preview = document.getElementById('decisions-preview');
    if (!preview) return;
    var payload = decisionsPayload();
    var asked = 0;
    document.querySelectorAll('.card[data-to-decide]').forEach(function (card) {
      var checked = card.querySelector('.decision-capture input:checked');
      var chip = card.querySelector('.decision-chip');
      asked++;
      chip.hidden = !checked;
      if (checked) chip.textContent = 'Your decision: ' + checked.parentNode.textContent.trim();
    });
    preview.textContent = JSON.stringify(payload, null, 2);
    document.getElementById('decision-count').textContent = payload.decisions.length + ' of ' + asked + ' finding' + (asked === 1 ? '' : 's');
  }

  function renderDecisions() {
    renderDecisionPreview();
    if (queueButton) renderQueue();
  }

  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text);
    }
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', 'readonly');
    ta.style.position = 'fixed';
    ta.style.left = '-9999px';
    document.body.appendChild(ta);
    ta.select();
    var copied = false;
    try {
      copied = document.execCommand('copy');
    } finally {
      document.body.removeChild(ta);
    }
    return copied ? Promise.resolve() : Promise.reject();
  }

  document.querySelectorAll('.decision-capture input, .decision-capture textarea').forEach(function (el) {
    el.addEventListener('change', renderDecisions);
    el.addEventListener('input', renderDecisions);
  });
  var copyDecisions = document.getElementById('copy-decisions');
  if (copyDecisions) {
    copyDecisions.addEventListener('click', function () {
      var payload = JSON.stringify(decisionsPayload(), null, 2);
      copyText(payload).then(function () {
        report('Decisions JSON copied.');
      }, function () {
        document.getElementById('decisions-preview').parentNode.open = true;
        report('Could not copy. Select the JSON below and copy it yourself.');
      });
    });
  }

  // The queue of the Action Inbox. Only the page that `/aivv-view --inbox` serves has the button.
  var queueButton = document.getElementById('queue-findings');
  var queued = {};
  var sending = false;

  function findingsToQueue() {
    return decisionsPayload().decisions.filter(function (decision) {
      return decision.decision === 'fix' && !queued[decision.finding_id];
    });
  }

  // Nothing can be changed while findings are on their way, and a queued finding stays as it was sent.
  function renderQueue() {
    var n = findingsToQueue().length;
    document.getElementById('queue-count').textContent = n + ' finding' + (n === 1 ? '' : 's') + ' to queue';
    queueButton.disabled = sending || n === 0;
    cards.forEach(function (card) {
      var isQueued = queued[card.getAttribute('data-finding-id')];
      card.querySelectorAll('.decision-capture input, .decision-capture textarea, .fix-only-btn').forEach(function (control) {
        control.disabled = sending || Boolean(isQueued);
      });
      if (isQueued) card.querySelector('.decision-chip').textContent = 'Queued for your agent';
    });
  }

  function showCommand(ids, reply) {
    var entry = document.createElement('div');
    var command = document.createElement('code');
    var copy = document.createElement('button');
    var until = new Date(reply.expires_at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    entry.className = 'queued';
    command.textContent = reply.command;
    copy.type = 'button';
    copy.className = 'clipboard-btn';
    copy.textContent = 'Copy command';
    copy.addEventListener('click', function () {
      copyText(reply.command).then(function () {
        report('Command copied.');
      }, function () {
        report('Could not copy. Select the command above and copy it yourself.');
      });
    });
    entry.append('Queued ' + ids.join(', ') + '. Give your agent this command before ' + until + ':', command, copy);
    document.getElementById('queued').append(entry);
    copy.focus();
  }

  function queue(decisions) {
    var ids = decisions.map(function (decision) { return decision.finding_id; });
    if (!window.confirm('Queue ' + ids.join(', ') + ' for your agent? It checks every finding again before it changes anything.')) return;
    var main = document.getElementById('main');
    sending = true;
    renderQueue();
    report('Queueing…');
    fetch(main.getAttribute('data-action-endpoint'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-AIVV-Action-Token': main.getAttribute('data-action-token') },
      body: JSON.stringify({
        kind: 'aivv.remediation-request.v1',
        review_id: copyDecisions.getAttribute('data-review-id'),
        finding_ids: ids,
        decisions: decisions.map(function (decision) { return { finding_id: decision.finding_id, notes: decision.notes }; })
      })
    }).then(function (response) {
      return response.json();
    }).catch(function () {
      return { error: { message: 'The Inbox does not answer. It stops after an hour. Start it again, or copy your decisions below.' } };
    }).then(function (reply) {
      sending = false;
      if (!reply.error) ids.forEach(function (id) { queued[id] = true; });
      renderDecisions();
      report(reply.error ? 'Not queued. ' + reply.error.message : 'Queued ' + ids.join(', ') + '.');
      if (reply.error) copyDecisions.focus();
      else showCommand(ids, reply);
    });
  }

  if (queueButton) queueButton.addEventListener('click', function () { queue(findingsToQueue()); });
  document.querySelectorAll('.fix-only-btn').forEach(function (button) {
    button.addEventListener('click', function () {
      var card = button.closest('.card');
      card.querySelector('.decision-capture input[value="fix"]').checked = true;
      renderDecisions();
      queue([selectedDecision(card)]);
    });
  });
  renderDecisions();
  // After Back, the browser fills in the search and the boxes again, and tells no one.
  window.addEventListener('pageshow', function () { applyFilters(); renderDecisions(); });

  // Print every finding opened. CSS alone cannot open <details> in every browser.
  var closed = [];
  window.addEventListener('beforeprint', function () {
    closed = document.querySelectorAll('.card:not([open]), details.panel:not([open])');
    closed.forEach(function (d) { d.open = true; });
  });
  window.addEventListener('afterprint', function () {
    closed.forEach(function (d) { d.open = false; });
  });
})();
