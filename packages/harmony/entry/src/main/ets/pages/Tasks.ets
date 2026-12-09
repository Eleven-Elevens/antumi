import { common } from '@kit.AbilityKit';
import { Session } from '../session/session';
import { say } from '../model/words';
import { sessionFor } from '../common/SessionPage';
import { PALETTE_KEY, Space, currentColors } from '../common/Theme';
import { PaletteColors } from '../model/palettes';
import { FloatingButton } from '../common/Ui';
import { TasksTab } from '../tabs/TasksTab';

@Builder
export function TasksBuilder(name: string, param: Object) {
  TasksPage()
}

// The task board as a page, until the home page's tabs take it in.
@Component
struct TasksPage {
  @StorageProp(PALETTE_KEY) colors: PaletteColors = currentColors();
  @State version: number = 0;
  @State pathStack: NavPathStack | null = null;
  private session: Session | null = null;
  private unsubscribe: (() => void) | null = null;

  aboutToAppear(): void {
    const session = sessionFor(this.getUIContext().getHostContext() as common.UIAbilityContext);
    this.session = session;
    this.unsubscribe = session.subscribe(() => {
      this.version = session.version;
    });
  }

  aboutToDisappear(): void {
    if (this.unsubscribe !== null) this.unsubscribe();
  }

  private operates(): boolean {
    return this.version >= 0 && this.session !== null && this.session.status === 'online' && this.session.canOperate();
  }

  build() {
    NavDestination() {
      Stack({ alignContent: Alignment.Bottom }) {
        if (this.pathStack !== null) {
          TasksTab({ pathStack: this.pathStack })
        }
        if (this.operates()) {
          FloatingButton({ icon: $r('sys.symbol.plus'), label: say('new_task'), onTap: () => {
            if (this.pathStack !== null) this.pathStack.pushPathByName('newTask', '');
          } })
            .margin({ bottom: Space.xl })
        }
      }
      .width('100%')
      .height('100%')
    }
    .title('')
    .backgroundColor(this.colors.bg)
    .onReady((context: NavDestinationContext) => {
      this.pathStack = context.pathStack;
    })
  }
}
