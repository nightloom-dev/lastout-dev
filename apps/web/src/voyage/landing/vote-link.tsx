import { useCallback, useState, useSyncExternalStore, type ComponentProps, type MouseEvent } from 'react'
import { useBeat, useOpened } from '../../shared/dazzle/ui/hooks'
import { keepBallot, LIST, pollAt, readBallot, type Ballot, type Poll } from './vote'

let ballot: Ballot = readBallot()
const watchers = new Set<() => void>()
const watch = (fn: () => void) => {
  watchers.add(fn)
  return () => void watchers.delete(fn)
}
/** The server does not know, and the page comes to life with its answer. */
const onServer = (): Ballot => 'none'

function setBallot(value: Ballot) {
  ballot = value
  keepBallot(value)
  for (const fn of watchers) fn()
}

/** What this visitor has done about the vote. Kept in this browser only. */
export function useBallot(): [Ballot, (value: Ballot) => void] {
  return [useSyncExternalStore(watch, () => ballot, onServer), setBallot]
}

/** Starts from the time the server wrote the page at, and is right as soon as the page has come to life. */
export function usePoll(now: number): Poll {
  const [poll, setPoll] = useState(() => pollAt(now))
  const look = useCallback(() => {
    const next = pollAt(Date.now())
    setPoll((was) => (was.left === next.left ? was : next))
  }, [])
  useBeat(look, 1000)
  return poll
}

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

interface Props extends Omit<ComponentProps<'a'>, 'href' | 'className' | 'onClick'> {
  /** The visitor came from the list: the way to vote is back. */
  fromList: boolean
}

/** The one thing we ask for. Same words and same paint wherever it stands. */
export function VoteLink({ fromList, ...rest }: Props) {
  if (fromList) {
    return (
      <a {...rest} className="slab yours" href={LIST} onClick={goBack}>
        Back to the vote
      </a>
    )
  }
  return (
    <a {...rest} className="slab yours" href={LIST} target="_blank" rel="noopener" onClick={() => setBallot('asked')}>
      Vote for LastOut
    </a>
  )
}

/** We cannot see the vote from here, so we ask the visitor who is back from the list. */
export function AfterVote({ onCast, onClose }: { onCast: () => void; onClose: () => void }) {
  return (
    <div {...useOpened(onClose)} className="after-vote" role="dialog" aria-labelledby="after-vote">
      <h2 id="after-vote" className="title">
        Did the arrow turn green?
      </h2>
      <p>The list does not tell us, so we have to ask. Green means your vote is in. After signing in you need to press it once more.</p>
      <div className="pair">
        <button type="button" className="slab yours" onClick={onCast}>
          It is green
        </button>
        <button type="button" className="slab" onClick={onClose}>
          Not yet
        </button>
      </div>
    </div>
  )
}
