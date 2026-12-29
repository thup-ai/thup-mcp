export const COMPARE_APP_URI = "ui://thup-ai/compare-preview.html";
export const MCP_APP_MIME_TYPE = "text/html;profile=mcp-app";

export interface StandaloneCompareHtmlOptions {
  title: string;
  beforeSrc: string;
  afterSrc: string;
  beforeDimensions?: string | null;
  afterDimensions?: string | null;
  imageSize?: string | null;
  denoiseMode?: string | null;
}

function escapeHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function sharedCompareStyles(): string {
  return `
    :root {
      --bg: var(--color-background-primary, #0d1117);
      --panel: var(--color-background-secondary, #141a23);
      --panel-alt: var(--color-background-tertiary, #1b2330);
      --border: var(--color-border-primary, #2b3545);
      --text: var(--color-text-primary, #f1f5f9);
      --muted: var(--color-text-secondary, #9aa8bc);
      --accent: #f1a650;
      --teal: #2dd4bf;
      --font: var(--font-sans, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif);
    }
    * { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 0;
      background: var(--bg);
      color: var(--text);
      font-family: var(--font);
      -webkit-font-smoothing: antialiased;
    }
    .wrap {
      max-width: 1080px;
      margin: 0 auto;
      padding: 12px;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    .bar {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      background: var(--panel);
      border: 1px solid var(--border);
      border-radius: 10px;
      padding: 8px 12px;
    }
    .brand {
      display: flex;
      align-items: center;
      gap: 8px;
      font-size: 13px;
      font-weight: 600;
    }
    .badge {
      font-size: 11px;
      font-weight: 700;
      color: #0d1117;
      background: var(--accent);
      padding: 2px 7px;
      border-radius: 5px;
      letter-spacing: 0.02em;
    }
    .controls {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px;
    }
    .seg {
      display: inline-flex;
      background: var(--panel-alt);
      border: 1px solid var(--border);
      border-radius: 7px;
      padding: 2px;
      gap: 2px;
    }
    button.btn {
      appearance: none;
      border: 0;
      background: transparent;
      color: var(--muted);
      font: 600 11.5px/1 var(--font);
      padding: 6px 9px;
      border-radius: 5px;
      cursor: pointer;
      transition: background 120ms ease, color 120ms ease;
    }
    button.btn:hover { color: var(--text); }
    button.btn.active {
      background: var(--accent);
      color: #0d1117;
    }
    .stage-card {
      position: relative;
      background: #090c11;
      border: 1px solid var(--border);
      border-radius: 10px;
      overflow: hidden;
      user-select: none;
      touch-action: none;
    }
    .stage {
      position: relative;
      width: 100%;
      margin: 0 auto;
      display: grid;
      place-items: center;
      overflow: hidden;
      min-height: 220px;
      max-height: 76vh;
    }
    .viewport {
      position: relative;
      width: 100%;
      transform-origin: center center;
      will-change: transform;
    }
    .split-frame {
      position: relative;
      width: 100%;
      display: block;
      line-height: 0;
    }
    .split-frame img {
      width: 100%;
      height: auto;
      max-height: 76vh;
      object-fit: contain;
      display: block;
      pointer-events: none;
    }
    .after-layer {
      position: relative;
      width: 100%;
    }
    .before-layer {
      position: absolute;
      inset: 0;
      overflow: hidden;
      clip-path: inset(0 calc(100% - var(--pos, 50%)) 0 0);
    }
    .before-layer img {
      width: 100%;
      height: 100%;
      object-fit: contain;
    }
    .divider {
      position: absolute;
      top: 0;
      bottom: 0;
      left: var(--pos, 50%);
      width: 2px;
      background: var(--accent);
      transform: translateX(-1px);
      pointer-events: none;
      box-shadow: 0 0 0 1px rgba(13, 17, 23, 0.55);
    }
    .handle {
      position: absolute;
      top: 50%;
      left: 50%;
      transform: translate(-50%, -50%);
      width: 30px;
      height: 30px;
      border-radius: 999px;
      background: var(--accent);
      color: #0d1117;
      border: 2px solid #0d1117;
      display: grid;
      place-items: center;
      font-size: 12px;
      font-weight: 800;
      box-shadow: 0 4px 12px rgba(0, 0, 0, 0.45);
    }
    .side-grid {
      display: none;
      grid-template-columns: 1fr 1fr;
      gap: 8px;
      padding: 8px;
      width: 100%;
    }
    .stage-card.mode-side .split-frame { display: none; }
    .stage-card.mode-side .side-grid { display: grid; }
    .side-pane {
      position: relative;
      background: #0d1117;
      border: 1px solid var(--border);
      border-radius: 7px;
      overflow: hidden;
      line-height: 0;
    }
    .side-pane img {
      width: 100%;
      height: auto;
      max-height: 70vh;
      object-fit: contain;
      display: block;
    }
    .pill {
      position: absolute;
      top: 10px;
      z-index: 4;
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 4px 9px;
      border-radius: 6px;
      background: rgba(13, 17, 23, 0.84);
      border: 1px solid rgba(255, 255, 255, 0.14);
      color: #f8fafc;
      font-size: 11px;
      font-weight: 600;
      pointer-events: none;
      backdrop-filter: blur(4px);
    }
    .pill.left { left: 10px; }
    .pill.right { right: 10px; }
    .dot {
      width: 7px;
      height: 7px;
      border-radius: 999px;
    }
    .dot.before { background: #ef6262; }
    .dot.after { background: var(--teal); }
    .stage-card.peeking .before-layer { clip-path: inset(0 0 0 0); }
    .stage-card.peeking .divider { opacity: 0; }
    .foot {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      font-size: 11.5px;
      color: var(--muted);
      padding: 2px 4px;
    }
    .foot a {
      color: var(--accent);
      text-decoration: none;
      font-weight: 600;
    }
    .foot a:hover { text-decoration: underline; }
    .status-box {
      padding: 28px 18px;
      text-align: center;
      color: var(--muted);
      font-size: 13px;
      line-height: 1.5;
    }
    .status-box strong { color: var(--text); display: block; margin-bottom: 4px; }
  `;
}

function sharedCompareScript(): string {
  return `
    function initCompareWidget(root) {
      const card = root.querySelector('.stage-card');
      const stage = root.querySelector('.stage');
      const viewport = root.querySelector('.viewport');
      const splitFrame = root.querySelector('.split-frame');
      let pos = 50;
      let zoom = 1;
      let panX = 0;
      let panY = 0;
      let draggingSlider = false;
      let draggingPan = false;
      let lastX = 0;
      let lastY = 0;

      function applyPos(pct) {
        pos = Math.max(0, Math.min(100, pct));
        splitFrame.style.setProperty('--pos', pos.toFixed(2) + '%');
      }

      function applyTransform() {
        if (zoom <= 1) { panX = 0; panY = 0; }
        viewport.style.transform = 'translate(' + panX + 'px,' + panY + 'px) scale(' + zoom + ')';
        stage.style.cursor = card.classList.contains('mode-side')
          ? (zoom > 1 ? 'grab' : 'default')
          : (zoom > 1 ? 'grab' : 'ew-resize');
      }

      function updateFromClientX(clientX) {
        const rect = splitFrame.getBoundingClientRect();
        if (rect.width <= 0) return;
        applyPos(((clientX - rect.left) / rect.width) * 100);
      }

      stage.addEventListener('pointerdown', (e) => {
        if (e.button !== 0) return;
        stage.setPointerCapture(e.pointerId);
        if (zoom > 1 && (e.shiftKey || card.classList.contains('mode-side'))) {
          draggingPan = true;
          lastX = e.clientX;
          lastY = e.clientY;
        } else if (!card.classList.contains('mode-side')) {
          draggingSlider = true;
          updateFromClientX(e.clientX);
        }
      });

      stage.addEventListener('pointermove', (e) => {
        if (draggingSlider) {
          updateFromClientX(e.clientX);
        } else if (draggingPan) {
          panX += e.clientX - lastX;
          panY += e.clientY - lastY;
          lastX = e.clientX;
          lastY = e.clientY;
          applyTransform();
        }
      });

      function endDrag() {
        draggingSlider = false;
        draggingPan = false;
      }
      stage.addEventListener('pointerup', endDrag);
      stage.addEventListener('pointercancel', endDrag);

      root.querySelectorAll('[data-mode]').forEach((btn) => {
        btn.addEventListener('click', () => {
          root.querySelectorAll('[data-mode]').forEach((b) => b.classList.remove('active'));
          btn.classList.add('active');
          const mode = btn.getAttribute('data-mode');
          card.classList.toggle('mode-side', mode === 'side');
          applyTransform();
        });
      });

      root.querySelectorAll('[data-zoom]').forEach((btn) => {
        btn.addEventListener('click', () => {
          root.querySelectorAll('[data-zoom]').forEach((b) => b.classList.remove('active'));
          btn.classList.add('active');
          zoom = Number(btn.getAttribute('data-zoom')) || 1;
          applyTransform();
        });
      });

      const peekBtn = root.querySelector('[data-peek]');
      if (peekBtn) {
        const setPeek = (on) => card.classList.toggle('peeking', on);
        peekBtn.addEventListener('pointerdown', () => setPeek(true));
        peekBtn.addEventListener('pointerup', () => setPeek(false));
        peekBtn.addEventListener('pointerleave', () => setPeek(false));
        peekBtn.addEventListener('pointercancel', () => setPeek(false));
      }

      window.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowLeft') applyPos(pos - 4);
        if (e.key === 'ArrowRight') applyPos(pos + 4);
      });

      applyPos(50);
      applyTransform();
    }
  `;
}

/**
 * Option A: Zero-dependency standalone local interactive comparison HTML page.
 * References the original & restored files directly via relative paths (zero Base64 bloat).
 */
export function buildStandaloneCompareHtml(
  opts: StandaloneCompareHtmlOptions,
): string {
  const title = escapeHtml(opts.title);
  const beforeSrc = escapeHtml(opts.beforeSrc);
  const afterSrc = escapeHtml(opts.afterSrc);
  const metaParts = [
    opts.beforeDimensions ? `Original ${opts.beforeDimensions}` : null,
    opts.afterDimensions ? `Restored ${opts.afterDimensions}` : null,
    opts.imageSize ? `${opts.imageSize} Quick Restore` : null,
    opts.denoiseMode && opts.denoiseMode !== "off"
      ? `THUP PureFrame (${opts.denoiseMode})`
      : null,
  ].filter(Boolean);
  const metaText = escapeHtml(
    metaParts.join(" · ") || "THUP.AI Quick Restore Comparison",
  );

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>${title} — THUP.AI Before / After</title>
  <style>${sharedCompareStyles()}</style>
</head>
<body>
  <main class="wrap" id="app">
    <header class="bar">
      <div class="brand">
        <span class="badge">THUP.AI</span>
        <span>${title}</span>
      </div>
      <div class="controls">
        <div class="seg" role="group" aria-label="View mode">
          <button class="btn active" type="button" data-mode="split">Split Slider</button>
          <button class="btn" type="button" data-mode="side">Side by Side</button>
        </div>
        <div class="seg" role="group" aria-label="Zoom">
          <button class="btn active" type="button" data-zoom="1">Fit</button>
          <button class="btn" type="button" data-zoom="2">2x</button>
          <button class="btn" type="button" data-zoom="4">4x</button>
        </div>
        <div class="seg">
          <button class="btn" type="button" data-peek="1">Hold Before</button>
        </div>
      </div>
    </header>

    <section class="stage-card">
      <div class="stage">
        <div class="viewport">
          <div class="split-frame">
            <span class="pill left"><span class="dot before"></span>Before</span>
            <span class="pill right"><span class="dot after"></span>Restored</span>
            <div class="after-layer">
              <img src="${afterSrc}" alt="Restored photograph" />
            </div>
            <div class="before-layer">
              <img src="${beforeSrc}" alt="Original photograph" />
            </div>
            <div class="divider"><div class="handle">&lt;&gt;</div></div>
          </div>
          <div class="side-grid">
            <div class="side-pane">
              <span class="pill left"><span class="dot before"></span>Before</span>
              <img src="${beforeSrc}" alt="Original photograph" />
            </div>
            <div class="side-pane">
              <span class="pill left"><span class="dot after"></span>Restored</span>
              <img src="${afterSrc}" alt="Restored photograph" />
            </div>
          </div>
        </div>
      </div>
    </section>

    <footer class="foot">
      <span>${metaText} · Drag slider (or Shift+Drag when zoomed)</span>
      <a href="https://thup.ai" target="_blank" rel="noopener noreferrer">Open THUP.AI Workbench -&gt;</a>
    </footer>
  </main>
  <script>
    ${sharedCompareScript()}
    initCompareWidget(document.getElementById('app'));
  </script>
</body>
</html>
`;
}

/**
 * Option C: Self-contained SEP-1865 MCP App UI resource (`ui://thup-ai/compare-preview.html`).
 * Renders an inline Before/After drag slider inside MCP Apps hosts (Antigravity/AGY, Claude Desktop, VS Code)
 * by fetching session-authorized local images through the app-only tool `thup_app_load_compare_images`
 * (zero LLM image token overhead).
 */
export function buildMcpAppCompareHtml(): string {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>THUP.AI Before / After Preview</title>
  <style>
    ${sharedCompareStyles()}
    .stage { max-height: 520px; }
    .split-frame img { max-height: 520px; }
    .side-pane img { max-height: 460px; }
    .hidden { display: none !important; }
  </style>
</head>
<body>
  <main class="wrap" id="app">
    <header class="bar">
      <div class="brand">
        <span class="badge">THUP.AI</span>
        <span id="titleText">Quick Restore Preview</span>
      </div>
      <div class="controls">
        <div class="seg" role="group" aria-label="View mode">
          <button class="btn active" type="button" data-mode="split">Split Slider</button>
          <button class="btn" type="button" data-mode="side">Side by Side</button>
        </div>
        <div class="seg" role="group" aria-label="Zoom">
          <button class="btn active" type="button" data-zoom="1">Fit</button>
          <button class="btn" type="button" data-zoom="2">2x</button>
          <button class="btn" type="button" data-zoom="4">4x</button>
        </div>
        <div class="seg">
          <button class="btn" type="button" data-peek="1">Hold Before</button>
        </div>
      </div>
    </header>

    <section class="stage-card">
      <div id="statusBox" class="status-box">
        <strong>Waiting for restoration result...</strong>
        <span>Once completed, drag the slider inline to inspect full Before / After detail.</span>
      </div>
      <div id="stageWrap" class="stage hidden">
        <div class="viewport">
          <div class="split-frame">
            <span class="pill left"><span class="dot before"></span>Before</span>
            <span class="pill right"><span class="dot after"></span>Restored</span>
            <div class="after-layer">
              <img id="afterImg" alt="Restored photograph" />
            </div>
            <div class="before-layer">
              <img id="beforeImg" alt="Original photograph" />
            </div>
            <div class="divider"><div class="handle">&lt;&gt;</div></div>
          </div>
          <div class="side-grid">
            <div class="side-pane">
              <span class="pill left"><span class="dot before"></span>Before</span>
              <img id="beforeImgSide" alt="Original photograph" />
            </div>
            <div class="side-pane">
              <span class="pill left"><span class="dot after"></span>Restored</span>
              <img id="afterImgSide" alt="Restored photograph" />
            </div>
          </div>
        </div>
      </div>
    </section>

    <footer class="foot">
      <span id="metaText">THUP.AI Quick Restore · Zero LLM image token bloat</span>
      <a id="openSite" href="https://thup.ai" target="_blank" rel="noopener noreferrer">Open THUP.AI -&gt;</a>
    </footer>
  </main>
  <script>
    ${sharedCompareScript()}
    const root = document.getElementById('app');
    const statusBox = document.getElementById('statusBox');
    const stageWrap = document.getElementById('stageWrap');
    const titleText = document.getElementById('titleText');
    const metaText = document.getElementById('metaText');
    const beforeImg = document.getElementById('beforeImg');
    const afterImg = document.getElementById('afterImg');
    const beforeImgSide = document.getElementById('beforeImgSide');
    const afterImgSide = document.getElementById('afterImgSide');
    const openSite = document.getElementById('openSite');
    initCompareWidget(root);

    let nextRpcId = 1;
    const pending = new Map();

    function postRpc(msg) {
      if (window.parent && window.parent !== window) {
        window.parent.postMessage(msg, '*');
      }
    }

    function sendRequest(method, params) {
      const id = nextRpcId++;
      return new Promise((resolve, reject) => {
        pending.set(id, { resolve, reject });
        postRpc({ jsonrpc: '2.0', id, method, params });
      });
    }

    function sendNotification(method, params) {
      postRpc({ jsonrpc: '2.0', method, params });
    }

    function reportSize() {
      const rect = root.getBoundingClientRect();
      sendNotification('ui/notifications/size-changed', {
        width: Math.ceil(rect.width),
        height: Math.ceil(rect.height + 4),
      });
    }

    function applyHostContext(ctx) {
      if (!ctx) return;
      if (ctx.styles && ctx.styles.variables) {
        const s = document.documentElement.style;
        for (const [k, v] of Object.entries(ctx.styles.variables)) {
          if (typeof v === 'string') s.setProperty(k, v);
        }
      }
    }

    function showStatus(title, subtitle) {
      stageWrap.classList.add('hidden');
      statusBox.classList.remove('hidden');
      statusBox.innerHTML = '';
      const strong = document.createElement('strong');
      strong.textContent = title;
      const span = document.createElement('span');
      span.textContent = subtitle;
      statusBox.appendChild(strong);
      statusBox.appendChild(span);
      reportSize();
    }

    async function handleToolResult(result) {
      let data = result && result.structuredContent ? result.structuredContent : null;
      if (!data && result && Array.isArray(result.content) && result.content[0] && typeof result.content[0].text === 'string') {
        try { data = JSON.parse(result.content[0].text); } catch { data = null; }
      }
      if (!data) return;

      if (data.state && data.state !== 'completed') {
        showStatus('Restoration status: ' + data.state, 'Polling politely via THUP.AI Quick Restore...');
        return;
      }

      if (!data.savedPath) {
        showStatus('Restoration completed', 'Pass saveToPath to thup_get_restore_result to download and preview locally.');
        return;
      }

      const parts = [
        data.originalDimensions ? 'Original ' + data.originalDimensions : null,
        data.dimensions ? 'Restored ' + data.dimensions : null,
        data.compareHtmlPath ? 'Local HTML saved' : null,
      ].filter(Boolean);
      if (parts.length) metaText.textContent = parts.join(' · ');

      if (!data.originalPath) {
        showStatus('Restored image saved', data.savedPath);
        return;
      }

      showStatus('Loading local Before / After preview...', 'Reading authorized files locally (zero LLM tokens).');
      try {
        const imgRes = await sendRequest('tools/call', {
          name: 'thup_app_load_compare_images',
          arguments: {
            originalPath: data.originalPath,
            restoredPath: data.savedPath,
          },
        });
        let imgs = imgRes && imgRes.structuredContent ? imgRes.structuredContent : null;
        if (!imgs && imgRes && Array.isArray(imgRes.content) && imgRes.content[0]) {
          imgs = JSON.parse(imgRes.content[0].text);
        }
        if (!imgs || !imgs.originalDataUrl || !imgs.restoredDataUrl) {
          throw new Error('Preview images unavailable');
        }
        beforeImg.src = imgs.originalDataUrl;
        afterImg.src = imgs.restoredDataUrl;
        beforeImgSide.src = imgs.originalDataUrl;
        afterImgSide.src = imgs.restoredDataUrl;
        titleText.textContent = imgs.label || 'Before / After Comparison';
        statusBox.classList.add('hidden');
        stageWrap.classList.remove('hidden');
        afterImg.onload = reportSize;
        reportSize();
      } catch (err) {
        showStatus(
          'Saved locally (open standalone HTML to compare)',
          data.compareHtmlPath || data.savedPath || String(err),
        );
      }
    }

    window.addEventListener('message', (event) => {
      const msg = event.data;
      if (!msg || typeof msg !== 'object' || msg.jsonrpc !== '2.0') return;
      if (msg.id !== undefined && pending.has(msg.id)) {
        const p = pending.get(msg.id);
        pending.delete(msg.id);
        if (msg.error) p.reject(new Error(msg.error.message || 'RPC error'));
        else p.resolve(msg.result);
        return;
      }
      if (msg.method === 'ping' && msg.id !== undefined) {
        postRpc({ jsonrpc: '2.0', id: msg.id, result: {} });
        return;
      }
      if (msg.method === 'ui/notifications/host-context-changed') {
        applyHostContext(msg.params);
      } else if (msg.method === 'ui/notifications/tool-input') {
        showStatus('Checking THUP.AI restoration status...', 'Fetching finished 2K/4K output...');
      } else if (msg.method === 'ui/notifications/tool-result') {
        void handleToolResult(msg.params);
      }
    });

    openSite.addEventListener('click', (e) => {
      if (window.parent && window.parent !== window) {
        e.preventDefault();
        sendRequest('ui/open-link', { url: 'https://thup.ai' }).catch(() => {});
      }
    });

    if (typeof ResizeObserver !== 'undefined') {
      new ResizeObserver(reportSize).observe(root);
    }

    sendRequest('ui/initialize', {
      appInfo: { name: 'thup-ai-compare', version: '1.0.0' },
      appCapabilities: {},
      protocolVersion: '2026-01-26',
    })
      .then((res) => {
        if (res && res.hostContext) applyHostContext(res.hostContext);
        sendNotification('ui/notifications/initialized', {});
        reportSize();
      })
      .catch(() => {});
  </script>
</body>
</html>
`;
}
