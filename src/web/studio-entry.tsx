import { startHydration } from './startup';

startHydration(() => import('./studio-client'));
