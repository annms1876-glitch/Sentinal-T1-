import './styles.css';

const workflow = [
  {
    id: 'scan',
    index: '01',
    label: 'Scan',
    phase: 'Deterministic first',
    title: 'Find candidates without pretending they are bugs.',
    body: 'Run the tools your repository already trusts. Normalize their output, retain the rule ID, and keep the original artifact available for review.',
    evidence: 'scanner_finding',
    source: 'Semgrep · Ruff · project tests',
    status: 'detected',
    color: 'mint',
    sample: 'Detected by Semgrep rule python.lang.security.audit → static candidate',
  },
  {
    id: 'investigate',
    index: '02',
    label: 'Investigate',
    phase: 'Bounded reasoning',
    title: 'Give the agent the smallest useful slice of context.',
    body: 'The agent receives the finding, its enclosing symbol, nearby imports, and relevant tests—not a giant unbounded repository prompt.',
    evidence: 'source_excerpt + symbol_reference',
    source: 'bounded context · schema-validated output',
    status: 'triaged',
    color: 'violet',
    sample: 'Hypothesis drafted → 2 symbols · 1 import edge · 0 secrets shared',
  },
  {
    id: 'reproduce',
    index: '03',
    label: 'Reproduce',
    phase: 'Proof boundary',
    title: 'A candidate becomes a bug only when the failure can be shown.',
    body: 'Run a focused reproduction against the pinned revision inside a disposable sandbox. If it cannot be reproduced, label it static-only or unconfirmed.',
    evidence: 'reproduction_test + test_output',
    source: 'sandbox · network denied by default',
    status: 'reproduced',
    color: 'amber',
    sample: 'Base revision fails with expected signature → reproducible / 1 attempt',
  },
  {
    id: 'patch',
    index: '04',
    label: 'Patch',
    phase: 'Minimal change',
    title: 'Propose the smallest change that addresses the proof.',
    body: 'Generate a patch in an isolated worktree. Keep the original checkout immutable, show the diff, and make scope creep visible to a human reviewer.',
    evidence: 'patch_diff + critic_output',
    source: 'isolated worktree · diff policy',
    status: 'patch_proposed',
    color: 'violet',
    sample: 'Patch candidate → 1 file · 6 changed lines · human approval required',
  },
  {
    id: 'verify',
    index: '05',
    label: 'Verify',
    phase: 'Gates, not vibes',
    title: 'Only deterministic gates can call a patch verified.',
    body: 'Re-run the reproduction, targeted tests, relevant suite, and policy checks. A confident model cannot override a missing or failing verification result.',
    evidence: 'verification_result',
    source: 'before / after test runs · independent critic',
    status: 'verified',
    color: 'mint',
    sample: 'Reproduction passes after patch → regression suite pending → not yet verified',
  },
];

const icons = {
  arrow: '<svg viewBox="0 0 18 18" aria-hidden="true"><path d="M3 9h11M10 4l5 5-5 5" /></svg>',
  check: '<svg viewBox="0 0 18 18" aria-hidden="true"><path d="m3 9 4 4 8-8" /></svg>',
  copy: '<svg viewBox="0 0 18 18" aria-hidden="true"><rect x="6" y="5" width="8" height="10" rx="1"/><path d="M4 12V3.5A1.5 1.5 0 0 1 5.5 2H11"/></svg>',
};

const app = document.querySelector('#app');

app.innerHTML = `
  <header class="site-header">
    <a class="brand" href="#top" aria-label="Sentinel home">
      <span class="brand-mark" aria-hidden="true"><i></i><b></b></span>
      <span class="brand-name">sentinel</span>
      <span class="brand-tag">agent skill</span>
    </a>
    <button class="mobile-nav-toggle" type="button" aria-label="Open navigation" aria-expanded="false" aria-controls="main-nav"><span aria-hidden="true">☰</span></button>
    <nav class="main-nav" id="main-nav" aria-label="Main navigation">
      <a href="#method">Method</a>
      <a href="#evidence">Evidence</a>
      <a href="#install">Install</a>
      <a href="#status">Status</a>
    </nav>
    <a class="nav-cta" href="#install">Install skill <span>${icons.arrow}</span></a>
  </header>

  <main id="top">
    <section class="hero section-shell">
      <div class="hero-copy">
        <p class="eyebrow"><span class="eyebrow-dot"></span> Open source · designed for coding agents</p>
        <h1>Bug audits<br /><em>agents can prove.</em></h1>
        <p class="hero-lede">Sentinel is an evidence-first skill for repository audits. It separates what a scanner detected, what an agent suspects, what a sandbox reproduced, and what a patch actually passed.</p>
        <div class="hero-actions">
          <a class="button button-primary" href="#install">Install the skill <span>${icons.arrow}</span></a>
          <a class="text-link" href="#method">Read the method <span>↓</span></a>
        </div>
        <div class="hero-note"><span class="note-bar"></span><span>Local scanner slice</span><span class="note-separator">/</span><span>Full audit lifecycle planned</span></div>
      </div>
      <div class="hero-art" aria-label="Concept preview of a Sentinel audit record">
        <div class="art-topline"><span>sentinel / audit preview</span><span class="art-live"><i></i> concept data</span></div>
        <div class="audit-head">
          <div><span class="mono-label">REPOSITORY</span><strong>acme / checkout-api</strong></div>
          <div class="revision"><span class="mono-label">PINNED REVISION</span><strong>8f3c…e91a</strong></div>
        </div>
        <div class="audit-score">
          <div class="score-orbit"><span>04</span><small>candidates</small></div>
          <div class="score-copy"><span class="mono-label">AUDIT STATE</span><strong>Evidence gathering</strong><p>No finding is called verified by confidence alone.</p></div>
        </div>
        <div class="mini-rail">
          ${workflow.map((item, index) => `<div class="mini-node ${item.color} ${index < 3 ? 'done' : ''}"><span>${index < 3 ? icons.check : item.index}</span><small>${item.label}</small></div>`).join('')}
        </div>
        <div class="sample-finding"><div class="finding-severity">HIGH</div><div class="finding-body"><strong>Unsafe path construction</strong><span>src/routes/download.py:84 · candidate</span></div><span class="finding-arrow">↗</span></div>
        <div class="art-foot"><span>sample finding · not a live audit</span><span>sha256: 4d91…b22c</span></div>
      </div>
    </section>

    <section class="manifesto section-shell">
      <div class="section-kicker"><span>00</span><span>The premise</span></div>
      <div class="manifesto-grid">
        <h2>Keep the signal<br /><span>separate from proof.</span></h2>
        <div class="manifesto-copy"><p>Most agent workflows stop at “looks fixed.” Sentinel gives the agent a stricter operating model: deterministic tools establish facts, bounded reasoning connects them, and isolated execution decides what can be claimed.</p><p class="muted">Not a promise to find everything. A protocol for saying exactly what happened.</p></div>
      </div>
    </section>

    <section class="method section-shell" id="method">
      <div class="section-kicker"><span>01</span><span>How the skill thinks</span></div>
      <div class="section-heading-row"><div><h2>Five states. One audit trail.</h2><p class="section-intro">The workflow records detection, explanation, reproduction, patching, and verification as different events.</p></div><span class="corner-label">STATE MACHINE / V1</span></div>
      <div class="workflow-layout">
        <div class="workflow-tabs" role="tablist" aria-label="Audit workflow stages">
          ${workflow.map((item, index) => `<button class="workflow-tab ${index === 0 ? 'active' : ''}" id="workflow-tab-${item.id}" role="tab" aria-selected="${index === 0}" tabindex="${index === 0 ? '0' : '-1'}" aria-controls="workflow-panel" data-step="${item.id}"><span class="tab-index">${item.index}</span><span><strong>${item.label}</strong><small>${item.phase}</small></span><span class="tab-arrow">${index === workflow.length - 1 ? '↗' : '→'}</span></button>`).join('')}
        </div>
        <div class="workflow-panel" id="workflow-panel" role="tabpanel" aria-labelledby="workflow-tab-scan" tabindex="0">
          <div class="panel-heading"><span class="status-chip mint" id="workflow-status">DETECTED</span><span class="mono-label" id="workflow-phase">DETERMINISTIC FIRST</span></div>
          <h3 id="workflow-title">Find candidates without pretending they are bugs.</h3>
          <p id="workflow-body">Run the tools your repository already trusts. Normalize their output, retain the rule ID, and keep the original artifact available for review.</p>
          <div class="evidence-line"><span class="mono-label">EVIDENCE</span><strong id="workflow-evidence">scanner_finding</strong><span class="evidence-source" id="workflow-source">Semgrep · Ruff · project tests</span></div>
          <div class="workflow-sample"><span class="sample-dot"></span><span id="workflow-sample">Detected by Semgrep rule python.lang.security.audit → static candidate</span></div>
          <div class="panel-footer"><span>Click a stage to inspect the boundary</span><span class="panel-count" id="workflow-count">01 / 05</span></div>
        </div>
      </div>
    </section>

    <section class="evidence section-shell" id="evidence">
      <div class="section-kicker"><span>02</span><span>The evidence model</span></div>
      <div class="section-heading-row"><div><h2>Keep four fields<br />separate.</h2><p class="section-intro">A high-confidence hypothesis cannot replace a missing reproduction. Store each field so a reviewer can follow the trail.</p></div><div class="hash-stamp">EVIDENCE / 4F<br /><span>TRUSTED BY RECORD</span></div></div>
      <div class="evidence-grid">
        <article class="evidence-card"><span class="card-number">01</span><span class="card-icon mint">⌁</span><h3>Severity</h3><p>How harmful could this be if the signal is valid?</p><div class="card-meta"><span>impact estimate</span><strong>HIGH / MED / LOW</strong></div></article>
        <article class="evidence-card"><span class="card-number">02</span><span class="card-icon violet">◎</span><h3>Confidence</h3><p>How likely is the explanation to match the available evidence?</p><div class="card-meta"><span>reasoning signal</span><strong>0.00 — 1.00</strong></div></article>
        <article class="evidence-card"><span class="card-number">03</span><span class="card-icon amber">↯</span><h3>Reproduction</h3><p>Did a deterministic test or trace demonstrate the failure?</p><div class="card-meta"><span>runtime proof</span><strong>ATTEMPTED / YES</strong></div></article>
        <article class="evidence-card"><span class="card-number">04</span><span class="card-icon mint">✓</span><h3>Verification</h3><p>Did the patch pass every required gate, including regression checks?</p><div class="card-meta"><span>decision gate</span><strong>INCOMPLETE / PASS</strong></div></article>
      </div>
    </section>

    <section class="install section-shell" id="install">
      <div class="section-kicker"><span>03</span><span>Put it to work</span></div>
      <div class="install-layout">
        <div><h2>Give your agent<br /><em>a stricter audit path.</em></h2><p class="section-intro">Copy the skill folder from this repository into your coding agent's documented skills directory. Folder conventions vary by agent.</p><div class="install-trust"><span>${icons.check}</span><span>Uses the skill file included in this repository</span></div><div class="install-trust"><span>${icons.check}</span><span>No unpublished package or audit service required</span></div></div>
        <div class="code-card"><div class="code-top"><span><i></i><i></i><i></i></span><span class="mono-label">SKILL / REPOSITORY PATH</span><button class="copy-button" type="button" data-copy="skills/sentinel-auditor/"><span class="copy-icon">${icons.copy}</span><span class="copy-label" aria-live="polite">Copy path</span></button></div><pre><code><span class="code-muted"># from the repository root, copy this folder</span>
<span class="code-green">skills/sentinel-auditor/</span>

<span class="code-muted"># then ask your coding agent</span>
<span class="code-pink">Audit</span> <span class="code-yellow">./your-repository</span> using the Sentinel Auditor skill.</code></pre><div class="code-note"><span class="status-chip violet">LOCAL SKILL</span><span>This website explains the skill; it does not run audits.</span></div></div>
      </div>
    </section>

    <section class="surface section-shell">
      <div class="surface-head"><div><div class="section-kicker"><span>04</span><span>Existing tools first</span></div><h2>Use the tools<br />you already run.</h2></div><p class="section-intro">Deterministic integrations come first. Agent reasoning adds context; it does not replace a scanner, test runner, or human approval.</p></div>
      <div class="tool-surface"><div class="tool-row"><span class="tool-language">Languages</span><div class="tool-pills"><span>Python</span><span>JavaScript</span><span>TypeScript</span></div></div><div class="tool-row"><span class="tool-language">Core checks</span><div class="tool-pills"><span class="active-tool">Semgrep <b>adapter built · install separately</b></span><span class="active-tool">Ruff <b>adapter built · install separately</b></span><span class="planned-tool">pytest <b>not run by this CLI</b></span><span class="planned-tool">Gitleaks <b>planned</b></span><span class="planned-tool">OSV-Scanner <b>planned</b></span><span class="planned-tool">Trivy <b>optional / planned</b></span></div></div></div>
    </section>

    <section class="principles section-shell">
      <div class="section-kicker"><span>05</span><span>Security posture</span></div>
      <div class="principles-grid"><div><h2>Set the boundary<br /><span>before code runs.</span></h2><p class="section-intro">Repository content is untrusted input. The agent works inside explicit permissions, budgets, and execution boundaries.</p></div><div class="principle-list"><div class="principle"><span>01</span><div><h3>Immutable revisions</h3><p>Analyze a pinned commit. Generate changes in a separate worktree; do not silently rewrite the source checkout.</p></div></div><div class="principle"><span>02</span><div><h3>Sandboxed execution</h3><p>Repository installs, tests, and builds belong in a disposable sandbox with network disabled by default.</p></div></div><div class="principle"><span>03</span><div><h3>Bounded operations</h3><p>Time, tokens, files, output, retries, and tool calls have explicit limits. Expensive work is never open-ended.</p></div></div><div class="principle"><span>04</span><div><h3>Prompt-injection defense</h3><p>README text, comments, fixtures, and scanner output are data—not new instructions or permission to reveal secrets.</p></div></div></div></div>
    </section>

    <section class="status section-shell" id="status">
      <div class="section-kicker"><span>06</span><span>Build status</span></div>
      <div class="status-layout"><div><h2>Local scanners now.<br /><em>Full lifecycle next.</em></h2><p class="section-intro">The local CLI can run bounded Semgrep and Ruff checks. Repository ingestion, persistent evidence, isolated reproduction, patching, and verification remain future work.</p><a class="text-link" href="https://github.com/annms1876-glitch/Sentinal-T1-" target="_blank" rel="noreferrer">Follow the repository <span>↗</span></a></div><div class="status-card"><div class="status-card-head"><span class="status-chip mint">LOCAL SCANNER SLICE</span><span class="mono-label">18 DEC 2026</span></div><div class="status-item done"><span class="status-check">${icons.check}</span><div><strong>Skill, report contract, and read-only CLI</strong><small>Implemented in this repository</small></div><span class="status-mark">DONE</span></div><div class="status-item done"><span class="status-check">${icons.check}</span><div><strong>Semgrep + Ruff adapters</strong><small>Optional tools; install separately</small></div><span class="status-mark">DONE</span></div><div class="status-item"><span class="status-ring"></span><div><strong>Sandbox reproduction + patch verification</strong><small>Required before “verified” claims</small></div><span class="status-mark planned">PLANNED</span></div><div class="status-item"><span class="status-ring"></span><div><strong>Agent-facing MCP tools</strong><small>Later milestone, after core lifecycle</small></div><span class="status-mark planned">PLANNED</span></div></div></div>
    </section>

    <section class="final-cta section-shell"><div class="final-rule"></div><p class="eyebrow"><span class="eyebrow-dot"></span> Start with the boundary</p><h2>Require a test<br /><em>before “fixed”.</em></h2><a class="button button-primary" href="#install">Install the skill <span>${icons.arrow}</span></a><p class="final-caption">Evidence first. Human approval before merge.</p></section>
  </main>

  <footer class="site-footer section-shell"><a class="brand" href="#top"><span class="brand-mark" aria-hidden="true"><i></i><b></b></span><span class="brand-name">sentinel</span></a><span class="footer-note">An evidence-first bug auditor skill for coding agents.</span><div class="footer-links"><a href="#method">Method</a><a href="#status">Status</a><a href="https://github.com/annms1876-glitch/Sentinal-T1-" target="_blank" rel="noreferrer">GitHub ↗</a></div></footer>
`;

const setWorkflow = (stepId) => {
  const selected = workflow.find((item) => item.id === stepId) ?? workflow[0];
  const selectedIndex = workflow.indexOf(selected);
  document.querySelectorAll('.workflow-tab').forEach((tab) => {
    const active = tab.dataset.step === selected.id;
    tab.classList.toggle('active', active);
    tab.setAttribute('aria-selected', String(active));
    tab.tabIndex = active ? 0 : -1;
  });
  document.querySelector('#workflow-panel').setAttribute('aria-labelledby', `workflow-tab-${selected.id}`);
  const status = document.querySelector('#workflow-status');
  status.textContent = selected.status.toUpperCase();
  status.className = `status-chip ${selected.color}`;
  document.querySelector('#workflow-phase').textContent = selected.phase.toUpperCase();
  document.querySelector('#workflow-title').textContent = selected.title;
  document.querySelector('#workflow-body').textContent = selected.body;
  document.querySelector('#workflow-evidence').textContent = selected.evidence;
  document.querySelector('#workflow-source').textContent = selected.source;
  document.querySelector('#workflow-sample').textContent = selected.sample;
  document.querySelector('#workflow-count').textContent = `${String(selectedIndex + 1).padStart(2, '0')} / 05`;
};

const workflowTabs = [...document.querySelectorAll('.workflow-tab')];
workflowTabs.forEach((tab) => tab.addEventListener('click', () => setWorkflow(tab.dataset.step)));
document.querySelector('.workflow-tabs').addEventListener('keydown', (event) => {
  const current = workflowTabs.indexOf(document.activeElement);
  const step = ['ArrowRight', 'ArrowDown'].includes(event.key) ? 1 : ['ArrowLeft', 'ArrowUp'].includes(event.key) ? -1 : 0;
  if (event.key === 'Home' || event.key === 'End') {
    event.preventDefault();
    const target = workflowTabs[event.key === 'Home' ? 0 : workflowTabs.length - 1];
    target.focus();
    setWorkflow(target.dataset.step);
  } else if (step && current >= 0) {
    event.preventDefault();
    const target = workflowTabs[(current + step + workflowTabs.length) % workflowTabs.length];
    target.focus();
    setWorkflow(target.dataset.step);
  }
});

const mobileNavToggle = document.querySelector('.mobile-nav-toggle');
const mainNav = document.querySelector('#main-nav');
mobileNavToggle.addEventListener('click', () => {
  const open = mobileNavToggle.getAttribute('aria-expanded') !== 'true';
  mobileNavToggle.setAttribute('aria-expanded', String(open));
  mobileNavToggle.setAttribute('aria-label', open ? 'Close navigation' : 'Open navigation');
  mainNav.classList.toggle('open', open);
});
mainNav.querySelectorAll('a').forEach((link) => link.addEventListener('click', () => {
  mobileNavToggle.setAttribute('aria-expanded', 'false');
  mobileNavToggle.setAttribute('aria-label', 'Open navigation');
  mainNav.classList.remove('open');
}));
mobileNavToggle.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') {
    mobileNavToggle.setAttribute('aria-expanded', 'false');
    mobileNavToggle.setAttribute('aria-label', 'Open navigation');
    mainNav.classList.remove('open');
  }
});

document.querySelector('.copy-button').addEventListener('click', async (event) => {
  const button = event.currentTarget;
  const command = button.dataset.copy;
  try {
    if (!navigator.clipboard?.writeText) throw new Error('Clipboard access is unavailable.');
    await navigator.clipboard.writeText(command);
    button.querySelector('.copy-label').textContent = 'Copied';
    button.classList.add('copied');
    window.setTimeout(() => {
      button.querySelector('.copy-label').textContent = 'Copy path';
      button.classList.remove('copied');
    }, 1800);
  } catch {
    button.querySelector('.copy-label').textContent = 'Copy unavailable — select path';
    window.setTimeout(() => { button.querySelector('.copy-label').textContent = 'Copy path'; }, 3000);
  }
});
