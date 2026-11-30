import { unmountSitePath } from './seo/base-path.mjs';
import './styles.css';
// Keep the guided refinements after the base rules in every entry's shared CSS.
import './workbench/guided-experience.css';

export type Ready = (flush: (work: () => void) => void) => void;
type Client = { activate: (ready: Ready) => void };

export function mount() {
  return {
    root: document.getElementById('root')!,
    pathname: unmountSitePath(window.location.pathname, import.meta.env.BASE_URL),
  };
}

function fileTransfer(files: readonly File[]) {
  const transfer = new DataTransfer();
  for (const file of files) transfer.items.add(file);
  return transfer;
}

const control = 'button, input, select, textarea, summary, label[for]';
const tabKeys = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End']);

/** Keep the prerendered controls usable while the interaction imports React. */
export function startHydration(load: () => Promise<Client>) {
  const root = document.getElementById('root')!;
  const listeners = new AbortController();
  const pending: (() => void)[] = [];
  const resetValues = new Map<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement, string>();
  const resetAttributes = new Map<Element, Map<string, string | null>>();
  let loading = false;
  let hydrating = false;

  function activate() {
    if (loading) return;
    loading = true;
    void load().then(({ activate: hydrate }) => {
      hydrating = true;
      // Supply React's original SSR values before replaying anything the user changed.
      for (const [node, value] of resetValues) node.value = value;
      resetValues.clear();
      for (const [node, attributes] of resetAttributes) {
        for (const [name, original] of attributes) {
          if (original == null) node.removeAttribute(name);
          else node.setAttribute(name, original);
        }
      }
      resetAttributes.clear();
      hydrate(flush => {
        listeners.abort();
        resetValues.clear();
        resetAttributes.clear();
        for (const replay of pending.splice(0)) flush(replay);
      });
    }).catch(error => {
      loading = false;
      console.error(error);
    });
  }

  function listen<K extends keyof DocumentEventMap>(type: K, handler: (event: DocumentEventMap[K]) => void) {
    document.addEventListener(type, handler, { capture: true, signal: listeners.signal });
  }

  function inWorkbench(event: Event) {
    return event.target instanceof Element && root.contains(event.target) ? event.target : null;
  }

  function queue(event: Event, replay: () => void, cancel = true) {
    if (cancel) event.preventDefault();
    event.stopImmediatePropagation();
    pending.push(replay);
    activate();
  }

  function provisionalTab(tab: HTMLElement) {
    const tabList = tab.closest('.platform-tabs');
    const previous = tabList?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (!previous || previous === tab) return;
    function change(node: Element, name: string, value: string) {
      let attributes = resetAttributes.get(node);
      if (!attributes) {
        attributes = new Map();
        resetAttributes.set(node, attributes);
      }
      if (!attributes.has(name)) attributes.set(name, node.getAttribute(name));
      node.setAttribute(name, value);
    }
    change(previous, 'aria-selected', 'false');
    change(previous, 'tabindex', '-1');
    change(tab, 'aria-selected', 'true');
    change(tab, 'tabindex', '0');
    const panel = document.getElementById(tab.getAttribute('aria-controls') ?? '');
    if (panel) change(panel, 'aria-labelledby', tab.id);
  }

  const prepare = (event: Event) => {
    if (inWorkbench(event)?.closest(control)) activate();
  };
  listen('pointerdown', prepare);
  listen('focusin', prepare);
  listen('click', event => {
    const target = inWorkbench(event)?.closest<HTMLElement>(control);
    if (!target) return;
    const { altKey, ctrlKey, metaKey, shiftKey, detail } = event;
    const replayClick = () => {
      if (target.isConnected) target.dispatchEvent(new MouseEvent('click', {
        bubbles: true, cancelable: true, altKey, ctrlKey, metaKey, shiftKey, detail,
      }));
    };
    if (target instanceof HTMLInputElement && (target.type === 'checkbox' || target.type === 'radio')) {
      const checked = target.checked;
      // Keep the trusted click's immediate native state and deliver the same change
      // to React once. The tracked setter prepares the synthetic click's prior state.
      queue(event, () => {
        if (!target.isConnected) return;
        target.checked = !checked;
        replayClick();
      }, false);
    } else if (target instanceof HTMLButtonElement || target.tagName === 'SUMMARY') {
      if (!hydrating && target.matches('.platform-tabs [role="tab"]')) provisionalTab(target);
      queue(event, replayClick);
    } else {
      // Labels need their trusted browser default to activate the native control.
      activate();
    }
  });

  const captureValue = (event: Event) => {
    const node = inWorkbench(event);
    if (node instanceof HTMLInputElement && node.type === 'file') {
      if (event.type !== 'change') return;
      const files = Array.from(node.files ?? []);
      queue(event, () => {
        if (!node.isConnected) return;
        node.files = fileTransfer(files).files;
        node.dispatchEvent(new Event('change', { bubbles: true }));
      }, false);
      return;
    }
    if (!(node instanceof HTMLInputElement || node instanceof HTMLSelectElement || node instanceof HTMLTextAreaElement) ||
        (node instanceof HTMLInputElement && (node.type === 'checkbox' || node.type === 'radio'))) return;
    if (!resetValues.has(node)) {
      const original = node instanceof HTMLSelectElement
        ? [...node.options].find(option => option.defaultSelected)?.value ?? node.options[0]?.value ?? ''
        : node.defaultValue;
      resetValues.set(node, original);
    }
    const { value } = node;
    queue(event, () => {
      if (!node.isConnected) return;
      // Use the native setter so React sees this as input rather than a controlled assignment.
      Object.getOwnPropertyDescriptor(Object.getPrototypeOf(node), 'value')?.set?.call(node, value);
      node.dispatchEvent(new Event(event.type, { bubbles: true }));
    }, false);
  };
  listen('input', captureValue);
  listen('change', captureValue);

  listen('keydown', event => {
    const key = event.key;
    const target = event.target instanceof HTMLElement ? event.target : document.body;
    // Row search only exists after an active price comparison has already hydrated.
    const globalShortcut = key === '?' &&
      !event.altKey && !event.ctrlKey && !event.metaKey && !event.isComposing && !event.repeat &&
      !target.isContentEditable && !target.closest('input, select, textarea, [role="textbox"], [role="combobox"]');
    const tabNavigation = root.contains(target) && target.matches('[role="tab"]') && tabKeys.has(key);
    if (!globalShortcut && !tabNavigation) return;
    const { code, altKey, ctrlKey, metaKey, shiftKey } = event;
    queue(event, () => {
      if (target.isConnected) target.dispatchEvent(new KeyboardEvent('keydown', {
        key, code, altKey, ctrlKey, metaKey, shiftKey, bubbles: true, cancelable: true,
      }));
    });
  });

  function drag(event: DragEvent) {
    const target = inWorkbench(event);
    if (!target || !event.dataTransfer?.types.includes('Files')) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
    activate();
  }
  listen('dragenter', drag);
  listen('dragover', drag);
  listen('drop', event => {
    const target = inWorkbench(event);
    if (!target || !event.dataTransfer?.types.includes('Files')) return;
    const files = Array.from(event.dataTransfer.files);
    queue(event, () => {
      if (target.isConnected) target.dispatchEvent(new DragEvent('drop', {
        bubbles: true, cancelable: true, dataTransfer: fileTransfer(files),
      }));
    });
  });

  function followHash() {
    const params = new URLSearchParams(window.location.search);
    let savedLocale: string | null = null;
    try {
      savedLocale =
        window.localStorage.getItem('importmedic.locale') ??
        window.localStorage.getItem('smart-tools-language');
    } catch {
      // Ignore restricted storage
    }
    const arabicBrowser = (window.navigator.language ?? '').toLowerCase().startsWith('ar');
    if (
      window.location.hash.startsWith('#task=') ||
      params.has('mode') ||
      params.has('lang') ||
      (savedLocale && savedLocale !== 'en') ||
      arabicBrowser
    ) {
      activate();
    }
  }
  window.addEventListener('hashchange', followHash, { signal: listeners.signal });
  followHash();
}
