/**
 * ntfy → local system notification (Windows toast).
 *
 * The plugin keeps one long-lived connection per configured topic. Every
 * `message` event becomes a Windows toast through `notify.ps1`; the helper
 * reads one base64-encoded UTF-8 JSON payload, so message text never reaches
 * a command line and no XML can be injected.
 *
 * Each subscription reconnects with exponential backoff and resumes from its
 * last message id, while a bounded id set suppresses duplicate notifications.
 *
 * @module dsh-ntfy-notifier
 */
import { spawn } from 'node:child_process'
import { request as httpRequest } from 'node:http'
import { request as httpsRequest } from 'node:https'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import z from '@deepseek-ai/schemastery'

const NOTIFY_SCRIPT = join(dirname(fileURLToPath(import.meta.url)), 'notify.ps1')
const USER_AGENT = 'dsh-ntfy-notifier/1.4.0'
const SEEN_LIMIT = 300
const QUEUE_LIMIT = 50
const HEARTBEAT_INTERVAL_MS = 45_000
const HEARTBEAT_MISS_LIMIT = 3
const HEARTBEAT_CHECK_MS = 45_000
const REQUEST_IDLE_TIMEOUT_MS = HEARTBEAT_INTERVAL_MS * HEARTBEAT_MISS_LIMIT + 30_000
const TOAST_TIMEOUT_MS = 20_000
const MAX_TITLE = 120
const MAX_BODY = 1_200

export const Config = z.object({
  servers: z
    .array(z.object({
      url: z.string(),
      topics: z.array(z.string()).default([]),
      accessToken: z.string().default('')
    }))
    .default([])
    .volatile()
    .description('ntfy 服务器列表，每项包含服务器基础地址 url、频道名数组 topics 和可选的服务器级 accessToken。'),
  accessToken: z
    .string()
    .default('')
    .description('可选：所有服务器默认使用的 ntfy 访问令牌。服务器节点填写 accessToken 时优先使用节点值。'),
  appId: z
    .string()
    .default('ntfy')
    .description('Windows 通知的应用标识（AUMID）。保留 ntfy 即可；若系统未注册该标识，助手会自动回退到 Windows PowerShell。'),
  sound: z.boolean().default(true).description('是否播放通知声音。'),
  highPriorityAlarm: z
    .boolean()
    .default(true)
    .description('优先级 4/5 的消息是否使用系统闹钟铃声（与参考脚本一致）。关闭后改用普通提醒音。'),
  reconnectDelaySeconds: z
    .number()
    .min(1)
    .max(300)
    .step(1)
    .default(5)
    .description('连接断开后的首次重连等待秒数，之后按指数退避。'),
  maxReconnectDelaySeconds: z
    .number()
    .min(1)
    .max(3_600)
    .step(1)
    .default(60)
    .description('指数退避的最大等待秒数。')
})

/** Return a URL suitable for logs: no credentials, query, or fragment. */
function displayUrl(url) {
  const safe = new URL(url.href)
  safe.username = ''
  safe.password = ''
  safe.search = ''
  safe.hash = ''
  return safe.href
}

/** Validate and normalize a full ntfy topic URL. */
function topicUrlFrom(raw) {
  const value = typeof raw === 'string' ? raw.trim() : ''
  if (!value) throw new Error('ntfy 地址不能为空')
  let url
  try {
    url = new URL(value)
  } catch {
    throw new Error(`ntfy 地址不是合法 URL：${value}`)
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error(`ntfy 地址必须使用 http:// 或 https://：${value}`)
  }
  if (!url.hostname) throw new Error(`ntfy 地址缺少主机名：${value}`)
  url.hash = ''
  return url
}

/** Validate and normalize the ntfy server base URL. */
function serverUrlFrom(raw) {
  const url = topicUrlFrom(raw)
  url.search = ''
  url.pathname = url.pathname.replace(/\/+$/, '') || '/'
  return url
}

/** Build one topic URL from the server base URL and a channel name. */
function topicUrlFor(server, topic) {
  if (/^https?:\/\//i.test(topic)) return topicUrlFrom(topic)
  const url = new URL(server.href)
  url.pathname = `${url.pathname.replace(/\/+$/, '')}/${encodeURIComponent(topic)}`
  return url
}

/** A readable channel label for logs and the fallback notification title. */
function topicLabel(url) {
  const segments = url.pathname.split('/').filter(Boolean)
  const last = segments.at(-1)
  if (!last) return displayUrl(url)
  try {
    return decodeURIComponent(last)
  } catch {
    return last
  }
}

/** Read both plain config values and schemastery volatile references. */
function configValue(value) {
  return value && typeof value === 'object' && typeof value.get === 'function' ? value.get() : value
}

/** Resolve the configured servers and their channels. */
function resolveTargets(config, logger) {
  const rawServers = configValue(config.servers)
  if (!Array.isArray(rawServers) || rawServers.length === 0) return []

  const targets = []
  const seen = new Set()
  const globalToken = typeof config.accessToken === 'string' ? config.accessToken.trim() : ''
  rawServers.forEach((entry, index) => {
    const value = configValue(entry) || {}
    let server
    try {
      server = serverUrlFrom(value.url)
    } catch (error) {
      logger.warn(`ntfy: 跳过服务器 ${index + 1}：${error instanceof Error ? error.message : String(error)}`)
      return
    }
    const rawTopics = configValue(value.topics)
    const topics = Array.isArray(rawTopics)
      ? rawTopics.map((topic) => (typeof topic === 'string' ? topic.trim() : '')).filter(Boolean)
      : []
    if (topics.length === 0) {
      logger.warn(`ntfy: 服务器 ${index + 1} 没有频道，已跳过`)
      return
    }
    const serverToken = typeof value.accessToken === 'string' ? value.accessToken.trim() : ''
    const token = serverToken || globalToken
    for (const topic of topics) {
      try {
        const url = topicUrlFor(server, topic)
        if (seen.has(url.href)) {
          logger.warn(`ntfy: 频道「${topic}」重复，已忽略`)
          continue
        }
        seen.add(url.href)
        targets.push({
          url,
          label: `${server.host}/${topicLabel(url)}`,
          accessToken: token,
          serverIndex: index,
          topic
        })
      } catch (error) {
        logger.warn(`ntfy: 跳过无效频道「${topic}」：${error instanceof Error ? error.message : String(error)}`)
      }
    }
  })
  return targets
}

/** Append `/json` to a topic URL and resume from the last message id. */
function streamUrlFrom(topicUrl, lastId) {
  const url = new URL(topicUrl.href)
  url.pathname = `${url.pathname.replace(/\/+$/, '')}/json`
  if (lastId) url.searchParams.set('since', lastId)
  else url.searchParams.delete('since')
  return url
}

/** Remove XML-hostile control characters and bound the display text. */
function cleanText(value, maxLength) {
  const raw = typeof value === 'string' ? value : value == null ? '' : String(value)
  const cleaned = raw
    .replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
  return cleaned.length > maxLength ? `${cleaned.slice(0, maxLength - 1)}…` : cleaned
}

/** Fetch a string field from an untrusted JSON object. */
function stringField(value) {
  return typeof value === 'string' ? value : ''
}

/**
 * Windows toast delivery, one PowerShell process per notification. The
 * helper receives only a base64 payload, so titles and bodies cannot alter
 * the XML structure or the command line.
 */
function createToastSender(logger) {
  let disposed = false
  let running = false
  const queue = []
  const children = new Set()

  function run(payload, done) {
    let child
    let finished = false
    let stderr = ''
    let timer

    function finish(code, error) {
      if (finished) return
      finished = true
      if (timer) clearTimeout(timer)
      if (child) children.delete(child)
      if (!disposed) {
        if (error) logger.warn(`ntfy: 启动系统通知失败：${String(error)}`)
        else if (code !== 0) {
          const detail = stderr.trim().slice(-800)
          logger.warn(`ntfy: 系统通知助手退出（${code ?? 'unknown'}）${detail ? `：${detail}` : ''}`)
        }
      }
      done()
    }

    try {
      const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64')
      child = spawn(
        'powershell.exe',
        [
          '-NoLogo',
          '-NoProfile',
          '-NonInteractive',
          '-ExecutionPolicy',
          'Bypass',
          '-WindowStyle',
          'Hidden',
          '-File',
          NOTIFY_SCRIPT,
          '-PayloadBase64',
          encoded
        ],
        { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }
      )
      children.add(child)
      child.stdout.setEncoding('utf8')
      child.stderr.setEncoding('utf8')
      child.stdout.on('data', () => {})
      child.stderr.on('data', (chunk) => {
        if (stderr.length < 2_000) stderr += chunk
      })
      child.on('error', (error) => finish(null, error))
      child.on('close', (code) => finish(code))
      timer = setTimeout(() => {
        logger.warn('ntfy: 系统通知助手超时，已终止')
        child.kill()
      }, TOAST_TIMEOUT_MS)
    } catch (error) {
      finish(null, error)
    }
  }

  function drain() {
    if (disposed || running) return
    const next = queue.shift()
    if (!next) return
    running = true
    run(next, () => {
      running = false
      drain()
    })
  }

  return {
    send(payload) {
      if (disposed) return
      if (queue.length >= QUEUE_LIMIT) {
        const dropped = queue.shift()
        logger.warn(`ntfy: 通知队列已满，丢弃较早的消息「${dropped.title}」`)
      }
      queue.push(payload)
      drain()
    },
    dispose() {
      disposed = true
      queue.length = 0
      for (const child of children) child.kill()
      children.clear()
    }
  }
}

/** One independent ntfy subscription and its reconnect state. */
function createSubscription({ topicUrl, accessToken, status, config, logger, toast }) {
  const label = topicLabel(topicUrl)
  const logPrefix = `ntfy[${label}]`
  const seen = new Set()
  const seenOrder = []
  const state = {
    disposed: false,
    timer: undefined,
    active: undefined,
    lastId: '',
    attempt: 0,
    heartbeatTimer: undefined
  }
  const baseDelay = config.reconnectDelaySeconds * 1_000
  const maxDelay = Math.max(baseDelay, config.maxReconnectDelaySeconds * 1_000)
  const token = typeof accessToken === 'string' ? accessToken.trim() : ''

  function setPhase(phase) {
    if (state.disposed) return
    status.phase = phase
    status.updatedAt = Date.now()
  }

  function markActivity() {
    if (state.disposed) return
    status.lastActivity = Date.now()
    status.missed = 0
    status.updatedAt = status.lastActivity
  }

  function stopHeartbeat() {
    if (state.heartbeatTimer) clearInterval(state.heartbeatTimer)
    state.heartbeatTimer = undefined
  }

  function startHeartbeat() {
    stopHeartbeat()
    markActivity()
    state.heartbeatTimer = setInterval(() => {
      if (state.disposed) return
      const idle = Date.now() - status.lastActivity
      if (idle < HEARTBEAT_INTERVAL_MS) {
        status.missed = 0
        return
      }
      status.missed += 1
      status.updatedAt = Date.now()
      if (status.missed < HEARTBEAT_MISS_LIMIT) return
      setPhase('failed')
      stopHeartbeat()
      logger.warn(`${logPrefix}: 连续 ${HEARTBEAT_MISS_LIMIT} 次心跳失败，重连`)
      state.active?.req?.destroy()
    }, HEARTBEAT_CHECK_MS)
    state.heartbeatTimer.unref?.()
  }

  function remember(id) {
    if (!id) return true
    if (seen.has(id)) return false
    seen.add(id)
    seenOrder.push(id)
    while (seenOrder.length > SEEN_LIMIT) seen.delete(seenOrder.shift())
    return true
  }

  function scheduleReconnect(reason) {
    if (state.disposed || state.timer) return
    const delay = Math.min(maxDelay, baseDelay * 2 ** Math.min(state.attempt, 10))
    state.attempt += 1
    logger.warn(`${logPrefix}: 连接中断（${reason}），${Math.ceil(delay / 1_000)} 秒后重连`)
    state.timer = setTimeout(() => {
      state.timer = undefined
      connect()
    }, delay)
    state.timer.unref?.()
  }

  function finish(reason, req, res) {
    if (state.active?.req !== req) return
    state.active = undefined
    stopHeartbeat()
    setPhase('failed')
    if (res && !res.destroyed) res.destroy()
    if (req && !req.destroyed) req.destroy()
    scheduleReconnect(reason)
  }

  function notify(payload) {
    const id = stringField(payload.id)
    if (!remember(id)) return
    if (id) state.lastId = id

    const title = cleanText(stringField(payload.title), MAX_TITLE).replace(/\s+/g, ' ').trim() || `ntfy · ${label}`
    const body = cleanText(stringField(payload.message), MAX_BODY).trim() || '（空消息）'
    const parsed = Number(payload.priority)
    const priority = Number.isFinite(parsed) ? Math.max(1, Math.min(5, Math.trunc(parsed))) : 3

    logger.info(`${logPrefix}: 收到消息「${title}」`)
    toast.send({
      title,
      message: body,
      priority,
      appId: config.appId.trim() || 'ntfy',
      sound: config.sound,
      alarm: config.highPriorityAlarm
    })
  }

  function handleLine(rawLine) {
    let line = rawLine.trim()
    if (!line || line.startsWith(':') || line.startsWith('event:') || line.startsWith('id:')) return
    if (line.startsWith('data:')) line = line.slice(5).trim()
    if (!line || line === '[DONE]') return

    let payload
    try {
      payload = JSON.parse(line)
    } catch {
      logger.debug?.('ntfy: 忽略无法解析的流数据')
      return
    }
    if (!payload || typeof payload !== 'object') return

    if (payload.event === 'open') {
      logger.info(`${logPrefix}: 订阅已建立`)
      state.attempt = 0
      setPhase('subscribed')
      startHeartbeat()
      return
    }
    if (payload.event === 'keepalive') {
      markActivity()
      setPhase('healthy')
      return
    }
    if (payload.event === 'message' || (payload.event === undefined && ('message' in payload || 'title' in payload))) {
      markActivity()
      setPhase('healthy')
      notify(payload)
    }
  }

  function connect() {
    if (state.disposed) return
    stopHeartbeat()
    setPhase('waiting')
    const url = streamUrlFrom(topicUrl, state.lastId)
    const transport = url.protocol === 'https:' ? httpsRequest : httpRequest
    let settled = false
    let response

    const req = transport(
      url,
      {
        method: 'GET',
        // Node's global HTTP agent enables TCP keepalive at 1s intervals,
        // which produces unnecessary per-second probe packets on this stream.
        agent: false,
        headers: {
          accept: 'application/x-ntfy/stream, application/json, text/event-stream',
          'user-agent': USER_AGENT,
          ...(token ? { authorization: `Bearer ${token}` } : {})
        }
      },
      (res) => {
        response = res
        if (state.disposed) {
          res.destroy()
          return
        }
        const status = res.statusCode ?? 0
        if (status < 200 || status >= 300) {
          let detail = ''
          res.setEncoding('utf8')
          res.on('data', (chunk) => {
            if (detail.length < 1_000) detail += chunk
          })
          res.on('end', () => {
            if (settled) return
            settled = true
            const hint = status === 401 || status === 403
              ? '（认证失败，请检查 accessToken）'
              : status === 404
                ? '（地址或频道不存在）'
                : ''
            finish(`HTTP ${status}${hint}${detail.trim() ? `：${detail.trim().slice(0, 200)}` : ''}`, req, res)
          })
          res.on('error', (error) => {
            if (settled) return
            settled = true
            finish(error instanceof Error ? error.message : String(error), req, res)
          })
          res.on('aborted', () => {
            if (settled) return
            settled = true
            finish('连接被中止', req, res)
          })
          return
        }

        logger.info(`${logPrefix}: 已连接 ${displayUrl(topicUrl)}，等待新消息`)
        state.attempt = 0
        state.active = { req, res }
        let buffer = ''
        res.setEncoding('utf8')
        res.on('data', (chunk) => {
          markActivity()
          buffer += chunk
          if (buffer.length > 2_000_000) {
            buffer = ''
            logger.warn(`${logPrefix}: 单次流数据过大，已丢弃并重连`)
            finish('流数据过大', req, res)
            return
          }
          let index
          while ((index = buffer.indexOf('\n')) >= 0) {
            const line = buffer.slice(0, index)
            buffer = buffer.slice(index + 1)
            handleLine(line)
          }
        })
        res.on('end', () => {
          if (settled) return
          settled = true
          if (buffer.trim()) handleLine(buffer)
          finish('服务器关闭连接', req, res)
        })
        res.on('error', (error) => {
          if (settled) return
          settled = true
          finish(error instanceof Error ? error.message : String(error), req, res)
        })
        res.on('aborted', () => {
          if (settled) return
          settled = true
          finish('连接被中止', req, res)
        })
      }
    )

    state.active = { req, res: undefined }
    req.setTimeout(REQUEST_IDLE_TIMEOUT_MS, () => {
      if (settled) return
      settled = true
      finish(`${REQUEST_IDLE_TIMEOUT_MS / 1_000} 秒未收到数据`, req, response)
    })
    req.on('error', (error) => {
      if (settled) return
      settled = true
      finish(error instanceof Error ? error.message : String(error), req, response)
    })
    req.end()
  }

  function dispose() {
    if (state.disposed) return
    state.disposed = true
    stopHeartbeat()
    if (state.timer) clearTimeout(state.timer)
    state.timer = undefined
    const active = state.active
    state.active = undefined
    active?.res?.destroy()
    active?.req?.destroy()
    logger.info(`${logPrefix}: 已停止监听`)
  }

  return {
    start() {
      logger.info(`${logPrefix}: 监听 ${displayUrl(topicUrl)}`)
      connect()
    },
    dispose
  }
}

export function apply(ctx, config) {
  const logger = ctx.logger
  const settings = ctx.get('settings')

  if (settings) {
    try {
      ctx.effect(() => settings.configure({ auto: false }), 'ntfy-notifier configuration page')
    } catch (error) {
      logger.warn(`ntfy: settings registration failed: ${String(error)}`)
    }
  }

  if (process.platform !== 'win32') {
    logger.warn('ntfy: 当前插件只实现 Windows 系统通知，本平台不会弹出通知。')
  }

  const toast = createToastSender(logger)
  let subscriptions = []
  let statuses = []
  let stopped = false

  function serveStatus(req, res) {
    if (req.method !== 'GET') {
      res.writeHead(405, { allow: 'GET' })
      res.end()
      return
    }
    res.writeHead(200, {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store'
    })
    res.end(JSON.stringify({
      subscriptions: statuses.map((status) => ({
        id: status.id,
        serverIndex: status.serverIndex,
        topic: status.topic,
        phase: status.phase,
        missed: status.missed,
        lastActivity: status.lastActivity,
        updatedAt: status.updatedAt
      }))
    }))
  }

  try {
    ctx.inject(['webServer'], (scope) => {
      scope.effect(() => scope.webServer.register({
        kind: 'exact',
        path: '/ntfy-notifier/status',
        handler: serveStatus
      }), 'ntfy-notifier status route')
    })
  } catch (error) {
    logger.warn(`ntfy: status route registration failed: ${String(error)}`)
  }

  function stopSubscriptions() {
    for (const subscription of subscriptions) subscription.dispose()
    subscriptions = []
    statuses = []
  }

  function startSubscriptions() {
    if (stopped) return
    stopSubscriptions()

    let targets
    try {
      targets = resolveTargets(config, logger)
    } catch (error) {
      logger.error(`ntfy: ${error instanceof Error ? error.message : String(error)}`)
      return
    }
    if (targets.length === 0) {
      logger.error('ntfy: 没有可订阅的频道，请配置 servers。')
      return
    }

    statuses = targets.map((target) => ({
      id: `${target.serverIndex}:${target.topic}`,
      serverIndex: target.serverIndex,
      topic: target.topic,
      phase: 'waiting',
      missed: 0,
      lastActivity: 0,
      updatedAt: Date.now()
    }))
    subscriptions = targets.map((target, index) => createSubscription({
      topicUrl: target.url,
      accessToken: target.accessToken,
      status: statuses[index],
      config,
      logger,
      toast
    }))
    logger.info(`ntfy: 正在监听 ${subscriptions.length} 个频道`)
    for (const subscription of subscriptions) subscription.start()
  }

  ctx.effect(() => {
    startSubscriptions()
    const offVolatile = ctx.on('loader/volatile-update', () => {
      logger.info('ntfy: 配置已更新，重新建立订阅')
      startSubscriptions()
    })
    return () => {
      stopped = true
      offVolatile()
      stopSubscriptions()
      toast.dispose()
    }
  }, 'ntfy-notifier listener')
}
