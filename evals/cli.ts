import { realpathSync } from 'node:fs'

// Some TypeScript-capable Node versions predate import.meta.main.
export function isMain(meta: ImportMeta) {
  if (meta.main !== undefined) return meta.main
  const entry = process.argv[1]
  if (!entry || entry === '-') return false
  try {
    return realpathSync(entry) === meta.filename
  } catch {
    return false
  }
}

export async function runCli(meta: ImportMeta, main: () => void | Promise<void>) {
  if (!isMain(meta)) return
  try {
    await main()
  } catch (error) {
    console.error(error instanceof Error ? error.message : error)
    process.exitCode = 2
  }
}
