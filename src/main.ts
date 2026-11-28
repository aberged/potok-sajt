import { render } from 'lit-html';
import { installGalleries } from './gallery';
import { loadFonts } from './model/fonts';
import { boot, watchMode } from './store/boot';
import { onChange, state } from './store/state';
import { appView } from './views/app';
import { setUi, ui } from './views/common';

if (import.meta.env.DEV) {
  const { seedDevSite } = await import('./dev-tools');
  const { installDevPotok } = await import('./potok-dev');
  seedDevSite();
  installDevPotok();
  // For checks in the browser: the app's state.
  (window as unknown as { __sajt: typeof state }).__sajt = state;
}

// No top-level await below this point: the build wrapper (vite.config.ts) runs
// this code inside a plain function.

const root = document.querySelector<HTMLElement>('#sajt')!;

setUi(document.documentElement.lang);
loadFonts();
installGalleries();
watchMode();
onChange(() => render(appView(), root));
render(appView(), root);
void boot(ui.t);
