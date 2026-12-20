// Validate the same PNG structure and viewport on capture and saved-result replay.
import { lstatSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { crc32, inflateSync } from 'node:zlib'

export type Screens = { desktop?: string, mobile?: string }
export type UnattemptedViewports = 'both' | keyof Screens

type Capture = { state: 'absent' } | { state: 'invalid' } | { state: 'captured', screens: Screens }

export function readScreens(dir?: string): Capture {
  if (!dir) return { state: 'absent' }
  const desktop = join(dir, 'desktop.png'), mobile = join(dir, 'mobile.png')
  const files = [desktop, mobile].map(path => lstatSync(path, { throwIfNoEntry: false }))
  if (files.every(f => !f)) return { state: 'absent' }
  if (files.some(f => f && !f.isFile())) return { state: 'invalid' }
  return { state: 'captured', screens: {
    desktop: files[0] && readFileSync(desktop, 'base64'),
    mobile: files[1] && readFileSync(mobile, 'base64')
  } }
}

function png(source: unknown, width: number, height: number) {
  if (typeof source !== 'string') return false
  const bytes = Buffer.from(source, 'base64')
  if (bytes.length < 57 || bytes.toString('hex', 0, 8) !== '89504e470d0a1a0a' ||
      bytes.readUInt32BE(8) !== 13 || bytes.toString('latin1', 12, 16) !== 'IHDR' ||
      bytes.readUInt32BE(16) !== width || bytes.readUInt32BE(20) < height) return false
  // Browser screenshots use 8-bit, non-interlaced grayscale or RGB, optionally with alpha.
  const channels = [1, 0, 3, 0, 2, 0, 4][bytes[25]]
  if (!channels || bytes[24] !== 8 || bytes[26] || bytes[27] || bytes[28]) return false
  const stride = width * channels + 1
  const expected = stride * bytes.readUInt32BE(20)
  if (expected > 128 * 1024 * 1024) return false
  const chunks: Buffer[] = []
  let finished = false
  for (let i = 8; i + 12 <= bytes.length;) {
    const size = bytes.readUInt32BE(i)
    const end = i + 8 + size
    if (end + 4 > bytes.length || crc32(bytes.subarray(i + 4, end)) !== bytes.readUInt32BE(end)) return false
    const type = bytes.toString('latin1', i + 4, i + 8)
    const data = bytes.subarray(i + 8, end)
    i = end + 4
    if (type === 'IHDR' && i === 33) continue
    if (type === 'IDAT') {
      if (finished) return false
      chunks.push(data)
      continue
    }
    if (type === 'IEND') {
      if (size || i !== bytes.length || !chunks.length) return false
      try {
        const rows = inflateSync(Buffer.concat(chunks), { maxOutputLength: expected })
        if (rows.length !== expected) return false
        for (let pos = 0; pos < rows.length; pos += stride) if (rows[pos] > 4) return false
        return true
      } catch { return false }
    }
    if (!/^[a-z][a-zA-Z][A-Z][a-zA-Z]$/.test(type)) return false
    if (chunks.length) finished = true
  }
  return false
}

export function validScreens(screens?: Screens, unattempted?: UnattemptedViewports) {
  if (unattempted === 'both') return screens === undefined
  if (!screens || typeof screens !== 'object') return false
  if (unattempted === 'desktop') return screens.desktop === undefined && png(screens.mobile, 390, 844)
  if (unattempted === 'mobile') return screens.mobile === undefined && png(screens.desktop, 1440, 900)
  return unattempted === undefined && png(screens.desktop, 1440, 900) && png(screens.mobile, 390, 844)
}
