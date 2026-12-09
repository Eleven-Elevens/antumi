import { PALETTE_KEY, Bars, Type, currentColors } from './Theme';
import { PaletteColors } from '../model/palettes';
import { HOME_TABS, tabCount } from '../model/home-tabs';
import { say } from '../model/words';
import { tap } from '../platform/Haptics';

// The home page's bottom bar, as the Android app's tab-bar.tsx: the tabs with their labels, the
// picked one in the accent, how many wait on the user on 会话 and 任务.

interface TabLook {
  icon: Resource;
  label: string;
}

// A tab's mark and word.
function lookOf(tab: string): TabLook {
  if (tab === 'tasks') return { icon: $r('sys.symbol.checkmark_square_on_square'), label: 'tab_tasks' };
  if (tab === 'agents') return { icon: $r('sys.symbol.robot'), label: 'tab_agents' };
  if (tab === 'me') return { icon: $r('sys.symbol.person'), label: 'tab_me' };
  return { icon: $r('sys.symbol.ellipsis_message'), label: 'tab_conversations' };
}

@Component
export struct TabBar {
  @StorageProp(PALETTE_KEY) colors: PaletteColors = currentColors();
  @Prop tab: string = 'conversations';
  @Prop waiting: number = 0;
  @Prop review: number = 0;
  onPick: (tab: string) => void = () => {};

  @Builder
  Mark(each: string) {
    SymbolGlyph(lookOf(each).icon)
      .fontSize(24)
      .fontWeight(each === this.tab ? FontWeight.Bold : FontWeight.Normal)
      .fontColor([each === this.tab ? this.colors.selected : this.colors.text3])
  }

  build() {
    Row() {
      ForEach(HOME_TABS, (each: string) => {
        Column({ space: 3 }) {
          if (tabCount(each, this.waiting, this.review) > 0) {
            Badge({
              count: tabCount(each, this.waiting, this.review),
              maxCount: 99,
              position: BadgePosition.RightTop,
              style: {
                badgeColor: this.colors.waiting,
                color: this.colors.onStatus,
                borderColor: this.colors.surface,
                borderWidth: 2,
                badgeSize: 20,
                fontSize: Type.badge.size,
                fontWeight: Type.badge.weight
              }
            }) {
              this.Mark(each)
            }
          } else {
            this.Mark(each)
          }
          Text(say(lookOf(each).label))
            .fontSize(Type.tabLabel.size)
            .lineHeight(Type.tabLabel.line)
            .fontWeight(Type.tabLabel.weight)
            .fontColor(each === this.tab ? this.colors.selected : this.colors.text3)
        }
        .layoutWeight(1)
        .height('100%')
        .justifyContent(FlexAlign.Center)
        .accessibilityGroup(true)
        .accessibilityText(tabCount(each, this.waiting, this.review) > 0 ? `${say(lookOf(each).label)} · ${tabCount(each, this.waiting, this.review)}` : say(lookOf(each).label))
        .accessibilitySelected(each === this.tab)
        .onClick(() => {
          if (each !== this.tab) tap();
          this.onPick(each);
        })
      }, (each: string) => `${each}:${each === this.tab}:${tabCount(each, this.waiting, this.review)}`)
    }
    .width('100%')
    .height(Bars.tab)
    .backgroundColor(this.colors.surface)
    .border({ width: { top: 0.5 }, color: this.colors.border })
    // The bar's colour runs on under the system's gesture bar.
    .expandSafeArea([SafeAreaType.SYSTEM], [SafeAreaEdge.BOTTOM])
  }
}
