import { readFileSync } from 'node:fs'
import { handle } from '../lib/hooks.mjs'

const event = process.argv[2]

function readInput() {
  try {
    return JSON.parse(readFileSync(0, 'utf8') || '{}')
  } catch (error) {
    process.stderr.write(`tether: could not parse hook input: ${error.message}\n`)
    return null
  }
}

const input = readInput()
if (input) {
  try {
    const result = handle(event, input)
    if (result && typeof result.stdout === 'string') process.stdout.write(result.stdout)
    else if (result) process.stdout.write(JSON.stringify(result))
  } catch (error) {
    process.stderr.write(`tether: ${event} hook failed open: ${error.message}\n`)
  }
}
