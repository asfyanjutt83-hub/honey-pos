import { supabase } from './App'

// Makes the picture small, uploads it and returns its address
export async function uploadPhoto(file) {
  const image = await createImageBitmap(file)
  const scale = Math.min(1, 500 / Math.max(image.width, image.height))
  const canvas = document.createElement('canvas')
  canvas.width = image.width * scale
  canvas.height = image.height * scale
  canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height)
  const blob = await new Promise(done => canvas.toBlob(done, 'image/webp', 0.8))
  const files = supabase.storage.from('product-images')
  const path = `${crypto.randomUUID()}.webp`
  const { error } = await files.upload(path, blob, { contentType: blob.type })
  if (error) throw error
  return files.getPublicUrl(path).data.publicUrl
}