import { bitmap, clone, ctx, type Bitmap } from './draw'
import { type Editor, type Layer, type Sheet, sheet, valid } from './editor'
import { writeFileHandle } from './file-system'
import { type Format } from './formats'
export { formats, stem, type Format } from './formats'
export function blob(image: Bitmap, type = 'image/png') {
  return new Promise<Blob>((resolve, reject) =>
    image.toBlob(
      (b) => (b ? resolve(b) : reject(Error('Unable to encode the image.'))),
      type,
      0.93,
    ),
  )
}
export async function encode(e: Editor, fmt: Format) {
  if (fmt === 'mpaint')
    return new Blob(
      [
        JSON.stringify({
          ...e.doc,
          layers: e.doc.layers.map((l) => ({ ...l, image: l.image.toDataURL() })),
        }),
      ],
      { type: 'application/json' },
    )
  const out = clone(e.output!),
    w = out.width,
    h = out.height,
    c = ctx(out)
  if (fmt === 'png' || fmt === 'webp') return blob(out, 'image/' + fmt)
  c.globalCompositeOperation = 'destination-over'
  c.fillStyle = 'white'
  c.fillRect(0, 0, w, h)
  if (fmt === 'jpg') return blob(out, 'image/jpeg')
  const { data } = c.getImageData(0, 0, w, h)
  if (fmt === 'gif') {
    const { quantize, applyPalette, GIFEncoder } = await import('gifenc')
    const palette = quantize(data, 256),
      gif = GIFEncoder()
    gif.writeFrame(applyPalette(data, palette), w, h, { palette })
    gif.finish()
    return new Blob([gif.bytes()], { type: 'image/gif' })
  }
  const stride = (w * 3 + 3) & ~3,
    bytes = new Uint8Array(54 + stride * h),
    view = new DataView(bytes.buffer)
  bytes.set([66, 77])
  for (const [i, v] of [
    [2, bytes.length],
    [10, 54],
    [14, 40],
    [18, w],
    [22, h],
    [26, 1],
    [28, 24],
    [34, stride * h],
  ])
    view.setUint32(i, v, true)
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4,
        j = 54 + (h - y - 1) * stride + x * 3
      bytes[j] = data[i + 2]
      bytes[j + 1] = data[i + 1]
      bytes[j + 2] = data[i]
    }
  return new Blob([bytes], { type: 'image/bmp' })
}
export async function save(e: Editor, handle: FileSystemFileHandle, fmt: Format) {
  e.commit()
  const doc = e.doc
  const session = e.session
  await writeFileHandle(handle, encode(e, fmt))
  if (e.session === session) {
    e.name = handle.name
    e.saved = doc
  }
}
export async function decode(file: Blob) {
  const image = await createImageBitmap(file)
  try {
    if (!valid(image.width, image.height)) throw Error('The image dimensions are too large.')
    const out = bitmap(image.width, image.height)
    ctx(out).drawImage(image, 0, 0)
    return out
  } finally {
    image.close()
  }
}
export async function read(file: File): Promise<Sheet> {
  if (!file.name.toLowerCase().endsWith('.mpaint')) return sheet(await decode(file), false)
  const data = JSON.parse(await file.text())
  if (
    !Array.isArray(data.layers) ||
    !data.layers.length ||
    !Number.isInteger(data.index) ||
    !data.layers[data.index]
  )
    throw Error()
  const layers: Layer[] = []
  for (const l of data.layers) {
    if (!l.image.startsWith('data:image/png;base64,')) throw Error()
    const image = await decode(await (await fetch(l.image)).blob())
    if (
      layers.length &&
      (image.width !== layers[0].image.width || image.height !== layers[0].image.height)
    )
      throw Error()
    layers.push({ image, name: String(l.name), visible: !!l.visible, opacity: Number(l.opacity) })
  }
  return { layers, index: data.index, bg: String(data.bg), showBg: !!data.showBg }
}
