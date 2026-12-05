import type { AgentInfo, CityControlCatalog, CityTranscriptEntry, SshcodeActivity, SshcodeInboxItem, SshcodeRun } from '../../../shared/types.ts';
import { openPanel } from '../ui/panel.ts';
import { openReview } from '../ui/review.ts';

export interface InboxSource {
  ssh: SshcodeActivity | null;
  native: Iterable<AgentInfo>;
  openNative(id: string): void;
  refresh(): void;
}

const text = (tag: string, content: string, className?: string) => {
  const node = document.createElement(tag);
  node.textContent = content;
  if (className) node.className = className;
  return node;
};

const control = (label: string, action: () => void, primary = false) => {
  const el = document.createElement('button');
  el.type = 'button';
  el.className = primary ? 'btn primary' : 'btn';
  el.textContent = label;
  el.addEventListener('click', action);
  return el;
};

function originalLink(href: string | null | undefined) {
  if (!href?.startsWith('sshcode://threads/')) return null;
  const link = document.createElement('a');
  link.href = href;
  link.className = 'btn';
  link.textContent = 'Open in SSHCode';
  return link;
}

async function readJson<T>(url: string, options?: RequestInit) {
  const res = await fetch(url, { signal: AbortSignal.timeout(15_000), ...options });
  const value = await res.json() as T & { error?: string };
  if (!res.ok) throw new Error(value.error || 'The city could not complete the request.');
  return value;
}

const actionRequest = (payload: Record<string, unknown>) => readJson<{ threadId: string; href?: string }>('/api/city/control', {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
});

export function attentionCount(source: InboxSource) {
  return (source.ssh?.inbox.length ?? 0) + [...source.native].filter((r) => r.status === 'needs_input' || r.review === 'pending').length;
}

export function openCityInbox(read: () => InboxSource, initial?: SshcodeRun) {
  const panel = openPanel({ title: 'City Inbox', subtitle: 'Agent control', wide: true });
  panel.el.classList.add('city-inbox');
  const tabs = document.createElement('nav');
  tabs.className = 'city-inbox-actions';
  tabs.setAttribute('aria-label', 'Agent control');
  const list = document.createElement('div');
  list.className = 'city-inbox-content';
  const announcement = text('p', '', 'city-inbox-note');
  announcement.setAttribute('role', 'status');
  panel.body.append(tabs, announcement, list);
  const needs = control('Needs you', () => show('needs'));
  const threads = control('Threads', () => show('threads'));
  const launch = control('New task', () => show('launch'));
  tabs.append(needs, threads, launch);
  let view: 'needs' | 'threads' | 'launch' | 'thread' | 'request' | 'delegate' = initial ? 'thread' : 'needs';
  let selected = initial;
  let inboxItem: SshcodeInboxItem | null = null;
  let signature = '';
  let revision = 0;
  let closed = false;
  let sending = false;
  let threadRows: HTMLElement | null = null;
  let searchResults: SshcodeRun[] | null = null;
  let searchSequence = 0;
  let catalog: CityControlCatalog | null = null;
  let transcriptTimer: ReturnType<typeof setTimeout> | undefined;

  function say(message: string) { if (!closed) announcement.textContent = message; }
  function show(next: typeof view) {
    view = next;
    signature = '';
    revision++;
    threadRows = null;
    searchResults = null;
    say('');
    clearTimeout(transcriptTimer);
    render();
  }

  async function perform(payload: Record<string, unknown>, button: HTMLButtonElement, done: (result: { threadId: string; href?: string }) => void) {
    if (sending || closed) return;
    sending = true;
    button.disabled = true;
    say('Sending to SSHCode…');
    const generation = revision;
    try {
      const result = await actionRequest(payload);
      if (!closed && revision === generation) {
        done(result);
        say('SSHCode accepted the action.');
      }
      read().refresh();
    } catch (error) {
      say(error instanceof Error ? error.message : 'Could not reach SSHCode.');
    } finally {
      sending = false;
      button.disabled = false;
    }
  }

  function group(action: HTMLElement, href?: string | null) {
    const row = document.createElement('div');
    row.className = 'city-inbox-actions';
    row.append(action);
    const link = originalLink(href);
    if (link) row.append(link);
    return row;
  }

  function inboxRow(item: SshcodeInboxItem) {
    const row = document.createElement('div');
    row.className = 'list-item';
    const project = read().ssh?.projects.find((p) => p.id === item.projectId)?.name;
    row.append(text('b', item.title), text('small', [item.kind === 'question' ? 'Waiting for input' : 'Approval requested', project].filter(Boolean).join(' · ')));
    const excerpt = (item.questions[0]?.text ?? item.prompt)?.slice(0, 240);
    if (excerpt) row.append(text('p', excerpt));
    row.append(group(control('Review request', () => { inboxItem = item; show('request'); }), item.href));
    return row;
  }

  function renderNeeds() {
    const src = read();
    const pending = src.ssh?.inbox ?? [];
    const native = [...src.native].filter((r) => r.status === 'needs_input' || r.review === 'pending');
    const key = JSON.stringify([pending, native.map(({ id, status, review, question }) => [id, status, review, question])]);
    if (signature === key) return;
    signature = key;
    const rows = pending.map(inboxRow);
    for (const run of native) {
      const row = document.createElement('div');
      row.className = 'list-item';
      row.append(text('b', run.task), text('small', `${run.name} · ${run.repo} · ${run.status === 'needs_input' ? 'Waiting for input' : 'Ready for review'}`));
      if (run.question) row.append(text('p', run.question));
      row.append(control('Open request', () => { panel.close(); openReview(run.id); }));
      rows.push(row);
    }
    list.replaceChildren(...(rows.length ? rows : [text('p', 'No agents are waiting for you.')]));
  }

  function attachThreadSearch() {
    const search = document.createElement('input');
    search.type = 'search';
    search.maxLength = 160;
    const form = document.createElement('form');
    form.className = 'city-inbox-form';
    const hint = text('div', '', 'city-inbox-note');
    hint.setAttribute('role', 'status');
    form.append(field('Search SSHCode by thread or project', search), formButton('Search'), hint);
    threadRows = document.createElement('div');
    threadRows.className = 'city-inbox-content';
    list.replaceChildren(form, threadRows);
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      const query = search.value.trim();
      const request = ++searchSequence;
      const generation = revision;
      if (!query) {
        hint.textContent = '';
        searchResults = null;
        renderThreads();
        return;
      }
      hint.textContent = 'Searching…';
      void readJson<{ entries: SshcodeRun[]; hasMore: boolean }>(`/api/city/threads?q=${encodeURIComponent(query)}`).then((result) => {
        if (closed || generation !== revision || request !== searchSequence) return;
        searchResults = result.entries;
        hint.textContent = result.hasMore ? 'Showing the latest 30 matches.' : `${result.entries.length} matches`;
        renderThreads();
      }).catch((error) => {
        if (closed || generation !== revision || request !== searchSequence) return;
        hint.textContent = error.message;
      });
    });
    search.addEventListener('input', () => {
      if (search.value.trim()) return;
      searchSequence++;
      hint.textContent = '';
      searchResults = null;
      renderThreads();
    });
  }

  function renderThreads() {
    if (!threadRows) attachThreadSearch();
    const src = read();
    const entries = new Map<string, SshcodeRun>();
    for (const run of [...(src.ssh?.active ?? []), ...(src.ssh?.recent ?? [])]) {
      if (run.threadId && !entries.has(run.threadId)) entries.set(run.threadId, run);
    }
    const native = searchResults ? [] : [...src.native].slice(0, 20);
    const runs = searchResults?.map((match) => entries.get(match.threadId!) ?? match) ?? [...entries.values()].slice(0, 30);
    const key = JSON.stringify([runs, native.map(({ id, status }) => [id, status])]);
    if (signature === key) return;
    signature = key;
    const rows = runs.map((run) => {
      const node = document.createElement('div');
      node.className = 'list-item';
      const project = src.ssh?.projects.find((p) => p.id === run.projectId)?.name;
      node.append(text('b', run.title), text('small', [run.provider, project, run.status].filter(Boolean).join(' · ')));
      node.append(group(control('View thread', () => { selected = run; show('thread'); }), run.href));
      return node;
    });
    for (const run of native) {
      const row = document.createElement('div');
      row.className = 'list-item';
      row.append(text('b', run.task), text('small', `OpenWorld · ${run.repo} · ${run.status}`));
      row.append(control('View agent', () => { panel.close(); src.openNative(run.id); }));
      rows.push(row);
    }
    threadRows!.replaceChildren(...(rows.length ? rows : [text('p', searchResults ? 'No matching threads.' : 'Your recent threads will appear here.')]));
  }

  function formButton(label: string) {
    const button = control(label, () => {}, true);
    button.type = 'submit';
    return button;
  }

  function field(label: string, input: HTMLElement) {
    const row = document.createElement('label');
    row.append(text('span', label), input);
    return row;
  }

  function renderRequest() {
    const item = inboxItem;
    if (!item) return;
    const form = document.createElement('form');
    form.className = 'city-inbox-form';
    form.append(text('h3', item.title));
    const link = originalLink(item.href);
    if (item.kind === 'approval' && item.prompt) {
      form.append(text('pre', item.prompt));
      const buttons = document.createElement('div');
      buttons.className = 'city-inbox-actions';
      for (const decision of item.decisions ?? []) {
        const button = control(decision === 'accept' ? 'Approve once' : 'Decline', () => void perform({ action: 'approval', threadId: item.threadId, requestId: item.id, decision }, button, () => show('needs')));
        buttons.append(button);
      }
      if (buttons.childElementCount) form.append(buttons);
      else form.append(text('p', 'Open the thread to review the full request.'));
    } else if (item.questions.length) {
      const fields = new Map<string, HTMLInputElement | HTMLSelectElement>();
      for (const question of item.questions) {
        const input = document.createElement(question.freeText || !question.choices.length ? 'input' : 'select');
        if (input instanceof HTMLSelectElement) {
          input.add(new Option('Choose an answer', ''));
          for (const choice of question.choices) input.add(new Option(choice, choice));
        } else if (question.choices.length) {
          const datalist = document.createElement('datalist');
          datalist.id = `city-options-${fields.size}`;
          for (const choice of question.choices) datalist.append(new Option(choice, choice));
          input.setAttribute('list', datalist.id);
          form.append(datalist);
        }
        input.required = true;
        fields.set(question.id, input);
        form.append(field(question.text, input));
      }
      const button = formButton('Send answer');
      form.append(button);
      form.addEventListener('submit', (event) => {
        event.preventDefault();
        const answers = Object.fromEntries([...fields].map(([id, input]) => [id, input.value]));
        void perform({ action: 'answer', threadId: item.threadId, requestId: item.id, answers }, button, () => show('needs'));
      });
    } else form.append(text('p', 'Open the thread to inspect this request.'));
    if (link) form.append(link);
    list.replaceChildren(form);
  }

  async function refreshTranscript(heading: HTMLElement, run: SshcodeRun, generation: number) {
    const threadId = run.threadId;
    if (!threadId || closed || generation !== revision) return;
    try {
      const data = await readJson<{ entries: CityTranscriptEntry[] }>(`/api/city/transcript?threadId=${encodeURIComponent(threadId)}`);
      if (closed || generation !== revision) return;
      const key = JSON.stringify(data.entries);
      if (heading.dataset.version !== key) {
        heading.dataset.version = key;
        heading.replaceChildren(...(data.entries.length
          ? data.entries.map((entry) => text('div', entry.text, `msg ${entry.role === 'user' ? 'user' : 'npc'}`))
          : [text('p', 'Waiting for messages…')]));
      }
    } catch (error) { say(error instanceof Error ? error.message : 'Could not load the conversation.'); }
    if (!closed && generation === revision) transcriptTimer = setTimeout(() => void refreshTranscript(heading, run, generation), 2100);
  }

  function renderThread() {
    const run = selected;
    if (!run?.threadId) { show('threads'); return; }
    if (signature) return;
    signature = run.threadId;
    const transcript = text('section', 'Loading messages…', 'city-inbox-transcript');
    transcript.setAttribute('aria-label', 'Recent thread messages');
    const form = document.createElement('form');
    form.className = 'city-inbox-form';
    const input = document.createElement('textarea');
    input.required = true;
    input.maxLength = 16_000;
    input.rows = 3;
    form.append(field('Message', input));
    const submit = formButton('Send to agent');
    form.append(submit);
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      void perform({ action: 'send', threadId: run.threadId, text: input.value }, submit, () => {
        input.value = '';
        clearTimeout(transcriptTimer);
        void refreshTranscript(transcript, run, revision);
      });
    });
    const body = group(control('Delegate a task', () => show('delegate')), run.href);
    const stop = control('Stop current run', () => {
      const current = read().ssh?.active.find((a) => a.threadId === run.threadId && a.controlRunId);
      if (current?.controlRunId) void perform({ action: 'stop', threadId: run.threadId, runId: current.controlRunId }, stop, () => { stop.hidden = true; });
    });
    body.prepend(stop);
    list.replaceChildren(text('h3', run.title), body, transcript, form);
    const updateStop = () => { stop.hidden = !read().ssh?.active.some((a) => a.threadId === run.threadId && a.controlRunId); };
    updateStop();
    threadTick = updateStop;
    void refreshTranscript(transcript, run, revision);
  }

  function renderLaunch(delegated: boolean) {
    const generation = revision;
    if (!catalog) {
      if (signature) return;
      signature = 'catalog';
      list.replaceChildren(text('p', 'Loading SSHCode projects and recent models…'));
      void readJson<CityControlCatalog>('/api/city/control').then((data) => {
        if (closed || generation !== revision) return;
        catalog = data;
        signature = '';
        render();
      }).catch((error) => {
        if (generation === revision) list.replaceChildren(text('p', error.message), control('Retry', () => { signature = ''; render(); }));
      });
      return;
    }
    if (signature) return;
    signature = 'ready';
    const form = document.createElement('form');
    form.className = 'city-inbox-form';
    const project = document.createElement('select');
    const model = document.createElement('select');
    const workspace = document.createElement('select');
    workspace.add(new Option('Project checkout', 'root'));
    workspace.add(new Option('New worktree from current commit', 'worktree'));
    const input = document.createElement('textarea');
    input.rows = 4;
    input.maxLength = 16_000;
    input.required = true;
    project.required = true;
    model.required = true;
    for (const p of catalog.projects) project.add(new Option(p.name, p.id));
    for (const [i, m] of catalog.models.entries()) model.add(new Option(`${m.instanceId} · ${m.model}`, String(i)));
    if (!delegated) form.append(field('SSHCode project', project), field('Workspace', workspace));
    form.append(field('Recent model', model), field('Task', input));
    if (!delegated) form.append(text('p', 'Starts a new SSHCode thread in approval-required mode.', 'city-inbox-note'));
    const button = formButton(delegated ? 'Start subagent' : 'Start task');
    button.disabled = !catalog.models.length || (!delegated && !catalog.projects.length);
    form.append(button);
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      const choice = catalog?.models[Number(model.value)];
      if (!choice) return;
      void perform({ action: delegated ? 'delegate' : 'launch', threadId: selected?.threadId, projectId: project.value, workspace: workspace.value, ...choice, text: input.value }, button, (result) => {
        selected = { id: result.threadId, threadId: result.threadId, href: result.href, title: input.value.split('\n')[0],
          status: 'queued', provider: choice.instanceId, model: choice.model, projectId: '', residentId: '', finishedAt: null };
        show('thread');
      });
    });
    list.replaceChildren(form);
  }

  let threadTick = () => {};
  function render() {
    for (const [button, name] of [[needs, 'needs'], [threads, 'threads'], [launch, 'launch']] as const) {
      button.setAttribute('aria-pressed', String(view === name));
    }
    const count = attentionCount(read());
    needs.textContent = count ? `Needs you (${count})` : 'Needs you';
    if (view === 'needs') renderNeeds();
    else if (view === 'threads') renderThreads();
    else if (view === 'thread') { renderThread(); threadTick(); }
    else if (view === 'request') { if (!signature) { signature = 'request'; renderRequest(); } }
    else renderLaunch(view === 'delegate');
  }

  render();
  const timer = setInterval(render, 900);
  panel.onClose(() => { closed = true; clearInterval(timer); clearTimeout(transcriptTimer); });
  return panel;
}
