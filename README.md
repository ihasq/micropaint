# MicroPaint

An image editor built with Vite, React, TypeScript, shadcn/ui, Fluent UI System Icons, and Canvas 2D. The application has an English user interface.

## Development

Use Node.js 24. Install dependencies and start the development server.

```sh
npm ci
npm run dev
```

- `npm test` runs the Node.js tests for drawing, clipboard handling, file access, image encoding, and print output using `@napi-rs/canvas` and API mocks.
- `npm run build` checks types and creates a production build in `dist/`.
- `npm run preview` serves the production build locally.

## Editing

- Click a palette swatch to change the selected color. Right-click a swatch to set Color 2. Draw with the left mouse button for Color 1 and the right button for Color 2. Adjust brush size with the vertical slider and open its top button to adjust opacity.
- Drag to draw a shape. Hold Shift to constrain line angles or shape proportions. Draw a curve as a line, then drag up to twice to bend it. Click to add polygon vertices and double-click or press Enter to finish.
- Click outside a text box or press Ctrl+Enter to commit text. Use the arrow keys to move a shape or selection.
- Drag the canvas handles to change the canvas dimensions. Use Image → Resize and skew to resize the image content.
- Use File → Open or drop an image onto the app. Use Import to canvas to add an image to the current document. Recent files retains file handles until the page is closed or reloaded and reads the latest contents from disk when a file is opened again.
- Use Edit → Copy or Cut, or Ctrl+C or Ctrl+X, to copy the selection to the system clipboard as a transparent PNG. Edit → Paste uses the Clipboard API, and Ctrl+V reads the native paste event. Pasted text opens in an editable text box. Text fields retain their standard text clipboard behavior.
- Press Ctrl+Z to undo and Ctrl+Y to redo. Use Ctrl+mouse wheel to zoom. Menu commands are also available for shortcuts reserved by the browser.
- Use File → Print or Ctrl+P to print the visible layers as a single image, fitted to the page with its aspect ratio preserved. The print output includes only the image, with editing controls, selection borders, gridlines, and display zoom excluded.

## Files and browser support

File operations use the File System Access API. Open and Import to canvas use `showOpenFilePicker`, and Save as uses `showSaveFilePicker`. Files are read through `getFile` and saved through `createWritable`, with the stream closed to commit the write. Save and Ctrl+S overwrite the opened file or the last save destination. New documents and images opened in formats without an encoder prompt for a save destination. Dropped files are accessed through `getAsFileSystemHandle`.

File access requires a supporting browser in a secure context such as HTTPS or localhost. The app reports unavailable APIs instead of falling back to file inputs or downloads. Cancelling a picker or failing a write preserves the previous save destination and saved state.

PNG and WebP preserve transparency. JPEG, BMP, and GIF composite transparent pixels onto white. The selected file extension determines the encoded format. Image files combine the visible layers. Choose the custom `.mpaint` format to preserve layers, visibility, opacity, and background settings. Regular Save prefers this format for documents with multiple layers. The `.mpaint` format is separate from Microsoft's `.paint` format and does not store undo history.

Background removal makes areas connected to the image corners transparent when their colors are similar, making it suitable for solid backgrounds. Brush textures, fonts, and resampling can differ from Windows Paint. Copilot and Windows-specific system integrations are outside the current feature set. Clipboard and sharing features depend on browser APIs and permissions.

The Clipboard API also requires a secure context. If writing to the system clipboard fails, the selected image remains available within the app. If a menu paste cannot read the system clipboard, the app pastes its internal copy and displays a notification. Successfully reading an empty clipboard leaves the image unchanged.

## Deployment

The Cloudflare Pages project is `micropaint`, with `main` as the production branch. After authenticating with Cloudflare, run `npm run deploy` to build and publish `dist/` to [micropaint.pages.dev](https://micropaint.pages.dev). Keep authentication credentials outside the repository.
