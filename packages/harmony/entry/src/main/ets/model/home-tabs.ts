// The home page's tabs, as the Android app's home-tabs.ts: 会话 · 任务 · 智能体 · 我的. The
// 智能体 tab comes in a later step; adding it is putting 'agents' back in HOME_TABS between tasks
// and me, with its entry in the tab bar (common/TabBar.ets) and its page in pages/Index.ets.

export const HOME_TABS: string[] = ['conversations', 'tasks', 'me']

export function homeTabOf(tab: string): string {
  return HOME_TABS.indexOf(tab) >= 0 ? tab : 'conversations'
}

// A tab's count on its badge: the waiting conversations on 会话, the tasks to review on 任务.
export function tabCount(tab: string, waiting: number, review: number): number {
  return tab === 'conversations' ? waiting : tab === 'tasks' ? review : 0
}

// The needs-you bar floats over every tab while something waits, except where it would repeat the
// list: on 会话 it shows once the 等你 section has scrolled away above the top.
export function needsYouShown(tab: string, waiting: number, scrolledPastWaiting: boolean): boolean {
  if (waiting === 0) return false
  return tab !== 'conversations' || scrolledPastWaiting
}

// Back on another tab returns to 会话 first; on 会话 it leaves the app (false: not taken).
export function backGoesHome(tab: string, pushed: number, locked: boolean): boolean {
  return !locked && pushed === 0 && tab !== 'conversations'
}
