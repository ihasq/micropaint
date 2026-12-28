import {
  useRef,
  useState,
  useLayoutEffect,
  useCallback,
  type PointerEvent as PE,
  type CSSProperties,
} from 'react'
import {
  AddCircleRegular,
  EyeRegular,
  EyeOffRegular,
  MoreHorizontalRegular,
  DeleteRegular,
  CopyRegular,
  ArrowUpRegular,
  ArrowDownRegular,
} from '@fluentui/react-icons'
import { Menu, Item, Sep } from './controls'
import { Slider } from './components/ui/slider'
import { type Editor, whole, valid } from './editor'
import { type Box, type Point, clamp, rect } from './draw'
import { SizeSlider, TextTools } from './Ribbon'

const previews = new WeakMap<HTMLCanvasElement, string>()
function thumbnail(image: HTMLCanvasElement) {
  const cached = previews.get(image)
  if (cached) return cached
  const canvas = document.createElement('canvas')
  const ratio = Math.min(160 / image.width, 144 / image.height)
  canvas.width = Math.max(1, Math.round(image.width * ratio))
  canvas.height = Math.max(1, Math.round(image.height * ratio))
  canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height)
  const url = canvas.toDataURL()
  previews.set(image, url)
  return url
}
type Props = {
  e: Editor
  refresh: () => void
  scale: number
  zoom: (v: number) => void
  layers: boolean
  grid: boolean
  rulers: boolean
  position: (p?: Point) => void
  warn: (s: string) => void
  bg: () => void
}
function Layers({ e, refresh, bg }: Pick<Props, 'e' | 'refresh' | 'bg'>) {
  const [opacity, setOpacity] = useState<number>()
  const act = (action: string, i: number) => () => {
    e.layerAction(action, i)
    refresh()
  }
  return (
    <aside className="panel">
      <button title="Add layer" onClick={act('add', e.pos)}>
        <AddCircleRegular />
      </button>
      <div className="stack">
        {e.doc.layers
          .map((l, i) => (
            <div className="thumb" key={i} data-active={i === e.pos}>
              <button className="preview" title={l.name} onClick={act('select', i)}>
                <img
                  className="checker"
                  src={thumbnail(l.image)}
                  style={{ opacity: l.visible ? l.opacity : 0.25 }}
                />
              </button>
              <div className="layerActions">
                <button title={l.visible ? 'Hide layer' : 'Show layer'} onClick={act('hide', i)}>
                  {l.visible ? <EyeRegular /> : <EyeOffRegular />}
                </button>
                <Menu
                  trigger={
                    <button title="Layer options">
                      <MoreHorizontalRegular />
                    </button>
                  }
                >
                  <Item
                    icon={<ArrowUpRegular />}
                    off={i === e.doc.layers.length - 1}
                    run={act('up', i)}
                  >
                    Move up
                  </Item>
                  <Item icon={<ArrowDownRegular />} off={!i} run={act('down', i)}>
                    Move down
                  </Item>
                  <Item icon={<CopyRegular />} run={act('duplicate', i)}>
                    Duplicate layer
                  </Item>
                  <Item off={!i} run={act('merge', i)}>
                    Merge down
                  </Item>
                  <Sep />
                  <Item icon={<DeleteRegular />} run={act('delete', i)}>
                    Delete layer
                  </Item>
                </Menu>
              </div>
            </div>
          ))
          .reverse()}
      </div>
      <label>
        Opacity {opacity ?? Math.round(e.current.opacity * 100)}%
        <Slider
          aria-label="Layer opacity"
          value={[opacity ?? e.current.opacity * 100]}
          onValueChange={([v]) => setOpacity(v)}
          onValueCommit={([v]) => {
            e.commit()
            e.layer({ opacity: v / 100 })
            setOpacity(undefined)
            refresh()
          }}
        />
      </label>
      <div className="backdrop">
        <button className="checker" title="Background color" onClick={bg}>
          <i style={{ backgroundColor: e.doc.showBg ? e.doc.bg : 'transparent' }} />
        </button>
        <button
          title="Show or hide background"
          onClick={() => {
            e.commit()
            e.change({ showBg: !e.doc.showBg })
            refresh()
          }}
        >
          {e.doc.showBg ? <EyeRegular /> : <EyeOffRegular />}
        </button>
      </div>
    </aside>
  )
}
const directions = ['nw', 'n', 'ne', 'w', 'e', 'sw', 's', 'se']
function handles(kind: string) {
  return directions.map((d, i) => (
    <i
      key={d}
      data-mode={kind}
      data-dir={d}
      style={{
        left: [0, 50, 100, 0, 100, 0, 50, 100][i] + '%',
        top: [0, 0, 0, 50, 50, 100, 100, 100][i] + '%',
        cursor: d + '-resize',
      }}
    />
  ))
}
function resize(b: Box, d: string, dx: number, dy: number) {
  const w = clamp(b.w + (d.includes('w') ? -dx : d.includes('e') ? dx : 0), 1, 16384)
  const h = clamp(b.h + (d.includes('n') ? -dy : d.includes('s') ? dy : 0), 1, 16384)
  return {
    w,
    h,
    x: b.x + (d.includes('w') ? b.w - w : 0),
    y: b.y + (d.includes('n') ? b.h - h : 0),
  }
}
type Drag = {
  start: Point
  last: Point
  dir: string
  mode: string
  original: Box
  reverse: boolean
  points: Point[]
  control?: number
}
function Ruler({
  size,
  scale,
  vertical = false,
}: {
  size: number
  scale: number
  vertical?: boolean
}) {
  const step = scale < 0.25 ? 500 : scale < 0.75 ? 200 : scale < 2 ? 100 : scale < 5 ? 50 : 10
  return (
    <div
      className={'ruler ' + (vertical ? 'vertical' : '')}
      style={{ width: size * scale, backgroundSize: (step * scale) / 10 + 'px 5px' }}
    >
      {Array.from({ length: Math.ceil(size / step) }, (_, i) => (
        <span key={i} style={{ width: step * scale }}>
          {i * step}
        </span>
      ))}
    </div>
  )
}
export function Stage({
  e,
  refresh,
  scale,
  zoom,
  layers,
  grid,
  rulers,
  position,
  warn,
  bg,
}: Props) {
  const drag = useRef<Drag | null>(null),
    area = useRef<HTMLDivElement>(null),
    cursor = useRef<HTMLDivElement>(null)
  const [bounds, setBounds] = useState<Box>()
  const [lasso, setLasso] = useState<Point[]>()
  const attach = useCallback(
    (canvas: HTMLCanvasElement | null) => {
      e.output = canvas ?? undefined
      e.render()
    },
    [e],
  )
  const css = (b: Box) => ({
    left: b.x * scale,
    top: b.y * scale,
    width: b.w * scale,
    height: b.h * scale,
  })
  const point = (ev: PE) => {
    const b = e.output!.getBoundingClientRect()
    return {
      x: Math.floor((ev.clientX - b.left) / scale),
      y: Math.floor((ev.clientY - b.top) / scale),
    }
  }
  useLayoutEffect(() => {
    const el = area.current!
    const wheel = (ev: WheelEvent) => {
      if (!ev.ctrlKey) return
      ev.preventDefault()
      const p = e.output!.getBoundingClientRect(),
        v = clamp(scale * (ev.deltaY < 0 ? 1.2 : 1 / 1.2), 0.1, 32)
      zoom(v)
      requestAnimationFrame(() => {
        const q = e.output!.getBoundingClientRect()
        el.scrollBy(
          q.left + ((ev.clientX - p.left) * v) / scale - ev.clientX,
          q.top + ((ev.clientY - p.top) * v) / scale - ev.clientY,
        )
      })
    }
    el.addEventListener('wheel', wheel, { passive: false })
    return () => el.removeEventListener('wheel', wheel)
  }, [e, scale, zoom])
  function start(ev: PE<HTMLDivElement>) {
    if (!ev.isPrimary || ev.button === 1) return
    const target = ev.target as HTMLElement
    if (target.tagName === 'TEXTAREA') return
    ev.preventDefault()
    const p = point(ev),
      dir = target.dataset.dir || '',
      reverse = ev.button === 2
    const mode = target.dataset.mode || e.tool
    if (mode === 'text' && e.text) {
      e.commit()
      refresh()
      return
    }
    if (mode === 'zoom') {
      zoom(reverse ? scale / 2 : scale * 2)
      return
    }
    if (!e.current.visible && !['canvas', 'picker'].includes(mode)) {
      warn('Show the selected layer before drawing.')
      return
    }
    const original =
      mode === 'figure'
        ? rect(e.figure!.a, e.figure!.b)
        : mode === 'canvas'
          ? whole(e.image)
          : { ...(e.selection || e.text || whole(e.image)) }
    const d: Drag = { start: p, last: p, mode, dir, original, reverse, points: [p] }
    if (
      mode === 'shape' &&
      e.figure &&
      ((e.shape === 1 && e.figure.controls.length < 2) || e.shape === 5)
    ) {
      if (e.shape === 5) {
        const { a, b, controls } = e.figure
        if (Math.hypot(p.x - a.x, p.y - a.y) * scale < 7) {
          e.commit()
          refresh()
          return
        }
        controls.push(b)
        e.figure.b = p
      } else d.control = e.figure.controls.push(p) - 1
      e.drawFigure()
    } else if (mode !== 'move' && mode !== 'textBox' && mode !== 'figure') {
      e.commit()
      if (mode === 'picker' || mode === 'fill') {
        e.point(p, reverse)
        refresh()
        return
      }
      if (mode === 'shape') e.figure = { a: p, b: p, controls: [], reverse }
      if (['brush', 'eraser', 'pencil'].includes(mode)) e.line(p, p, reverse)
    }
    ev.currentTarget.setPointerCapture(ev.pointerId)
    drag.current = d
    refresh()
  }
  function move(ev: PE<HTMLDivElement>) {
    const p = point(ev),
      d = drag.current
    position(p.x >= 0 && p.y >= 0 && p.x < e.w && p.y < e.h ? p : undefined)
    if (cursor.current)
      Object.assign(cursor.current.style, {
        display: 'block',
        left: (p.x + 0.5) * scale + 'px',
        top: (p.y + 0.5) * scale + 'px',
      })
    if (!d) return
    const { start: a, last, mode, dir, original, reverse } = d
    const dx = p.x - a.x,
      dy = p.y - a.y
    if (mode === 'canvas' || mode === 'move' || mode === 'textBox' || mode === 'figure') {
      const next = dir
        ? resize(original, dir, dx, dy)
        : { ...original, x: original.x + dx, y: original.y + dy }
      if (!valid(next.w, next.h)) return
      if (mode === 'canvas') setBounds(next)
      else if (mode === 'figure' && e.figure) {
        e.figure.a = { x: next.x, y: next.y }
        e.figure.b = { x: next.x + next.w, y: next.y + next.h }
        e.drawFigure()
      } else if (mode === 'textBox') Object.assign(e.text!, next)
      else {
        if (!e.selection!.pixels) e.extract(true)
        Object.assign(e.selection!, { x: next.x, y: next.y, w: next.w, h: next.h })
        e.float()
      }
    } else if (mode === 'select' || mode === 'lasso' || mode === 'text') {
      p.x = clamp(p.x, 0, e.w)
      p.y = clamp(p.y, 0, e.h)
      if (mode === 'lasso') {
        d.points.push(p)
        setLasso([...d.points])
      } else setBounds(rect(a, p))
    } else if (mode === 'shape' && e.figure) {
      if (ev.shiftKey) {
        if (e.shape < 2) {
          const angle = (Math.round((Math.atan2(dy, dx) * 4) / Math.PI) * Math.PI) / 4
          p.x = a.x + Math.round(Math.cos(angle) * Math.hypot(dx, dy))
          p.y = a.y + Math.round(Math.sin(angle) * Math.hypot(dx, dy))
        } else {
          const n = Math.max(Math.abs(dx), Math.abs(dy))
          p.x = a.x + (dx < 0 ? -n : n)
          p.y = a.y + (dy < 0 ? -n : n)
        }
      }
      if (d.control !== undefined) e.figure.controls[d.control] = p
      else e.figure.b = p
      e.drawFigure()
    } else if (['brush', 'eraser', 'pencil'].includes(mode)) e.line(last, p, reverse)
    d.last = p
    if (mode === 'move' || mode === 'textBox' || mode === 'figure') refresh()
  }
  function end(ev: PE<HTMLDivElement>) {
    const d = drag.current
    if (!d) return
    if (ev.type === 'pointercancel') {
      if (d.mode !== 'canvas') {
        e.cancel()
        e.render()
      }
      setBounds(undefined)
      setLasso(undefined)
      drag.current = null
      refresh()
      return
    }
    if (ev.type === 'pointerup' && (point(ev).x !== d.last.x || point(ev).y !== d.last.y)) move(ev)
    const { mode, points, start: a, last: b } = d
    const box = rect(a, b)
    if (mode === 'shape' && e.figure && e.figure.a === e.figure.b && e.shape !== 5) e.cancel()
    if (mode === 'select' && box.w && box.h) e.selection = box
    if (mode === 'lasso' && points.length > 2) {
      const x = points.map((p) => p.x),
        y = points.map((p) => p.y)
      const r = rect(
        { x: Math.min(...x), y: Math.min(...y) },
        { x: Math.max(...x), y: Math.max(...y) },
      )
      if (r.w && r.h) e.selection = { ...r, points }
    }
    if (mode === 'text') {
      const w = Math.min(e.w, box.w > 10 ? box.w : 220),
        h = Math.min(e.h, Math.max(Math.ceil(e.font.size * 1.5), box.h))
      e.text = { x: Math.min(e.w - w, box.x), y: Math.min(e.h - h, box.y), w, h, value: '' }
    }
    if (mode === 'canvas' && (box.w || box.h))
      e.crop(resize(d.original, d.dir, b.x - a.x, b.y - a.y))
    if (['brush', 'eraser', 'pencil'].includes(mode)) e.commit()
    setBounds(undefined)
    setLasso(undefined)
    drag.current = null
    refresh()
  }
  const t = e.text,
    f = e.font,
    s = e.selection,
    points = lasso || s?.points
  const figure = e.figure && e.shape > 1 && e.shape !== 5 ? rect(e.figure.a, e.figure.b) : null
  const brush = ['brush', 'pencil', 'eraser'].includes(e.tool)
  const pointer =
    e.tool === 'text'
      ? 'text'
      : e.tool === 'zoom'
        ? 'zoom-in'
        : brush && e.size * scale > 5
          ? 'none'
          : 'crosshair'
  return (
    <main>
      <div
        className="workspace"
        ref={area}
        onPointerDown={(ev) => {
          if ((ev.target as HTMLElement).classList.contains('mat')) {
            e.commit()
            refresh()
          }
        }}
      >
        <div
          className="mat"
          style={{ paddingInline: layers ? 132 : 32, paddingTop: e.tool === 'text' ? 72 : 32 }}
        >
          <div
            className="paper checker"
            style={{ width: e.w * scale, height: e.h * scale, cursor: pointer }}
            onPointerDown={start}
            onPointerMove={move}
            onPointerUp={end}
            onPointerCancel={end}
            onPointerLeave={() => {
              position()
              if (cursor.current) cursor.current.style.display = 'none'
            }}
            onContextMenu={(ev) => ev.preventDefault()}
            onDoubleClick={() => {
              if (e.figure && e.shape === 5) {
                e.commit()
                refresh()
              }
            }}
          >
            <canvas ref={attach} style={{ imageRendering: scale > 1 ? 'pixelated' : 'auto' }} />
            {grid && (
              <div
                className="gridlines"
                style={{
                  backgroundSize:
                    Math.max(scale, scale * Math.ceil(6 / scale)) +
                    'px ' +
                    Math.max(scale, scale * Math.ceil(6 / scale)) +
                    'px',
                }}
              />
            )}
            {rulers && (
              <>
                <Ruler size={e.w} scale={scale} />
                <Ruler size={e.h} scale={scale} vertical />
              </>
            )}
            {!s && !t && !figure && handles('canvas')}
            {figure && !!figure.w && !!figure.h && (
              <div className="outlineBox move" data-mode="figure" style={css(figure)}>
                {handles('figure')}
              </div>
            )}
            {s?.excluded && !points && <div className="outlineBox" style={css(s.excluded)} />}
            {bounds && <div className="outlineBox" style={css(bounds)} />}
            {points && (
              <svg className="lasso">
                <polygon points={points.map((p) => p.x * scale + ',' + p.y * scale).join(' ')} />
              </svg>
            )}
            {s && (
              <div className="outlineBox move" data-mode="move" style={css(s)}>
                {handles('move')}
              </div>
            )}
            {t && (
              <div className="outlineBox move" data-mode="textBox" style={css(t)}>
                {handles('textBox')}
                <div className="textBorder" data-mode="textBox" />
                <textarea
                  autoFocus
                  spellCheck={false}
                  aria-label="Enter text"
                  value={t.value}
                  style={{
                    fontSize: f.size * scale,
                    fontFamily: '"' + f.family + '","Noto Sans JP Variable",sans-serif',
                    fontWeight: f.bold ? 'bold' : 'normal',
                    fontStyle: f.italic ? 'italic' : 'normal',
                    textDecoration:
                      (f.under ? 'underline ' : '') + (f.strike ? 'line-through' : ''),
                    textAlign: f.align as CSSProperties['textAlign'],
                    color: e.colors[0],
                    background: f.background ? e.colors[1] : 'transparent',
                  }}
                  onChange={(ev) => {
                    t.value = ev.target.value
                    t.h = Math.max(t.h, Math.ceil(ev.target.scrollHeight / scale))
                    refresh()
                  }}
                />
              </div>
            )}
            {brush && (
              <div
                ref={cursor}
                className="cursor"
                style={{
                  width: e.size * scale,
                  height: e.size * scale,
                  borderRadius: e.tool === 'eraser' ? 0 : '100%',
                }}
              />
            )}
          </div>
        </div>
      </div>
      <SizeSlider e={e} refresh={refresh} />
      {e.tool === 'text' && <TextTools e={e} refresh={refresh} />}
      {layers && <Layers e={e} refresh={refresh} bg={bg} />}
    </main>
  )
}
