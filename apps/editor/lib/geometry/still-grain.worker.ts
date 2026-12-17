import { reduceStillGrain } from '@/lib/geometry/still-grain'

self.onmessage = async ({ data }: MessageEvent<Blob>) => {
  try {
    const bitmap = await createImageBitmap(data)
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
    const context = canvas.getContext('2d', { willReadFrequently: true })
    if (!context) {
      bitmap.close()
      self.postMessage(null)
      return
    }
    try {
      context.drawImage(bitmap, 0, 0)
    } finally {
      bitmap.close()
    }
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height)
    pixels.data.set(reduceStillGrain(pixels.data, canvas.width, canvas.height))
    context.putImageData(pixels, 0, 0)
    self.postMessage(await canvas.convertToBlob({ type: 'image/png' }))
  } catch {
    self.postMessage(null)
  }
}
