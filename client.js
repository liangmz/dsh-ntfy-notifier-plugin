window.__ModuleLoader__.load({
  id: 'dsh-ntfy-notifier',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const NS = 'ntfyNotifier'
    let nextDraftId = 1

    const en = {
      intro: 'Add one or more ntfy servers. Each server has its own channel inputs and its own connection.',
      server: 'Server',
      serverLabel: 'Server address',
      serverHint: 'Base address, for example http://127.0.0.1:2586. A reverse-proxy path such as https://ntfy.example.com/ntfy is allowed.',
      accessTokenLabel: 'Bearer Token',
      accessTokenPlaceholder: 'Example: tk_**** (example only; enter your own)',
      accessTokenHint: 'Optional. Leave empty to use the global Bearer Token (empty by default); a value here overrides it for this server.',
      channelsLabel: 'Channels',
      channelsHint: 'Each input is one channel. Use + to add another channel to this server.',
      addServer: 'Add server',
      removeServer: 'Remove server',
      addChannel: 'Add channel',
      removeChannel: 'Remove',
      save: 'Save',
      saving: 'Saving…',
      saved: 'Saved. The listener will reconnect with the new servers and channels.',
      readOnly: 'Configuration is read-only in this deployment.',
      unavailable: 'Configuration is unavailable for this plugin.',
      loading: 'Loading configuration…',
      errorServer: 'Enter a valid http(s) server address.',
      errorChannels: 'Enter at least one channel for this server.',
      errorChannel: 'Channel names cannot contain spaces or slashes.',
      saveFailed: 'The Host did not accept the configuration. The previous values are still active.',
      noChannels: 'No channels',
      statusWaiting: 'Waiting',
      statusSubscribed: 'Subscribed',
      statusHealthy: 'Heartbeat OK',
      statusFailed: 'Connection failed',
      statusUnavailable: 'Runtime status is unavailable.'
    }

    const zh = {
      intro: '添加一个或多个 ntfy 服务器。每个服务器有自己的频道输入框和独立连接。',
      server: '服务器',
      serverLabel: '服务器地址',
      serverHint: '填写基础地址，例如 http://127.0.0.1:2586；反向代理子路径也可以，例如 https://ntfy.example.com/ntfy。',
      accessTokenLabel: 'Bearer Token',
      accessTokenPlaceholder: '示例：tk_****（仅示例，需手动填写）',
      accessTokenHint: '可选。留空时使用全局 Bearer Token（全局默认为空）；填写后将覆盖该服务器的全局令牌。',
      channelsLabel: '频道',
      channelsHint: '每个输入框填一个频道；点 + 可以给当前服务器继续添加频道。',
      addServer: '添加服务器',
      removeServer: '移除服务器',
      addChannel: '添加频道',
      removeChannel: '移除',
      save: '保存',
      saving: '保存中…',
      saved: '已保存，插件会使用新的服务器和频道重新连接。',
      readOnly: '本部署的插件配置为只读。',
      unavailable: '该插件当前没有可编辑的配置。',
      loading: '正在读取配置…',
      errorServer: '请填写有效的 http(s) 服务器地址。',
      errorChannels: '请给这个服务器至少填写一个频道。',
      errorChannel: '频道名不能包含空格或斜杠。',
      saveFailed: 'Host 没有接受这次配置，当前仍使用原来的值。',
      noChannels: '未配置频道',
      statusWaiting: '等待',
      statusSubscribed: '订阅完成',
      statusHealthy: '心跳正常',
      statusFailed: '连接失败',
      statusUnavailable: '运行状态暂不可用。'
    }

    const styles = {
      root: {
        display: 'flex',
        flexDirection: 'column',
        gap: '12px',
        padding: '2px 0 6px',
        maxWidth: '680px'
      },
      intro: {
        margin: 0,
        color: 'var(--dsw-alias-label-secondary)',
        fontSize: '12px',
        lineHeight: 1.55
      },
      serverCard: {
        display: 'flex',
        flexDirection: 'column',
        gap: '8px',
        padding: '10px',
        border: '1px solid var(--dsw-alias-border-l1)',
        borderRadius: '10px',
        background: 'var(--dsw-alias-bg-layer-1)'
      },
      serverHeader: {
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: '8px'
      },
      serverTitle: {
        color: 'var(--dsw-alias-label-secondary)',
        fontSize: '12px',
        fontWeight: 700
      },
      label: {
        display: 'flex',
        flexDirection: 'column',
        gap: '6px',
        color: 'var(--dsw-alias-label-primary)',
        fontSize: '13px',
        fontWeight: 600
      },
      channelLabel: {
        color: 'var(--dsw-alias-label-primary)',
        fontSize: '13px',
        fontWeight: 600
      },
      input: {
        width: '100%',
        boxSizing: 'border-box',
        padding: '7px 9px',
        border: '1px solid var(--dsw-alias-border-l2)',
        borderRadius: '8px',
        background: 'var(--dsw-alias-bg-layer-2)',
        color: 'var(--dsw-alias-label-primary)',
        fontFamily: 'inherit',
        fontSize: '13px',
        lineHeight: 1.5
      },
      channelRow: {
        display: 'flex',
        alignItems: 'center',
        gap: '6px'
      },
      channelInput: {
        flex: '1 1 auto',
        minWidth: 0
      },
      hint: {
        margin: 0,
        color: 'var(--dsw-alias-label-secondary)',
        fontSize: '12px',
        lineHeight: 1.5
      },
      error: {
        margin: 0,
        color: 'var(--dsw-alias-state-error-primary)',
        fontSize: '12px',
        lineHeight: 1.5
      },
      success: {
        margin: 0,
        color: 'var(--dsw-alias-state-success-primary)',
        fontSize: '12px',
        lineHeight: 1.5
      },
      actions: {
        display: 'flex',
        alignItems: 'center',
        gap: '8px',
        flexWrap: 'wrap'
      },
      button: {
        padding: '6px 14px',
        border: '1px solid var(--dsw-alias-brand-primary)',
        borderRadius: '8px',
        background: 'transparent',
        color: 'var(--dsw-alias-brand-primary)',
        cursor: 'pointer',
        fontFamily: 'inherit',
        fontSize: '13px',
        fontWeight: 600
      },
      smallButton: {
        padding: '5px 9px',
        border: '1px dashed var(--dsw-alias-border-l2)',
        borderRadius: '7px',
        background: 'transparent',
        color: 'var(--dsw-alias-brand-primary)',
        cursor: 'pointer',
        fontFamily: 'inherit',
        fontSize: '12px',
        whiteSpace: 'nowrap'
      },
      removeButton: {
        padding: '2px 4px',
        border: 'none',
        background: 'transparent',
        color: 'var(--dsw-alias-state-error-primary)',
        cursor: 'pointer',
        fontFamily: 'inherit',
        fontSize: '12px',
        whiteSpace: 'nowrap'
      },
      buttonDisabled: {
        opacity: 0.55,
        cursor: 'not-allowed'
      },
      summary: {
        color: 'var(--dsw-alias-label-secondary)',
        fontSize: '12px',
        lineHeight: 1.5
      },
      statusBadge: {
        display: 'inline-flex',
        alignItems: 'center',
        padding: '2px 7px',
        border: '1px solid',
        borderRadius: '999px',
        background: 'transparent',
        fontSize: '11px',
        lineHeight: 1.4,
        whiteSpace: 'nowrap'
      }
    }

    /** Read a plain value or a schemastery volatile reference. */
    function plain(value) {
      return value && typeof value === 'object' && typeof value.get === 'function' ? value.get() : value
    }

    /** Return a usable base server URL, or throw a translated validation error. */
    function normalizeServer(value, t) {
      const text = String(value || '').trim()
      if (!text) throw new Error(t('errorServer'))
      let url
      try {
        url = new URL(text)
      } catch {
        throw new Error(t('errorServer'))
      }
      if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new Error(t('errorServer'))
      if (!url.hostname) throw new Error(t('errorServer'))
      url.hash = ''
      url.search = ''
      return url.href.replace(/\/+$/, '')
    }

    /** Validate one server's channel inputs, allowing a complete topic URL for compatibility. */
    function validateChannels(values, t) {
      const channels = [...new Set(values.map((value) => String(value || '').trim()).filter(Boolean))]
      if (channels.length === 0) throw new Error(t('errorChannels'))
      for (const channel of channels) {
        if (/^https?:\/\//i.test(channel)) {
          try {
            new URL(channel)
          } catch {
            throw new Error(t('errorServer'))
          }
          continue
        }
        if (!/^[^\s/]+$/.test(channel)) throw new Error(t('errorChannel'))
      }
      return channels
    }

    /** Recover editable servers and channels from the current configuration. */
    function deriveConfig(value) {
      const config = value || {}
      const configured = plain(config.servers)
      const servers = Array.isArray(configured)
        ? configured
          .filter((entry) => entry && typeof entry === 'object')
          .map((entry) => {
            const item = plain(entry) || {}
            return {
              url: typeof item.url === 'string' ? item.url : '',
              accessToken: typeof item.accessToken === 'string' ? item.accessToken : '',
              topics: Array.isArray(item.topics)
                ? item.topics.filter((topic) => typeof topic === 'string' && topic.trim()).map((topic) => topic.trim())
                : []
            }
          })
          .filter((entry) => entry.url || entry.topics.length > 0)
        : []
      return { servers: servers.length > 0 ? servers : [{ url: '', accessToken: '', topics: [] }] }
    }

    function nextId() {
      return nextDraftId++
    }

    function channelDraft(value) {
      return { id: nextId(), value: typeof value === 'string' ? value : '' }
    }

    function serverDraft(server) {
      const topics = Array.isArray(server?.topics) ? server.topics : []
      return {
        id: nextId(),
        url: typeof server?.url === 'string' ? server.url : '',
        accessToken: typeof server?.accessToken === 'string' ? server.accessToken : '',
        channels: topics.length > 0 ? topics.map(channelDraft) : [channelDraft('')]
      }
    }

    function ConfigPage(props) {
      const { t, form, view } = props
      const state = form?.state
      const initial = React.useMemo(
        () => deriveConfig(state?.value),
        [state?.revision, state?.value]
      )
      const [servers, setServers] = React.useState(() => initial.servers.map(serverDraft))
      const [error, setError] = React.useState('')
      const [saved, setSaved] = React.useState(false)
      const [saving, setSaving] = React.useState(false)
      const [runtimeStatus, setRuntimeStatus] = React.useState([])
      const [statusError, setStatusError] = React.useState(false)

      React.useEffect(() => {
        setServers(initial.servers.map(serverDraft))
        setError('')
      }, [initial])

      React.useEffect(() => {
        if (view !== 'page') return
        let cancelled = false
        let timer

        const poll = async () => {
          try {
            const response = await fetch('/ntfy-notifier/status', { cache: 'no-store' })
            if (!response.ok) throw new Error(`HTTP ${response.status}`)
            const data = await response.json()
            if (!cancelled) {
              setRuntimeStatus(Array.isArray(data?.subscriptions) ? data.subscriptions : [])
              setStatusError(false)
            }
          } catch {
            if (!cancelled) {
              setRuntimeStatus([])
              setStatusError(true)
            }
          } finally {
            if (!cancelled) timer = setTimeout(poll, 2_000)
          }
        }

        poll()
        return () => {
          cancelled = true
          clearTimeout(timer)
        }
      }, [view])

      if (view === 'summary') {
        const description = initial.servers
          .map((server) => {
            const channels = server.topics.length > 0 ? server.topics.join(', ') : t('noChannels')
            return `${server.url || t('unavailable')} · ${channels}`
          })
          .join('  |  ')
        return h('span', { style: styles.summary }, description)
      }

      if (!form || !state) return h('p', { style: styles.hint }, t('unavailable'))
      if (state.status === 'loading') return h('p', { style: styles.hint }, t('loading'))
      if (state.status === 'unavailable') return h('p', { style: styles.hint }, t('unavailable'))

      const disabled = !state.writable || saving

      function statusFor(serverIndex, topic) {
        if (!topic) return undefined
        return runtimeStatus.find((item) => item.serverIndex === serverIndex && item.topic === topic)
      }

      function statusLabel(phase) {
        switch (phase) {
          case 'subscribed': return t('statusSubscribed')
          case 'healthy': return t('statusHealthy')
          case 'failed': return t('statusFailed')
          default: return t('statusWaiting')
        }
      }

      function statusStyle(phase) {
        const color = phase === 'failed'
          ? 'var(--dsw-alias-state-error-primary)'
          : phase === 'waiting'
            ? 'var(--dsw-alias-state-warn-primary)'
            : 'var(--dsw-alias-state-success-primary)'
        return { ...styles.statusBadge, color, borderColor: color }
      }

      function updateServer(id, update) {
        setServers((current) => current.map((server) => (server.id === id ? { ...server, ...update } : server)))
        setSaved(false)
      }

      function addServer() {
        setServers((current) => [...current, serverDraft({})])
        setSaved(false)
      }

      function removeServer(id) {
        setServers((current) => (current.length <= 1 ? current : current.filter((server) => server.id !== id)))
        setSaved(false)
      }

      function addChannel(serverId) {
        setServers((current) => current.map((server) => (
          server.id === serverId
            ? { ...server, channels: [...server.channels, channelDraft('')] }
            : server
        )))
        setSaved(false)
      }

      function updateChannel(serverId, channelId, value) {
        setServers((current) => current.map((server) => (
          server.id === serverId
            ? {
                ...server,
                channels: server.channels.map((channel) => (
                  channel.id === channelId ? { ...channel, value } : channel
                ))
              }
            : server
        )))
        setSaved(false)
      }

      function removeChannel(serverId, channelId) {
        setServers((current) => current.map((server) => (
          server.id === serverId && server.channels.length > 1
            ? { ...server, channels: server.channels.filter((channel) => channel.id !== channelId) }
            : server
        )))
        setSaved(false)
      }

      const save = async () => {
        setError('')
        setSaved(false)
        setSaving(true)
        try {
          const normalized = servers.map((server, index) => {
            try {
              return {
                url: normalizeServer(server.url, t),
                accessToken: String(server.accessToken || '').trim(),
                topics: validateChannels(server.channels.map((channel) => channel.value), t)
              }
            } catch (cause) {
              const message = cause instanceof Error ? cause.message : String(cause)
              throw new Error(`${t('server')} ${index + 1}: ${message}`)
            }
          })
          const accepted = await form.mutate([
            { op: 'set', path: ['servers'], value: normalized }
          ])
          if (!accepted) {
            setError(t('saveFailed'))
            return
          }
          setServers(normalized.map(serverDraft))
          setSaved(true)
        } catch (cause) {
          setError(cause instanceof Error ? cause.message : String(cause))
        } finally {
          setSaving(false)
        }
      }

      return h('div', { style: styles.root },
        h('p', { style: styles.intro }, t('intro')),
        statusError ? h('p', { style: styles.hint }, t('statusUnavailable')) : null,
        servers.map((server, index) => h('section', {
          key: server.id,
          style: styles.serverCard
        },
          h('div', { style: styles.serverHeader },
            h('span', { style: styles.serverTitle }, `${t('server')} ${index + 1}`),
            servers.length > 1
              ? h('button', {
                  type: 'button',
                  style: styles.removeButton,
                  disabled,
                  onClick: () => removeServer(server.id)
                }, t('removeServer'))
              : null
          ),
          h('label', { style: styles.label },
            t('serverLabel'),
            h('input', {
              type: 'url',
              style: styles.input,
              value: server.url,
              disabled,
              spellCheck: false,
              autoComplete: 'off',
              placeholder: 'http://127.0.0.1:2586',
              onChange: (event) => updateServer(server.id, { url: event.target.value })
            })
          ),
          h('p', { style: styles.hint }, t('serverHint')),
          h('label', { style: styles.label },
            t('accessTokenLabel'),
            h('input', {
              type: 'password',
              style: styles.input,
              value: server.accessToken,
              disabled,
              spellCheck: false,
              autoComplete: 'off',
              placeholder: t('accessTokenPlaceholder'),
              onChange: (event) => updateServer(server.id, { accessToken: event.target.value })
            })
          ),
          h('p', { style: styles.hint }, t('accessTokenHint')),
          h('div', { style: styles.serverHeader },
            h('span', { style: styles.channelLabel }, t('channelsLabel')),
            h('button', {
              type: 'button',
              style: styles.smallButton,
              disabled,
              onClick: () => addChannel(server.id)
            }, `+ ${t('addChannel')}`)
          ),
          server.channels.map((channel, channelIndex) => h('div', {
            key: channel.id,
            style: styles.channelRow
          },
            h('input', {
              type: 'text',
              style: { ...styles.input, ...styles.channelInput },
              value: channel.value,
              disabled,
              spellCheck: false,
              autoComplete: 'off',
              placeholder: channelIndex === 0 ? 'message' : 'alerts',
              'aria-label': `${t('channelsLabel')} ${channelIndex + 1}`,
              onChange: (event) => updateChannel(server.id, channel.id, event.target.value)
            }),
            channel.value.trim()
              ? h('span', {
                  style: statusStyle(statusFor(index, channel.value.trim())?.phase || 'waiting')
                }, statusLabel(statusFor(index, channel.value.trim())?.phase || 'waiting'))
              : null,
            server.channels.length > 1
              ? h('button', {
                  type: 'button',
                  style: styles.removeButton,
                  disabled,
                  onClick: () => removeChannel(server.id, channel.id)
                }, t('removeChannel'))
              : null
          )),
          h('p', { style: styles.hint }, t('channelsHint'))
        )),
        h('div', { style: styles.actions },
          h('button', {
            type: 'button',
            style: disabled ? { ...styles.smallButton, ...styles.buttonDisabled } : styles.smallButton,
            disabled,
            onClick: addServer
          }, `+ ${t('addServer')}`)
        ),
        !state.writable ? h('p', { style: styles.hint }, t('readOnly')) : null,
        error ? h('p', { role: 'alert', style: styles.error }, error) : null,
        saved ? h('p', { role: 'status', style: styles.success }, t('saved')) : null,
        h('div', { style: styles.actions },
          h('button', {
            type: 'button',
            style: disabled ? { ...styles.button, ...styles.buttonDisabled } : styles.button,
            disabled,
            onClick: save
          }, saving ? t('saving') : t('save'))
        )
      )
    }

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, { en, zh }))
        ctx.slots.inject('plugins.row.config', () => ctx.slots.register({
          name: 'plugins.row.config',
          key: 'dsh-ntfy-notifier#ntfy-notifier',
          locale: NS
        }, ConfigPage))
      }
    }
  }
})
