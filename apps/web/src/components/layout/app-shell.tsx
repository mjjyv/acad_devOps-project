import type { ReactNode } from 'react';
import { FloatingChatWidget } from '../chat/floating-chat-widget';
import { BottomNav } from './bottom-nav';
import { Header } from './header';
import { LeftSidebar } from './left-sidebar';
import { RightRail } from './right-rail';

export type AppLayoutMode = 'feed' | 'reader' | 'focused' | 'workspace';

export function AppShell({
  children,
  hideRightRail = false,
  wide = false,
  layoutMode,
}: {
  children: ReactNode;
  hideRightRail?: boolean;
  wide?: boolean;
  layoutMode?: AppLayoutMode;
}) {
  const mode: AppLayoutMode = layoutMode ?? (wide ? 'workspace' : 'feed');
  const collapseSidebar = mode === 'reader';
  const showRightRail =
    !hideRightRail && mode !== 'reader' && mode !== 'focused' && mode !== 'workspace';

  const innerClass =
    mode === 'workspace' || wide
      ? 'app-main-inner app-main-inner--wide'
      : mode === 'reader'
        ? 'app-main-inner app-main-inner--reader'
        : mode === 'focused'
          ? 'app-main-inner app-main-inner--focused'
          : 'app-main-inner';

  return (
    <>
      <Header />
      <div className="app-shell-container">
        <LeftSidebar collapsed={collapseSidebar} />
        <main
          className={
            mode === 'workspace' ? 'app-main-feed app-main-feed--workspace' : 'app-main-feed'
          }
        >
          <div className={innerClass}>{children}</div>
        </main>
        {showRightRail && <RightRail />}
      </div>
      <FloatingChatWidget />
      <BottomNav />
    </>
  );
}
