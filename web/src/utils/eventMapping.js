export const getDisplayName = (eventName) => {
  if (eventName === 'UserUploads') return 'Guest Uploads'
  return eventName
}

export const getS3Name = (displayName) => {
  if (displayName === 'Guest Uploads') return 'UserUploads'
  return displayName
}
