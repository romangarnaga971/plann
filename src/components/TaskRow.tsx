import { useLayoutEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import type { Task } from '../lib/store'
import { defaultColor, normalizeTag, tagTextColor, type Folder } from '../lib/tags'
import { addDays, formatShortDate, formatTime } from '../lib/views'
import { segmentOf } from './SortableList'

const pad = (n: number) => String(n).padStart(2, '0')
const toDateInput = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`

// Колір рядка: закріплена синя, очікується жовта, обидва разом зелена.
type Mark = 'none' | 'pinned' | 'waiting' | 'both'
const markOf = (t: Task): Mark =>
  t.done ? 'none' : t.pinned && t.waiting ? 'both' : t.pinned ? 'pinned' : t.waiting ? 'waiting' : 'none'
const FILL: Record<Mark, string> = {
  none: 'transparent',
  pinned: 'var(--color-pinned)',
  waiting: 'var(--color-waiting)',
  both: 'var(--color-both)',
}

const fieldClass = 'mt-1 h-11 w-full min-w-0 rounded-lg border border-line bg-surface px-2 text-base font-normal text-fg'

function EditForm({
  task,
  folders,
  onSave,
  onDelete,
  onCancel,
}: {
  task: Task
  folders: Folder[]
  onSave: (task: Task) => void
  onDelete: () => void
  onCancel: () => void
}) {
  const due = task.due_at ? new Date(task.due_at) : null
  const [title, setTitle] = useState(task.title)
  const [date, setDate] = useState(due ? toDateInput(due) : '')
  const [time, setTime] = useState(due && task.has_time ? formatTime(due) : '')
  const [tags, setTags] = useState(task.tags.map((t) => `#${t}`).join(' '))

  const parseTags = (value: string) => value.split(/[\s,]+/).map(normalizeTag).filter(Boolean)
  const current = parseTags(tags)

  function toggleTag(name: string) {
    const next = current.includes(name) ? current.filter((t) => t !== name) : [...current, name]
    setTags(next.map((t) => `#${t}`).join(' '))
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    const trimmed = title.trim()
    if (!trimmed) return
    // Час без дати означає сьогодні.
    const day = date || (time ? toDateInput(new Date()) : '')
    onSave({
      ...task,
      title: trimmed,
      due_at: day ? new Date(`${day}T${time || '12:00'}`).toISOString() : null,
      has_time: !!(day && time),
      tags: [...new Set(parseTags(tags))],
    })
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-3 border-b border-line bg-surface p-4">
      <label className="block text-sm font-medium">
        Задача
        <input autoFocus className={fieldClass} value={title} onChange={(e) => setTitle(e.target.value)} />
      </label>
      <div className="grid grid-cols-2 gap-3">
        <label className="block text-sm font-medium">
          Дата
          <input type="date" className={fieldClass} value={date} onChange={(e) => setDate(e.target.value)} />
        </label>
        <label className="block text-sm font-medium">
          Час
          <input type="time" className={fieldClass} value={time} onChange={(e) => setTime(e.target.value)} />
        </label>
      </div>
      <div className="-mt-1 flex gap-2">
        <button
          type="button"
          className="h-9 rounded-full border border-line px-3 text-sm font-medium"
          onClick={() => setDate(toDateInput(new Date()))}
        >
          На сьогодні
        </button>
        <button
          type="button"
          className="h-9 rounded-full border border-line px-3 text-sm font-medium"
          onClick={() => setDate(toDateInput(addDays(new Date(), 1)))}
        >
          На завтра
        </button>
      </div>
      <label className="block text-sm font-medium">
        Теги
        <input className={fieldClass} value={tags} onChange={(e) => setTags(e.target.value)} />
      </label>
      {folders.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {folders.map((f) => {
            const active = current.includes(f.name)
            return (
              <button
                key={f.name}
                type="button"
                aria-pressed={active}
                onClick={() => toggleTag(f.name)}
                className={`flex h-9 items-center gap-1.5 rounded-full border px-3 text-sm ${active ? 'border-fg text-fg' : 'border-line text-muted'}`}
              >
                <span className="size-2.5 rounded-full" style={{ backgroundColor: f.color }} />
                {f.name}
              </button>
            )
          })}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-x-1 gap-y-2">
        <button className="h-11 rounded-lg bg-accent px-4 font-semibold text-white">Зберегти</button>
        <button type="button" className="h-11 px-3 font-medium text-muted" onClick={onCancel}>
          Скасувати
        </button>
        <button type="button" className="ml-auto h-11 px-1 font-medium text-danger" onClick={onDelete}>
          Видалити
        </button>
      </div>
    </form>
  )
}

export function TaskRow({
  task,
  overdue,
  showDate,
  draggable,
  handle,
  folders,
  onToggle,
  onArchive,
  onPin,
  onWait,
  onSave,
  onDelete,
}: {
  task: Task
  overdue: boolean
  showDate?: boolean
  draggable?: boolean
  handle?: ReactNode
  folders: Folder[]
  onToggle: () => void
  onArchive: () => void
  onPin: () => void
  onWait: () => void
  onSave: (task: Task) => void
  onDelete: () => void
}) {
  const [editing, setEditing] = useState(false)
  const rowRef = useRef<HTMLLIElement>(null)
  const fillRef = useRef<HTMLSpanElement>(null)
  const underRef = useRef<HTMLSpanElement>(null)
  const mark = markOf(task)
  const previous = useRef({ mark, pinned: task.pinned })

  // Новий колір розходиться від натиснутої кнопки, а старий лишається під ним до кінця анімації.
  // Анімація стартує вже після того, як рядок став на нове місце.
  useLayoutEffect(() => {
    const before = previous.current
    previous.current = { mark, pinned: task.pinned }
    if (before.mark === mark) return
    const row = rowRef.current
    const fill = fillRef.current
    const under = underRef.current
    const button = row?.querySelector(before.pinned !== task.pinned ? '[data-pin]' : '[data-wait]')
    if (!row || !fill || !under || !button || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const box = row.getBoundingClientRect()
    const icon = button.getBoundingClientRect()
    const x = icon.left + icon.width / 2 - box.left
    const y = icon.top + icon.height / 2 - box.top
    const radius = Math.hypot(Math.max(x, box.width - x), Math.max(y, box.height - y))
    const frames = [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`]
    const growing = mark !== 'none'
    if (!growing) frames.reverse()
    under.style.backgroundColor = growing ? FILL[before.mark] : ''
    const color = FILL[growing ? mark : before.mark]
    const animation = fill.animate(
      frames.map((clipPath) => ({ clipPath, backgroundColor: color })),
      { duration: 450, easing: 'ease-out' },
    )
    animation.onfinish = animation.oncancel = () => (under.style.backgroundColor = '')
  }, [mark, task.pinned])

  if (editing) {
    return (
      <li>
        <EditForm
          task={task}
          folders={folders}
          onCancel={() => setEditing(false)}
          onDelete={onDelete}
          onSave={(next) => {
            setEditing(false)
            onSave(next)
          }}
        />
      </li>
    )
  }

  const due = task.due_at ? new Date(task.due_at) : null
  const time = due && task.has_time ? formatTime(due) : ''
  const whenText = !due ? '' : overdue ? formatShortDate(due) : showDate ? `${formatShortDate(due)} ${time}`.trim() : time

  return (
    <li
      ref={rowRef}
      className="task-row relative isolate flex items-start border-b border-line"
      data-segment={segmentOf(task)}
      draggable={draggable}
      onDragStart={(event) => {
        event.dataTransfer.setData('text/x-task', task.id)
        event.dataTransfer.effectAllowed = 'move'
      }}
    >
      <span ref={underRef} aria-hidden className="pointer-events-none absolute inset-0 -z-10" />
      <span
        ref={fillRef}
        aria-hidden
        className="pointer-events-none absolute inset-0 -z-10"
        style={{ backgroundColor: FILL[mark] }}
      />
      <button
        type="button"
        role="checkbox"
        aria-checked={task.done}
        aria-label={task.done ? `Повернути: ${task.title}` : `Зроблено: ${task.title}`}
        onClick={onToggle}
        className="grid size-12 shrink-0 place-items-center"
      >
        <span className={`grid size-5 place-items-center rounded-full border-2 ${task.done ? 'border-accent bg-accent text-white' : 'border-muted'}`}>
          {task.done && (
            <svg viewBox="0 0 16 16" className="size-3.5" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden>
              <path d="M2.5 8.5l3.5 3.5 7.5-8.5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          )}
        </span>
      </button>
      <button
        type="button"
        onClick={() => setEditing(true)}
        aria-label={`Редагувати: ${task.title}`}
        className="min-h-12 min-w-0 flex-1 py-3 pr-3 text-left"
      >
        <span className={`strike [overflow-wrap:anywhere] ${task.done ? 'text-muted' : ''}`} data-done={task.done}>
          {task.title}
        </span>
        {task.tags.length > 0 && (
          <span className="ml-2 inline-flex flex-wrap gap-x-2 align-baseline text-sm">
            {task.tags.map((t) => (
              <span key={t} style={{ color: tagTextColor(folders.find((f) => f.name === t)?.color ?? defaultColor(t)) }}>
                #{t}
              </span>
            ))}
          </span>
        )}
      </button>
      {whenText && (
        <span
          className={`shrink-0 pt-3 pr-2 text-sm tabular-nums ${overdue && !task.done ? 'font-medium text-danger' : 'text-muted'}`}
        >
          {whenText}
        </span>
      )}
      {!task.done && (
        <button
          type="button"
          data-wait
          onClick={onWait}
          aria-pressed={task.waiting}
          aria-label={task.waiting ? `Більше не очікується: ${task.title}` : `Очікується: ${task.title}`}
          title="Очікується"
          className={`grid h-12 w-10 shrink-0 place-items-center ${
            mark === 'both' ? 'text-both-icon' : task.waiting ? 'text-waiting-icon' : 'text-muted'
          }`}
        >
          <svg
            viewBox="0 0 24 24"
            className="size-5"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinejoin="round"
            strokeLinecap="round"
            aria-hidden
          >
            <path d="M7 3h10M7 21h10M8 3v3l4 6-4 6v3M16 3v3l-4 6 4 6v3" />
            {task.waiting && <path d="M9.5 19.5h5L12 16z" fill="currentColor" />}
          </svg>
        </button>
      )}
      {!task.done && (
        <button
          type="button"
          data-pin
          onClick={onPin}
          aria-pressed={task.pinned}
          aria-label={task.pinned ? `Відкріпити: ${task.title}` : `Закріпити: ${task.title}`}
          className={`grid h-12 w-10 shrink-0 place-items-center ${handle ? '' : 'mr-1'} ${
            mark === 'both' ? 'text-both-icon' : task.pinned ? 'text-accent-bright' : 'text-muted'
          }`}
        >
          <svg
            viewBox="0 0 24 24"
            className="size-5"
            fill={task.pinned ? 'currentColor' : 'none'}
            stroke="currentColor"
            strokeWidth="2"
            strokeLinejoin="round"
            strokeLinecap="round"
            aria-hidden
          >
            <path d="M9 3h6l-1 7 4 4H6l4-4-1-7z" />
            <path d="M12 14v7" />
          </svg>
        </button>
      )}
      {task.done && (
        <button onClick={onArchive} className="h-12 shrink-0 pr-4 text-sm font-medium text-accent-bright">
          В архів
        </button>
      )}
      {handle}
    </li>
  )
}
