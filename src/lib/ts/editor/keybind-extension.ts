import type { Extension } from '@codemirror/state';
import { EditorView, ViewPlugin } from '@codemirror/view';
import type { KeybindActionId } from './keybinds/keybind-actions';
import { registerShortcut } from './keybinds/shortcut-manager';
import { formatDocument } from './format';
import { openFind, openReplace, wrapSelection } from './insert';
import { toggleLineComment } from './line-comments';
import { redoEdit, undoEdit } from './undo';

type EditorCommand = (view: EditorView) => boolean;

/** Runs the given commands when their configured shortcut is pressed in this editor's text area. */
export function editorShortcuts(commands: Partial<Record<KeybindActionId, EditorCommand>>): Extension {
    return ViewPlugin.define((view) => {
        const unregisters = Object.entries(commands).map(([id, command]) =>
            registerShortcut(id as KeybindActionId, () => command(view), { within: () => view.contentDOM })
        );
        return {
            destroy() {
                for (const unregister of unregisters) unregister();
            }
        };
    });
}

function wrapping(prefix: string, suffix: string, placeholder: string): EditorCommand {
    return (view) => {
        if (view.state.readOnly) return false;
        wrapSelection(view, prefix, suffix, placeholder);
        return true;
    };
}

export function editorKeybindExtension(commentMarker: string | null, isTypst: boolean, isLatex = false): Extension {
    const commands: Partial<Record<KeybindActionId, EditorCommand>> = {
        toggleComment: (view) => toggleLineComment(view, commentMarker),
        find: (view) => {
            openFind(view);
            return true;
        },
        replace: (view) => {
            openReplace(view);
            return true;
        },
        undo: (view) => {
            undoEdit(view);
            return true;
        },
        redo: (view) => {
            redoEdit(view);
            return true;
        }
    };

    if (isTypst) {
        commands.bold = wrapping('*', '*', 'bold');
        commands.italic = wrapping('_', '_', 'italic');
        commands.code = wrapping('`', '`', 'code');
        commands.inlineMath = wrapping('$ ', ' $', 'x = y');
        commands.formatDocument = (view) => {
            formatDocument(view);
            return true;
        };
    }

    if (isLatex) {
        commands.bold = wrapping('\\textbf{', '}', 'bold');
        commands.italic = wrapping('\\textit{', '}', 'italic');
        commands.code = wrapping('\\texttt{', '}', 'code');
        commands.inlineMath = wrapping('$', '$', 'x = y');
    }

    return editorShortcuts(commands);
}
