import { createContext, use, useMemo, useState, type ReactNode } from 'react';

/**
 * The file manager's search box filters the listing below it. The toolbar and the list are
 * separate views, so the query travels through this context; a theme that replaces either
 * piece without the provider simply gets an unfiltered list and a local search box.
 */
interface FileSearch {
    readonly query: string;
    readonly setQuery: (query: string) => void;
}

const FileSearchContext = createContext<FileSearch | null>(null);

export function FileSearchProvider({ children }: { children: ReactNode }) {
    const [query, setQuery] = useState('');
    const value = useMemo<FileSearch>(() => ({ query, setQuery }), [query]);

    return <FileSearchContext.Provider value={value}>{children}</FileSearchContext.Provider>;
}

export function useFileSearch(): FileSearch | null {
    return use(FileSearchContext);
}
