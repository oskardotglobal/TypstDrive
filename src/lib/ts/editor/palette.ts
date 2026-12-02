import { get, writable } from 'svelte/store';
import type { PaletteTab } from './palette-items';

export const paletteOpenStore = writable(false);
export const paletteTabStore = writable<PaletteTab>('all');

export function openFilePalette() {
    paletteTabStore.set(get(paletteOpenStore) ? 'files' : 'all');
    paletteOpenStore.set(true);
}

export function closePalette() {
    paletteOpenStore.set(false);
}
