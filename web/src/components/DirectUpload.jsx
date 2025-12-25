import React, { useState } from 'react'
import { Upload, CheckCircle, XCircle, Loader } from 'lucide-react'

export default function DirectUpload({ token, event, onComplete }) {
  const [files, setFiles] = useState([])
  const [uploading, setUploading] = useState(false)
  const [progress, setProgress] = useState({})
  const [completed, setCompleted] = useState(0)
  const [failed, setFailed] = useState(0)

  const API_BASE = (import.meta.env.VITE_API_BASE || 'http://localhost:8787').replace(/\/$/, '') + '/'

  const handleFiles = (e) => {
    const selected = Array.from(e.target.files || [])
    setFiles(selected)
    setProgress({})
    setCompleted(0)
    setFailed(0)
  }

  const uploadToS3 = async (file, url, index) => {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest()
      
      xhr.upload.addEventListener('progress', (e) => {
        if (e.lengthComputable) {
          const pct = Math.round((e.loaded / e.total) * 100)
          setProgress(prev => ({ ...prev, [index]: pct }))
        }
      })

      xhr.addEventListener('load', () => {
        if (xhr.status >= 200 && xhr.status < 300) {
          setCompleted(prev => prev + 1)
          resolve()
        } else {
          setFailed(prev => prev + 1)
          reject(new Error(`Upload failed: ${xhr.status}`))
        }
      })

      xhr.addEventListener('error', () => {
        setFailed(prev => prev + 1)
        reject(new Error('Network error'))
      })

      xhr.open('PUT', url)
      xhr.setRequestHeader('Content-Type', file.type)
      xhr.send(file)
    })
  }

  const startUpload = async () => {
    if (files.length === 0) return
    setUploading(true)
    
    try {
      const fileMetadata = files.map(f => ({ name: f.name, type: f.type }))
      const r = await fetch(API_BASE + 'api/presigned-urls', {
        method: 'POST',
        headers: { 
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}` 
        },
        body: JSON.stringify({ files: fileMetadata, event })
      })
      
      if (!r.ok) throw new Error('Failed to get upload URLs')
      const { urls } = await r.json()

      const batchSize = 10
      for (let i = 0; i < files.length; i += batchSize) {
        const batch = files.slice(i, i + batchSize)
        const batchUrls = urls.slice(i, i + batchSize)
        
        await Promise.allSettled(
          batch.map((file, idx) => uploadToS3(file, batchUrls[idx].url, i + idx))
        )
      }

      if (onComplete) onComplete()
    } catch (e) {
      console.error(e)
    } finally {
      setUploading(false)
    }
  }

  return (
    <div>
      <div className='grid grid-cols-2 gap-3 mb-4'>
        <label className='block'>
          <div className='border-2 border-dashed border-neutral-300 rounded-xl p-6 text-center cursor-pointer hover:border-neutral-400 hover:bg-neutral-50 transition-colors'>
            <Upload size={28} className='mx-auto mb-2 text-neutral-400' />
            <p className='text-sm font-medium text-neutral-700'>Select Files</p>
            <p className='text-xs text-neutral-500 mt-1'>Multiple files</p>
          </div>
          <input
            type='file'
            multiple
            accept='image/*'
            onChange={handleFiles}
            className='hidden'
            disabled={uploading}
          />
        </label>
        <label className='block'>
          <div className='border-2 border-dashed border-blue-300 rounded-xl p-6 text-center cursor-pointer hover:border-blue-400 hover:bg-blue-50 transition-colors'>
            <Upload size={28} className='mx-auto mb-2 text-blue-400' />
            <p className='text-sm font-medium text-blue-700'>Select Folder</p>
            <p className='text-xs text-blue-500 mt-1'>All files in folder</p>
          </div>
          <input
            type='file'
            webkitdirectory='true'
            directory='true'
            multiple
            onChange={handleFiles}
            className='hidden'
            disabled={uploading}
          />
        </label>
      </div>

      {files.length > 0 && (
        <>
          <div className='mb-4 p-4 bg-blue-50 rounded-xl'>
            <div className='text-sm font-medium mb-2'>
              {files.length} files selected ({(files.reduce((sum, f) => sum + f.size, 0) / 1024 / 1024).toFixed(1)} MB)
            </div>
            {uploading && (
              <div className='text-sm text-neutral-600'>
                Uploaded: {completed} | Failed: {failed} | Remaining: {files.length - completed - failed}
              </div>
            )}
          </div>

          {uploading && (
            <div className='mb-4 max-h-64 overflow-y-auto space-y-2'>
              {files.map((file, i) => (
                <div key={i} className='flex items-center gap-3 p-2 bg-white rounded-lg border'>
                  <div className='flex-1 min-w-0'>
                    <div className='text-xs truncate'>{file.name}</div>
                    <div className='w-full bg-neutral-200 rounded-full h-1.5 mt-1'>
                      <div 
                        className='bg-blue-600 h-1.5 rounded-full transition-all'
                        style={{ width: `${progress[i] || 0}%` }}
                      />
                    </div>
                  </div>
                  <div className='text-xs text-neutral-600'>{progress[i] || 0}%</div>
                  {progress[i] === 100 ? (
                    <CheckCircle size={16} className='text-green-600' />
                  ) : progress[i] === -1 ? (
                    <XCircle size={16} className='text-red-600' />
                  ) : (
                    <Loader size={16} className='text-blue-600 animate-spin' />
                  )}
                </div>
              ))}
            </div>
          )}

          <button
            onClick={startUpload}
            disabled={uploading}
            className='px-4 py-2 rounded-lg bg-black text-white disabled:opacity-50'
          >
            {uploading ? `Uploading... ${completed}/${files.length}` : 'Start Upload'}
          </button>
        </>
      )}
    </div>
  )
}
