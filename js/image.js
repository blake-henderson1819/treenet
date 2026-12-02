// Client-side image compression: longest edge <= maxEdge, WebP (JPEG fallback). Honors EXIF rotation.
window.TreenetImage = {
  async compress(file, maxEdge, quality) {
    let bmp;
    try { bmp = await createImageBitmap(file, { imageOrientation: "from-image" }); }
    catch (e) {
      bmp = await new Promise((ok, no) => {
        const url = URL.createObjectURL(file); const im = new Image();
        im.onload = () => { URL.revokeObjectURL(url); ok(im); };
        im.onerror = () => no(new Error("Couldn't read that photo."));
        im.src = url;
      });
    }
    const w0 = bmp.width || bmp.naturalWidth, h0 = bmp.height || bmp.naturalHeight;
    const s = Math.min(1, maxEdge / Math.max(w0, h0));
    const c = document.createElement("canvas");
    c.width = Math.round(w0 * s); c.height = Math.round(h0 * s);
    c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
    if (bmp.close) bmp.close();
    const toBlob = (type) => new Promise((ok) => c.toBlob(ok, type, quality));
    let blob = await toBlob("image/webp");
    if (!blob || blob.type !== "image/webp") blob = await toBlob("image/jpeg");
    if (!blob) throw new Error("Couldn't compress that photo.");
    return blob;
  }
};
