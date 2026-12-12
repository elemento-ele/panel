import {
    useCallback,
    useEffect,
    useMemo,
    useRef,
    useState,
    useSyncExternalStore,
    type ComponentType,
    type RefObject,
} from 'react';
import type { Terminal } from 'ghostty-web';
import { useCurrentServerIdentifier } from '@/api/server/queries';
import { SocketRequest } from '@/components/server/events';
import { cn } from '@/lib/cn';
import type { Websocket } from '@/plugins/Websocket';
import { usePermissions } from '@/plugins/usePermissions';
import { usePersistedState } from '@/plugins/usePersistedState';
import { useServerStatus, useSocketConnected, useSocketInstance } from '@/state/server';
import type {
    ServerConsoleCommand,
    ServerTerminalModel,
    ServerTerminalSearch,
    TerminalCanvasProps,
} from '@/views/server/console';
import ConsoleScrollbar from './ConsoleScrollbar';
import { findTerminalMatches, revealTerminalMatch, terminalPlainText, type TerminalMatch } from './terminalSearch';
import type { TerminalScrollStore } from './TerminalScrollStore';
import { useConsoleSocketLogs } from './useConsoleSocketLogs';
import { useTerminal } from './useTerminal';

const HISTORY_LENGTH = 100;
const noHistory: string[] = [];

/**
 * Command names Tab completes. The common denominator of the eggs this panel
 * runs (vanilla/Paper Minecraft and friends); completing a name a given server
 * does not have is harmless, it just goes to the server like typed text.
 */
const COMPLETABLE_COMMANDS = [
    'advancement',
    'ban',
    'ban-ip',
    'banlist',
    'clear',
    'data',
    'datapack',
    'debug',
    'defaultgamemode',
    'deop',
    'difficulty',
    'effect',
    'enchant',
    'execute',
    'experience',
    'fill',
    'forceload',
    'function',
    'gamemode',
    'gamerule',
    'give',
    'help',
    'kick',
    'kill',
    'list',
    'locate',
    'loot',
    'msg',
    'op',
    'pardon',
    'pardon-ip',
    'particle',
    'playsound',
    'plugins',
    'reload',
    'restart',
    'save-all',
    'save-off',
    'save-on',
    'say',
    'schedule',
    'scoreboard',
    'seed',
    'setblock',
    'setworldspawn',
    'spawnpoint',
    'spectate',
    'spreadplayers',
    'stop',
    'summon',
    'tag',
    'team',
    'teleport',
    'tell',
    'tellraw',
    'time',
    'title',
    'tps',
    'tp',
    'trigger',
    'version',
    'weather',
    'whitelist',
    'worldborder',
    'xp',
];

/** The longest prefix every candidate shares, or the candidate itself plus a space when unique. */
const completionFor = (value: string): string | null => {
    // Only the command name completes; arguments are the server's business.
    if (!value || /\s/.test(value)) {
        return null;
    }

    const candidates = COMPLETABLE_COMMANDS.filter((command) => command.startsWith(value.toLowerCase()));

    if (candidates.length === 0 || (candidates.length === 1 && candidates[0] === value)) {
        return null;
    }

    if (candidates.length === 1) {
        return `${candidates[0]} `;
    }

    let prefix = candidates[0];

    for (const candidate of candidates.slice(1)) {
        while (!candidate.startsWith(prefix)) {
            prefix = prefix.slice(0, -1);
        }
    }

    return prefix.length > value.length ? prefix : null;
};

interface TerminalSession {
    ref: (element: HTMLDivElement | null) => void;
    scroll: TerminalScrollStore;
    terminal: RefObject<Terminal | null>;
}

/** The canvas of one terminal, with the scrollbar drawn in the gutter beside it. */
function createTerminalCanvas({ ref, scroll, terminal }: TerminalSession): ComponentType<TerminalCanvasProps> {
    return function TerminalCanvas({ className }: TerminalCanvasProps) {
        return (
            <div className={cn('relative h-full w-full', className)}>
                <div className='h-full w-full' ref={ref} />
                <ConsoleScrollbar scroll={scroll} terminal={terminal} />
            </div>
        );
    };
}

/** The command line: its value, the history it steps through, and sending. */
function useConsoleCommand(serverId: string, socket: Websocket | null, connected: boolean): ServerConsoleCommand {
    const [allowed] = usePermissions(['control.console']);
    const [stored, setHistory] = usePersistedState<string[]>(`${serverId}:command_history`, []);
    const [value, setValue] = useState('');
    const index = useRef(-1);
    // What was typed before stepping into the history; stepping back out restores it.
    const draft = useRef('');
    const history = stored ?? noHistory;

    return useMemo(
        () => ({
            allowed,
            disabled: !socket || !connected,
            value,
            history,
            setValue,
            previous: () => {
                if (history.length === 0 || index.current >= history.length - 1) {
                    return;
                }

                if (index.current === -1) {
                    draft.current = value;
                }

                index.current += 1;
                setValue(history[index.current]);
            },
            next: () => {
                if (index.current === -1) {
                    return;
                }

                index.current -= 1;
                setValue(index.current === -1 ? draft.current : history[index.current]);
            },
            complete: () => {
                const completed = completionFor(value);

                if (completed === null) {
                    return false;
                }

                index.current = -1;
                setValue(completed);

                return true;
            },
            submit: () => {
                if (!value.trim()) {
                    return;
                }

                setHistory((previous) =>
                    [value, ...(previous ?? []).filter((entry) => entry !== value)].slice(0, HISTORY_LENGTH)
                );
                index.current = -1;
                draft.current = '';
                socket?.send(SocketRequest.SEND_COMMAND, value);
                setValue('');
            },
        }),
        [allowed, socket, connected, value, history, setHistory]
    );
}

/** Search over the terminal buffer; the match list is re-read on every find. */
function useTerminalSearch(terminal: RefObject<Terminal | null>): ServerTerminalSearch {
    const matches = useRef<TerminalMatch[]>([]);
    const [position, setPosition] = useState({ count: 0, index: -1 });

    const reveal = useCallback(
        (index: number) => {
            const term = terminal.current;
            const match = matches.current[index];

            if (term && match) {
                revealTerminalMatch(term, match);
            }

            setPosition({ count: matches.current.length, index });
        },
        [terminal]
    );

    return useMemo(
        () => ({
            count: position.count,
            index: position.index,
            find: (query: string) => {
                const term = terminal.current;

                matches.current = term && query ? findTerminalMatches(term, query) : [];

                if (matches.current.length === 0) {
                    term?.clearSelection();
                    setPosition({ count: 0, index: -1 });

                    return;
                }

                // Start from the newest match: the one a reader usually wants.
                reveal(matches.current.length - 1);
            },
            next: () => {
                if (matches.current.length > 0) {
                    reveal((position.index + 1) % matches.current.length);
                }
            },
            previous: () => {
                if (matches.current.length > 0) {
                    reveal((position.index - 1 + matches.current.length) % matches.current.length);
                }
            },
            close: () => {
                matches.current = [];
                terminal.current?.clearSelection();
                setPosition({ count: 0, index: -1 });
            },
        }),
        [position, reveal, terminal]
    );
}

/** The server's console: a terminal fed by the websocket, and the command line. */
export function useServerTerminal(): ServerTerminalModel {
    const { ref, retry, scroll, terminal, terminalError, terminalReady } = useTerminal();
    // Smooth scrolling can settle a fraction of a line above the bottom, which still counts as at the bottom.
    const scrolledUp = useSyncExternalStore(scroll.subscribe, () => scroll.getSnapshot().viewportY > 0.5);
    const connected = useSocketConnected();
    const state = useServerStatus();
    const instance = useSocketInstance();
    const command = useConsoleCommand(useCurrentServerIdentifier() ?? '', instance, connected);
    const search = useTerminalSearch(terminal);
    const [Terminal] = useState(() => createTerminalCanvas({ ref, scroll, terminal }));

    useConsoleSocketLogs({ connected, instance, terminal, terminalReady });

    return useMemo(
        () => ({
            Terminal,
            loading: !terminalError && (!connected || !terminalReady),
            failed: !!terminalError,
            retry,
            connected,
            state,
            scrolledUp,
            scrollToBottom: () => terminal.current?.scrollToBottom(),
            clear: () => terminal.current?.clear(),
            copy: async () => {
                const term = terminal.current;

                if (!term || !navigator.clipboard) {
                    return false;
                }

                const text = term.getSelection() || terminalPlainText(term);

                if (!text) {
                    return false;
                }

                try {
                    await navigator.clipboard.writeText(text);

                    return true;
                } catch {
                    return false;
                }
            },
            search,
            command,
        }),
        [Terminal, terminalError, connected, state, terminalReady, retry, scrolledUp, terminal, search, command]
    );
}

/** A terminal showing fixed output, for fixtures. */
export function createSampleTerminal(lines: readonly string[]): ComponentType<TerminalCanvasProps> {
    return function SampleTerminal({ className }: TerminalCanvasProps) {
        const { ref, scroll, terminal, terminalReady } = useTerminal();
        const [Canvas] = useState(() => createTerminalCanvas({ ref, scroll, terminal }));

        useEffect(() => {
            if (terminalReady) {
                for (const line of lines) {
                    terminal.current?.writeln(line);
                }
            }
        }, [terminal, terminalReady]);

        return <Canvas className={className} />;
    };
}
