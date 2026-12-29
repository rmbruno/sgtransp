import { supabase } from './supabase'

/**
 * Compresses an image client-side via <canvas> (max 1280px, JPEG 0.80),
 * which reduces mobile photos from ~5MB to ~180KB AND automatically strips
 * all EXIF/GPS metadata for citizen privacy (LGPD).
 */
export async function compressAndStripExif(file: File, maxDim = 1280): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    const objUrl = URL.createObjectURL(file)
    img.onload = () => {
      URL.revokeObjectURL(objUrl)
      let { width, height } = img
      if (width > maxDim || height > maxDim) {
        if (width >= height) {
          height = Math.round((height * maxDim) / width)
          width = maxDim
        } else {
          width = Math.round((width * maxDim) / height)
          height = maxDim
        }
      }
      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = height
      const ctx = canvas.getContext('2d')
      if (!ctx) {
        reject(new Error('Falha ao processar imagem no navegador.'))
        return
      }
      ctx.drawImage(img, 0, 0, width, height)
      canvas.toBlob(
        (blob) => {
          if (!blob) reject(new Error('Não foi possível comprimir a imagem.'))
          else resolve(blob)
        },
        'image/jpeg',
        0.8
      )
    }
    img.onerror = () => {
      URL.revokeObjectURL(objUrl)
      reject(new Error('Arquivo selecionado não é uma imagem válida.'))
    }
    img.src = objUrl
  })
}

export async function uploadCivicReportPhoto(
  file: File,
  folder: 'submissions' | 'resolutions' = 'submissions'
): Promise<string> {
  const compressed = await compressAndStripExif(file)
  const rand = Math.random().toString(36).slice(2, 10)
  const path = `${folder}/${Date.now()}-${rand}.jpg`

  const { error } = await supabase.storage
    .from('civic-reports')
    .upload(path, compressed, { contentType: 'image/jpeg', upsert: false })

  if (error) throw error

  const { data } = supabase.storage.from('civic-reports').getPublicUrl(path)
  return data.publicUrl
}
