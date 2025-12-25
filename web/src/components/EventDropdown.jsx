import React, { useState, useRef, useEffect } from 'react'
import { Calendar } from 'lucide-react'
import { getDisplayName, getS3Name } from '../utils/eventMapping'

export default function EventDropdown({ events, selectedEvent, onSelect, showAllOption = true }) {
  const [isOpen, setIsOpen] = useState(false)
  const [hoveredIndex, setHoveredIndex] = useState(null)
  const dropdownRef = useRef(null)

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target)) {
        setIsOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  const eventOptions = events.map(e => ({ value: e, label: getDisplayName(e) }))
  const allEvents = showAllOption ? [{ value: 'all', label: 'All Events' }, ...eventOptions] : eventOptions
  const selectedLabel = allEvents.find(e => e.value === selectedEvent)?.label || getDisplayName(selectedEvent)

  return (
    <div className='relative' ref={dropdownRef}>
      <button
        onClick={() => setIsOpen(!isOpen)}
        className='w-full rounded-2xl px-5 py-3 bg-white/80 backdrop-blur-sm border border-gray-200 shadow-lg hover:shadow-xl focus:outline-none transition-all duration-300 cursor-pointer font-medium text-slate-700 flex items-center justify-center gap-2'
      >
        <Calendar size={18} className='text-gray-600' />
        {selectedLabel}
      </button>

      {isOpen && (
        <div className='absolute top-full mt-2 w-full min-w-[280px] bg-white/95 backdrop-blur-md rounded-3xl shadow-2xl border border-gray-100 overflow-hidden z-50'>
          <div className='py-2 max-h-80 overflow-y-auto'>
            {allEvents.map((event, idx) => (
              <div
                key={event.value}
                onClick={() => {
                  onSelect(event.value)
                  setIsOpen(false)
                }}
                onMouseEnter={() => setHoveredIndex(idx)}
                onMouseLeave={() => setHoveredIndex(null)}
                className={`px-4 py-3 mx-2 my-1 rounded-2xl cursor-pointer transition-all duration-200 flex items-center gap-3 ${
                  hoveredIndex === idx || selectedEvent === event.value
                    ? 'bg-gradient-to-r from-orange-100 to-amber-100 text-orange-600'
                    : 'text-gray-700'
                }`}
              >
                <Calendar size={20} className={hoveredIndex === idx || selectedEvent === event.value ? 'text-orange-500' : 'text-gray-500'} />
                <span className='font-medium'>{event.label}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
