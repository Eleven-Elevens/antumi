import { useColorScheme } from 'react-native'
import type { ProjectColor } from '@antumi/protocol'

// The phone's own look: neutral surfaces and a near-black primary, colour for state, and the brand
// colour kept for sending, links and the brand mark.

const light = {
  bg: '#F5F5F5',
  surface: '#FFFFFF',
  raised: '#F0F0F0',
  sunken: '#E5E5E5',
  composer: '#FFFFFF',
  press: 'rgba(0, 0, 0, 0.05)',
  border: 'rgba(0, 0, 0, 0.08)',
  borderStrong: 'rgba(0, 0, 0, 0.14)',
  text: '#0A0A0A',
  textMuted: '#525252',
  text3: '#8A8A8A',
  primary: '#171717',
  primaryText: '#FFFFFF',
  accent: '#C2542D',
  accentText: '#FFFFFF',
  accentSoft: 'rgba(194, 84, 45, 0.12)',
  waiting: '#D97706',
  waitingSoft: 'rgba(217, 119, 6, 0.12)',
  running: '#2563EB',
  runningSoft: 'rgba(37, 99, 235, 0.12)',
  success: '#059669',
  successSoft: 'rgba(5, 150, 105, 0.12)',
  danger: '#DC2626',
  dangerSoft: 'rgba(220, 38, 38, 0.12)',
  // Text on a filled status colour, such as a count badge.
  onStatus: '#FFFFFF',
  userBubble: '#EFEFF1',
  codeBg: 'rgba(0, 0, 0, 0.05)',
  overlay: 'rgba(0, 0, 0, 0.35)',
  shadow: 'rgba(0, 0, 0, 0.08)',
  projectColors: {
    blue: '#2878D4',
    green: '#208654',
    teal: '#168C7A',
    yellow: '#A97B05',
    orange: '#C46A10',
    red: '#D43E3B',
    pink: '#C13994',
    purple: '#8650D7'
  } satisfies Record<ProjectColor, string>
}

export type Theme = typeof light

const dark: Theme = {
  bg: '#0A0A0A',
  surface: '#171717',
  raised: '#262626',
  sunken: '#333333',
  composer: '#1F1F1F',
  press: 'rgba(255, 255, 255, 0.07)',
  border: 'rgba(255, 255, 255, 0.08)',
  borderStrong: 'rgba(255, 255, 255, 0.14)',
  text: '#FAFAFA',
  textMuted: '#ACACAC',
  text3: '#8F8F8F',
  primary: '#FAFAFA',
  primaryText: '#0A0A0A',
  accent: '#E0754C',
  accentText: '#1A0F0A',
  accentSoft: 'rgba(224, 117, 76, 0.16)',
  waiting: '#F59E0B',
  waitingSoft: 'rgba(245, 158, 11, 0.16)',
  running: '#60A5FA',
  runningSoft: 'rgba(96, 165, 250, 0.16)',
  success: '#34D399',
  successSoft: 'rgba(52, 211, 153, 0.16)',
  danger: '#F87171',
  dangerSoft: 'rgba(248, 113, 113, 0.16)',
  onStatus: '#0A0A0A',
  userBubble: '#232326',
  codeBg: 'rgba(255, 255, 255, 0.06)',
  overlay: 'rgba(0, 0, 0, 0.55)',
  shadow: 'rgba(0, 0, 0, 0.5)',
  projectColors: {
    blue: '#4098F7',
    green: '#38C984',
    teal: '#2CBBA5',
    yellow: '#EFBD28',
    orange: '#F58E1C',
    red: '#F2504B',
    pink: '#DB4FB0',
    purple: '#985BF5'
  }
}

// sm/md/lg/xl are the older names, kept for the screens not yet moved to the named ones.
export const radius = { control: 12, tile: 10, group: 16, floating: 24, pill: 999, sm: 8, md: 12, lg: 16, xl: 24 }
export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 20, xxl: 24, inset: 16 }
// Fixed bar heights, which the layout around them counts on.
export const bars = { nav: 52, tab: 56 }
export const type = {
  pageTitle: { fontSize: 24, lineHeight: 30, fontWeight: '700' },
  navTitle: { fontSize: 16, lineHeight: 22, fontWeight: '600' },
  detailTitle: { fontSize: 20, lineHeight: 26, fontWeight: '700' },
  rowTitle: { fontSize: 15, lineHeight: 20, fontWeight: '500' },
  rowSub: { fontSize: 13, lineHeight: 18, fontWeight: '400' },
  meta: { fontSize: 12, lineHeight: 16, fontWeight: '400', fontVariant: ['tabular-nums'] },
  chatBody: { fontSize: 16, lineHeight: 24, fontWeight: '400' },
  sectionLabel: { fontSize: 12, lineHeight: 16, fontWeight: '600' },
  badge: { fontSize: 11, lineHeight: 14, fontWeight: '600', fontVariant: ['tabular-nums'] },
  tabLabel: { fontSize: 11, lineHeight: 14, fontWeight: '500' },
  // The older names, kept for the screens not yet moved to the ones above.
  largeTitle: { fontSize: 24, lineHeight: 30, fontWeight: '700' },
  title: { fontSize: 16, lineHeight: 22, fontWeight: '600' },
  body: { fontSize: 16, lineHeight: 24, fontWeight: '400' },
  secondary: { fontSize: 14, lineHeight: 20, fontWeight: '400' },
  caption: { fontSize: 13, lineHeight: 18, fontWeight: '400' },
  micro: { fontSize: 12, lineHeight: 16, fontWeight: '500' }
} as const
export const mono = 'monospace'

export function useTheme(): Theme {
  return useColorScheme() === 'dark' ? dark : light
}
