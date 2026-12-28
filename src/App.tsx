import { useState, useRef, useEffect, useReducer } from 'react'
import {
  SaveRegular,
  SaveEditRegular,
  ShareRegular,
  ArrowUndoRegular,
  ArrowRedoRegular,
  SettingsRegular,
  DocumentRegular,
  FolderOpenRegular,
  ImageAddRegular,
  PrintRegular,
  ImageRegular,
  CutRegular,
  CopyRegular,
  ClipboardPasteRegular,
  DeleteRegular,
  CursorRegular,
  SquareHintRegular,
  SquareWidthHeightRegular,
  ZoomInRegular,
  ZoomOutRegular,
  ZoomFitRegular,
  FullScreenMaximizeRegular,
} from '@fluentui/react-icons'
import { Editor, sheet } from './editor'
import { bitmap, clamp, type Point } from './draw'
import { Ribbon } from './Ribbon'
import { Stage } from './Stage'
import { Menu, Item, Sep, down, Modal } from './controls'
import { Button } from '@/components/ui/button'
import { Slider } from '@/components/ui/slider'
import { ColorDialog, Resize } from './Dialogs'
import { blob, decode, read, save, formats, stem, type Format } from './files'
import {
  droppedFileHandle,
  fileFormat,
  fileFromHandle,
  isFileOperationCancelled,
  pickOpenFile,
  pickSaveFile,
} from './file-system'
import {
  readClipboard,
  readClipboardEvent,
  writeClipboardImage,
  type ClipboardContent,
} from './clipboard'

function blank() {
  const w = Math.max(
    240,
    Math.min(
      1152,
      Math.floor((window.innerWidth - 110) / 16) * 16,
      Math.floor((window.innerWidth * 0.76) / 16) * 16,
    ),
  )
  const h = Math.max(128, Math.min((w * 10) / 16, Math.floor((window.innerHeight - 258) / 8) * 8))
  return bitmap(w, h)
}
const steps = [0.1, 0.125, 0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 3, 4, 5, 6, 8, 10, 12, 16, 24, 32]
function App() {
  const [e] = useState(() => {
    const image = blank()
    return new Editor(image.width, image.height)
  })
  const [, refresh] = useReducer((n) => n + 1, 0)
  const [layers, toggle] = useState(false),
    [scale, setScale] = useState(1)
  const [rulers, setRulers] = useState(false),
    [grid, setGrid] = useState(false),
    [status, setStatus] = useState(true)
  const [dialog, show] = useState('')
  const [message, notify] = useState('')
  const fileBusy = useRef(false)
  const fileBinding = useRef<{ handle: FileSystemFileHandle; format?: Format } | undefined>(
    undefined,
  )
  const [theme, setTheme] = useState(() => {
    try {
      return localStorage.getItem('theme') || 'light'
    } catch {
      return 'light'
    }
  })
  const [recent, setRecent] = useState<FileSystemFileHandle[]>([])
  const [custom, setCustom] = useState<string[]>(Array(10).fill(''))
  const [slot, setSlot] = useState(0)
  const coordinate = useRef<HTMLSpanElement>(null)
  const next = useRef<(() => void) | null>(null)
  const timer = useRef<number>(0)
  function warn(text: string) {
    notify(text)
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => notify(''), 3500)
  }
  const run = (fn: () => void) => () => {
    fn()
    refresh()
  }
  const close = () => {
    show('')
    next.current = null
    refresh()
  }
  const toggleLayers = () => toggle((v) => !v)
  function zoom(v: number) {
    setScale(clamp(v, 0.1, 32))
  }
  function zoomStep(increase: boolean) {
    zoom(
      (increase
        ? steps.find((v) => v > scale + 0.0001)
        : steps.findLast((v) => v < scale - 0.0001)) ?? scale,
    )
  }
  function fit() {
    const el = document.querySelector('.workspace')!
    zoom(Math.min((el.clientWidth - (layers ? 264 : 106)) / e.w, (el.clientHeight - 65) / e.h))
  }
  function reset() {
    const image = blank()
    e.replace(sheet(image), 'Untitled')
    fileBinding.current = undefined
    zoom(1)
    refresh()
  }
  function confirm(fn: () => void) {
    if (!e.dirty) {
      fn()
      return
    }
    next.current = fn
    show('confirm')
  }
  async function fileOperation(action: () => Promise<void>) {
    if (fileBusy.current) {
      warn('A file operation is in progress. Please wait until it finishes.')
      return false
    }
    fileBusy.current = true
    try {
      await action()
      return true
    } catch (error) {
      if (!isFileOperationCancelled(error)) {
        warn(error instanceof Error ? error.message : 'Unable to complete the file operation.')
      }
      return false
    } finally {
      fileBusy.current = false
      refresh()
    }
  }
  async function remember(handle: FileSystemFileHandle) {
    const same = await Promise.all(
      recent.map((entry) => entry.isSameEntry(handle).catch(() => false)),
    )
    setRecent([handle, ...recent.filter((_, i) => !same[i])].slice(0, 8))
  }
  function newFile() {
    if (fileBusy.current) warn('A file operation is in progress. Please wait until it finishes.')
    else confirm(reset)
  }
  function open(mode: string) {
    void fileOperation(async () => {
      const [handle] = await pickOpenFile(mode === 'import')
      await load(handle, mode === 'import')
    })
  }
  async function load(handle: FileSystemFileHandle, importing: boolean) {
    const file = await fileFromHandle(handle)
    if (importing) e.paste(await decode(file))
    else {
      let doc = await read(file)
      await remember(handle)
      const replace = () => {
        e.replace(doc, file.name)
        fileBinding.current = { handle, format: fileFormat(file.name) }
        zoom(1)
        refresh()
        if (doc.layers.length > 1) toggle(true)
      }
      if (e.dirty) {
        confirm(() => {
          void fileOperation(async () => {
            // Saving the current document may have changed this same file.
            doc = await read(await fileFromHandle(handle))
            replace()
          })
        })
      } else replace()
    }
  }
  function saveAs(fmt: Format) {
    void storeFile(fmt)
  }
  async function storeFile(fmt: Format, existing?: FileSystemFileHandle) {
    let session: object | undefined
    const succeeded = await fileOperation(async () => {
      const handle = existing ?? (await pickSaveFile(e.name, fmt))
      const selectedFormat = fileFormat(handle.name)
      if (!selectedFormat) throw new Error('Use a supported file extension.')
      session = e.session
      await save(e, handle, selectedFormat)
      if (e.session !== session) return
      fileBinding.current = { handle, format: selectedFormat }
      await remember(handle)
    })
    if (!succeeded || session !== e.session) return
    if (next.current && e.dirty) {
      warn('The image changed while saving. Save your latest changes to continue.')
      return
    }
    const action = next.current
    close()
    action?.()
  }
  function quickSave() {
    const binding = fileBinding.current
    if (binding?.format && (e.doc.layers.length === 1 || binding.format === 'mpaint')) {
      void storeFile(binding.format, binding.handle)
    } else saveAs(e.doc.layers.length > 1 ? 'mpaint' : (binding?.format ?? 'png'))
  }
  async function share() {
    e.commit()
    refresh()
    const file = new File([await blob(e.output!)], stem(e.name) + '.png', { type: 'image/png' })
    if (navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file] })
      } catch (err) {
        if ((err as Error).name !== 'AbortError') warn('Unable to share the image.')
      }
    } else show('share')
  }
  async function copy(cut = false) {
    if (!e.selection) return
    const image = e.extract()
    e.clipboard = image
    const writing = writeClipboardImage(image)
    if (cut) e.deleteSelection()
    refresh()
    try {
      await writing
    } catch {
      warn('Unable to write to the system clipboard. Copied within Paint.')
    }
  }
  async function insertClipboard(content: ClipboardContent) {
    try {
      if (content.kind === 'image') e.paste(await decode(content.image))
      else if (content.kind === 'text') e.pasteText(content.text)
      else {
        warn('The clipboard does not contain an image or text to paste.')
        return
      }
      refresh()
    } catch {
      warn('Unable to open the clipboard image. Check its format and dimensions.')
    }
  }
  async function paste() {
    let content: ClipboardContent
    try {
      content = await readClipboard()
    } catch {
      if (e.clipboard) {
        e.paste(e.clipboard)
        refresh()
        warn('Unable to read the system clipboard. Pasted the image copied within Paint.')
      } else warn('Unable to read the clipboard. Allow access or press Ctrl+V to paste.')
      return
    }
    await insertClipboard(content)
  }
  function fullscreen() {
    const op = document.fullscreenElement
      ? document.exitFullscreen()
      : document.documentElement.requestFullscreen?.()
    op?.catch(() => warn('Full screen is unavailable.'))
  }
  const undo = run(() => e.undo()),
    redo = run(() => e.undo(true))
  const resize = () => show('resize')
  const editColor = (i: number) => {
    setSlot(i)
    show('color')
  }
  const crop = run(() => {
    if (e.selection) e.crop(e.selection)
  })
  const print = () => window.print()
  useEffect(() => {
    // Keep the print surface outside React and all menu/dialog portals.
    function cleanup() {
      document.getElementById('print-canvas')?.remove()
    }
    function prepare() {
      cleanup()
      const canvas = e.printImage()
      canvas.id = 'print-canvas'
      document.body.append(canvas)
    }
    window.addEventListener('beforeprint', prepare)
    window.addEventListener('afterprint', cleanup)
    return () => {
      window.removeEventListener('beforeprint', prepare)
      window.removeEventListener('afterprint', cleanup)
      cleanup()
    }
  }, [e])
  const saveMenu = Object.entries(formats).map(([ext, label]) => (
    <Item key={ext} icon={<ImageRegular />} run={() => saveAs(ext as Format)}>
      {label}
    </Item>
  ))
  useEffect(() => {
    document.documentElement.dataset.theme = theme
    try {
      localStorage.setItem('theme', theme)
    } catch {
      /* Storage can be disabled. */
    }
  }, [theme])
  useEffect(() => {
    document.title = (e.dirty ? '*' : '') + e.name + ' - Paint'
    const before = (ev: BeforeUnloadEvent) => {
      if (e.dirty) ev.preventDefault()
    }
    function key(ev: KeyboardEvent) {
      if (dialog || document.querySelector('[role=menu]')) return
      const ctrl = ev.ctrlKey || ev.metaKey,
        k = ev.key.toLowerCase()
      if (ev.target instanceof HTMLTextAreaElement) {
        if (k === 'escape' || (ctrl && k === 'enter')) {
          ev.preventDefault()
          e.commit()
          refresh()
        }
        return
      }
      if (isEditingText(ev.target)) return
      const cmds: Record<string, () => void> = {
        z: ev.shiftKey ? redo : undo,
        y: redo,
        n: newFile,
        o: () => open('open'),
        s: ev.shiftKey ? () => saveAs('png') : quickSave,
        p: print,
        w: resize,
        e: () => show('properties'),
        a: () => e.selectAll(),
        x: crop,
        r: () => setRulers(!rulers),
        g: () => setGrid(!grid),
        i: () => (ev.shiftKey ? e.invertSelection() : e.effect('invert(1)')),
        0: () => zoom(1),
        '+': () => zoomStep(true),
        '=': () => zoomStep(true),
        '-': () => zoomStep(false),
        l: toggleLayers,
      }
      // Native copy/cut/paste events also cover the browser's Edit menu.
      if (ctrl && (k === 'c' || (k === 'x' && !ev.shiftKey) || k === 'v')) return
      if (ctrl && cmds[k]) {
        ev.preventDefault()
        cmds[k]()
        refresh()
        return
      }
      if (ctrl) return
      if (k === 'escape') {
        e.cancel()
        e.render()
      } else if (k === 'enter') e.commit()
      else if (k === 'delete') {
        if (e.figure) {
          e.cancel()
          e.render()
        } else e.deleteSelection()
      } else if (k === 'f11') {
        ev.preventDefault()
        fullscreen()
      } else if (k === 'f12') {
        ev.preventDefault()
        saveAs('png')
      } else if (e.figure && k.startsWith('arrow')) {
        ev.preventDefault()
        const step = ev.shiftKey ? 10 : 1
        for (const p of [e.figure.a, e.figure.b, ...e.figure.controls]) {
          p.x += k === 'arrowright' ? step : k === 'arrowleft' ? -step : 0
          p.y += k === 'arrowdown' ? step : k === 'arrowup' ? -step : 0
        }
        e.drawFigure()
      } else if (e.selection && k.startsWith('arrow')) {
        ev.preventDefault()
        const step = ev.shiftKey ? 10 : 1
        if (!e.selection.pixels) e.extract(true)
        e.selection.x += k === 'arrowright' ? step : k === 'arrowleft' ? -step : 0
        e.selection.y += k === 'arrowdown' ? step : k === 'arrowup' ? -step : 0
        e.float()
      } else return
      refresh()
    }
    function isEditingText(target: EventTarget | null) {
      return (
        target instanceof Element &&
        (target.matches('input, textarea, select') ||
          (target instanceof HTMLElement && target.isContentEditable))
      )
    }
    function onCopy(ev: ClipboardEvent) {
      if (dialog || isEditingText(ev.target) || !e.selection) return
      ev.preventDefault()
      void copy(ev.type === 'cut')
    }
    function onPaste(ev: ClipboardEvent) {
      if (dialog || isEditingText(ev.target)) return
      ev.preventDefault()
      if (ev.clipboardData) void insertClipboard(readClipboardEvent(ev.clipboardData))
      else void paste()
    }
    window.addEventListener('keydown', key)
    window.addEventListener('copy', onCopy)
    window.addEventListener('cut', onCopy)
    window.addEventListener('paste', onPaste)
    window.addEventListener('beforeunload', before)
    return () => {
      window.removeEventListener('keydown', key)
      window.removeEventListener('copy', onCopy)
      window.removeEventListener('cut', onCopy)
      window.removeEventListener('paste', onPaste)
      window.removeEventListener('beforeunload', before)
    }
  })
  const sel = e.selection,
    prop = { e, close }
  return (
    <div
      className="app"
      onDragOver={(ev) => ev.preventDefault()}
      onDrop={(ev) => {
        ev.preventDefault()
        if (!dialog)
          void fileOperation(async () => {
            const handle = await droppedFileHandle(ev.dataTransfer)
            await load(handle, false)
          })
      }}
    >
      <nav>
        <Menu trigger={<button className="menu">File</button>}>
          <Item icon={<DocumentRegular />} keys="Ctrl+N" run={newFile}>
            New
          </Item>
          <Item icon={<FolderOpenRegular />} keys="Ctrl+O" run={() => open('open')}>
            Open
          </Item>
          <Item icon={<ImageAddRegular />} run={() => open('import')}>
            Import to canvas
          </Item>
          {recent.length > 0 && (
            <Item
              icon={<FolderOpenRegular />}
              sub={recent.map((f, index) => (
                <Item
                  key={index}
                  run={() => {
                    void fileOperation(() => load(f, false))
                  }}
                >
                  {f.name}
                </Item>
              ))}
            >
              Recent files
            </Item>
          )}
          <Sep />
          <Item icon={<SaveRegular />} keys="Ctrl+S" run={quickSave}>
            Save
          </Item>
          <Item icon={<SaveEditRegular />} sub={saveMenu}>
            Save as
          </Item>
          <Sep />
          <Item icon={<PrintRegular />} keys="Ctrl+P" run={print}>
            Print
          </Item>
          <Item icon={<ShareRegular />} run={share}>
            Share
          </Item>
          <Sep />
          <Item icon={<ImageRegular />} run={() => show('properties')} keys="Ctrl+E">
            Image properties
          </Item>
        </Menu>
        <Menu trigger={<button className="menu">Edit</button>}>
          <Item
            icon={<ArrowUndoRegular />}
            keys="Ctrl+Z"
            off={!e.past.length && !e.preview}
            run={undo}
          >
            Undo
          </Item>
          <Item icon={<ArrowRedoRegular />} keys="Ctrl+Y" off={!e.future.length} run={redo}>
            Redo
          </Item>
          <Sep />
          <Item icon={<CutRegular />} keys="Ctrl+X" off={!sel} run={() => copy(true)}>
            Cut
          </Item>
          <Item icon={<CopyRegular />} keys="Ctrl+C" off={!sel} run={() => copy()}>
            Copy
          </Item>
          <Item icon={<ClipboardPasteRegular />} keys="Ctrl+V" run={paste}>
            Paste
          </Item>
          <Item icon={<DeleteRegular />} off={!sel} keys="Del" run={run(() => e.deleteSelection())}>
            Delete
          </Item>
          <Sep />
          <Item run={run(() => e.selectAll())} keys="Ctrl+A">
            Select all
          </Item>
          <Item run={crop} off={!sel} keys="Ctrl+Shift+X">
            Crop
          </Item>
          <Item run={run(() => e.effect('invert(1)'))} keys="Ctrl+I">
            Invert colors
          </Item>
        </Menu>
        <Menu trigger={<button className="menu">View</button>}>
          <Item icon={<ZoomInRegular />} run={() => zoomStep(true)}>
            Zoom in
          </Item>
          <Item icon={<ZoomOutRegular />} run={() => zoomStep(false)}>
            Zoom out
          </Item>
          <Item run={() => zoom(1)} keys="Ctrl+0">
            100%
          </Item>
          <Item icon={<ZoomFitRegular />} run={fit}>
            Fit to window
          </Item>
          <Sep />
          <Item checked={rulers} keys="Ctrl+R" run={() => setRulers(!rulers)}>
            Rulers
          </Item>
          <Item checked={grid} keys="Ctrl+G" run={() => setGrid(!grid)}>
            Gridlines
          </Item>
          <Item checked={status} run={() => setStatus(!status)}>
            Status bar
          </Item>
          <Item icon={<FullScreenMaximizeRegular />} keys="F11" run={fullscreen}>
            Full screen
          </Item>
        </Menu>
        <i />
        <button title="Save (Ctrl+S)" onClick={quickSave}>
          <SaveRegular />
        </button>
        <i />
        <button title="Share" onClick={share}>
          <ShareRegular />
        </button>
        <i />
        <button title="Undo (Ctrl+Z)" disabled={!e.past.length && !e.preview} onClick={undo}>
          <ArrowUndoRegular />
        </button>
        <button title="Redo (Ctrl+Y)" disabled={!e.future.length} onClick={redo}>
          <ArrowRedoRegular />
        </button>
        <button title="Settings" onClick={() => show('settings')}>
          <SettingsRegular />
        </button>
      </nav>
      <Ribbon {...{ e, refresh, layers, toggleLayers, resize, editColor, custom }} />
      <Stage
        {...{ e, refresh, layers, scale, zoom, grid, rulers, warn }}
        bg={() => editColor(2)}
        position={(p?: Point) => {
          if (coordinate.current) coordinate.current.textContent = p ? p.x + ', ' + p.y + ' px' : ''
        }}
      />
      {status && (
        <footer>
          <span>
            <CursorRegular />
            <span ref={coordinate} />
          </span>
          <i />
          <span>
            <SquareHintRegular />
            {sel && sel.w + ' × ' + sel.h + ' px'}
          </span>
          <i />
          <span>
            <SquareWidthHeightRegular />
            {e.w} × {e.h} px
          </span>
          <button className="fit" title="Fit to window" onClick={fit}>
            <ZoomFitRegular />
          </button>
          <Menu
            side="top"
            trigger={
              <button className="zoom" title="Zoom">
                {Math.round(scale * 100)}%{down}
              </button>
            }
          >
            {steps.map((n) => (
              <Item key={n} checked={scale === n} run={() => zoom(n)}>
                {n * 100}%
              </Item>
            ))}
          </Menu>
          <button title="Zoom out" onClick={() => zoomStep(false)}>
            <ZoomOutRegular />
          </button>
          <Slider
            aria-label="Zoom"
            min={10}
            max={3200}
            value={[scale * 100]}
            onValueChange={([v]) => zoom(v / 100)}
          />
          <button title="Zoom in" onClick={() => zoomStep(true)}>
            <ZoomInRegular />
          </button>
        </footer>
      )}
      {message && <div role="status">{message}</div>}
      {dialog === 'settings' && (
        <Modal title="Settings" close={close}>
          <label>
            App theme
            <select value={theme} onChange={(ev) => setTheme(ev.target.value)}>
              <option value="light">Light</option>
              <option value="dark">Dark</option>
            </select>
          </label>
          <p>About Paint</p>
          <p>MicroPaint for the web</p>
        </Modal>
      )}
      {dialog === 'share' && (
        <Modal title="Share image" close={close}>
          <p>Sharing is unavailable in this environment. Save the image to share it.</p>
          <Button type="button" onClick={() => saveAs('png')}>
            <SaveRegular />
            Save image
          </Button>
        </Modal>
      )}
      {dialog === 'confirm' && (
        <Modal
          title="Paint"
          close={close}
          submit={quickSave}
          ok="Save"
          extra={
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                const fn = next.current
                close()
                fn?.()
              }}
            >
              Don't save
            </Button>
          }
        >
          <p>Do you want to save changes to {e.name}?</p>
        </Modal>
      )}
      {(dialog === 'resize' || dialog === 'properties') && (
        <Resize {...prop} properties={dialog === 'properties'} />
      )}
      {dialog === 'color' && (
        <ColorDialog
          start={slot === 2 ? e.doc.bg : e.colors[slot]}
          close={close}
          save={(color) => {
            if (slot === 2) {
              e.commit()
              e.change({ bg: color, showBg: true })
            } else {
              e.colors[slot] = color
              e.drawFigure()
            }
            setCustom([color, ...custom.filter((c) => c !== color)].slice(0, 10))
            close()
          }}
        />
      )}
    </div>
  )
}
export default App
