/* =========================================================
   Glyca — glucose analyzer
   All copy lives in index.html. This file only calculates,
   fills in numbers ([data-out]) and shows/hides the matching
   messages ([data-show], [data-error]).
   ========================================================= */
(function () {
    'use strict';

    const TARGET_LOW = 70;
    const TARGET_HIGH = 130;
    const CV_STABLE = 36;
    const PREVIEW_LIMIT = 50;

    const SAMPLE = {
        values: '96, 142, 168, 131, 112, 104, 99, 152, 176, 138, 118, 109, 101, 64, 88, 121, 158, 145, 127, 114, 106, 98, 93, 102',
        times: '6:00 AM, 7:00 AM, 8:00 AM, 9:00 AM, 10:00 AM, 11:00 AM, 12:00 PM, 1:00 PM, 2:00 PM, 3:00 PM, 4:00 PM, 5:00 PM, 6:00 PM, 7:00 PM, 8:00 PM, 9:00 PM, 10:00 PM, 11:00 PM, 12:00 AM, 1:00 AM, 2:00 AM, 3:00 AM, 4:00 AM, 5:00 AM'
    };

    const $ = (id) => document.getElementById(id);
    const els = {
        dropzone: $('dropzone'),
        fileInput: $('fileInput'),
        preview: $('dataPreview'),
        previewBody: $('previewBody'),
        empty: $('emptyState'),
        loading: $('loading'),
        results: $('results'),
        chart: $('chart'),
        error: $('error'),
        values: $('glucoseValues'),
        times: $('timestamps'),
        manualBtn: $('analyzeManualBtn'),
        sampleBtn: $('sampleBtn'),
        tabUploadBtn: $('tabUploadBtn'),
        tabManualBtn: $('tabManualBtn'),
        tabUpload: $('tabUpload'),
        tabManual: $('tabManual')
    };

    if (!els.dropzone) return;

    let glucoseData = [];

    /* ---------- Helpers ---------- */
    const isNumeric = (v) => v !== '' && !isNaN(Number(v));
    const pct = (n, total) => (total ? (n / total) * 100 : 0);

    /** Write a value into every [data-out="key"] element. */
    function out(key, value) {
        document.querySelectorAll(`[data-out="${key}"]`).forEach((el) => { el.textContent = value; });
    }

    /** Show only the [data-show] elements whose key is in the active set. */
    function showOnly(scope, activeKeys) {
        scope.querySelectorAll('[data-show]').forEach((el) => {
            el.hidden = !activeKeys.has(el.dataset.show);
        });
    }

    /* ---------- Tabs ---------- */
    function setTab(which) {
        const upload = which === 'upload';
        els.tabUploadBtn.classList.toggle('is-active', upload);
        els.tabManualBtn.classList.toggle('is-active', !upload);
        els.tabUploadBtn.setAttribute('aria-selected', String(upload));
        els.tabManualBtn.setAttribute('aria-selected', String(!upload));
        els.tabUploadBtn.tabIndex = upload ? 0 : -1;
        els.tabManualBtn.tabIndex = upload ? -1 : 0;
        els.tabUpload.hidden = !upload;
        els.tabManual.hidden = upload;
    }

    els.tabUploadBtn.addEventListener('click', () => setTab('upload'));
    els.tabManualBtn.addEventListener('click', () => setTab('manual'));

    [els.tabUploadBtn, els.tabManualBtn].forEach((btn) => {
        btn.addEventListener('keydown', (e) => {
            if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
            const next = btn === els.tabUploadBtn ? els.tabManualBtn : els.tabUploadBtn;
            setTab(next === els.tabUploadBtn ? 'upload' : 'manual');
            next.focus();
        });
    });

    /* ---------- File upload ---------- */
    ['dragenter', 'dragover'].forEach((evt) =>
        els.dropzone.addEventListener(evt, (e) => {
            e.preventDefault();
            els.dropzone.classList.add('is-dragover');
        })
    );

    ['dragleave', 'drop'].forEach((evt) =>
        els.dropzone.addEventListener(evt, () => els.dropzone.classList.remove('is-dragover'))
    );

    els.dropzone.addEventListener('drop', (e) => {
        e.preventDefault();
        const file = e.dataTransfer.files[0];
        if (file) handleFile(file);
    });

    els.fileInput.addEventListener('change', (e) => {
        const file = e.target.files[0];
        if (file) handleFile(file);
        e.target.value = '';
    });

    function handleFile(file) {
        const reader = new FileReader();
        reader.onload = (e) => parseCSV(e.target.result);
        reader.onerror = () => showError('file-read');
        reader.readAsText(file);
    }

    function parseCSV(content) {
        const rows = content
            .split(/\r?\n/)
            .map((line) => line.trim())
            .filter(Boolean)
            .map((line) => line.split(/[,;\t]/).map((c) => c.trim().replace(/^"|"$/g, '')));

        if (!rows.length) return showError('file-empty');

        // If the first row is a header, use it to find the columns
        let glucoseCol = -1;
        let timeCol = -1;
        const first = rows[0];
        const hasHeader = first.some((c) => /[a-z]/i.test(c) && !isNumeric(c)) &&
            first.some((c) => /glucose|mg\/dl|mmol|reading|value|time|date/i.test(c));

        if (hasHeader) {
            glucoseCol = first.findIndex((c) => /glucose|mg\/dl|reading|value/i.test(c));
            timeCol = first.findIndex((c) => /time|date/i.test(c));
            rows.shift();
        }

        glucoseData = [];
        rows.forEach((cells) => {
            let value;
            if (glucoseCol > -1) {
                value = Number(cells[glucoseCol]);
            } else {
                // No usable header: take the last fully-numeric cell (so dates aren't read as values)
                const numeric = cells.filter(isNumeric);
                value = numeric.length ? Number(numeric[numeric.length - 1]) : NaN;
            }
            if (isNaN(value)) return;

            const timestamp = timeCol > -1 ? cells[timeCol] : cells.find((c) => !isNumeric(c));
            glucoseData.push({ value, timestamp: timestamp || `Reading ${glucoseData.length + 1}` });
        });

        if (glucoseData.length) {
            displayPreview();
            analyzeData();
        } else {
            showError('file-no-values');
        }
    }

    /* ---------- Manual entry ---------- */
    function analyzeManual() {
        const raw = els.values.value.trim();
        if (!raw) return showError('no-input');

        const values = raw.split(/[,\s]+/).map(Number).filter((v) => !isNaN(v) && v > 0);
        if (!values.length) return showError('no-values');

        const timesRaw = els.times.value.trim();
        const times = timesRaw ? timesRaw.split(',').map((t) => t.trim()) : [];

        glucoseData = values.map((value, i) => ({ value, timestamp: times[i] || `Reading ${i + 1}` }));

        displayPreview();
        analyzeData();
    }

    els.manualBtn.addEventListener('click', analyzeManual);

    els.sampleBtn.addEventListener('click', () => {
        setTab('manual');
        els.values.value = SAMPLE.values;
        els.times.value = SAMPLE.times;
        analyzeManual();
    });

    /* ---------- Preview table (user data, built with DOM nodes) ---------- */
    function displayPreview() {
        const frag = document.createDocumentFragment();
        glucoseData.slice(0, PREVIEW_LIMIT).forEach((d) => {
            const tr = document.createElement('tr');
            const t = document.createElement('td');
            const v = document.createElement('td');
            t.textContent = d.timestamp;
            v.textContent = d.value;
            tr.append(t, v);
            frag.appendChild(tr);
        });
        els.previewBody.replaceChildren(frag);

        out('count', glucoseData.length);
        out('preview-note', glucoseData.length > PREVIEW_LIMIT ? ` · first ${PREVIEW_LIMIT} shown` : '');
        els.preview.hidden = false;
    }

    /* ---------- Analysis ---------- */
    function analyzeData() {
        els.error.hidden = true;
        els.empty.hidden = true;
        els.results.hidden = true;
        els.loading.hidden = false;

        if (window.matchMedia('(max-width: 1080px)').matches) {
            els.loading.closest('.panel').scrollIntoView({ behavior: 'smooth', block: 'start' });
        }

        setTimeout(() => {
            const stats = calculateStats();
            renderResults(stats);
            els.loading.hidden = true;
        }, 800);
    }

    function calculateStats() {
        const values = glucoseData.map((d) => d.value);
        const n = values.length;
        const average = values.reduce((a, b) => a + b, 0) / n;
        const variance = values.reduce((acc, v) => acc + (v - average) ** 2, 0) / n;
        const stdDev = Math.sqrt(variance);
        const inRange = values.filter((v) => v >= TARGET_LOW && v <= TARGET_HIGH).length;
        const high = values.filter((v) => v > TARGET_HIGH).length;
        const low = values.filter((v) => v < TARGET_LOW).length;

        return {
            n, average, stdDev, inRange, high, low,
            min: Math.min(...values),
            max: Math.max(...values),
            timeInRange: pct(inRange, n),
            cv: average ? (stdDev / average) * 100 : 0
        };
    }

    /** Decide which pre-written messages in index.html apply. */
    function pickMessages(s) {
        const keys = new Set();

        keys.add(s.cv < CV_STABLE ? 'cv-stable' : 'cv-high');

        if (s.timeInRange >= 70) keys.add('overall-excellent');
        else if (s.timeInRange >= 50) keys.add('overall-good');
        else keys.add('overall-variable');

        if (s.high > s.n * 0.3) { keys.add('pattern-high'); keys.add('alert-high'); }
        if (s.low > 0) { keys.add('pattern-low'); keys.add('alert-low'); }
        keys.add(s.cv > CV_STABLE ? 'pattern-variable' : 'pattern-stable');

        if (s.average > TARGET_HIGH) keys.add('rec-avg-high');
        else if (s.average < 100) keys.add('rec-avg-low');
        else keys.add('rec-avg-ok');

        if (s.high > 0) keys.add('rec-highs');
        if (s.low > 0) keys.add('rec-lows');

        return keys;
    }

    function renderResults(s) {
        const lowPct = pct(s.low, s.n);
        const inPct = pct(s.inRange, s.n);
        const highPct = pct(s.high, s.n);

        out('average', s.average.toFixed(1));
        out('tir', s.timeInRange.toFixed(0));
        out('cv', s.cv.toFixed(1));
        out('min', s.min);
        out('max', s.max);
        out('count', s.n);
        out('in', s.inRange);
        out('high', s.high);
        out('low', s.low);
        out('sd', s.stdDev.toFixed(1));
        out('low-pct', lowPct.toFixed(0));
        out('in-pct', inPct.toFixed(0));
        out('high-pct', highPct.toFixed(0));
        out('low-pct-1', lowPct.toFixed(1));
        out('in-pct-1', inPct.toFixed(1));
        out('high-pct-1', highPct.toFixed(1));

        const bars = { low: lowPct, in: inPct, high: highPct };
        els.results.querySelectorAll('[data-bar]').forEach((bar) => {
            const w = bars[bar.dataset.bar];
            bar.style.width = `${w}%`;
            bar.hidden = w === 0;
        });

        showOnly(els.results, pickMessages(s));
        drawChart();

        els.results.hidden = false;
    }

    /* ---------- Chart (inline SVG, built with DOM nodes) ---------- */
    const SVG_NS = 'http://www.w3.org/2000/svg';

    function svgEl(tag, attrs, text) {
        const el = document.createElementNS(SVG_NS, tag);
        Object.entries(attrs || {}).forEach(([k, v]) => el.setAttribute(k, v));
        if (text != null) el.textContent = text;
        return el;
    }

    function drawChart() {
        const W = 640, H = 220;
        const pad = { t: 12, r: 12, b: 26, l: 34 };
        const values = glucoseData.map((d) => d.value);
        const n = values.length;

        const yMin = Math.min(40, Math.floor((Math.min(...values) - 10) / 10) * 10);
        const yMax = Math.max(200, Math.ceil((Math.max(...values) + 10) / 10) * 10);
        const x = (i) => pad.l + (n === 1 ? (W - pad.l - pad.r) / 2 : (i / (n - 1)) * (W - pad.l - pad.r));
        const y = (v) => pad.t + (1 - (v - yMin) / (yMax - yMin)) * (H - pad.t - pad.b);

        const svg = svgEl('svg', {
            viewBox: `0 0 ${W} ${H}`,
            role: 'img',
            'aria-label': `Line chart of ${n} glucose readings with the target range highlighted`
        });

        const defs = svgEl('defs');
        const grad = svgEl('linearGradient', { id: 'chartFill', x1: 0, x2: 0, y1: 0, y2: 1 });
        grad.append(
            svgEl('stop', { offset: '0%', 'stop-color': '#1d4f9a', 'stop-opacity': '.18' }),
            svgEl('stop', { offset: '100%', 'stop-color': '#1d4f9a', 'stop-opacity': '0' })
        );
        defs.appendChild(grad);
        svg.appendChild(defs);

        for (let t = Math.ceil(yMin / 40) * 40; t <= yMax; t += 40) {
            svg.append(
                svgEl('line', { class: 'grid', x1: pad.l, x2: W - pad.r, y1: y(t), y2: y(t) }),
                svgEl('text', { class: 'axis', x: pad.l - 8, y: y(t) + 3, 'text-anchor': 'end' }, t)
            );
        }

        svg.append(
            svgEl('rect', { class: 'band', x: pad.l, width: W - pad.l - pad.r, y: y(TARGET_HIGH), height: y(TARGET_LOW) - y(TARGET_HIGH), rx: 4 }),
            svgEl('line', { class: 'band-line', x1: pad.l, x2: W - pad.r, y1: y(TARGET_HIGH), y2: y(TARGET_HIGH) }),
            svgEl('line', { class: 'band-line', x1: pad.l, x2: W - pad.r, y1: y(TARGET_LOW), y2: y(TARGET_LOW) })
        );

        const pts = values.map((v, i) => [x(i).toFixed(1), y(v).toFixed(1)]);
        const line = pts.map((p, i) => `${i ? 'L' : 'M'}${p[0]},${p[1]}`).join('');
        const area = `${line}L${pts[n - 1][0]},${H - pad.b}L${pts[0][0]},${H - pad.b}Z`;
        svg.append(svgEl('path', { class: 'area', d: area }), svgEl('path', { class: 'line', d: line }));

        if (n <= 60) {
            values.forEach((v, i) => {
                const cls = v > TARGET_HIGH ? 'dot is-high' : v < TARGET_LOW ? 'dot is-low' : 'dot';
                const dot = svgEl('circle', { class: cls, cx: pts[i][0], cy: pts[i][1], r: 3.2 });
                dot.appendChild(svgEl('title', null, `${glucoseData[i].timestamp}: ${v} mg/dL`));
                svg.appendChild(dot);
            });
        }

        const labelIdx = n > 2 ? [0, Math.floor((n - 1) / 2), n - 1] : [...Array(n).keys()];
        labelIdx.forEach((i, k) => {
            const anchor = labelIdx.length === 1 ? 'middle' : k === 0 ? 'start' : k === labelIdx.length - 1 ? 'end' : 'middle';
            const label = String(glucoseData[i].timestamp);
            svg.appendChild(svgEl('text', { class: 'axis', x: x(i), y: H - 6, 'text-anchor': anchor },
                label.length > 14 ? label.slice(0, 13) + '…' : label));
        });

        els.chart.replaceChildren(svg);
    }

    /* ---------- Errors ---------- */
    function showError(key) {
        els.error.querySelectorAll('[data-error]').forEach((p) => { p.hidden = p.dataset.error !== key; });
        els.error.hidden = false;
        els.loading.hidden = true;
        if (els.results.hidden) els.empty.hidden = false;
    }
})();
