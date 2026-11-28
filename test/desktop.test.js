import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { buildPatchedText, findDesktopAsar, isAsarPath } from '../lib/desktop.js'

const CALL = 'dialog.showOpenDialog(window, { properties: ["openDirectory", "createDirectory"] })'

test('buildPatchedText adds defaultPath and keeps the exact byte size', () => {
  const original = [
    '#!/usr/bin/env node',
    '/* ' + 'slack '.repeat(160) + '*/',
    'const result = ' + CALL + '.then(({ canceled, filePaths }) => filePaths);',
    '',
  ].join('\n')
  const size = Buffer.byteLength(original, 'utf8')
  const { text, trimmed } = buildPatchedText(original, size)
  assert.equal(Buffer.byteLength(text, 'utf8'), size)
  assert.ok(trimmed > 0)
  assert.match(text, /defaultPath: \(\(\) =>/)
  assert.match(text, /existsSync as __existsSync/)
  assert.equal(text.split(CALL).length, 1)
})

test('buildPatchedText refuses a missing or ambiguous call site', () => {
  assert.throws(() => buildPatchedText('const x = 1;', 12), /call site/)
  assert.throws(() => buildPatchedText(CALL + CALL, Buffer.byteLength(CALL + CALL)), /call site/)
})

test('isAsarPath recognizes archive members but not ordinary paths', () => {
  assert.equal(isAsarPath('D:\\DeepSeek Harness\\resources\\app.asar\\lib\\main.js'), true)
  assert.equal(isAsarPath('D:\\dev\\app.asar'), true)
  assert.equal(isAsarPath('D:\\dev\\app.asarx\\main.js'), false)
  assert.equal(isAsarPath('D:\\dev\\main.js'), false)
})

test('findDesktopAsar accepts an app.asar directory (Electron presents it as a directory)', () => {
  const root = mkdtempSync(join(tmpdir(), 'wsd-desktop-'))
  const asar = join(root, 'app.asar')
  const install = join(asar, 'dsh', 'node_modules', '@deepseek-ai', 'dsh')
  mkdirSync(install, { recursive: true })
  const previous = process.env.DSH_INSTALL_DIR
  process.env.DSH_INSTALL_DIR = install
  try {
    assert.equal(findDesktopAsar(), asar)
  } finally {
    if (previous === undefined) delete process.env.DSH_INSTALL_DIR
    else process.env.DSH_INSTALL_DIR = previous
    rmSync(root, { recursive: true, force: true })
  }
})
