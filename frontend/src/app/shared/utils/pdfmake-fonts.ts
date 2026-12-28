/**
 * Register pdfmake's built-in Roboto fonts.
 *
 * pdfmake 0.2.x changed what `pdfmake/build/vfs_fonts` exports: older builds exported
 * `{ pdfMake: { vfs } }` / `{ vfs }`, newer ones (0.2.10+) export the font table itself.
 * Reading `.vfs` on the new build gives `undefined` →
 *   "File 'Roboto-Regular.ttf' not found in virtual file system".
 * This handles every shape, and uses addVirtualFileSystem() when pdfmake has it.
 */
export function registerPdfMakeFonts(pdfMakeModule: any, vfsFontsModule: any): void {
  const lib = pdfMakeModule?.default ?? pdfMakeModule;
  const fonts = vfsFontsModule?.default ?? vfsFontsModule;
  const vfs =
    fonts?.pdfMake?.vfs ??
    (fonts && fonts['Roboto-Regular.ttf'] ? fonts : undefined) ??
    fonts?.vfs;
  if (!lib || !vfs) {
    console.warn('pdfmake: Roboto fonts not found — PDF export will fail');
    return;
  }
  if (typeof lib.addVirtualFileSystem === 'function') {
    lib.addVirtualFileSystem(vfs);
  }
  try {
    lib.vfs = vfs;
  } catch {
    /* read-only module namespace — addVirtualFileSystem already handled it */
  }
}
