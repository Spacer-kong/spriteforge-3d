export async function checkMainCanvas(page) {
  await page.waitForFunction(() => Number(document.querySelector('.timeline input')?.value) > 0.02);
  const result = await page.locator('.canvas-host canvas').evaluate(async (canvas) => {
    const rect = canvas.getBoundingClientRect();
    const gl = canvas.getContext('webgl2');
    if (!gl) throw new Error('The main canvas has no WebGL 2 context.');
    const pixels = new Uint8Array(gl.drawingBufferWidth * gl.drawingBufferHeight * 4);
    // Read after the app renders and before the browser clears the framebuffer.
    const foreground = await new Promise((resolve) => {
      let attempts = 0;
      function sample() {
        gl.readPixels(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
        let count = 0;
        for (let i = 0; i < pixels.length; i += 4) {
          if (pixels[i + 3] === 255 && Math.max(pixels[i], pixels[i + 1], pixels[i + 2]) > 12) count++;
        }
        if (count > 100 || ++attempts >= 20) resolve(count);
        else requestAnimationFrame(sample);
      }
      requestAnimationFrame(sample);
    });
    return { width: canvas.width, height: canvas.height, cssWidth: rect.width, cssHeight: rect.height, foreground };
  });
  const { width, height, cssWidth, cssHeight, foreground } = result;
  if (Math.min(width, height, cssWidth, cssHeight) < 128 ||
      Math.abs(width / height - cssWidth / cssHeight) > 0.03 || foreground <= 100) {
    throw new Error(`Invalid or blank canvas: ${JSON.stringify(result)}`);
  }
  return result;
}
