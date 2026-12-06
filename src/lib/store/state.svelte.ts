import type { Doc } from '../types';
import type { Me, Stats } from './types';

export const store = $state({
  docs: [] as Doc[],
  me: null as Me | null,
  stats: { total: 0, root: 0, branch: 0, users: 0 } as Stats,
  loaded: false,
  loadError: null as string | null,
});
