import {
  bitmap,
  clamp,
  clone,
  ctx,
  flood,
  hex,
  paintShape,
  poly,
  shapePath,
  stroke,
  type Bitmap,
  type Box,
  type Point,
} from './draw'

export type Tool =
  'brush' | 'pencil' | 'eraser' | 'picker' | 'fill' | 'text' | 'select' | 'lasso' | 'zoom' | 'shape'
export type Layer = { image: Bitmap; visible: boolean; name: string; opacity: number }
export type Sheet = { layers: Layer[]; index: number; bg: string; showBg: boolean }
type Selection = Box & { points?: Point[]; pixels?: Bitmap; base?: Bitmap; excluded?: Box }
type Figure = { a: Point; b: Point; controls: Point[]; reverse: boolean }
export const whole = (image: Bitmap): Box => ({ x: 0, y: 0, w: image.width, h: image.height })
export const makeLayer = (image: Bitmap, name: string): Layer => ({
  image,
  name,
  opacity: 1,
  visible: true,
})
export function sheet(image: Bitmap, showBg = true): Sheet {
  return { layers: [makeLayer(image, 'Layer 1')], index: 0, bg: '#ffffff', showBg }
}
export function valid(w: number, h: number) {
  return w > 0 && h > 0 && w <= 16384 && h <= 16384 && w * h <= 32000000
}
export function transform(image: Bitmap, kind: string) {
  const { w, h } = whole(image),
    swap = kind === 'right' || kind === 'left'
  const out = bitmap(swap ? h : w, swap ? w : h),
    c = ctx(out)
  c.translate(out.width / 2, out.height / 2)
  if (kind === 'horizontal' || kind === 'vertical')
    c.scale(kind === 'horizontal' ? -1 : 1, kind === 'vertical' ? -1 : 1)
  else c.rotate(Math.PI * (kind === 'right' ? 0.5 : kind === 'left' ? -0.5 : 1))
  c.drawImage(image, -w / 2, -h / 2)
  return out
}
export function stretch(image: Bitmap, w: number, h: number, horizontal: number, vertical: number) {
  const x = Math.tan((horizontal * Math.PI) / 180),
    y = Math.tan((vertical * Math.PI) / 180)
  const width = w + Math.ceil(h * Math.abs(x)),
    height = h + Math.ceil(w * Math.abs(y))
  if (!valid(width, height)) throw Error('The image dimensions are too large.')
  const out = bitmap(width, height),
    c = ctx(out)
  c.transform(1, y, x, 1, x < 0 ? -h * x : 0, y < 0 ? -w * y : 0)
  c.drawImage(image, 0, 0, w, h)
  return out
}
export class Editor {
  session = {}
  doc: Sheet
  saved: Sheet
  name = 'Untitled'
  past: Sheet[] = []
  future: Sheet[] = []
  tool: Tool = 'brush'
  previous: Tool = 'brush'
  colors = ['#000000', '#ffffff']
  primary = 0
  brush = 0
  shape = 0
  outline = 1
  inside = 0
  sizes = { brush: 4, eraser: 16, pencil: 1, shape: 3 }
  alpha = 1
  transparent = false
  selection?: Selection
  figure?: Figure
  text?: Box & { value: string }
  font = {
    family: 'Calibri',
    size: 20,
    bold: false,
    italic: false,
    under: false,
    strike: false,
    align: 'left' as CanvasTextAlign,
    background: false,
  }
  output?: Bitmap
  preview?: Bitmap
  ink?: Bitmap
  clipboard?: Bitmap
  serial = 1
  constructor(w: number, h: number) {
    this.doc = this.saved = sheet(bitmap(w, h))
  }
  get current() {
    return this.doc.layers[this.doc.index]
  }
  get image() {
    return this.current.image
  }
  get w() {
    return this.image.width
  }
  get h() {
    return this.image.height
  }
  get size() {
    return this.sizes[this.tool as keyof typeof this.sizes] || 1
  }
  set size(value: number) {
    if (this.tool in this.sizes) this.sizes[this.tool as keyof typeof this.sizes] = value
  }
  get dirty() {
    return this.doc !== this.saved || !!(this.text?.value || this.selection?.pixels || this.figure)
  }
  get pos() {
    return this.doc.index
  }
  replace(doc: Sheet, name: string) {
    this.session = {}
    this.cancel()
    this.doc = this.saved = doc
    this.name = name
    this.past = []
    this.future = []
    this.serial = doc.layers.length
    this.render()
  }
  // Committed bitmaps are immutable. History shares every unmodified layer.
  change(patch: Partial<Sheet>) {
    this.past.push(this.doc)
    let bytes = 0
    const seen = new Set<Bitmap>()
    for (let i = this.past.length - 1; i >= 0; i--) {
      for (const { image } of this.past[i].layers)
        if (!seen.has(image)) {
          seen.add(image)
          bytes += image.width * image.height * 4
        }
      if (bytes > 192 * 1024 * 1024 || this.past.length - i > 60) {
        this.past.splice(0, i)
        break
      }
    }
    this.future = []
    this.doc = { ...this.doc, ...patch }
    this.render()
  }
  undo(redo = false) {
    if (this.figure || this.text || this.selection?.pixels) {
      this.cancel()
      this.render()
      return
    }
    this.cancel()
    const next = (redo ? this.future : this.past).pop()
    if (next) {
      ;(redo ? this.past : this.future).push(this.doc)
      this.doc = next
    }
    this.render()
  }
  cancel() {
    this.preview = this.ink = this.selection = this.text = this.figure = undefined
  }
  commit() {
    if (this.text?.value) this.preview = this.renderText()
    const image = this.preview
    this.cancel()
    if (image) this.layer({ image })
    else this.render()
  }
  choose(tool: Tool) {
    this.commit()
    if (tool === 'picker' && this.tool !== 'picker') this.previous = this.tool
    this.tool = tool
  }
  layer(patch: Partial<Layer>) {
    this.change({
      layers: this.doc.layers.map((l, i) => (i === this.pos ? { ...l, ...patch } : l)),
    })
  }
  layerAction(action: string, index = this.pos) {
    this.commit()
    const layers = [...this.doc.layers],
      layer = layers[index]
    if (action === 'select') {
      const clean = this.doc === this.saved
      this.doc = { ...this.doc, index }
      if (clean) this.saved = this.doc
      return
    }
    if (action === 'add' || action === 'duplicate') {
      const add =
        action === 'add'
          ? makeLayer(bitmap(this.w, this.h), 'Layer ' + ++this.serial)
          : { ...layer, name: layer.name + ' copy' }
      layers.splice(++index, 0, add)
    } else if (action === 'hide') layers[index] = { ...layer, visible: !layer.visible }
    else if (action === 'delete' || action === 'merge') {
      if (action === 'merge') {
        if (!index) return
        const bottom = layers[index - 1],
          image = bitmap(this.w, this.h),
          c = ctx(image)
        for (const l of [bottom, layer])
          if (l.visible) {
            c.globalAlpha = l.opacity
            c.drawImage(l.image, 0, 0)
          }
        layers[index - 1] = makeLayer(image, bottom.name)
      }
      layers.splice(index, 1)
      if (!layers.length) layers.push(makeLayer(bitmap(this.w, this.h), 'Layer 1'))
      index = Math.max(0, index - 1)
    } else {
      const to = clamp(index + (action === 'up' ? 1 : -1), 0, layers.length - 1)
      layers.splice(index, 1)
      layers.splice(to, 0, layer)
      index = to
    }
    this.change({ layers, index })
  }
  render() {
    const out = this.output
    if (out) this.composite(out, this.preview)
  }
  printImage() {
    const out = bitmap(this.w, this.h)
    this.composite(out, this.text?.value ? this.renderText() : this.preview)
    return out
  }
  private composite(out: Bitmap, preview?: Bitmap) {
    if (out.width !== this.w || out.height !== this.h) {
      out.width = this.w
      out.height = this.h
    }
    const c = ctx(out)
    c.clearRect(0, 0, this.w, this.h)
    if (this.doc.showBg) {
      c.fillStyle = this.doc.bg
      c.fillRect(0, 0, this.w, this.h)
    }
    this.doc.layers.forEach((l, i) => {
      if (!l.visible) return
      c.globalAlpha = l.opacity
      c.drawImage(i === this.pos && preview ? preview : l.image, 0, 0)
    })
    c.globalAlpha = 1
  }
  point(p: Point, reverse: boolean) {
    if (this.tool === 'picker') {
      const color = hex(ctx(this.output!).getImageData(p.x, p.y, 1, 1).data)
      this.colors[reverse ? 1 : this.primary] = color
      this.tool = this.previous
    } else {
      this.preview = clone(this.image)
      flood(this.output!, this.preview, p, this.colors[reverse ? 1 : 0])
      this.commit()
    }
  }
  line(a: Point, b: Point, reverse: boolean) {
    this.preview ??= clone(this.image)
    const erase = this.tool === 'eraser',
      brush = this.tool === 'brush' ? this.brush : 0
    const opacity = this.alpha * (brush === 6 ? 0.5 : brush === 8 ? 0.32 : 1)
    const translucent = !erase && opacity < 1
    if (translucent) this.ink ??= bitmap(this.w, this.h)
    const c = ctx(this.preview)
    stroke(
      translucent ? ctx(this.ink!) : c,
      a,
      b,
      this.size,
      brush,
      this.colors[reverse ? 1 : 0],
      erase,
    )
    if (translucent) {
      c.clearRect(0, 0, this.w, this.h)
      c.drawImage(this.image, 0, 0)
      c.globalAlpha = opacity
      c.drawImage(this.ink!, 0, 0)
      c.globalAlpha = 1
    }
    this.render()
  }
  drawFigure() {
    if (!this.figure) return
    const { a, b, controls, reverse } = this.figure
    this.preview = clone(this.image)
    paintShape(
      ctx(this.preview),
      shapePath(this.shape, a, b, controls),
      this.colors[+reverse],
      this.colors[+!reverse],
      this.size,
      this.outline,
      this.shape < 2 ? 0 : this.inside,
    )
    this.render()
  }
  renderText() {
    const { x, y, w, h, value } = this.text!,
      f = this.font
    const image = clone(this.image)
    const c = ctx(image)
    c.save()
    c.beginPath()
    c.rect(x, y, w, h)
    c.clip()
    if (f.background) {
      c.fillStyle = this.colors[1]
      c.fillRect(x, y, w, h)
    }
    c.font =
      (f.italic ? 'italic ' : '') +
      (f.bold ? 'bold ' : '') +
      f.size +
      'px "' +
      f.family +
      '", "Noto Sans JP Variable",sans-serif'
    c.textBaseline = 'middle'
    c.textAlign = f.align
    c.fillStyle = this.colors[0]
    const left = f.align === 'center' ? w / 2 : f.align === 'right' ? w : 0
    let top = y + f.size * 0.7
    function draw(line: string) {
      const width = c.measureText(line).width
      c.fillText(line, x + left, top)
      const start = x + left - (f.align === 'center' ? width / 2 : f.align === 'right' ? width : 0)
      if (f.strike) c.fillRect(start, top, width, 1)
      if (f.under) c.fillRect(start, top + f.size * 0.52, width, 1)
      top += f.size * 1.4
    }
    for (const paragraph of value.split('\n')) {
      let line = ''
      for (const char of paragraph) {
        if (c.measureText(line + char).width > w && line) {
          draw(line)
          line = ''
        }
        line += char
      }
      draw(line)
    }
    c.restore()
    return image
  }
  selectAll() {
    this.choose('select')
    this.selection = whole(this.image)
  }
  invertSelection() {
    const s = this.selection
    if (!s) return
    this.commit()
    const { x, y, w, h, points } = s
    this.selection = s.excluded
      ? { ...s.excluded, points }
      : { ...whole(this.image), excluded: { x, y, w, h }, points }
  }
  extract(remove = false) {
    const s = this.selection!
    const out = bitmap(s.w, s.h),
      c = ctx(out)
    if (s.pixels) {
      c.drawImage(s.pixels, 0, 0, s.w, s.h)
      return out
    }
    c.save()
    c.translate(-s.x, -s.y)
    let mask: Path2D | undefined
    if (s.points || s.excluded) {
      mask = s.points ? poly(s.points) : new Path2D()
      if (s.excluded) {
        const { x, y, w, h } = s.excluded
        if (!s.points) mask.rect(x, y, w, h)
        mask.rect(0, 0, this.w, this.h)
      }
      c.clip(mask, 'evenodd')
    }
    c.drawImage(this.image, 0, 0)
    c.restore()
    if (this.transparent) {
      const data = c.getImageData(0, 0, s.w, s.h),
        key = parseInt(this.colors[1].slice(1), 16),
        d = data.data
      for (let i = 0; i < d.length; i += 4)
        if (d[i] * 65536 + d[i + 1] * 256 + d[i + 2] === key) d[i + 3] = 0
      c.putImageData(data, 0, 0)
    }
    if (remove) {
      s.base = clone(this.image)
      const t = ctx(s.base)
      t.save()
      if (mask) t.clip(mask, 'evenodd')
      t.clearRect(s.x, s.y, s.w, s.h)
      t.restore()
      s.points = s.excluded = undefined
      s.pixels = out
    }
    return out
  }
  float() {
    const s = this.selection!
    if (!s.pixels) this.extract(true)
    this.preview = clone(s.base!)
    ctx(this.preview).drawImage(s.pixels!, s.x, s.y, s.w, s.h)
    this.render()
  }
  deleteSelection() {
    if (!this.selection) return
    if (!this.selection.pixels) this.extract(true)
    this.preview = this.selection.base
    this.commit()
  }
  paste(pixels: Bitmap) {
    this.choose('select')
    if (pixels.width > this.w || pixels.height > this.h)
      this.crop({
        x: 0,
        y: 0,
        w: Math.max(pixels.width, this.w),
        h: Math.max(pixels.height, this.h),
      })
    this.selection = { ...whole(pixels), base: this.image, pixels }
    this.float()
  }
  pasteText(value: string) {
    this.choose('text')
    this.text = {
      x: 0,
      y: 0,
      w: this.w,
      h: Math.min(this.h, Math.ceil(this.font.size * 1.4 * value.split(/\r\n?|\n/).length)),
      value: value.replace(/\r\n?/g, '\n'),
    }
  }
  mapImages(fn: (image: Bitmap) => Bitmap) {
    if (this.selection) {
      const pixels = fn(this.extract(true))
      Object.assign(this.selection, { w: pixels.width, h: pixels.height, pixels })
      this.float()
    } else {
      this.commit()
      this.change({ layers: this.doc.layers.map((l) => ({ ...l, image: fn(l.image) })) })
    }
  }
  crop(box: Box) {
    const { x, y, w, h } = box
    if (!valid(w, h)) return
    this.commit()
    this.mapImages((image) => {
      const out = bitmap(w, h)
      ctx(out).drawImage(image, -x, -y)
      return out
    })
  }
  effect(effect: string) {
    const apply = (img: Bitmap) => {
      const out = clone(img),
        c = ctx(out)
      if (effect === 'remove') flood(img, out, { x: 0, y: 0 }, '', true)
      else {
        c.clearRect(0, 0, out.width, out.height)
        c.filter = effect
        c.drawImage(img, 0, 0)
      }
      return out
    }
    if (this.selection) this.mapImages(apply)
    else {
      this.commit()
      this.layer({ image: apply(this.image) })
    }
    if (effect === 'remove' && this.doc.showBg) {
      this.commit()
      this.doc = { ...this.doc, showBg: false }
      this.render()
    }
  }
}
