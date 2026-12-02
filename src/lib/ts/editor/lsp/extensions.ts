import {
	serverCompletion,
	signatureHelp,
	hoverTooltips,
	renameKeymap,
	jumpToDefinitionKeymap,
	findReferencesKeymap
} from '@codemirror/lsp-client';
import { keymap, ViewPlugin, EditorView } from '@codemirror/view';
import { docsSectionLabel } from './docs-link';

function svgIcon(d: string, size: number) {
	const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
	for (const [name, value] of Object.entries({ viewBox: '0 0 24 24', width: String(size), height: String(size), fill: 'none', stroke: 'currentColor', 'stroke-width': '2', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true', focusable: 'false' })) icon.setAttribute(name, value);
	const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
	path.setAttribute('d', d);
	icon.appendChild(path);
	return icon;
}

function processHoverTooltip(tooltip: HTMLElement) {
	if (tooltip.querySelector('.cm-lsp-hover-content')) return;

	tooltip.querySelectorAll<HTMLAnchorElement>('a[href]').forEach((anchor) => {
		try {
			const url = new URL(anchor.href, location.href);
			if (url.protocol !== 'https:' && url.protocol !== 'http:') { anchor.removeAttribute('href'); return; }
		} catch { anchor.removeAttribute('href'); return; }
		anchor.target = '_blank';
		anchor.rel = 'noopener noreferrer';
	});

	const paragraphs = tooltip.querySelectorAll('p');
	let docsAnchor: HTMLAnchorElement | null = null;
	let docsParent: HTMLElement | null = null;
	for (let i = paragraphs.length - 1; i >= 0; i--) {
		const paragraph = paragraphs[i] as HTMLElement;
		const links = paragraph.querySelectorAll('a[href]');
		if (links.length === 1 && paragraph.textContent?.trim() === (links[0] as HTMLAnchorElement).textContent?.trim()) {
			docsAnchor = links[0] as HTMLAnchorElement;
			docsParent = paragraph;
			break;
		}
	}
	const content = document.createElement('div');
	content.className = 'cm-lsp-hover-content';
	while (tooltip.firstChild) content.appendChild(tooltip.firstChild);
	tooltip.appendChild(content);
	tooltip.closest('.cm-tooltip-hover')?.classList.add('cm-lsp-hover-host');

	if (!docsAnchor) return;

	let safeHref: string;
	try {
		const url = new URL(docsAnchor.href, location.href);
		if (url.protocol !== 'https:' && url.protocol !== 'http:') return;
		safeHref = url.href;
	} catch {
		return;
	}

	const footer = document.createElement('div');
	footer.className = 'cm-lsp-tooltip-footer';
	footer.appendChild(svgIcon('M12 21V7a2 2 0 0 0-2-2H3v14h7a2 2 0 0 1 2 2zm0 0V7a2 2 0 0 1 2-2h7v14h-7a2 2 0 0 0-2 2z', 14));
	const label = document.createElement('span');
	label.className = 'cm-lsp-tooltip-footer-label';
	label.textContent = docsSectionLabel(safeHref);
	footer.appendChild(label);

	const docsLink = document.createElement('a');
	docsLink.href = safeHref;
	docsLink.target = '_blank';
	docsLink.rel = 'noopener noreferrer';
	docsLink.className = 'cm-lsp-docs-link';
	docsLink.append('Open docs', svgIcon('M15 3h6v6M10 14 21 3M21 14v5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5', 12));
	footer.appendChild(docsLink);
	tooltip.appendChild(footer);
	tooltip.classList.add('cm-lsp-has-docs');
	docsParent?.remove();
}

const hoverTooltipPostProcess = ViewPlugin.fromClass(
	class {
		private observer: MutationObserver;
		constructor(_view: EditorView) {
			this.observer = new MutationObserver((mutations) => {
				for (const mutation of mutations) {
					for (const node of mutation.addedNodes) {
						if (!(node instanceof HTMLElement)) continue;
						const tooltip = node.classList.contains('cm-lsp-hover-tooltip')
							? node
							: node.querySelector<HTMLElement>('.cm-lsp-hover-tooltip');
						if (tooltip) processHoverTooltip(tooltip);
					}
				}
			});
			this.observer.observe(document.body, { childList: true, subtree: true });
		}
		destroy() {
			this.observer.disconnect();
		}
	}
);

const hoverTooltipTheme = EditorView.baseTheme({
	'.cm-tooltip.cm-tooltip-hover.cm-lsp-hover-host': {
		display: 'flex',
		flexDirection: 'column',
		maxWidth: '480px',
		maxHeight: '320px',
		overflow: 'hidden',
		backgroundColor: 'var(--editor-tooltip-surface, var(--color-surface))',
		border: '1px solid var(--editor-tooltip-border, var(--color-line))',
		borderRadius: '8px',
		boxShadow: '0 10px 28px rgb(0 0 0 / 0.22), 0 2px 6px rgb(0 0 0 / 0.12)',
	},
	'.cm-tooltip.cm-tooltip-hover .cm-lsp-hover-tooltip': {
		position: 'relative',
		display: 'flex',
		flexDirection: 'column',
		flex: '1 1 auto',
		minHeight: '0',
		maxWidth: '480px',
		maxHeight: '320px',
		padding: '0',
		overflow: 'hidden',
		fontSize: '13px',
		lineHeight: '1.5',
	},
	'.cm-lsp-hover-content': {
		minWidth: '0',
		minHeight: '0',
		padding: '4px 7px',
		overflow: 'auto',
		overscrollBehavior: 'contain',
	},
	'.cm-lsp-hover-tooltip .cm-lsp-tooltip-footer': {
		display: 'flex',
		flex: '0 0 auto',
		alignItems: 'center',
		gap: '6px',
		padding: '3px 8px',
		backgroundColor: 'var(--color-surface-muted)',
		borderTop: '1px solid var(--color-line)',
		color: 'var(--color-ink-muted)',
		fontSize: '11.5px',
		lineHeight: '1.6',
	},
	'.cm-lsp-hover-tooltip .cm-lsp-tooltip-footer-label': {
		minWidth: '0',
		overflow: 'hidden',
		textOverflow: 'ellipsis',
		whiteSpace: 'nowrap',
	},
	'.cm-lsp-hover-tooltip .cm-lsp-tooltip-footer a.cm-lsp-docs-link': {
		display: 'inline-flex',
		alignItems: 'center',
		gap: '3px',
		marginLeft: 'auto',
		flexShrink: '0',
		color: 'var(--color-accent)',
		fontWeight: '600',
		textDecoration: 'none',
	},
	'.cm-lsp-hover-tooltip .cm-lsp-tooltip-footer a.cm-lsp-docs-link:hover': {
		textDecoration: 'underline',
	},
	'.cm-lsp-hover-tooltip .cm-lsp-tooltip-footer a.cm-lsp-docs-link:focus-visible': {
		outline: '2px solid var(--color-accent)',
		outlineOffset: '1px',
		borderRadius: '2px',
	},
	'.cm-lsp-hover-tooltip p': {
		margin: '4px 0',
	},
	'.cm-lsp-hover-tooltip pre': {
		margin: '6px 0',
		padding: '8px 10px',
		backgroundColor: 'var(--color-surface-muted)',
		border: '1px solid var(--color-line)',
		borderRadius: '6px',
		overflowX: 'auto',
		fontSize: '12px',
	},
	'.cm-lsp-hover-tooltip code': {
		fontFamily: 'monospace',
		fontSize: '12px',
		backgroundColor: 'var(--color-surface-muted)',
		padding: '1px 4px',
		borderRadius: '3px',
	},
	'.cm-lsp-hover-tooltip pre code': {
		backgroundColor: 'transparent',
		padding: '0',
	},
	'.cm-lsp-hover-tooltip a': {
		color: 'var(--color-accent)',
		textDecoration: 'underline',
	},
	'.cm-lsp-hover-tooltip hr': {
		border: 'none',
		borderTop: '1px solid var(--color-line)',
		margin: '6px 0',
	},
	'.cm-lsp-hover-tooltip h1, .cm-lsp-hover-tooltip h2, .cm-lsp-hover-tooltip h3': {
		margin: '6px 0 2px',
		fontWeight: '600',
	},
});

export function typstLspExtensions() {
	return [
		serverCompletion(),
		signatureHelp(),
		hoverTooltips(),
		hoverTooltipPostProcess,
		hoverTooltipTheme,
		keymap.of([...renameKeymap, ...jumpToDefinitionKeymap, ...findReferencesKeymap])
	];
}
