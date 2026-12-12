import { lazy, Suspense, type ReactNode } from 'react';
import ContentContainer from '@/components/elements/ContentContainer';

// Code-split Hostimet Minecraft cards shown under Server Settings. They live
// outside the classic theme (which may only import the SDK), so the router
// renders them as the settings page frame.
const JavaVersionCard = lazy(() => import('@/components/server/minecraft/JavaVersionCard'));
const ServerIconCard = lazy(() => import('@/components/server/minecraft/ServerIconCard'));
const MotdCard = lazy(() => import('@/components/server/minecraft/MotdCard'));
const CrashCard = lazy(() => import('@/components/server/minecraft/CrashCard'));
const EggChangerCard = lazy(() => import('@/components/server/EggChangerCard'));

export default function MinecraftSettingsFrame({ children }: { children?: ReactNode }) {
    return (
        <>
            {children}
            <ContentContainer className='mb-(--layout-page-spacing) grid grid-cols-1 items-start gap-4 lg:grid-cols-2'>
                <Suspense fallback={null}>
                    <JavaVersionCard />
                </Suspense>
                <Suspense fallback={null}>
                    <ServerIconCard />
                </Suspense>
                <Suspense fallback={null}>
                    <MotdCard />
                </Suspense>
                <Suspense fallback={null}>
                    <CrashCard />
                </Suspense>
                <Suspense fallback={null}>
                    <EggChangerCard />
                </Suspense>
            </ContentContainer>
        </>
    );
}
