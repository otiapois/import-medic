import { startHydration } from './startup';

startHydration(() => import('./repair-client'));
