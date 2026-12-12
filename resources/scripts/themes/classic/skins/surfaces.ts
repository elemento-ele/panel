import type { CompleteSkin, UiTone } from '@/sdk/theme';

export const card = {
    root: {
        // A dialog is a card too, so a card on one gets an outline to stand apart from it.
        base: 'bg-card backdrop-blur-md rounded-2xl border border-border shadow-[0_18px_50px_rgb(0_0_0/0.35)] in-data-[ui=dialog]:ring-1 in-data-[ui=dialog]:ring-border',
        variants: {
            titled: { true: 'shadow-md', false: 'p-4 shadow-lg relative' },
            loading: { true: 'relative' },
        },
    },
    header: {
        base: 'rounded-t-2xl px-5 py-4 border-b border-border',
        variants: { actions: { true: 'flex items-center justify-between gap-3' } },
    },
    title: 'text-base font-semibold text-foreground',
    icon: 'mr-2.5 inline-flex size-8 items-center justify-center rounded-lg bg-primary/15 text-primary [&_svg]:size-4',
    actions: 'flex shrink-0 items-center gap-2',
    body: 'p-5',
} satisfies CompleteSkin<'Card'>;

const statusFills = {
    neutral: 'bg-popover',
    success: 'bg-success',
    warning: 'bg-warning',
    danger: 'bg-destructive',
    info: 'bg-primary',
    accent: 'bg-accent',
} satisfies Record<UiTone, string>;

export const listRow = {
    root: {
        base: 'group relative flex rounded-2xl no-underline text-foreground items-center bg-card backdrop-blur-md p-4 border border-border overflow-hidden shadow-[0_18px_50px_rgb(0_0_0/0.3)]',
        variants: {
            interactive: {
                true: 'transition-[background-color,border-color,color,box-shadow] duration-150 hover:bg-popover hover:border-primary/50 active:bg-popover/80',
            },
        },
    },
    icon: 'flex w-16 items-center justify-center rounded-full bg-popover p-3',
    title: 'text-lg wrap-break-word',
    description: 'text-sm text-muted-foreground wrap-break-word line-clamp-2',
    // A bar down the row's right edge.
    status: ({ status }) =>
        `absolute right-0 z-20 m-1 h-[calc(100%-0.5rem)] w-2 rounded-full opacity-50 transition-opacity duration-150 group-hover:opacity-75 ${statusFills[status ?? 'neutral']}`,
} satisfies CompleteSkin<'ListRow'>;

export const pageFooter = {
    root: 'page-width mb-4',
    text: 'text-center text-muted-foreground text-xs',
    link: 'no-underline text-muted-foreground hover:text-muted-foreground',
} satisfies CompleteSkin<'PageFooter'>;

export const pageHeading = {
    root: 'mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between',
    text: 'min-w-0',
    title: 'font-header text-3xl sm:text-4xl font-bold tracking-wide text-foreground',
    description: 'mt-1 text-sm leading-relaxed text-foreground/70',
    actions: 'shrink-0',
} satisfies CompleteSkin<'PageHeading'>;
