import { common } from '@kit.AbilityKit';
import { Session } from '../session/session';
import { Task, taskProject, taskStatusName, taskWhere } from '../model/task';
import { Conversation } from '../model/conversation';
import { conversationStatus, requestText } from '../model/conversation-rows';
import { FINISHED_SHOWN, PENDING_SHOWN, TaskSections, allAccepted, taskSections, tasksToReview } from '../model/task-board';
import { say } from '../model/words';
import { sessionFor } from '../common/SessionPage';
import { PALETTE_KEY, Space, Type, currentColors } from '../common/Theme';
import { PaletteColors } from '../model/palettes';
import { ListGroup, MoreRow, RowDivider } from '../common/ListGroup';
import { TaskGlyphView } from '../common/StatusGlyph';
import { LinkBanner, TabTitle } from '../common/TabPage';
import { AgentAvatar, EmptyState } from '../common/Ui';
import { tap } from '../platform/Haptics';

// Where a task row's text starts: its padding and the status column.
const ROW_STATUS_INSET = 12 + 24 + 4;
// Room under the last row for the needs-you bar floating over it.
const BOTTOM_ROOM = 44 + Space.sm + Space.lg;

interface RunningLine {
  text: string;
  // waiting, running or muted
  tone: string;
}

// The 任务 tab, as the Android app's TasksScreen: what is back for review first, then what runs,
// then what is still to start; finished tasks fold into one row, in a card of their own. Each task
// opens its page.
@Component
export struct TasksTab {
  @StorageProp(PALETTE_KEY) colors: PaletteColors = currentColors();
  // Whether the tab is what the user sees: the assignees' rings turn only then.
  @Prop shown: boolean = true;
  pathStack: NavPathStack = new NavPathStack();
  @State version: number = 0;
  @State pendingOpen: boolean = false;
  @State finishedShown: number = 0;
  private session: Session | null = null;
  private unsubscribe: (() => void) | null = null;
  private cached: TaskSections | null = null;
  private cachedAt: number = -1;

  aboutToAppear(): void {
    const session = sessionFor(this.getUIContext().getHostContext() as common.UIAbilityContext);
    this.session = session;
    this.unsubscribe = session.subscribe(() => {
      this.version = session.version;
    });
    this.version = session.version;
  }

  aboutToDisappear(): void {
    if (this.unsubscribe !== null) this.unsubscribe();
  }

  private live(): Session {
    if (this.version < 0 || this.session === null) {
      this.session = sessionFor(this.getUIContext().getHostContext() as common.UIAbilityContext);
    }
    return this.session;
  }

  private sections(): TaskSections {
    const session = this.live();
    if (this.cached === null || this.cachedAt !== this.version) {
      this.cached = taskSections(Array.from(session.tasks.values()));
      this.cachedAt = this.version;
    }
    return this.cached;
  }

  private empty(): boolean {
    const sections = this.sections();
    return sections.review.length + sections.running.length + sections.pending.length + sections.finished.length === 0;
  }

  private open(task: Task): void {
    tap();
    this.pathStack.pushPathByName('task', task.id);
  }

  private chatOf(task: Task): Conversation | null {
    if (task.conversationId === null) return null;
    return this.live().conversations.get(task.conversationId) ?? null;
  }

  // What a running task's chat is at: waiting on the user or its current step, else who and where.
  private runningLine(task: Task): RunningLine {
    const chat = this.chatOf(task);
    if (chat !== null && conversationStatus(chat) === 'waiting') {
      const word = chat.request !== null && chat.request.kind === 'question' ? say('asks_you') : say('needs_approval');
      return { text: `${word} · ${requestText(chat)}`, tone: 'waiting' };
    }
    if (chat !== null && conversationStatus(chat) === 'running' && chat.doing !== null) return { text: chat.doing, tone: 'running' };
    return { text: taskWhere(task), tone: 'muted' };
  }

  private toneColor(tone: string): string {
    return tone === 'waiting' ? this.colors.waiting : tone === 'running' ? this.colors.running : this.colors.textMuted;
  }

  private ringOf(task: Task): string {
    const chat = this.chatOf(task);
    if (chat === null) return '';
    const status = conversationStatus(chat);
    return status === 'waiting' || status === 'running' ? status : '';
  }

  private rowKey(task: Task, index: number): string {
    const chat = this.chatOf(task);
    return `${index === 0}:${task.id}:${task.updatedAt}:${task.status}:${task.title}:${chat !== null ? `${chat.turn}:${chat.doing ?? ''}:${chat.updatedAt}` : ''}:${this.shown}`;
  }

  @Builder
  TaskRow(task: Task, first: boolean) {
    Column() {
      RowDivider(first, ROW_STATUS_INSET, this.colors.border)
      Row({ space: 4 }) {
        Column() {
          TaskGlyphView({ status: task.status })
        }
        .width(24)
        .height(20)
        .justifyContent(FlexAlign.Center)
        .alignSelf(task.status === 'running' ? ItemAlign.Start : ItemAlign.Center)
        Column({ space: 2 }) {
          Text(task.title)
            .fontSize(Type.rowTitle.size)
            .lineHeight(Type.rowTitle.line)
            .fontColor(task.status === 'abandoned' ? this.colors.textMuted : this.colors.text)
            .maxLines(1)
            .textOverflow({ overflow: TextOverflow.Ellipsis })
          if (task.status === 'running' && this.runningLine(task).text.length > 0) {
            Text(this.runningLine(task).text)
              .fontSize(Type.rowSub.size)
              .lineHeight(Type.rowSub.line)
              .fontColor(this.toneColor(this.runningLine(task).tone))
              .maxLines(1)
              .textOverflow({ overflow: TextOverflow.Ellipsis })
          }
        }
        .alignItems(HorizontalAlign.Start)
        .layoutWeight(1)
        if (task.status === 'running' && task.agent !== null) {
          AgentAvatar({ agent: task.agent, side: 24, status: this.shown ? this.ringOf(task) : '' })
            .margin({ left: Space.sm })
        } else if (task.status !== 'running' && taskProject(task).length > 0) {
          Text(taskProject(task))
            .fontSize(Type.meta.size)
            .fontColor(this.colors.text3)
            .maxLines(1)
            .textOverflow({ overflow: TextOverflow.Ellipsis })
            .constraintSize({ maxWidth: '28%' })
            .margin({ left: Space.sm })
        }
      }
      .width('100%')
      .constraintSize({ minHeight: task.status === 'running' ? 52 : 44 })
      .padding({ left: 12, right: 14, top: 8, bottom: 8 })
    }
    .width('100%')
    .stateStyles({ pressed: { .backgroundColor(this.colors.press) }, normal: { .backgroundColor(Color.Transparent) } })
    .accessibilityGroup(true)
    .accessibilityText(`${task.title} · ${taskStatusName(task.status)}`)
    .onClick(() => this.open(task))
  }

  @Builder
  ReviewRows() {
    ForEach(this.sections().review, (task: Task, index: number) => {
      this.TaskRow(task, index === 0)
    }, (task: Task, index: number) => this.rowKey(task, index))
  }

  @Builder
  RunningRows() {
    ForEach(this.sections().running, (task: Task, index: number) => {
      this.TaskRow(task, index === 0)
    }, (task: Task, index: number) => this.rowKey(task, index))
  }

  @Builder
  PendingRows() {
    ForEach(this.pendingOpen ? this.sections().pending : this.sections().pending.slice(0, PENDING_SHOWN), (task: Task, index: number) => {
      this.TaskRow(task, index === 0)
    }, (task: Task, index: number) => this.rowKey(task, index))
    if (this.sections().pending.length > PENDING_SHOWN) {
      MoreRow({
        label: this.pendingOpen ? say('show_fewer') : say('more_tasks', this.sections().pending.length - PENDING_SHOWN),
        expanded: this.pendingOpen,
        onTap: () => {
          this.pendingOpen = !this.pendingOpen;
        }
      })
    }
  }

  // The finished ones folded into one row; opened, a page of them at a time.
  @Builder
  FinishedRows() {
    MoreRow({
      label: allAccepted(this.sections().finished) ? say('tasks_finished', this.sections().finished.length) : say('tasks_closed', this.sections().finished.length),
      glyph: 'done',
      expanded: this.finishedShown > 0,
      first: true,
      onTap: () => {
        this.finishedShown = this.finishedShown > 0 ? 0 : FINISHED_SHOWN;
      }
    })
    ForEach(this.sections().finished.slice(0, this.finishedShown), (task: Task, index: number) => {
      this.TaskRow(task, false)
    }, (task: Task, index: number) => this.rowKey(task, index + 1))
    if (this.finishedShown > 0 && this.sections().finished.length > this.finishedShown) {
      MoreRow({
        label: say('more_tasks', this.sections().finished.length - this.finishedShown),
        onTap: () => {
          this.finishedShown = this.finishedShown + FINISHED_SHOWN;
        }
      })
    }
  }

  private reconnect(): void {
    const session = this.live();
    if (session.status === 'online') session.refresh();
    else if (session.current !== null) session.connect(session.current);
  }

  build() {
    Scroll() {
      Column({ space: Space.lg }) {
        TabTitle({
          title: say('tab_tasks'),
          note: tasksToReview(this.live().tasks.values()) > 0 ? say('review_note', tasksToReview(this.live().tasks.values())) : ''
        })
        LinkBanner({
          status: this.live().status,
          onRetry: () => this.reconnect(),
          onPair: () => this.pathStack.pushPathByName('pair', '')
        })
        if (this.empty()) {
          EmptyState({ icon: $r('sys.symbol.checkmark_square_on_square'), title: say('no_tasks') })
        }
        if (this.sections().review.length > 0) {
          ListGroup({ title: taskStatusName('review'), count: this.sections().review.length, taskStatus: 'review' }) {
            this.ReviewRows()
          }
        }
        if (this.sections().running.length > 0) {
          ListGroup({ title: taskStatusName('running'), count: this.sections().running.length, taskStatus: 'running' }) {
            this.RunningRows()
          }
        }
        if (this.sections().pending.length > 0) {
          ListGroup({ title: taskStatusName('pending'), count: this.sections().pending.length, taskStatus: 'pending' }) {
            this.PendingRows()
          }
        }
        if (this.sections().finished.length > 0) {
          ListGroup() {
            this.FinishedRows()
          }
        }
      }
      .width('100%')
      .padding({ left: Space.inset, right: Space.inset, top: Space.sm, bottom: BOTTOM_ROOM })
    }
    .width('100%')
    .height('100%')
    .align(Alignment.Top)
    .scrollBar(BarState.Off)
    .edgeEffect(EdgeEffect.Spring)
  }
}
