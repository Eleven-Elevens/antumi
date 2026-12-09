import type { ChatImage } from './chat'

// What the new page attaches to a conversation's first message or to a task, as the Android app's
// new-attachments.ts. Pictures are stored on the computer as they are picked, as in a chat; the
// phone does not send other files yet.

export interface NewImage extends ChatImage {
  name: string
}

// One limit for both sides, a chat's (protocol's MAX_CHAT_IMAGES), so switching sides never leaves
// more than one can carry.
export const NEW_IMAGE_LIMIT = 10
// protocol's MAX_IMAGE_NAME_LENGTH, what a task keeps of a picture's name.
export const MAX_IMAGE_NAME_LENGTH = 120

export function carriedImages(images: NewImage[]): NewImage[] {
  return images.slice(0, NEW_IMAGE_LIMIT)
}

// A task keeps each picture's name.
export interface TaskImageRef {
  id: string
  name: string
}

export function taskImageRefs(images: NewImage[]): TaskImageRef[] {
  return images.map((image: NewImage) => ({ id: image.id, name: image.name.trim().slice(0, MAX_IMAGE_NAME_LENGTH) }))
}

// How many more pictures fit, for the picker.
export function imageRoom(images: NewImage[], uploading: number): number {
  return Math.max(0, NEW_IMAGE_LIMIT - images.length - uploading)
}
