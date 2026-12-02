import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { get } from 'svelte/store';
import { closePalette, openFilePalette, paletteOpenStore, paletteTabStore } from './palette';

describe('palette shortcut', () => {
    test('opens on the All tab and switches to Files when pressed again', () => {
        closePalette();
        openFilePalette();
        assert.equal(get(paletteOpenStore), true);
        assert.equal(get(paletteTabStore), 'all');
        openFilePalette();
        assert.equal(get(paletteTabStore), 'files');
        closePalette();
        openFilePalette();
        assert.equal(get(paletteTabStore), 'all');
    });
});
