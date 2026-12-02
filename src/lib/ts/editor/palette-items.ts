import { isPlaceholder, type ProjectFile } from '../drive/project-tree';
import { fuzzyMatch } from './slash/fuzzy-match';
import { rankCommands } from './slash/slash-commands';
import type { SlashCommand } from './slash/slash-command-types';
import type { SlashConfig } from './slash/slash-session';

export type PaletteItem =
    | { kind: 'file'; id: string; file: ProjectFile }
    | { kind: 'command'; id: string; command: SlashCommand };

export type PaletteTab = 'all' | 'files' | 'commands';

export interface PaletteSection {
    title: 'Recently opened' | 'Files' | 'Commands';
    items: PaletteItem[];
    total: number;
}

export const ALL_TAB_GROUP_LIMIT = 5;

export function parsePaletteInput(tab: PaletteTab, raw: string): { tab: PaletteTab; query: string } {
    if (raw.startsWith('/')) return { tab: 'commands', query: raw.slice(1) };
    return { tab, query: raw };
}

function fileItems(files: ProjectFile[], recent: string[], query: string): PaletteItem[] {
    const projectFiles = files.filter((file) => !isPlaceholder(file.path));
    const q = query.trim();
    if (!q) {
        const byId = new Map(projectFiles.map((file) => [file.id, file]));
        const first = recent.map((id) => byId.get(id)).filter((file): file is ProjectFile => !!file);
        const firstIds = new Set(first.map((file) => file.id));
        return [...first, ...projectFiles.filter((file) => !firstIds.has(file.id))].map((file) => ({ kind: 'file', id: file.id, file }));
    }
    return projectFiles
        .map((file) => ({ file, match: fuzzyMatch(q, file.path) }))
        .filter((result): result is { file: ProjectFile; match: NonNullable<ReturnType<typeof fuzzyMatch>> } => result.match !== null)
        .sort((a, b) => b.match.score - a.match.score)
        .map(({ file }) => ({ kind: 'file', id: file.id, file }));
}

function commandItems(config: SlashConfig, query: string): PaletteItem[] {
    return rankCommands(config.fileKind, config.context, query.trim(), false).map(
        ({ command }) => ({ kind: 'command', id: command.id, command })
    );
}

export function paletteSections(tab: PaletteTab, files: ProjectFile[], recent: string[], config: SlashConfig | null, query: string): PaletteSection[] {
    if (tab === 'commands') {
        if (!config) return [];
        const items = commandItems(config, query);
        return [{ title: 'Commands', items, total: items.length }];
    }
    const empty = !query.trim();
    const found = fileItems(files, recent, query);
    if (empty) return [{ title: 'Recently opened', items: found, total: found.length }];
    if (tab === 'files') return [{ title: 'Files', items: found, total: found.length }];

    const sections: PaletteSection[] = [];
    if (found.length) sections.push({ title: 'Files', items: found.slice(0, ALL_TAB_GROUP_LIMIT), total: found.length });
    const commands = config ? commandItems(config, query) : [];
    if (commands.length) sections.push({ title: 'Commands', items: commands.slice(0, ALL_TAB_GROUP_LIMIT), total: commands.length });
    return sections;
}

export function paletteItems(files: ProjectFile[], openTabs: string[], config: SlashConfig | null, query: string): PaletteItem[] {
    const q = query.trim();
    if (q.startsWith('/')) {
        if (!config) return [];
        return rankCommands(config.fileKind, config.context, q.slice(1).trimStart(), false).map(
            ({ command }) => ({ kind: 'command', id: command.id, command })
        );
    }

    const projectFiles = files.filter((file) => !isPlaceholder(file.path));
    if (!q) {
        const tabSet = new Set(openTabs);
        const recent = openTabs.map((id) => projectFiles.find((file) => file.id === id)).filter((file): file is ProjectFile => !!file);
        return [...recent, ...projectFiles.filter((file) => !tabSet.has(file.id))].map(
            (file) => ({ kind: 'file', id: file.id, file })
        );
    }
    return projectFiles
        .map((file) => ({ file, match: fuzzyMatch(q, file.path) }))
        .filter((result): result is { file: ProjectFile; match: NonNullable<ReturnType<typeof fuzzyMatch>> } => result.match !== null)
        .sort((a, b) => b.match.score - a.match.score)
        .map(({ file }) => ({ kind: 'file', id: file.id, file }));
}
