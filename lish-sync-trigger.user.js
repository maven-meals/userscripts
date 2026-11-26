// ==UserScript==
// @name         Lish Sync Trigger
// @namespace    http://mavenmeals.com/
// @version      2.6
// @description  Floating button to trigger Kumquat pipeline (Lish scrape → Galley sync → RDS refresh). Available on both the Lish dashboard and Galley admin.
// @author       owlhollowintegrations.com
// @match        https://www.lishfood.com/*
// @match        https://app.galleysolutions.com/*
// @grant        GM_xmlhttpRequest
// @grant        GM_addStyle
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_deleteValue
// @connect      9tj3lc44dl.execute-api.us-east-1.amazonaws.com
// @connect      n3v5m3yab5.execute-api.us-east-1.amazonaws.com
// @updateURL    https://raw.githubusercontent.com/maven-meals/userscripts/main/lish-sync-trigger.user.js
// @downloadURL  https://raw.githubusercontent.com/maven-meals/userscripts/main/lish-sync-trigger.user.js
// ==/UserScript==

(function() {
    'use strict';

    // --- Kumquat pipeline endpoints ---
    // pipeline-trigger returns immediately with an execution_arn; we then
    // poll pipeline-status every 3s until SFN reaches a terminal state.
    const TRIGGER_URL = 'https://9tj3lc44dl.execute-api.us-east-1.amazonaws.com/prod/pipeline-trigger';
    const STATUS_URL  = 'https://n3v5m3yab5.execute-api.us-east-1.amazonaws.com/prod/pipeline-status';

    // pipeline-trigger (MAV-994) and pipeline-status (MAV-1032) require an
    // x-api-key header. It is the same key as the Create Recipe button. The
    // key is NOT in this file: Tampermonkey stores it per browser. The first
    // click asks for it once.
    const API_KEY_NAME = 'pipelineApiKey';

    function getApiKey() {
        var key = GM_getValue(API_KEY_NAME, '');
        if (!key) {
            key = (window.prompt('Paste the Maven API key (the same key as Create Recipe; one-time setup):') || '').trim();
            if (key) {
                GM_setValue(API_KEY_NAME, key);
            }
        }
        return key;
    }

    // Kumquat brand colors
    const C = {
        kumquat:  '#D97B2A',
        light:    '#E89B52',
        rind:     '#B8601A',
        bark:     '#1E1C19',
        leaf:     '#5E7E4C',
        cream:    '#FAF8F4',
        error:    '#C04B3A',
    };

    // --- SVG icon builders (safe DOM construction, no innerHTML) ---

    function createSvgElement(tag, attrs) {
        const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
        Object.entries(attrs).forEach(function(pair) { el.setAttribute(pair[0], pair[1]); });
        return el;
    }

    function buildKumquatIcon() {
        const svg = createSvgElement('svg', {
            viewBox: '0 0 200 200', width: '26', height: '26', fill: 'none',
        });
        svg.appendChild(createSvgElement('ellipse', {
            cx: '100', cy: '110', rx: '54', ry: '64', fill: 'white',
        }));
        svg.appendChild(createSvgElement('ellipse', {
            cx: '100', cy: '48', rx: '12', ry: '5', fill: 'rgba(255,255,255,0.6)',
        }));
        svg.appendChild(createSvgElement('path', {
            d: 'M100 43 C98 32 100 22 104 18',
            stroke: 'white', 'stroke-width': '2.5', 'stroke-linecap': 'round', fill: 'none',
        }));
        svg.appendChild(createSvgElement('path', {
            d: 'M104 18 C108 14 118 12 124 16 C130 20 126 28 118 28 C112 28 106 24 104 20Z',
            fill: 'white',
        }));
        return svg;
    }

    function buildCheckIcon() {
        const svg = createSvgElement('svg', {
            viewBox: '0 0 24 24', width: '26', height: '26', fill: 'none',
            stroke: 'white', 'stroke-width': '2.5', 'stroke-linecap': 'round', 'stroke-linejoin': 'round',
        });
        svg.appendChild(createSvgElement('polyline', { points: '20 6 9 17 4 12' }));
        return svg;
    }

    function buildErrorIcon() {
        const svg = createSvgElement('svg', {
            viewBox: '0 0 24 24', width: '26', height: '26', fill: 'none',
            stroke: 'white', 'stroke-width': '2.5', 'stroke-linecap': 'round', 'stroke-linejoin': 'round',
        });
        svg.appendChild(createSvgElement('circle', { cx: '12', cy: '12', r: '10' }));
        svg.appendChild(createSvgElement('line', { x1: '12', y1: '8', x2: '12', y2: '12' }));
        svg.appendChild(createSvgElement('line', { x1: '12', y1: '16', x2: '12.01', y2: '16' }));
        return svg;
    }

    function setButtonIcon(btn, iconBuilder) {
        while (btn.firstChild) { btn.removeChild(btn.firstChild); }
        btn.appendChild(iconBuilder());
    }

    // --- Styles ---

    GM_addStyle(`
        @import url('https://fonts.googleapis.com/css2?family=Outfit:wght@400;500;600&display=swap');

        #lish-sync-fab {
            position: fixed;
            bottom: 28px;
            right: 28px;
            z-index: 99999;
            display: flex;
            flex-direction: column;
            align-items: flex-end;
            gap: 10px;
            font-family: 'Outfit', system-ui, -apple-system, sans-serif;
        }

        #lish-sync-status {
            background: ${C.bark};
            color: ${C.cream};
            padding: 8px 14px;
            border-radius: 20px;
            font-size: 13px;
            font-weight: 500;
            letter-spacing: 0.2px;
            opacity: 0;
            transform: translateY(6px);
            transition: opacity 0.25s ease, transform 0.25s ease;
            pointer-events: none;
            white-space: nowrap;
            box-shadow: 0 2px 8px rgba(0,0,0,0.15);
        }

        #lish-sync-status.visible {
            opacity: 1;
            transform: translateY(0);
        }

        #lish-sync-btn {
            width: 56px;
            height: 56px;
            border-radius: 50%;
            border: none;
            cursor: pointer;
            background: ${C.kumquat};
            display: flex;
            align-items: center;
            justify-content: center;
            box-shadow: 0 4px 14px rgba(0,0,0,0.25);
            transition: background 0.2s, box-shadow 0.2s, transform 0.1s;
            outline: none;
            padding: 0;
        }

        #lish-sync-btn:hover:not(:disabled) {
            background: ${C.light};
            box-shadow: 0 6px 18px rgba(0,0,0,0.3);
            transform: scale(1.05);
        }

        #lish-sync-btn:active:not(:disabled) {
            transform: scale(0.97);
        }

        #lish-sync-btn:disabled {
            cursor: not-allowed;
            box-shadow: 0 2px 8px rgba(0,0,0,0.15);
        }

        #lish-sync-btn.spinning {
            background: ${C.rind};
        }

        #lish-sync-btn.success {
            background: ${C.leaf};
        }

        #lish-sync-btn.error {
            background: ${C.error};
        }

        @keyframes lish-pulse {
            0%, 100% { transform: scale(1); }
            50% { transform: scale(1.08); }
        }

        #lish-sync-btn.spinning {
            animation: lish-pulse 1.2s ease-in-out infinite;
        }
    `);

    // --- UI ---

    let resetTimer = null;

    function buildFAB() {
        // Cheap idempotence guard. buildFAB is called once per document load,
        // so this is unreachable today — it exists so that adding a re-mount
        // trigger later (Galley is a SPA; if it ever tears down body children
        // the button would vanish until a reload) can't produce two stacked
        // buttons. It is NOT itself SPA-navigation handling.
        if (document.getElementById('lish-sync-fab')) return;

        const container = document.createElement('div');
        container.id = 'lish-sync-fab';

        const status = document.createElement('div');
        status.id = 'lish-sync-status';

        const btn = document.createElement('button');
        btn.id = 'lish-sync-btn';
        btn.title = 'Sync Lish \u2192 Galley';
        btn.appendChild(buildKumquatIcon());

        container.appendChild(status);
        container.appendChild(btn);
        document.body.appendChild(container);

        btn.addEventListener('click', handleTrigger);
    }

    function setStatus(message, visible) {
        const el = document.getElementById('lish-sync-status');
        if (!el) return;
        el.textContent = message;
        if (visible) {
            el.classList.add('visible');
        } else {
            el.classList.remove('visible');
        }
    }

    function resetButton() {
        const btn = document.getElementById('lish-sync-btn');
        if (!btn) return;
        btn.classList.remove('success', 'error', 'spinning');
        setButtonIcon(btn, buildKumquatIcon);
        btn.disabled = false;
        setStatus('', false);
    }

    function handleTrigger() {
        const btn = document.getElementById('lish-sync-btn');
        if (!btn || btn.disabled) return;

        if (resetTimer) {
            clearTimeout(resetTimer);
            resetTimer = null;
        }

        var apiKey = getApiKey();
        if (!apiKey) {
            showError('No API key set. Click again to enter it.');
            return;
        }

        // Spinning state
        btn.disabled = true;
        btn.classList.remove('success', 'error');
        btn.classList.add('spinning');
        setButtonIcon(btn, buildKumquatIcon);
        setStatus('Starting pipeline...', true);

        console.log('[Kumquat] Triggering pipeline...');

        GM_xmlhttpRequest({
            method: 'POST',
            url: TRIGGER_URL,
            headers: { 'Content-Type': 'application/json', 'x-api-key': apiKey },
            data: JSON.stringify({ source: 'tampermonkey', user: 'lish-admin' }),
            timeout: 15000,

            onload: function(response) {
                // 401 or 403 comes from the key check, so drop the stored key.
                // The next click asks for it again.
                if (response.status === 401 || response.status === 403) {
                    GM_deleteValue(API_KEY_NAME);
                    btn.classList.remove('spinning');
                    btn.disabled = false;
                    showError('The API key was rejected. Click again to enter it.');
                    return;
                }

                var data;
                try {
                    data = JSON.parse(response.responseText);
                } catch (e) {
                    btn.classList.remove('spinning');
                    btn.disabled = false;
                    showError('Bad response from server');
                    return;
                }

                if (response.status === 409) {
                    // Pipeline already running — attach to it
                    setStatus('Already running, attaching...', true);
                    pollStatus(btn, data.execution_arn, apiKey);
                    return;
                }

                if (response.status !== 200 || !data.success) {
                    btn.classList.remove('spinning');
                    btn.disabled = false;
                    showError(data.error || 'Error ' + response.status);
                    return;
                }

                setStatus('Pipeline running...', true);
                pollStatus(btn, data.execution_arn, apiKey);
            },

            onerror: function(err) {
                btn.classList.remove('spinning');
                btn.disabled = false;
                showError('Network error — check ad blocker / Privacy Badger');
                console.error('[Kumquat] Network error:', err);
            },

            ontimeout: function() {
                btn.classList.remove('spinning');
                btn.disabled = false;
                showError('Trigger request timed out');
            },
        });
    }

    // Polls pipeline-status every 3s until SFN reaches a terminal state.
    // Safety cap: 15 minutes (matches the web UI cap).
    function pollStatus(btn, executionArn, apiKey) {
        var deadline = Date.now() + 15 * 60 * 1000;
        var poll = function() {
            if (Date.now() > deadline) {
                btn.classList.remove('spinning');
                btn.disabled = false;
                showError('Pipeline polling timed out');
                return;
            }
            GM_xmlhttpRequest({
                method: 'GET',
                url: STATUS_URL + '?execution_arn=' + encodeURIComponent(executionArn),
                headers: { 'x-api-key': apiKey },
                timeout: 10000,
                onload: function(response) {
                    // 401 or 403 comes from the key check. Stop the poll: a
                    // retry with the same key gets the same answer.
                    if (response.status === 401 || response.status === 403) {
                        GM_deleteValue(API_KEY_NAME);
                        btn.classList.remove('spinning');
                        btn.disabled = false;
                        showError('The API key was rejected while checking progress. The pipeline may still run. Click again to enter the key.');
                        return;
                    }
                    var data;
                    try { data = JSON.parse(response.responseText); }
                    catch (e) { setTimeout(poll, 3000); return; }

                    var stages = data.stages || [];
                    // Read the stage count off the response rather than
                    // hard-coding it. The pipeline gained a 7th stage in
                    // MAV-548 and this script is distributed by gist, so a
                    // literal here goes stale on every browser that has not
                    // pulled the update yet.
                    var total = stages.length;
                    var completedOrSkipped = stages.filter(function(s) {
                        return s.status === 'succeeded' || s.status === 'skipped' || s.status === 'failed';
                    }).length;
                    var running = stages.find(function(s) { return s.status === 'running'; });
                    if (running) {
                        setStatus(running.name + ' (' + running.index + '/' + total + ')...', true);
                    } else if (data.status === 'RUNNING') {
                        setStatus('Pipeline running (' + completedOrSkipped + '/' + total + ')...', true);
                    }

                    var terminal = data.status === 'SUCCEEDED' || data.status === 'FAILED'
                        || data.status === 'TIMED_OUT' || data.status === 'ABORTED';
                    if (!terminal) { setTimeout(poll, 3000); return; }

                    btn.classList.remove('spinning');
                    btn.disabled = false;

                    // MAV-549: per-order problems from ProcessResults —
                    // orders that errored, or synced MISSING unmapped items.
                    // Computed BEFORE the status branch: a genuinely FAILED
                    // execution can still carry committed short orders, and
                    // an all-green SUCCEEDED run can carry these too; either
                    // way, saying nothing would repeat the failure Kim
                    // reported (orders silently absent / short in Galley
                    // until the next morning's digest).
                    var problems = data.problems || [];
                    var problemsText = problems.map(function(p) {
                        var items = p.unmapped_items || [];
                        var shown = items.slice(0, 3).join(', ');
                        if (items.length > 3) {
                            shown += ' +' + (items.length - 3) + ' more';
                        }
                        var what = p.kind === 'partial'
                            ? 'synced MISSING'
                            : 'failed to sync ('
                                + (p.reason || 'error') + ')'
                                + (items.length ? ' — no Galley product for' : '');
                        var extra = (!items.length && p.error && p.error !== p.reason)
                            ? ' — ' + p.error : '';
                        return p.order_code + ' ' + what + (shown ? ': ' + shown : '') + extra;
                    }).join('; ');

                    if (data.status === 'SUCCEEDED') {
                        var failed = stages.filter(function(s) { return s.status === 'failed'; });
                        var skipped = stages.filter(function(s) { return s.status === 'skipped'; }).length;
                        var msg;
                        if (failed.length) {
                            // A stage can fail inside a SUCCEEDED execution:
                            // "Adding recipes to menus" (MAV-548) is caught
                            // onward rather than failing the pipeline. Saying
                            // "Done!" there would hide that the orders are in
                            // Galley but not yet on the week's menu — which is
                            // exactly the thing the user pressed this for.
                            // Per-order problems must still ride along: a
                            // compound-failure run (short order AND failed
                            // menu stage) is the one most likely to have both,
                            // and dropping the problems here would degrade
                            // them back to next-day discovery.
                            btn.classList.add('error');
                            setButtonIcon(btn, buildErrorIcon);
                            msg = 'Synced, but ' + failed[0].name.toLowerCase() + ' failed'
                                + (problemsText ? '; also: ' + problemsText : '');
                        } else if (problems.length) {
                            btn.classList.add('error');
                            setButtonIcon(btn, buildErrorIcon);
                            msg = 'Done, but ' + problemsText;
                        } else {
                            btn.classList.add('success');
                            setButtonIcon(btn, buildCheckIcon);
                            msg = skipped > 0
                                ? 'Done! (' + skipped + ' stages skipped — no changes)'
                                : 'Done! All ' + total + ' stages completed';
                        }
                        setStatus(msg, true);
                        console.log('[Kumquat] Success:', data);
                        resetTimer = setTimeout(
                            resetButton,
                            (failed.length || problems.length) ? 15000 : 8000
                        );
                    } else {
                        var failedStage = stages.find(function(s) { return s.status === 'failed'; });
                        var errMsg = failedStage
                            ? failedStage.name + ' failed: ' + (failedStage.cause || failedStage.error || 'unknown')
                            : 'Pipeline ' + data.status;
                        // Problems ride along on genuinely failed executions
                        // too: ProcessResults may have committed short orders
                        // before a later stage killed the run.
                        if (problemsText) errMsg += '; also: ' + problemsText;
                        showError(errMsg);
                    }
                },
                onerror: function() { setTimeout(poll, 3000); },
                ontimeout: function() { setTimeout(poll, 3000); },
            });
        };
        poll();
    }

    function showError(message) {
        var btn = document.getElementById('lish-sync-btn');
        if (btn) {
            btn.classList.add('error');
            setButtonIcon(btn, buildErrorIcon);
        }
        setStatus(message, true);
        console.error('[Lish Sync]', message);
        resetTimer = setTimeout(resetButton, 10000);
    }

    // --- Initialize ---

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', buildFAB);
    } else {
        buildFAB();
    }
})();
