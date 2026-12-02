<script lang="ts">
	import { onMount, tick, untrack } from 'svelte';
	import * as Y from 'yjs';
	import Icon from '@iconify/svelte/dist/OfflineIcon.svelte';
	import type { OpenFile } from '#lib/ts/collab/yjs-project';
	import { applyReplacements, captureTargets, type ReplaceTarget } from '#lib/ts/collab/replace-in-files';
	import { buildMatcher, findMatches, MAX_MATCHES, replacementAt, type FindOptions, type TextMatch } from '#lib/ts/editor/find-in-files';

	let { mode, request = 0, canReplace, suggesting, files, onReveal, onClose }: {
		mode: 'find' | 'replace';
		/** Changes on every open request, so a shortcut switches the tab even when `mode` is unchanged. */
		request?: number;
		canReplace: boolean;
		suggesting: boolean;
		files: OpenFile[];
		onReveal: (fileId: string, offset: number, options: FindOptions) => void;
		onClose: () => void;
	} = $props();

	type Row = { key: string; entry: OpenFile; fileIndex: number; source: string; match: TextMatch; target: ReplaceTarget | null };

	const WIDTH = 780;
	const HEIGHT = 560;
	const MARGIN = 12;
	const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);

	let tab = $state<'find' | 'replace'>('find');
	let query = $state('');
	let searchQuery = $state('');
	let replaceText = $state('');
	let matchCase = $state(false);
	let wholeWord = $state(false);
	let regex = $state(false);
	let selectedIndex = $state(0);
	let version = $state(0);
	let status = $state('');
	let skippedKeys = $state<{ fileId: string; position: Y.RelativePosition }[]>([]);
	let viewport = $state(readViewport());
	let position = $state(initialPosition());
	let searchInput: HTMLInputElement | undefined = $state();
	let rowElements = $state<HTMLElement[]>([]);
	let listElement: HTMLElement | undefined = $state();

	let anchor: { fileId: string; position: Y.RelativePosition } | null = null;

	$effect.pre(() => {
		void request;
		tab = mode;
	});

	$effect(() => {
		const next = query;
		if (!next || next === searchQuery) {
			searchQuery = next;
			return;
		}
		const timer = setTimeout(() => (searchQuery = next), 120);
		return () => clearTimeout(timer);
	});

	let replacing = $derived(tab === 'replace' && canReplace && !suggesting);
	let options = $derived<FindOptions>({ query: searchQuery, matchCase, wholeWord, regex });
	let matcher = $derived(buildMatcher(options));
	let sortedFiles = $derived([...files].sort((a, b) => a.path.localeCompare(b.path)));
	let size = $derived({ width: Math.min(WIDTH, viewport.width - 2 * MARGIN), height: Math.min(HEIGHT, viewport.height - 2 * MARGIN) });

	let results = $derived.by(() => {
		void version;
		const rows: Row[] = [];
		let truncated = false;
		const fileIds = new Set<string>();
		if (!matcher?.ok) return { rows, truncated, fileCount: 0 };
		for (const [fileIndex, entry] of sortedFiles.entries()) {
			const remaining = MAX_MATCHES - rows.length;
			const source = entry.text.toString();
			const found = findMatches(source, matcher.regex, remaining);
			if (found.truncated) truncated = true;
			if (!found.matches.length) {
				if (truncated) break;
				continue;
			}
			fileIds.add(entry.fileId);
			// Pinning matches costs a walk of the document per match, so only Replace mode does it.
			const targets = replacing ? captureTargets(entry.text, found.matches) : null;
			found.matches.forEach((match, i) => rows.push({ key: `${entry.fileId}:${match.from}`, entry, fileIndex, source, match, target: targets?.[i] ?? null }));
			if (truncated) break;
		}
		return { rows, truncated, fileCount: fileIds.size };
	});
	let rows = $derived(results.rows);

	let skipped = $derived.by(() => {
		void version;
		const keys = new Set<string>();
		for (const { fileId, position: relative } of skippedKeys) {
			const entry = files.find((file) => file.fileId === fileId);
			const absolute = entry && Y.createAbsolutePositionFromRelativePosition(relative, entry.doc);
			if (absolute) keys.add(`${fileId}:${absolute.index}`);
		}
		return keys;
	});
	let ticked = $derived(rows.filter((row) => !skipped.has(row.key)));
	let selected = $derived(rows[selectedIndex] as Row | undefined);

	let preview = $derived.by(() => {
		void version;
		if (!selected) return null;
		const lines = selected.entry.text.toString().split('\n');
		const first = Math.max(1, selected.match.line - 2);
		const last = Math.min(lines.length, first + 5);
		return {
			first,
			lines: lines.slice(first - 1, last).map((line) => line.replace(/\r$/, ''))
		};
	});

	$effect(() => {
		void options;
		selectedIndex = 0;
		anchor = null;
		skippedKeys = [];
		status = '';
	});

	// Keep the selection on the same match when results refresh after edits.
	$effect(() => {
		const current = rows;
		untrack(() => {
			const entry = anchor && files.find((file) => file.fileId === anchor!.fileId);
			const at = entry && anchor ? resolve(entry, anchor.position) : undefined;
			const kept = at === undefined ? -1 : current.findIndex((row) => row.entry === entry && row.match.from === at);
			if (kept !== -1) selectedIndex = kept;
			else if (selectedIndex >= current.length) selectedIndex = Math.max(0, current.length - 1);
		});
	});

	$effect(() => {
		// Throttled rather than debounced, so steady typing by a collaborator still refreshes.
		let timer: ReturnType<typeof setTimeout> | undefined;
		const schedule = () => {
			timer ??= setTimeout(() => {
				timer = undefined;
				version++;
			}, 150);
		};
		for (const entry of files) entry.text.observe(schedule);
		return () => {
			clearTimeout(timer);
			for (const entry of files) entry.text.unobserve(schedule);
		};
	});

	onMount(() => {
		const measure = () => {
			viewport = readViewport();
			position = clamp(position.x, position.y);
		};
		window.addEventListener('resize', measure);
		return () => window.removeEventListener('resize', measure);
	});

	function readViewport() {
		return { width: window.innerWidth, height: window.innerHeight };
	}

	function initialPosition() {
		const width = Math.min(WIDTH, window.innerWidth - 2 * MARGIN);
		return { x: Math.round(Math.max(MARGIN, (window.innerWidth - width) / 2)), y: Math.max(MARGIN, Math.round(window.innerHeight * 0.08)) };
	}

	function clamp(x: number, y: number) {
		return {
			x: Math.round(Math.min(Math.max(MARGIN, x), Math.max(MARGIN, viewport.width - size.width - MARGIN))),
			y: Math.round(Math.min(Math.max(MARGIN, y), Math.max(MARGIN, viewport.height - size.height - MARGIN)))
		};
	}

	function startDrag(event: PointerEvent) {
		if (event.button !== 0 || (event.target as HTMLElement).closest('button')) return;
		event.preventDefault();
		const handle = event.currentTarget as HTMLElement;
		const startX = event.clientX - position.x;
		const startY = event.clientY - position.y;
		handle.setPointerCapture(event.pointerId);
		const move = (moveEvent: PointerEvent) => (position = clamp(moveEvent.clientX - startX, moveEvent.clientY - startY));
		const stop = () => {
			handle.removeEventListener('pointermove', move);
			handle.removeEventListener('pointerup', stop);
			handle.removeEventListener('pointercancel', stop);
		};
		handle.addEventListener('pointermove', move);
		handle.addEventListener('pointerup', stop);
		handle.addEventListener('pointercancel', stop);
	}

	function setTab(next: 'find' | 'replace') {
		tab = next;
		searchInput?.focus();
	}

	function resolve(entry: OpenFile, relative: Y.RelativePosition) {
		return Y.createAbsolutePositionFromRelativePosition(relative, entry.doc)?.index;
	}

	function select(index: number) {
		selectedIndex = index;
		const row = rows[index];
		anchor = row ? { fileId: row.entry.fileId, position: Y.createRelativePositionFromTypeIndex(row.entry.text, row.match.from) } : null;
		tick().then(() => rowElements[index]?.scrollIntoView({ block: 'nearest' }));
	}

	function replacement(row: Row) {
		if (!matcher?.ok) return replaceText;
		return replacementAt(row.source, matcher.regex, row.match.from, replaceText, regex)?.replacement ?? replaceText;
	}

	function toggle(row: Row) {
		if (skipped.has(row.key)) {
			skippedKeys = skippedKeys.filter(({ fileId, position: relative }) => {
				if (fileId !== row.entry.fileId) return true;
				return Y.createAbsolutePositionFromRelativePosition(relative, row.entry.doc)?.index !== row.match.from;
			});
		} else {
			skippedKeys = [...skippedKeys, { fileId: row.entry.fileId, position: Y.createRelativePositionFromTypeIndex(row.entry.text, row.match.from) }];
		}
	}

	function reveal(row: Row | undefined) {
		if (!row) return;
		onReveal(row.entry.fileId, row.match.from, options);
		onClose();
	}

	function replaceRows(targets: Row[]) {
		if (!replacing || !matcher?.ok || !targets.length) return null;
		const pattern = matcher.regex;
		let replaced = 0;
		let skippedCount = 0;
		const byFile = new Map<OpenFile, Row[]>();
		for (const row of targets) byFile.set(row.entry, [...(byFile.get(row.entry) ?? []), row]);
		for (const [entry, fileRows] of byFile) {
			if (!entry.provider.synced) {
				skippedCount += fileRows.length;
				continue;
			}
			const targets = fileRows.flatMap((row) => (row.target ? [row.target] : []));
			const result = applyReplacements(entry.text, targets, (current, from) => replacementAt(current, pattern, from, replaceText, regex));
			skippedCount += fileRows.length - targets.length;
			replaced += result.replaced;
			skippedCount += result.skipped;
		}
		version++;
		status = `Replaced ${replaced} ${replaced === 1 ? 'match' : 'matches'}${skippedCount ? `, skipped ${skippedCount} that changed` : ''}.`;
		return replaced;
	}

	function replaceSelected() {
		const row = selected;
		if (!row) return;
		const end = row.match.from + replacement(row).length;
		if (!replaceRows([row])) return;
		const next = rows.findIndex((candidate) => candidate.fileIndex > row.fileIndex || (candidate.fileIndex === row.fileIndex && candidate.match.from >= end));
		select(next === -1 ? Math.max(0, rows.length - 1) : next);
	}

	function replaceAll() {
		replaceRows(ticked);
		select(0);
	}

	function handleKey(event: KeyboardEvent) {
		event.stopPropagation();
		const target = event.target as HTMLElement;
		if (event.key === 'Escape') { event.preventDefault(); onClose(); return; }
		if (event.key === 'ArrowDown') { event.preventDefault(); select(Math.min(selectedIndex + 1, Math.max(0, rows.length - 1))); return; }
		if (event.key === 'ArrowUp') { event.preventDefault(); select(Math.max(selectedIndex - 1, 0)); return; }
		if (event.key === 'Enter' && target.tagName !== 'BUTTON') {
			event.preventDefault();
			if (replacing && target.dataset.field === 'replace') replaceSelected();
			else reveal(selected);
			return;
		}
		if (event.key === ' ' && replacing && target.closest('[data-field="results"]') && selected) {
			event.preventDefault();
			toggle(selected);
		}
	}

	function openModal(dialog: HTMLDialogElement) {
		dialog.showModal();
		tick().then(() => searchInput?.focus());
		return { destroy: () => dialog.close() };
	}

	function fileName(path: string) {
		return path.split('/').pop() ?? path;
	}

	function segments(match: TextMatch) {
		const start = Math.max(0, match.column - 40);
		const before = match.lineText.slice(start, match.column);
		return {
			before: (start > 0 ? '…' : '') + (start > 0 ? before : before.trimStart()),
			after: match.lineText.slice(match.column + match.text.length)
		};
	}
</script>

<dialog
	use:openModal
	class="fixed inset-0 m-0 h-dvh max-h-none w-screen max-w-none border-0 bg-transparent p-0"
	aria-label={replacing ? 'Replace in Files' : 'Find in Files'}
	oncancel={(event) => { event.preventDefault(); onClose(); }}
	onmousedown={(event) => { if (event.target === event.currentTarget) onClose(); }}
	onkeydown={handleKey}
>
	<section
		class="absolute flex flex-col overflow-hidden rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] text-[var(--color-ink)] shadow-2xl"
		style:left="{position.x}px"
		style:top="{position.y}px"
		style:width="{size.width}px"
		style:height="{size.height}px"
	>
		<!-- Dragging only moves the window; the keyboard does not need it. -->
		<!-- svelte-ignore a11y_no_static_element_interactions -->
		<header class="flex shrink-0 cursor-move select-none items-center gap-1 border-b border-[var(--color-line)] bg-[var(--color-surface-muted)] px-2" onpointerdown={startDrag}>
			<div class="flex items-end" role="tablist" aria-label="Mode">
				<button role="tab" aria-selected={!replacing} tabindex="-1" onclick={() => setTab('find')} class="border-b-2 px-2.5 py-2 text-xs {!replacing ? 'border-[var(--color-accent)] font-semibold text-[var(--color-accent)]' : 'border-transparent text-[var(--color-ink-muted)] hover:text-[var(--color-ink)]'}">Find</button>
				{#if canReplace}
					<button
						role="tab"
						aria-selected={replacing}
						tabindex="-1"
						disabled={suggesting}
						title={suggesting ? 'Switch to Editing to replace' : `Replace in Files (${isMac ? 'Cmd+Shift+H' : 'Ctrl+Shift+H'})`}
						onclick={() => setTab('replace')}
						class="border-b-2 px-2.5 py-2 text-xs disabled:cursor-not-allowed disabled:opacity-50 {replacing ? 'border-[var(--color-accent)] font-semibold text-[var(--color-accent)]' : 'border-transparent text-[var(--color-ink-muted)] enabled:hover:text-[var(--color-ink)]'}"
					>Replace</button>
				{/if}
			</div>
			{#if canReplace && suggesting}
				<span class="text-[11px] text-[var(--color-ink-muted)]">Switch to Editing to replace</span>
			{/if}
			<span class="ml-auto text-xs text-[var(--color-ink-muted)]" role="status">
				{#if matcher?.ok}
					{results.truncated ? `${MAX_MATCHES}+` : rows.length} {rows.length === 1 ? 'match' : 'matches'} in {results.fileCount} {results.fileCount === 1 ? 'file' : 'files'}
				{/if}
			</span>
			<button onclick={onClose} aria-label="Close" title="Close (Esc)" class="rounded p-1 text-[var(--color-ink-muted)] hover:bg-[var(--color-surface-sunken)]">
				<Icon icon="mdi:close" class="text-base" />
			</button>
		</header>

		<div class="flex shrink-0 items-center gap-2 border-b border-[var(--color-line)] px-3">
			<Icon icon="mdi:magnify" class="shrink-0 text-lg text-[var(--color-ink-muted)]" />
			<input
				bind:this={searchInput}
				bind:value={query}
				data-field="search"
				type="text"
				spellcheck="false"
				aria-label="Search text in project files"
				aria-invalid={matcher?.ok === false}
				placeholder="Find in files…"
				class="min-w-0 flex-1 bg-transparent py-2.5 text-sm placeholder:text-[var(--color-ink-muted)] focus:outline-none"
			/>
			{#each [{ label: 'Match case', text: 'Aa', on: matchCase, set: () => (matchCase = !matchCase) }, { label: 'Whole words', text: 'W', on: wholeWord, set: () => (wholeWord = !wholeWord) }, { label: 'Regex', text: '.*', on: regex, set: () => (regex = !regex) }] as option (option.label)}
				<button
					aria-pressed={option.on}
					aria-label={option.label}
					title={option.label}
					onclick={() => { option.set(); searchInput?.focus(); }}
					class="h-6 min-w-6 rounded px-1 font-mono text-xs {option.on ? 'bg-[var(--color-accent-soft)] text-[var(--color-accent)] ring-1 ring-[var(--color-accent)]' : 'text-[var(--color-ink-muted)] hover:bg-[var(--color-surface-sunken)]'}"
				>{option.text}</button>
			{/each}
		</div>
		{#if matcher && !matcher.ok}
			<p class="shrink-0 border-b border-[var(--color-line)] px-3 py-1 text-xs text-[var(--color-danger)]" role="alert">{matcher.error}</p>
		{/if}

		{#if replacing}
			<div class="flex shrink-0 items-center gap-2 border-b border-[var(--color-line)] px-3">
				<Icon icon="mdi:find-replace" class="shrink-0 text-lg text-[var(--color-ink-muted)]" />
				<input
					bind:value={replaceText}
					data-field="replace"
					type="text"
					spellcheck="false"
					aria-label="Replace with"
					placeholder={regex ? 'Replace with ($1, $& for groups)…' : 'Replace with…'}
					class="min-w-0 flex-1 bg-transparent py-2.5 text-sm placeholder:text-[var(--color-ink-muted)] focus:outline-none"
				/>
				<button onclick={replaceSelected} disabled={!selected} class="rounded border border-[var(--color-line)] px-2 py-1 text-xs hover:bg-[var(--color-surface-sunken)] disabled:opacity-50">Replace</button>
				<button onclick={replaceAll} disabled={!ticked.length} class="rounded bg-[var(--color-accent)] px-2 py-1 text-xs font-medium text-[var(--color-surface)] hover:opacity-90 disabled:opacity-50">Replace all ({ticked.length})</button>
			</div>
		{/if}

		<div
			class="min-h-0 flex-1 overflow-y-auto py-1 focus:outline-none"
			role="listbox"
			aria-label="Matches"
			aria-activedescendant={selected ? `find-match-${selectedIndex}` : undefined}
			tabindex="0"
			data-field="results"
			bind:this={listElement}
		>
			{#if !matcher}
				<p class="px-3 py-4 text-center text-sm text-[var(--color-ink-muted)]">{regex ? 'Type a pattern to search.' : 'Type at least 2 characters to search.'}</p>
			{:else if matcher.ok && rows.length === 0}
				<p class="px-3 py-4 text-center text-sm text-[var(--color-ink-muted)]">No matches.</p>
			{/if}
			{#each rows as row, index (row.key)}
				{@const parts = segments(row.match)}
				{@const active = index === selectedIndex}
				<!-- The listbox keeps focus and handles the keyboard; options are tracked with aria-activedescendant. -->
				<!-- svelte-ignore a11y_click_events_have_key_events, a11y_interactive_supports_focus -->
				<div
					bind:this={rowElements[index]}
					id="find-match-{index}"
					role="option"
					aria-selected={active}
					title={`${row.entry.path}:${row.match.line}`}
					onclick={() => { select(index); listElement?.focus(); }}
					ondblclick={() => reveal(row)}
					class="flex cursor-default items-center gap-2 px-3 py-1 font-mono text-xs {active ? 'bg-[var(--color-accent-soft)]' : 'hover:bg-[var(--color-surface-muted)]'}"
				>
					{#if replacing}
						<input type="checkbox" tabindex="-1" checked={!skipped.has(row.key)} onclick={(event) => { event.stopPropagation(); toggle(row); }} aria-label="Include this match" class="shrink-0 accent-[var(--color-accent)]" />
					{/if}
					<span class="min-w-0 flex-1 truncate whitespace-pre">{parts.before}{#if replacing}<del class="rounded-sm bg-[color-mix(in_srgb,var(--color-danger)_18%,transparent)] text-[var(--color-danger)]">{row.match.text}</del><ins class="rounded-sm bg-[color-mix(in_srgb,var(--color-success)_18%,transparent)] text-[var(--color-success)] no-underline">{replacement(row)}</ins>{:else}<mark class="rounded-sm bg-[color-mix(in_srgb,var(--color-accent)_28%,transparent)] text-inherit">{row.match.text}</mark>{/if}{parts.after}</span>
					<span class="shrink-0 font-sans text-[11px] text-[var(--color-ink-muted)]">{fileName(row.entry.path)} <span class="tabular-nums">{row.match.line}</span></span>
				</div>
			{/each}
			{#if results.truncated}
				<p class="px-3 py-2 text-center text-xs text-[var(--color-ink-muted)]">Showing the first {MAX_MATCHES} matches. Refine the search to see more.</p>
			{/if}
		</div>

		<div class="h-40 shrink-0 overflow-hidden border-t border-[var(--color-line)] bg-[var(--color-surface-muted)]">
			{#if selected && preview}
				<div class="truncate px-3 pt-1.5 text-[11px] text-[var(--color-ink-muted)]">{selected.entry.path}</div>
				<pre class="overflow-hidden px-3 py-1 font-mono text-xs leading-5" aria-label="Preview">{#each preview.lines as line, i}{@const number = preview.first + i}<span class="inline-block w-8 select-none pr-3 text-right tabular-nums text-[var(--color-ink-muted)]">{number}</span>{#if number === selected.match.line}{line.slice(0, selected.match.column)}{#if replacing}<del class="bg-[color-mix(in_srgb,var(--color-danger)_18%,transparent)] text-[var(--color-danger)]">{selected.match.text}</del><ins class="bg-[color-mix(in_srgb,var(--color-success)_18%,transparent)] text-[var(--color-success)] no-underline">{replacement(selected)}</ins>{:else}<mark class="bg-[color-mix(in_srgb,var(--color-accent)_28%,transparent)] text-inherit">{selected.match.text}</mark>{/if}{line.slice(selected.match.column + selected.match.text.length)}{:else}{line}{/if}{'\n'}{/each}</pre>
			{:else}
				<p class="px-3 py-4 text-center text-xs text-[var(--color-ink-muted)]">Select a match to preview it.</p>
			{/if}
		</div>

		<footer class="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-1 border-t border-[var(--color-line)] px-3 py-1.5 text-xs text-[var(--color-ink-muted)]">
			<span><kbd class="font-mono">↑↓</kbd> select</span>
			<span><kbd class="font-mono">↵</kbd> {replacing ? 'open (in Replace field: replace)' : 'open'}</span>
			{#if replacing}<span><kbd class="font-mono">Space</kbd> include or skip (in list)</span>{/if}
			<span><kbd class="font-mono">Esc</kbd> close</span>
			{#if status}<span class="ml-auto text-[var(--color-ink)]" role="status">{status}</span>{/if}
		</footer>
	</section>
</dialog>

<style>
	dialog::backdrop {
		background: transparent;
		backdrop-filter: none;
	}
</style>
