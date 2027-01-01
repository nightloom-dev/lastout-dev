import { useEffect, useRef, useState, useSyncExternalStore, type MouseEvent, type Ref } from 'react'
import { cameFromList, keepBallot, LIST, pollAt, readBallot, type Ballot, type Poll } from '../data/vote'

let ballot: Ballot = readBallot()
const watchers = new Set<() => void>()

function setBallot(value: Ballot) {
  ballot = value
  keepBallot(value)
  for (const fn of watchers) fn()
}

/** What this visitor has done about the vote. Kept in this browser only. */
export function useBallot(): [Ballot, (value: Ballot) => void] {
  const value = useSyncExternalStore(
    (fn) => {
      watchers.add(fn)
      return () => {
        watchers.delete(fn)
      }
    },
    () => ballot,
  )
  return [value, setBallot]
}

export function usePoll(): Poll {
  const [poll, setPoll] = useState(() => pollAt(Date.now()))
  useEffect(() => {
    const tick = window.setInterval(() => setPoll(pollAt(Date.now())), 30_000)
    return () => window.clearInterval(tick)
  }, [])
  return poll
}

const FROM_LIST = cameFromList(window.location.search)

/**
 * The list opens our page in a tab of its own, so the way back is to close it.
 * A tab that was opened some other way cannot be closed: then we go to the list.
 */
function goBack(e: MouseEvent) {
  if (e.metaKey || e.ctrlKey || e.shiftKey) return
  e.preventDefault()
  window.close()
  window.setTimeout(() => window.location.assign(LIST), 300)
}

interface Props {
  poll: Poll
  className?: string
  /** Somebody is about to press it. */
  onEager?: (on: boolean) => void
  ref?: Ref<HTMLAnchorElement>
}

/** The one thing we ask for. Same words and same paint wherever it stands. */
export function VoteLink({ poll, className = '', onEager, ref }: Props) {
  const [state] = useBallot()
  const near = {
    onPointerEnter: () => onEager?.(true),
    onPointerLeave: () => onEager?.(false),
    onFocus: () => onEager?.(true),
    onBlur: () => onEager?.(false),
  }
  if (!poll.open || state === 'cast') {
    return (
      <a ref={ref} className={`slab yours ${className}`} href="#terminal" {...near}>
        Go aboard
      </a>
    )
  }
  if (FROM_LIST) {
    return (
      <a ref={ref} className={`slab yours ${className}`} href={LIST} onClick={goBack} {...near}>
        Back to the vote
      </a>
    )
  }
  return (
    <a ref={ref} className={`slab yours ${className}`} href={LIST} target="_blank" rel="noopener" onClick={() => setBallot('asked')} {...near}>
      Vote for LastOut
    </a>
  )
}

/**
 * We cannot see the vote from here, so we ask. Shown when a visitor we sent to
 * the list is back.
 */
export function AfterVote({ onCast, onClose }: { onCast: () => void; onClose: () => void }) {
  const button = useRef<HTMLButtonElement>(null)
  useEffect(() => button.current?.focus({ preventScroll: true }), [])
  return (
    <div className="after-vote" role="dialog" aria-labelledby="after-vote" onKeyDown={(e) => e.key === 'Escape' && onClose()}>
      <h2 id="after-vote" className="title">
        Did the arrow turn green?
      </h2>
      <p>The list does not tell us, so we have to ask. Green means your vote is in. After signing in you need to press it once more.</p>
      <div className="after-vote-moves">
        <button ref={button} type="button" className="slab yours" onClick={onCast}>
          It is green
        </button>
        <button type="button" className="slab" onClick={onClose}>
          Not yet
        </button>
      </div>
    </div>
  )
}
