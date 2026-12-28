import test from 'node:test'
import assert from 'node:assert/strict'
import {
  droppedFileHandle,
  fileFormat,
  fileFromHandle,
  isFileOperationCancelled,
  pickOpenFile,
  pickSaveFile,
  writeFileHandle,
} from '../src/file-system'

test('open and save invoke native pickers immediately with formats and suggested names', async () => {
  const handle = { kind: 'file', name: 'drawing.jpeg' } as FileSystemFileHandle
  let opened = false
  const opening = pickOpenFile(false, {
    async showOpenFilePicker(options) {
      opened = true
      assert.equal(options?.multiple, false)
      assert.ok(
        options?.types?.some((type) => type.accept?.['application/json']?.includes('.mpaint')),
      )
      return [handle]
    },
  })
  assert.equal(opened, true)
  assert.equal((await opening)[0], handle)
  let saved = false
  const saving = pickSaveFile('drawing.png', 'jpg', {
    async showSaveFilePicker(options) {
      saved = true
      assert.equal(options?.suggestedName, 'drawing.jpg')
      assert.deepEqual(options?.types?.[0].accept, { 'image/jpeg': ['.jpg', '.jpeg', '.jpe'] })
      assert.equal(options?.types?.length, 6)
      assert.equal(options?.excludeAcceptAllOption, true)
      return handle
    },
  })
  assert.equal(saved, true)
  assert.equal(await saving, handle)
  assert.equal(fileFormat(handle.name), 'jpg')
  assert.equal(fileFormat('PROJECT.MPAINT'), 'mpaint')
  assert.equal(fileFormat('image.unknown'), undefined)
})

test('import picker filters images and picker cancellation propagates without fallback', async () => {
  const cancelled = new DOMException('Cancelled', 'AbortError')
  await assert.rejects(
    pickOpenFile(true, {
      async showOpenFilePicker(options) {
        assert.equal(options?.types?.length, 1)
        assert.ok(options?.types?.[0].accept?.['image/*'])
        throw cancelled
      },
    }),
    cancelled,
  )
  assert.equal(isFileOperationCancelled(cancelled), true)
  assert.equal(isFileOperationCancelled(new Error('Write failed')), false)
  assert.throws(() => pickOpenFile(false, {}), /File System Access API/)
  assert.throws(() => pickSaveFile('Untitled', 'png', {}), /File System Access API/)
})

test('reads request permission and get a fresh file from the same handle each time', async () => {
  let current = new File(['first'], 'drawing.png')
  const handle = {
    async requestPermission(options: FileSystemHandlePermissionDescriptor) {
      assert.equal(options.mode, 'read')
      return 'granted'
    },
    async getFile() {
      return current
    },
  } as FileSystemFileHandle
  assert.equal(await (await fileFromHandle(handle)).text(), 'first')
  current = new File(['edited on disk'], 'drawing.png')
  assert.equal(await (await fileFromHandle(handle)).text(), 'edited on disk')
})

test('writes replace the same file and only commit after closing the stream', async () => {
  let disk = new Blob(['original longer contents'])
  let pending!: Blob
  let writes = 0
  const handle = {
    async requestPermission(options: FileSystemHandlePermissionDescriptor) {
      assert.equal(options.mode, 'readwrite')
      return 'granted'
    },
    async createWritable() {
      return {
        async write(data: Blob) {
          pending = data
          writes++
        },
        async close() {
          disk = pending
        },
      }
    },
  } as FileSystemFileHandle
  await writeFileHandle(handle, new Blob(['one']))
  assert.equal(await disk.text(), 'one')
  await writeFileHandle(handle, new Blob(['two']))
  assert.equal(await disk.text(), 'two')
  assert.equal(writes, 2)
})

test('write failures abort the stream and preserve the original error', async () => {
  for (const failureAt of ['write', 'close']) {
    const failure = new Error(failureAt)
    let aborted = false
    const handle = {
      requestPermission: async () => 'granted',
      createWritable: async () => ({
        write: async () => {
          if (failureAt === 'write') throw failure
        },
        close: async () => {
          if (failureAt === 'close') throw failure
        },
        abort: async () => {
          aborted = true
          throw new Error('Secondary abort error')
        },
      }),
    } as unknown as FileSystemFileHandle
    await assert.rejects(writeFileHandle(handle, new Blob(['new'])), failure)
    assert.equal(aborted, true)
  }
})

test('denied permissions and encoding errors never open a writable stream', async () => {
  let created = false
  const handle = {
    requestPermission: async () => 'denied',
    getFile: async () => {
      throw new Error('Must not read')
    },
    createWritable: async () => {
      created = true
    },
  } as unknown as FileSystemFileHandle
  await assert.rejects(writeFileHandle(handle, new Blob(['new'])), { name: 'NotAllowedError' })
  await assert.rejects(fileFromHandle(handle), { name: 'NotAllowedError' })
  await assert.rejects(
    writeFileHandle(
      { ...handle, requestPermission: async () => 'granted' },
      Promise.reject(new Error('Encoding failed')),
    ),
    /Encoding failed/,
  )
  assert.equal(created, false)
})

test('drop requests the file handle synchronously and rejects directories or unsupported drops', async () => {
  const handle = { kind: 'file', name: 'drawing.png' } as FileSystemFileHandle
  let requested = false
  const data = {
    items: [
      {
        kind: 'file',
        getAsFileSystemHandle() {
          requested = true
          return Promise.resolve(handle)
        },
      },
    ],
  } as unknown as DataTransfer
  const dropping = droppedFileHandle(data)
  assert.equal(requested, true)
  assert.equal(await dropping, handle)
  await assert.rejects(
    droppedFileHandle({ items: [{ kind: 'file' }] } as unknown as DataTransfer),
    /Use Open/,
  )
  await assert.rejects(
    droppedFileHandle({
      items: [{ kind: 'file', getAsFileSystemHandle: async () => ({ kind: 'directory' }) }],
    } as unknown as DataTransfer),
    /Select an image/,
  )
})
