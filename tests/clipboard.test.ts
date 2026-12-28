import test from 'node:test'
import assert from 'node:assert/strict'
import {
  readClipboard,
  readClipboardEvent,
  writeClipboardImage,
  type ClipboardReader,
} from '../src/clipboard'
import { type Bitmap } from '../src/draw'

function item(data: Record<string, Blob | Error>): ClipboardItem {
  return {
    types: Object.keys(data),
    async getType(type: string) {
      const result = data[type]
      if (result instanceof Error) throw result
      return result
    },
  } as ClipboardItem
}
function reader(items: ClipboardItem[]): ClipboardReader {
  return { read: async () => items, readText: async () => '' }
}

test('copy starts writing before PNG encoding completes and supplies the PNG promise', async () => {
  let finish!: BlobCallback
  const image = {
    toBlob(callback: BlobCallback) {
      finish = callback
    },
  } as Bitmap
  let received!: Record<string, Promise<Blob>>
  class Item {
    constructor(data: Record<string, Promise<Blob>>) {
      received = data
    }
  }
  let writing = false
  const pending = writeClipboardImage(
    image,
    {
      write: async (items) => {
        writing = true
        assert.equal(items.length, 1)
        assert.ok(items[0] instanceof Item)
        await received['image/png']
      },
    },
    Item as unknown as typeof ClipboardItem,
  )
  assert.equal(writing, true)
  assert.ok(received['image/png'] instanceof Promise)
  const png = new Blob(['png'], { type: 'image/png' })
  finish(png)
  await pending
  assert.equal(await received['image/png'], png)
})

test('unsupported writes, rejected permission and failed encoding report failure', async () => {
  const image = {
    toBlob(callback: BlobCallback) {
      callback(null)
    },
  } as Bitmap
  class Item {
    constructor(readonly data: Record<string, Promise<Blob>>) {}
  }
  await assert.rejects(
    writeClipboardImage(image, {} as Clipboard, Item as unknown as typeof ClipboardItem),
  )
  await assert.rejects(
    writeClipboardImage(
      image,
      {
        async write(items) {
          await (items[0] as unknown as Item).data['image/png']
        },
      },
      Item as unknown as typeof ClipboardItem,
    ),
    /Unable to encode/,
  )
  const denied = new DOMException('Denied', 'NotAllowedError')
  await assert.rejects(
    writeClipboardImage(
      image,
      {
        write: async () => {
          throw denied
        },
      },
      Item as unknown as typeof ClipboardItem,
    ),
    denied,
  )
})

test('paste prioritizes image content over accompanying text and prefers PNG', async () => {
  const png = new Blob(['png'], { type: 'image/png' })
  const result = await readClipboard(
    reader([
      item({ 'text/plain': new Blob(['image caption']) }),
      item({ 'image/jpeg': new Blob(['jpg']), 'image/png': png }),
    ]),
  )
  assert.deepEqual(result, { kind: 'image', image: png })
})

test('paste accepts JPEG and other image types and tries later items after a read failure', async () => {
  const jpeg = new Blob(['jpg'], { type: 'image/jpeg' })
  assert.deepEqual(
    await readClipboard(
      reader([item({ 'image/png': new Error('unavailable') }), item({ 'image/jpeg': jpeg })]),
    ),
    { kind: 'image', image: jpeg },
  )
})

test('paste reads text, supports readText-only environments and distinguishes empty content', async () => {
  assert.deepEqual(
    await readClipboard(reader([item({ 'text/plain': new Blob(['Hello\nPaint']) })])),
    {
      kind: 'text',
      text: 'Hello\nPaint',
    },
  )
  assert.deepEqual(await readClipboard({ readText: async () => 'Text' } as ClipboardReader), {
    kind: 'text',
    text: 'Text',
  })
  assert.deepEqual(await readClipboard(reader([])), { kind: 'empty' })
  assert.deepEqual(
    await readClipboard(reader([item({ 'text/html': new Blob(['<p>html</p>']) })])),
    { kind: 'empty' },
  )
  await assert.rejects(
    readClipboard({
      read: async () => {
        throw new DOMException('Denied', 'NotAllowedError')
      },
    } as ClipboardReader),
    { name: 'NotAllowedError' },
  )
})

test('native paste finds image items after other files and supports text without async permission', () => {
  const png = new File(['png'], 'image.png', { type: 'image/png' })
  const data = {
    items: [
      { kind: 'file', type: 'text/plain', getAsFile: () => new File(['text'], 'note.txt') },
      { kind: 'file', type: 'image/png', getAsFile: () => png },
    ],
    files: [],
    getData: () => 'Caption',
  } as unknown as DataTransfer
  assert.deepEqual(readClipboardEvent(data), { kind: 'image', image: png })
  assert.deepEqual(
    readClipboardEvent({ ...data, items: [], files: [png] } as unknown as DataTransfer),
    {
      kind: 'image',
      image: png,
    },
  )
  assert.deepEqual(readClipboardEvent({ ...data, items: [] } as unknown as DataTransfer), {
    kind: 'text',
    text: 'Caption',
  })
})
