import { PALETTE_KEY, Space, currentColors } from './Theme';
import { PaletteColors } from '../model/palettes';

// A panel rising from the bottom over the page, as the Android app's sheet.tsx: the system's sheet
// (rounded top, grabber, its title and round close button), on the page's colour so the cards in
// it stand out as on a page. Pages bind it with bindSheet(open && !locked, builder, sheetOptions(…)),
// the lock closing it as it closes the app's other sheets.

// tall: opens at half the screen and drags up to most of it, for a list that can grow.
export function sheetOptions(title: ResourceStr, colors: PaletteColors, tall: boolean, closed: () => void): SheetOptions {
  return {
    height: SheetSize.MEDIUM,
    detents: tall ? [SheetSize.MEDIUM, SheetSize.LARGE] : undefined,
    dragBar: true,
    showClose: true,
    title: { title: title },
    backgroundColor: colors.bg,
    maskColor: colors.overlay,
    onDisappear: closed
  };
}

// A sheet's content: cards and groups down the page's margin, scrolling when they outgrow it.
@Component
export struct SheetBody {
  @StorageProp(PALETTE_KEY) colors: PaletteColors = currentColors();
  @BuilderParam content: () => void = nothing;

  build() {
    Scroll() {
      Column({ space: Space.md }) {
        this.content()
      }
      .width('100%')
      .padding({ left: Space.inset, right: Space.inset, top: Space.xs, bottom: Space.xxl })
    }
    .width('100%')
    .scrollBar(BarState.Off)
    .align(Alignment.Top)
    .backgroundColor(this.colors.bg)
  }
}

@Builder
function nothing() {
}
