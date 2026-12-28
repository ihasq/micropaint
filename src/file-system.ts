import { formats, stem, type Format } from './formats'

type PickerAPI = Partial<Pick<typeof globalThis, 'showOpenFilePicker' | 'showSaveFilePicker'>>

const fileTypes: Record<Format, FilePickerAcceptType> = {
  png: { description: formats.png, accept: { 'image/png': ['.png'] } },
  jpg: { description: formats.jpg, accept: { 'image/jpeg': ['.jpg', '.jpeg', '.jpe'] } },
  bmp: { description: formats.bmp, accept: { 'image/bmp': ['.bmp'] } },
  gif: { description: formats.gif, accept: { 'image/gif': ['.gif'] } },
  webp: { description: formats.webp, accept: { 'image/webp': ['.webp'] } },
  mpaint: { description: formats.mpaint, accept: { 'application/json': ['.mpaint'] } },
}

export function fileFormat(name: string): Format | undefined {
  const extension = name.split('.').pop()?.toLowerCase()
  if (extension === 'jpeg' || extension === 'jpe') return 'jpg'
  return extension && Object.hasOwn(formats, extension) ? (extension as Format) : undefined
}

export function pickOpenFile(importing = false, api: PickerAPI = globalThis) {
  if (!api.showOpenFilePicker)
    throw new Error('Opening files requires File System Access API support in a secure context.')
  return api.showOpenFilePicker({
    id: 'micropaint-open',
    multiple: false,
    types: [
      {
        description: 'Images',
        accept: {
          'image/*': ['.png', '.jpg', '.jpeg', '.bmp', '.gif', '.webp', '.avif', '.ico', '.svg'],
        },
      },
      ...(importing ? [] : [fileTypes.mpaint]),
    ],
  })
}

export function pickSaveFile(name: string, format: Format, api: PickerAPI = globalThis) {
  if (!api.showSaveFilePicker)
    throw new Error('Saving files requires File System Access API support in a secure context.')
  return api.showSaveFilePicker({
    id: 'micropaint-save',
    suggestedName: (stem(name) || 'Untitled') + '.' + format,
    excludeAcceptAllOption: true,
    types: [
      fileTypes[format],
      ...Object.entries(fileTypes)
        .filter(([key]) => key !== format)
        .map(([, value]) => value),
    ],
  })
}

async function permission(handle: FileSystemFileHandle, mode: FileSystemPermissionMode) {
  // Request directly from the user gesture rather than after encoding or decoding.
  if ((await handle.requestPermission({ mode })) !== 'granted') {
    throw new DOMException('Permission to access this file was denied.', 'NotAllowedError')
  }
}

export async function fileFromHandle(handle: FileSystemFileHandle) {
  await permission(handle, 'read')
  return handle.getFile()
}

export async function writeFileHandle(handle: FileSystemFileHandle, data: Blob | Promise<Blob>) {
  const [, contents] = await Promise.all([permission(handle, 'readwrite'), data])
  const stream = await handle.createWritable()
  try {
    await stream.write(contents)
    await stream.close()
  } catch (error) {
    try {
      await stream.abort()
    } catch {
      /* Preserve the original write error. */
    }
    throw error
  }
}

export function droppedFileHandle(data: DataTransfer): Promise<FileSystemFileHandle> {
  const item = Array.from(data.items).find((entry) => entry.kind === 'file')
  if (!item?.getAsFileSystemHandle) {
    return Promise.reject(
      new Error('File dropping is unavailable in this environment. Use Open instead.'),
    )
  }
  // The handle must be requested while the drop event is active.
  return item.getAsFileSystemHandle().then((handle) => {
    if (handle?.kind !== 'file') throw new Error('Select an image file.')
    return handle as FileSystemFileHandle
  })
}

export function isFileOperationCancelled(error: unknown) {
  return error instanceof Error && error.name === 'AbortError'
}
