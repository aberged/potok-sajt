import { html, nothing } from 'lit-html';
import { renderBlocks } from '../model/blocks';
import { sectionRef } from '../model/config';
import { shrinkImage } from '../image';
import { audienceOf, closeEditor, editorChanged, isDraft, moveEditor, restoreLocal, saveEditor, takeTheirs } from '../store/admin';
import { state, update } from '../store/state';
import { blockList } from './blocks';
import { button, field, formatDateTime, localInput, segmented, sheet, spinner, textArea, toggle, ui } from './common';
import { icon } from './icons';

// Writing an article or a page: its title, its blocks, and beside them where
// it stands, what its card says, its cover picture and whether its comments
// show. Saving keeps it as it is; publishing opens it to the public or the
// members, now or at a time; going back to draft hides it again.

const t = () => ui.t;

function statusLine() {
  const editor = state.editor!;
  const saved = editor.saved;
  let status: string;
  if (!saved) status = t()('statusDraft');
  else if (saved.publish_failure) status = t()('statusFailed');
  else if (saved.publish_at) status = t()('statusScheduled', { name: formatDateTime(saved.publish_at) });
  else if (isDraft(saved)) status = t()('statusDraft');
  else status = saved.is_public ? t()('statusPublic') : t()('statusMembers');

  return html`<span class="ed-status" id="ed-status">
    ${status} · ${editor.saving ? html`${spinner()} ${t()('saving')}` : editor.dirty ? t()('unsaved') : t()('saved')}
  </span>`;
}

function publishSheet() {
  const editor = state.editor!;
  const choice = editor.publishChoice;
  const minimum = localInput(new Date(Date.now() + 5 * 60_000));
  const confirm = () => {
    if (choice === 'later') {
      if (!editor.publishAt) return;
      void saveEditor({ publishAt: editor.publishAt, laterAs: editor.publishLaterAs });
    } else {
      void saveEditor({ audience: choice });
    }
  };

  const option = (value: typeof choice, title: string, hint: string, iconName: 'globe' | 'users' | 'clock') => html`<label class="adm-choice ${choice === value ? 'is-on' : ''}">
    <input type="radio" name="ed-publish" .checked=${choice === value} @change=${() => update(() => (editor.publishChoice = value))} />
    ${icon(iconName, 'size-6')}
    <span><strong>${title}</strong><small>${hint}</small></span>
  </label>`;

  return sheet({
    id: 'ed-publish-sheet',
    title: t()('publishTitle'),
    open: editor.publishOpen,
    onClose: () => update(() => (editor.publishOpen = false)),
    body: html`<div class="adm-choices">
        ${option('public', t()('publishPublic'), t()('publishPublicHint'), 'globe')}
        ${option('members', t()('publishMembers'), t()('publishMembersHint'), 'users')}
        ${option('later', t()('publishLater'), t()('publishLaterHint'), 'clock')}
      </div>
      ${choice === 'later'
        ? html`<div class="adm-stack">
            ${field(
              t()('publishAt'),
              html`<input class="adm-input" id="ed-publish-at" type="datetime-local" min=${minimum} .value=${editor.publishAt} @input=${(event: Event) => update(() => (editor.publishAt = (event.target as HTMLInputElement).value))} />`,
            )}
            ${segmented(editor.publishLaterAs, [{ value: 'public' as const, label: t()('publishPublic') }, { value: 'members' as const, label: t()('publishMembers') }], (value) => update(() => (editor.publishLaterAs = value)))}
          </div>`
        : nothing}`,
    actions: html`${button({ label: t()('cancel'), kind: 'ghost' }, () => update(() => (editor.publishOpen = false)))}
      ${button({ id: 'ed-publish-confirm', label: choice === 'later' ? t()('publishLater') : t()('publish'), kind: 'primary', icon: 'publish', disabled: editor.saving || (choice === 'later' && !editor.publishAt) }, confirm)}`,
  });
}

function conflictSheet() {
  const editor = state.editor!;
  return sheet({
    id: 'ed-conflict-sheet',
    title: t()('conflict'),
    open: editor.conflict !== null,
    onClose: () => update(() => (editor.conflict = null)),
    body: html`<p>${editor.conflict ? `${editor.conflict.name} · ${formatDateTime(editor.conflict.updated_at)}` : ''}</p>`,
    actions: html`${button({ label: t()('conflictTakeTheirs'), kind: 'soft' }, takeTheirs)}
      ${button({ id: 'ed-keep-mine', label: t()('conflictKeepMine'), kind: 'primary' }, () => void saveEditor({}, true))}`,
  });
}

function moveSheet() {
  const editor = state.editor!;
  const config = state.config!;
  const kind = sectionRef(config, editor.section)?.kind ?? 'articles';
  const targets = config.sections.filter((section) => section.kind === kind && section.id !== editor.section);
  return sheet({
    id: 'ed-move-sheet',
    title: t()('moveTo'),
    open: editor.moveOpen,
    onClose: () => update(() => (editor.moveOpen = false)),
    body: html`<div class="adm-list">
      ${targets.map(
        (section) => html`<button type="button" class="adm-list-row" data-section=${section.id} @click=${() => void moveEditor(section.id)}>
          ${icon('folder', 'size-5')}<span>${state.sectionNames[section.id] ?? section.id}</span>
        </button>`,
      )}
    </div>`,
  });
}

async function pickCover(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';
  if (!file) return;
  const address = await shrinkImage(file);
  if (!address) {
    update((s) => (s.toast = { text: t()('pictureTooBig'), kind: 'error' }));
    return;
  }
  const editor = state.editor!;
  editor.picture = address;
  editor.pictureUrl = address;
  editorChanged();
}

function sidePanel() {
  const editor = state.editor!;
  const config = state.config!;
  const otherSections = config.sections.filter((section) => section.kind === sectionRef(config, editor.section)?.kind && section.id !== editor.section);

  return html`<aside class="ed-side">
    <section class="adm-card">
      <h3>${t()('section')}</h3>
      <p class="ed-section-name">${icon('folder', 'size-5')}${state.sectionNames[editor.section] ?? ''}</p>
      ${editor.id !== null && otherSections.length
        ? button({ id: 'ed-move', icon: 'move', label: t()('moveTo'), kind: 'ghost', small: true }, () => update(() => (editor.moveOpen = true)))
        : nothing}
    </section>
    ${editor.kind === 'article'
      ? html`<section class="adm-card">
          <h3>${t()('coverPicture')}</h3>
          ${editor.pictureUrl ? html`<img class="ed-cover-preview" src=${editor.pictureUrl} alt="" />` : nothing}
          <div class="adm-row">
            <label class="adm-button adm-button-soft adm-button-small">
              ${icon('image', 'size-4')}<span>${t()('chooseFile')}</span>
              <input type="file" accept="image/*" hidden @change=${pickCover} />
            </label>
            ${editor.pictureUrl
              ? button({ icon: 'trash', title: t()('remove'), kind: 'ghost', small: true }, () => {
                  editor.picture = '';
                  editor.pictureUrl = null;
                  editorChanged();
                })
              : nothing}
          </div>
        </section>`
      : nothing}
    <section class="adm-card">
      ${field(t()('excerpt'), textArea(editor.excerpt, (value) => {
        editor.excerpt = value;
        editorChanged();
      }, { rows: 3 }), t()('excerptHint'))}
      ${toggle(t()('showComments'), editor.showComments, (value) => {
        editor.showComments = value;
        editorChanged();
      }, 'ed-show-comments')}
    </section>
    ${editor.saved && !isDraft(editor.saved)
      ? html`<section class="adm-card">
          ${button({ id: 'ed-unpublish', icon: 'eyeOff', label: t()('unpublish'), kind: 'ghost' }, () => void saveEditor({ audience: 'draft' }))}
          <p class="adm-hint">${t()('noDelete')}</p>
        </section>`
      : nothing}
  </aside>`;
}

export function editorView() {
  const editor = state.editor;
  if (!editor) return nothing;
  const published = editor.saved && !isDraft(editor.saved);
  const origin = editor.origin === 'changed' ? t()('changedByHand') : editor.origin === 'free' && editor.id !== null ? t()('writtenElsewhere') : null;

  return html`<div class="ed" id="ed">
    <header class="ed-bar">
      ${button({ id: 'ed-close', icon: 'back', title: t()('back'), kind: 'ghost' }, () => void closeEditor())}
      <span class="ed-bar-title">${editor.id === null ? (editor.kind === 'page' ? t()('editorTitleNewPage') : t()('editorTitleNew')) : t()('editorTitle')}</span>
      ${statusLine()}
      <span class="ed-bar-actions">
        ${button({ id: 'ed-save', label: published ? t()('save') : t()('saveDraft'), kind: 'soft', disabled: editor.saving }, () => void saveEditor())}
        ${button({ id: 'ed-publish', label: published ? t()('update') : t()('publish'), kind: 'primary', icon: 'publish', disabled: editor.saving }, () =>
          published && editor.saved ? void saveEditor({ audience: audienceOf(editor.saved) }) : update(() => (editor.publishOpen = true)),
        )}
      </span>
    </header>
    ${editor.localDraft
      ? html`<div class="adm-banner" id="ed-local-draft">
          ${icon('callout', 'size-5')}<span>${t()('restoreLocal')}</span>
          ${button({ label: t()('restore'), kind: 'soft', small: true }, restoreLocal)}
          ${button({ label: t()('discard'), kind: 'ghost', small: true }, () => update(() => (editor.localDraft = false)))}
        </div>`
      : nothing}
    ${origin ? html`<div class="adm-banner">${icon('warning', 'size-5')}<span>${origin}</span></div>` : nothing}
    <div class="ed-layout">
      <div class="ed-main">
        <textarea
          class="ed-title"
          id="ed-title"
          rows="1"
          placeholder=${t()('titlePlaceholder')}
          .value=${editor.name}
          @input=${(event: Event) => {
            const area = event.target as HTMLTextAreaElement;
            area.style.height = 'auto';
            area.style.height = `${area.scrollHeight}px`;
            editor.name = area.value.replace(/\n/g, ' ');
            editorChanged();
          }}
          @keydown=${(event: KeyboardEvent) => event.key === 'Enter' && event.preventDefault()}
        ></textarea>
        <div class="ed-canvas site-prose">${blockList(editor.blocks)}</div>
      </div>
      ${sidePanel()}
    </div>
    ${publishSheet()} ${conflictSheet()} ${moveSheet()}
  </div>`;
}

/** The HTML readers will get, for a check in tests and the preview. */
export function editorHtml(): string {
  return state.editor ? renderBlocks(state.editor.blocks) : '';
}
