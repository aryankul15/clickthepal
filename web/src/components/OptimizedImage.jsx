import React, { useState, useEffect, useRef } from 'react'

export default function OptimizedImage({ src, alt, className, onClick }) {
  const [loaded, setLoaded] = useState(false)
  const [inView, setInView] = useState(false)
  const imgRef = useRef(null)

  useEffect(() => {
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setInView(true)
          observer.disconnect()
        }
      },
      { rootMargin: '200px' }
    )

    if (imgRef.current) {
      observer.observe(imgRef.current)
    }

    return () => observer.disconnect()
  }, [])

  return (
    <div ref={imgRef} className={className} onClick={onClick}>
      {inView && (
        <img
          src={src}
          alt={alt}
          loading='lazy'
          onLoad={() => setLoaded(true)}
          className={`w-full h-full object-cover transition-opacity duration-300 ${
            loaded ? 'opacity-100' : 'opacity-0'
          }`}
        />
      )}
      {!loaded && (
        <div className='w-full h-full bg-neutral-200 animate-pulse' />
      )}
    </div>
  )
}
