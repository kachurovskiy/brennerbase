import type { AppState } from './data/types';
import { componentIds } from './detail/catalog';

export const initialState: AppState = {
  terrainOpacity: 100,
  selected: 'brenner', position: 0.60,
  component: '',
};
const bounded = (value: string | null, fallback: number, min: number, max: number) => {
  if (value === null || value.trim() === '') return fallback;
  const number = Number(value); return Number.isFinite(number) ? Math.min(max, Math.max(min, number)) : fallback;
};
export function readState(hash: string, ids: string[],networkIds:string[]=[]): AppState {
  const params = new URLSearchParams(hash.replace(/^#/, ''));
  return {
    ...initialState,
    terrainOpacity: bounded(params.get('terrain'),100,0,100),
    selected: ids.includes(params.get('place') || '') ? params.get('place')! : initialState.selected,
    position: bounded(params.get('at'), initialState.position, 0, 1),
    component: componentIds.includes(params.get('component') || '') || networkIds.includes(params.get('component')||'') || /^(building|tree)-\d{1,5}$/.test(params.get('component')||'') ? params.get('component')! : '',
  };
}
export function stateHash(state: AppState): string {
  return new URLSearchParams({place:state.selected,at:state.position.toFixed(5),terrain:String(state.terrainOpacity),component:state.component}).toString();
}
