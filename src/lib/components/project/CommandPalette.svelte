<script lang="ts">
	import { tick } from 'svelte';
	import { get } from 'svelte/store';
	import Icon from '@iconify/svelte/dist/OfflineIcon.svelte';
	import type { ProjectFile } from '#lib/ts/drive/project-tree';
	import { previewKindFor } from '#lib/ts/drive/file-preview';
	import { closePalette, paletteTabStore } from '#lib/ts/editor/palette';
	import { paletteSections, parsePaletteInput, type PaletteItem, type PaletteTab } from '#lib/ts/editor/palette-items';
	import { recentFiles } from '#lib/ts/editor/recent-files';
	import type { SlashConfig } from '#lib/ts/editor/slash/slash-session';
	import { pageActionsStore } from '#lib/ts/editor/slash/page-actions';
	import { editorViewStore } from '#lib/ts/store';

	let { projectId, files, openTabs, commandConfig, onSelectFile }: {
		projectId: string;
		files: ProjectFile[];
		openTabs: string[];
		commandConfig: SlashConfig | null;
		onSelectFile: (file: ProjectFile) => void;
	} = $props();

	const tabs: { id: PaletteTab; label: string }[] = [
		{ id: 'all', label: 'All' },
		{ id: 'files', label: 'Files' },
		{ id: 'commands', label: 'Commands' }
	];
	const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);
	let recent = $derived(recentFiles(projectId));

	let input: HTMLInputElement | undefined = $state();
	let query = $state('');
	let selectedIndex = $state(0);
	let tab = $derived($paletteTabStore);

	let sections = $derived.by(() => {
		void $pageActionsStore;
		return paletteSections(tab, files, recent, commandConfig, query, openTabs);
	});
	let items = $derived(sections.flatMap((section) => section.items));

	$effect(() => {
		void items;
		selectedIndex = 0;
	});

	function setTab(next: PaletteTab) {
		paletteTabStore.set(next);
		input?.focus();
	}

	function handleInput(event: Event) {
		const raw = (event.currentTarget as HTMLInputElement).value;
		const parsed = parsePaletteInput(tab, raw);
		if (parsed.tab !== tab) paletteTabStore.set(parsed.tab);
		query = parsed.query;
		if (input && input.value !== parsed.query) input.value = parsed.query;
	}

	function handleKey(event: KeyboardEvent) {
		event.stopPropagation();
		if (event.key === 'Escape') { closePalette(); return; }
		if (event.key === 'Tab') {
			event.preventDefault();
			const index = tabs.findIndex((entry) => entry.id === tab);
			setTab(tabs[(index + (event.shiftKey ? tabs.length - 1 : 1)) % tabs.length].id);
			return;
		}
		if (event.key === 'Backspace' && query === '' && tab === 'commands') { event.preventDefault(); setTab('all'); return; }
		if (event.key === 'ArrowDown') { event.preventDefault(); selectedIndex = Math.min(selectedIndex + 1, items.length - 1); }
		if (event.key === 'ArrowUp') { event.preventDefault(); selectedIndex = Math.max(selectedIndex - 1, 0); }
		if (event.key === 'Enter') { event.preventDefault(); if (items[selectedIndex]) selectItem(items[selectedIndex]); }
	}

	async function selectItem(item: PaletteItem) {
		if (item.kind === 'file') {
			onSelectFile(item.file);
			closePalette();
			return;
		}
		const view = get(editorViewStore);
		const config = commandConfig;
		if (!view || !config || view.state.readOnly) return;
		closePalette();
		await tick();
		view.focus();
		item.command.run(view, config.context);
	}

	function openModal(dialog: HTMLDialogElement) {
		dialog.showModal();
		input?.focus();
		return { destroy: () => dialog.close() };
	}

	function fileName(path: string) {
		return path.split('/').pop() ?? path;
	}

	function fileFolder(path: string) {
		const slash = path.lastIndexOf('/');
		return slash === -1 ? '' : path.slice(0, slash);
	}

	function fileIcon(file: ProjectFile) {
		const preview = previewKindFor(file.mime_type, file.path);
		if (preview === 'image') return 'mdi:image-outline';
		if (preview === 'pdf') return 'mdi:file-pdf-box';
		return file.kind === 'text' ? 'mdi:file-document-outline' : 'mdi:file-outline';
	}

	function offsetOf(sectionIndex: number) {
		return sections.slice(0, sectionIndex).reduce((sum, section) => sum + section.items.length, 0);
	}

	function commandGroupBefore(sectionItems: PaletteItem[], index: number) {
		if (tab !== 'commands' || query.trim()) return '';
		const item = sectionItems[index];
		const previous = sectionItems[index - 1];
		if (item.kind !== 'command') return '';
		return previous?.kind !== 'command' || previous.command.group !== item.command.group ? item.command.group : '';
	}
</script>

<dialog
	use:openModal
	class="fixed inset-0 m-0 flex h-dvh max-h-none w-screen max-w-none items-start justify-center border-0 bg-transparent px-3 pb-4 pt-4 sm:pt-8"
	aria-label="Search everywhere"
	oncancel={(event) => { event.preventDefault(); closePalette(); }}
	onmousedown={(e) => { if (e.target === e.currentTarget) closePalette(); }}
>
	<div class="flex max-h-full w-full max-w-[620px] flex-col rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] shadow-2xl overflow-hidden">
		<div class="flex shrink-0 items-end gap-1 px-2 border-b border-[var(--color-line)] bg-[var(--color-surface-muted)]" role="tablist">
			{#each tabs as entry (entry.id)}
				<button
					role="tab"
					aria-selected={tab === entry.id}
					tabindex="-1"
					onmousedown={(event) => event.preventDefault()}
					onclick={() => setTab(entry.id)}
					class="px-2.5 py-2 text-xs border-b-2 {tab === entry.id ? 'border-[var(--color-accent)] font-semibold text-[var(--color-accent)]' : 'border-transparent text-[var(--color-ink-muted)] hover:text-[var(--color-ink)]'}"
				>{entry.label}</button>
			{/each}
			<span class="ml-auto self-center text-[11px] text-[var(--color-ink-muted)]">Tab to switch</span>
		</div>

		<div class="flex shrink-0 items-center gap-2 px-3 border-b border-[var(--color-line)]">
			<Icon icon="mdi:magnify" class="text-lg text-[var(--color-ink-muted)] flex-shrink-0" />
			<input
				bind:this={input}
				value={query}
				oninput={handleInput}
				onkeydown={handleKey}
				type="text"
				aria-label="Search files and commands"
				placeholder={tab === 'commands' ? 'Search commands…' : tab === 'files' ? 'Go to file…' : 'Search files, or type / for commands…'}
				class="min-w-0 flex-1 py-3 bg-transparent text-sm text-[var(--color-ink)] placeholder:text-[var(--color-ink-muted)] focus:outline-none"
			/>
		</div>

		<div class="h-80 min-h-0 overflow-y-auto py-1" role="listbox" aria-label="Results">
			{#if tab === 'commands' && !commandConfig}
				<p class="px-4 py-6 text-center text-sm text-[var(--color-ink-muted)]">Open a text file you can edit to run commands.</p>
			{:else if items.length === 0}
				<p class="px-4 py-6 text-center text-sm text-[var(--color-ink-muted)]">{query.trim() ? 'No results.' : 'Type to search files, or / for commands.'}</p>
			{/if}
			{#each sections as section, sectionIndex (section.title)}
				{#if tab !== 'commands'}
					<div class="flex justify-between px-3 pb-1 pt-2 text-[10px] font-semibold uppercase tracking-wider text-[var(--color-ink-muted)]" role="presentation">
						<span>{section.title}</span>
						{#if section.total > section.items.length}<span class="font-normal normal-case tracking-normal">{section.items.length} of {section.total}</span>{/if}
					</div>
				{/if}
				{#each section.items as item, i (item.kind + item.id)}
					{@const index = offsetOf(sectionIndex) + i}
					{@const active = index === selectedIndex}
					{@const detail = item.kind === 'command' ? item.command.description : fileFolder(item.file.path)}
					{@const group = commandGroupBefore(section.items, i)}
					{#if group}
						<div class="px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--color-ink-muted)]" role="presentation">{group}</div>
					{/if}
					<button
						role="option"
						aria-selected={active}
						class="w-full flex items-center gap-2 px-3 py-1.5 text-[13px] leading-4 text-left {active ? 'bg-[var(--color-accent-soft)] text-[var(--color-accent)]' : 'text-[var(--color-ink)] hover:bg-[var(--color-surface-muted)]'}"
						title={item.kind === 'command' ? `${item.command.label}: ${detail}` : item.file.path}
						onmouseenter={() => (selectedIndex = index)}
						onmousedown={(event) => event.preventDefault()}
						onclick={() => selectItem(item)}
					>
						<Icon icon={item.kind === 'command' ? item.command.icon : fileIcon(item.file)} class="text-sm flex-shrink-0 text-[var(--color-ink-muted)]" />
						<span class="flex flex-1 min-w-0 items-baseline gap-2">
							<span class="truncate {detail ? 'max-w-[65%] shrink-0' : 'flex-1'}">{item.kind === 'command' ? item.command.label : fileName(item.file.path)}</span>
							{#if detail}
								<span class="min-w-0 flex-1 text-xs text-[var(--color-ink-muted)] truncate">{detail}</span>
							{/if}
						</span>
					</button>
				{/each}
			{/each}
		</div>

		<div class="px-3 py-1.5 border-t border-[var(--color-line)] flex shrink-0 flex-wrap gap-x-4 gap-y-1 text-xs text-[var(--color-ink-muted)]">
			<span><kbd class="font-mono">↑↓</kbd> navigate</span>
			<span><kbd class="font-mono">↵</kbd> open or run</span>
			<span><kbd class="font-mono">Esc</kbd> close</span>
			<span class="ml-auto opacity-70">{isMac ? 'Cmd+P' : 'Ctrl+P'} again: Files</span>
		</div>
	</div>
</dialog>

<style>
	dialog::backdrop {
		background: transparent;
		backdrop-filter: none;
	}
</style>
