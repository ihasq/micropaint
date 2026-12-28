import test from 'node:test'
import assert from 'node:assert/strict'
import { GlobalFonts, createCanvas, Path2D, DOMMatrix, loadImage } from '@napi-rs/canvas'
import { Editor, sheet, stretch, transform } from '../src/editor'
import { bitmap, ctx, hex, shapes, brushes, type Bitmap } from '../src/draw'
import { encode, read, save, type Format } from '../src/files'

GlobalFonts.registerFromPath(
  'node_modules/@fontsource-variable/noto-sans-jp/files/noto-sans-jp-latin-wght-normal.woff2',
  'Calibri',
)
Object.assign(globalThis, {
  Path2D,
  DOMMatrix,
  document: {
    createElement(tag: string) {
      assert.equal(tag, 'canvas')
      return createCanvas(1, 1)
    },
  },
  createImageBitmap: async (file: Blob) => {
    const image = await loadImage(Buffer.from(await file.arrayBuffer()))
    return Object.assign(image, { close() {} })
  },
})
function setup() {
  const e = new Editor(32, 24)
  e.output = bitmap(32, 24)
  e.render()
  return e
}
test('copied pixels survive cutting and pasting, including transparency and undo', () => {
  const e = setup()
  e.doc.showBg = false
  const c = ctx(e.image)
  c.fillStyle = '#abcdef'
  c.fillRect(0, 0, 8, 8)
  e.selectAll()
  const copied = e.extract()
  const expected = ctx(copied).getImageData(0, 0, 32, 24).data
  e.deleteSelection()
  assert.ok(
    !ctx(e.image)
      .getImageData(0, 0, 32, 24)
      .data.some((v) => v),
  )
  e.paste(copied)
  e.commit()
  assert.deepEqual(ctx(e.image).getImageData(0, 0, 32, 24).data, expected)
  e.undo()
  assert.ok(
    !ctx(e.image)
      .getImageData(0, 0, 32, 24)
      .data.some((v) => v),
  )
})
test('pasted text stays editable and normalizes line breaks until committed', () => {
  const e = setup()
  e.pasteText('A\r\nB\rC')
  assert.equal(e.tool, 'text')
  assert.equal(e.text?.value, 'A\nB\nC')
  assert.ok(
    !ctx(e.image)
      .getImageData(0, 0, 32, 24)
      .data.some((v) => v),
  )
  e.commit()
  assert.ok(
    ctx(e.image)
      .getImageData(0, 0, 32, 24)
      .data.some((v) => v),
  )
  e.undo()
  assert.ok(
    !ctx(e.image)
      .getImageData(0, 0, 32, 24)
      .data.some((v) => v),
  )
})
const pixel = (image: Bitmap, x = 4, y = 4) => ctx(image).getImageData(x, y, 1, 1).data
const color = (e: Editor, x = 4, y = 4) => hex(pixel(e.output!, x, y))
const fill = (e: Editor, color: string) => {
  e.choose('fill')
  e.colors[0] = color
  e.point({ x: 0, y: 0 }, false)
}
test('fill and history preserve the original layer', () => {
  const e = setup()
  assert.equal(color(e), '#ffffff')
  fill(e, '#f00abc')
  assert.equal(color(e), '#f00abc')
  e.undo()
  assert.equal(e.dirty, false)
  assert.equal(color(e), '#ffffff')
  e.undo(true)
  assert.equal(color(e), '#f00abc')
  e.undo()
  fill(e, '#005566')
  assert.equal(e.future.length, 0)
})
test('eraser reveals lower layers, visibility and merging undo correctly', () => {
  const e = setup()
  fill(e, '#123456')
  e.layerAction('add')
  fill(e, '#ffffff')
  e.choose('eraser')
  e.size = 6
  e.line({ x: 1, y: 4 }, { x: 9, y: 4 }, false)
  e.commit()
  assert.equal(color(e), '#123456')
  assert.equal(color(e, 20), '#ffffff')
  e.layerAction('hide')
  assert.equal(color(e, 20), '#123456')
  e.undo()
  e.layerAction('merge')
  assert.equal(e.doc.layers.length, 1)
  assert.equal(color(e), '#123456')
  assert.equal(color(e, 20), '#ffffff')
  e.undo()
  assert.equal(e.doc.layers.length, 2)
})
test('freeform selection cuts only the polygon and can be cancelled', () => {
  const e = setup()
  fill(e, '#00ff00')
  e.choose('lasso')
  e.selection = {
    x: 0,
    y: 0,
    w: 16,
    h: 16,
    points: [
      { x: 0, y: 0 },
      { x: 16, y: 0 },
      { x: 0, y: 16 },
    ],
  }
  e.extract(true)
  e.selection.x = 16
  e.float()
  assert.equal(color(e), '#ffffff')
  assert.equal(color(e, 13, 13), '#00ff00')
  e.undo()
  assert.equal(color(e), '#00ff00')
})
test('selection moves, crops, flips, rotates and scales', () => {
  const e = setup()
  fill(e, '#123456')
  e.choose('select')
  e.selection = { x: 0, y: 0, w: 8, h: 8 }
  e.extract(true)
  e.selection.x = 12
  e.float()
  e.commit()
  assert.equal(color(e), '#ffffff')
  e.mapImages((i) => transform(i, 'horizontal'))
  assert.equal(color(e, 27), '#ffffff')
  e.mapImages((i) => transform(i, 'right'))
  assert.deepEqual([e.w, e.h], [24, 32])
  e.crop({ x: 4, y: 0, w: 6, h: 7 })
  assert.deepEqual([e.w, e.h], [6, 7])
  e.mapImages((i) => stretch(i, 30, 40, 0, 0))
  assert.deepEqual([e.w, e.h], [30, 40])
  assert.throws(() => stretch(e.image, 16000, 16000, 15, 0))
})
test('all brushes and shapes leave pixels on a transparent layer', () => {
  for (const [i, name] of brushes.entries()) {
    const e = setup()
    e.brush = i
    e.size = 8
    e.line({ x: 1, y: 3 }, { x: 30, y: 15 }, false)
    e.commit()
    assert.ok(
      ctx(e.image)
        .getImageData(0, 0, 32, 24)
        .data.some((x) => x),
      name,
    )
  }
  for (const [i, name] of shapes.entries()) {
    const e = setup()
    e.choose('shape')
    e.shape = i
    e.figure = { a: { x: 2, y: 2 }, b: { x: 28, y: 19 }, controls: [], reverse: false }
    e.drawFigure()
    e.commit()
    assert.ok(
      ctx(e.image)
        .getImageData(0, 0, 32, 24)
        .data.some((x) => x),
      name,
    )
  }
})
test('background removal makes the corners transparent and retains the foreground', () => {
  const e = setup()
  fill(e, '#fafafa')
  const c = ctx(e.image)
  c.fillStyle = '#ff0000'
  c.fillRect(2, 2, 10, 10)
  e.effect('remove')
  assert.equal(pixel(e.output!, 0, 0)[3], 0)
  assert.equal(color(e), '#ff0000')
  e.undo()
  assert.equal(color(e, 0, 0), '#fafafa')
})
test('project encode and decode retains layer images, visibility and opacity', async () => {
  const e = setup()
  fill(e, '#123456')
  e.layerAction('add')
  fill(e, '#abcabc')
  e.layer({ opacity: 0.3, visible: false })
  const data = await encode(e, 'mpaint')
  const doc = await read(new File([data], 'test.mpaint'))
  assert.equal(doc.layers.length, 2)
  assert.equal(doc.layers[1].opacity, 0.3)
  assert.equal(doc.layers[1].visible, false)
  assert.equal(hex(pixel(doc.layers[0].image)), '#123456')
  assert.equal(hex(pixel(doc.layers[1].image)), '#abcabc')
})
test('encoded images contain the requested file headers', async () => {
  const e = setup()
  fill(e, '#123456')
  for (const [fmt, bytes] of Object.entries({
    png: [137, 80, 78, 71],
    jpg: [255, 216],
    gif: [71, 73, 70],
    bmp: [66, 77],
    webp: [82, 73, 70, 70],
  })) {
    const result = await encode(e, fmt as Format)
    assert.deepEqual([...new Uint8Array(await result.slice(0, bytes.length).arrayBuffer())], bytes)
  }
})

test('saving marks a document saved only after the handle stream closes', async () => {
  const e = setup()
  fill(e, '#123456')
  let data!: Blob
  const handle = {
    name: 'drawing.mpaint',
    requestPermission: async () => 'granted',
    createWritable: async () => ({
      async write(contents: Blob) {
        data = contents
        assert.equal(e.dirty, true)
      },
      async close() {
        assert.equal(e.dirty, true)
      },
    }),
  } as unknown as FileSystemFileHandle
  await save(e, handle, 'mpaint')
  assert.equal(e.dirty, false)
  assert.equal(e.name, 'drawing.mpaint')
  const restored = await read(new File([data], handle.name))
  assert.equal(hex(pixel(restored.layers[0].image)), '#123456')
  fill(e, '#000000')
  const previous = e.saved
  await assert.rejects(
    save(
      e,
      {
        ...handle,
        createWritable: async () => ({
          write: async () => {},
          close: async () => {
            throw new Error('Disk full')
          },
          abort: async () => {},
        }),
      } as unknown as FileSystemFileHandle,
      'mpaint',
    ),
    /Disk full/,
  )
  assert.equal(e.dirty, true)
  assert.equal(e.saved, previous)
})

test('saving a snapshot preserves newer edits and never renames a replacement document', async () => {
  for (const replace of [false, true]) {
    const e = setup()
    fill(e, '#123456')
    const snapshot = e.doc
    const handle = {
      name: 'old.mpaint',
      requestPermission: async () => 'granted',
      createWritable: async () => ({
        async write() {
          if (replace) e.replace(sheet(bitmap(32, 24)), 'new.png')
          else fill(e, '#abcdef')
        },
        async close() {},
      }),
    } as unknown as FileSystemFileHandle
    await save(e, handle, 'mpaint')
    if (replace) {
      assert.equal(e.name, 'new.png')
      assert.notEqual(e.saved, snapshot)
    } else {
      assert.equal(e.saved, snapshot)
      assert.equal(e.dirty, true)
    }
  }
})
test('inverting the selection excludes the original rectangle', () => {
  const e = setup()
  fill(e, '#ee2200')
  e.choose('select')
  e.selection = { x: 0, y: 0, w: 10, h: 10 }
  e.invertSelection()
  e.deleteSelection()
  assert.equal(color(e), '#ee2200')
  assert.equal(color(e, 20, 20), '#ffffff')
})
test('text remains editable until commit, then follows history', () => {
  const e = setup()
  e.choose('text')
  e.text = { x: 0, y: 0, w: 32, h: 24, value: 'A' }
  assert.ok(
    !ctx(e.image)
      .getImageData(0, 0, 32, 24)
      .data.some((x) => x),
  )
  e.commit()
  assert.ok(
    ctx(e.image)
      .getImageData(0, 0, 32, 24)
      .data.some((x) => x),
  )
  e.undo()
  assert.ok(
    !ctx(e.image)
      .getImageData(0, 0, 32, 24)
      .data.some((x) => x),
  )
})
test('print image contains only visible layers and pending edits, without changing the document', () => {
  const e = setup()
  fill(e, '#112233')
  e.layerAction('add')
  fill(e, '#cc0000')
  e.layerAction('hide')
  e.layerAction('add')
  e.choose('text')
  e.text = { x: 0, y: 0, w: 32, h: 24, value: 'A' }
  const before = e.doc,
    history = e.past.length
  const print = e.printImage()
  assert.deepEqual([print.width, print.height], [32, 24])
  assert.equal(hex(pixel(print, 31, 23)), '#112233')
  assert.notDeepEqual(
    ctx(print).getImageData(0, 0, 32, 24).data,
    ctx(e.output!).getImageData(0, 0, 32, 24).data,
  )
  assert.equal(e.text.value, 'A')
  assert.equal(e.doc, before)
  assert.equal(e.past.length, history)
  e.commit()
  assert.deepEqual(
    ctx(print).getImageData(0, 0, 32, 24).data,
    ctx(e.output!).getImageData(0, 0, 32, 24).data,
  )
})
