declare module 'gifenc' {
  type Palette = number[][]
  export function quantize(data: Uint8ClampedArray, n: number): Palette
  export function applyPalette(data: Uint8ClampedArray, palette: Palette): Uint8Array
  export function GIFEncoder(): {
    writeFrame(data: Uint8Array, w: number, h: number, opt: { palette: Palette }): void
    finish(): void
    bytes(): Uint8Array<ArrayBuffer>
  }
}
