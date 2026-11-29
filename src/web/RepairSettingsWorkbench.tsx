import type { PlatformId } from '../core/types';
import RepairSettings from './RepairSettings';
import { Workbench } from './Workbench';

export function RepairSettingsWorkbench({ initialPlatform }: { initialPlatform: PlatformId }) {
  return <Workbench initialPlatform={initialPlatform} settings={RepairSettings} />;
}
