export type Point = { x: number; y: number }
export type Box = Point & { w: number; h: number }
export type Bitmap = HTMLCanvasElement
export type Ctx = CanvasRenderingContext2D
export const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v))
export function bitmap(w: number, h: number) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  return c
}
export const ctx = (c: Bitmap) => c.getContext('2d')!
export function clone(c: Bitmap) {
  const b = bitmap(c.width, c.height)
  ctx(b).drawImage(c, 0, 0)
  return b
}
export function rect(a: Point, b: Point): Box {
  return {
    x: Math.min(a.x, b.x),
    y: Math.min(a.y, b.y),
    w: Math.abs(b.x - a.x),
    h: Math.abs(b.y - a.y),
  }
}
export const brushes = [
  'Brush',
  'Calligraphy brush',
  'Calligraphy pen',
  'Airbrush',
  'Oil brush',
  'Crayon',
  'Marker',
  'Natural pencil',
  'Watercolor brush',
]
export const finishes = [
  'None',
  'Solid color',
  'Crayon',
  'Marker',
  'Oil brush',
  'Natural pencil',
  'Watercolor brush',
]
export const shapes = [
  'Line',
  'Curve',
  'Oval',
  'Rectangle',
  'Rounded rectangle',
  'Polygon',
  'Triangle',
  'Right triangle',
  'Diamond',
  'Pentagon',
  'Hexagon',
  'Right arrow',
  'Left arrow',
  'Up arrow',
  'Down arrow',
  'Four-point star',
  'Five-point star',
  'Six-point star',
  'Rounded rectangular callout',
  'Oval callout',
  'Cloud callout',
  'Heart',
  'Lightning',
]
const arrow = 'M0 26H55V0L100 50 55 100V74H0Z'
function star(n: number, r: number) {
  let path = ''
  for (let i = 0; i < 2 * n; i++) {
    const a = (i * Math.PI) / n,
      d = i % 2 ? r : 50
    path += (i ? 'L' : 'M') + (50 + Math.sin(a) * d) + ' ' + (50 - Math.cos(a) * d)
  }
  return path + 'Z'
}
export const paths = [
  'M0 0L100 100',
  'M0 90C20 -150 65 250 100 10',
  'M50 0A50 50 0 1 0 50 100A50 50 0 1 0 50 0Z',
  'M0 0H100V100H0Z',
  'M16 0H84Q100 0 100 16V84Q100 100 84 100H16Q0 100 0 84V16Q0 0 16 0Z',
  'M38 0H90L60 62H100V100H0Z',
  'M50 0L100 100H0Z',
  'M0 0L100 100H0Z',
  'M50 0L100 50 50 100 0 50Z',
  'M50 0L100 38 82 100H18L0 38Z',
  'M50 0L100 25V75L50 100 0 75V25Z',
  arrow,
  'M100 26H45V0L0 50 45 100V74H100Z',
  'M26 100V45H0L50 0 100 45H74V100Z',
  'M26 0V55H0L50 100 100 55H74V0Z',
  star(4, 16),
  star(5, 21),
  star(6, 25),
  'M16 0H84Q100 0 100 16V60Q100 76 84 76H50L22 100 28 76H16Q0 76 0 60V16Q0 0 16 0Z',
  'M26 75C-20 55 -4 0 50 0S125 80 48 80L14 100Z',
  'M23 76Q-8 74 6 48Q-10 20 18 18Q25 -7 48 6Q69 -7 78 13Q103 8 93 38Q110 63 87 70Q80 91 55 80Q38 95 23 76ZM18 93a6 6 0 1 0 12 0a6 6 0 1 0 -12 0',
  'M50 100C38 84 0 57 0 29C0 -3 33 -11 50 17C67 -11 100 -3 100 29C100 57 62 84 50 100Z',
  'M48 0L0 52H38L20 100L100 33H58L86 0Z',
]
export function poly(points: Point[], close = true) {
  const p = new Path2D()
  for (const a of points) p.lineTo(a.x, a.y)
  if (close) p.closePath()
  return p
}
export function shapePath(i: number, a: Point, b: Point, controls: Point[]) {
  const p = new Path2D()
  if (i < 2) {
    p.moveTo(a.x, a.y)
    const [c, d] = controls
    if (c && d) p.bezierCurveTo(c.x, c.y, d.x, d.y, b.x, b.y)
    else if (c) p.quadraticCurveTo(c.x, c.y, b.x, b.y)
    else p.lineTo(b.x, b.y)
  } else if (i === 5) return poly([a, ...controls, b])
  else {
    const { x, y, w, h } = rect(a, b)
    p.addPath(new Path2D(paths[i]), new DOMMatrix([w / 100, 0, 0, h / 100, x, y]))
  }
  return p
}
export function paintShape(
  c: Ctx,
  path: Path2D,
  stroke: string,
  fill: string,
  size: number,
  outline: number,
  inside: number,
) {
  c.save()
  c.lineWidth = size
  c.lineJoin = 'round'
  c.lineCap = 'round'
  function finish(color: string, style: number) {
    c.globalAlpha = [0, 1, 0.8, 0.55, 0.93, 0.65, 0.37][style]
    if (style === 2 || style === 5 || style === 4) {
      const tile = bitmap(40, 40),
        t = ctx(tile)
      t.fillStyle = color
      for (let i = 0; i < 1600; i++) {
        t.globalAlpha = style === 4 ? 0.65 + Math.random() * 0.35 : Math.random()
        t.fillRect(i % 40, Math.floor(i / 40), 1, 1)
      }
      return c.createPattern(tile, 'repeat')!
    }
    return color
  }
  if (inside) {
    c.fillStyle = finish(fill, inside)
    c.fill(path)
  }
  if (outline) {
    c.strokeStyle = finish(stroke, outline)
    c.stroke(path)
  }
  c.restore()
}
export function stroke(
  c: Ctx,
  a: Point,
  b: Point,
  r: number,
  brush: number,
  color: string,
  eraser: boolean,
) {
  c.save()
  c.lineWidth = r
  c.strokeStyle = c.fillStyle = color
  c.lineCap = c.lineJoin = 'round'
  if (eraser) {
    c.globalCompositeOperation = 'destination-out'
    c.lineCap = 'square'
  }
  const dx = b.x - a.x,
    dy = b.y - a.y,
    len = Math.hypot(dx, dy)
  if (brush === 1 || brush === 2) {
    const s = r * 0.55 * (brush === 1 ? -1 : 1)
    c.fill(
      poly([
        { x: a.x - r / 2, y: a.y - s },
        { x: a.x + r / 2, y: a.y + s },
        { x: b.x + r / 2, y: b.y + s },
        { x: b.x - r / 2, y: b.y - s },
      ]),
    )
    if (!len) {
      c.lineWidth = Math.max(1, r * 0.2)
      c.stroke(
        poly(
          [
            { x: a.x - r / 2, y: a.y - s },
            { x: a.x + r / 2, y: a.y + s },
          ],
          false,
        ),
      )
    }
  } else if (brush === 3 || brush === 5 || brush === 7) {
    const spray = brush === 3
    const radius = spray ? r : r / 2
    for (let k = 0; k < Math.max(1, len) * (spray ? 0.55 : 2) * r; k++) {
      const t = Math.random(),
        angle = Math.random() * 2 * Math.PI,
        d = Math.sqrt(Math.random()) * radius
      c.globalAlpha = spray ? 0.7 : Math.random() * (brush === 5 ? 0.8 : 0.34)
      c.fillRect(
        Math.round(a.x + t * dx + d * Math.cos(angle)),
        Math.round(a.y + t * dy + d * Math.sin(angle)),
        1,
        1,
      )
    }
  } else {
    const offset = r % 2 ? 0.5 : 0
    c.beginPath()
    c.moveTo(a.x + offset, a.y + offset)
    c.lineTo(b.x + offset + (len ? 0 : 0.01), b.y + offset)
    if (brush === 8) {
      c.shadowColor = color
      c.shadowBlur = r / 3
    }
    c.stroke()
    if (brush === 4)
      for (let i = 0; i < r; i++) {
        c.globalAlpha = Math.random() * 0.5
        c.lineWidth = 1
        c.translate(0, Math.random() - 0.5)
        c.stroke()
      }
  }
  c.restore()
}
export function hex(rgb: ArrayLike<number>) {
  return '#' + [0, 1, 2].map((i) => rgb[i].toString(16).padStart(2, '0')).join('')
}
// Operate on the visible pixels for picking/filling, writing only to the active layer.
export function flood(
  source: Bitmap,
  target: Bitmap,
  seed: Point,
  color: string,
  background = false,
) {
  const { width: w, height: h } = source,
    n = w * h
  const sample = ctx(source).getImageData(0, 0, w, h).data
  const t = ctx(target),
    img = t.getImageData(0, 0, w, h)
  const rgba = background
    ? [0, 0, 0, 0]
    : [
        ...color
          .slice(1)
          .match(/../g)!
          .map((x) => parseInt(x, 16)),
        255,
      ]
  const seen = new Uint8Array(n),
    queue = new Int32Array(n)
  const seeds = background ? [0, w - 1, n - w, n - 1] : [seed.y * w + seed.x]
  for (const start of seeds) {
    const s = start * 4
    let head = 0,
      tail = 0
    function add(k: number) {
      if (seen[k]) return
      const i = k * 4
      for (let j = 0; j < 4; j++)
        if (Math.abs(sample[i + j] - sample[s + j]) > (background ? 45 : 0)) return
      seen[k] = 1
      queue[tail++] = k
    }
    add(start)
    while (head < tail) {
      const k = queue[head++]
      img.data.set(rgba, k * 4)
      if (k % w > 0) add(k - 1)
      if (k % w < w - 1) add(k + 1)
      if (k >= w) add(k - w)
      if (k < n - w) add(k + w)
    }
  }
  t.putImageData(img, 0, 0)
}
