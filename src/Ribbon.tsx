import { useState, type ReactNode } from 'react'
import {
  CropRegular,
  ResizeImageRegular,
  ArrowRotateClockwiseRegular,
  FlipHorizontalRegular,
  FlipVerticalRegular,
  LayerRegular,
  ZoomInRegular,
  LassoRegular,
  SquareHintRegular,
  EditRegular,
  PaintBucketRegular,
  LineThicknessRegular,
  ArrowRotateCounterclockwiseRegular,
  PersonSubtractRegular,
  PaintBrushColor,
  TextBoldRegular,
  TextItalicRegular,
  TextUnderlineRegular,
  TextStrikethroughRegular,
  TextAlignLeftRegular,
  TextAlignCenterRegular,
  TextAlignRightRegular,
} from '@fluentui/react-icons'
import { brushes, shapes, paths, finishes, clamp } from './draw'
import { type Editor, type Tool, transform } from './editor'
import { Menu, Item, Sep, down } from './controls'
import { Slider } from '@/components/ui/slider'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
const palette =
  '000000 808080 880015 ed1c24 ff7f27 fff200 22b14c 00a2e8 3f48cc a349a4 ffffff c3c3c3 b97a57 ffaec9 ffc90e efe4b0 b5e61d 99d9ea 7092be c8bfe7'
    .split(' ')
    .map((h) => '#' + h)
const names =
  'Black|Gray|Dark red|Red|Orange|Yellow|Green|Turquoise|Indigo|Purple|White|Light gray|Brown|Pink|Gold|Light yellow|Lime|Light blue|Blue-gray|Lavender'.split(
    '|',
  )
const painted = [
  <>
    <path d="M4 15 16 3Q18 1 21 4Q23 6 21 8L9 20 2 22Z" fill="#ffcf67" />
    <path d="m14 5 5 5 2-2Q23 6 21 4Q18 1 16 3Z" fill="#eee" />
    <path d="m4 15 5 5-7 2Z" fill="white" />
  </>,
  <>
    <path d="m4 2 9 9M2 12l9-9 8 8-9 10Z" fill="#fcfcfc" />
    <path fill="#51acfe" d="m4 14 9-9 3 3-9 9Z" />
    <path fill="#f24631" d="M20 14q-6 8 0 8t0-8Z" />
  </>,
  <text x="1" y="21" stroke="none" fill="currentColor" fontFamily="Georgia,serif" fontSize="26">
    A
  </text>,
  <>
    <path fill="#ff9c9f" d="m2 15 12-12 8 8-10 10H8Z" />
    <path d="m2 15 5-5 8 8-3 3H8Z" fill="#fff" />
    <path d="M8 21h12" />
  </>,
  <>
    <path fill="#f5faff" d="m3 18 10-10 3 3-10 10-4 1Z" />
    <path fill="#126fc4" stroke="#126fc4" d="m11 6 7 7 1-1-2-2 4-4q3-6-3-4l-4 4-2-1Z" />
  </>,
  <ZoomInRegular />,
  <>
    <path d="M5 2h14l-1 10q-1 7-6 10-5-3-6-10Z" fill="#92999f" />
    <path d="M5 2h14l-.6 7H5.6Z" fill="#fafafa" />
    <path d="m6 6h12M9 9l1 6m2-6v4m3-4v6" />
  </>,
]
function icon(i: number) {
  return i === 5 ? (
    painted[i]
  ) : (
    <svg
      viewBox="0 0 24 24"
      className="painted"
      stroke="currentColor"
      fill="none"
      strokeWidth="1.35"
      strokeLinejoin="round"
      strokeLinecap="round"
    >
      {painted[i]}
    </svg>
  )
}
function Group({
  title,
  children,
  cls = '',
}: {
  title: string
  children: ReactNode
  cls?: string
}) {
  return (
    <section className={cls}>
      <div className="group">{children}</div>
      <span>{title}</span>
    </section>
  )
}
function Sample({ n }: { n: number }) {
  return (
    <svg className="sample" viewBox="0 0 76 24">
      <path
        fill="none"
        stroke="currentColor"
        strokeLinecap={n === 2 ? 'square' : 'round'}
        opacity={[1, 1, 1, 0.4, 0.94, 0.7, 0.5, 0.6, 0.35][n]}
        strokeWidth={[5, 3, 6, 8, 9, 6, 10, 3, 8][n]}
        d="M5 14C23 -6 45 32 71 8"
        strokeDasharray={n === 3 ? '1 2' : undefined}
      />
    </svg>
  )
}
type Props = {
  e: Editor
  refresh: () => void
  layers: boolean
  toggleLayers: () => void
  resize: () => void
  editColor: (index: number) => void
  custom: string[]
}
export function Ribbon({ e, refresh, layers, toggleLayers, resize, editColor, custom }: Props) {
  const run = (fn: () => void) => () => {
    fn()
    refresh()
  }
  const choose = (t: Tool) => run(() => e.choose(t))
  const selecting = e.tool === 'select' || e.tool === 'lasso',
    shape = e.tool === 'shape'
  const rotate = (kind: string) => run(() => e.mapImages((image) => transform(image, kind)))
  function color(value: string, index = e.primary) {
    e.colors[index] = value
    e.drawFigure()
    refresh()
  }
  function finish(fill: boolean) {
    const key = fill ? 'inside' : 'outline'
    return (
      <Menu
        trigger={
          <button
            disabled={!shape || (fill && e.shape < 2)}
            title={fill ? 'Shape fill' : 'Outline'}
          >
            {fill ? <PaintBucketRegular /> : <EditRegular />}
            {down}
          </button>
        }
      >
        {finishes.map((f, i) => (
          <Item
            key={f}
            checked={e[key] === i}
            run={run(() => {
              e[key] = i
              if (!e.inside && !e.outline) e[fill ? 'outline' : 'inside'] = 1
              e.drawFigure()
            })}
          >
            {i > 1 ? f : i ? 'Solid color' : fill ? 'No fill' : 'No outline'}
            {i > 1 && <Sample n={brushes.indexOf(f)} />}
          </Item>
        ))}
      </Menu>
    )
  }
  return (
    <div className="ribbon">
      <Group title="Selection" cls="selectGroup">
        <div className="split" data-active={selecting}>
          <button title="Select" onClick={choose(e.tool === 'lasso' ? 'lasso' : 'select')}>
            {e.tool === 'lasso' ? <LassoRegular /> : <i className="marquee" />}
          </button>
          <Menu trigger={<button title="Selection options">{down}</button>}>
            <Item icon={<SquareHintRegular />} run={choose('select')}>
              Rectangle
            </Item>
            <Item icon={<LassoRegular />} run={choose('lasso')}>
              Free-form
            </Item>
            <Sep />
            <Item run={run(() => e.selectAll())} keys="Ctrl+A">
              Select all
            </Item>
            <Item off={!e.selection} run={run(() => e.invertSelection())} keys="Ctrl+Shift+I">
              Invert selection
            </Item>
            <Item off={!e.selection} run={run(() => e.deleteSelection())} keys="Del">
              Delete
            </Item>
            <Sep />
            <Item checked={e.transparent} run={run(() => (e.transparent = !e.transparent))}>
              Transparent selection
            </Item>
          </Menu>
        </div>
      </Group>
      <Group title="Image" cls="images">
        <div className="two">
          <button
            disabled={!e.selection}
            title="Crop (Ctrl+Shift+X)"
            onClick={run(() => e.crop(e.selection!))}
          >
            <CropRegular />
          </button>
          <button title="Remove background (solid color)" onClick={run(() => e.effect('remove'))}>
            <i className="cutout">
              <PersonSubtractRegular />
            </i>
          </button>
        </div>
        <div className="two">
          <Menu
            trigger={
              <button title="Rotate">
                <ArrowRotateClockwiseRegular className="blue" />
                {down}
              </button>
            }
          >
            <Item icon={<ArrowRotateClockwiseRegular />} run={rotate('right')}>
              Rotate right 90°
            </Item>
            <Item icon={<ArrowRotateCounterclockwiseRegular />} run={rotate('left')}>
              Rotate left 90°
            </Item>
            <Item run={rotate('180')}>Rotate 180°</Item>
          </Menu>
          <Menu
            trigger={
              <button title="Flip">
                <FlipVerticalRegular className="blue" />
                {down}
              </button>
            }
          >
            <Item icon={<FlipVerticalRegular />} run={rotate('vertical')}>
              Flip vertical
            </Item>
            <Item icon={<FlipHorizontalRegular />} run={rotate('horizontal')}>
              Flip horizontal
            </Item>
          </Menu>
        </div>
        <button title="Resize and skew (Ctrl+W)" onClick={resize}>
          <ResizeImageRegular className="large blue" />
        </button>
      </Group>
      <Group title="Tools" cls="tools">
        {(['pencil', 'fill', 'text', 'eraser', 'picker', 'zoom'] as Tool[]).map((tool, i) => (
          <button
            key={tool}
            data-active={e.tool === tool}
            title={['Pencil', 'Fill', 'Text', 'Eraser', 'Color picker', 'Magnifier'][i]}
            onClick={choose(tool)}
          >
            {icon(i)}
          </button>
        ))}
      </Group>
      <Group title="Brushes" cls="brushes">
        <div className="split" data-active={e.tool === 'brush'}>
          <button onClick={choose('brush')} title={brushes[e.brush]}>
            {icon(6)}
          </button>
          <Menu trigger={<button title="Brushes">{down}</button>}>
            {brushes.map((b, i) => (
              <Item
                key={b}
                checked={e.brush === i}
                run={run(() => {
                  e.choose('brush')
                  e.brush = i
                  e.size = [4, 6, 6, 12, 8, 6, 12, 3, 10][i]
                })}
              >
                {b}
                <Sample n={i} />
              </Item>
            ))}
          </Menu>
        </div>
      </Group>
      <Group title="Shapes" cls="shapes">
        <div className="gallery">
          {shapes.map((name, i) => (
            <button
              title={name}
              key={name}
              data-active={shape && e.shape === i}
              onClick={run(() => {
                e.choose('shape')
                e.shape = i
              })}
            >
              <svg viewBox="-10 -10 120 120">
                <path
                  d={paths[i]}
                  strokeWidth="8"
                  fill="none"
                  stroke="currentColor"
                  strokeLinejoin="round"
                />
              </svg>
            </button>
          ))}
        </div>
        <div className="two">
          {finish(false)}
          {finish(true)}
        </div>
        <Menu
          trigger={
            <button className="weight" title="Size" disabled={!shape}>
              <LineThicknessRegular />
              {down}
            </button>
          }
        >
          {[1, 3, 5, 8, 12, 16].map((n) => (
            <Item
              key={n}
              checked={e.size === n}
              run={run(() => {
                e.size = n
                e.drawFigure()
              })}
            >
              {n} px <i style={{ width: 94, height: n, background: 'currentColor' }} />
            </Item>
          ))}
        </Menu>
      </Group>
      <Group title="Colors" cls="colors">
        <div className="current">
          {e.colors.map((c, i) => (
            <button
              key={i}
              title={'Color ' + (i + 1)}
              style={{ backgroundColor: c }}
              data-primary={e.primary === i}
              onClick={run(() => (e.primary = i))}
              onDoubleClick={() => editColor(i)}
            />
          ))}
        </div>
        <div className="swatches">
          {[...palette, ...custom].map((c, i) => (
            <button
              key={i}
              title={names[i] || c || 'Custom color'}
              style={{ backgroundColor: c }}
              onClick={() => (c ? color(c) : editColor(e.primary))}
              onContextMenu={(ev) => {
                ev.preventDefault()
                if (c) color(c, 1)
              }}
            />
          ))}
        </div>
        <button title="Edit colors" onClick={() => editColor(e.primary)}>
          <i className="wheel">
            <b>＋</b>
          </i>
        </button>
      </Group>
      <Group title="Effects" cls="effects">
        <Menu
          trigger={
            <button title="Image effects">
              <PaintBrushColor className="large" />
              {down}
            </button>
          }
        >
          {Object.entries({
            'grayscale(1)': 'Grayscale',
            'invert(1)': 'Invert colors',
            'sepia(1)': 'Sepia',
            'blur(4px)': 'Blur',
            'saturate(2)': 'Vivid',
            'contrast(1.5)': 'Increase contrast',
          }).map(([value, label]) => (
            <Item key={value} run={run(() => e.effect(value))}>
              {label}
            </Item>
          ))}
        </Menu>
      </Group>
      <Group title="Layers" cls="layersGroup">
        <button data-active={layers} title="Layers (Ctrl+Shift+L)" onClick={toggleLayers}>
          <LayerRegular className="large" />
        </button>
      </Group>
    </div>
  )
}
export function SizeSlider({ e, refresh }: { e: Editor; refresh: () => void }) {
  const [show, set] = useState(false)
  if (!['brush', 'eraser', 'pencil'].includes(e.tool)) return null
  return (
    <div
      className="sizePanel panel"
      onPointerEnter={() => set(true)}
      onPointerLeave={() => set(false)}
    >
      <Popover>
        <PopoverTrigger asChild>
          <button title="Size and opacity">
            <LineThicknessRegular />
          </button>
        </PopoverTrigger>
        <PopoverContent side="right">
          <label>
            Size (px)
            <input
              type="number"
              min="1"
              max="255"
              value={e.size}
              onChange={(ev) => {
                e.size = clamp(+ev.target.value, 1, 255)
                refresh()
              }}
            />
          </label>
          {e.tool !== 'eraser' && (
            <label>
              Opacity　{Math.round(e.alpha * 100)}%
              <Slider
                min={1}
                value={[e.alpha * 100]}
                onValueChange={([v]) => {
                  e.alpha = v / 100
                  refresh()
                }}
              />
            </label>
          )}
        </PopoverContent>
      </Popover>
      <Slider
        aria-label="Size"
        orientation="vertical"
        min={1}
        max={255}
        value={[e.size]}
        onValueChange={([v]) => {
          e.size = v
          refresh()
        }}
      />
      {show && <output style={{ bottom: 9 + (e.size / 255) * 80 + '%' }}>{e.size} px</output>}
    </div>
  )
}
export function TextTools({ e, refresh }: { e: Editor; refresh: () => void }) {
  const f = e.font
  return (
    <div className="textTools panel">
      <select
        aria-label="Font"
        value={f.family}
        onChange={(ev) => {
          f.family = ev.target.value
          refresh()
        }}
      >
        {[
          'Calibri',
          'Arial',
          'Verdana',
          'Times New Roman',
          'Courier New',
          'Georgia',
          'Meiryo',
          'Yu Gothic',
          'Yu Mincho',
          'Noto Sans JP Variable',
        ].map((s) => (
          <option key={s}>{s}</option>
        ))}
      </select>
      <input
        aria-label="Font size"
        type="number"
        min={1}
        max={512}
        value={f.size}
        onChange={(ev) => {
          f.size = clamp(+ev.target.value, 1, 512)
          refresh()
        }}
      />
      {(['bold', 'italic', 'under', 'strike'] as const).map((k, i) => (
        <button
          key={k}
          data-active={f[k]}
          title={['Bold', 'Italic', 'Underline', 'Strikethrough'][i]}
          onClick={() => {
            f[k] = !f[k]
            refresh()
          }}
        >
          {
            [
              <TextBoldRegular />,
              <TextItalicRegular />,
              <TextUnderlineRegular />,
              <TextStrikethroughRegular />,
            ][i]
          }
        </button>
      ))}
      {(['left', 'center', 'right'] as const).map((k, i) => (
        <button
          key={k}
          data-active={k === f.align}
          title={['Align left', 'Center', 'Align right'][i]}
          onClick={() => {
            f.align = k
            refresh()
          }}
        >
          {[<TextAlignLeftRegular />, <TextAlignCenterRegular />, <TextAlignRightRegular />][i]}
        </button>
      ))}
      <label>
        <input
          type="checkbox"
          checked={f.background}
          onChange={() => {
            f.background = !f.background
            refresh()
          }}
        />
        Background fill
      </label>
    </div>
  )
}
