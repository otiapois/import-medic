import type { GuidedTask } from '../../core/ux/guided-catalog';

export type A12TaskId = 'encoding-inspector' | 'starter-templates' | 'cli-recipe';
export type A12Task = {
  readonly id: A12TaskId;
  readonly title: string;
  readonly outcome: string;
  readonly formats: string;
  readonly route: '/';
  readonly mode: A12TaskId;
  readonly starterFor: string;
  readonly subMode?: never;
  readonly formatNote?: never;
};
export type LaunchTask = GuidedTask | A12Task;
