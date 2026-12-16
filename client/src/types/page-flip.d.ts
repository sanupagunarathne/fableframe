// Minimal typings for page-flip 2.0.7 (the package ships none in dist/).
declare module 'page-flip' {
  export interface FlipSetting {
    startPage: number;
    size: 'fixed' | 'stretch';
    width: number;
    height: number;
    drawShadow: boolean;
    flippingTime: number;
    usePortrait: boolean;
    autoSize: boolean;
    maxShadowOpacity: number;
    showCover: boolean;
    mobileScrollSupport: boolean;
    clickEventForward: boolean;
    useMouseEvents: boolean;
    swipeDistance: number;
    showPageCorners: boolean;
    disableFlipByClick: boolean;
  }
  export interface WidgetEvent {
    data: unknown;
  }
  export class PageFlip {
    constructor(el: HTMLElement, settings: Partial<FlipSetting>);
    loadFromHTML(items: HTMLElement[]): void;
    updateFromHtml(items: HTMLElement[]): void;
    flipNext(corner?: 'top' | 'bottom'): void;
    flipPrev(corner?: 'top' | 'bottom'): void;
    turnToPage(index: number): void;
    turnToNextPage(): void;
    turnToPrevPage(): void;
    getCurrentPageIndex(): number;
    getPageCount(): number;
    getOrientation(): 'portrait' | 'landscape';
    on(
      event: 'flip' | 'changeState' | 'changeOrientation' | 'init' | 'update',
      cb: (e: WidgetEvent) => void,
    ): this;
    destroy(): void;
  }
}
