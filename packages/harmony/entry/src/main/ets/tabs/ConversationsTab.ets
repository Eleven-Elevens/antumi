import { common } from '@kit.AbilityKit';
import { Session } from '../session/session';
import { Conversation } from '../model/conversation';
import { ConversationSections, commandRoom, conversationSections, turnStart, waitingContext } from '../model/conversation-rows';
import { listedConversations } from '../model/listed-conversations';
import { AgentProfile, conversationProfile } from '../model/agents';
import { RoutineSummary, groupedUnderRoutine } from '../model/routines';
import { say } from '../model/words';
import { sessionFor } from '../common/SessionPage';
import { PALETTE_KEY, Space, currentColors } from '../common/Theme';
import { PaletteColors } from '../model/palettes';
import { ListGroup, MoreRow } from '../common/ListGroup';
import { ConversationRow } from '../common/ConversationRow';
import { faceColorOf, faceIdOf, mascotOf } from '../common/AgentFace';
import { LinkBanner, TabTitle } from '../common/TabPage';
import { EmptyState } from '../common/Ui';
import { arrival } from '../common/Motion';
import { confirmTap } from '../platform/Haptics';

// Running conversations shown before the rest fold behind a row.
const RUNNING_SHOWN = 3;
// Room under the last row for the needs-you bar floating over it.
const BOTTOM_ROOM = 44 + Space.sm + Space.lg;

// The 会话 tab, as the Android app's ConversationsScreen: what waits on the user first, a plain
// approval answered right in its row, then what is at work, then the rest.
@Component
export struct ConversationsTab {
  @StorageProp(PALETTE_KEY) colors: PaletteColors = currentColors();
  // Whether the tab is what the user sees: timers tick and rings turn only then.
  @Prop shown: boolean = true;
  pathStack: NavPathStack = new NavPathStack();
  // Whether the 等你 section has scrolled away above the top, for the needs-you bar.
  onWaitingAway: (away: boolean) => void = () => {};
  @State version: number = 0;
  @State now: number = Date.now();
  // `${id}:${decision}` while that answer is on its way.
  @State busy: string = '';
  @State runningOpen: boolean = false;
  @State listWidth: number = 360;
  private scroller: Scroller = new Scroller();
  private waitingBottom: number = 0;
  private away: boolean = false;
  private session: Session | null = null;
  private unsubscribe: (() => void) | null = null;
  private clock: number = -1;
  private cached: ConversationSections | null = null;
  private cachedAt: number = -1;

  aboutToAppear(): void {
    const session = sessionFor(this.getUIContext().getHostContext() as common.UIAbilityContext);
    this.session = session;
    this.unsubscribe = session.subscribe(() => {
      this.version = session.version;
    });
    this.version = session.version;
    // A second's tick for the running timers, while there are any to see; a minute's otherwise.
    this.clock = setInterval(() => {
      const now = Date.now();
      if (this.shown && (this.timing() || now - this.now >= 60000)) this.now = now;
    }, 1000);
  }

  aboutToDisappear(): void {
    if (this.unsubscribe !== null) this.unsubscribe();
    clearInterval(this.clock);
  }

  private live(): Session {
    if (this.version < 0 || this.session === null) {
      this.session = sessionFor(this.getUIContext().getHostContext() as common.UIAbilityContext);
    }
    return this.session;
  }

  // Worked out once per change of the session, however often the page reads it.
  private sections(): ConversationSections {
    const session = this.live();
    if (this.cached === null || this.cachedAt !== this.version) {
      this.cached = conversationSections(this.shownConversations());
      this.cachedAt = this.version;
    }
    return this.cached;
  }

  // What the list shows: a routine's runs are reached from the routine, where the computer offers
  // routines; an older one lists them here.
  private shownConversations(): Conversation[] {
    const session = this.live();
    const routineIds = new Set<string>((session.routines ?? []).map((routine: RoutineSummary) => routine.id));
    return listedConversations(session.conversations.values(), session.tasks)
      .filter((conversation: Conversation) => !groupedUnderRoutine(conversation, routineIds));
  }

  private timing(): boolean {
    return this.sections().running.some((conversation: Conversation) => turnStart(conversation) !== null);
  }

  private operates(): boolean {
    return this.live().canOperate();
  }

  private room(): number {
    const context = this.getUIContext().getHostContext() as common.UIAbilityContext;
    const scale = context.config.fontSizeScale ?? 1;
    return commandRoom(this.listWidth, scale);
  }

  private context(conversation: Conversation): string {
    return waitingContext(conversation, conversation.parentId !== null ? this.live().conversations.get(conversation.parentId) : undefined);
  }

  private profile(conversation: Conversation): AgentProfile | null {
    return conversationProfile(conversation, this.live().agents);
  }

  private open(conversation: Conversation): void {
    this.pathStack.pushPathByName('chat', conversation.id);
  }

  private async answer(conversation: Conversation, decision: string): Promise<void> {
    const request = conversation.request;
    if (request === null) return;
    confirmTap();
    this.busy = `${conversation.id}:${decision}`;
    await this.live().respond(conversation.id, request.requestId, decision, null, null, null);
    this.busy = '';
  }

  private busyFor(conversation: Conversation): string {
    return this.busy.startsWith(`${conversation.id}:`) ? this.busy.slice(conversation.id.length + 1) : '';
  }

  private reconnect(): void {
    const session = this.live();
    if (session.status === 'online') session.refresh();
    else if (session.current !== null) session.connect(session.current);
  }

  // The needs-you bar shows once the waiting section is above the top.
  private scrolled(): void {
    const away = this.sections().waiting.length > 0 && this.scroller.currentOffset().yOffset > this.waitingBottom;
    if (away === this.away) return;
    this.away = away;
    this.onWaitingAway(away);
  }

  private rowKey(conversation: Conversation, index: number): string {
    return `${index === 0}:${conversation.id}:${conversation.updatedAt}:${conversation.title}:${conversation.turn}:${conversation.doing ?? ''}:` +
      `${conversation.request !== null ? conversation.request.requestId : ''}:${conversation.lastTurnState ?? ''}:${conversation.lastExitCode ?? ''}:` +
      `${this.now}:${this.busyFor(conversation)}:${this.shown}:${this.operates()}:${this.room()}:${this.context(conversation)}:${faceIdOf(this.profile(conversation))}`;
  }

  @Builder
  Line(conversation: Conversation, index: number) {
    ConversationRow({
      conversation: conversation,
      first: index === 0,
      ticking: this.shown,
      now: this.now,
      operates: this.operates(),
      room: this.room(),
      busy: this.busyFor(conversation),
      context: this.context(conversation),
      faceId: faceIdOf(this.profile(conversation)),
      mascot: mascotOf(this.profile(conversation)),
      faceColor: faceColorOf(this.profile(conversation)),
      onOpen: () => this.open(conversation),
      onAnswer: (decision: string) => {
        this.answer(conversation, decision);
      }
    })
      .transition(arrival())
  }

  // Each section reads the conversations as it draws (a builder's arguments are taken once), so
  // a conversation that starts or stops running moves between them.
  @Builder
  WaitingRows() {
    ForEach(this.sections().waiting, (conversation: Conversation, index: number) => {
      this.Line(conversation, index)
    }, (conversation: Conversation, index: number) => this.rowKey(conversation, index))
  }

  @Builder
  RunningRows() {
    ForEach(this.runningOpen ? this.sections().running : this.sections().running.slice(0, RUNNING_SHOWN), (conversation: Conversation, index: number) => {
      this.Line(conversation, index)
    }, (conversation: Conversation, index: number) => this.rowKey(conversation, index))
    if (this.sections().running.length > RUNNING_SHOWN) {
      MoreRow({
        label: this.runningOpen ? say('show_fewer') : say('more_rows', this.sections().running.length - RUNNING_SHOWN),
        expanded: this.runningOpen,
        onTap: () => {
          this.runningOpen = !this.runningOpen;
        }
      })
    }
  }

  @Builder
  RecentRows() {
    ForEach(this.sections().recent, (conversation: Conversation, index: number) => {
      this.Line(conversation, index)
    }, (conversation: Conversation, index: number) => this.rowKey(conversation, index))
  }

  build() {
    Scroll(this.scroller) {
      Column({ space: Space.lg }) {
        TabTitle({
          title: say('tab_conversations'),
          note: this.sections().waiting.length > 0 ? say('waiting_note', this.sections().waiting.length) : ''
        })
        LinkBanner({
          status: this.live().status,
          onRetry: () => this.reconnect(),
          onPair: () => this.pathStack.pushPathByName('pair', '')
        })
        if (this.sections().waiting.length > 0) {
          Column() {
            ListGroup({ title: say('section_waiting_label'), count: this.sections().waiting.length }) {
              this.WaitingRows()
            }
          }
          .onAreaChange((_: Area, area: Area) => {
            this.waitingBottom = Number(area.position.y) + Number(area.height);
          })
        }
        if (this.sections().running.length > 0) {
          ListGroup({ title: say('state_working'), count: this.sections().running.length }) {
            this.RunningRows()
          }
        }
        if (this.sections().recent.length > 0) {
          ListGroup({ title: say('section_recent') }) {
            this.RecentRows()
          }
        }
        if (this.live().status === 'online' && this.shownConversations().length === 0) {
          EmptyState({
            icon: $r('sys.symbol.ellipsis_message'),
            title: say('no_conversations'),
            body: this.operates() ? say('no_conversations_hint') : ''
          })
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
    .onAreaChange((_: Area, area: Area) => {
      const width = Number(area.width);
      if (width > 0 && Math.abs(width - this.listWidth) > 1) this.listWidth = width;
    })
    .onDidScroll(() => this.scrolled())
  }
}
