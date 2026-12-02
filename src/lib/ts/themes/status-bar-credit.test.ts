import { test } from 'node:test';
import assert from 'node:assert/strict';
import { get } from 'svelte/store';
import { claimStatusBarCredit, statusBarCreditStore } from './branding';

test('the floating credit returns once every status bar released its claim', () => {
    assert.equal(get(statusBarCreditStore), 0);
    const first = claimStatusBarCredit();
    const second = claimStatusBarCredit();
    assert.equal(get(statusBarCreditStore), 2);
    first();
    first();
    assert.equal(get(statusBarCreditStore), 1);
    second();
    assert.equal(get(statusBarCreditStore), 0);
});
