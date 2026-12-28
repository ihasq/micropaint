import { useState } from 'react'
import { LinkRegular, LinkDismissRegular } from '@fluentui/react-icons'
import { type Editor, stretch, valid, whole } from './editor'
import { clamp } from './draw'
import { Modal } from './controls'
type Props = { e: Editor; close: () => void }
export function Resize({ e, close, properties }: { properties: boolean } & Props) {
  const original = properties ? whole(e.image) : e.selection || whole(e.image)
  const [percent, unit] = useState(!properties),
    [lock, toggle] = useState(!properties)
  const [dims, set] = useState([properties ? e.w : 100, properties ? e.h : 100, 0, 0])
  const [error, warn] = useState('')
  function field(i: number) {
    return (
      <label>
        {i % 2 ? 'Vertical' : 'Horizontal'}
        {i >= 2 ? ' (degrees)' : ''}
        <input
          type="number"
          required
          min={i >= 2 ? -89 : 1}
          max={i >= 2 ? 89 : 16384}
          value={dims[i] || (i < 2 ? '' : 0)}
          onChange={(ev) => {
            const v = +ev.target.value,
              next = [...dims]
            next[i] = v
            const ratio = percent ? 1 : original.w / original.h
            if (lock && i < 2) next[1 - i] = Math.max(1, Math.round(i ? v * ratio : v / ratio))
            set(next)
          }}
        />
      </label>
    )
  }
  return (
    <Modal
      title={properties ? 'Image properties' : 'Resize and skew'}
      close={close}
      submit={() => {
        const w = percent ? Math.max(1, Math.round((original.w * dims[0]) / 100)) : dims[0],
          h = percent ? Math.max(1, Math.round((original.h * dims[1]) / 100)) : dims[1]
        if (!valid(w, h)) {
          warn('The image dimensions are too large.')
          return
        }
        try {
          if (properties) e.crop({ x: 0, y: 0, w, h })
          else e.mapImages((image) => stretch(image, w, h, dims[2], dims[3]))
          close()
        } catch {
          warn('The image dimensions are too large.')
        }
      }}
    >
      {properties ? (
        <p>
          {e.name}　 {e.w} × {e.h} px
        </p>
      ) : (
        <>
          <strong>Resize</strong>
          <div className="row">
            {['Percentage', 'Pixels'].map((v, i) => (
              <label key={v}>
                <input
                  type="radio"
                  checked={percent === !i}
                  onChange={() => {
                    unit(!i)
                    set([i ? original.w : 100, i ? original.h : 100, 0, 0])
                  }}
                />
                {v}
              </label>
            ))}
          </div>
        </>
      )}
      <div className="row">
        {field(0)}
        <button
          type="button"
          title="Maintain aspect ratio"
          data-active={lock}
          onClick={() => toggle(!lock)}
        >
          {lock ? <LinkRegular /> : <LinkDismissRegular />}
        </button>
        {field(1)}
      </div>
      {!properties && (
        <>
          <strong>Skew</strong>
          <div className="row">
            {field(2)}
            {field(3)}
          </div>
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </Modal>
  )
}
export function ColorDialog({
  start,
  close,
  save,
}: {
  start: string
  close: () => void
  save: (color: string) => void
}) {
  const [color, set] = useState(start)
  const [hex, input] = useState(start)
  function update(v: string) {
    set(v)
    input(v)
  }
  return (
    <Modal title="Edit colors" close={close} submit={() => save(color)}>
      <div className="row">
        <input
          type="color"
          aria-label="Colors"
          value={color}
          onChange={(ev) => update(ev.target.value)}
        />
        <label>
          Hex
          <input
            value={hex}
            pattern="#?[a-fA-F0-9]{6}"
            required
            onChange={(ev) => {
              const v = ev.target.value
              input(v)
              if (/^#?[a-fA-F0-9]{6}$/.test(v)) set('#' + v.replace('#', ''))
            }}
          />
        </label>
      </div>
      <div className="row">
        {['Red', 'Green', 'Blue'].map((name, i) => (
          <label key={name}>
            {name}
            <input
              type="number"
              min={0}
              max={255}
              value={parseInt(color.slice(i * 2 + 1, i * 2 + 3), 16)}
              onChange={(ev) =>
                update(
                  color.slice(0, 1 + i * 2) +
                    clamp(+ev.target.value, 0, 255).toString(16).padStart(2, '0') +
                    color.slice(3 + i * 2),
                )
              }
            />
          </label>
        ))}
      </div>
    </Modal>
  )
}
