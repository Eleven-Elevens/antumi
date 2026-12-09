import { common } from '@kit.AbilityKit';
import { sessionFor } from '../common/SessionPage';
import { PALETTE_KEY, Space, currentColors } from '../common/Theme';
import { PaletteColors } from '../model/palettes';
import { LargeTitle } from '../common/Ui';
import { say } from '../model/words';
import { AppearanceGroup } from '../settings/AppearanceGroup';
import { BackdropGroup } from '../settings/BackdropGroup';
import { MarkdownThemeGroup } from '../settings/MarkdownThemeGroup';
import { TranslationGroup } from '../settings/TranslationGroup';
import { SecurityGroup } from '../settings/SecurityGroup';
import { ThisComputerGroup } from '../settings/ThisComputerGroup';
import { AboutGroup } from '../settings/AboutGroup';
import { endLookPreview } from '../settings/LookPreview';

@Builder
export function SettingsBuilder(name: string, param: Object) {
  SettingsPage()
}

// The look and translating replies, as on the desktop; the app lock; the computer this phone is on
// and what it may do there, and forgetting it. Each group is its own file under settings/.
@Component
struct SettingsPage {
  @StorageProp(PALETTE_KEY) colors: PaletteColors = currentColors();
  private pathStack: NavPathStack | null = null;

  aboutToDisappear(): void {
    const context = this.getUIContext().getHostContext() as common.UIAbilityContext;
    endLookPreview(context, sessionFor(context));
  }

  build() {
    NavDestination() {
      Scroll() {
        Column({ space: Space.xl }) {
          LargeTitle({ title: say('settings') })
          AppearanceGroup()
          BackdropGroup()
          MarkdownThemeGroup()
          TranslationGroup()
          SecurityGroup()
          ThisComputerGroup({
            onForgotten: () => {
              if (this.pathStack !== null) this.pathStack.clear();
            }
          })
          AboutGroup()
        }
        .padding({ left: Space.lg, right: Space.lg, top: Space.sm, bottom: Space.xxl })
      }
      .align(Alignment.Top)
      .height('100%')
    }
    .title('')
    .backgroundColor(this.colors.bg)
    .onReady((context: NavDestinationContext) => {
      this.pathStack = context.pathStack;
    })
  }
}
