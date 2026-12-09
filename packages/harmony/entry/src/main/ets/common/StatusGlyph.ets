import { PALETTE_KEY, currentColors } from './Theme';
import { MOTION_KEY } from './Motion';
import { PaletteColors } from '../model/palettes';

// State as a small mark, as the Android app's status-glyph.tsx and task-glyph.tsx draw it.

export function conversationStatusColor(colors: PaletteColors, status: string): string {
  if (status === 'waiting') return colors.waiting;
  if (status === 'running') return colors.running;
  if (status === 'done') return colors.success;
  if (status === 'failed') return colors.danger;
  return colors.text3;
}

export function taskStatusColor(colors: PaletteColors, status: string): string {
  if (status === 'running') return colors.running;
  if (status === 'review') return colors.waiting;
  if (status === 'done') return colors.success;
  return colors.text3;
}

// A conversation's state: a question mark for waiting, a turning ring for running, a dot for done,
// an exclamation for failed, a hollow ring for idle. animate: false holds the ring still, as
// reduced motion does, e.g. on a tab not shown.
@Component
export struct StatusGlyph {
  @StorageProp(PALETTE_KEY) colors: PaletteColors = currentColors();
  @StorageProp(MOTION_KEY) @Watch('turn') motion: boolean = true;
  @Prop @Watch('turn') status: string = 'idle';
  @Prop side: number = 12;
  @Prop @Watch('turn') animate: boolean = true;
  @State private angle: number = 0;

  // A zero-length animation to 0 takes over from the loop and ends it.
  turn(): void {
    if (this.status !== 'running' || !this.motion || !this.animate) {
      this.getUIContext().animateTo({ duration: 0 }, () => {
        this.angle = 0;
      });
      return;
    }
    this.angle = 0;
    this.getUIContext().animateTo({ duration: 2400, curve: Curve.Linear, iterations: -1 }, () => {
      this.angle = 360;
    });
  }

  build() {
    Stack() {
      if (this.status === 'running') {
        // A quarter of the ring over its faint track, turning.
        Progress({ value: 25, total: 100, type: ProgressType.Ring })
          .width(this.side)
          .height(this.side)
          .color(conversationStatusColor(this.colors, this.status))
          .backgroundColor(this.colors.runningSoft)
          .style({ strokeWidth: this.side * 0.15, shadow: false })
          .rotate({ angle: this.angle })
          .onAppear(() => this.turn())
      } else if (this.status === 'waiting' || this.status === 'failed') {
        Text(this.status === 'waiting' ? '?' : '!')
          .width(this.side)
          .height(this.side)
          .borderRadius(this.side / 2)
          .backgroundColor(conversationStatusColor(this.colors, this.status))
          .fontColor(this.colors.onStatus)
          .fontSize(this.side * 0.72)
          .fontWeight(700)
          .lineHeight(this.side)
          .textAlign(TextAlign.Center)
      } else if (this.status === 'done') {
        Circle()
          .width(this.side * 0.66)
          .height(this.side * 0.66)
          .fill(conversationStatusColor(this.colors, this.status))
      } else {
        Circle()
          .width(this.side * 0.74)
          .height(this.side * 0.74)
          .fill(Color.Transparent)
          .stroke(conversationStatusColor(this.colors, this.status))
          .strokeWidth(1.5)
      }
    }
    .width(this.side)
    .height(this.side)
    .accessibilityLevel('no')
  }
}

// A task's status as a small pie filling up: an empty ring to start, half while it runs, three
// quarters once back for review, a check when done, a cross when given up.
@Component
export struct TaskGlyphView {
  @StorageProp(PALETTE_KEY) colors: PaletteColors = currentColors();
  @Prop status: string = 'pending';
  @Prop side: number = 14;

  // A pie of the given share: a ring whose stroke reaches its centre.
  @Builder
  Pie(share: number) {
    Progress({ value: share, total: 100, type: ProgressType.Ring })
      .width(this.side / 2)
      .height(this.side / 2)
      .color(taskStatusColor(this.colors, this.status))
      .backgroundColor(Color.Transparent)
      .style({ strokeWidth: this.side / 4, shadow: false })
  }

  build() {
    Stack() {
      if (this.status === 'done') {
        Circle()
          .width(this.side)
          .height(this.side)
          .fill(taskStatusColor(this.colors, this.status))
        SymbolGlyph($r('sys.symbol.checkmark'))
          .fontSize(this.side * 0.7)
          .fontWeight(FontWeight.Bold)
          .fontColor([this.colors.onStatus])
      } else {
        Circle()
          .width(this.side * 6 / 7)
          .height(this.side * 6 / 7)
          .fill(Color.Transparent)
          .stroke(taskStatusColor(this.colors, this.status))
          .strokeWidth(1.5)
        if (this.status === 'running') {
          this.Pie(50)
        } else if (this.status === 'review') {
          this.Pie(75)
        } else if (this.status === 'abandoned') {
          SymbolGlyph($r('sys.symbol.xmark'))
            .fontSize(this.side * 0.55)
            .fontColor([taskStatusColor(this.colors, this.status)])
        }
      }
    }
    .width(this.side)
    .height(this.side)
    .accessibilityLevel('no')
  }
}
