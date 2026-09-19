/**
 * PRISM trigger pilot harness — Phase 1 throwaway instrument.
 *
 * Measures the three candidate triggers (right-drag, Alt+drag,
 * long-press-then-drag) on mouse and trackpad so the trigger decision
 * (SRS 2.4 constraint 2, assumption A-1) can be made from data. This file is a
 * pilot instrument only: nothing outside tools/trigger-pilot/ imports it.
 *
 * Classic script on purpose — `type="module"` is blocked over file:// URLs and
 * this page must open straight from the filesystem with no server.
 */

(function () {
  'use strict';

  /* ---------------------------------------------------------------- config */

  var MOVE_THRESHOLD_PX = 10; /* FR-01/FR-02 arming + menu-suppression gate */
  var TOKEN_THRESHOLD_PX = 34; /* A-1 token displacement; gates "stroke completed" */
  var LONG_PRESS_MS = 400;
  var TRIALS_PER_BLOCK = 10;
  var SETTLE_MS = 250; /* wait after release for a trailing contextmenu event */
  var MENU_SUPPRESS_WINDOW_MS = 1000;

  var MODES = {
    'right-drag': {
      label: 'Right-drag',
      instruction: 'Hold the right mouse button, then stroke.'
    },
    'alt-drag': {
      label: 'Alt + drag',
      instruction: 'Hold Alt, press the left button, then stroke.'
    },
    'long-press-drag': {
      label: 'Long-press, then drag',
      instruction: 'Hold the left button still for 400 ms, then stroke.'
    }
  };
  var MODE_ORDER = ['right-drag', 'alt-drag', 'long-press-drag'];
  var DIRECTIONS = ['up', 'down', 'left', 'right'];

  /* ----------------------------------------------------------------- state */

  var state = {
    device: null,
    mode: null,
    blockId: 0,
    blocks: [],
    padLive: false,
    acceptingInput: false,
    prompts: [],
    trialNumber: 0,
    trials: [],
    discarded: [],
    strayArms: [],
    strayPresses: [],
    notes: { 'right-drag': '', 'alt-drag': '', 'long-press-drag': '' },
    gesture: null,
    holdTimer: 0,
    settleTimer: 0,
    pending: null,
    suppressMenuUntil: 0
  };

  /* ------------------------------------------------------------------- dom */

  function el(id) {
    return document.getElementById(id);
  }

  var setupForm = el('setup-form');
  var setupStatus = el('setup-status');
  var blockCard = el('block-card');
  var blockMeta = el('block-meta');
  var promptLine = el('prompt');
  var pad = el('pad');
  var padState = el('pad-state');
  var trialStatus = el('trial-status');
  var trialRows = el('trial-rows');
  var skipButton = el('skip-trial');
  var redoButton = el('redo-trial');
  var abortButton = el('abort-block');
  var resultsCard = el('results-card');
  var summaryArea = el('summary-area');
  var exportButton = el('export-json');
  var exportStatus = el('export-status');
  var exportFallback = el('export-fallback');
  var exportText = el('export-text');

  /* --------------------------------------------------------------- helpers */

  function setStatus(node, message, tone) {
    node.textContent = message;
    if (tone) {
      node.setAttribute('data-tone', tone);
    } else {
      node.removeAttribute('data-tone');
    }
  }

  function setPadState(label, key) {
    padState.textContent = label;
    pad.setAttribute('data-state', key);
  }

  function now() {
    return performance.now();
  }

  function round(value) {
    return Math.round(value);
  }

  function median(values) {
    if (values.length === 0) return null;
    var sorted = values.slice().sort(function (a, b) {
      return a - b;
    });
    var mid = Math.floor(sorted.length / 2);
    if (sorted.length % 2 === 1) return sorted[mid];
    return round((sorted[mid - 1] + sorted[mid]) / 2);
  }

  function buildPrompts() {
    var list = [];
    var i;
    for (i = 0; i < TRIALS_PER_BLOCK; i += 1) {
      list.push(DIRECTIONS[i % DIRECTIONS.length]);
    }
    for (i = list.length - 1; i > 0; i -= 1) {
      var j = Math.floor(Math.random() * (i + 1));
      var swap = list[i];
      list[i] = list[j];
      list[j] = swap;
    }
    return list;
  }

  function directionOf(dx, dy) {
    var absX = Math.abs(dx);
    var absY = Math.abs(dy);
    if (Math.max(absX, absY) < TOKEN_THRESHOLD_PX) return null;
    if (absX >= absY) return dx > 0 ? 'right' : 'left';
    return dy > 0 ? 'down' : 'up';
  }

  function blockTrials(blockId) {
    return state.trials.filter(function (trial) {
      return trial.block === blockId;
    });
  }

  function yesNo(value) {
    return value ? 'yes' : 'no';
  }

  /* ------------------------------------------------------------ block flow */

  function startBlock(event) {
    event.preventDefault();
    var device = setupForm.querySelector('input[name="device"]:checked');
    var mode = setupForm.querySelector('input[name="mode"]:checked');
    if (!device || !mode) {
      setStatus(setupStatus, 'Choose an input device and a trigger mode first.', 'error');
      return;
    }

    state.device = device.value;
    state.mode = mode.value;
    state.blockId += 1;
    state.blocks.push({
      block: state.blockId,
      mode: state.mode,
      device: state.device,
      startedAt: new Date().toISOString(),
      endedAt: null,
      aborted: false
    });
    state.prompts = buildPrompts();
    state.trialNumber = 0;
    state.padLive = true;
    trialRows.textContent = '';

    blockCard.hidden = false;
    blockMeta.textContent =
      'Block ' + state.blockId + ' — ' + MODES[state.mode].label + ' on ' + state.device +
      '. ' + MODES[state.mode].instruction;
    setStatus(setupStatus, 'Block ' + state.blockId + ' started.', 'ok');
    setStatus(trialStatus, '', null);
    nextTrial();
    pad.focus();
  }

  function nextTrial() {
    state.trialNumber += 1;
    if (state.trialNumber > TRIALS_PER_BLOCK) {
      endBlock(false);
      return;
    }
    state.acceptingInput = true;
    setPadState('Ready — perform the trigger here.', 'idle');
    promptLine.textContent =
      'Trial ' + state.trialNumber + ' of ' + TRIALS_PER_BLOCK + ' — stroke ' +
      state.prompts[state.trialNumber - 1].toUpperCase() + '.';
    updateButtons();
  }

  function endBlock(aborted) {
    state.padLive = false;
    state.acceptingInput = false;
    cancelGesture(false);
    var record = state.blocks[state.blocks.length - 1];
    record.endedAt = new Date().toISOString();
    record.aborted = Boolean(aborted);
    if (aborted) {
      var kept = [];
      state.trials.forEach(function (trial) {
        if (trial.block === record.block) {
          trial.discardedReason = 'block aborted';
          state.discarded.push(trial);
        } else {
          kept.push(trial);
        }
      });
      state.trials = kept;
    }
    promptLine.textContent = aborted
      ? 'Block ' + record.block + ' aborted — its trials moved to the discarded list.'
      : 'Block ' + record.block + ' complete (' + TRIALS_PER_BLOCK + ' trials).';
    setPadState(aborted ? 'Block aborted.' : 'Block complete.', 'idle');
    setStatus(
      trialStatus,
      aborted ? 'Block aborted.' : 'Block finished — results are below.',
      aborted ? 'warn' : 'ok'
    );
    updateButtons();
    renderResults();
    resultsCard.hidden = false;
    exportButton.focus();
  }

  function updateButtons() {
    skipButton.disabled = !state.padLive || !state.acceptingInput;
    redoButton.disabled = !state.padLive || blockTrials(state.blockId).length === 0;
    abortButton.disabled = !state.padLive;
  }

  /* ------------------------------------------------------- trial recording */

  function addTrialRow(trial) {
    var row = document.createElement('tr');
    var cells = [
      String(trial.trial),
      trial.prompt,
      yesNo(trial.armed),
      trial.pressToArmMs === null ? '—' : String(trial.pressToArmMs),
      yesNo(trial.nativeMenu),
      yesNo(trial.strokeCompleted),
      String(trial.gestureDurationMs)
    ];
    cells.forEach(function (value, index) {
      var cell = document.createElement(index === 0 ? 'th' : 'td');
      if (index === 0) cell.setAttribute('scope', 'row');
      cell.textContent = value;
      row.appendChild(cell);
    });
    trialRows.appendChild(row);
  }

  function commitPending() {
    window.clearTimeout(state.settleTimer);
    var trial = state.pending;
    if (!trial) return;
    state.pending = null;
    state.trials.push(trial);
    addTrialRow(trial);
    nextTrial();
  }

  function queueTrial(trial) {
    state.acceptingInput = false;
    state.pending = trial;
    updateButtons();
    window.clearTimeout(state.settleTimer);
    state.settleTimer = window.setTimeout(commitPending, SETTLE_MS);
  }

  function skipTrial() {
    if (!state.padLive || !state.acceptingInput) return;
    cancelGesture(false);
    var skipped = state.trialNumber;
    queueTrial({
      block: state.blockId,
      trial: skipped,
      mode: state.mode,
      device: state.device,
      prompt: state.prompts[skipped - 1],
      armed: false,
      pressToArmMs: null,
      nativeMenu: false,
      strokeCompleted: false,
      gestureDurationMs: 0,
      observedDirection: null,
      strokeDistancePx: 0,
      maxDistancePx: 0,
      menuSuppressed: false,
      holdSatisfied: false,
      movedBeforeHold: false,
      button: null,
      altKey: false,
      skipped: true,
      recordedAt: new Date().toISOString()
    });
    setStatus(trialStatus, 'Trial ' + skipped + ' skipped — recorded as not armed.', 'warn');
  }

  function redoLastTrial() {
    if (!state.padLive) return;
    commitPending();
    var current = blockTrials(state.blockId);
    if (current.length === 0) return;
    var last = current[current.length - 1];
    last.discardedReason = 'redone by participant';
    state.discarded.push(last);
    state.trials.splice(state.trials.indexOf(last), 1);
    if (trialRows.lastElementChild) trialRows.removeChild(trialRows.lastElementChild);
    state.trialNumber = last.trial - 1;
    nextTrial();
    setStatus(trialStatus, 'Trial ' + last.trial + ' discarded — repeat it.', 'warn');
    pad.focus();
  }

  /* -------------------------------------------------------------- gestures */

  function cancelGesture(announce) {
    window.clearTimeout(state.holdTimer);
    var gesture = state.gesture;
    state.gesture = null;
    if (!gesture) return;
    try {
      pad.releasePointerCapture(gesture.pointerId);
    } catch (error) {
      /* capture may already be gone */
    }
    setPadState(state.padLive ? 'Ready — perform the trigger here.' : 'Block complete.', 'idle');
    if (announce) setStatus(trialStatus, 'Attempt cancelled — try the trial again.', 'warn');
  }

  function isIntendedPress(event) {
    if (state.mode === 'right-drag') return event.button === 2;
    if (state.mode === 'alt-drag') return event.button === 0 && event.altKey;
    if (state.mode === 'long-press-drag') return event.button === 0 && !event.altKey;
    return false;
  }

  function canArm(gesture) {
    if (!gesture.intended) return false;
    if (state.mode === 'long-press-drag') return gesture.holdSatisfied && !gesture.movedBeforeHold;
    return true;
  }

  function armGesture(gesture, x, y) {
    gesture.armed = true;
    gesture.armX = x;
    gesture.armY = y;
    gesture.pressToArmMs = round(now() - gesture.startTime);
    if (state.mode === 'right-drag') {
      state.suppressMenuUntil = now() + MENU_SUPPRESS_WINDOW_MS;
    }
    setPadState('Armed — keep stroking, then release.', 'armed');
    if (gesture.trialNumber === null) {
      gesture.falseArm = true;
      state.strayArms.push({
        block: state.blockId,
        mode: state.mode,
        device: state.device,
        pressToArmMs: gesture.pressToArmMs,
        phase: state.padLive ? 'between-trials' : 'outside-block',
        at: new Date().toISOString()
      });
      setStatus(trialStatus, 'False arm recorded — capture armed with no trial active.', 'error');
    }
  }

  function onPointerDown(event) {
    if (!state.padLive || state.gesture) return;
    var intended = isIntendedPress(event);
    state.suppressMenuUntil = 0;

    var gesture = {
      pointerId: event.pointerId,
      button: event.button,
      altKey: event.altKey,
      intended: intended,
      trialNumber: intended && state.acceptingInput ? state.trialNumber : null,
      startX: event.clientX,
      startY: event.clientY,
      armX: null,
      armY: null,
      startTime: now(),
      armed: false,
      falseArm: false,
      pressToArmMs: null,
      holdSatisfied: false,
      movedBeforeHold: false,
      maxDistancePx: 0,
      nativeMenu: false,
      menuSuppressed: false
    };
    state.gesture = gesture;

    if (event.button === 0) event.preventDefault();
    pad.focus();
    try {
      pad.setPointerCapture(event.pointerId);
    } catch (error) {
      /* pointer capture is best-effort */
    }

    if (!intended) {
      setPadState('Ignored — that is not the ' + MODES[state.mode].label + ' trigger.', 'pressed');
      return;
    }

    setPadState(
      state.mode === 'long-press-drag'
        ? 'Holding — keep still for 400 ms…'
        : 'Pressed — move 10 px to arm.',
      'pressed'
    );

    if (state.mode === 'long-press-drag') {
      window.clearTimeout(state.holdTimer);
      state.holdTimer = window.setTimeout(function () {
        if (state.gesture !== gesture || gesture.movedBeforeHold) return;
        gesture.holdSatisfied = true;
        setPadState('Hold met — now stroke.', 'pressed');
      }, LONG_PRESS_MS);
    }
  }

  function onPointerMove(event) {
    var gesture = state.gesture;
    if (!gesture || event.pointerId !== gesture.pointerId) return;

    var dx = event.clientX - gesture.startX;
    var dy = event.clientY - gesture.startY;
    var distance = Math.sqrt(dx * dx + dy * dy);
    if (distance > gesture.maxDistancePx) gesture.maxDistancePx = distance;
    if (gesture.armed || distance < MOVE_THRESHOLD_PX) return;

    if (state.mode === 'long-press-drag' && !gesture.holdSatisfied) {
      if (!gesture.movedBeforeHold) {
        gesture.movedBeforeHold = true;
        window.clearTimeout(state.holdTimer);
        setPadState('Moved before the 400 ms hold — this attempt cannot arm.', 'pressed');
      }
      return;
    }
    if (canArm(gesture)) armGesture(gesture, event.clientX, event.clientY);
  }

  function onPointerUp(event) {
    var gesture = state.gesture;
    if (!gesture || event.pointerId !== gesture.pointerId) return;
    window.clearTimeout(state.holdTimer);
    state.gesture = null;
    try {
      pad.releasePointerCapture(gesture.pointerId);
    } catch (error) {
      /* capture may already be gone */
    }

    var durationMs = round(now() - gesture.startTime);
    var originX = gesture.armed ? gesture.armX : gesture.startX;
    var originY = gesture.armed ? gesture.armY : gesture.startY;
    var dx = event.clientX - originX;
    var dy = event.clientY - originY;
    var distance = Math.sqrt(dx * dx + dy * dy);
    var observed = directionOf(dx, dy);

    if (gesture.trialNumber === null) {
      state.strayPresses.push({
        block: state.blockId,
        mode: state.mode,
        device: state.device,
        button: gesture.button,
        altKey: gesture.altKey,
        intendedTrigger: gesture.intended,
        armed: gesture.armed,
        nativeMenu: gesture.nativeMenu,
        durationMs: durationMs,
        at: new Date().toISOString()
      });
      setPadState(state.padLive ? 'Ready — perform the trigger here.' : 'Block complete.', 'idle');
      if (!gesture.falseArm) {
        setStatus(
          trialStatus,
          gesture.intended
            ? 'Press ignored — no trial was awaiting input. Logged as a stray press.'
            : 'Press ignored — not the ' + MODES[state.mode].label +
              ' trigger. Logged as a stray press.',
          'warn'
        );
      }
      return;
    }

    var prompt = state.prompts[gesture.trialNumber - 1];
    var strokeCompleted = Boolean(gesture.armed && observed && observed === prompt);

    setPadState('Recording…', 'idle');
    queueTrial({
      block: state.blockId,
      trial: gesture.trialNumber,
      mode: state.mode,
      device: state.device,
      prompt: prompt,
      armed: gesture.armed,
      pressToArmMs: gesture.pressToArmMs,
      nativeMenu: gesture.nativeMenu,
      strokeCompleted: strokeCompleted,
      gestureDurationMs: durationMs,
      observedDirection: observed,
      strokeDistancePx: round(distance),
      maxDistancePx: round(gesture.maxDistancePx),
      menuSuppressed: gesture.menuSuppressed,
      holdSatisfied: gesture.holdSatisfied,
      movedBeforeHold: gesture.movedBeforeHold,
      button: gesture.button,
      altKey: gesture.altKey,
      skipped: false,
      recordedAt: new Date().toISOString()
    });

    var parts = [gesture.armed ? 'armed in ' + gesture.pressToArmMs + ' ms' : 'did not arm'];
    parts.push(strokeCompleted ? 'stroke ' + observed : 'stroke not completed');
    if (gesture.nativeMenu) parts.push('native menu appeared');
    setStatus(
      trialStatus,
      'Trial ' + gesture.trialNumber + ': ' + parts.join(', ') + '.',
      strokeCompleted && !gesture.nativeMenu ? 'ok' : 'warn'
    );
  }

  function onPointerCancel(event) {
    var gesture = state.gesture;
    if (!gesture || event.pointerId !== gesture.pointerId) return;
    cancelGesture(true);
  }

  /**
   * The 10 px gate: the native context menu is suppressed only once the pointer
   * has actually moved 10 px or more during a right-button press. A right-click
   * that stays under 10 px still opens the menu (SRS 2.4 constraint 3, FR-02).
   */
  function onContextMenu(event) {
    var gesture = state.gesture;
    var movedEnough =
      (gesture && gesture.intended && gesture.maxDistancePx >= MOVE_THRESHOLD_PX) ||
      now() < state.suppressMenuUntil;

    if (state.mode === 'right-drag' && movedEnough) {
      event.preventDefault();
      state.suppressMenuUntil = 0;
      if (gesture) gesture.menuSuppressed = true;
      if (state.pending) state.pending.menuSuppressed = true;
      return;
    }

    if (gesture) gesture.nativeMenu = true;
    if (state.pending) {
      state.pending.nativeMenu = true;
      setStatus(
        trialStatus,
        'Trial ' + state.pending.trial + ': native context menu appeared.',
        'warn'
      );
    }
  }

  function onPadKeyDown(event) {
    if (event.key === 'Escape' && state.gesture) cancelGesture(true);
  }

  /* --------------------------------------------------------------- results */

  function summarize(block) {
    var trials = blockTrials(block.block);
    var armed = trials.filter(function (trial) {
      return trial.armed;
    });
    var falseArms = state.strayArms.filter(function (entry) {
      return entry.block === block.block;
    });
    return {
      trials: trials.length,
      armedCount: armed.length,
      armRate: trials.length === 0 ? 0 : armed.length / trials.length,
      falseArmCount: falseArms.length,
      accidentalMenuCount: trials.filter(function (trial) {
        return trial.nativeMenu;
      }).length,
      strokeCompletedCount: trials.filter(function (trial) {
        return trial.strokeCompleted;
      }).length,
      medianPressToArmMs: median(
        armed.map(function (trial) {
          return trial.pressToArmMs;
        })
      ),
      medianGestureDurationMs: median(
        trials.map(function (trial) {
          return trial.gestureDurationMs;
        })
      )
    };
  }

  function renderResults() {
    summaryArea.textContent = '';
    var wrap = document.createElement('div');
    wrap.className = 'table-wrap';
    var table = document.createElement('table');
    table.className = 'data-table';

    var caption = document.createElement('caption');
    caption.textContent = 'Block summaries';
    table.appendChild(caption);

    var headings = [
      'Block',
      'Mode',
      'Device',
      'Trials',
      'Arm rate',
      'False arms',
      'Accidental menus',
      'Median press-to-arm (ms)',
      'Strokes completed'
    ];
    var thead = document.createElement('thead');
    var headRow = document.createElement('tr');
    headings.forEach(function (text) {
      var th = document.createElement('th');
      th.setAttribute('scope', 'col');
      th.textContent = text;
      headRow.appendChild(th);
    });
    thead.appendChild(headRow);
    table.appendChild(thead);

    var tbody = document.createElement('tbody');
    state.blocks.forEach(function (block) {
      var stats = summarize(block);
      var values = [
        String(block.block) + (block.aborted ? ' (aborted)' : ''),
        MODES[block.mode].label,
        block.device,
        String(stats.trials),
        Math.round(stats.armRate * 100) + '% (' + stats.armedCount + '/' + stats.trials + ')',
        String(stats.falseArmCount),
        String(stats.accidentalMenuCount),
        stats.medianPressToArmMs === null ? '—' : String(stats.medianPressToArmMs),
        String(stats.strokeCompletedCount)
      ];
      var row = document.createElement('tr');
      values.forEach(function (value, index) {
        var cell = document.createElement(index === 0 ? 'th' : 'td');
        if (index === 0) cell.setAttribute('scope', 'row');
        cell.textContent = value;
        row.appendChild(cell);
      });
      tbody.appendChild(row);
    });
    table.appendChild(tbody);
    wrap.appendChild(table);
    summaryArea.appendChild(wrap);

    var done = MODE_ORDER.filter(function (mode) {
      return state.blocks.some(function (block) {
        return block.mode === mode && !block.aborted;
      });
    });
    var progress = document.createElement('p');
    progress.className = 'help';
    progress.textContent =
      'Modes with a completed block: ' +
      (done.length === 0
        ? 'none yet'
        : done
            .map(function (mode) {
              return MODES[mode].label;
            })
            .join(', ')) +
      '. Trials recorded so far: ' + state.trials.length + '.';
    summaryArea.appendChild(progress);
  }

  /* ---------------------------------------------------------------- export */

  function buildPayload() {
    return {
      tool: 'prism-trigger-pilot',
      version: '1.0.0',
      exportedAt: new Date().toISOString(),
      thresholds: {
        moveThresholdPx: MOVE_THRESHOLD_PX,
        tokenThresholdPx: TOKEN_THRESHOLD_PX,
        longPressMs: LONG_PRESS_MS,
        trialsPerBlock: TRIALS_PER_BLOCK
      },
      environment: {
        userAgent: navigator.userAgent,
        language: navigator.language,
        devicePixelRatio: window.devicePixelRatio,
        screenWidth: window.screen ? window.screen.width : null,
        screenHeight: window.screen ? window.screen.height : null,
        pointerFine: window.matchMedia ? window.matchMedia('(pointer: fine)').matches : null
      },
      comfortNotes: state.notes,
      blocks: state.blocks.map(function (block) {
        return {
          block: block.block,
          mode: block.mode,
          device: block.device,
          startedAt: block.startedAt,
          endedAt: block.endedAt,
          aborted: block.aborted,
          summary: summarize(block)
        };
      }),
      trials: state.trials,
      discardedTrials: state.discarded,
      falseArms: state.strayArms,
      strayPresses: state.strayPresses
    };
  }

  function exportJson() {
    if (state.trials.length === 0 && state.discarded.length === 0) {
      setStatus(exportStatus, 'Nothing to export yet — run a block first.', 'error');
      return;
    }
    exportButton.disabled = true;
    exportButton.setAttribute('aria-busy', 'true');
    setStatus(exportStatus, 'Preparing export…', 'busy');

    window.setTimeout(function () {
      var text = '';
      try {
        text = JSON.stringify(buildPayload(), null, 2);
        exportText.value = text;
        var fileName =
          'prism-trigger-pilot-' + new Date().toISOString().replace(/[:.]/g, '-') + '.json';
        var url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
        var link = document.createElement('a');
        link.href = url;
        link.download = fileName;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        window.setTimeout(function () {
          URL.revokeObjectURL(url);
        }, 1000);
        setStatus(
          exportStatus,
          'Exported ' + fileName + ' — ' + state.trials.length + ' trials across ' +
            state.blocks.length + ' block(s). If your browser blocked the download, copy the JSON below.',
          'ok'
        );
      } catch (error) {
        exportText.value = text;
        exportFallback.open = true;
        setStatus(
          exportStatus,
          'Download failed (' + error.message + '). Copy the JSON from the box below instead.',
          'error'
        );
      } finally {
        exportButton.disabled = false;
        exportButton.removeAttribute('aria-busy');
      }
    }, 0);
  }

  /* ------------------------------------------------------------------ wire */

  setupForm.addEventListener('submit', startBlock);
  skipButton.addEventListener('click', skipTrial);
  redoButton.addEventListener('click', redoLastTrial);
  abortButton.addEventListener('click', function () {
    if (state.padLive) endBlock(true);
  });
  exportButton.addEventListener('click', exportJson);

  pad.addEventListener('pointerdown', onPointerDown);
  pad.addEventListener('pointermove', onPointerMove);
  pad.addEventListener('pointerup', onPointerUp);
  pad.addEventListener('pointercancel', onPointerCancel);
  pad.addEventListener('keydown', onPadKeyDown);
  pad.addEventListener('dragstart', function (event) {
    event.preventDefault();
  });
  document.addEventListener('contextmenu', onContextMenu, true);

  MODE_ORDER.forEach(function (mode) {
    var field = el('note-' + mode);
    field.addEventListener('input', function () {
      state.notes[mode] = field.value;
    });
  });

  updateButtons();
  setStatus(setupStatus, 'Pick an input device and a trigger mode, then start a block.', null);
})();
