import { startHydration } from './startup';

if (import.meta.env.DEV) {
  void import('./development-entry');
} else {
  startHydration(() => import('./home-client'));
}
