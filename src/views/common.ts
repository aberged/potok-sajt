import { html, nothing, type TemplateResult } from 'lit-html';
import { translator, type Translate } from '../i18n';
import { state, update } from '../store/state';
import { icon, type IconName } from './icons';

// What every view shares: the words in the frame's language, dates, the
// buttons and the bottom sheet of Potok's look, and the toast.

export const ui: { t: Translate } = { t: translator('sr') };

export function setUi(lang: string) {
  ui.t = translator(lang);
}

const locale = () => (ui.t.lang === 'en' ? 'en-GB' : ui.t.lang === 'sr-Cyrl' ? 'sr-Cyrl' : 'sr-Latn');

/** A date as a reader expects it: 14. novembar 2026. */
export function formatDate(iso: string | null | undefined): string {
  if (!iso) return '';
  return new Intl.DateTimeFormat(locale(), { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(iso));
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '';
  return new Intl.DateTimeFormat(locale(), { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }).format(new Date(iso));
}

/** A moment for an `<input type="datetime-local">`, in the viewer's zone. */
export function localInput(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

type ButtonOptions = {
  kind?: 'primary' | 'soft' | 'ghost' | 'danger';
  icon?: IconName;
  label?: string;
  title?: string;
  disabled?: boolean;
  id?: string;
  small?: boolean;
};

export function button(options: ButtonOptions, onClick: (event: Event) => void): TemplateResult {
  const { kind = 'soft', label, title, disabled, id, small } = options;
  return html`<button
    type="button"
    id=${id ?? nothing}
    class="adm-button adm-button-${kind} ${small ? 'adm-button-small' : ''} ${label ? '' : 'adm-button-icon'}"
    title=${title ?? label ?? nothing}
    aria-label=${title ?? label ?? nothing}
    ?disabled=${disabled}
    @click=${onClick}
  >
    ${options.icon ? icon(options.icon, small ? 'size-4' : 'size-5') : nothing}${label ? html`<span>${label}</span>` : nothing}
  </button>`;
}

/** A dialog that rises from the bottom on a phone and stands in the middle on a wider screen. */
export function sheet(options: { id: string; title: string; open: boolean; onClose: () => void; body: unknown; actions?: unknown }) {
  if (!options.open) return nothing;
  return html`<div class="adm-sheet-backdrop" @click=${(event: Event) => event.target === event.currentTarget && options.onClose()}>
    <section class="adm-sheet" id=${options.id} role="dialog" aria-modal="true" aria-label=${options.title}>
      <header class="adm-sheet-head">
        <h2>${options.title}</h2>
        ${button({ icon: 'close', title: ui.t('close'), kind: 'ghost' }, options.onClose)}
      </header>
      <div class="adm-sheet-body">${options.body}</div>
      ${options.actions ? html`<footer class="adm-sheet-actions">${options.actions}</footer>` : nothing}
    </section>
  </div>`;
}

export function toastView() {
  const toast = state.toast;
  if (!toast) return nothing;
  return html`<div class="adm-toast ${toast.kind === 'error' ? 'adm-toast-error' : ''}" role="status" @click=${() => update((s) => (s.toast = null))}>
    ${icon(toast.kind === 'error' ? 'warning' : 'checkCircle', 'size-5')}<span>${toast.text}</span>
  </div>`;
}

/** A field with its label above it. */
export function field(label: string, control: unknown, hint?: string) {
  return html`<label class="adm-field">
    <span class="adm-field-label">${label}</span>
    ${control}
    ${hint ? html`<span class="adm-field-hint">${hint}</span>` : nothing}
  </label>`;
}

export function textInput(value: string, onInput: (value: string) => void, options: { placeholder?: string; type?: string; id?: string } = {}) {
  return html`<input
    class="adm-input"
    id=${options.id ?? nothing}
    type=${options.type ?? 'text'}
    .value=${value}
    placeholder=${options.placeholder ?? nothing}
    @input=${(event: Event) => onInput((event.target as HTMLInputElement).value)}
  />`;
}

export function textArea(value: string, onInput: (value: string) => void, options: { placeholder?: string; rows?: number; mono?: boolean } = {}) {
  return html`<textarea
    class="adm-input ${options.mono ? 'adm-mono' : ''}"
    rows=${options.rows ?? 3}
    .value=${value}
    placeholder=${options.placeholder ?? nothing}
    @input=${(event: Event) => onInput((event.target as HTMLTextAreaElement).value)}
  ></textarea>`;
}

export function select<T extends string | number>(value: T, options: { value: T; label: string }[], onChange: (value: T) => void, id?: string) {
  return html`<select
    class="adm-input"
    id=${id ?? nothing}
    @change=${(event: Event) => {
      const raw = (event.target as HTMLSelectElement).value;
      const picked = options.find((option) => String(option.value) === raw);
      if (picked) onChange(picked.value);
    }}
  >
    ${options.map((option) => html`<option value=${String(option.value)} ?selected=${option.value === value}>${option.label}</option>`)}
  </select>`;
}

export function toggle(label: string, checked: boolean, onChange: (checked: boolean) => void, id?: string) {
  return html`<label class="adm-toggle">
    <input type="checkbox" id=${id ?? nothing} .checked=${checked} @change=${(event: Event) => onChange((event.target as HTMLInputElement).checked)} />
    <span>${label}</span>
  </label>`;
}

/** Segmented choices: one of a few, side by side. */
export function segmented<T extends string | number>(value: T, options: { value: T; label: string }[], onChange: (value: T) => void) {
  return html`<div class="adm-segmented" role="radiogroup">
    ${options.map(
      (option) => html`<button type="button" role="radio" aria-checked=${option.value === value} class=${option.value === value ? 'is-on' : ''} @click=${() => onChange(option.value)}>
        ${option.label}
      </button>`,
    )}
  </div>`;
}

export function spinner() {
  return html`<span class="adm-spinner" aria-hidden="true"></span>`;
}
