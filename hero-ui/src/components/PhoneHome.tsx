import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent as ReactMouseEvent } from 'react'
import mascotFace from '@/assets/mascot-face.webp'
import {
  CHAT_MAX_HISTORY,
  CHAT_MAX_MESSAGE_CHARS,
  ChatRequestError,
  chatErrorMessage,
  createMessage,
  loadChatHistory,
  readChatConfig,
  saveChatHistory,
  streamChatReply,
  type ChatMessage,
} from './chat-client'

const backIcon = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M14.5 5.5 8 12l6.5 6.5" />
  </svg>
)

const chevronIcon = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M14.5 5.5 8 12l6.5 6.5" />
  </svg>
)

const chatIcon = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M12 4.2c4.6 0 8.2 3.1 8.2 7 0 3.9-3.6 7-8.2 7-1 0-2-.2-2.9-.5L5 19.6c-.4.2-.9-.1-.8-.6l.6-2.6C3.8 15.2 3.4 13.7 3.4 12c0-3.9 3.6-7.8 8.6-7.8Z" />
    <path d="M8.2 12h.01M12 12h.01M15.8 12h.01" strokeWidth="2.2" />
  </svg>
)

function useClock() {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 30000)
    return () => window.clearInterval(id)
  }, [])
  return now
}

function formatDate(now: Date) {
  let weekday = 'пятница'
  let day = '18'
  let month = 'декабря'
  let monthUp = 'ДЕКАБРЬ'
  try {
    weekday = new Intl.DateTimeFormat('ru-RU', { weekday: 'long' }).format(now)
    day = new Intl.DateTimeFormat('ru-RU', { day: 'numeric' }).format(now)
    month = new Intl.DateTimeFormat('ru-RU', { month: 'long' }).format(now)
    monthUp = month.toLocaleUpperCase('ru-RU')
  } catch (e) {}
  return { weekday, day, month, monthUp }
}

function StatusBar() {
  const now = useClock()
  const date = formatDate(now)
  const time = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`
  return (
    <header className="phone-home__status" aria-hidden="true">
      <span className="phone-home__status-left">
        <span className="phone-home__clock">{time}</span>
        <span className="phone-home__status-date">{date.weekday}, {date.day} {date.month}</span>
      </span>
      <span className="phone-home__island" />
      <span className="phone-home__sys">
        <svg viewBox="0 0 18 12" width="18" height="12" fill="currentColor">
          <rect x="0" y="8" width="3" height="4" rx="1" />
          <rect x="5" y="5.5" width="3" height="6.5" rx="1" />
          <rect x="10" y="3" width="3" height="9" rx="1" />
          <rect x="15" y="0.5" width="3" height="11.5" rx="1" />
        </svg>
        <svg viewBox="0 0 20 15" width="20" height="15" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <path d="M2.2 5.6a11.2 11.2 0 0 1 15.6 0" />
          <path d="M5.2 8.6a7 7 0 0 1 9.6 0" />
          <circle cx="10" cy="12" r="1.3" fill="currentColor" stroke="none" />
        </svg>
        <svg viewBox="0 0 27 14" width="27" height="14" fill="none">
          <rect x="0.8" y="0.8" width="22" height="12.4" rx="4" stroke="currentColor" strokeWidth="1.6" opacity="0.55" />
          <rect x="3" y="3" width="15" height="8" rx="2.2" fill="currentColor" />
          <rect x="24.4" y="4.6" width="2.2" height="4.8" rx="1.1" fill="currentColor" opacity="0.55" />
        </svg>
      </span>
    </header>
  )
}

function tileRect(event: ReactMouseEvent<HTMLButtonElement>) {
  const tile = event.currentTarget.querySelector<HTMLElement>('.phone-app__tile')
  return tile ? tile.getBoundingClientRect() : event.currentTarget.getBoundingClientRect()
}

export type GameId = 'bagmen' | 'kosmo'

type PhoneHomeProps = {
  onBack: () => void
  onGame: (gameId: GameId, origin: DOMRect) => void
  onChat: (origin: DOMRect) => void
}

/**
 * iOS / iPadOS-style home screen inside the mascot's phone. No portfolio labels
 * and no owner name — just a live clock/calendar widget, app grid with Багмен
 * and Чат, page dots and the home indicator.
 */
export function PhoneHome({ onBack, onGame, onChat }: PhoneHomeProps) {
  const now = useClock()
  const date = formatDate(now)
  const time = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`
  const onKeyDown = (event: ReactKeyboardEvent<HTMLElement>) => {
    if (event.key === 'Escape') {
      event.stopPropagation()
      onBack()
    }
  }

  return (
    <section className="phone-home" aria-label="Домашний экран телефона" onKeyDown={onKeyDown}>
      <StatusBar />

      <div className="phone-home__bar">
        <button
          type="button"
          className="lg-button lg-button--back phone-home__back"
          data-glass-host=""
          aria-label="Вернуться в меню сайта"
          onClick={onBack}
        >
          <span className="lg-button__icon" aria-hidden="true">{backIcon}</span>
          <span>назад</span>
        </button>
      </div>

      <div className="phone-home__main">
        <div className="phone-home__widgets" aria-hidden="true">
          <div className="phone-widget phone-widget--clock">
            <span className="phone-widget__label">время</span>
            <strong className="phone-widget__time">{time}</strong>
            <span className="phone-widget__sub">{date.weekday}, {date.day} {date.month}</span>
          </div>
          <div className="phone-widget phone-widget--calendar">
            <span className="phone-widget__month">{date.monthUp}</span>
            <strong className="phone-widget__day">{date.day}</strong>
            <span className="phone-widget__sub">{date.weekday}</span>
          </div>
        </div>

        <div className="phone-home__apps" role="group" aria-label="Приложения">
          <button type="button" className="phone-app phone-app--game" onClick={(event) => onGame('bagmen', tileRect(event))} aria-label="Багмен — открыть игру">
            <span className="phone-app__tile" aria-hidden="true">
              <img src="./game/assets/vitaly/closed.webp" alt="" width={256} height={256} draggable={false} />
            </span>
            <span className="phone-app__label">Багмен</span>
          </button>
          <button type="button" className="phone-app phone-app--kosmo" onClick={(event) => onGame('kosmo', tileRect(event))} aria-label="Космобаг — открыть игру">
            <span className="phone-app__tile" aria-hidden="true">
              <img src="./kosmo/assets/sprites/ship.png" alt="" width={300} height={182} draggable={false} />
            </span>
            <span className="phone-app__label">Космобаг</span>
          </button>
          <button type="button" className="phone-app phone-app--chat" onClick={(event) => onChat(tileRect(event))} aria-label="Чат — открыть приложение">
            <span className="phone-app__tile" aria-hidden="true">{chatIcon}</span>
            <span className="phone-app__label">Чат</span>
          </button>
        </div>
      </div>

      <div className="phone-home__dots" aria-hidden="true"><i className="is-active" /><i /></div>
      <footer className="phone-home__footer" aria-hidden="true">
        <span className="phone-home__homebar" />
      </footer>
    </section>
  )
}

const TYPE_TICK_MS = 18
const sleep = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms))

/** iOS-style full-screen Chat app opened from the home screen icon. */
export function ChatApp({ onBack }: { onBack: () => void }) {
  const config = useMemo(readChatConfig, [])
  const [messages, setMessages] = useState<ChatMessage[]>(loadChatHistory)
  const [input, setInput] = useState('')
  const [streaming, setStreaming] = useState(false)
  const [typingId, setTypingId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const bodyRef = useRef<HTMLDivElement>(null)
  const fieldRef = useRef<HTMLTextAreaElement>(null)
  const abortRef = useRef<AbortController | null>(null)
  const streamingRef = useRef(false)
  const mountedRef = useRef(true)
  const messagesRef = useRef(messages)
  messagesRef.current = messages

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      abortRef.current?.abort()
      abortRef.current = null
      streamingRef.current = false
    }
  }, [])

  // Keep the newest message in view while the reply streams in.
  useEffect(() => {
    const el = bodyRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [messages, streaming, error])

  // Grow the composer with multiline input up to a comfortable cap.
  useEffect(() => {
    const el = fieldRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(Math.max(el.scrollHeight, 34), 104)}px`
  }, [input])

  const send = useCallback(async (raw: string) => {
    const trimmed = raw.trim()
    if (!trimmed || streamingRef.current || !config.configured) return
    if (trimmed.length > CHAT_MAX_MESSAGE_CHARS) return
    const userMessage = createMessage('user', trimmed)
    const previousHistory = messagesRef.current
    const nextHistory = [...previousHistory, userMessage].slice(-(CHAT_MAX_HISTORY - 1))
    messagesRef.current = nextHistory
    saveChatHistory(nextHistory)
    setMessages(nextHistory)
    setInput('')
    setError(null)
    streamingRef.current = true
    setStreaming(true)

    const assistantMessage = createMessage('assistant', '')
    setTypingId(assistantMessage.id)
    setMessages([...nextHistory, assistantMessage])
    const controller = new AbortController()
    abortRef.current = controller

    // Typewriter effect: streamed deltas fill the target text, while the reveal
    // loop types it out at a readable pace (catching up when a chunk is large).
    // With reduced motion the text updates instantly.
    let targetText = ''
    let revealed = ''
    let apiFinished = false
    let stopReveal = false
    const reduceMotion = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const revealLoop = (async () => {
      if (reduceMotion) return
      while (!stopReveal) {
        if (!mountedRef.current || controller.signal.aborted || abortRef.current !== controller) return
        if (revealed.length < targetText.length) {
          const backlog = targetText.length - revealed.length
          const step = Math.max(1, Math.ceil(backlog / 20))
          revealed = targetText.slice(0, revealed.length + step)
          const snapshot = revealed
          setMessages((prev) => prev.map((message) => (message.id === assistantMessage.id ? { ...message, content: snapshot } : message)))
        } else if (apiFinished) {
          return
        }
        await sleep(TYPE_TICK_MS)
      }
    })()

    try {
      const full = await streamChatReply({
        config,
        history: nextHistory,
        signal: controller.signal,
        onDelta: (text) => {
          if (!mountedRef.current || controller.signal.aborted || abortRef.current !== controller) return
          targetText = text
          if (reduceMotion) {
            setMessages((prev) => prev.map((message) => (message.id === assistantMessage.id ? { ...message, content: text } : message)))
          }
        },
      })
      if (!mountedRef.current || controller.signal.aborted || abortRef.current !== controller) return
      const finalText = full.trim()
      if (!finalText) throw new ChatRequestError('Модель вернула пустой ответ. Попробуйте ещё раз.')
      targetText = finalText
      apiFinished = true
      if (!reduceMotion) {
        await revealLoop
        if (!mountedRef.current || controller.signal.aborted || abortRef.current !== controller) return
      }
      const finalMessages = [...nextHistory, { ...assistantMessage, content: finalText }]
      messagesRef.current = finalMessages
      saveChatHistory(finalMessages)
      setTypingId(null)
      setMessages(finalMessages)
    } catch (err) {
      stopReveal = true
      await revealLoop
      if (!mountedRef.current) return
      const message = chatErrorMessage(err)
      if (!message) return // aborted by clear/close — nothing to report
      // Model did not answer: roll back the failed bubble, put the text back into
      // the composer and mark the person as offline («не в сети»).
      messagesRef.current = previousHistory
      saveChatHistory(previousHistory)
      setTypingId(null)
      setMessages(previousHistory)
      setError(message)
      setInput((current) => current || trimmed)
    } finally {
      stopReveal = true
      if (abortRef.current === controller) {
        abortRef.current = null
        streamingRef.current = false
        if (mountedRef.current) {
          setStreaming(false)
          setTypingId(null)
          fieldRef.current?.focus()
        }
      }
    }
  }, [config])

  const clearChat = useCallback(() => {
    abortRef.current?.abort()
    abortRef.current = null
    streamingRef.current = false
    setStreaming(false)
    setTypingId(null)
    setError(null)
    setInput('')
    messagesRef.current = []
    saveChatHistory([])
    setMessages([])
    fieldRef.current?.focus()
  }, [])

  const handleBack = useCallback(() => {
    abortRef.current?.abort()
    abortRef.current = null
    streamingRef.current = false
    setTypingId(null)
    onBack()
  }, [onBack])

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    void send(input)
  }

  const onFieldKeyDown = (event: ReactKeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault()
      void send(input)
    }
  }

  const presence = streaming ? 'typing' : error || !config.configured ? 'offline' : 'online'
  const showSetupNotice = !config.configured && !messages.length

  return (
    <section className="chat-app" aria-label="Чат" data-presence={presence}>
      <StatusBar />
      <nav className="chat-app__nav">
        <button type="button" className="chat-app__back" onClick={handleBack} aria-label="Назад на домашний экран">
          {chevronIcon}
          <span>Домой</span>
        </button>
        <div className="chat-app__heading">
          <h1 className="chat-app__title">Чат</h1>
          <span className="chat-app__status" data-status={presence} role="status" aria-live="polite">
            <i aria-hidden="true" />
            {presence === 'typing' ? 'печатает…' : presence === 'online' ? 'в сети' : 'не в сети'}
          </span>
        </div>
        <button
          type="button"
          className="chat-app__clear"
          onClick={clearChat}
          disabled={!messages.length && !streaming}
          aria-label="Очистить переписку"
        >
          Очистить
        </button>
      </nav>

      <div className="chat-app__body" ref={bodyRef} role="log" aria-live="polite" aria-label="Сообщения чата">
        {showSetupNotice && (
          <div className="chat-app__empty">
            <p className="chat-app__notice" role="status">
              Чат пока не подключён. Добавьте ключ API или адрес прокси в <code>viewer/chat-config.js</code> — и он заработает.
            </p>
          </div>
        )}
        {messages.map((message) => {
          const pending = message.role === 'assistant' && !message.content
          const typingNow = message.role === 'assistant' && message.id === typingId
          return (
            <div key={message.id} className={`chat-msg chat-msg--${message.role}`}>
              {message.role === 'assistant' && (
                <img className="chat-msg__avatar" src={mascotFace} alt="" width={32} height={32} draggable={false} />
              )}
              {pending ? (
                <span className="chat-msg__bubble chat-typing" role="status" aria-label="Печатает…">
                  <i /><i /><i />
                </span>
              ) : (
                <p className={`chat-msg__bubble${typingNow ? ' is-typing' : ''}`}>
                  {message.content}
                  {typingNow && <span className="chat-typing-caret" aria-hidden="true" />}
                </p>
              )}
            </div>
          )
        })}
        {error && (
          <div className="chat-app__offline" role="alert" title={error}>
            <span className="chat-app__offline-main">
              <i aria-hidden="true" />
              Пользователь не в сети
            </span>
            <span className="chat-app__offline-hint">Попробуйте написать чуть позже</span>
          </div>
        )}
      </div>

      <form className="chat-app__composer" onSubmit={onSubmit}>
        <textarea
          ref={fieldRef}
          className="chat-app__field"
          rows={1}
          value={input}
          onChange={(event) => setInput(event.target.value)}
          onKeyDown={onFieldKeyDown}
          placeholder={config.configured ? 'Сообщение…' : 'Чат не настроен'}
          aria-label="Сообщение"
          maxLength={CHAT_MAX_MESSAGE_CHARS}
          disabled={!config.configured}
          enterKeyHint="send"
          autoComplete="off"
        />
        <button
          type="submit"
          className="chat-app__send"
          disabled={!config.configured || streaming || !input.trim()}
          aria-label="Отправить сообщение"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M12 19V5M6 11l6-6 6 6" />
          </svg>
        </button>
      </form>

      <footer className="phone-home__footer" aria-hidden="true">
        <span className="phone-home__homebar" />
      </footer>
    </section>
  )
}
