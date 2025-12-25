import 'dotenv/config'
import express from 'express'
import cors from 'cors'
import jwt from 'jsonwebtoken'
import multer from 'multer'
import rateLimit from 'express-rate-limit'
import Archiver from 'archiver'
import pLimit from 'p-limit'
import exifParser from 'exif-parser'
import { RekognitionClient, CreateCollectionCommand, DeleteCollectionCommand, DescribeCollectionCommand, ListFacesCommand, IndexFacesCommand, SearchFacesByImageCommand } from '@aws-sdk/client-rekognition'
import { S3Client, GetObjectCommand, ListObjectsV2Command, PutObjectCommand } from '@aws-sdk/client-s3'
import { getSignedUrl } from '@aws-sdk/s3-request-presigner'
import fs from 'fs'
import path from 'path'
import crypto from 'crypto'
import { log } from 'console'
import sharp from 'sharp'

const PORT = process.env.PORT || 8787
const AWS_REGION = process.env.AWS_REGION || 'us-east-1'
const S3_BUCKET = process.env.S3_BUCKET
const EVENTS_PREFIX = (process.env.EVENTS_PREFIX || '').replace(/\/$/,'')
const JWT_SECRET = process.env.JWT_SECRET || 'dev-secret'
const SHARED_PASSWORD = process.env.SHARED_PASSWORD || 'change-me'
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'admin123'
const ADMIN_PHONE = process.env.ADMIN_PHONE || '1234567890'
const CACHE_DIR = process.env.CACHE_DIR || 'user_cache'
const BLOCKED_FILE = path.join(CACHE_DIR, 'blocked_users.json')

const app = express()
app.use((req, res, next) => {
  req.setTimeout(3600000)
  res.setTimeout(3600000)
  next()
})

const LOG_FILE = path.join(CACHE_DIR, 'server.log')
const logToFile = (msg) => {
  const timestamp = new Date().toISOString()
  fs.appendFileSync(LOG_FILE, `${timestamp} - ${msg}\n`)
}

app.use(express.json())
app.use(cors({ origin: process.env.CORS_ORIGIN?.split(',') || '*' }))

if (!S3_BUCKET) {
  console.error('S3_BUCKET not set')
  process.exit(1)
}

const rek = new RekognitionClient({ region: AWS_REGION })
const s3 = new S3Client({ region: AWS_REGION })
const upload = multer({ 
  storage: multer.memoryStorage(), 
  limits: { fileSize: 100 * 1024 * 1024 }
})
const adminUpload = multer({ 
  storage: multer.memoryStorage(), 
  limits: { fileSize: 200 * 1024 * 1024 }
})

if (!fs.existsSync(CACHE_DIR)) fs.mkdirSync(CACHE_DIR, { recursive: true })

logToFile('='.repeat(80))
logToFile(`Server starting - Port: ${PORT}, S3 Bucket: ${S3_BUCKET}, Region: ${AWS_REGION}`)
logToFile('='.repeat(80))

app.use((req, res, next) => {
  logToFile(`${req.method} ${req.path} - IP: ${req.ip}`)
  next()
})

app.post('/api/auth/login', (req, res) => {
  const { name, phone, username, password, isAdmin } = req.body || {}
  logToFile(`Login attempt - isAdmin: ${isAdmin}, phone: ${phone}, username: ${username}`)
  
  const blockedUsers = fs.existsSync(BLOCKED_FILE) ? JSON.parse(fs.readFileSync(BLOCKED_FILE, 'utf8')) : []
  const identifier = isAdmin ? phone : username
  if (blockedUsers.includes(identifier)) {
    logToFile(`BLOCKED: Login attempt from blocked user - ${identifier}`)
    return res.status(503).json({ error: 'Too Much Traffic, Come back later' })
  }
  
  if (isAdmin) {
    if (!phone || !password) {
      logToFile(`ERROR: Admin login missing fields`)
      return res.status(400).json({ error: 'Missing fields' })
    }
    if (phone !== ADMIN_PHONE || password !== ADMIN_PASSWORD) {
      logToFile(`ERROR: Failed admin login - phone: ${phone}`)
      return res.status(401).json({ error: 'Invalid admin credentials' })
    }
    logToFile(`SUCCESS: Admin login - ${phone}`)
    const token = jwt.sign({ sub: phone, name: 'Admin', isAdmin: true }, JWT_SECRET, { expiresIn: '7d' })
    return res.json({ token, isAdmin: true })
  }
  
  if (!name || !username || !password) {
    logToFile(`ERROR: User login missing fields - name: ${name}, username: ${username}`)
    return res.status(400).json({ error: 'Missing fields' })
  }
  if (password !== SHARED_PASSWORD) {
    logToFile(`ERROR: Failed user login - ${name} (@${username})`)
    return res.status(401).json({ error: 'Invalid password' })
  }
  logToFile(`SUCCESS: User login - ${name} (@${username})`)
  const token = jwt.sign({ sub: username, name, isAdmin: false }, JWT_SECRET, { expiresIn: '7d' })
  res.json({ token, isAdmin: false })
})

function auth(req, res, next) {
  const h = req.headers['authorization'] || ''
  const token = h.startsWith('Bearer ') ? h.slice(7) : null
  if (!token) {
    logToFile(`ERROR: Auth failed - No token provided for ${req.path}`)
    return res.status(401).json({ error: 'Unauthorized' })
  }
  try { 
    req.user = jwt.verify(token, JWT_SECRET)
    next()
  } catch (e) { 
    logToFile(`ERROR: Auth failed - Invalid token for ${req.path}: ${e.message}`)
    return res.status(401).json({ error: 'Invalid token' })
  }
}

// Rate limiting disabled for better performance
// const limiter = rateLimit({ windowMs: 60_000, max: 60 })
// app.use('/api/', limiter)

function collectionIdForEvent(event) {
  const safe = event.replace(/[^a-zA-Z0-9-_]/g, '-').toLowerCase()
  return `clickthepal-${safe}`
}

async function listEventFolders() {
  const prefixes = new Set()
  const params = { Bucket: S3_BUCKET, Delimiter: '/' }
  if (EVENTS_PREFIX) params.Prefix = EVENTS_PREFIX + '/'
  let ContinuationToken
  do {
    const resp = await s3.send(new ListObjectsV2Command({ ...params, ContinuationToken }))
    for (const cp of (resp.CommonPrefixes || [])) {
      let p = cp.Prefix
      if (EVENTS_PREFIX && p.startsWith(EVENTS_PREFIX + '/')) p = p.slice(EVENTS_PREFIX.length + 1)
      p = p.replace(/\/$/, '')
      if (p) prefixes.add(p)
    }
    ContinuationToken = resp.NextContinuationToken
  } while (ContinuationToken)
  return Array.from(prefixes).sort()
}

app.get('/api/events', async (req, res) => {
  try {
    const folders = await listEventFolders()
    const uniqueFolders = [...new Set(['UserUploads', ...folders])]
    logToFile(`SUCCESS: Returned ${uniqueFolders.length} events`)
    res.json({ events: uniqueFolders })
  } catch (e) { 
    logToFile(`ERROR: Failed to fetch events - ${e.message}`)
    res.status(500).json({ error: String(e) }) 
  }
})

async function listImages(event) {
  const keys = []
  const prefixFull = EVENTS_PREFIX ? `${EVENTS_PREFIX}/${event}` : event
  let ContinuationToken
  do {
    const resp = await s3.send(new ListObjectsV2Command({ Bucket: S3_BUCKET, Prefix: prefixFull.replace(/\/$/,'') + '/' , ContinuationToken }))
    for (const obj of (resp.Contents || [])) {
      const k = obj.Key
      if (k.toLowerCase().match(/\.(jpg|jpeg|png|webp)$/)) keys.push(k)
    }
    ContinuationToken = resp.NextContinuationToken
  } while (ContinuationToken)
  return keys
}

async function ensureCollection(rebuild, event) {
  const CollectionId = collectionIdForEvent(event)
  if (rebuild) {
    try { await rek.send(new DeleteCollectionCommand({ CollectionId })) } catch {}
  }
  try { await rek.send(new DescribeCollectionCommand({ CollectionId })) }
  catch { await rek.send(new CreateCollectionCommand({ CollectionId })) }
  return CollectionId
}

app.post('/api/admin/index', auth, express.urlencoded({ extended: true }), async (req, res) => {
  if (!req.user.isAdmin) {
    logToFile(`ERROR: Non-admin tried to index - user: ${req.user.name}`)
    return res.status(403).json({ error: 'Admin only' })
  }
  const { event, rebuild } = req.body || {}
  if (!event) {
    logToFile(`ERROR: Index missing event`)
    return res.status(400).json({ error: 'Missing event' })
  }
  try {
    logToFile(`Starting index for event: ${event}, rebuild: ${rebuild}`)
    const CollectionId = await ensureCollection(rebuild === 'true', event)
    const keys = await listImages(event)
    logToFile(`Found ${keys.length} images to potentially index`)
    
    let existing = new Set()
    if (rebuild !== 'true') {
      let NextToken
      do {
        const resp = await rek.send(new ListFacesCommand({ CollectionId, MaxResults: 4096, NextToken }))
        for (const f of (resp.Faces || [])) {
          if (f.ExternalImageId) existing.add(f.ExternalImageId)
        }
        NextToken = resp.NextToken
      } while (NextToken)
      logToFile(`Found ${existing.size} existing faces in collection`)
    }
    
    const toIndex = keys.filter(k => rebuild === 'true' || !existing.has(k))
    logToFile(`Indexing ${toIndex.length} images`)
    const limit = pLimit(8)
    let facesAdded = 0
    const tasks = toIndex.map(key => limit(async () => {
      try {
        const out = await rek.send(new IndexFacesCommand({
          CollectionId, Image: { S3Object: { Bucket: S3_BUCKET, Name: key } },
          ExternalImageId: key, QualityFilter: 'AUTO', MaxFaces: 100
        }))
        facesAdded += (out.FaceRecords || []).length
        return true
      } catch (e) { 
        logToFile(`ERROR: Failed to index ${key} - ${e.message}`)
        return false 
      }
    }))
    await Promise.allSettled(tasks)
    logToFile(`SUCCESS: Indexed ${toIndex.length} images, added ${facesAdded} faces`)
    res.json({ indexedImages: toIndex.length, indexedFaces: facesAdded, collectionId: CollectionId })
  } catch (e) {
    logToFile(`ERROR: Index failed for ${event} - ${e.message}`)
    res.status(500).json({ error: String(e) })
  }
})

app.get('/api/admin/faces', auth, async (req, res) => {
  if (!req.user.isAdmin) return res.status(403).json({ error: 'Admin only' })
  const event = req.query.event
  if (!event) return res.status(400).json({ error: 'Missing event' })
  const CollectionId = await ensureCollection(false, event)
  try {
    const d = await rek.send(new DescribeCollectionCommand({ CollectionId }))
    res.json({ faceCount: d.FaceCount || 0, collectionId: CollectionId, createdAt: d.CreationTimestamp })
  } catch (e) {
    res.status(500).json({ error: String(e) })
  }
})

function extractExifTimestamp(buffer) {
  try {
    const parser = exifParser.create(buffer)
    const result = parser.parse()
    if (result.tags?.DateTimeOriginal) {
      return result.tags.DateTimeOriginal * 1000
    }
  } catch {}
  return null
}

app.post('/api/presigned-urls', auth, async (req, res) => {
  const { files, event } = req.body || {}
  if (!Array.isArray(files) || files.length === 0 || !event) {
    return res.status(400).json({ error: 'Missing fields' })
  }
  if (!req.user.isAdmin && event !== 'UserUploads') {
    return res.status(403).json({ error: 'Users can only upload to UserUploads' })
  }
  try {
    const urls = await Promise.all(files.map(async ({ name, type }) => {
      const timestamp = Date.now()
      const key = `${event}/${timestamp}_${name}`
      const command = new PutObjectCommand({
        Bucket: S3_BUCKET,
        Key: key,
        ContentType: type
      })
      const url = await getSignedUrl(s3, command, { expiresIn: 3600 })
      return { name, key, url }
    }))
    logToFile(`Generated ${urls.length} presigned URLs for ${req.user.name} to ${event}`)
    res.json({ urls })
  } catch (e) {
    logToFile(`ERROR: Failed to generate presigned URLs - ${e.message}`)
    res.status(500).json({ error: String(e) })
  }
})

app.post('/api/admin/upload', auth, adminUpload.array('files', 1000), async (req, res) => {
  if (!req.user.isAdmin) {
    logToFile(`ERROR: Non-admin tried to upload - user: ${req.user.name}`)
    return res.status(403).json({ error: 'Admin only' })
  }
  const { event } = req.body || {}
  if (!event || !req.files || req.files.length === 0) {
    logToFile(`ERROR: Admin upload missing fields - event: ${event}, files: ${req.files?.length || 0}`)
    return res.status(400).json({ error: 'Missing fields' })
  }
  logToFile(`Admin uploading ${req.files.length} files to ${event}`)
  let success = 0
  const limit = pLimit(4)
  const tasks = req.files.map(file => limit(async () => {
    try {
      const exifTimestamp = extractExifTimestamp(file.buffer)
      const capturedAt = exifTimestamp || Date.now()
      const timestamp = new Date(capturedAt).getTime()
      
      const key = `${event}/${timestamp}_${file.originalname}`
      await s3.send(new PutObjectCommand({ 
        Bucket: S3_BUCKET, 
        Key: key, 
        Body: file.buffer
      }))
      success++
    } catch (e) { 
      logToFile(`ERROR: Failed to upload ${file.originalname} - ${e.message}`)
    }
  }))
  await Promise.allSettled(tasks)
  logToFile(`SUCCESS: Admin uploaded ${success}/${req.files.length} files to ${event}`)
  res.json({ success, total: req.files.length })
})

app.post('/api/user/upload', auth, upload.array('files', 50), async (req, res) => {
  if (req.user.isAdmin) {
    logToFile(`ERROR: Admin tried to use user upload`)
    return res.status(403).json({ error: 'Use admin upload' })
  }
  if (!req.files || req.files.length === 0) {
    logToFile(`ERROR: User upload missing files - user: ${req.user.name}`)
    return res.status(400).json({ error: 'Missing files' })
  }
  
  logToFile(`User upload: ${req.user.name} (${req.user.sub}) - ${req.files.length} files`)
  
  let success = 0
  const limit = pLimit(4)
  const tasks = req.files.map(file => limit(async () => {
    try {
      const exifTimestamp = extractExifTimestamp(file.buffer)
      const metadata = {}
      if (exifTimestamp) metadata.capturedAt = new Date(exifTimestamp).toISOString()
      
      const timestamp = Date.now()
      const key = `UserUploads/${timestamp}_${file.originalname}`
      await s3.send(new PutObjectCommand({ 
        Bucket: S3_BUCKET, 
        Key: key, 
        Body: file.buffer,
        Metadata: metadata
      }))
      success++
    } catch (e) { 
      logToFile(`ERROR: Failed to upload ${file.originalname} - ${e.message}`)
    }
  }))
  await Promise.allSettled(tasks)
  logToFile(`SUCCESS: User uploaded ${success}/${req.files.length} files`)
  res.json({ success, total: req.files.length })
})

app.post('/api/admin/create-event', auth, async (req, res) => {
  if (!req.user.isAdmin) return res.status(403).json({ error: 'Admin only' })
  const { event } = req.body || {}
  if (!event) return res.status(400).json({ error: 'Missing event name' })
  try {
    await s3.send(new PutObjectCommand({ Bucket: S3_BUCKET, Key: `${event}/.placeholder`, Body: Buffer.from('') }))
    res.json({ success: true })
  } catch (e) {
    res.status(500).json({ error: String(e) })
  }
})

app.delete('/api/admin/photo', auth, async (req, res) => {
  if (!req.user.isAdmin) return res.status(403).json({ error: 'Admin only' })
  const { key } = req.body || {}
  if (!key) return res.status(400).json({ error: 'Missing key' })
  try {
    const { DeleteObjectCommand } = await import('@aws-sdk/client-s3')
    await s3.send(new DeleteObjectCommand({ Bucket: S3_BUCKET, Key: key.replace(/:/g, '/') }))
    res.json({ success: true })
  } catch (e) {
    res.status(500).json({ error: String(e) })
  }
})

app.get('/api/admin/guests', auth, async (req, res) => {
  if (!req.user.isAdmin) return res.status(403).json({ error: 'Admin only' })
  try {
    const files = fs.readdirSync(CACHE_DIR).filter(f => f.startsWith('face_'))
    const guests = files.map(f => {
      try {
        const data = JSON.parse(fs.readFileSync(path.join(CACHE_DIR, f), 'utf8'))
        return { 
          id: f, 
          name: data.name || 'Unknown',
          phone: data.phone || 'N/A',
          timestamp: data.timestamp 
        }
      } catch { return null }
    }).filter(Boolean)
    res.json({ guests })
  } catch (e) {
    res.status(500).json({ error: String(e) })
  }
})

app.delete('/api/admin/guest', auth, async (req, res) => {
  if (!req.user.isAdmin) return res.status(403).json({ error: 'Admin only' })
  const { id, phone } = req.body || {}
  if (!id || !phone) return res.status(400).json({ error: 'Missing fields' })
  try {
    const facePath = path.join(CACHE_DIR, id)
    if (fs.existsSync(facePath)) fs.unlinkSync(facePath)
    
    const blockedUsers = fs.existsSync(BLOCKED_FILE) ? JSON.parse(fs.readFileSync(BLOCKED_FILE, 'utf8')) : []
    if (!blockedUsers.includes(phone)) {
      blockedUsers.push(phone)
      fs.writeFileSync(BLOCKED_FILE, JSON.stringify(blockedUsers))
    }
    
    logToFile(`SUCCESS: Admin deleted guest profile and blocked - ${phone}`)
    res.json({ success: true })
  } catch (e) {
    logToFile(`ERROR: Failed to delete guest - ${e.message}`)
    res.status(500).json({ error: String(e) })
  }
})

function getCacheKey(name, phone, event) {
  return crypto.createHash('md5').update(`${name}_${phone}_${event}`.toLowerCase()).digest('hex')
}

function getUserFaceKey(name, phone) {
  return crypto.createHash('md5').update(`${name}_${phone}`.toLowerCase()).digest('hex')
}

app.get('/api/face-profile', auth, async (req, res) => {
  const faceKey = getUserFaceKey(req.user.name, req.user.sub)
  const facePath = path.join(CACHE_DIR, `face_${faceKey}.json`)
  if (fs.existsSync(facePath)) {
    const data = JSON.parse(fs.readFileSync(facePath, 'utf8'))
    logToFile(`Face profile exists for ${req.user.name}`)
    return res.json({ hasFace: true, timestamp: data.timestamp })
  }
  logToFile(`No face profile for ${req.user.name}`)
  res.json({ hasFace: false })
})

app.post('/api/face-profile', auth, upload.single('file'), async (req, res) => {
  if (!req.file) {
    logToFile(`ERROR: Face profile save missing file - user: ${req.user.name}`)
    return res.status(400).json({ error: 'Missing file' })
  }
  try {
    const faceKey = getUserFaceKey(req.user.name, req.user.sub)
    const facePath = path.join(CACHE_DIR, `face_${faceKey}.json`)
    fs.writeFileSync(facePath, JSON.stringify({ 
      name: req.user.name,
      phone: req.user.sub,
      imageData: req.file.buffer.toString('base64'),
      timestamp: new Date().toISOString() 
    }))
    logToFile(`SUCCESS: Face profile saved for ${req.user.name}`)
    res.json({ success: true })
  } catch (e) {
    logToFile(`ERROR: Failed to save face profile for ${req.user.name} - ${e.message}`)
    res.status(500).json({ error: String(e) })
  }
})

app.delete('/api/face-profile', auth, async (req, res) => {
  const faceKey = getUserFaceKey(req.user.name, req.user.sub)
  const facePath = path.join(CACHE_DIR, `face_${faceKey}.json`)
  if (fs.existsSync(facePath)) {
    fs.unlinkSync(facePath)
    logToFile(`SUCCESS: Deleted face profile for ${req.user.name}`)
  } else {
    logToFile(`No face profile to delete for ${req.user.name}`)
  }
  res.json({ success: true })
})

app.get('/api/cache', auth, async (req, res) => {
  const { event } = req.query
  if (!event) {
    logToFile(`ERROR: Cache request missing event - user: ${req.user.name}`)
    return res.status(400).json({ error: 'Missing event' })
  }
  const cacheKey = getCacheKey(req.user.name, req.user.sub, event)
  const cachePath = path.join(CACHE_DIR, `${cacheKey}.json`)
  if (fs.existsSync(cachePath)) {
    const data = JSON.parse(fs.readFileSync(cachePath, 'utf8'))
    logToFile(`Cache hit for ${req.user.name} in ${event} - ${data.matches.length} matches`)
    return res.json({ cached: true, matches: data.matches, timestamp: data.timestamp })
  }
  logToFile(`Cache miss for ${req.user.name} in ${event}`)
  res.json({ cached: false })
})

app.post('/api/search', auth, upload.single('file'), async (req, res) => {
  const { event, useSavedFace } = req.body || {}
  let { similarity, maxResults } = req.body || {}
  if (!event) {
    logToFile(`ERROR: Search missing event - user: ${req.user.name}`)
    return res.status(400).json({ error: 'Missing event' })
  }
  
  logToFile(`Search: ${req.user.name} (${req.user.sub}) in ${event} - saved:${useSavedFace}`)
  
  let imageBuffer
  if (useSavedFace === 'true') {
    const faceKey = getUserFaceKey(req.user.name, req.user.sub)
    const facePath = path.join(CACHE_DIR, `face_${faceKey}.json`)
    if (!fs.existsSync(facePath)) {
      logToFile(`ERROR: No saved face profile for ${req.user.name}`)
      return res.status(400).json({ error: 'No saved face profile' })
    }
    const data = JSON.parse(fs.readFileSync(facePath, 'utf8'))
    imageBuffer = Buffer.from(data.imageData, 'base64')
  } else {
    if (!req.file) {
      logToFile(`ERROR: Search missing file - user: ${req.user.name}`)
      return res.status(400).json({ error: 'Missing file' })
    }
    imageBuffer = req.file.buffer
  }
  
  similarity = Math.max(0, Math.min(100, Number(similarity || 75)))
  maxResults = Math.max(10, Math.min(500, Number(maxResults || 120)))
  const CollectionId = await ensureCollection(false, event)
  try {
    const out = await rek.send(new SearchFacesByImageCommand({
      CollectionId,
      Image: { Bytes: imageBuffer },
      FaceMatchThreshold: similarity,
      MaxFaces: Math.min(2000, maxResults * 3)
    }))
    const perImage = new Map()
    for (const m of (out.FaceMatches || [])) {
      const key = m.Face?.ExternalImageId
      const sim = m.Similarity || 0
      if (!key) continue
      if (!perImage.has(key) || sim > perImage.get(key)) perImage.set(key, sim)
    }
    const items = Array.from(perImage.entries()).sort((a,b)=>b[1]-a[1]).slice(0, maxResults).map(([key, similarity])=>({ key, similarity }))
    
    if (!req.user.isAdmin) {
      const cacheKey = getCacheKey(req.user.name, req.user.sub, event)
      const cachePath = path.join(CACHE_DIR, `${cacheKey}.json`)
      fs.writeFileSync(cachePath, JSON.stringify({ matches: items, timestamp: new Date().toISOString() }))
    }
    
    logToFile(`SUCCESS: Search found ${items.length} matches for ${req.user.name} in ${event}`)
    res.json({ items })
  } catch (e) {
    logToFile(`ERROR: Search failed for ${req.user.name} in ${event} - ${e.message}`)
    res.status(500).json({ error: String(e) })
  }
})

app.get('/api/images', auth, async (req, res) => {
  try {
    logToFile(`Fetching images for user: ${req.user.name}`)
    const allKeys = []
    let ContinuationToken
    do {
      const resp = await s3.send(new ListObjectsV2Command({ Bucket: S3_BUCKET, ContinuationToken }))
      for (const obj of (resp.Contents || [])) {
        const k = obj.Key
        if (k.toLowerCase().match(/\.(jpg|jpeg|png|webp)$/) && !k.endsWith('/.placeholder')) {
          const parts = k.split('/')
          const filename = parts[parts.length - 1]
          const timestampMatch = filename.match(/^(\d{13})_/)
          const capturedAt = timestampMatch ? parseInt(timestampMatch[1]) : new Date(obj.LastModified).getTime()
          
          allKeys.push({
            key: k,
            name: filename.replace(/^\d{13}_/, ''),
            event: parts.length > 1 ? parts[0] : 'Root',
            lastModified: obj.LastModified,
            capturedAt: new Date(capturedAt).toISOString(),
            size: obj.Size
          })
        }
      }
      ContinuationToken = resp.NextContinuationToken
    } while (ContinuationToken)
    
    allKeys.sort((a, b) => new Date(b.capturedAt) - new Date(a.capturedAt))
    logToFile(`SUCCESS: Returned ${allKeys.length} images`)
    res.json({ items: allKeys })
  } catch (e) {
    logToFile(`ERROR: Failed to fetch images - ${e.message}`)
    res.status(500).json({ error: String(e) })
  }
})

app.get('/api/image/:key(*)', async (req, res) => {
  try {
    let key = decodeURIComponent(req.params.key)
    key = key.replace(/:/g, '/')
    const thumbnail = req.query.thumb === 'true'
    
    if (thumbnail) {
      const cacheKey = crypto.createHash('md5').update(key).digest('hex')
      const cachePath = path.join(CACHE_DIR, `thumb_${cacheKey}.jpg`)
      
      if (fs.existsSync(cachePath)) {
        return res.sendFile(path.resolve(cachePath))
      }
      
      const obj = await s3.send(new GetObjectCommand({ Bucket: S3_BUCKET, Key: key }))
      const buffer = await streamToBuffer(obj.Body)
      const resized = await sharp(buffer).resize(400, 400, { fit: 'cover' }).jpeg({ quality: 80 }).toBuffer()
      fs.writeFileSync(cachePath, resized)
      return res.type('image/jpeg').send(resized)
    }
    
    const command = new GetObjectCommand({ Bucket: S3_BUCKET, Key: key })
    const url = await getSignedUrl(s3, command, { expiresIn: 3600 })
    res.redirect(url)
  } catch (e) {
    logToFile(`ERROR: Image not found - ${req.params.key} - ${e.message}`)
    res.status(404).send('Image not found')
  }
})

async function streamToBuffer(stream) {
  const chunks = []
  for await (const chunk of stream) chunks.push(chunk)
  return Buffer.concat(chunks)
}

app.get('/api/image-url/:key(*)', async (req, res) => {
  try {
    let key = decodeURIComponent(req.params.key)
    key = key.replace(/:/g, '/')
    const command = new GetObjectCommand({ Bucket: S3_BUCKET, Key: key })
    const url = await getSignedUrl(s3, command, { expiresIn: 3600 })
    res.json({ url })
  } catch (e) {
    logToFile(`ERROR: Failed to generate image URL - ${req.params.key} - ${e.message}`)
    res.status(500).json({ error: String(e) })
  }
})

app.post('/api/download', auth, async (req, res) => {
  const { keys, event } = req.body || {}
  if (!Array.isArray(keys) || keys.length === 0) {
    logToFile(`ERROR: Download missing keys - user: ${req.user.name}`)
    return res.status(400).json({ error: 'No keys' })
  }
  logToFile(`Download: ${req.user.name} requesting ${keys.length} files from ${event}`)
  res.setHeader('Content-Type', 'application/zip')
  res.setHeader('Content-Disposition', `attachment; filename="my_photos_${event || 'event'}_${Date.now()}.zip"`)
  const archive = Archiver('zip', { zlib: { level: 9 } })
  archive.on('error', err => {
    logToFile(`ERROR: Archive failed - ${err.message}`)
    res.status(500).end(String(err))
  })
  archive.pipe(res)
  let added = 0
  for (const key of keys) {
    try {
      const obj = await s3.send(new GetObjectCommand({ Bucket: S3_BUCKET, Key: key }))
      archive.append(obj.Body, { name: key.split('/').pop() })
      added++
    } catch (e) {
      logToFile(`ERROR: Failed to add ${key} to zip - ${e.message}`)
    }
  }
  archive.finalize()
  logToFile(`SUCCESS: Download completed - ${added}/${keys.length} files`)
})

app.listen(PORT, () => {
  const msg = `ClickThePal server running on :${PORT}`
  console.log(msg)
  logToFile(msg)
  logToFile('Server ready to accept connections')
})

process.on('SIGTERM', () => {
  logToFile('SIGTERM received - Server shutting down')
  process.exit(0)
})

process.on('SIGINT', () => {
  logToFile('SIGINT received - Server shutting down')
  process.exit(0)
})

process.on('uncaughtException', (err) => {
  logToFile(`FATAL: Uncaught exception - ${err.message}\n${err.stack}`)
  process.exit(1)
})

process.on('unhandledRejection', (reason, promise) => {
  logToFile(`FATAL: Unhandled rejection at ${promise} - ${reason}`)
})
