import { type Bitmap } from './draw'
import { blob } from './files'

export type ClipboardContent =
  { kind: 'image'; image: Blob } | { kind: 'text'; text: string } | { kind: 'empty' }

export type ClipboardReader = Pick<Clipboard, 'read' | 'readText'>

export function writeClipboardImage(
  image: Bitmap,
  clipboard: Pick<Clipboard, 'write'> | undefined = navigator.clipboard,
  Item: typeof ClipboardItem | undefined = globalThis.ClipboardItem,
): Promise<void> {
  if (!clipboard?.write || !Item) return Promise.reject(new Error('Clipboard API unavailable'))
  // Start the write during the user gesture, before PNG encoding finishes.
  const png = blob(image)
  void png.catch(() => {})
  try {
    return clipboard.write([new Item({ 'image/png': png })])
  } catch (error) {
    return Promise.reject(error)
  }
}

export async function readClipboard(
  clipboard: ClipboardReader | undefined = navigator.clipboard,
): Promise<ClipboardContent> {
  if (!clipboard) throw new Error('Clipboard API unavailable')
  if (!clipboard.read) {
    if (!clipboard.readText) throw new Error('Clipboard API unavailable')
    const text = await clipboard.readText()
    return text ? { kind: 'text', text } : { kind: 'empty' }
  }
  const items = await clipboard.read()
  let failure: unknown
  // A copied web image can also contain HTML and text. Prefer the image.
  for (const item of items) {
    const types = item.types
      .filter((type) => type.startsWith('image/'))
      .sort((a, b) => Number(b === 'image/png') - Number(a === 'image/png'))
    for (const type of types) {
      try {
        return { kind: 'image', image: await item.getType(type) }
      } catch (error) {
        failure = error
      }
    }
  }
  for (const item of items) {
    if (!item.types.includes('text/plain')) continue
    try {
      const text = await (await item.getType('text/plain')).text()
      if (text) return { kind: 'text', text }
    } catch (error) {
      failure = error
    }
  }
  if (failure) throw failure
  return { kind: 'empty' }
}

export function readClipboardEvent(data: DataTransfer): ClipboardContent {
  for (const item of Array.from(data.items)) {
    if (item.kind !== 'file' || !item.type.startsWith('image/')) continue
    const image = item.getAsFile()
    if (image) return { kind: 'image', image }
  }
  // Some environments expose files without matching DataTransfer items.
  const image = Array.from(data.files).find((file) => file.type.startsWith('image/'))
  if (image) return { kind: 'image', image }
  const text = data.getData('text/plain')
  return text ? { kind: 'text', text } : { kind: 'empty' }
}
