import React, { useEffect, useState } from 'react'
import { motion } from 'framer-motion'
import { Upload, Lock, LogIn, Download, Search, Settings2, Sparkles, Image as ImageIcon, RefreshCw, Plus, Maximize2, Check, Eye, EyeOff } from 'lucide-react'
import AllPhotosTab from './AllPhotosTab'
import EventDropdown from './EventDropdown'
import DirectUpload from './DirectUpload'
import OptimizedImage from './OptimizedImage'
import { getDisplayName } from '../utils/eventMapping'

const API_BASE = (import.meta.env.VITE_API_BASE || 'http://localhost:8787').replace(/\/$/, '') + '/'

function useAuth() {
  const [token, setToken] = useState(localStorage.getItem('token'))
  const [profile, setProfile] = useState(() => {
    const p = localStorage.getItem('profile')
    return p ? JSON.parse(p) : null
  })

  const login = async (name, phoneOrUsername, password, isAdmin) => {
    const payload = isAdmin 
      ? { phone: phoneOrUsername, password, isAdmin }
      : { name, username: phoneOrUsername, password, isAdmin }
    
    const r = await fetch(API_BASE + 'api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    })
    if (!r.ok) {
      if (r.status === 503) {
        const d = await r.json()
        throw new Error(d.error || 'Too Much Traffic, Come back later')
      }
      throw new Error('Login failed')
    }
    const d = await r.json()
    setToken(d.token)
    const prof = { name, username: phoneOrUsername, isAdmin: d.isAdmin }
    setProfile(prof)
    localStorage.setItem('token', d.token)
    localStorage.setItem('profile', JSON.stringify(prof))
  }

  const logout = () => {
    setToken(null)
    setProfile(null)
    localStorage.removeItem('token')
    localStorage.removeItem('profile')
  }

  return { token, profile, login, logout }
}

export default function App() {
  const { token, profile, login, logout } = useAuth()
  const [events, setEvents] = useState([])
  const [selectedEvent, setSelectedEvent] = useState('')
  const [userTab, setUserTab] = useState('upload')

  useEffect(() => {
    (async () => {
      const r = await fetch(API_BASE + 'api/events')
      const d = await r.json()
      setEvents(d.events || [])
      setSelectedEvent((d.events || [])[0] || '')
    })()
  }, [])

  return (
    <div className='min-h-screen bg-gradient-to-b from-amber-50 via-rose-50 to-orange-50'>
      <header className='container mx-auto px-4 py-8'>
        <div className='relative mb-6'>
          <div className='absolute left-0 top-0'>
            {import.meta.env.VITE_LOGO_URL && (
              <img src={import.meta.env.VITE_LOGO_URL} alt='Logo' className='h-32' />
            )}
            {import.meta.env.VITE_BRAND_HASHTAG && (
              <p className='text-sm text-neutral-500 mt-2'>{import.meta.env.VITE_BRAND_HASHTAG}</p>
            )}
          </div>
          <div className='text-center'>
            {import.meta.env.VITE_TITLE_IMAGE ? (
              <img src={import.meta.env.VITE_TITLE_IMAGE} alt='Title' className='inline-block max-h-32' style={{marginLeft: '2rem'}} />
            ) : (
              <>
                <h1 className='text-6xl font-bold' style={{fontFamily: 'audreu-medium'}}>
                  {import.meta.env.VITE_BRAND_NAME || 'Click-The-Pal'}
                </h1>
                <p className='text-lg text-neutral-600 italic mt-2'>
                  {import.meta.env.VITE_BRAND_SLOGAN || 'Find yourself in every Pal ✨'}
                </p>
              </>
            )}
          </div>
          <div className='absolute right-0 top-0 flex flex-col items-end gap-2'>
          {profile && (
            <>
              <div className='flex items-center gap-3'>
                <span className='rounded-full px-3 py-1 text-sm bg-amber-100 text-amber-800'>
                  {profile.isAdmin ? profile.name : `${profile.name} (@${profile.username})`}
                </span>
                <button className='px-3 py-2 text-sm rounded-lg border' onClick={logout}>
                  Logout
                </button>
              </div>
              {!profile.isAdmin && userTab !== 'upload' && (
                <button
                  className='px-4 py-2 rounded-lg bg-black text-white'
                  onClick={() => setUserTab('upload')}
                >
                  Upload Your Clicks
                </button>
              )}
            </>
          )}
          </div>
        </div>
      </header>

      <main className='container mx-auto px-4 pb-16'>
        {!token ? (
          <AuthPanel onLogin={login} />
        ) : (
          <>
            {profile.isAdmin ? (
              <AdminTabs token={token} event={selectedEvent} events={events} />
            ) : (
              <UserTabs token={token} event={selectedEvent} profile={profile} tab={userTab} setTab={setUserTab} />
            )}
          </>
        )}
      </main>

      <footer className='py-8 text-center text-sm text-neutral-600'>
        Built with ❤️ for Rishabh and Nikita.
      </footer>
    </div>
  )
}

function AuthPanel({ onLogin }) {
  const [loginType, setLoginType] = useState('user')
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')

  const showMsg = (text) => {
    setMsg(text)
    setTimeout(() => setMsg(''), 3000)
  }

  const go = async () => {
    setBusy(true)
    try {
      const userName = loginType === 'admin' ? 'Admin' : name.trim()
      await onLogin(userName, phone.trim(), password.trim(), loginType === 'admin')
    } catch (e) {
      showMsg(e.message || 'Login failed')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className='max-w-md mx-auto bg-white/80 backdrop-blur rounded-2xl shadow-sm border p-6'>
      <div className='flex items-center gap-2 font-semibold mb-4'>
        <LogIn size={18} /> Sign in
      </div>

      <div className='flex gap-2 mb-4'>
        <button
          className={`flex-1 px-4 py-2 rounded-lg ${loginType === 'user' ? 'bg-black text-white' : 'border'}`}
          onClick={() => setLoginType('user')}
        >
          User
        </button>
        <button
          className={`flex-1 px-4 py-2 rounded-lg ${loginType === 'admin' ? 'bg-black text-white' : 'border'}`}
          onClick={() => setLoginType('admin')}
        >
          Admin
        </button>
      </div>

      {msg && (
        <div className='mb-3 p-3 bg-red-50 border border-red-200 rounded-xl text-sm text-red-800'>
          {msg}
        </div>
      )}

      <div className='grid gap-3'>
        {loginType === 'user' && (
          <>
            <div className='grid gap-1'>
              <label className='text-sm'>Full name</label>
              <input
                className='rounded-xl border px-3 py-2'
                placeholder='e.g., Aryan Verma'
                value={name}
                onChange={e => setName(e.target.value)}
              />
            </div>
            <div className='grid gap-1'>
              <label className='text-sm'>Username</label>
              <input
                className='rounded-xl border px-3 py-2'
                placeholder='e.g., aryan_verma'
                value={phone}
                onChange={e => setPhone(e.target.value)}
              />
            </div>
          </>
        )}
        {loginType === 'admin' && (
          <div className='grid gap-1'>
            <label className='text-sm'>Admin Phone</label>
            <input
              className='rounded-xl border px-3 py-2'
              placeholder='Enter admin phone'
              value={phone}
              onChange={e => setPhone(e.target.value)}
            />
          </div>
        )}
        <div className='grid gap-1'>
          <label className='text-sm'>{loginType === 'admin' ? 'Admin Password' : 'Event Password'}</label>
          <div className='relative'>
            <input
              type={showPassword ? 'text' : 'password'}
              className='rounded-xl border px-3 py-2 w-full pr-20'
              placeholder='Password'
              value={password}
              onChange={e => setPassword(e.target.value)}
            />
            <button
              type='button'
              onClick={() => setShowPassword(!showPassword)}
              className='absolute right-10 top-2.5 text-neutral-400 hover:text-neutral-600'
            >
              {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
            <Lock className='absolute right-3 top-2.5 text-neutral-400' size={16} />
          </div>
        </div>
        <button onClick={go} disabled={busy} className='mt-1 px-4 py-2 rounded-lg bg-black text-white'>
          {busy ? 'Signing in…' : 'Sign in'}
        </button>
        <p className='text-xs text-neutral-500'>
          {loginType === 'user' ? 'Use shared event password' : 'Admin access required'}
        </p>
      </div>
    </div>
  )
}

function AdminTabs({ token, event, events }) {
  const [tab, setTab] = useState('upload')

  return (
    <div className='bg-white/80 backdrop-blur rounded-2xl shadow-sm border p-6 min-h-[600px]'>
      <div className='flex gap-2 mb-6'>
        <button
          className={`px-4 py-2 rounded-lg ${tab === 'upload' ? 'bg-black text-white' : 'border bg-white'}`}
          onClick={() => setTab('upload')}
        >
          Upload Photos
        </button>
        <button
          className={`px-4 py-2 rounded-lg ${tab === 'guests' ? 'bg-black text-white' : 'border bg-white'}`}
          onClick={() => setTab('guests')}
        >
          My Guests
        </button>
        <button
          className={`px-4 py-2 rounded-lg ${tab === 'all' ? 'bg-black text-white' : 'border bg-white'}`}
          onClick={() => setTab('all')}
        >
          All Photos
        </button>
      </div>

      {tab === 'upload' && <UploadTab token={token} event={event} events={events} />}
      {tab === 'guests' && <GuestsTab token={token} />}
      {tab === 'all' && <AllPhotosTab token={token} event={event} isAdmin={true} />}
    </div>
  )
}

function UserTabs({ token, event, profile, tab, setTab }) {
  return (
    <div className='bg-white/80 backdrop-blur rounded-2xl shadow-sm border p-6 min-h-[600px]'>
      {tab === 'upload' ? (
        <div className='flex justify-between items-center mb-6'>
          <button
            className='px-4 py-2 rounded-lg bg-black text-white'
            onClick={() => setTab('upload')}
          >
            Upload Your Clicks
          </button>
          <div className='flex gap-2'>
            <button
              className='px-4 py-2 rounded-lg border bg-white'
              onClick={() => setTab('my')}
            >
              Catch Yourself
            </button>
            <button
              className='px-4 py-2 rounded-lg border bg-white'
              onClick={() => setTab('all')}
            >
              All Photos
            </button>
          </div>
        </div>
      ) : (
        <div className='flex gap-2 mb-6'>
          <button
            className={`px-4 py-2 rounded-lg ${tab === 'my' ? 'bg-black text-white' : 'border bg-white'}`}
            onClick={() => setTab('my')}
          >
            Catch Yourself
          </button>
          <button
            className={`px-4 py-2 rounded-lg ${tab === 'all' ? 'bg-black text-white' : 'border bg-white'}`}
            onClick={() => setTab('all')}
          >
            All Photos
          </button>
        </div>
      )}
      
      {tab === 'upload' && <UserUploadTab token={token} />}
      {tab === 'my' && <MyPhotosTab token={token} isAdmin={false} profile={profile} />}
      {tab === 'all' && <AllPhotosTab token={token} isAdmin={false} />}
    </div>
  )
}

function UploadTab({ token, event, events }) {
  const [uploadOption, setUploadOption] = useState('existing')
  const [targetEvent, setTargetEvent] = useState(event)
  const [allEvents, setAllEvents] = useState(events)

  useEffect(() => {
    setAllEvents(events)
  }, [events])
  const [newEventName, setNewEventName] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const [similarity, setSimilarity] = useState(() => {
    return Number(localStorage.getItem('globalSimilarity')) || 75
  })
  const [indexBusy, setIndexBusy] = useState(false)
  const [rebuild, setRebuild] = useState(false)
  const [indexEvent, setIndexEvent] = useState(event)

  const updateSimilarity = (val) => {
    setSimilarity(val)
    localStorage.setItem('globalSimilarity', String(val))
    showMsg(`Similarity set to ${val}% for all users`)
  }

  const showMsg = (text) => {
    setMsg(text)
    setTimeout(() => setMsg(''), 3000)
  }

  const createEvent = async () => {
    if (!newEventName.trim()) return
    setBusy(true)
    try {
      const r = await fetch(API_BASE + 'api/admin/create-event', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ event: newEventName.trim() })
      })
      if (!r.ok) throw new Error('Failed to create event')
      showMsg('Event created!')
      setTimeout(() => window.location.reload(), 1000)
    } catch (e) {
      showMsg(e.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      {msg && (
        <div className='mb-3 p-3 bg-green-50 border border-green-200 rounded-xl text-sm text-green-800'>
          {msg}
        </div>
      )}
      <h3 className='font-semibold mb-4'>Upload Photos to Event</h3>

      <div className='flex gap-2 mb-4'>
        <button
          className={`px-4 py-2 rounded-lg ${uploadOption === 'existing' ? 'bg-black text-white' : 'border'}`}
          onClick={() => setUploadOption('existing')}
        >
          Existing Event
        </button>
        <button
          className={`px-4 py-2 rounded-lg ${uploadOption === 'new' ? 'bg-black text-white' : 'border'}`}
          onClick={() => setUploadOption('new')}
        >
          New Event
        </button>
      </div>

      {uploadOption === 'existing' ? (
        <div className='mb-4'>
          <EventDropdown
            events={allEvents}
            selectedEvent={targetEvent}
            onSelect={setTargetEvent}
            showAllOption={false}
          />
        </div>
      ) : (
        <div className='mb-4'>
          <input
            className='w-full rounded-xl border px-3 py-2'
            placeholder='e.g., Wedding_2024'
            value={newEventName}
            onChange={e => setNewEventName(e.target.value)}
          />
          <button
            onClick={createEvent}
            disabled={busy}
            className='mt-2 px-4 py-2 rounded-lg border bg-white'
          >
            <Plus size={16} className='inline mr-2' />
            Create Event Folder
          </button>
        </div>
      )}

      <DirectUpload 
        token={token} 
        event={uploadOption === 'existing' ? targetEvent : newEventName.trim()}
        onComplete={() => showMsg('Upload completed!')}
      />


      <hr className='my-8 border-neutral-200' />

      <h3 className='font-semibold mb-4'>Face Recognition Settings</h3>
      <p className='text-sm text-neutral-600 mb-4'>Configure face indexing and similarity threshold for all users</p>
      
      <div className='mb-4 p-4 border rounded-xl bg-amber-50'>
        <h4 className='text-sm font-semibold mb-3'>Index Management</h4>
        <div className='mb-3'>
          <label className='text-sm font-medium mb-2 block'>Select Event to Index</label>
          <EventDropdown
            events={allEvents}
            selectedEvent={indexEvent}
            onSelect={setIndexEvent}
            showAllOption={false}
          />
        </div>
        <div className='flex items-center gap-3'>
          <label className='flex items-center gap-2'>
            <input type='checkbox' checked={rebuild} onChange={e => setRebuild(e.target.checked)} />
            <span className='text-sm'>Rebuild index (destructive)</span>
          </label>
          <button
            onClick={async () => {
              setIndexBusy(true)
              try {
                const r = await fetch(API_BASE + 'api/admin/index', {
                  method: 'POST',
                  headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/x-www-form-urlencoded' },
                  body: new URLSearchParams({ event: indexEvent, rebuild: rebuild ? 'true' : 'false' })
                })
                if (!r.ok) throw new Error('Index failed')
                const d = await r.json()
                showMsg(`Indexed ${d.indexedImages} images; ${d.indexedFaces} faces added`)
              } catch (e) {
                showMsg(e.message)
              } finally {
                setIndexBusy(false)
              }
            }}
            disabled={indexBusy}
            className='px-4 py-2 rounded-lg bg-rose-600 text-white text-sm disabled:opacity-50'
          >
            {indexBusy ? 'Indexing…' : rebuild ? 'Rebuild Index ⚠️' : 'Build/Update Index'}
          </button>
        </div>
      </div>
      
      <div className='p-4 border rounded-xl bg-blue-50'>
        <h4 className='text-sm font-semibold mb-3'>Global Similarity Threshold</h4>
        <p className='text-xs text-neutral-600 mb-3'>This setting applies to all user face searches</p>
        <div className='grid gap-1'>
          <label className='text-sm font-medium'>Similarity (higher = stricter matching)</label>
          <input
            type='range'
            min={60}
            max={98}
            value={similarity}
            onChange={e => updateSimilarity(Number(e.target.value))}
            className='w-full'
          />
          <span className='text-sm font-semibold text-blue-700'>{similarity}%</span>
        </div>
      </div>
    </>
  )
}

function MyPhotosTab({ token, isAdmin, profile }) {
  const [events, setEvents] = useState([])
  const [selectedEvent, setSelectedEvent] = useState('all')
  
  useEffect(() => {
    (async () => {
      const r = await fetch(API_BASE + 'api/events')
      const d = await r.json()
      setEvents(d.events || [])
    })()
  }, [])
  const [file, setFile] = useState(null)
  const [similarity, setSimilarity] = useState(() => Number(localStorage.getItem('globalSimilarity')) || 75)
  const [maxResults, setMaxResults] = useState(isAdmin ? 120 : 10000)
  const [items, setItems] = useState([])
  const [page, setPage] = useState(1)
  const itemsPerPage = 100
  const [busy, setBusy] = useState(false)
  const [cached, setCached] = useState(false)
  const [indexBusy, setIndexBusy] = useState(false)
  const [rebuild, setRebuild] = useState(false)
  const [hasFaceProfile, setHasFaceProfile] = useState(false)
  const [selected, setSelected] = useState(new Set())
  const [msg, setMsg] = useState('')
  const [fullscreen, setFullscreen] = useState(null)

  const showMsg = (text) => {
    setMsg(text)
    setTimeout(() => setMsg(''), 3000)
  }

  useEffect(() => {
    if (!isAdmin && event) {
      (async () => {
        const r = await fetch(API_BASE + `api/cache?event=${encodeURIComponent(event)}`, {
          headers: { Authorization: `Bearer ${token}` }
        })
        const d = await r.json()
        if (d.cached) {
          setCached(true)
          setItems(d.matches || [])
        }
      })()
    }
    if (!isAdmin) {
      (async () => {
        const r = await fetch(API_BASE + 'api/face-profile', {
          headers: { Authorization: `Bearer ${token}` }
        })
        const d = await r.json()
        setHasFaceProfile(d.hasFace)
      })()
    }
  }, [event, token, isAdmin])

  const indexFaces = async () => {
    setIndexBusy(true)
    try {
      const r = await fetch(API_BASE + 'api/admin/index', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ event, rebuild: rebuild ? 'true' : 'false' })
      })
      if (!r.ok) throw new Error('Index failed')
      const d = await r.json()
      showMsg(`Indexed ${d.indexedImages} images; ${d.indexedFaces} faces added`)
    } catch (e) {
      showMsg(e.message)
    } finally {
      setIndexBusy(false)
    }
  }

  const saveFaceProfile = async () => {
    if (!file) return
    try {
      const form = new FormData()
      form.set('file', file)
      const r = await fetch(API_BASE + 'api/face-profile', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: form
      })
      if (!r.ok) throw new Error('Failed to save')
      setHasFaceProfile(true)
      showMsg('Face profile saved!')
    } catch (e) {
      showMsg(e.message)
    }
  }

  const deleteFaceProfile = async () => {
    try {
      await fetch(API_BASE + 'api/face-profile', {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` }
      })
      setHasFaceProfile(false)
      showMsg('Face profile deleted')
    } catch (e) {
      showMsg(e.message)
    }
  }

  const search = async (useSaved = false, eventToSearch = 'all') => {
    if (!useSaved && !file) return
    setBusy(true)
    try {
      let allItems = []
      const eventsToSearch = eventToSearch === 'all' ? events : [eventToSearch]
      
      for (const evt of eventsToSearch) {
        const form = new FormData()
        form.set('event', evt)
        form.set('similarity', String(similarity))
        form.set('maxResults', String(maxResults))
        form.set('useSavedFace', String(useSaved))
        if (!useSaved) form.set('file', file)

        const r = await fetch(API_BASE + 'api/search', {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
          body: form
        })
        if (r.ok) {
          const d = await r.json()
          allItems = allItems.concat(d.items || [])
        }
      }
      
      allItems.sort((a, b) => b.similarity - a.similarity)
      setItems(allItems)
      setSelected(new Set())
      setCached(false)
    } catch (e) {
      showMsg(e.message)
    } finally {
      setBusy(false)
    }
  }

  const downloadAll = async () => {
    if (items.length === 0) return
    const r = await fetch(API_BASE + 'api/download', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ keys: items.map(i => i.key), event })
    })
    if (!r.ok) return showMsg('ZIP failed')
    const blob = await r.blob()
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `my_photos_${event}_${Date.now()}.zip`
    a.click()
    URL.revokeObjectURL(url)
  }

  const downloadSelected = async () => {
    if (selected.size === 0) return
    const keys = items.filter(i => selected.has(i.key)).map(i => i.key)
    const r = await fetch(API_BASE + 'api/download', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ keys, event })
    })
    if (!r.ok) return showMsg('ZIP failed')
    const blob = await r.blob()
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `selected_photos_${event}_${Date.now()}.zip`
    a.click()
    URL.revokeObjectURL(url)
  }

  const toggleSelect = (key) => {
    const newSet = new Set(selected)
    if (newSet.has(key)) newSet.delete(key)
    else newSet.add(key)
    setSelected(newSet)
  }

  const selectAll = () => {
    setSelected(new Set(items.map(i => i.key)))
  }

  const deselectAll = () => {
    setSelected(new Set())
  }

  return (
    <>
      {msg && (
        <div className='mb-3 p-3 bg-blue-50 border border-blue-200 rounded-xl text-sm text-blue-800'>
          {msg}
        </div>
      )}
      <h3 className='font-semibold mb-4'>Catch Yourself</h3>

      {isAdmin && (
        <div className='mb-4 p-4 border rounded-xl bg-amber-50'>
          <div className='flex items-center gap-3 mb-3'>
            <label className='flex items-center gap-2'>
              <input type='checkbox' checked={rebuild} onChange={e => setRebuild(e.target.checked)} />
              <span className='text-sm'>Rebuild index (destructive)</span>
            </label>
            <button
              onClick={indexFaces}
              disabled={indexBusy}
              className='px-4 py-2 rounded-lg bg-rose-600 text-white text-sm disabled:opacity-50'
            >
              {indexBusy ? 'Indexing…' : rebuild ? 'Rebuild Index ⚠️' : 'Build/Update Index'}
            </button>
          </div>
        </div>
      )}

      <div className='grid md:grid-cols-4 gap-6 mb-4'>
        <div className='grid gap-2 md:col-span-1'>
          <label className='text-sm font-medium text-slate-700'>Event Filter</label>
          <EventDropdown
            events={events}
            selectedEvent={selectedEvent}
            onSelect={setSelectedEvent}
          />
        </div>
        {isAdmin && (
          <>
            <div className='grid gap-1'>
              <label className='text-sm'>Similarity (higher = stricter)</label>
              <input
                type='range'
                min={60}
                max={98}
                value={similarity}
                onChange={e => setSimilarity(Number(e.target.value))}
                className='w-full'
              />
              <span className='text-xs text-neutral-600'>{similarity}%</span>
            </div>
            <div className='grid gap-1'>
              <label className='text-sm'>Max results</label>
              <input
                type='number'
                min={10}
                max={500}
                value={maxResults}
                onChange={e => setMaxResults(Number(e.target.value))}
                className='rounded-xl border px-3 py-2'
              />
            </div>
          </>
        )}
      </div>

      {cached && (
        <div className='mb-4 p-3 bg-green-50 border border-green-200 rounded-xl flex items-center justify-between'>
          <span className='text-sm text-green-800'>Using saved results ({items.length} photos) - No API cost!</span>
          <button
            onClick={() => {
              setCached(false)
              setItems([])
            }}
            className='px-3 py-1 text-sm rounded-lg border bg-white'
          >
            Search Again
          </button>
        </div>
      )}

      {!cached && (
        <div className='mb-4'>
          {hasFaceProfile ? (
            <div className='p-4 bg-green-50 border border-green-200 rounded-xl'>
              <div className='flex items-center justify-between mb-3'>
                <span className='text-sm text-green-800'>✓ Face profile saved</span>
                <button onClick={deleteFaceProfile} className='text-xs text-red-600 underline'>
                  Delete
                </button>
              </div>
              <button
                onClick={() => search(true, selectedEvent)}
                disabled={busy}
                className='w-full px-4 py-2 rounded-lg bg-black text-white disabled:opacity-50'
              >
                <Search size={16} className='inline mr-2' />
                {busy ? 'Searching…' : 'Catch Yourself'}
              </button>
            </div>
          ) : (
            <div>
              <label className='block mb-4'>
                <div className={`border-2 border-dashed rounded-xl p-8 text-center cursor-pointer transition-colors ${
                  file 
                    ? 'border-green-400 bg-green-50 hover:bg-green-100' 
                    : 'border-neutral-300 hover:border-neutral-400 hover:bg-neutral-50'
                }`}>
                  <Upload size={32} className={`mx-auto mb-2 ${file ? 'text-green-600' : 'text-neutral-400'}`} />
                  <p className={`text-sm font-medium ${file ? 'text-green-700' : 'text-neutral-700'}`}>
                    {file ? '✓ Photo selected!' : 'Upload a selfie (clear, front-facing)'}
                  </p>
                  <p className='text-xs text-neutral-500 mt-1'>{file ? file.name : 'Click to choose photo'}</p>
                </div>
                <input type='file' accept='image/*' onChange={e => setFile(e.target.files?.[0] || null)} className='hidden' />
              </label>
              <div className='flex gap-2'>
                <button
                  onClick={() => search(false, selectedEvent)}
                  disabled={busy || !file}
                  className='px-4 py-2 rounded-lg bg-black text-white disabled:opacity-50'
                >
                  <Search size={16} className='inline mr-2' />
                  {busy ? 'Searching…' : 'Search'}
                </button>
                {file && (
                  <button
                    onClick={saveFaceProfile}
                    className='px-4 py-2 rounded-lg border bg-white'
                  >
                    Save Face Profile
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {items.length > 0 && (
        <>
          <div className='mb-4 flex flex-wrap items-center justify-between gap-2'>
            <span className='text-sm font-medium'>Found {items.length} matching photos {selected.size > 0 && `(${selected.size} selected)`}</span>
            <div className='flex gap-2'>
              {selected.size > 0 ? (
                <>
                  <button onClick={deselectAll} className='px-3 py-2 text-sm rounded-lg border bg-white'>
                    Deselect All
                  </button>
                  <button onClick={downloadSelected} className='px-4 py-2 rounded-lg bg-black text-white'>
                    <Download size={16} className='inline mr-2' />
                    Download Selected ({selected.size})
                  </button>
                </>
              ) : (
                <>
                  <button onClick={selectAll} className='px-3 py-2 text-sm rounded-lg border bg-white'>
                    Select All
                  </button>
                  <button onClick={downloadAll} className='px-4 py-2 rounded-lg border bg-white'>
                    <Download size={16} className='inline mr-2' />
                    Download All
                  </button>
                </>
              )}
            </div>
          </div>

          <div className='grid grid-cols-2 md:grid-cols-4 gap-3'>
            {items.slice((page - 1) * itemsPerPage, page * itemsPerPage).map((it, i) => (
              <motion.div
                key={it.key}
                initial={{ opacity: 0, scale: 0.98 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ delay: i * 0.01 }}
                className='relative group'
              >
                <div className='overflow-hidden rounded-xl bg-neutral-100 aspect-[4/3] relative cursor-pointer' onClick={() => toggleSelect(it.key)}>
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
                <div className='mt-2 text-xs text-neutral-600 truncate'>
                  ~{it.similarity.toFixed(1)}% • {it.key.split('/').pop()}
                </div>
              </motion.div>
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
              Page {page} of {Math.ceil(items.length / itemsPerPage)}
            </span>
            <button
              onClick={() => setPage(p => Math.min(Math.ceil(items.length / itemsPerPage), p + 1))}
              disabled={page >= Math.ceil(items.length / itemsPerPage)}
              className='px-4 py-2 rounded-lg border bg-white disabled:opacity-50'
            >
              Next
            </button>
          </div>
          {fullscreen && (
            <div className='fixed inset-0 bg-black/90 z-50 flex items-center justify-center p-4' onClick={() => setFullscreen(null)}>
              <img src={`${API_BASE}api/image/${fullscreen}`} className='max-w-full max-h-full object-contain' alt='' />
              <button className='absolute top-4 right-4 text-white text-4xl' onClick={() => setFullscreen(null)}>&times;</button>
            </div>
          )}
        </>
      )}
    </>
  )
}

function UserUploadTab({ token }) {
  const [msg, setMsg] = useState('')

  const showMsg = (text) => {
    setMsg(text)
    setTimeout(() => setMsg(''), 3000)
  }

  return (
    <>
      {msg && (
        <div className='mb-3 p-3 bg-green-50 border border-green-200 rounded-xl text-sm text-green-800'>
          {msg}
        </div>
      )}
      <h3 className='font-semibold mb-4'>Upload Your Clicks</h3>
      <p className='text-sm text-neutral-600 mb-4'>
        Share photos you clicked during the event. These will be uploaded to a common folder accessible to everyone.
      </p>

      <DirectUpload 
        token={token} 
        event='UserUploads'
        onComplete={() => showMsg('Upload completed!')}
      />

    </>
  )
}

function GuestsTab({ token }) {
  const [guests, setGuests] = useState([])
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')

  const showMsg = (text) => {
    setMsg(text)
    setTimeout(() => setMsg(''), 3000)
  }

  const loadGuests = async () => {
    setBusy(true)
    try {
      const r = await fetch(API_BASE + 'api/admin/guests', {
        headers: { Authorization: `Bearer ${token}` }
      })
      const d = await r.json()
      setGuests(d.guests || [])
    } catch (e) {
      console.error(e)
    } finally {
      setBusy(false)
    }
  }

  useEffect(() => {
    loadGuests()
  }, [token])

  const deleteGuest = async (id, phone, name) => {
    if (!confirm(`Block ${name}? They will see "Too Much Traffic" message on login.`)) return
    try {
      const r = await fetch(API_BASE + 'api/admin/guest', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ id, phone })
      })
      if (!r.ok) throw new Error('Delete failed')
      showMsg(`${name} blocked successfully`)
      loadGuests()
    } catch (e) {
      showMsg(e.message)
    }
  }

  return (
    <>
      {msg && (
        <div className='mb-3 p-3 bg-blue-50 border border-blue-200 rounded-xl text-sm text-blue-800'>
          {msg}
        </div>
      )}
      <h3 className='font-semibold mb-4'>My Guests ({guests.length})</h3>
      {busy ? (
        <div className='text-center py-8 text-neutral-600'>Loading...</div>
      ) : guests.length === 0 ? (
        <div className='text-center py-8 text-neutral-600'>No guests have saved their face profiles yet</div>
      ) : (
        <div className='grid gap-3'>
          {guests.map((g, i) => (
            <div key={g.id} className='p-4 border rounded-xl flex items-center justify-between'>
              <div>
                <div className='font-medium'>{g.name}</div>
                <div className='text-sm text-neutral-600'>{g.phone}</div>
                <div className='text-xs text-neutral-500 mt-1'>Saved: {new Date(g.timestamp).toLocaleString()}</div>
              </div>
              <button
                onClick={() => deleteGuest(g.id, g.phone, g.name)}
                className='px-3 py-2 rounded-lg bg-red-600 text-white text-sm hover:bg-red-700'
              >
                Block
              </button>
            </div>
          ))}
        </div>
      )}
    </>
  )
}


