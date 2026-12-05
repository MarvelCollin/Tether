import { createInterface } from 'node:readline'
import { TOOLS, callTool } from '../lib/tools.mjs'

const SERVER_INFO = { name: 'tether', version: '0.1.0' }
const DEFAULT_PROTOCOL = '2025-06-18'
const projectDir = process.env.CLAUDE_PROJECT_DIR || process.cwd()
const toolsOff = String(process.env.TETHER_TOOLS ?? '').toLowerCase() === 'off'

function send(message) {
  process.stdout.write(`${JSON.stringify(message)}\n`)
}

function reply(id, result) {
  send({ jsonrpc: '2.0', id, result })
}

function fail(id, code, message) {
  send({ jsonrpc: '2.0', id, error: { code, message } })
}

function dispatch(request) {
  const { id, method, params } = request
  const isNotification = id === undefined || id === null
  switch (method) {
    case 'initialize':
      return reply(id, {
        protocolVersion: params?.protocolVersion ?? DEFAULT_PROTOCOL,
        capabilities: { tools: { listChanged: false } },
        serverInfo: SERVER_INFO
      })
    case 'ping':
      return reply(id, {})
    case 'tools/list':
      return reply(id, { tools: toolsOff ? [] : TOOLS })
    case 'tools/call': {
      if (toolsOff) return reply(id, { content: [{ type: 'text', text: 'tether: tools are turned off' }], isError: true })
      try {
        const text = callTool(params?.name, params?.arguments ?? {}, { projectDir })
        return reply(id, { content: [{ type: 'text', text }] })
      } catch (error) {
        return reply(id, { content: [{ type: 'text', text: error.message }], isError: true })
      }
    }
    default:
      if (!isNotification) fail(id, -32601, `Method not found: ${method}`)
  }
}

const lines = createInterface({ input: process.stdin, crlfDelay: Infinity })
lines.on('line', (line) => {
  if (!line.trim()) return
  let request
  try {
    request = JSON.parse(line)
  } catch {
    return fail(null, -32700, 'Parse error')
  }
  dispatch(request)
})
