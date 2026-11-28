// @ts-nocheck
/**
 * Desktop-only repair for the DSH Electron main process.
 *
 * The desktop app does not use the native/browse picker backends: its preload
 * exposes `__DSH_DIRECTORY_PICKER__`, and `resources/app.asar` `lib/main.js`
 * calls `dialog.showOpenDialog` without a `defaultPath`. A host plugin cannot
 * reach that Electron dialog, so the only in-product fix is a byte-for-byte
 * size-preserving patch of that one call site inside app.asar.
 *
 * The patch reads `~/.dsh/workspace-default-dir.json` at picker-open time, so
 * changing the setting later needs no further asar edit. It takes effect on
 * the next DSH start (the running main process already loaded main.js).
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'

const ENTRY = 'lib/main.js'
const CALL = 'dialog.showOpenDialog(window, { properties: ["openDirectory", "createDirectory"] })'
const IMPORT_LINE = 'import { existsSync as __existsSync, readFileSync as __readFileSync } from "node:fs";\n'
const PATCHED_CALL = 'dialog.showOpenDialog(window, { defaultPath: (() => { try { const __p = JSON.parse(__readFileSync(join(homedir(), ".dsh", "workspace-default-dir.json"), "utf8")).initialDir; return typeof __p === "string" && __existsSync(__p) ? __p : void 0; } catch { return void 0; } })(), properties: ["openDirectory", "createDirectory"] })'
const MARKER = 'defaultPath: (() =>'

/** Location of the rollback copy of the unpatched main.js entry. */
export function desktopBackupPath() {
  return path.join(os.homedir(), '.dsh', 'workspace-default-dir-main.js.bak')
}

/** Metadata written next to the rollback copy. */
export function desktopMetaPath() {
  return path.join(os.homedir(), '.dsh', 'workspace-default-dir-desktop.json')
}

/** True for a path that lives inside an Electron asar archive. */
export function isAsarPath(file) {
  return /\.asar(?:[\\/]|$)/i.test(file)
}

/**
 * Find the desktop app.asar without assuming a drive or product name.
 * @returns the asar path, or undefined outside the desktop shell.
 */
export function findDesktopAsar() {
  const candidates = []
  if (typeof process.resourcesPath === 'string' && process.resourcesPath !== '') {
    candidates.push(path.join(process.resourcesPath, 'app.asar'))
  }
  if (typeof process.execPath === 'string' && process.execPath !== '') {
    candidates.push(path.join(path.dirname(process.execPath), 'resources', 'app.asar'))
  }
  const install = process.env.DSH_INSTALL_DIR
  if (typeof install === 'string' && install !== '') {
    const index = install.toLowerCase().indexOf('.asar')
    if (index !== -1) candidates.push(install.slice(0, index + 5))
  }
  for (const candidate of candidates) {
    try {
      // Electron reports app.asar itself as a directory, so do not require isFile().
      if (fs.existsSync(candidate)) return candidate
    } catch {
      // Try the next candidate.
    }
  }
  return undefined
}

/** Read the asar header and one entry. Caller owns the returned fd. */
function openEntry(asar, entry = ENTRY) {
  const fd = fs.openSync(asar, 'r')
  try {
    const head = Buffer.alloc(16)
    fs.readSync(fd, head, 0, 16, 0)
    const headerSize = head.readUInt32LE(4)
    const jsonLen = head.readUInt32LE(12)
    const headerBuf = Buffer.alloc(jsonLen)
    fs.readSync(fd, headerBuf, 0, jsonLen, 16)
    const tree = JSON.parse(headerBuf.toString('utf8'))
    let node = tree
    for (const part of entry.split('/')) {
      node = node && node.files ? node.files[part] : undefined
      if (!node) throw new Error('entry missing: ' + entry)
    }
    const abs = 8 + headerSize + Number(node.offset)
    const data = Buffer.alloc(node.size)
    fs.readSync(fd, data, 0, node.size, abs)
    return { fd, headerBuf, node, abs, data }
  } catch (error) {
    try { fs.closeSync(fd) } catch { /* already closed */ }
    throw error
  }
}

function sha256(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex')
}

/**
 * Inspect app.asar without writing.
 * @param asarPath - optional override (tests).
 */
export function desktopStatus(asarPath = findDesktopAsar()) {
  if (!asarPath) return { supported: false, patched: false, reason: 'desktop app.asar not found' }
  const previousNoAsar = process.noAsar
  process.noAsar = true
  let opened
  try {
    opened = openEntry(asarPath)
    const text = opened.data.toString('utf8')
    const hash = sha256(opened.data)
    const expected = opened.node.integrity ? opened.node.integrity.hash : undefined
    return {
      supported: true,
      patched: text.includes(MARKER),
      asar: asarPath,
      size: opened.node.size,
      hash,
      hashMatches: expected === undefined || expected === hash,
    }
  } catch (error) {
    return { supported: true, patched: false, asar: asarPath, reason: String(error && error.message || error) }
  } finally {
    if (opened) try { fs.closeSync(opened.fd) } catch { /* already closed */ }
    process.noAsar = previousNoAsar
  }
}

/** Prose comments are the only safe slack in minified main.js. */
function commentCandidates(text) {
  const out = []
  const re = /(^|\n)(\/\*[\s\S]*?\*\/)/g
  let match
  while ((match = re.exec(text)) !== null) {
    const body = match[2]
    const start = match.index + match[1].length
    const inner = text.slice(start + 2, start + body.length - 2)
    if (/['"`]/.test(inner) || inner.includes('*/') || /[;{}]/.test(inner)) continue
    out.push({ start, end: start + body.length, innerLen: inner.length })
  }
  return out
}

/**
 * Build the patched main.js text at exactly the original byte size.
 * @param text - original main.js text.
 * @param size - original byte size.
 * @returns patched text and how many comment characters were trimmed.
 */
export function buildPatchedText(text, size) {
  if (text.split(CALL).length !== 2) {
    throw new Error('picker call site not found exactly once; DSH changed this code')
  }
  let out = IMPORT_LINE + text.replace(CALL, PATCHED_CALL)
  let need = Buffer.byteLength(out, 'utf8') - size
  let trimmed = 0
  while (need > 0) {
    const list = commentCandidates(out).filter((candidate) => candidate.innerLen > 60).sort((a, b) => b.innerLen - a.innerLen)
    if (list.length === 0) throw new Error('no comment slack found; refusing a size-changing patch')
    const candidate = list[0]
    const cut = Math.min(need, candidate.innerLen - 20)
    out = out.slice(0, candidate.end - 2 - cut) + out.slice(candidate.end - 2)
    need -= cut
    trimmed += cut
  }
  const bytes = Buffer.byteLength(out, 'utf8')
  if (bytes < size) out += ' '.repeat(size - bytes)
  if (Buffer.byteLength(out, 'utf8') !== size) throw new Error('patched entry size drift')
  return { text: out, trimmed }
}

/**
 * Patch the running installation's app.asar in place.
 * @param options.asar - override for tests.
 * @returns status object; never throws.
 */
export function patchDesktopMain(options = {}) {
  const asar = options.asar || findDesktopAsar()
  if (!asar) return { status: 'unavailable', detail: 'desktop app.asar not found' }
  const previousNoAsar = process.noAsar
  process.noAsar = true
  let fd
  try {
    fd = fs.openSync(asar, 'r+')
    const head = Buffer.alloc(16)
    fs.readSync(fd, head, 0, 16, 0)
    const headerSize = head.readUInt32LE(4)
    const jsonLen = head.readUInt32LE(12)
    const headerBuf = Buffer.alloc(jsonLen)
    fs.readSync(fd, headerBuf, 0, jsonLen, 16)
    const tree = JSON.parse(headerBuf.toString('utf8'))
    let node = tree
    for (const part of ENTRY.split('/')) {
      node = node && node.files ? node.files[part] : undefined
      if (!node) throw new Error('entry missing: ' + ENTRY)
    }
    const abs = 8 + headerSize + Number(node.offset)
    const size = node.size
    const original = Buffer.alloc(size)
    fs.readSync(fd, original, 0, size, abs)

    const currentHash = sha256(original)
    const expected = node.integrity ? node.integrity.hash : undefined
    if (expected !== undefined && expected !== currentHash) {
      return { status: 'mismatch', asar, detail: 'asar entry hash does not match the header' }
    }

    const text = original.toString('utf8')
    if (text.includes(MARKER)) return { status: 'already', asar }

    const result = buildPatchedText(text, size)
    const patched = Buffer.from(result.text, 'utf8')
    if (patched.length !== size) throw new Error('patched entry size drift')

    const backup = desktopBackupPath()
    fs.mkdirSync(path.dirname(backup), { recursive: true })
    fs.writeFileSync(backup, original)
    fs.writeFileSync(desktopMetaPath(), JSON.stringify({
      asar,
      entry: ENTRY,
      size,
      originalHash: currentHash,
      patchedAt: new Date().toISOString(),
    }, null, 2) + '\n', 'utf8')

    const newHash = sha256(patched)
    const oldHashBytes = Buffer.from(currentHash, 'utf8')
    const positions = []
    let offset = 0
    while ((offset = headerBuf.indexOf(oldHashBytes, offset)) !== -1) {
      positions.push(offset)
      offset += oldHashBytes.length
    }
    if (expected !== undefined && positions.length === 0) {
      throw new Error('entry hash not found in the asar header')
    }

    fs.writeSync(fd, patched, 0, patched.length, abs)
    const digest = Buffer.from(newHash, 'utf8')
    for (const position of positions) fs.writeSync(fd, digest, 0, digest.length, 16 + position)
    fs.fsyncSync(fd)
    return { status: 'patched', asar, size, newHash, trimmed: result.trimmed, backup }
  } catch (error) {
    return { status: 'error', asar, detail: String(error && error.message || error) }
  } finally {
    if (fd !== undefined) try { fs.closeSync(fd) } catch { /* already closed */ }
    process.noAsar = previousNoAsar
  }
}

/**
 * Restore the unpatched main.js saved by the last patch.
 * @param options.asar - override for tests.
 */
export function restoreDesktopMain(options = {}) {
  const asar = options.asar || findDesktopAsar()
  if (!asar) return { status: 'unavailable', detail: 'desktop app.asar not found' }
  let backup
  try {
    backup = fs.readFileSync(desktopBackupPath())
  } catch (error) {
    return { status: 'missing', detail: 'no backup at ' + desktopBackupPath() }
  }
  const previousNoAsar = process.noAsar
  process.noAsar = true
  let fd
  try {
    fd = fs.openSync(asar, 'r+')
    const head = Buffer.alloc(16)
    fs.readSync(fd, head, 0, 16, 0)
    const headerSize = head.readUInt32LE(4)
    const jsonLen = head.readUInt32LE(12)
    const headerBuf = Buffer.alloc(jsonLen)
    fs.readSync(fd, headerBuf, 0, jsonLen, 16)
    const tree = JSON.parse(headerBuf.toString('utf8'))
    let node = tree
    for (const part of ENTRY.split('/')) {
      node = node && node.files ? node.files[part] : undefined
      if (!node) throw new Error('entry missing: ' + ENTRY)
    }
    if (node.size !== backup.length) {
      return { status: 'mismatch', asar, detail: 'backup size does not match the current entry' }
    }
    const abs = 8 + headerSize + Number(node.offset)
    const current = Buffer.alloc(node.size)
    fs.readSync(fd, current, 0, node.size, abs)
    const currentHash = sha256(current)
    const newHash = sha256(backup)
    const oldHashBytes = Buffer.from(currentHash, 'utf8')
    const positions = []
    let offset = 0
    while ((offset = headerBuf.indexOf(oldHashBytes, offset)) !== -1) {
      positions.push(offset)
      offset += oldHashBytes.length
    }
    if (positions.length === 0) {
      return { status: 'mismatch', asar, detail: 'current entry hash not found in the asar header' }
    }
    fs.writeSync(fd, backup, 0, backup.length, abs)
    const digest = Buffer.from(newHash, 'utf8')
    for (const position of positions) fs.writeSync(fd, digest, 0, digest.length, 16 + position)
    fs.fsyncSync(fd)
    return { status: 'restored', asar, restoredHash: newHash }
  } catch (error) {
    return { status: 'error', asar, detail: String(error && error.message || error) }
  } finally {
    if (fd !== undefined) try { fs.closeSync(fd) } catch { /* already closed */ }
    process.noAsar = previousNoAsar
  }
}

/** Patch if needed; used at host boot and after saving a setting. */
export function healDesktop() {
  const status = desktopStatus()
  if (!status.supported) return { status: 'unavailable', detail: status.reason }
  if (status.patched) return { status: 'already', asar: status.asar }
  return patchDesktopMain()
}
