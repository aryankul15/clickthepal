import React, { useEffect, useState } from 'react'
import { Download, Maximize2, Check, ArrowUpDown } from 'lucide-react'
import EventDropdown from './EventDropdown'
import OptimizedImage from './OptimizedImage'
import { getDisplayName } from '../utils/eventMapping'

const API_BASE = (import.meta.env.VITE_API_BASE || 'http://localhost:8787').replace(/\/$/, '') + '/'

export default function AllPhotosTab({ token, isAdmin }) {
  const [items, setItems] = useState([])
  const [filteredItems, setFilteredItems] = useState([])
  const [busy, setBusy] = useState(false)
  const [selected, setSelected] = useState(new Set())
  const [fullscreen, setFullscreen] = useState(null)
  const [msg, setMsg] = useState('')
  const [events, setEvents] = useState([])
  const [selectedEvent, setSelectedEvent] = useState('all')
  const [page, setPage] = useState(1)
  const [sortOrder, setSortOrder] = useState('newest')
  const itemsPerPage = 100

  const showMsg = (text) => {
    setMsg(text)
    setTimeout(() => setMsg(''), 3000)
  }
  
  useEffect(() => {
    let filtered = selectedEvent === 'all' ? items : items.filter(i => i.event === selectedEvent)
    
    filtered = [...filtered].sort((a, b) => {
      const timeA = a.capturedAt ? new Date(a.capturedAt) : new Date(a.lastModified)
      const timeB = b.capturedAt ? new Date(b.capturedAt) : new Date(b.lastModified)
      return sortOrder === 'newest' ? timeB - timeA : timeA - timeB
    })
    
    setFilteredItems(filtered)
  }, [selectedEvent, items, sortOrder])
  
  useEffect(() => {
    (async () => {
      const r = await fetch(API_BASE + 'api/events')
      const d = await r.json()
      setEvents(d.events || [])
    })()
  }, [])

  useEffect(() => {
    setBusy(true)
    ;(async () => {
      try {
        const r = await fetch(API_BASE + 'api/images', {
          headers: { Authorization: `Bearer ${token}` }
        })
        if (!r.ok) {
          console.error('API error:', r.status, r.statusText)
          showMsg('Failed to load photos')
          return
        }
        const d = await r.json()
        console.log('Fetched items:', d.items?.length || 0)
        setItems(d.items || [])
      } catch (e) {
        console.error('Fetch error:', e)
        showMsg('Error loading photos')
      } finally {
        setBusy(false)
      }
    })()
  }, [token])

  const toggleSelect = (key) => {
    const newSet = new Set(selected)
    if (newSet.has(key)) newSet.delete(key)
    else newSet.add(key)
    setSelected(newSet)
  }

  const selectAll = () => {
    setSelected(new Set(filteredItems.map(i => i.key)))
  }

  const deselectAll = () => {
    setSelected(new Set())
  }

  const downloadSelected = async () => {
    if (selected.size === 0) return
    const keys = filteredItems.filter(i => selected.has(i.key)).map(i => i.key)
    const r = await fetch(API_BASE + 'api/download', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ keys, event: selectedEvent })
    })
    if (!r.ok) return
    const blob = await r.blob()
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `selected_photos_${selectedEvent}_${Date.now()}.zip`
    a.click()
    URL.revokeObjectURL(url)
  }

  const deleteSelected = async () => {
    if (selected.size === 0 || !confirm(`Delete ${selected.size} photo(s)?`)) return
    setBusy(true)
    try {
      const keys = filteredItems.filter(i => selected.has(i.key)).map(i => i.key)
      for (const key of keys) {
        await fetch(API_BASE + 'api/admin/photo', {
          method: 'DELETE',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({ key })
        })
      }
      showMsg(`Deleted ${keys.length} photo(s)`)
      setItems(items.filter(i => !selected.has(i.key)))
      setSelected(new Set())
    } catch (e) {
      showMsg('Delete failed')
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      {msg && (
        <div className='mb-3 p-3 bg-blue-50 border border-blue-200 rounded-xl text-sm text-blue-800'>
          {msg}
        </div>
      )}
      <div className='flex items-center justify-between mb-4'>
        <div className='flex items-center gap-6'>
          <h3 className='font-semibold'>All Photos ({filteredItems.length})</h3>
          <div className='w-56'>
            <EventDropdown
              events={events}
              selectedEvent={selectedEvent}
              onSelect={setSelectedEvent}
            />
          </div>
          <button
            onClick={() => setSortOrder(sortOrder === 'newest' ? 'oldest' : 'newest')}
            className='px-4 py-2 rounded-lg border bg-white hover:bg-gray-50 flex items-center gap-2 text-sm'
          >
            <ArrowUpDown size={16} />
            {sortOrder === 'newest' ? 'Newest First' : 'Oldest First'}
          </button>
        </div>
        {filteredItems.length > 0 && selected.size > 0 && (
          <div className='flex gap-2'>
            <button onClick={deselectAll} className='px-3 py-2 text-sm rounded-lg border bg-white'>
              Deselect All
            </button>
            {isAdmin && (
              <button onClick={deleteSelected} disabled={busy} className='px-4 py-2 rounded-lg bg-red-600 text-white disabled:opacity-50'>
                Delete ({selected.size})
              </button>
            )}
            <button onClick={downloadSelected} className='px-4 py-2 rounded-lg bg-black text-white'>
              <Download size={16} className='inline mr-2' />
              Download ({selected.size})
            </button>
          </div>
        )}
        {filteredItems.length > 0 && selected.size === 0 && (
          <button onClick={selectAll} className='px-3 py-2 text-sm rounded-lg border bg-white'>
            Select All
          </button>
        )}
      </div>

      {busy ? (
        <div className='text-center py-8 text-neutral-600'>Loading...</div>
      ) : filteredItems.length === 0 ? (
        <div className='text-center py-8 text-neutral-600'>No photos found</div>
      ) : (
        <>
          <div className='grid grid-cols-2 md:grid-cols-6 gap-3'>
            {filteredItems.slice((page - 1) * itemsPerPage, page * itemsPerPage).map((it, i) => (
            <div key={it.key} className='relative group'>
              <div className='overflow-hidden rounded-xl bg-neutral-100 aspect-square relative cursor-pointer' onClick={() => toggleSelect(it.key)}>
                <OptimizedImage src={`${API_BASE}api/image/${it.key}?thumb=true`} className='w-full h-full object-cover' alt='' />
                {selected.has(it.key) && (
                  <div className='absolute inset-0 bg-blue-500/30 flex items-center justify-center'>
                    <div className='w-8 h-8 rounded-full bg-blue-600 flex items-center justify-center'>
                      <Check size={20} className='text-white' />
                    </div>
                  </div>
                )}
                <div className='absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-3'>
                  <button
                    onClick={(e) => { e.stopPropagation(); setFullscreen(it.key) }}
                    className='w-10 h-10 rounded-full bg-white/90 flex items-center justify-center hover:bg-white'
                  >
                    <Maximize2 size={18} />
                  </button>
                  <a
                    href={`${API_BASE}api/image/${it.key}`}
                    download
                    onClick={(e) => e.stopPropagation()}
                    className='w-10 h-10 rounded-full bg-white/90 flex items-center justify-center hover:bg-white'
                  >
                    <Download size={18} />
                  </a>
                </div>
              </div>
              <div className='mt-1 text-xs text-neutral-600 truncate' title={getDisplayName(it.event)}>
                {getDisplayName(it.event)} • {it.name}
              </div>
            </div>
            ))}
          </div>
          <div className='flex justify-center items-center gap-2 mt-6'>
            <button
              onClick={() => setPage(p => Math.max(1, p - 1))}
              disabled={page === 1}
              className='px-4 py-2 rounded-lg border bg-white disabled:opacity-50'
            >
              Previous
            </button>
            <span className='text-sm text-neutral-600'>
              Page {page} of {Math.ceil(filteredItems.length / itemsPerPage)}
            </span>
            <button
              onClick={() => setPage(p => Math.min(Math.ceil(filteredItems.length / itemsPerPage), p + 1))}
              disabled={page >= Math.ceil(filteredItems.length / itemsPerPage)}
              className='px-4 py-2 rounded-lg border bg-white disabled:opacity-50'
            >
              Next
            </button>
          </div>
        </>
      )}
      {fullscreen && (
        <div className='fixed inset-0 bg-black/90 z-50 flex items-center justify-center p-4' onClick={() => setFullscreen(null)}>
          <img src={`${API_BASE}api/image/${fullscreen}`} className='max-w-full max-h-full object-contain' alt='' />
          <button className='absolute top-4 right-4 text-white text-4xl' onClick={() => setFullscreen(null)}>&times;</button>
        </div>
      )}
    </>
  )
}
