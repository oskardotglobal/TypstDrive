import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import * as Y from 'yjs';
import { applyReplacements, captureTargets } from './replace-in-files';
import type { TextMatch } from '../editor/find-in-files';

const m = (from: number, to: number, text: string): TextMatch => ({ from, to, text, line: 1, lineText: '', column: from });

function setup(content: string) {
    const doc = new Y.Doc();
    const text = doc.getText('t');
    text.insert(0, content);
    return { doc, text };
}

describe('replace in files', () => {
    test('replaces captured matches', () => {
        const { text } = setup('a cat and a cat');
        const targets = captureTargets(text, [m(2, 5, 'cat'), m(12, 15, 'cat')]);
        assert.deepEqual(applyReplacements(text, targets, () => 'dog'), { replaced: 2, skipped: 0 });
        assert.equal(text.toString(), 'a dog and a dog');
    });

    test('passes the current match text to the replacement', () => {
        const { text } = setup('Cat cat');
        applyReplacements(text, captureTargets(text, [m(0, 3, 'Cat'), m(4, 7, 'cat')]), (current) => current.toUpperCase());
        assert.equal(text.toString(), 'CAT CAT');
    });

    test('follows text inserted before a match', () => {
        const { text } = setup('a cat');
        const targets = captureTargets(text, [m(2, 5, 'cat')]);
        text.insert(0, 'well, ');
        assert.deepEqual(applyReplacements(text, targets, () => 'dog'), { replaced: 1, skipped: 0 });
        assert.equal(text.toString(), 'well, a dog');
    });

    test('does not swallow text typed right after a match', () => {
        const { text } = setup('a cat');
        const targets = captureTargets(text, [m(2, 5, 'cat')]);
        text.insert(5, 's');
        assert.deepEqual(applyReplacements(text, targets, () => 'dog'), { replaced: 1, skipped: 0 });
        assert.equal(text.toString(), 'a dogs');
    });

    test('skips a match whose text was changed meanwhile', () => {
        const { text } = setup('a cat and a cat');
        const targets = captureTargets(text, [m(2, 5, 'cat'), m(12, 15, 'cat')]);
        text.delete(12, 3);
        text.insert(12, 'cab');
        assert.deepEqual(applyReplacements(text, targets, () => 'dog'), { replaced: 1, skipped: 1 });
        assert.equal(text.toString(), 'a dog and a cab');
    });

    test('skips a match that was deleted meanwhile', () => {
        const { text } = setup('a cat and a cat');
        const targets = captureTargets(text, [m(2, 5, 'cat'), m(12, 15, 'cat')]);
        text.delete(9, 6);
        assert.deepEqual(applyReplacements(text, targets, () => 'dog'), { replaced: 1, skipped: 1 });
        assert.equal(text.toString(), 'a dog and');
    });

    test('a remote edit between search and replace is respected', () => {
        const { doc, text } = setup('a cat and a cat');
        const remote = new Y.Doc();
        Y.applyUpdate(remote, Y.encodeStateAsUpdate(doc));
        const targets = captureTargets(text, [m(2, 5, 'cat'), m(12, 15, 'cat')]);
        remote.getText('t').insert(0, 'so, ');
        Y.applyUpdate(doc, Y.encodeStateAsUpdate(remote));
        assert.deepEqual(applyReplacements(text, targets, () => 'dog'), { replaced: 2, skipped: 0 });
        assert.equal(text.toString(), 'so, a dog and a dog');
    });

    test('one undo step reverts all replacements in a file', () => {
        const { text } = setup('cat cat');
        const undo = new Y.UndoManager(text);
        applyReplacements(text, captureTargets(text, [m(0, 3, 'cat'), m(4, 7, 'cat')]), () => 'dog');
        assert.equal(text.toString(), 'dog dog');
        undo.undo();
        assert.equal(text.toString(), 'cat cat');
    });
});
