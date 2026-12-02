export interface FindOptions {
    query: string;
    matchCase: boolean;
    wholeWord: boolean;
    regex: boolean;
}

export interface TextMatch {
    from: number;
    to: number;
    text: string;
    /** 1-based line number. */
    line: number;
    /** The whole line, without its line break. */
    lineText: string;
    /** Offset of `from` within `lineText`. */
    column: number;
}

export const MAX_MATCHES = 1000;

const WORD = '[\\p{L}\\p{N}_]';

function escapeRegex(text: string) {
    return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function buildMatcher(options: FindOptions): { ok: true; regex: RegExp } | { ok: false; error: string } | null {
    const { query } = options;
    if (!query || (!options.regex && query.length < 2)) return null;
    let source = options.regex ? query : escapeRegex(query);
    if (options.wholeWord) source = `(?<!${WORD})(?:${source})(?!${WORD})`;
    try {
        return { ok: true, regex: new RegExp(source, options.matchCase ? 'gu' : 'giu') };
    } catch (error) {
        return { ok: false, error: error instanceof Error ? error.message : String(error) };
    }
}

export function findMatches(text: string, regex: RegExp, limit = MAX_MATCHES): { matches: TextMatch[]; truncated: boolean } {
    const matches: TextMatch[] = [];
    const pattern = new RegExp(regex.source, regex.flags.includes('g') ? regex.flags : regex.flags + 'g');
    let line = 1;
    let lineStart = 0;
    let scanned = 0;
    let result: RegExpExecArray | null;
    while ((result = pattern.exec(text)) !== null) {
        const from = result.index;
        const matched = result[0];
        if (matched.length === 0) {
            pattern.lastIndex = from + (text.codePointAt(from)! > 0xffff ? 2 : 1);
            if (pattern.lastIndex > text.length) break;
            continue;
        }
        if (matches.length === limit) return { matches, truncated: true };
        for (let i = text.indexOf('\n', scanned); i !== -1 && i < from; i = text.indexOf('\n', i + 1)) {
            line++;
            lineStart = i + 1;
        }
        scanned = from;
        let lineEnd = text.indexOf('\n', lineStart);
        if (lineEnd === -1) lineEnd = text.length;
        if (lineEnd > lineStart && text[lineEnd - 1] === '\r') lineEnd--;
        matches.push({ from, to: from + matched.length, text: matched, line, lineText: text.slice(lineStart, lineEnd), column: from - lineStart });
    }
    return { matches, truncated: false };
}

export function replacementFor(match: string, regex: RegExp, replace: string, regexMode: boolean): string {
    if (!regexMode) return replace;
    return match.replace(new RegExp(regex.source, regex.flags.replace('g', '')), replace);
}
