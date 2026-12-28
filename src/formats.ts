export const formats = {
  png: 'PNG picture',
  jpg: 'JPEG picture',
  bmp: 'BMP picture',
  gif: 'GIF picture',
  webp: 'WebP picture',
  mpaint: 'Paint project',
}
export type Format = keyof typeof formats
export const stem = (name: string) => name.replace(/\.[^.]+$/, '')
